import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { dataDir } from "../modes/setup.js";
import { boardIdPattern, type Board, type BoardRole, type Boards } from "./boards.js";
import { humidityRange, lightRange, pressureRange, tempRange, type Post, type Readings } from "./reader.js";
import { kept as keptRecent, recentOf, type Point, type Recent } from "./recent.js";

export const readingsFile = join(dataDir, "sensor-readings.json");
export const gapMs = 2_000;
export const quietAfterMs = 5 * 60_000;
export const stepMs = 15 * 60_000;
export const keptMs = 48 * 60 * 60_000;
export const mostSteps = keptMs / stepMs;
export const mostFileBytes = 512 * 1024;

export type Latest = {
  board: string;
  at: string;
  temp: number | null;
  humidity: number | null;
  light: number | null;
  pressure: number | null;
  motion: { now: boolean; lastAt: string | null } | null;
  open: { now: boolean; since: string } | null;
};
export type Step = { at: string; temp: number | null; humidity: number | null; pressure: number | null };
export type Reading = { board: string; role: BoardRole; at: Date; readings: Readings; changed: { motion: boolean; open: boolean }; before: Latest | null; latest: Latest };
export type BoardView = { id: string; name: string; role: BoardRole; heardAt: string | null; quiet: boolean; temp: number | null; humidity: number | null; light: number | null; pressure: number | null; motion: Latest["motion"]; open: Latest["open"]; trend: Step[] };
export type Taken = "taken" | "fast" | "unknown";
export type SensorsNote = (facts: { event: "bad store" | "not saved" | "listener"; count: number }, line: string) => void;
export type Sensors = {
  load(): Promise<void>;
  take(post: Post, now: Date): Taken;
  latest(boardId: string): Latest | null;
  first(role: BoardRole, has?: (last: Latest) => boolean): Latest | null;
  heard(boardId: string, now: Date): boolean;
  onReading(listener: (reading: Reading) => void): () => void;
  view(now: Date): BoardView[];
  recent(boardId: string, now: Date, minutes: number): Recent | null;
  told(boardId: string): string | null;
  tell(boardId: string, since: string): void;
  tick(now: Date): Promise<void>;
  kept(): { items: number; oldest: string | null };
  forget(): Promise<void>;
};

type Open = { at: number; temp: number; temps: number; humidity: number; humidities: number; pressure: number; pressures: number };
type Kept = { last: Latest | null; steps: Step[]; told?: string };
type Held = Kept & { open: Open | null; takenAt: number; recent: Point[] };

const stamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const isStamp = (value: unknown): value is string => typeof value === "string" && stamp.test(value) && Number.isFinite(Date.parse(value));
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const numberOrNull = (value: unknown, range: readonly [number, number]) => value === null || (typeof value === "number" && Number.isFinite(value) && value >= range[0] && value <= range[1]);

const latestKeys = ["at,board,humidity,light,motion,open,temp", "at,board,humidity,light,motion,open,pressure,temp"];
const stepKeys = ["at,humidity,temp", "at,humidity,pressure,temp"];
const keptKeys = ["last,steps", "last,steps,told"];

function isLatest(value: unknown, id: string): value is Latest {
  if (!isRecord(value) || !latestKeys.includes(Object.keys(value).sort().join(","))) return false;
  if (value.board !== id || !isStamp(value.at) || !numberOrNull(value.temp, tempRange) || !numberOrNull(value.humidity, humidityRange) || !numberOrNull(value.light, lightRange) || !numberOrNull(value.pressure ?? null, pressureRange)) return false;
  const { motion, open } = value;
  if (motion !== null && !(isRecord(motion) && Object.keys(motion).sort().join(",") === "lastAt,now" && typeof motion.now === "boolean" && (motion.lastAt === null || isStamp(motion.lastAt)))) return false;
  return open === null || (isRecord(open) && Object.keys(open).sort().join(",") === "now,since" && typeof open.now === "boolean" && isStamp(open.since));
}

function isStep(value: unknown): value is Step {
  return isRecord(value) && stepKeys.includes(Object.keys(value).sort().join(",")) && isStamp(value.at) && numberOrNull(value.temp, tempRange) && numberOrNull(value.humidity, humidityRange) && numberOrNull(value.pressure ?? null, pressureRange);
}

