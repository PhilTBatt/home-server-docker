import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import type { JarvisDesk } from "../wall/jarvis.js";
import { mostSpeedPages, mostSpeedScreens, readSpeedRuns, speedKept, type PhonePress, type PhoneSpeed, type PressLegs, type SpeedEnd, type SpeedRun, type WallSays, type WallSpeed } from "./speed-shapes.js";

export const speedFile = "/data/speed-checks.json";
export const speedLongestMs = 5 * 60_000;
export const speedPageMs = 3_600;
export const speedSendMs = 8_000;
export const mostSpeedPresses = 40;
export const mostWallPosts = 150;
export const speedUnsaved = "a speed check's numbers couldn't be saved";
export const speedUnread = "the speed checks' file wasn't the right shape, so it's kept as .bad and they start again";

export type SpeedLog = (facts: Record<string, number | string>, line: string) => void;
export type SpeedStore = { list(): Promise<SpeedRun[]>; add(run: SpeedRun): Promise<void>; forget(): Promise<void> };
export type SpeedStage = "phone" | "pages" | "sending";
export type SpeedRelay = { id: string; doing: "press" | "pages" | "send"; n: number };
export type SpeedNow = { id: string; stage: SpeedStage; screens: number; presses: { phone: number; pad: number }; answered: number; page: number; of: number };
export type SpeedDesk = Pick<JarvisDesk, "view" | "openPage" | "closePage" | "stir">;
export type SpeedChecks = {
  start(): SpeedNow;
  now(): SpeedNow | null;
  relay(): SpeedRelay | null;
  press(id: string): { n: number } | null;
  padPressed(agoMs: number | null): void;
  hubTook(n: number, ms: number): void;
  phoneSays(id: string, phone: PhoneSpeed, presses: PhonePress[]): SpeedNow | null;
  wallSays(says: WallSays): "taken" | "not running" | "too many";
  stop(id: string): boolean;
  runs(): Promise<SpeedRun[]>;
};

type Pressed = { from: "phone" | "pad"; at: number; startMs: number | null; hubMs: number; backMs: number | null; shown: Map<number, { at: number; waitMs: number; wallMs: number; drawMs: number }> };
type Check = { id: string; startedAt: number; stage: SpeedStage; screens: Set<number>; posts: number; presses: Map<number, Pressed>; phone: PhoneSpeed | null; walls: Map<number, WallSpeed>; pages: readonly string[]; page: number; opens: number };

export function createSpeedStore(options: { file?: string; save?: (file: string, text: string) => Promise<void>; log?: SpeedLog } = {}): SpeedStore {
  const file = options.file ?? speedFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let kept: SpeedRun[] | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const loaded = async (): Promise<SpeedRun[]> => {
    if (kept !== null) return kept;
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new Error("The speed checks couldn't be read");
      kept = [];
      return kept;
    }
    const read = readSpeedRuns(text);
    if (read === null) {
      await rename(file, `${file}.bad`);
      options.log?.({ event: "bad file" }, speedUnread);
    }
    kept = read ?? [];
    return kept;
  };
  return {
    list: () => inTurn(async () => [...(await loaded())]),
    add: (run) =>
      inTurn(async () => {
        const next = [run, ...(await loaded())].slice(0, speedKept);
        await save(file, `${JSON.stringify({ v: 1, runs: next })}\n`);
        kept = next;
      }),
    forget: () =>
      inTurn(async () => {
        await rm(file, { force: true });
        await rm(`${file}.bad`, { force: true });
        kept = [];
      }),
  };
}

export function speedPersonalStore(store: Pick<SpeedStore, "list" | "forget">, file = speedFile): PersonalStore {
  return {
    id: "speed-checks",
    title: "Speed checks",
    holds: "How quick your phone and the wall's screen were each time you ran a speed check: frames a second, milliseconds, how far your taps landed from the ring, the size of each screen and the wall's page names; never what was on a page",
    kept: `The last ${speedKept} (speed-checks.json)`,
    place: "disk",
    async count() {
      const runs = await store.list().catch(() => null);
      return { items: runs?.length ?? null, unit: "entries", bytes: await bytesOn([file]), oldest: runs?.at(-1)?.at ?? null };
    },
    async forget() {
      await store.forget();
      return "forgot";
    },
  };
}

export function legsOf(from: "phone" | "pad", presses: readonly Pressed[]): PressLegs | null {
  const timed = presses.filter((press) => press.from === from).flatMap((press) => {
    const first = [...press.shown.values()].sort((a, b) => a.at - b.at)[0];
    if (first === undefined) return [];
    const toHubMs = press.backMs === null ? 0 : Math.max(0, Math.round((press.backMs - press.hubMs) / 2));
    const toWallMs = Math.max(0, Math.round((first.at - press.at - first.waitMs - first.wallMs - first.drawMs) / 2));
    const legs = { startMs: press.startMs, toHubMs, hubMs: press.hubMs, toWallMs, waitMs: first.waitMs, wallMs: first.wallMs, drawMs: first.drawMs };
    return [{ ...legs, totalMs: (legs.startMs ?? 0) + toHubMs + legs.hubMs + toWallMs + legs.waitMs + legs.wallMs + legs.drawMs }];
  });
  if (timed.length === 0) return null;
  timed.sort((a, b) => a.totalMs - b.totalMs);
  return { from, count: timed.length, ...timed[Math.floor((timed.length - 1) / 2)], worstMs: timed[timed.length - 1].totalMs };
}

