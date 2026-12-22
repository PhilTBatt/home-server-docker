import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import type { Config } from "../../config.js";
import type { FilamentParts } from "../filament/setup.js";
import type { ModelLibrary } from "../modellibrary/library.js";
import { dataDir } from "../modes/setup.js";
import type { PersonalStore } from "../privacy/stores.js";
import { sliced as slicedEnding } from "../printer/commands.js";
import { withFilament } from "../printer/cost.js";
import type { PrintRecord } from "../printer/history.js";
import type { PrinterParts } from "../printer/setup.js";
import type { PrintList } from "../printlist/printlist.js";
import { ownOrigins } from "../settings/flip.js";
import { createWorkshopLog, logFileName, mostTitle, tidied, type LogFilament, type LogModel, type LogPrint, type WorkshopLog } from "./log.js";
import { workshopLogStore } from "./privacy.js";
import { workshopLogRoutes } from "./routes.js";
import { readPrintSettings, speeds, type PrintSettings } from "./sliced-file.js";
import { logView, type LogView, type PrintFacts } from "./view.js";

export type LogParts = { log: WorkshopLog; file: string; view(words: readonly string[]): Promise<LogView>; printed(record: PrintRecord): Promise<void>; built(guide: { id: string; title: string; at?: number }): Promise<void>; ready(): Promise<void> };
type Ran = { file: { id: string; plate: number; path: string } | null; speed: string | null };
export type LogPartsOptions = { dir?: string; printer?: Pick<PrinterParts, "prints" | "costs" | "files" | "link" | "power">; filament?: Pick<FilamentParts, "stock">; library?: Pick<ModelLibrary, "list">; printList?: Pick<PrintList, "view">; now?: () => number; newId?: () => string; note?: (event: string) => void };

export function plainName(value: string): string {
  return value.toLowerCase().replace(/\.(gcode\.)?3mf$|\.stl$/g, "").replace(/[^a-z0-9]+/g, "");
}

export async function modelFor(names: readonly (string | null)[], library: Pick<ModelLibrary, "list"> | undefined, printList: Pick<PrintList, "view"> | undefined): Promise<LogModel | null> {
  const wanted = new Set(names.filter((name): name is string => name !== null).map(plainName).filter((name) => name.length >= 3));
  if (wanted.size === 0) return null;
  const models = (await library?.list().catch(() => [])) ?? [];
  const held = models.filter((model) => wanted.has(plainName(model.title)) || model.files.some((file) => wanted.has(plainName(file.name))));
  const title = (value: string): string => tidied(value, mostTitle) ?? "";
  if (held.length === 1 && title(held[0].title) !== "") return { kind: "library", id: held[0].id, title: title(held[0].title), by: "name" };
  const items = (await printList?.view().catch(() => null))?.items ?? [];
  const listed = items.filter((item) => wanted.has(plainName(item.text)) || (item.model !== null && wanted.has(plainName(item.model.title))));
  return listed.length === 1 && title(listed[0].text) !== "" ? { kind: "list", id: listed[0].id, title: title(listed[0].text), by: "name" } : null;
}

function joined(values: readonly (string | null)[], most: number): string | null {
  return tidied([...new Set(values.filter((value) => value !== null))].join(" and "), most) || null;
}

