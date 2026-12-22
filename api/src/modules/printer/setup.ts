import { join } from "node:path";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Config } from "../../config.js";
import { createLabPrinter } from "../lab/printer.js";
import { dataDir } from "../modes/setup.js";
import { ownOrigins } from "../settings/flip.js";
import type { PersonalStore } from "../privacy/stores.js";
import { printerControlRoutes, type PrinterControl } from "./control-routes.js";
import { createFtps, type Runner } from "./ftps.js";
import { createPrinterLink, openWith, trustAgain, type LinkLog, type OpenWire, type PrinterLink } from "./link.js";
import { createPrintFiles, manifestName, type PrintFiles, type Taken } from "./prints.js";
import { printFilesStore } from "./privacy.js";
import { printerRoutes, type PrinterWatch } from "./routes.js";
import { sliced as slicedEnding } from "./commands.js";
import { createStarter } from "./start.js";
import { certificateChanged, createPin, pinNotSaved, pinUnreadable, type Pin } from "./tls.js";
import { printerWallPage, type PrinterWallPage } from "./view.js";

export const printerFolder = "printer";
export const pinFileName = "pin.json";
export const tickEveryMs = 1_000;

export type PrinterParts = { watch: PrinterWatch; control: PrinterControl; link: PrinterLink | null; files: PrintFiles; filesManifest: string; receiveSliced(data: Buffer | AsyncIterable<Buffer | Uint8Array>, title: unknown): Promise<Taken>; tick(): void; start(): void; stop(): void };
export type PartsOptions = { settings: NonNullable<Config["printer"]>; shut: () => boolean; lab?: boolean; dir?: string; log?: LinkLog; now?: () => number; open?: OpenWire; pin?: Pin; changed?: () => void; run?: Runner };

export function printerDir(dir: string = dataDir): string {
  return join(dir, printerFolder);
}

export function createPrinterParts(options: PartsOptions): PrinterParts {
  const now = options.now ?? (() => Date.now());
  const settings = options.settings.settings;
  const pin = options.pin ?? createPin(join(printerDir(options.dir), pinFileName), now);
  const lab = settings !== null && options.lab === true && options.open === undefined ? createLabPrinter(settings) : null;
  const link = settings === null ? null : createPrinterLink({ settings, open: options.open ?? lab?.open ?? openWith(settings, pin), now, on: () => true, shut: options.shut, log: options.log, changed: options.changed });
  const files = createPrintFiles({ dir: printerDir(options.dir), now: () => new Date(now()) });
  const ftps = settings === null ? null : createFtps({ settings, key: async () => (pin.key === undefined ? null : pin.key()), run: options.run ?? lab?.run });
  const starter = link === null || ftps === null ? null : createStarter({ link, files, ftps, now, note: (event) => options.log?.info?.({ printer: { event: `start: ${event}` } }, "printer start") });
  let timer: NodeJS.Timeout | null = null;

  function plateNow(): { id: string; plate: number } | null {
    const running = files.lastRunning();
    const printer = link?.view().printer ?? null;
    if (running === null || running.picture !== true || printer === null || printer.state === "idle" || printer.state === "unknown") return null;
    return printer.name === running.sendAs.slice(0, -slicedEnding.length) ? { id: running.id, plate: running.plate } : null;
  }

  function plateId(): string | null {
    const found = plateNow();
    return found === null ? null : `${found.id}${found.plate.toString(16).padStart(2, "0")}`;
  }

  const facts = () => ({ waiting: options.settings.waiting, link: link === null ? null : link.view(), plate: plateId() });

  function tick(): void {
    lab?.tick(now());
    link?.tick();
  }

  return {
    link,
    tick,
    files,
    filesManifest: join(printerDir(options.dir), manifestName),
    control: { link, files, starter, facts },
    receiveSliced: (data, title) => files.receive(data, title),
    start() {
      void files.running().catch(() => null);
      if (timer !== null || link === null) return;
      timer = setInterval(tick, tickEveryMs);
      timer.unref();
      tick();
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
      link?.stop();
    },
    watch: {
      facts,
      async plate() {
        const found = plateNow();
        if (found === null) return null;
        const png = await files.picture(found.id, found.plate);
        return png === null ? null : { id: plateId() ?? "", png };
      },
      async trustAgain() {
        if (link === null) return "nothing";
        const problem = link.view().problem;
        if (problem !== certificateChanged && problem !== pinUnreadable && problem !== pinNotSaved) return "nothing";
        try {
          await trustAgain(pin, link);
        } catch {
          return "failed";
        }
        link.tick();
        return "done";
      },
    },
  };
}

export type PrinterWiring = { prefix: string; config: Config; parts?: PrinterParts; guest: () => boolean; locked: () => boolean; phoneLogin?: (request: FastifyRequest) => Promise<string | null> };
export type PrinterSetUp = { wallPage: (() => Promise<PrinterWallPage>) | undefined; stores: PersonalStore[]; receiveSliced: PrinterParts["receiveSliced"] | undefined };

export function setUpPrinter(app: FastifyInstance, wiring: PrinterWiring): PrinterSetUp {
  const parts = wiring.config.printer === undefined ? undefined : (wiring.parts ?? createPrinterParts({ settings: wiring.config.printer, shut: wiring.locked }));
  const origins = ownOrigins(wiring.config.hubHostname);
  app.register(printerRoutes, { prefix: wiring.prefix, on: parts !== undefined, watch: parts?.watch, guest: wiring.guest, locked: wiring.locked, origins });
  app.register(printerControlRoutes, { prefix: wiring.prefix, on: parts !== undefined, control: parts?.control, guest: wiring.guest, locked: wiring.locked, origins, who: async (request) => (await wiring.phoneLogin?.(request)) ?? "login" });
  if (parts === undefined) return { wallPage: undefined, stores: [], receiveSliced: undefined };
  app.addHook("onClose", async () => parts.stop());
  return { wallPage: async () => printerWallPage(parts.watch.facts(), wiring.guest()), stores: [printFilesStore(parts.files, parts.filesManifest)], receiveSliced: parts.receiveSliced };
}
