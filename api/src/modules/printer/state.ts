import { cutWhole, lineBreaks, unseenCharacters } from "../../unseen.js";
import { speedNames, type Speed } from "./commands.js";
import { faultsOf, type Fault } from "./errors.js";

export type PrintState = "idle" | "preparing" | "printing" | "paused" | "finished" | "failed" | "unknown";
export type Heat = { now: number | null; target: number | null };
export type Spool = { type: string | null; colour: string | null; bambu: boolean; remain: number | "unknown" };
export type Tray = Spool & { slot: number; empty: boolean; active: boolean };
export type Ams = { id: number; trays: Tray[] };
export type PrinterView = {
  state: PrintState;
  word: string;
  stage: string | null;
  percent: number | null;
  layer: number | null;
  layers: number | null;
  minutesLeft: number | null;
  doneAt: string | null;
  doneClock: string | null;
  nozzle: Heat;
  bed: Heat;
  heating: boolean;
  updating: boolean | null;
  name: string | null;
  file: string | null;
  external: (Spool & { active: boolean }) | null;
  ams: Ams[];
  light: "on" | "off" | null;
  speed: Speed | null;
  wifi: number | null;
  nozzleDiameter: number | null;
  firmware: string | null;
  errors: Fault[];
  reports: number;
  full: boolean;
  lastReportAt: string | null;
};
export type Taken = "report" | "version" | "ignored" | "too much";
export type PrinterState = { take(message: unknown, now: number): Taken; view(now: number): PrinterView; printing(): boolean; forget(): void };

export const mostNodes = 4000;
export const mostDepth = 8;
export const mostText = 512;
export const mostKey = 64;
export const mostName = 80;
export const mostType = 24;
export const mostAms = 4;
export const mostTrays = 4;
export const hottest = 600;
export const externalTray = 254;

export const words: Record<PrintState, string> = { idle: "Idle", preparing: "Preparing", printing: "Printing", paused: "Paused", finished: "Finished", failed: "Failed", unknown: "Unknown" };

export const stages: Record<number, string> = {
  1: "levelling the bed",
  2: "heating the bed",
  3: "checking the frame",
  4: "changing filament",
  5: "paused by the file",
  6: "filament ran out",
  7: "heating the nozzle",
  8: "calibrating extrusion",
  9: "scanning the bed",
  10: "checking the first layer",
  11: "checking the build plate",
  13: "homing",
  14: "cleaning the nozzle",
  15: "checking the nozzle's temperature",
  16: "paused by someone",
  17: "a cover came off",
  19: "calibrating flow",
  20: "the nozzle's temperature went wrong",
  21: "the bed's temperature went wrong",
  22: "unloading filament",
  23: "paused at a skipped step",
  24: "loading filament",
  25: "calibrating the motors",
  26: "lost the AMS",
  27: "a fan is too slow",
  30: "paused by the file",
  32: "filament round the nozzle",
  33: "the cutter is stuck",
  34: "the first layer looks wrong",
  35: "the nozzle is clogged",
};
export const gettingReady: readonly number[] = [1, 2, 3, 7, 8, 9, 11, 13, 14, 15, 19, 25];

export const updateAtRest: readonly string[] = ["", "IDLE", "UPGRADE_SUCCESS", "UPGRADE_FAIL", "DOWNLOAD_FAIL", "FLASH_FAIL"];

export const jobFields = ["mc_percent", "layer_num", "total_layer_num", "mc_remaining_time"] as const;

type Raw = Record<string, unknown>;

const refusedKeys = new Set(["__proto__", "constructor", "prototype"]);
const london = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function blank(): Raw {
  return Object.create(null) as Raw;
}

