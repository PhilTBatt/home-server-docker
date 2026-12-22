import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import type { EventSink } from "../events/feed.js";
import type { Notification } from "../notify/notifier.js";
import type { PrintRecord, Prints } from "./history.js";
import type { LinkView, ReportField } from "./link.js";
import type { Plug, PlugConfig, PlugReading } from "./plug-settings.js";
import { busyStates, createPowerRule, offByHand, type Dropped, type RuleFacts, type Waiting } from "./power-rule.js";
import { clockOf } from "./view.js";

export type PowerFile = { v: 1; auto: boolean; keepOnce: boolean; cooling: boolean; meter: { id: string; wh: number } | null };
export type PowerOff = { allowed: boolean; why: string | null; confirm: "hot" | "unseen" | null };
export type PowerView = { waiting: readonly string[]; on: boolean | null; watts: number | null; problem: string | null; auto: boolean; keepOnce: boolean; coolBelow: number; line: string | null; last: string | null; off: PowerOff };
export type Turned = { ok: true } | { ok: false; code: number; line: string; confirm?: "hot" | "unseen" };
export type Power = {
  load(): Promise<void>;
  tick(): void;
  view(): PowerView;
  turn(on: boolean, confirm: unknown): Promise<Turned>;
  setAuto(on: boolean): Promise<boolean>;
  setKeep(on: boolean): Promise<boolean>;
  failedNote(note: Notification | null, record: Pick<PrintRecord, "result">): Notification | null;
  settled(): Promise<void>;
};
export type PowerOptions = { plug: Plug | null; config: PlugConfig; file: string; now: () => number; shut: () => boolean; link: () => LinkView | null; heard: (field: ReportField) => boolean; sending: () => boolean; prints: Prints; events?: EventSink; log?: (event: string) => void; save?: (file: string, text: string) => Promise<void> };

export const powerFileName = "power.json";
export const readEveryMs = 10_000;
export const readingFreshMs = 35_000;
export const retryCutMs = 30_000;
export const meterFreshMs = 3_000;
export const problemAfter = 3;
export const lines = {
  waitingFor: (names: readonly string[]) => `Waiting for ${names.join(", ")} in api/.env`,
  locked: "The hub's locked down, so it isn't talking to the plug",
  quiet: "The plug isn't answering",
  password: "The plug wants a password the hub doesn't have, or the wrong one (PRINTER_PLUG_PASSWORD)",
  odd: "The plug answered with something the hub can't read",
  notSet: "The plug didn't switch",
  notKept: "The hub couldn't keep that",
  restarted: "Left on: the hub restarted before the print cooled",
  unseenEnd: "Left on: the print ended while the hub couldn't see it",
  leftOnAfterFail: " The printer's power has been left on so you can look.",
};
export const waitingLines: Record<Waiting, (below: number) => string> = {
  sending: () => "The hub is sending the next print, so the power stays on",
  plug: () => "A print finished. The hub can't read the plug, so the power stays on",
  unseen: () => "A print finished. The hub can't see the printer, so it won't cut the power",
  stale: () => "A print finished. The printer hasn't reported lately, so the power stays on",
  updating: () => "A print finished. The printer is updating itself, or hasn't said it isn't, so the power stays on",
  state: () => "A print finished. The hub isn't sure the printer is idle, so the power stays on",
  heater: () => "A print finished. A heater is still switched on, so the power stays on",
  hot: (below) => `A print finished. Turning off once the nozzle and bed are both under ${below}°`,
  cooling: (below) => `A print finished and it's under ${below}°. Turning off in a few minutes if it stays cool`,
};
export const droppedLines: Record<Dropped, string | null> = {
  busy: null,
  off: null,
  unticked: null,
  kept: "Left on this time, as you asked",
  "gave up": "Left on: the hub couldn't see the printer cool down within three hours of the print finishing",
  cut: null,
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readPowerFile(text: string): PowerFile | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).length !== 4 + (Object.hasOwn(value, "cooling") ? 1 : 0) || value.v !== 1 || typeof value.auto !== "boolean" || typeof value.keepOnce !== "boolean") return null;
  const cooling = value.cooling ?? false;
  if (typeof cooling !== "boolean") return null;
  const meter = value.meter;
  if (meter === null) return { v: 1, auto: value.auto, keepOnce: value.keepOnce, cooling, meter: null };
  if (!isObject(meter) || Object.keys(meter).length !== 2 || typeof meter.id !== "string" || !/^[0-9a-f]{12}$/.test(meter.id) || typeof meter.wh !== "number" || !Number.isFinite(meter.wh) || meter.wh < 0) return null;
  return { v: 1, auto: value.auto, keepOnce: value.keepOnce, cooling, meter: { id: meter.id, wh: meter.wh } };
}

