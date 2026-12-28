import { join } from "node:path";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Config } from "../../config.js";
import { createLabPrinter } from "../lab/printer.js";
import { dataDir } from "../modes/setup.js";
import { ownOrigins } from "../settings/flip.js";
import type { PersonalStore } from "../privacy/stores.js";
import { createCamera, openCameraWith, type Camera } from "./camera-link.js";
import { printerControlRoutes, type PrinterControl } from "./control-routes.js";
import type { EventSink } from "../events/feed.js";
import type { Notification } from "../notify/notifier.js";
import { createLastFrames, type LastFrames } from "./frames.js";
import { lapseRoutes, lapseWallPage, type LapseWallPage } from "./lapse-routes.js";
import { createLapses, type Lapses } from "./timelapse.js";
import { pause } from "./commands.js";
import { watchRoutes } from "./watch-routes.js";
import { createPrintWatch, type PrintWatch, type WatchSettings } from "./watch.js";
import { createPrintHistory, historyName, type PrintRecord, type Prints, type SlicedFacts } from "./history.js";
import { printNotification } from "./ping.js";
import { createFtps, type Runner } from "./ftps.js";
import { createPrintCosts, type PrintCosts } from "./cost.js";
import type { Plug } from "./plug-settings.js";
import { createPower, powerFileName, type Power } from "./power.js";
import { printerPowerRoutes } from "./power-routes.js";
import { createShellyPlug } from "./shelly.js";
import { createPrinterLink, openWith, quietMs, trustAgain, type LinkLog, type LinkView, type OpenWire, type PrinterLink } from "./link.js";
import { createPrintFiles, manifestName, type PrintFiles, type Taken } from "./prints.js";
import { pastPrintsStore, printFilesStore, printFramesStore, printLapsesStore, printerUpkeepStore } from "./privacy.js";
import { createUpkeep, upkeepFileName, type Upkeep } from "./upkeep.js";
import { planPrint, type DayFacts } from "./print-timing.js";
import { createQuiet, quietFileName, type Quiet } from "./quiet.js";
import { speed as speedCommand } from "./commands.js";
import { printerUpkeepRoutes } from "./upkeep-routes.js";
import { printerRoutes, type PrinterWatch } from "./routes.js";
import { sliced as slicedEnding } from "./commands.js";
import { createStarter } from "./start.js";
import { certificateChanged, createApproval, createPin, notTrustedYet, pinNotSaved, pinUnreadable, type Connect, type Pin } from "./tls.js";
import { nothingKnown, printerWallPage, type PrinterWallPage } from "./view.js";

export const printerFolder = "printer";
export const pinFileName = "pin.json";
export const tickEveryMs = 1_000;
export const heldLogMost = 50;
export const unwatchedMs = 2 * 60_000;

export type RunningPlate = { id: string; plate: number; picture: boolean };
export type PrinterParts = { runningPlate(): RunningPlate | null; watch: PrinterWatch; control: PrinterControl; link: PrinterLink | null; camera: Camera | null; frames: LastFrames; lapses: Lapses; watcher?: PrintWatch; prints: Prints; power: Power | null; costs: PrintCosts; upkeep: Upkeep; upkeepFile: string; quiet: Quiet | null; printsFile: string; ready(): Promise<void>; files: PrintFiles; filesManifest: string; receiveSliced(data: Buffer | AsyncIterable<Buffer | Uint8Array>, title: unknown): Promise<Taken>; tick(): void; start(): void; stop(): void };
export type PartsOptions = { settings: NonNullable<Config["printer"]>; shut: () => boolean; lab?: boolean; dir?: string; log?: LinkLog; now?: () => number; open?: OpenWire; openCamera?: OpenWire; newId?: () => string; events?: EventSink; send?: (notification: Notification) => Promise<void>; quiet?: () => boolean; pin?: Pin; changed?: () => void; run?: Runner; watch?: WatchSettings; plug?: Plug; mode?: () => string; day?: () => DayFacts };

export type HeldLog = LinkLog & { to(log: LinkLog): void };

export function heldLog(most: number = heldLogMost): HeldLog {
  let real: LinkLog | null = null;
  const held: { level: "info" | "warn"; fields: Record<string, unknown>; message: string }[] = [];
  const say = (level: "info" | "warn", fields: Record<string, unknown>, message: string) => {
    if (real === null) {
      if (held.length < most) held.push({ level, fields, message });
      return;
    }
    try {
      real[level]?.(fields, message);
    } catch {
      return;
    }
  };
  return {
    info: (fields, message) => say("info", fields, message),
    warn: (fields, message) => say("warn", fields, message),
    to(log) {
      real = log;
      for (const one of held.splice(0)) say(one.level, one.fields, one.message);
    },
  };
}

