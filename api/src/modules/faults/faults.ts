import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { tidyText } from "../network/network.js";
import { pictureWhys, type PictureWhy, type WallShot } from "../wall/picture-ask.js";

export const faultsFolder = "/data/faults";
export const faultsFileName = "faults.json";
export const faultsMost = 20;
export const faultsKeptDays = 7;
export const faultWordsMost = 200;
export const faultIdPattern = /^[0-9a-f]{8}$/;
export const faultCaps = { asked: 300, said: 500, turns: 12, events: 15, failed: 15, errors: 10, errorWords: 200, errorWhere: 120, windowMs: 30 * 60_000, fileBytes: 1024 * 1024 } as const;
export const faultsTidyMs = 60 * 60_000;
export const sentAgainMs = 2 * 60_000;
export const pictureTries = 4;
export const pictureAgainMs = 6_000;
const pictureGivenUpMs = 3 * 60_000;
const dayMs = 86_400_000;

export const turnWheres = ["room", "phone", "typed"] as const;
export const turnMissings = ["outside", "private"] as const;
export const faultFroms = ["room", "phone", "button"] as const;

export type FaultTurn = { at: string; where: (typeof turnWheres)[number]; asked: string | null; said: string | null; missing: (typeof turnMissings)[number] | null };
export type FaultFailed = { at: string; method: string; route: string; status: number; ms: number };
export type FaultPageError = { at: string; what: string; where: string };
export type FaultEvent = { at: string; title: string };
export type FaultPicture = "yes" | "waiting" | "off" | PictureWhy;
export type Fault = {
  id: string;
  at: string;
  from: (typeof faultFroms)[number];
  words: string;
  phone: { page: string; view: string | null } | null;
  wall: { page: string; tab: string | null } | null;
  patch: { number: number; at: string } | null;
  turns: FaultTurn[];
  events: FaultEvent[];
  failed: FaultFailed[];
  pageErrors: FaultPageError[];
  picture: FaultPicture;
};
export type FaultAsk = Pick<Fault, "from" | "words" | "phone" | "pageErrors">;
export type FaultScene = Pick<Fault, "wall" | "patch" | "events">;
export type FaultNote = (facts: Record<string, string | number | boolean>, line: string) => void;

export type Faults = {
  turn(turn: Omit<FaultTurn, "at">, at: Date): void;
  failure(failed: Omit<FaultFailed, "at">, at: Date): void;
  settle(): void;
  save(ask: FaultAsk, scene: FaultScene, at: Date, id?: string): Promise<{ fault: Fault; again: boolean }>;
  list(at: Date): Promise<Fault[]>;
  remove(id: string, at: Date): Promise<boolean>;
  picture(id: string, at: Date): Promise<Buffer | null>;
  clear(): Promise<number>;
};

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return (list as readonly unknown[]).includes(value);
}

function words(value: unknown, most: number): string | null {
  return typeof value === "string" && value.length <= most * 8 ? tidyText(value, most) : null;
}

function isAt(value: unknown): value is string {
  return typeof value === "string" && value.length <= 30 && Number.isFinite(Date.parse(value));
}

function onlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

export function readTurn(body: unknown): Omit<FaultTurn, "at"> | null {
  if (!isObject(body) || !onlyKeys(body, ["where", "asked", "said", "missing"]) || !oneOf(turnWheres, body.where)) return null;
  const asked = body.asked === null ? null : words(body.asked, faultCaps.asked);
  const said = body.said === null ? null : words(body.said, faultCaps.said);
  if ((asked === null && body.asked !== null) || (said === null && body.said !== null)) return null;
  const missing = body.missing === null ? null : oneOf(turnMissings, body.missing) ? body.missing : undefined;
  if (missing === undefined || (missing !== null && said !== null)) return null;
  return { where: body.where, asked: asked === "" ? null : asked, said: said === "" ? null : said, missing };
}

export function readPageErrors(value: unknown, now: number): FaultPageError[] | null {
  if (!Array.isArray(value) || value.length > faultCaps.errors) return null;
  const read: FaultPageError[] = [];
  for (const one of value) {
    if (!isObject(one) || !onlyKeys(one, ["at", "what", "where"]) || !isAt(one.at)) return null;
    const what = words(one.what, faultCaps.errorWords);
    const where = words(one.where, faultCaps.errorWhere);
    if (what === null || where === null) return null;
    read.push({ at: new Date(Math.min(Date.parse(one.at), now)).toISOString(), what, where });
  }
  return read;
}