export function readKept(text: string): Map<string, Kept> | null {
  if (text.length > mostFileBytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || Object.keys(parsed).sort().join(",") !== "boards,v" || parsed.v !== 1 || !isRecord(parsed.boards)) return null;
  const found = new Map<string, Kept>();
  for (const [id, one] of Object.entries(parsed.boards)) {
    if (!boardIdPattern.test(id) || !isRecord(one) || !keptKeys.includes(Object.keys(one).sort().join(",")) || !(one.told === undefined || isStamp(one.told))) return null;
    if (!(one.last === null || isLatest(one.last, id)) || !Array.isArray(one.steps) || one.steps.length > mostSteps || !one.steps.every(isStep)) return null;
    found.set(id, { last: one.last === null ? null : { ...(one.last as Latest), pressure: (one.last as Latest).pressure ?? null }, steps: (one.steps as Step[]).map((step) => ({ ...step, pressure: step.pressure ?? null })), ...(one.told === undefined ? {} : { told: one.told }) });
  }
  return found;
}

const tenth = (value: number) => Math.round(value * 10) / 10;

export function createSensors(options: { boards: Pick<Boards, "find" | "list" | "watch">; file?: string | null; save?: Save; read?: (file: string) => Promise<string>; note?: SensorsNote }): Sensors {
  const file = options.file === undefined ? readingsFile : options.file;
  const save = options.save ?? saveAtomically;
  const read = options.read ?? ((path: string) => readFile(path, "utf8"));
  const held = new Map<string, Held>();
  const listeners = new Set<(reading: Reading) => void>();
  let dirty = false;
  let turn: Promise<unknown> = Promise.resolve();

  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  };
  const closeStep = (one: Held) => {
    if (one.open === null) return;
    const step: Step = { at: new Date(one.open.at).toISOString(), temp: one.open.temps === 0 ? null : tenth(one.open.temp / one.open.temps), humidity: one.open.humidities === 0 ? null : tenth(one.open.humidity / one.open.humidities), pressure: one.open.pressures === 0 ? null : tenth(one.open.pressure / one.open.pressures) };
    one.open = null;
    if (step.temp === null && step.humidity === null && step.pressure === null) return;
    one.steps.push(step);
    dirty = true;
  };
  const trim = (one: Held, now: number) => {
    const from = now - keptMs;
    const kept = one.steps.filter((step) => Date.parse(step.at) >= from && Date.parse(step.at) <= now).slice(-mostSteps);
    if (kept.length !== one.steps.length) dirty = true;
    one.steps = kept;
  };
  const known = (id: string): Board | null => options.boards.find(id);

  options.boards.watch((id) => {
    if (held.delete(id)) dirty = true;
  });

  return {
    async load() {
      if (file === null) return;
      let text: string;
      try {
        text = await read(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") options.note?.({ event: "bad store", count: 0 }, "the kept sensor readings couldn't be read, so they start again from nothing");
        return;
      }
      const kept = readKept(text);
      if (kept === null) {
        options.note?.({ event: "bad store", count: 0 }, "the kept sensor readings couldn't be read, so they start again from nothing");
        return;
      }
      for (const [id, one] of kept) if (known(id) !== null) held.set(id, { ...one, open: null, takenAt: Number.NEGATIVE_INFINITY, recent: [] });
    },
    take(post, now) {
      const board = known(post.board);
      if (board === null) return "unknown";
      const at = now.getTime();
      const one = held.get(board.id) ?? { last: null, steps: [], open: null, takenAt: Number.NEGATIVE_INFINITY, recent: [] };
      if (at - one.takenAt < gapMs && at >= one.takenAt) return "fast";
      held.set(board.id, one);
      one.takenAt = at;
      const when = now.toISOString();
      const before = one.last;
      const { readings } = post;
      const motionChanged = readings.motion !== undefined && before?.motion?.now !== readings.motion;
      const openChanged = readings.open !== undefined && before?.open?.now !== readings.open;
      const latest: Latest = {
        board: board.id,
        at: when,
        temp: readings.temp ?? null,
        humidity: readings.humidity ?? null,
        light: readings.light ?? null,
        pressure: readings.pressure ?? null,
        motion: readings.motion === undefined ? null : { now: readings.motion, lastAt: readings.motion ? when : (before?.motion?.lastAt ?? null) },
        open: readings.open === undefined ? null : { now: readings.open, since: openChanged || before?.open == null ? when : before.open.since },
      };
      one.last = latest;
      if (readings.temp !== undefined || readings.humidity !== undefined || readings.light !== undefined || readings.pressure !== undefined) {
        one.recent = keptRecent([...one.recent, { at, ...(readings.temp === undefined ? {} : { temp: readings.temp }), ...(readings.humidity === undefined ? {} : { humidity: readings.humidity }), ...(readings.light === undefined ? {} : { light: readings.light }), ...(readings.pressure === undefined ? {} : { pressure: readings.pressure }) }], at);
      }
      if (openChanged) dirty = true;
      const stepAt = Math.floor(at / stepMs) * stepMs;
      if (one.open !== null && one.open.at !== stepAt) closeStep(one);
      if (readings.temp !== undefined || readings.humidity !== undefined || readings.pressure !== undefined) {
        one.open ??= { at: stepAt, temp: 0, temps: 0, humidity: 0, humidities: 0, pressure: 0, pressures: 0 };
        if (readings.pressure !== undefined) {
          one.open.pressure += readings.pressure;
          one.open.pressures++;
        }
        if (readings.temp !== undefined) {
          one.open.temp += readings.temp;
          one.open.temps++;
        }
        if (readings.humidity !== undefined) {
          one.open.humidity += readings.humidity;
          one.open.humidities++;
        }
      }
      const reading: Reading = { board: board.id, role: board.role, at: now, readings, changed: { motion: motionChanged, open: openChanged }, before, latest };
      for (const listener of [...listeners]) {
        try {
          listener(reading);
        } catch {
          options.note?.({ event: "listener", count: listeners.size }, "something listening to the sensors failed on a reading");
        }
      }
      return "taken";
    },
    latest: (boardId) => held.get(boardId)?.last ?? null,
    first(role, has = () => true) {
      const all = options.boards.list().flatMap((board) => (board.role === role ? (held.get(board.id)?.last ?? []) : [])).filter(has);
      const newest = Math.max(...all.map((last) => Date.parse(last.at)));
      return all.find((last) => newest - Date.parse(last.at) <= quietAfterMs) ?? null;
    },
    heard(boardId, now) {
      const last = held.get(boardId)?.last;
      return last != null && now.getTime() - Date.parse(last.at) <= quietAfterMs;
    },
    onReading(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    view(now) {
      return options.boards.list().map((board) => {
        const one = held.get(board.id);
        const last = one?.last ?? null;
        const from = now.getTime() - keptMs;
        const quiet = last === null || now.getTime() - Date.parse(last.at) > quietAfterMs;
        const said = quiet ? null : last;
        return { id: board.id, name: board.name, role: board.role, heardAt: last?.at ?? null, quiet, temp: said?.temp ?? null, humidity: said?.humidity ?? null, light: said?.light ?? null, pressure: said?.pressure ?? null, motion: said?.motion ?? null, open: said?.open ?? null, trend: (one?.steps ?? []).filter((step) => Date.parse(step.at) >= from) };
      });
    },
    recent(boardId, now, minutes) {
      const one = held.get(boardId);
      return one === undefined || known(boardId) === null ? null : recentOf(one.recent, now.getTime(), minutes);
    },
    told: (boardId) => held.get(boardId)?.told ?? null,
    tell(boardId, since) {
      const one = held.get(boardId);
      if (one === undefined) return;
      one.told = since;
      dirty = true;
    },
    tick: (now) => inTurn(async () => {
      const at = now.getTime();
      const stepAt = Math.floor(at / stepMs) * stepMs;
      for (const one of held.values()) {
        if (one.open !== null && one.open.at !== stepAt) closeStep(one);
        trim(one, at);
        one.recent = keptRecent(one.recent, at);
      }
      if (!dirty || file === null) return;
      dirty = false;
      const boards = Object.fromEntries([...held].map(([id, one]) => [id, { last: one.last, steps: one.steps, ...(one.told === undefined ? {} : { told: one.told }) }]));
      try {
        await save(file, `${JSON.stringify({ v: 1, boards })}\n`);
      } catch {
        dirty = true;
        options.note?.({ event: "not saved", count: held.size }, "the sensor readings couldn't be saved, and will be tried again");
      }
    }),
    kept() {
      const all = [...held.values()];
      const times = all.flatMap((one) => [...one.steps.map((step) => step.at), ...(one.last === null ? [] : [one.last.at])]).sort();
      return { items: all.reduce((sum, one) => sum + one.steps.length + (one.last === null ? 0 : 1), 0), oldest: times[0] ?? null };
    },
    forget: () => inTurn(async () => {
      held.clear();
      dirty = false;
      if (file !== null) await rm(file, { force: true });
    }),
  };
}