export function printerDir(dir: string = dataDir): string {
  return join(dir, printerFolder);
}

export function whileShut(view: LinkView): LinkView {
  return { ...view, phase: "shut", live: false, problem: null, trust: null, printer: null, mode: nothingKnown() };
}

export function createPrinterParts(options: PartsOptions & { connect?: Connect }): PrinterParts {
  const now = options.now ?? (() => Date.now());
  const settings = options.settings.settings;
  const pin = options.pin ?? createPin(join(printerDir(options.dir), pinFileName), now);
  const approval = createApproval(now);
  const lab = settings !== null && options.lab === true && options.open === undefined ? createLabPrinter(settings) : null;
  const link = settings === null ? null : createPrinterLink({ settings, open: options.open ?? lab?.open ?? openWith(settings, pin, options.connect, approval), now, on: () => true, shut: options.shut, log: options.log, changed: options.changed });
  const camera = settings === null || link === null ? null : createCamera({ settings, open: options.openCamera ?? (options.open === undefined ? (lab?.openCamera ?? openCameraWith(settings, pin)) : async () => ({ ok: false, why: "no camera" })), now, printing: () => busyNow(), shut: options.shut, log: options.log, changed: options.changed });
  const frames = createLastFrames({ dir: printerDir(options.dir), now: () => new Date(now()) });
  const files = createPrintFiles({ dir: printerDir(options.dir), now: () => new Date(now()) });
  const ftps = settings === null ? null : createFtps({ settings, key: async () => (pin.key === undefined ? null : pin.key()), run: options.run ?? lab?.run });
  const starter = link === null || ftps === null ? null : createStarter({ link, files, ftps, now, note: (event) => options.log?.info?.({ printer: { event: `start: ${event}` } }, "printer start") });
  let timer: NodeJS.Timeout | null = null;
  let lastLiveAt: number | null = null;
  let watchedAt: number | null = null;
  let unwatched = 0;

  function seen(): LinkView | null {
    const view = link?.view() ?? null;
    return view === null || !options.shut() ? view : whileShut(view);
  }

  function runningPlate(): RunningPlate | null {
    const running = files.lastRunning();
    const printer = seen()?.printer ?? null;
    if (running === null || printer === null || printer.state === "idle" || printer.state === "unknown") return null;
    return printer.name === running.sendAs.slice(0, -slicedEnding.length) ? { id: running.id, plate: running.plate, picture: running.picture === true } : null;
  }

  function plateNow(): RunningPlate | null {
    const running = runningPlate();
    return running?.picture === true ? running : null;
  }

  function plateId(): string | null {
    const found = plateNow();
    return found === null ? null : `${found.id}${found.plate.toString(16).padStart(2, "0")}`;
  }

  function linkedNow(): boolean {
    if (options.shut()) return false;
    if (link?.view().live === true) lastLiveAt = now();
    return lastLiveAt !== null && now() - lastLiveAt < quietMs;
  }

  function busyNow(): boolean {
    const state = linkedNow() ? link?.view().printer?.state : undefined;
    return state === "preparing" || state === "printing" || state === "paused";
  }

  async function slicedFor(name: string | null): Promise<SlicedFacts | null> {
    const running = files.lastRunning() ?? (await files.running().catch(() => null));
    if (running === null || name === null || running.sendAs.slice(0, -slicedEnding.length) !== name) return null;
    const file = await files.get(running.id);
    const plate = file?.plates.find((one) => one.plate === running.plate);
    if (file === null || plate === undefined) return null;
    return { title: file.title, plate: plate.plate, minutes: plate.minutes, grams: plate.grams, filaments: plate.filaments.map((one) => ({ type: one.type, colour: one.colour, grams: one.grams })) };
  }

  const prints = createPrintHistory({ dir: printerDir(options.dir), frames, now, newId: options.newId, sliced: slicedFor, quiet: options.quiet, log: (event) => options.log?.warn?.({ printer: { event: `past prints: ${event}` } }, "printer history") });
  const plugConfig = options.settings.plug;
  const power = plugConfig === undefined ? null : createPower({ plug: options.plug ?? (plugConfig.settings === null ? null : createShellyPlug({ settings: plugConfig.settings })), config: plugConfig, file: join(printerDir(options.dir), powerFileName), now, shut: options.shut, link: seen, heard: (field) => link?.heard(field) === true, sending: () => starter?.sending() === true, prints, events: options.events, log: (event) => options.log?.info?.({ printer: { event: `power: ${event}` } }, "printer power") });
  const costs = createPrintCosts({ pencePerKwh: plugConfig?.pencePerKwh ?? null });
  const upkeepFile = join(printerDir(options.dir), upkeepFileName);
  const upkeep = createUpkeep({ file: upkeepFile, now, hours: () => prints.hours(), hoursKnown: () => !prints.damaged(), send: options.send, log: (event) => options.log?.warn?.({ printer: { event: `upkeep: ${event}` } }, "printer upkeep") });
  const quiet = link === null ? null : createQuiet({
    file: join(printerDir(options.dir), quietFileName),
    now,
    bedtime: () => options.mode?.() === "bedtime",
    facts: () => {
      const view = seen() ?? link.view();
      return { live: view.live && link.knowsState(), state: view.printer?.state ?? null, speed: view.printer?.speed ?? null, standing: view.mode.speed.state, print: prints.current()?.id ?? null };
    },
    send: async (to) => {
      const built = speedCommand(to);
      return built.ok && (await link.send(built.command)).ok;
    },
    refusedWhy: () => link.view().mode.speed.why,
    log: (event) => options.log?.info?.({ printer: { event: `quiet: ${event}` } }, "printer quiet"),
  });
  const loading = Promise.all([prints.load().catch(() => undefined).then(() => upkeep.load().catch(() => undefined)), power?.load().catch(() => undefined), quiet?.load().catch(() => undefined)]).then(() => undefined);
  prints.onStart(() => void options.events?.post("print.started", {}));
  prints.onEnd((record) => {
    if (record.result === "finished") options.events?.post("print.finished", { minutes: Math.min(1000, record.minutes ?? 0) });
    if (record.result === "failed") options.events?.post("print.failed", {});
    const note = power === null ? printNotification(record) : power.failedNote(printNotification(record), record);
    if (note !== null) void options.send?.(note).catch(() => undefined);
  });

  const lapses = createLapses({ dir: printerDir(options.dir), now });
  const lapseTidy = () => prints.list().then((list) => (prints.damaged() ? [] : lapses.tidy(new Set(list.map((one) => one.id))))).catch(() => []);
  prints.onLayer((record, layer) => void lapses.layer(record.id, layer, record.layers, camera?.latest() ?? null).catch(() => undefined));
  prints.onEnd((record) => void (async () => lapses.close(record.id, record.frame ? await frames.read(record.id) : null))().catch(() => undefined).then(lapseTidy));

  const watcher = options.watch === undefined || link === null ? undefined : createPrintWatch({
    settings: options.watch,
    now,
    print: () => {
      const record = prints.current();
      const view = seen();
      const printer = view?.printer ?? null;
      return record === null ? null : printer === null || view?.live !== true ? { id: record.id, state: "unknown", layer: null, layers: null } : { id: record.id, state: printer.state, layer: printer.layer, layers: printer.layers };
    },
    frame: () => camera?.latest() ?? null,
    control: () => (link.view().live ? link.view().mode.control.state : null),
    pause: async () => (await link.send(pause())).ok,
    ping: (note) => void options.send?.(note).catch(() => undefined),
    event: (kind) => void options.events?.post(kind, {}),
    shut: options.shut,
    log: (event) => options.log?.info?.({ printer: { event: `watch: ${event}` } }, "printer watch"),
  });

  function endedNow(): PrintRecord | null {
    const printer = seen()?.printer ?? null;
    if (printer === null || (printer.state !== "finished" && printer.state !== "failed")) return null;
    const record = prints.last();
    const name = printer.name ?? printer.file;
    return record !== null && (name === null || record.name === null || record.name === name) ? record : null;
  }

  function facts() {
    const record = endedNow();
    const ended = record === null || record.endedAt === null || record.unseenEnd === true ? null : { result: record.result, at: record.endedAt };
    return { waiting: options.settings.waiting, link: seen(), plate: plateId(), camera: camera === null ? null : { ...camera.view(), last: record === null || !record.frame || record.endedAt === null ? null : { id: record.id, at: record.endedAt } }, ended, power: power?.view() ?? null, upkeep: upkeep.brief(), quiet: quiet?.view() ?? null };
  }

  function watchPrints(): void {
    const view = link?.view();
    if (options.shut() || view?.live !== true || view.printer === null || view.printer.state === "unknown") return;
    const at = now();
    if (watchedAt !== null) unwatched = Math.max(unwatched, at - watchedAt);
    watchedAt = at;
    prints.watch(view.printer, () => camera?.latest()?.jpeg ?? null, unwatched <= unwatchedMs);
    if (link?.knowsState() === true) unwatched = 0;
  }

  function tick(): void {
    lab?.tick(now());
    link?.tick();
    watchPrints();
    camera?.tick();
    watcher?.tick();
    power?.tick();
    upkeep.tick();
    quiet?.tick();
  }

  return {
    runningPlate,
    link,
    camera,
    frames,
    lapses,
    watcher,
    prints,
    power,
    costs,
    upkeep,
    upkeepFile,
    quiet,
    printsFile: join(printerDir(options.dir), historyName),
    ready: () => loading,
    tick,
    files,
    filesManifest: join(printerDir(options.dir), manifestName),
    control: { link, files, starter, facts, quiet, timing: (minutes) => (options.day === undefined ? null : planPrint(now(), minutes, options.day())) },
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
      camera?.stop();
    },
    watch: {
      facts,
      cameraFrame() {
        if (camera === null) return null;
        camera.watched();
        return camera.latest();
      },
      async lastFrame() {
        const record = endedNow();
        if (record === null || !record.frame || record.endedAt === null) return null;
        const jpeg = await frames.read(record.id);
        return jpeg === null ? null : { jpeg, at: Date.parse(record.endedAt), id: record.id };
      },
      prints,
      costs,
      printFrame: (id) => frames.read(id),
      async plate() {
        const found = plateNow();
        if (found === null) return null;
        const png = await files.picture(found.id, found.plate);
        return png === null ? null : { id: plateId() ?? "", png };
      },
      async trustAgain() {
        if (link === null) return "nothing";
        const problem = link.view().problem;
        if (problem !== certificateChanged && problem !== pinUnreadable && problem !== pinNotSaved && problem !== notTrustedYet) return "nothing";
        try {
          await trustAgain(pin, link, approval);
        } catch {
          return "failed";
        }
        link.tick();
        return "done";
      },
    },
  };
}

