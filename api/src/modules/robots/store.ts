import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { nameOrder } from "../../name-order.js";
import { saveAtomically } from "../auth/sessions.js";
import { cutWhole } from "../../unseen.js";
import { beats, challengeIds, challengeOf, type Challenge, type ChallengeId } from "./challenges.js";
import { limits, motorJoints, readName, readRobot, totalGrams, type Robot } from "./model.js";

export type Saved = { id: string; name: string; rev: number; changed: string; robot: Robot };
export type Summary = { id: string; name: string; rev: number; changed: string; parts: number; motors: number; grams: number };
export type Who = "you" | "evolver";
export type Try = { id: string; challenge: ChallengeId; who: Who; name: string; score: number; facts: string; at: string; robot: Robot };
export type RobotState = { robots: Saved[]; open: string | null; tries: Try[] };
export type RobotView = { robots: Summary[]; open: string | null; most: number };
export type RobotNote = (facts: Record<string, string | number>, line: string) => void;

export const robotsFile = "/data/robots.json";
export const mostRobots = 30;
export const triesEach = 10;
export const robotsFileMostBytes = 4 * 1024 * 1024;
export const robotIdPattern = /^[0-9a-f]{8}$/;

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAt(value: unknown): value is string {
  return typeof value === "string" && atPattern.test(value) && Number.isFinite(Date.parse(value));
}

export function readSaved(value: unknown): Saved | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "changed,id,name,rev,robot") return null;
  if (typeof value.id !== "string" || !robotIdPattern.test(value.id)) return null;
  const name = readName(value.name);
  if (name === null || name !== value.name || !isAt(value.changed)) return null;
  if (typeof value.rev !== "number" || !Number.isSafeInteger(value.rev) || value.rev < 1) return null;
  const read = readRobot(value.robot);
  return "problem" in read ? null : { id: value.id, name, rev: value.rev, changed: value.changed, robot: read.robot };
}

export function readTry(value: unknown): Try | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "at,challenge,facts,id,name,robot,score,who") return null;
  if (typeof value.id !== "string" || !robotIdPattern.test(value.id) || typeof value.challenge !== "string" || !challengeIds.includes(value.challenge as ChallengeId)) return null;
  const name = readName(value.name);
  if (name === null || !isAt(value.at) || (value.who !== "you" && value.who !== "evolver")) return null;
  if (typeof value.score !== "number" || !Number.isFinite(value.score) || typeof value.facts !== "string" || value.facts.length > 200) return null;
  const read = readRobot(value.robot);
  return "problem" in read ? null : { id: value.id, challenge: value.challenge as ChallengeId, who: value.who, name, score: value.score, facts: value.facts, at: value.at, robot: read.robot };
}

export function readRobotsFile(text: string): RobotState | null {
  if (Buffer.byteLength(text) > robotsFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "open,robots,tries" || !Array.isArray(value.robots) || value.robots.length > mostRobots || !Array.isArray(value.tries) || value.tries.length > triesEach * challengeIds.length) return null;
  const robots: Saved[] = [];
  const ids = new Set<string>();
  for (const one of value.robots as unknown[]) {
    const saved = readSaved(one);
    if (saved === null || ids.has(saved.id)) return null;
    ids.add(saved.id);
    robots.push(saved);
  }
  if (value.open !== null && (typeof value.open !== "string" || !ids.has(value.open))) return null;
  const tries: Try[] = [];
  for (const one of value.tries as unknown[]) {
    const read = readTry(one);
    if (read === null) return null;
    tries.push(read);
  }
  return { robots, open: value.open, tries };
}

export function summaryOf(saved: Saved): Summary {
  return { id: saved.id, name: saved.name, rev: saved.rev, changed: saved.changed, parts: saved.robot.parts.length, motors: motorJoints(saved.robot).length, grams: totalGrams(saved.robot) };
}