const viewPattern = /^[a-z0-9][a-z0-9-]{0,39}$/;

export function readPhonePage(value: unknown, isPage: (id: string) => boolean): Fault["phone"] | undefined {
  if (value === undefined || value === null) return null;
  if (!isObject(value) || !onlyKeys(value, ["page", "view"]) || typeof value.page !== "string" || !isPage(value.page)) return undefined;
  const view = value.view ?? null;
  return view === null || (typeof view === "string" && viewPattern.test(view)) ? { page: value.page, view } : undefined;
}

export function withoutGuest<T extends { at: string; kind: string; facts?: Readonly<Record<string, unknown>> }>(events: readonly T[]): T[] {
  const kept: T[] = [];
  let guest = false;
  for (const event of events) {
    if (event.kind === "mode.switched" && event.facts?.from === "guest") {
      if (!guest) kept.length = 0;
      guest = event.facts.to === "guest";
    } else if (event.kind === "mode.switched" && event.facts?.to === "guest") guest = true;
    else if (!guest) kept.push(event);
  }
  return kept;
}

function readPlace(value: unknown, key: "view" | "tab"): boolean {
  return value === null || (isObject(value) && typeof value.page === "string" && (value[key] === null || typeof value[key] === "string"));
}

export function isFault(value: unknown): value is Fault {
  if (!isObject(value) || typeof value.id !== "string" || !faultIdPattern.test(value.id) || !isAt(value.at) || !oneOf(faultFroms, value.from) || typeof value.words !== "string") return false;
  if (!readPlace(value.phone, "view") || !readPlace(value.wall, "tab")) return false;
  if (value.patch !== null && !(isObject(value.patch) && Number.isSafeInteger(value.patch.number) && isAt(value.patch.at))) return false;
  if (!oneOf(["yes", "waiting", "off", ...pictureWhys], value.picture)) return false;
  const lists: [unknown, (one: Record<string, unknown>) => boolean][] = [
    [value.turns, (one) => oneOf(turnWheres, one.where) && (one.asked === null || typeof one.asked === "string") && (one.said === null || typeof one.said === "string") && (one.missing === null || oneOf(turnMissings, one.missing))],
    [value.events, (one) => typeof one.title === "string"],
    [value.failed, (one) => typeof one.method === "string" && typeof one.route === "string" && typeof one.status === "number" && typeof one.ms === "number"],
    [value.pageErrors, (one) => typeof one.what === "string" && typeof one.where === "string"],
  ];
  return lists.every(([list, fits]) => Array.isArray(list) && list.every((one) => isObject(one) && isAt(one.at) && fits(one)));
}

export function readFaultsFile(text: string): Fault[] | null {
  if (text.length > faultCaps.fileBytes) return null;
  try {
    const value: unknown = JSON.parse(text);
    return isObject(value) && Array.isArray(value.faults) && value.faults.length <= faultsMost && value.faults.every(isFault) ? value.faults : null;
  } catch {
    return null;
  }
}

export type FaultsOptions = { folder?: string; note?: FaultNote; save?: (file: string, text: string) => Promise<void>; shot?: () => Promise<WallShot | { why: PictureWhy | "off" }> | null; wait?: (ms: number) => Promise<void> };