export function createSpeedChecks(options: { store: SpeedStore; desk?: SpeedDesk; pages?: () => readonly string[]; allowed?: () => boolean; before?: () => void; now?: () => number; later?: (run: () => void, ms: number) => unknown; newId?: () => string; log?: SpeedLog; warn?: SpeedLog }): SpeedChecks {
  const now = options.now ?? (() => Date.now());
  const later = options.later ?? ((run: () => void, ms: number) => setTimeout(run, ms).unref());
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  const { desk } = options;
  let check: Check | null = null;

  const finish = (end: SpeedEnd) => {
    if (check === null) return;
    const done = check;
    check = null;
    if (done.stage === "pages" && desk !== undefined && desk.view(now()).opens === done.opens && done.page > 0) desk.closePage(now());
    else desk?.stir();
    const presses = [...done.presses.values()];
    const run: SpeedRun = { at: new Date(done.startedAt).toISOString(), end, phone: done.phone, presses: (["phone", "pad"] as const).flatMap((from) => legsOf(from, presses) ?? []), walls: [...done.walls.values()] };
    if (run.phone === null && run.walls.length === 0) return;
    options.log?.({ end, screens: run.walls.length, pages: run.walls[0]?.pages.length ?? 0, presses: presses.length, ms: now() - done.startedAt }, "a speed check ended");
    void options.store.add(run).catch(() => options.warn?.({ event: "not saved" }, speedUnsaved));
  };

  const live = (): Check | null => {
    if (check !== null && options.allowed?.() === false) finish("stopped");
    if (check !== null && now() - check.startedAt >= speedLongestMs) finish("no answer");
    return check;
  };

  const viewOf = (one: Check): SpeedNow => {
    const all = [...one.presses.values()];
    const count = (from: "phone" | "pad") => all.filter((press) => press.from === from).length;
    return { id: one.id, stage: one.stage, screens: one.screens.size, presses: { phone: count("phone"), pad: count("pad") }, answered: all.filter((press) => press.shown.size > 0).length, page: one.page, of: one.pages.length };
  };

  const pressed = (one: Check, from: "phone" | "pad", startMs: number | null): number => {
    const n = one.presses.size + 1;
    one.presses.set(n, { from, at: now(), startMs, hubMs: 0, backMs: null, shown: new Map() });
    desk?.stir();
    return n;
  };

  const nextPage = (id: string) => {
    const one = live();
    if (one === null || one.id !== id || one.stage !== "pages" || desk === undefined) return;
    const at = now();
    if (one.page > 0 && desk.view(at).opens !== one.opens) {
      one.stage = "sending";
      desk.stir();
      later(() => check?.id === id && finish("taken over"), speedSendMs);
      return;
    }
    if (one.page >= one.pages.length) {
      one.stage = "sending";
      desk.closePage(at);
      later(() => check?.id === id && finish(one.walls.size > 0 ? "done" : "no answer"), speedSendMs);
      return;
    }
    desk.openPage(one.pages[one.page], "wand", at, speedPageMs * 2);
    one.page += 1;
    one.opens = desk.view(at).opens;
    later(() => nextPage(id), speedPageMs);
  };

  return {
    start() {
      if (live() !== null) finish("stopped");
      check = { id: newId(), startedAt: now(), stage: "phone", screens: new Set(), posts: 0, presses: new Map(), phone: null, walls: new Map(), pages: (options.pages?.() ?? []).slice(0, mostSpeedPages), page: 0, opens: 0 };
      desk?.stir();
      return viewOf(check);
    },
    now() {
      const one = live();
      return one === null ? null : viewOf(one);
    },
    relay() {
      const one = live();
      return one === null ? null : { id: one.id, doing: one.stage === "phone" ? "press" : one.stage === "pages" ? "pages" : "send", n: one.presses.size };
    },
    press(id) {
      const one = live();
      if (one === null || one.id !== id || one.stage !== "phone" || one.presses.size >= mostSpeedPresses) return null;
      return { n: pressed(one, "phone", 0) };
    },
    padPressed(agoMs) {
      const one = live();
      if (agoMs !== null && one !== null && one.stage === "phone" && one.presses.size < mostSpeedPresses) pressed(one, "pad", Math.min(60_000, Math.max(0, Math.round(agoMs))));
    },
    hubTook(n, ms) {
      const press = check?.presses.get(n);
      if (press !== undefined) press.hubMs = Math.min(60_000, Math.max(0, Math.round(ms)));
    },
    phoneSays(id, phone, presses) {
      const one = live();
      if (one === null || one.id !== id || one.stage !== "phone") return null;
      one.phone = phone;
      for (const { n, startMs, backMs } of presses) {
        const press = one.presses.get(n);
        if (press !== undefined && press.from === "phone") Object.assign(press, { startMs, backMs });
      }
      const seen = viewOf(one);
      if (one.screens.size === 0 || desk === undefined) {
        finish("no wall");
        return { ...seen, stage: "sending" };
      }
      one.stage = "pages";
      options.before?.();
      nextPage(id);
      return viewOf(one);
    },
    wallSays(says) {
      const one = live();
      if (one === null || one.id !== says.id) return "not running";
      if (one.posts >= mostWallPosts || (!one.screens.has(says.screen) && one.screens.size >= mostSpeedScreens)) return "too many";
      one.posts += 1;
      one.screens.add(says.screen);
      if ("n" in says) {
        const press = one.presses.get(says.n);
        if (press !== undefined && !press.shown.has(says.screen)) press.shown.set(says.screen, { at: now(), waitMs: says.waitMs, wallMs: says.wallMs, drawMs: says.drawMs });
      }
      if ("wall" in says && one.stage === "sending") {
        one.walls.set(says.screen, says.wall);
        if (one.walls.size >= one.screens.size) finish(one.page >= one.pages.length ? "done" : "taken over");
      }
      return "taken";
    },
    stop(id) {
      if (live()?.id !== id) return false;
      finish("stopped");
      return true;
    },
    runs: () => options.store.list(),
  };
}