export function copyName(name: string, taken: readonly string[]): string {
  const base = cutWhole(`Copy of ${name}`, limits.name).trimEnd();
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n += 1) {
    const tail = ` ${n}`;
    const next = `${cutWhole(`Copy of ${name}`, limits.name - tail.length).trimEnd()}${tail}`;
    if (!taken.includes(next)) return next;
  }
}

export function ranked(tries: readonly Try[], challenge: Challenge): Try[] {
  return tries.filter((one) => one.challenge === challenge.id).sort((a, b) => (beats(challenge, a.score, b.score) ? -1 : beats(challenge, b.score, a.score) ? 1 : a.at.localeCompare(b.at)));
}

export const robotsFileBad = { error: "The saved robots' file can't be read, so nothing changes until /data/robots.json is fixed or removed", damaged: true };

export class RobotsFileBad extends Error {
  constructor() {
    super("the saved robots' file can't be read");
  }
}

export class RobotsFull extends Error {
  constructor() {
    super("the saved robots are full");
  }
}

export class Stale extends Error {
  constructor(readonly current: Saved) {
    super("that robot has changed since it was read");
  }
}

export type RobotStore = {
  list(): Promise<RobotView>;
  things(): Promise<{ id: string; name: string; changed: string }[]>;
  get(id: string): Promise<Saved | null>;
  opened(): Promise<Saved | null>;
  damaged(): Promise<boolean>;
  add(name: string, robot: Robot, at: Date, own?: string): Promise<Saved>;
  save(id: string, fields: { name?: string; robot?: Robot }, rev: number, at: Date): Promise<Saved | null>;
  copy(id: string, at: Date): Promise<Saved | null>;
  remove(id: string): Promise<boolean>;
  setOpen(id: string | null): Promise<boolean>;
  tries(): Promise<Try[]>;
  addTry(entry: Omit<Try, "id">): Promise<{ entry: Try; place: number } | null>;
  removeTry(id: string): Promise<boolean>;
  kept(): Promise<{ items: number; oldest: string | null }>;
  forget(): Promise<number>;
};