export function createLogParts(options: LogPartsOptions = {}): LogParts {
  const now = options.now ?? (() => Date.now());
  const dir = options.dir ?? dataDir;
  const log = createWorkshopLog({ dir, now, newId: options.newId, log: (event) => options.note?.(event) });
  const loading = log.load().catch(() => undefined);

  function ranAs(record: PrintRecord): Ran {
    const files = options.printer?.files;
    const running = files?.lastRunning() ?? null;
    const speed = options.printer?.link?.view().printer?.speed ?? null;
    const own = files !== undefined && running !== null && record.name !== null && running.sendAs.slice(0, -slicedEnding.length) === record.name;
    return { file: own ? { id: running.id, plate: running.plate, path: files.path(running.id) } : null, speed: speed !== null && speeds.includes(speed) ? speed : null };
  }

  async function settingsOf(ran: Ran): Promise<PrintSettings | null> {
    if (ran.file === null) return null;
    const { id, plate, path } = ran.file;
    const kept = (await options.printer?.files.get(id).catch(() => null)) ?? null;
    const used = kept?.plates.find((one) => one.plate === plate)?.filaments.filter((one) => one.grams !== 0) ?? [];
    const read = await readPrintSettings(path, used.map((one) => one.id)).catch(() => null);
    return read === null ? null : { ...read, speed: ran.speed };
  }

  function spoolFilament(id: string): LogFilament | null {
    const spools = options.filament?.stock.spoolsOf(id) ?? [];
    if (spools.length === 0) return null;
    return { type: joined(spools.map((spool) => spool.type), 24), colour: joined(spools.map((spool) => spool.colour.name), 40), hex: spools[0].colour.hex, brand: joined(spools.map((spool) => spool.brand), 40), spool: spools[0].id };
  }

  function filamentOf(record: PrintRecord): LogFilament {
    const own = spoolFilament(record.id);
    if (own !== null) return own;
    const type = record.loaded?.type ?? record.filaments[0]?.type ?? null;
    const hex = record.loaded?.colour ?? record.filaments[0]?.colour ?? null;
    return { type: type === null ? null : (tidied(type, 24) ?? null) || null, colour: null, hex: hex !== null && /^#[0-9A-F]{6}$/.test(hex) ? hex : null, brand: null, spool: null };
  }

  async function printed(record: PrintRecord): Promise<void> {
    if (record.result === "running" || record.endedAt === null) return;
    const ran = ranAs(record);
    await loading;
    await options.filament?.stock.settled().catch(() => undefined);
    const print: LogPrint = { id: record.id, name: record.name === null ? null : (tidied(record.name, 100) ?? null) || null, plate: record.plate, result: record.result, minutes: record.minutes, grams: record.grams, filament: filamentOf(record), settings: await settingsOf(ran), cost: null };
    const model = await modelFor([record.title, record.name], options.library, options.printList).catch(() => null);
    const made = await log.addPrint(print, record.title ?? record.name, model, record.endedAt);
    if (!made.ok && made.why !== "none") options.note?.(`a print's entry wasn't kept: ${made.why}`);
    await paid(record);
  }

  async function paid(record: PrintRecord): Promise<void> {
    const printer = options.printer;
    if (printer === undefined) return;
    await printer.power?.settled().catch(() => undefined);
    const cost = printer.costs.of((await printer.prints.get(record.id).catch(() => null)) ?? record, true);
    if (cost === null) return;
    await printer.prints.note(record.id, { pencePerKwh: cost.pencePerKwh, filamentPence: cost.filamentPence }).catch(() => false);
    await log.settle(record.id, { cost });
  }

  async function picked(id: string): Promise<void> {
    await loading;
    const filament = spoolFilament(id);
    if (filament === null) return;
    const filamentPence = options.filament?.stock.costOf(id) ?? null;
    await options.printer?.prints.note(id, { filamentPence }).catch(() => false);
    const was = log.entries().find((entry) => entry.print?.id === id)?.print?.cost ?? null;
    await log.settle(id, { filament, ...(was === null && filamentPence === null ? {} : { cost: withFilament(was, filamentPence) }) });
  }

  options.printer?.prints.onEnd((record) => void printed(record).catch(() => undefined));
  options.filament?.stock.onCounted((id) => void picked(id).catch(() => undefined));

  return {
    log,
    file: join(dir, logFileName),
    printed,
    ready: () => loading,
    async built(guide) {
      await loading;
      await log.addBuild(guide.title, /^[a-z0-9-]{1,40}$/.test(guide.id) ? guide.id : null, new Date(guide.at ?? now()).toISOString());
    },
    async view(words) {
      await loading;
      const facts = new Map<string, PrintFacts>();
      const printer = options.printer;
      if (printer !== undefined) for (const record of await printer.prints.list().catch(() => [])) facts.set(record.id, { cost: printer.costs.of(record), frame: record.frame });
      return logView(now(), log.entries(), facts, log.damaged(), words);
    },
  };
}

export type LogWiring = { prefix: string; config: Config; parts?: LogParts; printer: PrinterParts | undefined; filament: FilamentParts | undefined; library: ModelLibrary; printList: PrintList; guest: () => boolean; locked: () => boolean; dir?: string };

export function setUpWorkshopLog(app: FastifyInstance, wiring: LogWiring): { parts: LogParts; stores: PersonalStore[] } {
  const parts = wiring.parts ?? createLogParts({ dir: wiring.dir, printer: wiring.printer, filament: wiring.filament, library: wiring.library, printList: wiring.printList, note: (event) => app.log.warn({ workshopLog: { event } }, "workshop log") });
  app.register(workshopLogRoutes, { prefix: wiring.prefix, log: parts.log, view: (words) => parts.view(words), guest: wiring.guest, locked: wiring.locked, origins: ownOrigins(wiring.config.hubHostname) });
  return { parts, stores: [workshopLogStore(parts.log, parts.file)] };
}