export function createFaults(options: FaultsOptions = {}): Faults {
  const folder = options.folder ?? faultsFolder;
  const file = join(folder, faultsFileName);
  const pictureOf = (id: string) => join(folder, `${id}.jpg`);
  const save = options.save ?? saveAtomically;
  const wait = options.wait ?? ((ms: number) => new Promise<void>((done) => void setTimeout(done, ms).unref()));
  let turns: FaultTurn[] = [];
  let failures: FaultFailed[] = [];
  let held: Fault[] | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const write = async (next: Fault[]) => {
    await mkdir(folder, { recursive: true, mode: 0o700 });
    await save(file, `${JSON.stringify({ faults: next })}\n`);
    const gone = (held ?? []).filter((one) => !next.some((other) => other.id === one.id));
    held = next;
    for (const one of gone) await rm(pictureOf(one.id), { force: true }).catch(() => undefined);
  };
  const loaded = async (at: Date): Promise<Fault[]> => {
    if (held === null) {
      const text = await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => (error.code === "ENOENT" ? null : ""));
      const read = text === null ? [] : readFaultsFile(text);
      if (read === null) {
        options.note?.({ event: "bad file" }, "the fault reports' file couldn't be read, so it's kept as .bad and they start empty");
        await rename(file, `${file}.bad`).catch(() => undefined);
        for (const name of (await readdir(folder).catch(() => [])).filter((one) => one.endsWith(".jpg"))) await rm(join(folder, name), { force: true }).catch(() => undefined);
      }
      held = read ?? [];
    }
    const since = at.getTime() - faultsKeptDays * dayMs;
    const kept = held.filter((one) => Date.parse(one.at) > since);
    if (kept.length < held.length) {
      const gone = held.length - kept.length;
      await write(kept);
      options.note?.({ event: "gone", gone }, "fault reports over a week old were deleted");
    }
    return held;
  };
  const shown = (fault: Fault, at: Date): Fault => (fault.picture === "waiting" && at.getTime() - Date.parse(fault.at) > pictureGivenUpMs ? { ...fault, picture: "failed" } : fault);
  const recent = <T extends { at: string }>(list: readonly T[], at: Date): T[] => list.filter((one) => at.getTime() - Date.parse(one.at) <= faultCaps.windowMs);

  const take = async (id: string, first: Promise<WallShot | { why: PictureWhy | "off" }>) => {
    let got = await first.catch((): { why: PictureWhy | "off" } => ({ why: "failed" }));
    for (let tries = 1; tries < pictureTries && "why" in got && (got.why === "talk" || got.why === "busy"); tries++) {
      await wait(pictureAgainMs);
      const next = options.shot?.() ?? null;
      if (next === null) return inTurn(() => mark(id, "off"));
      got = await next.catch((): { why: PictureWhy | "off" } => ({ why: "failed" }));
    }
    const shot = got;
    await inTurn(async () => {
      if ("why" in shot) return mark(id, shot.why);
      if (held?.some((one) => one.id === id) !== true) return;
      await writeFile(pictureOf(id), shot.jpeg, { mode: 0o600 });
      await mark(id, "yes");
    });
  };
  const mark = async (id: string, picture: FaultPicture) => {
    if (held?.some((one) => one.id === id) === true) await write(held.map((one) => (one.id === id ? { ...one, picture } : one)));
  };

  return {
    turn(turn, at) {
      turns = [...recent(turns, at), { at: at.toISOString(), ...turn }].slice(-faultCaps.turns);
    },
    failure(failed, at) {
      failures = [...failures.filter((one) => one.method !== failed.method || one.route !== failed.route || one.status !== failed.status), { at: at.toISOString(), ...failed }].slice(-faultCaps.failed);
    },
    settle() {
      turns = [];
      failures = [];
    },
    save(ask, scene, at, id) {
      return inTurn(async () => {
        const before = await loaded(at);
        const same = id === undefined ? undefined : before.find((one) => one.id === id && one.words === ask.words && at.getTime() - Date.parse(one.at) <= sentAgainMs);
        if (same !== undefined) return { fault: shown(same, at), again: true };
        let given = id ?? randomBytes(4).toString("hex");
        while (before.some((one) => one.id === given)) given = randomBytes(4).toString("hex");
        const shot = options.shot?.() ?? null;
        const fault: Fault = { id: given, at: at.toISOString(), ...ask, ...scene, turns: recent(turns, at), failed: recent(failures, at), picture: shot === null ? "off" : "waiting" };
        try {
          await write([fault, ...before].slice(0, faultsMost));
        } catch (error) {
          shot?.catch(() => undefined);
          throw error;
        }
        options.note?.({ event: "saved", id: given, from: ask.from, turns: fault.turns.length, failed: fault.failed.length, picture: shot !== null }, "a fault report was saved");
        if (shot !== null) void take(given, shot).catch(() => options.note?.({ event: "picture not saved", id: given }, "a fault report's picture couldn't be saved"));
        return { fault, again: false };
      });
    },
    list: (at) => inTurn(async () => (await loaded(at)).map((one) => shown(one, at))),
    remove(id, at) {
      return inTurn(async () => {
        const before = await loaded(at);
        if (!before.some((one) => one.id === id)) return false;
        await write(before.filter((one) => one.id !== id));
        return true;
      });
    },
    picture(id, at) {
      return inTurn(async () => ((await loaded(at)).some((one) => one.id === id && one.picture === "yes") ? await readFile(pictureOf(id)).catch(() => null) : null));
    },
    clear() {
      return inTurn(async () => {
        const gone = held?.length ?? (await loaded(new Date())).length;
        turns = [];
        failures = [];
        await rm(folder, { recursive: true, force: true });
        held = [];
        options.note?.({ event: "cleared", gone }, "the fault reports were cleared");
        return gone;
      });
    },
  };
}