export function createRobotStore(options: { file?: string; note?: RobotNote; save?: (file: string, text: string) => Promise<void>; newId?: () => string } = {}): RobotStore {
  const file = options.file ?? robotsFile;
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const nothing: RobotState = { robots: [], open: null, tries: [] };
  let state: RobotState | null = null;
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const loaded = async (): Promise<RobotState> => {
    if (state !== null) return state;
    let text: string | null = null;
    let unreadable = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = text === null ? nothing : readRobotsFile(text);
    if (unreadable || read === null) {
      if (!bad) options.note?.({ event: unreadable ? "unreadable" : "bad file" }, "the saved robots' file couldn't be read, so it shows empty and changes nothing until it's fixed");
      bad = true;
      return nothing;
    }
    bad = false;
    state = read;
    return state;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const writable = async (): Promise<RobotState> => {
    const now = await loaded();
    if (bad) throw new RobotsFileBad();
    return now;
  };
  const keep = async (next: RobotState): Promise<void> => {
    await save(file, `${JSON.stringify(next)}\n`);
    state = next;
  };
  const unused = (taken: readonly string[]): string => {
    for (;;) {
      const id = newId();
      if (!taken.includes(id)) return id;
    }
  };
  return {
    async list() {
      const now = await loaded();
      const robots = [...now.robots].sort((a, b) => nameOrder(a.name, b.name) || a.id.localeCompare(b.id)).map(summaryOf);
      return { robots, open: now.open, most: mostRobots };
    },
    async things() {
      const now = await loaded();
      if (bad) throw new RobotsFileBad();
      return now.robots.map((one) => ({ id: one.id, name: one.name, changed: one.changed }));
    },
    async get(id) {
      return (await loaded()).robots.find((one) => one.id === id) ?? null;
    },
    async opened() {
      const now = await loaded();
      return now.robots.find((one) => one.id === now.open) ?? null;
    },
    async damaged() {
      await loaded();
      return bad;
    },
    add: (name, robot, at, own) =>
      inTurn(async () => {
        const now = await writable();
        const mine = own === undefined ? undefined : now.robots.find((one) => one.id === own);
        if (mine !== undefined) {
          if (mine.name === name && isDeepStrictEqual(mine.robot, robot)) return mine;
          if (mine.rev !== 1) throw new Stale(mine);
          const again: Saved = { ...mine, name, rev: mine.rev + 1, changed: at.toISOString(), robot };
          await keep({ ...now, robots: now.robots.map((one) => (one.id === mine.id ? again : one)) });
          return again;
        }
        if (now.robots.length >= mostRobots) throw new RobotsFull();
        const saved: Saved = { id: own ?? unused(now.robots.map((one) => one.id)), name, rev: 1, changed: at.toISOString(), robot };
        await keep({ ...now, robots: [...now.robots, saved], open: saved.id });
        return saved;
      }),
    save: (id, fields, rev, at) =>
      inTurn(async () => {
        const now = await writable();
        const before = now.robots.find((one) => one.id === id);
        if (before === undefined) return null;
        if (before.rev !== rev) throw new Stale(before);
        const saved: Saved = { ...before, name: fields.name ?? before.name, robot: fields.robot ?? before.robot, rev: before.rev + 1, changed: at.toISOString() };
        await keep({ ...now, robots: now.robots.map((one) => (one.id === id ? saved : one)) });
        return saved;
      }),
    copy: (id, at) =>
      inTurn(async () => {
        const now = await writable();
        const before = now.robots.find((one) => one.id === id);
        if (before === undefined) return null;
        if (now.robots.length >= mostRobots) throw new RobotsFull();
        const saved: Saved = { id: unused(now.robots.map((one) => one.id)), name: copyName(before.name, now.robots.map((one) => one.name)), rev: 1, changed: at.toISOString(), robot: before.robot };
        await keep({ ...now, robots: [...now.robots, saved] });
        return saved;
      }),
    remove: (id) =>
      inTurn(async () => {
        const now = await writable();
        if (!now.robots.some((one) => one.id === id)) return false;
        await keep({ ...now, robots: now.robots.filter((one) => one.id !== id), open: now.open === id ? null : now.open });
        return true;
      }),
    setOpen: (id) =>
      inTurn(async () => {
        const now = await writable();
        if (id !== null && !now.robots.some((one) => one.id === id)) return false;
        if (now.open !== id) await keep({ ...now, open: id });
        return true;
      }),
    async tries() {
      return [...(await loaded()).tries];
    },
    addTry: (entry) =>
      inTurn(async () => {
        const now = await writable();
        const challenge = challengeOf(entry.challenge);
        if (challenge === null) return null;
        const made: Try = { ...entry, id: unused(now.tries.map((one) => one.id)) };
        const board = ranked([...now.tries, made], challenge).slice(0, triesEach);
        const place = board.indexOf(made);
        if (place < 0) return { entry: made, place: -1 };
        await keep({ ...now, tries: [...now.tries.filter((one) => one.challenge !== challenge.id), ...board] });
        return { entry: made, place };
      }),
    removeTry: (id) =>
      inTurn(async () => {
        const now = await writable();
        if (!now.tries.some((one) => one.id === id)) return false;
        await keep({ ...now, tries: now.tries.filter((one) => one.id !== id) });
        return true;
      }),
    async kept() {
      const now = await loaded();
      if (bad) throw new RobotsFileBad();
      const times = [...now.robots.map((one) => one.changed), ...now.tries.map((one) => one.at)].sort();
      return { items: now.robots.length + now.tries.length, oldest: times[0] ?? null };
    },
    forget: () =>
      inTurn(async () => {
        const now = await loaded();
        const count = now.robots.length + now.tries.length;
        await keep(nothing);
        bad = false;
        return count;
      }),
  };
}
