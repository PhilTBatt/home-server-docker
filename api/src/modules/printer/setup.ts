import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import type { Config } from "../../config.js";
import { createLabPrinter } from "../lab/printer.js";
import { dataDir } from "../modes/setup.js";
import { ownOrigins } from "../settings/flip.js";
import { createPrinterLink, openWith, trustAgain, type LinkLog, type OpenWire, type PrinterLink } from "./link.js";
import { printerRoutes, type PrinterWatch } from "./routes.js";
import { certificateChanged, createPin, pinNotSaved, pinUnreadable, type Pin } from "./tls.js";
import { printerWallPage, type PrinterWallPage } from "./view.js";

export const printerFolder = "printer";
export const pinFileName = "pin.json";
export const tickEveryMs = 1_000;

export type PrinterParts = { watch: PrinterWatch; link: PrinterLink | null; tick(): void; start(): void; stop(): void };
export type PartsOptions = { settings: NonNullable<Config["printer"]>; shut: () => boolean; lab?: boolean; dir?: string; log?: LinkLog; now?: () => number; open?: OpenWire; pin?: Pin; changed?: () => void };

export function printerDir(dir: string = dataDir): string {
  return join(dir, printerFolder);
}

export function createPrinterParts(options: PartsOptions): PrinterParts {
  const now = options.now ?? (() => Date.now());
  const settings = options.settings.settings;
  const pin = options.pin ?? createPin(join(printerDir(options.dir), pinFileName), now);
  const lab = settings !== null && options.lab === true && options.open === undefined ? createLabPrinter(settings) : null;
  const link = settings === null ? null : createPrinterLink({ settings, open: options.open ?? lab?.open ?? openWith(settings, pin), now, on: () => true, shut: options.shut, log: options.log, changed: options.changed });
  let timer: NodeJS.Timeout | null = null;

  function tick(): void {
    lab?.tick(now());
    link?.tick();
  }

  return {
    link,
    tick,
    start() {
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
      facts: () => ({ waiting: options.settings.waiting, link: link === null ? null : link.view(), plate: null }),
      plate: async () => null,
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

export type PrinterWiring = { prefix: string; config: Config; parts?: PrinterParts; guest: () => boolean; locked: () => boolean };

export function setUpPrinter(app: FastifyInstance, wiring: PrinterWiring): (() => Promise<PrinterWallPage>) | undefined {
  const parts = wiring.config.printer === undefined ? undefined : (wiring.parts ?? createPrinterParts({ settings: wiring.config.printer, shut: wiring.locked }));
  app.register(printerRoutes, { prefix: wiring.prefix, on: parts !== undefined, watch: parts?.watch, guest: wiring.guest, locked: wiring.locked, origins: ownOrigins(wiring.config.hubHostname) });
  if (parts === undefined) return undefined;
  app.addHook("onClose", async () => parts.stop());
  return async () => printerWallPage(parts.watch.facts(), wiring.guest());
}
