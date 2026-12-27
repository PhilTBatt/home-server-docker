import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import type { Config } from "../../config.js";
import { dataDir } from "../modes/setup.js";
import type { Notification } from "../notify/notifier.js";
import type { PersonalStore } from "../privacy/stores.js";
import type { PrinterParts } from "../printer/setup.js";
import type { SensorParts } from "../sensors/setup.js";
import { ownOrigins } from "../settings/flip.js";
import { boxBoard, climateStep, dampNotification, outNotification, type BoxReading } from "./climate.js";
import { filamentDealsHook } from "./deals.js";
import { filamentStore } from "./privacy.js";
import { filamentRoutes } from "./routes.js";
import { defaultDryHumidity, defaultLowGrams, type FilamentSettings } from "./settings.js";
import { createStock, stockFileName, type Stock } from "./stock.js";
import { activePosition, filamentView, type FilamentView } from "./view.js";

export const climateEveryMs = 60_000;

export type FilamentParts = { stock: Stock; file: string; view(): FilamentView; tick(): Promise<void>; ready(): Promise<void>; start(): void; stop(): void };
export type FilamentPartsOptions = { settings: FilamentSettings; printer: Pick<PrinterParts, "prints" | "costs" | "link">; sensors?: Pick<SensorParts, "sensors">; shut: () => boolean; dir?: string; dealsDir?: string | null; now?: () => number; newId?: () => string; send?: (notification: Notification) => Promise<void>; log?: (event: string) => void };

export function createFilamentParts(options: FilamentPartsOptions): FilamentParts {
  const now = options.now ?? (() => Date.now());
  const file = join(options.dir ?? dataDir, stockFileName);
  const printing = () => {
    const record = options.printer.prints.current();
    return record === null ? null : { id: record.id, percent: record.percent };
  };
  const stock = createStock({ file, now, newId: options.newId, log: (event) => options.log?.(`stock: ${event}`), printing });
  const hook = options.dealsDir === null || options.dealsDir === undefined ? null : filamentDealsHook({ dir: options.dealsDir, lowGrams: options.settings.lowGrams, note: (event) => options.log?.(`deals: ${event}`) });
  let timer: NodeJS.Timeout | null = null;
  let ticking = false;

  function reading(): BoxReading | null {
    const latest = options.sensors?.sensors.first("filament") ?? options.sensors?.sensors.latest(boxBoard) ?? null;
    return latest === null ? null : { at: latest.at, humidity: latest.humidity, temp: latest.temp };
  }

  const loading = stock
    .load()
    .catch(() => undefined)
    .then(() => (hook === null || stock.damaged() ? undefined : hook(stock.spools())));
  if (hook !== null) stock.onChange((spools) => void hook(spools));
  options.printer.costs.useFilament((print) => stock.costOf(print.id));
  const drawing = () => activePosition(options.printer.link?.view().printer ?? null);
  options.printer.prints.onStart((record) => void stock.started(record.id, drawing()).catch(() => undefined));
  options.printer.prints.onLayer((record) => {
    const position = drawing();
    if (position !== null) void stock.seen(record.id, position).catch(() => undefined);
  });
  options.printer.prints.onEnd((record) => void stock.ended({ id: record.id, result: record.result, grams: record.grams, percent: record.percent, filaments: record.filaments }, drawing()).catch(() => undefined));

  async function tick(): Promise<void> {
    if (ticking || options.shut() || stock.damaged()) return;
    ticking = true;
    try {
      await loading;
      const step = climateStep(now(), stock.spools(), stock.box(), reading(), options.settings.dryHumidity);
      if (!step.boxChanged && step.out.length === 0) return;
      const toldOut = step.out.map((spool) => spool.id);
      if (!(await stock.mark({ box: step.box, toldOut }))) return;
      const sent = async (note: Notification | null) => note === null || options.send === undefined || (await options.send(note).then(() => true, () => false));
      const [damp, out] = await Promise.all([sent(step.damp ? dampNotification(options.settings.dryHumidity) : null), sent(outNotification(step.out))]);
      if (!damp) await stock.mark({ box: { ...stock.box(), told: false } });
      if (!out) await stock.mark({ toldOut, told: false });
    } finally {
      ticking = false;
    }
  }

  return {
    stock,
    file,
    view: () => filamentView(now(), { spools: stock.spools(), uncounted: stock.uncounted(), box: stock.box(), reading: reading(), sensors: options.sensors !== undefined, printer: options.printer.link?.view().printer ?? null, damaged: stock.damaged(), dryHumidity: options.settings.dryHumidity, lowGrams: options.settings.lowGrams, deals: hook !== null }),
    tick,
    ready: () => loading,
    start() {
      if (timer !== null) return;
      timer = setInterval(() => void tick().catch(() => undefined), climateEveryMs);
      timer.unref();
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    },
  };
}

export type FilamentWiring = { prefix: string; config: Config; parts?: FilamentParts; printer: PrinterParts | undefined; sensors: SensorParts | undefined; guest: () => boolean; locked: () => boolean; send?: (notification: Notification) => Promise<void>; dir?: string; dealsDir?: string | null };
export type FilamentSetUp = { parts: FilamentParts | undefined; stores: PersonalStore[] };

export function setUpFilament(app: FastifyInstance, wiring: FilamentWiring): FilamentSetUp {
  const settings = wiring.config.filament ?? { dryHumidity: defaultDryHumidity, lowGrams: defaultLowGrams };
  const parts = wiring.printer === undefined ? undefined : (wiring.parts ?? createFilamentParts({ settings, printer: wiring.printer, sensors: wiring.sensors, shut: wiring.locked, dir: wiring.dir, dealsDir: wiring.dealsDir === undefined ? (wiring.config.features.deals ? "/deals" : null) : wiring.dealsDir, send: wiring.send, log: (event) => app.log.info({ filament: { event } }, "filament") }));
  app.register(filamentRoutes, { prefix: wiring.prefix, on: parts !== undefined, stock: parts?.stock, view: parts === undefined ? undefined : () => parts.view(), lowGrams: settings.lowGrams, guest: wiring.guest, locked: wiring.locked, origins: ownOrigins(wiring.config.hubHostname) });
  if (parts === undefined) return { parts: undefined, stores: [] };
  parts.start();
  app.addHook("onClose", async () => parts.stop());
  return { parts, stores: [filamentStore(parts.stock, parts.file)] };
}