function isObject(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function nodesIn(value: unknown, depth = 0): number {
  if (depth > mostDepth) return Number.POSITIVE_INFINITY;
  if (Array.isArray(value)) {
    let count = 1;
    for (const item of value) {
      count += nodesIn(item, depth + 1);
      if (count > mostNodes) return count;
    }
    return count;
  }
  if (isObject(value)) {
    let count = 1;
    for (const key of Object.keys(value)) {
      count += nodesIn(value[key], depth + 1);
      if (count > mostNodes) return count;
    }
    return count;
  }
  return 1;
}

function copied(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(copied);
  if (isObject(value)) return merged(blank(), value);
  if (typeof value === "string") return cutWhole(value, mostText);
  return typeof value === "number" || typeof value === "boolean" ? value : null;
}

function keyOf(items: unknown[]): "id" | "node" | null {
  if (items.length === 0 || !items.every(isObject)) return null;
  for (const key of ["id", "node"] as const) {
    if (items.every((item) => typeof (item as Raw)[key] === "string" || typeof (item as Raw)[key] === "number")) return key;
  }
  return null;
}

function emptied(name: string, item: Raw): boolean {
  return name === "tray" && !Object.keys(item).some((key) => key.startsWith("tray_") || key === "remain");
}

function mergedList(name: string, before: unknown, patch: unknown[]): unknown[] {
  const key = keyOf(patch);
  if (key === null || !Array.isArray(before) || keyOf(before) !== key) return patch.map(copied);
  const list = [...(before as Raw[])];
  for (const item of patch as Raw[]) {
    const at = list.findIndex((other) => String(other[key]) === String(item[key]));
    if (at === -1) list.push(copied(item) as Raw);
    else list[at] = emptied(name, item) ? (copied(item) as Raw) : merged(list[at], item);
  }
  return list;
}

export function merged(target: Raw, patch: Raw): Raw {
  for (const key of Object.keys(patch)) {
    if (refusedKeys.has(key) || key.length > mostKey) continue;
    const value = patch[key];
    if (Array.isArray(value)) target[key] = mergedList(key, target[key], value);
    else if (isObject(value)) target[key] = merged(isObject(target[key]) ? (target[key] as Raw) : blank(), value);
    else target[key] = copied(value);
  }
  return target;
}

export function printName(value: unknown, most: number = mostName): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(lineBreaks, " ").replace(unseenCharacters, "").replace(/\s+/g, " ").trim();
  return clean === "" ? null : cutWhole(clean, most).trimEnd();
}

function number(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && /^-?\d{1,6}(\.\d{1,4})?$/.test(value)) return Number(value);
  return null;
}

function whole(value: unknown, least: number, most: number): number | null {
  const read = number(value);
  return read !== null && Number.isInteger(read) && read >= least && read <= most ? read : null;
}

function degrees(value: unknown): number | null {
  const read = number(value);
  return read !== null && read >= 0 && read <= hottest ? Math.round(read * 10) / 10 : null;
}