export function energyBetween(start: number, end: number): number | null {
  const used = Math.round((end - start) * 10) / 10;
  return Number.isFinite(used) && used >= 0 ? used : null;
}

export function createPower(options: PowerOptions): Power {
  const now = options.now;
  const plug = options.plug;
  const save = options.save ?? saveAtomically;
  const rule = createPowerRule({ coolBelow: options.config.coolBelow });
  let kept: PowerFile = { v: 1, auto: true, keepOnce: false, cooling: false, meter: null };
  let reading: { at: number; value: PlugReading } | null = null;
  let readAt: number | null = null;
  let fails = 0;
  let failWhy: string | null = null;
  let reads: Promise<PlugReading | null> | null = null;
  let cutting = false;
  let setting = false;
  let cutTriedAt: number | null = null;
  let last: string | null = null;
  let turn: Promise<unknown> = Promise.resolve();

  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  }

  async function persist(): Promise<boolean> {
    try {
      await mkdir(dirname(options.file), { recursive: true, mode: 0o700 });
      await save(options.file, `${JSON.stringify(kept)}\n`);
      return true;
    } catch {
      options.log?.("not kept");
      return false;
    }
  }

  function keepCooling(): void {
    const cooling = rule.view().armed;
    if (cooling === kept.cooling) return;
    kept = { ...kept, cooling };
    void inTurn(persist);
  }

  function fresh(): PlugReading | null {
    return reading !== null && now() - reading.at <= readingFreshMs && now() >= reading.at ? reading.value : null;
  }

  function read(): Promise<PlugReading | null> {
    if (plug === null || options.shut()) return Promise.resolve(null);
    if (setting) return Promise.resolve(fresh());
    if (reads !== null) return reads;
    readAt = now();
    const asked = plug.read().then(
      (value) => {
        reading = { at: now(), value };
        fails = 0;
        failWhy = null;
        return value;
      },
      (error: unknown) => {
        fails += 1;
        const why = (error as { why?: unknown } | null)?.why;
        failWhy = why === "password" ? lines.password : why === "odd reply" || why === "too big" ? lines.odd : lines.quiet;
        return null;
      },
    );
    reads = asked;
    void asked.finally(() => {
      if (reads === asked) reads = null;
    });
    return asked;
  }

  async function sure(): Promise<PlugReading | null> {
    if (reading !== null && now() - reading.at <= meterFreshMs && now() >= reading.at && reads === null) return reading.value;
    if (reads !== null) await reads;
    return read();
  }

  function facts(): RuleFacts {
    const link = options.link();
    const printer = link?.printer ?? null;
    const reportAt = printer?.lastReportAt === null || printer === null ? null : Date.parse(printer.lastReportAt);
    const state = printer !== null && (options.heard("gcode_state") || busyStates.includes(printer.state)) ? printer.state : null;
    const updating = options.heard("upgrade_state") || printer?.updating === true ? (printer?.updating ?? null) : null;
    const nozzle = options.heard("nozzle_temper") && options.heard("nozzle_target_temper") ? (printer?.nozzle ?? null) : null;
    const bed = options.heard("bed_temper") && options.heard("bed_target_temper") ? (printer?.bed ?? null) : null;
    return { live: link?.live === true && !options.shut(), sending: options.sending(), state, nozzle, bed, updating, reportAt: reportAt !== null && Number.isFinite(reportAt) ? reportAt : null, plugOn: fresh()?.on ?? null, auto: kept.auto };
  }

  async function set(on: boolean, by: "hub" | "phone", still: () => boolean): Promise<boolean> {
    if (plug === null || options.shut() || setting) return false;
    setting = true;
    try {
      if (reads !== null) await reads;
      if (options.shut() || !still()) return false;
      await plug.set(on);
    } catch {
      options.log?.(on ? "did not switch on" : "did not switch off");
      return false;
    } finally {
      setting = false;
    }
    reading = { at: now(), value: { on, watts: on ? (reading?.value.watts ?? 0) : 0, energyWh: reading?.value.energyWh ?? 0 } };
    readAt = null;
    options.events?.post("printer.power", { on, by });
    options.log?.(`switched ${on ? "on" : "off"} by the ${by}`);
    return true;
  }

  options.prints.onStart((record) => {
    rule.started();
    last = null;
    keepCooling();
    void inTurn(async () => {
      const value = record.joined === true ? null : await sure();
      kept = { ...kept, meter: value === null ? null : { id: record.id, wh: value.energyWh } };
      await persist();
    });
  });

  options.prints.onEnd((record) => {
    const outcome = rule.ended(record.result === "running" ? "unknown" : record.result, record.unseenEnd !== true, now(), { auto: kept.auto, keepOnce: kept.keepOnce });
    last = outcome === "failed" ? "Left on: the print failed, so the hub leaves the power alone until you turn it off" : outcome === "kept" ? droppedLines.kept : outcome === "ignored" && record.result === "finished" && kept.auto ? lines.unseenEnd : null;
    keepCooling();
    void inTurn(async () => {
      const meter = kept.meter;
      const value = meter !== null && meter.id === record.id && record.unseenEnd !== true ? await sure() : null;
      if (meter !== null && value !== null) await options.prints.note(record.id, { energyWh: energyBetween(meter.wh, value.energyWh) });
      kept = { ...kept, meter: null, keepOnce: record.result === "finished" || record.result === "failed" || record.result === "stopped" ? false : kept.keepOnce };
      await persist();
    });
  });

  function problem(): string | null {
    if (options.config.waiting.length > 0) return lines.waitingFor(options.config.waiting);
    if (options.shut()) return lines.locked;
    return fails >= problemAfter || (fresh() === null && failWhy !== null) ? (failWhy ?? lines.quiet) : null;
  }

  return {
    async load() {
      await inTurn(async () => {
        let text: string | null = null;
        try {
          text = await readFile(options.file, "utf8");
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") options.log?.("unreadable");
          else return;
        }
        const found = text === null ? null : readPowerFile(text);
        if (found === null) options.log?.("unreadable");
        kept = { ...(found ?? { v: 1, auto: false, keepOnce: false, meter: null }), cooling: false };
        if (found?.cooling !== true) return;
        last = lines.restarted;
        await persist();
      });
    },
    tick() {
      if (plug === null) return;
      if (options.shut()) {
        reading = null;
        return;
      }
      if (reads === null && (readAt === null || now() - readAt >= readEveryMs || now() < readAt)) void read();
      if (cutting || (cutTriedAt !== null && now() - cutTriedAt < retryCutMs && now() >= cutTriedAt)) return;
      const before = rule.view();
      if (rule.tick(now(), facts()) !== "cut") {
        const after = rule.view();
        if (before.armed && !after.armed && after.dropped !== null) last = droppedLines[after.dropped] ?? last;
        keepCooling();
        return;
      }
      cutting = true;
      cutTriedAt = now();
      void set(false, "hub", () => rule.tick(now(), facts()) === "cut")
        .then((done) => {
          if (!done) return;
          rule.done();
          keepCooling();
          last = `Turned off by the hub at ${clockOf(new Date(now()).toISOString())}, once the print had cooled`;
        })
        .finally(() => {
          cutting = false;
        });
    },
    view() {
      const value = fresh();
      const view = rule.view();
      const hand = offByHand(facts(), options.config.coolBelow, null);
      const off: PowerOff = hand.ok ? { allowed: true, why: null, confirm: null } : hand.why === "printing" ? { allowed: false, why: hand.line, confirm: null } : { allowed: true, why: hand.line, confirm: hand.confirm };
      return { waiting: options.config.waiting, on: value?.on ?? null, watts: value === null ? null : value.watts, problem: problem(), auto: kept.auto, keepOnce: kept.keepOnce, coolBelow: options.config.coolBelow, line: view.armed && view.why !== null ? waitingLines[view.why](options.config.coolBelow) : null, last: view.armed || ((last === lines.restarted || last === lines.unseenEnd) && value?.on !== true) ? null : last, off };
    },
    async turn(on, confirm) {
      if (plug === null) return { ok: false, code: 503, line: lines.waitingFor(options.config.waiting) };
      if (options.shut()) return { ok: false, code: 423, line: lines.locked };
      if (!on) {
        const hand = offByHand(facts(), options.config.coolBelow, confirm);
        if (!hand.ok) return hand.why === "printing" ? { ok: false, code: 409, line: hand.line } : { ok: false, code: 409, line: hand.line, confirm: hand.confirm };
      }
      if (!(await set(on, "phone", () => on || offByHand(facts(), options.config.coolBelow, confirm).ok))) return { ok: false, code: 502, line: lines.notSet };
      if (!on) rule.done();
      keepCooling();
      last = null;
      return { ok: true };
    },
    setAuto: (on) =>
      inTurn(async () => {
        kept = { ...kept, auto: on };
        return persist();
      }),
    setKeep: (on) =>
      inTurn(async () => {
        kept = { ...kept, keepOnce: on };
        if (on && rule.view().armed) {
          rule.keep();
          last = droppedLines.kept;
          kept = { ...kept, keepOnce: false, cooling: false };
        }
        return persist();
      }),
    failedNote(note, record) {
      if (note === null || record.result !== "failed" || plug === null || fresh()?.on !== true) return note;
      return { ...note, message: `${note.message}${lines.leftOnAfterFail}` };
    },
    settled: async () => {
      await inTurn(async () => undefined);
      if (reads !== null) await reads;
      await inTurn(async () => undefined);
    },
  };
}