export type PrinterWiring = { prefix: string; config: Config; parts?: PrinterParts; dir?: string; guest: () => boolean; locked: () => boolean; phoneLogin?: (request: FastifyRequest) => Promise<string | null> };
export type PrinterSetUp = { parts?: PrinterParts; wallPage: (() => Promise<PrinterWallPage>) | undefined; lapsePage?: () => Promise<LapseWallPage>; stores: PersonalStore[]; receiveSliced: PrinterParts["receiveSliced"] | undefined };

export function setUpPrinter(app: FastifyInstance, wiring: PrinterWiring): PrinterSetUp {
  const parts = wiring.config.printer === undefined ? undefined : (wiring.parts ?? createPrinterParts({ settings: wiring.config.printer, shut: wiring.locked, watch: wiring.config.printWatch?.settings, dir: wiring.dir }));
  const origins = ownOrigins(wiring.config.hubHostname);
  app.register(printerRoutes, { prefix: wiring.prefix, on: parts !== undefined, watch: parts?.watch, guest: wiring.guest, locked: wiring.locked, origins });
  app.register(printerControlRoutes, { prefix: wiring.prefix, on: parts !== undefined, control: parts?.control, guest: wiring.guest, locked: wiring.locked, origins, who: async (request) => (await wiring.phoneLogin?.(request)) ?? "login" });
  app.register(watchRoutes, { prefix: wiring.prefix, on: parts !== undefined, watcher: wiring.config.printWatch === undefined ? undefined : parts?.watcher, guest: wiring.guest, locked: wiring.locked });
  app.register(lapseRoutes, { prefix: wiring.prefix, on: parts !== undefined, watch: parts, guest: wiring.guest, locked: wiring.locked });
  app.register(printerPowerRoutes, { prefix: wiring.prefix, on: parts !== undefined, power: parts?.power ?? null, guest: wiring.guest, locked: wiring.locked, origins });
  app.register(printerUpkeepRoutes, { prefix: wiring.prefix, on: parts !== undefined, upkeep: parts?.upkeep, guest: wiring.guest, locked: wiring.locked, origins });
  if (parts === undefined) return { wallPage: undefined, stores: [], receiveSliced: undefined };
  app.addHook("onClose", async () => parts.stop());
  return { parts, wallPage: async () => printerWallPage(parts.watch.facts(), wiring.guest()), lapsePage: async () => lapseWallPage(parts, wiring.guest()), stores: [printFilesStore(parts.files, parts.filesManifest), printFramesStore(parts.frames), pastPrintsStore(parts.prints, parts.printsFile, () => parts.lapses.tidy(new Set(parts.prints.current() === null ? [] : [(parts.prints.current() as PrintRecord).id]))), printLapsesStore(parts.lapses), printerUpkeepStore(parts.upkeep, parts.upkeepFile)], receiveSliced: parts.receiveSliced };
}