function colour(value: unknown): string | null {
  return typeof value === "string" && /^[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/.test(value) ? `#${value.slice(0, 6).toUpperCase()}` : null;
}

function tagged(value: unknown): boolean {
  return typeof value === "string" && /^[0-9A-Fa-f]{8,32}$/.test(value) && /[1-9A-Fa-f]/.test(value);
}

function filamentType(value: unknown): string | null {
  const name = printName(value, mostType);
  return name !== null && /^[A-Za-z0-9 +_.-]+$/.test(name) ? name : null;
}

export function spoolOf(tray: unknown): Spool | null {
  if (!isObject(tray)) return null;
  const type = filamentType(tray.tray_type);
  if (type === null) return null;
  const bambu = tagged(tray.tray_uuid) || tagged(tray.tag_uid);
  const left = whole(tray.remain, 0, 100);
  return { type, colour: colour(tray.tray_color), bambu, remain: bambu && left !== null ? left : "unknown" };
}

type Held = { nozzle: number | null; bed: number | null; percent: number | null; layer: number | null; layers: number | null; left: number | null; leftAt: number | null };

function nothingHeld(): Held {
  return { nozzle: null, bed: null, percent: null, layer: null, layers: null, left: null, leftAt: null };
}

function updatingOf(value: unknown): boolean | null {
  if (!isObject(value) || typeof value.status !== "string") return null;
  return !updateAtRest.includes(value.status.trim().toUpperCase());
}

function stateOf(gcodeState: unknown, stage: number | null): PrintState {
  if (gcodeState === "IDLE") return "idle";
  if (gcodeState === "PREPARE" || gcodeState === "SLICING") return "preparing";
  if (gcodeState === "RUNNING") return stage !== null && gettingReady.includes(stage) ? "preparing" : "printing";
  if (gcodeState === "PAUSE") return "paused";
  if (gcodeState === "FINISH") return "finished";
  if (gcodeState === "FAILED") return "failed";
  return "unknown";
}

export function createPrinterState(): PrinterState {
  let print = blank();
  let held = nothingHeld();
  let firmware: string | null = null;
  let reports = 0;
  let full = false;
  let lastReportAt: number | null = null;
  let lastGcodeState: unknown = undefined;

  function going(): boolean {
    return print.gcode_state === "RUNNING" || print.gcode_state === "PAUSE";
  }

  function hold(patch: Raw, now: number): void {
    const was = lastGcodeState;
    const is = print.gcode_state;
    lastGcodeState = is;
    const fresh = is !== was && (is === "PREPARE" || is === "SLICING" || (is === "RUNNING" && was !== "PAUSE" && was !== "PREPARE" && was !== "SLICING" && was !== undefined));
    if (fresh) {
      held = { ...nothingHeld(), nozzle: held.nozzle, bed: held.bed };
      for (const key of jobFields) if (!Object.hasOwn(patch, key)) delete print[key];
    }
    const nozzle = degrees(print.nozzle_temper);
    if (nozzle !== null && nozzle > 0) held.nozzle = nozzle;
    const bed = degrees(print.bed_temper);
    if (bed !== null && bed > 0) held.bed = bed;
    const busy = going();
    const percent = whole(print.mc_percent, 0, 100);
    if (percent !== null && !(percent === 0 && busy && (held.percent ?? 0) > 0)) held.percent = percent;
    const layer = whole(print.layer_num, 0, 100_000);
    if (layer !== null && !(layer === 0 && busy && (held.layer ?? 0) > 0)) held.layer = layer;
    const layers = whole(print.total_layer_num, 0, 100_000);
    if (layers !== null && !(layers === 0 && (busy || is === "PREPARE") && (held.layers ?? 0) > 0)) held.layers = layers;
    if (was === "PAUSE" && is === "RUNNING" && held.left !== null) held.leftAt = now;
    if (Object.hasOwn(patch, "mc_remaining_time") || held.left === null) {
      const left = whole(print.mc_remaining_time, 0, 100_000);
      if (left !== null && !(left === 0 && busy && (held.percent ?? 0) < 100 && (held.left ?? 0) > 0)) {
        held.left = left;
        held.leftAt = now;
      }
    }
  }

  function version(info: Raw): Taken {
    if (info.command !== "get_version" || !Array.isArray(info.module)) return "ignored";
    for (const part of info.module.slice(0, 20)) {
      if (isObject(part) && part.name === "ota" && typeof part.sw_ver === "string" && /^\d{2}\.\d{2}\.\d{2}\.\d{2}$/.test(part.sw_ver)) {
        firmware = part.sw_ver;
        return "version";
      }
    }
    return "ignored";
  }

  function trays(using: number | null): Ams[] {
    const units = isObject(print.ams) && Array.isArray(print.ams.ams) ? print.ams.ams : [];
    const list: Ams[] = [];
    for (const unit of units.slice(0, mostAms)) {
      if (!isObject(unit)) continue;
      const id = whole(unit.id, 0, mostAms - 1);
      if (id === null) continue;
      const found: Tray[] = [];
      for (const tray of Array.isArray(unit.tray) ? unit.tray.slice(0, mostTrays) : []) {
        if (!isObject(tray)) continue;
        const slot = whole(tray.id, 0, mostTrays - 1);
        if (slot === null) continue;
        const spool = spoolOf(tray);
        found.push({ slot, empty: spool === null, active: using === id * 4 + slot, ...(spool ?? { type: null, colour: null, bambu: false, remain: "unknown" as const }) });
      }
      list.push({ id, trays: found });
    }
    return list;
  }

  return {
    printing: going,
    forget() {
      print = blank();
      held = nothingHeld();
      firmware = null;
      reports = 0;
      full = false;
      lastReportAt = null;
      lastGcodeState = undefined;
    },
    take(message, now) {
      if (!isObject(message)) return "ignored";
      if (isObject(message.info)) return nodesIn(message.info) > mostNodes ? "too much" : version(message.info);
      const patch = message.print;
      if (!isObject(patch) || patch.command !== "push_status") return "ignored";
      if (nodesIn(patch) > mostNodes) return "too much";
      merged(print, patch);
      reports += 1;
      lastReportAt = now;
      if (Object.hasOwn(patch, "gcode_state") && Object.hasOwn(patch, "nozzle_temper") && Object.hasOwn(patch, "lights_report")) full = true;
      hold(patch, now);
      return "report";
    },
    view(now) {
      const stageNumber = whole(print.stg_cur, -1, 255);
      const state = stateOf(print.gcode_state, stageNumber);
      const stage = (state === "preparing" || state === "printing" || state === "paused") && stageNumber !== null && Object.hasOwn(stages, stageNumber) ? stages[stageNumber] : null;
      const busy = state === "preparing" || state === "printing" || state === "paused";
      const left = busy ? held.left : state === "finished" ? 0 : null;
      const from = state === "paused" || held.leftAt === null ? now : held.leftAt;
      const done = busy && left !== null ? new Date(Math.max(now, from + left * 60_000)) : null;
      const nozzle = { now: held.nozzle, target: degrees(print.nozzle_target_temper) };
      const bed = { now: held.bed, target: degrees(print.bed_target_temper) };
      const heating = ((nozzle.target ?? 0) > 0 && nozzle.now !== null && nozzle.now < nozzle.target! - 3) || ((bed.target ?? 0) > 0 && bed.now !== null && bed.now < bed.target! - 2);
      const trayNow = whole(isObject(print.ams) ? print.ams.tray_now : undefined, 0, 255);
      const externalSpool = spoolOf(print.vt_tray);
      const lamp = Array.isArray(print.lights_report) ? print.lights_report.find((entry) => isObject(entry) && entry.node === "chamber_light") : undefined;
      const lampMode = isObject(lamp) ? lamp.mode : undefined;
      const level = whole(print.spd_lvl, 1, 4);
      const signal = typeof print.wifi_signal === "string" ? /^(-\d{1,3})dBm$/.exec(print.wifi_signal) : null;
      const diameter = number(print.nozzle_diameter);
      return {
        state,
        word: words[state],
        stage,
        percent: state === "idle" || state === "unknown" ? null : held.percent,
        layer: state === "idle" || state === "unknown" ? null : held.layer,
        layers: state === "idle" || state === "unknown" ? null : held.layers,
        minutesLeft: left,
        doneAt: done === null ? null : done.toISOString(),
        doneClock: done === null ? null : london.format(done),
        nozzle,
        bed,
        heating,
        updating: updatingOf(print.upgrade_state),
        name: state === "idle" || state === "unknown" ? null : printName(print.subtask_name),
        file: state === "idle" || state === "unknown" ? null : printName(print.gcode_file),
        external: externalSpool === null ? null : { ...externalSpool, active: trayNow === externalTray },
        ams: trays(trayNow),
        light: lampMode === "on" || lampMode === "flashing" ? "on" : lampMode === "off" ? "off" : null,
        speed: level === null ? null : speedNames[level - 1],
        wifi: signal === null ? null : Number(signal[1]),
        nozzleDiameter: diameter !== null && diameter > 0 && diameter <= 2 ? diameter : null,
        firmware,
        errors: faultsOf(print.hms, print.print_error),
        reports,
        full,
        lastReportAt: lastReportAt === null ? null : new Date(lastReportAt).toISOString(),
      };
    },
  };
}
