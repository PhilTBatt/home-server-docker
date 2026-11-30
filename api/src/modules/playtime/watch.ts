import { chmod, mkdir, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { gameNow, playingNow, steamTwoWeeks, type GameReaders } from "../games/now.js";
import { playYear, type PlayYear } from "../wrapped/year.js";
import { noteTick, playedMinutes, playTickMs, playTimeView, pruned, readSessions, type PlaySession, type PlayTimeView } from "./log.js";

export const playTimeFolder = "/data/playtime";
export const sessionsFile = "sessions.json";
export const mostFileBytes = 4 * 1024 * 1024;

export type PlayTimeFacts = Record<string, number | string>;
export type PlayTime = { load(): Promise<void>; tick(): Promise<void>; view(): PlayTimeView; sessions(): PlaySession[]; played?(from: number, to: number): number; year(year: number): PlayYear; start(): void; stop(): void; forget?(): Promise<void> };
export type PlayTimeOptions = { readers: GameReaders; folder?: string | null; now?: () => number; everyMs?: number; log?: (facts: PlayTimeFacts) => void; save?: (file: string, text: string) => Promise<void> };

export function createPlayTime(options: PlayTimeOptions): PlayTime {
  const now = options.now ?? (() => Date.now());
  const folder = options.folder === undefined ? playTimeFolder : options.folder;
  const save = options.save ?? saveAtomically;
  let sessions: PlaySession[] = [];
  let loaded: Promise<void> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let running: Promise<void> = Promise.resolve();
  let unreadable = false;

  const load = () => {
    loaded ??= (async () => {
      if (folder === null) return;
      const file = join(folder, sessionsFile);
      let size: number;
      try {
        size = (await stat(file)).size;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") unreadable = true;
        return;
      }
      try {
        if (size > mostFileBytes) throw new Error("too big");
        const value: unknown = JSON.parse(await readFile(file, "utf8"));
        if (typeof value !== "object" || value === null || !Array.isArray((value as { sessions?: unknown }).sessions)) throw new Error("not a log");
        sessions = pruned([...readSessions(value), ...sessions], now());
      } catch {
        unreadable = true;
      }
    })();
    return loaded;
  };

  const keep = async () => {
    if (folder === null) return;
    await mkdir(folder, { recursive: true, mode: 0o700 });
    await chmod(folder, 0o700);
    await save(join(folder, sessionsFile), `${JSON.stringify({ sessions })}\n`);
  };

  const once = async () => {
    await load();
    const at = now();
    const playing = playingNow(options.readers);
    const before = sessions.length;
    const ends = sessions.map((one) => one.end).join(",");
    sessions = pruned(noteTick(sessions, playing, at), at);
    const changed = sessions.length !== before || sessions.map((one) => one.end).join(",") !== ends;
    let saved = 0;
    if (changed && unreadable) saved = -2;
    else if (changed) {
      try {
        await keep();
        saved = 1;
      } catch {
        saved = -1;
      }
    }
    try {
      options.log?.({ playing: playing.length, sessions: sessions.length, saved });
    } catch {
      return;
    }
  };

  const tick = () => {
    running = running.then(once, once);
    return running;
  };

  const steamRead = () => {
    try {
      return options.readers.steam?.() ?? null;
    } catch {
      return null;
    }
  };

  const forgetAll = async () => {
    await load();
    if (folder !== null) await rm(join(folder, sessionsFile), { force: true });
    sessions = [];
    unreadable = false;
  };

  return {
    load,
    tick,
    forget() {
      const done = running.then(forgetAll, forgetAll);
      running = done.catch(() => undefined);
      return done;
    },
    view: () => playTimeView(sessions, now(), { playing: gameNow(options.readers), steam: steamTwoWeeks(steamRead()) }),
    sessions: () => sessions.map((one) => ({ ...one })),
    played: (from, to) => playedMinutes(sessions, from, to),
    year: (year) => playYear(sessions, year),
    start() {
      if (timer !== null) return;
      void tick();
      timer = setInterval(() => void tick(), options.everyMs ?? playTickMs);
      timer.unref?.();
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    },
  };
}
