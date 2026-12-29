import { createHash, randomBytes } from "node:crypto";
import { createFileStore } from "../workshop/files.js";
import type { FilmsDesk, Silence } from "./films.js";
import { builtInLines } from "./lines.js";
import { explanationIdPattern, type ExplanationStore } from "./store.js";

export const clipsFolder = "/data/explainer-clips";
export const clipVersion = "explainer-line-1";
export const clipKeyPattern = /^[0-9a-f]{32}$/;
export const mostClips = 1500;
export const mostClipsBytes = 600 * 1024 * 1024;
export const mostClipBytes = 6 * 1024 * 1024;
export const leastClipMs = 200;
export const mostClipMs = 60_000;
export const lineMs = 60_000;
export const jarvisHereMs = 90_000;
export const lineFailures = ["busy", "no-speech", "failed"] as const;

export type LineFailure = (typeof lineFailures)[number];
export type JarvisNow = "ready" | "away" | "voiceless";
export type FilmView = { lines: Record<string, { clip: string; ms: number } | null>; waiting: number; jarvis: JarvisNow };
export type Landed = "kept" | "not wanted" | "unknown" | "not a sound" | "full" | "not saved";
export type FilmVoice = {
  builtIn(film: string): boolean;
  builtInClip(key: string): boolean;
  silence(film: string): Promise<Silence>;
  clipSilence(key: string): Promise<Silence>;
  ask(film: string): Promise<"asked" | "full" | "no film" | "unopened" | "unknown">;
  view(film: string, at: number): Promise<FilmView | null>;
  clip(key: string): Promise<Buffer | null>;
  take(): { id: string; text: string } | null;
  land(id: string, wav: Buffer): Promise<Landed>;
  fail(id: string, why: LineFailure): boolean;
  seen(at: number): void;
  told(voice: boolean): void;
  polling(open: boolean): void;
  waitForWork(ms: number, signal: AbortSignal): Promise<void>;
  waiting(): number;
  empty(): void;
  tidy(): Promise<number>;
  savedBytes(): Promise<number>;
};
export type FilmVoiceOptions = { store: Pick<ExplanationStore, "get" | "all" | "whenChanged">; folder?: string; lines?: typeof builtInLines; lineMs?: number; mostClips?: number; mostBytes?: number; silence?: FilmsDesk["silence"] };

type Waiting = { key: string; text: string; again: boolean };
type Out = Waiting & { id: string; landing: boolean; timer: ReturnType<typeof setTimeout> };

export function clipKey(words: string): string {
  return createHash("sha256").update(`${clipVersion}\n${words}`).digest("hex").slice(0, 32);
}

export function soundMs(head: Buffer, bytes: number): number | null {
  if (head.length < 44) return null;
  if (head.toString("latin1", 0, 4) !== "RIFF" || head.readUInt32LE(4) !== bytes - 8 || head.toString("latin1", 8, 16) !== "WAVEfmt " || head.readUInt32LE(16) !== 16) return null;
  const rate = head.readUInt32LE(24);
  if (head.readUInt16LE(20) !== 1 || head.readUInt16LE(22) !== 1 || rate < 16_000 || rate > 48_000 || head.readUInt32LE(28) !== rate * 2 || head.readUInt16LE(32) !== 2 || head.readUInt16LE(34) !== 16) return null;
  if (head.toString("latin1", 36, 40) !== "data" || head.readUInt32LE(40) !== bytes - 44 || bytes % 2 !== 0) return null;
  const ms = Math.round((bytes - 44) / (rate / 500));
  return ms < leastClipMs || ms > mostClipMs ? null : ms;
}

const fileOf = (key: string) => `${key}.wav`;
const keyOf = (name: string) => (name.endsWith(".wav") && clipKeyPattern.test(name.slice(0, -4)) ? name.slice(0, -4) : null);

export function createFilmVoice(options: FilmVoiceOptions): FilmVoice {
  const { store } = options;
  const films = options.lines ?? builtInLines;
  const eachMs = options.lineMs ?? lineMs;
  const mostFiles = options.mostClips ?? mostClips;
  const mostBytes = options.mostBytes ?? mostClipsBytes;
  const files = createFileStore({ dir: options.folder ?? clipsFolder, mostBytes, mostFiles, mostFileBytes: mostClipBytes });
  const builtInKeys = new Set(Object.values(films).flatMap((film) => Object.values(film)).filter((words) => words !== "").map(clipKey));
  const lengths = new Map<string, number>();
  const waiters = new Set<() => void>();
  let waiting: Waiting[] = [];
  let out: Out | null = null;
  let voiced = true;
  let lastSeen = Number.NEGATIVE_INFINITY;
  let polls = 0;
  let queue: Promise<unknown> = Promise.resolve();

  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const wake = () => {
    for (const one of [...waiters]) one();
  };
  const linesOf = async (film: string): Promise<[string, string][] | null> => {
    const all = Object.hasOwn(films, film) ? Object.entries(films[film]) : explanationIdPattern.test(film) ? ((await store.get(film))?.explanation.moments.map((one): [string, string] => [one.id, one.say]) ?? null) : null;
    return all?.filter(([, words]) => words !== "") ?? null;
  };
  const used = async (): Promise<ReadonlySet<string>> => new Set([...builtInKeys, ...(await store.all()).flatMap((one) => one.explanation.moments.map((each) => clipKey(each.say)))]);
  const lengthOf = async (key: string): Promise<number | null> => {
    const name = fileOf(key);
    if (!(await files.has(name))) {
      lengths.delete(key);
      return null;
    }
    const known = lengths.get(key);
    if (known !== undefined) return known;
    const found = await files.stream(name).catch(() => null);
    if (found === null) return null;
    let head = Buffer.alloc(0);
    for await (const piece of found.stream) {
      head = Buffer.concat([head, piece as Buffer]);
      if (head.length >= 44) break;
    }
    const ms = soundMs(head, found.bytes);
    if (ms !== null) lengths.set(key, ms);
    return ms;
  };
  const sweep = async (): Promise<number> => {
    const wanted = await used();
    waiting = waiting.filter((one) => wanted.has(one.key));
    let gone = 0;
    for (const one of await files.list()) {
      const key = keyOf(one.name);
      if (key === null || wanted.has(key)) continue;
      lengths.delete(key);
      if (await files.remove(one.name)) gone += 1;
    }
    return gone;
  };
  const hasRoom = async (): Promise<boolean> => {
    const kept = await files.list();
    return kept.length < mostFiles && kept.reduce((sum, one) => sum + one.bytes, 0) + mostClipBytes <= mostBytes;
  };
  const room = async (): Promise<boolean> => (await hasRoom()) || ((await sweep().catch(() => 0)) > 0 && (await hasRoom()));
  const letGo = (): Waiting | null => {
    if (out === null) return null;
    clearTimeout(out.timer);
    const { key, text, again } = out;
    out = null;
    return { key, text, again };
  };
  const tryAgain = () => {
    const one = letGo();
    if (one === null || one.again) return;
    waiting.push({ ...one, again: true });
    wake();
  };
  const tidy = () => inTurn(sweep);
  const silence = async (film: string): Promise<Silence> => (Object.hasOwn(films, film) ? null : ((await options.silence?.(film)) ?? null));
  const clipSilence = async (key: string): Promise<Silence> => {
    if (options.silence === undefined || builtInKeys.has(key) || !clipKeyPattern.test(key)) return null;
    const using = (await store.all().catch(() => [])).filter((one) => one.explanation.moments.some((each) => clipKey(each.say) === key));
    const each = await Promise.all(using.map((one) => silence(one.id)));
    return each.includes(null) ? null : (each[0] ?? null);
  };
  store.whenChanged(async () => void (await tidy()));

  return {
    builtIn: (film) => Object.hasOwn(films, film),
    builtInClip: (key) => builtInKeys.has(key),
    silence,
    clipSilence,
    async ask(film) {
      const lines = await linesOf(film);
      if (lines === null) return "no film";
      const shut = await silence(film);
      if (shut !== null) return shut;
      const missing: Waiting[] = [];
      for (const [, text] of lines) {
        const key = clipKey(text);
        if (!missing.some((one) => one.key === key) && (await lengthOf(key)) === null) missing.push({ key, text, again: false });
      }
      if (missing.length > 0 && !(await inTurn(room))) return "full";
      waiting.push(...missing.filter((one) => out?.key !== one.key && !waiting.some((other) => other.key === one.key)));
      if (waiting.length > 0) wake();
      return "asked";
    },
    async view(film, at) {
      const all = (await silence(film)) === null ? await linesOf(film) : null;
      if (all === null) return null;
      const lines: FilmView["lines"] = {};
      const toMake = new Set<string>();
      for (const [moment, words] of all) {
        const clip = clipKey(words);
        const ms = await lengthOf(clip);
        lines[moment] = ms === null ? null : { clip, ms };
        if (ms === null && (out?.key === clip || waiting.some((one) => one.key === clip))) toMake.add(clip);
      }
      return { lines, waiting: toMake.size, jarvis: polls === 0 && at - lastSeen >= jarvisHereMs ? "away" : voiced ? "ready" : "voiceless" };
    },
    clip: async (key) => (clipKeyPattern.test(key) && (await clipSilence(key)) === null ? files.read(fileOf(key)).catch(() => null) : null),
    take() {
      if (out !== null) return null;
      const next = waiting.shift();
      if (next === undefined) return null;
      const id = randomBytes(8).toString("hex");
      const timer = setTimeout(tryAgain, eachMs);
      timer.unref();
      out = { ...next, id, landing: false, timer };
      return { id, text: next.text };
    },
    async land(id, wav) {
      const mine = out;
      if (mine === null || mine.id !== id || mine.landing) return "unknown";
      const ms = soundMs(wav, wav.length);
      if (ms === null) {
        tryAgain();
        return "not a sound";
      }
      clearTimeout(mine.timer);
      mine.landing = true;
      try {
        return await inTurn(async (): Promise<Landed> => {
          if (!builtInKeys.has(mine.key) && !(await used()).has(mine.key)) return "not wanted";
          if (!(await room())) {
            waiting = [];
            return "full";
          }
          await files.put(fileOf(mine.key), wav, new Set((await files.list()).map((one) => one.name)));
          lengths.set(mine.key, ms);
          return "kept";
        });
      } catch {
        if (out === mine) tryAgain();
        return "not saved";
      } finally {
        if (out === mine) letGo();
      }
    },
    fail(id, why) {
      if (out === null || out.id !== id || out.landing) return false;
      if (why === "failed") tryAgain();
      else {
        const one = letGo();
        if (one !== null) waiting.unshift(one);
        if (why === "no-speech") voiced = false;
      }
      return true;
    },
    seen(at) {
      lastSeen = at;
    },
    told(voice) {
      voiced = voice;
    },
    polling(open) {
      polls += open ? 1 : -1;
      if (open) voiced = true;
    },
    waitForWork(ms, signal) {
      return new Promise((resolve) => {
        if (signal.aborted) return resolve();
        const done = () => {
          clearTimeout(timer);
          waiters.delete(done);
          signal.removeEventListener("abort", done);
          resolve();
        };
        const timer = setTimeout(done, ms);
        waiters.add(done);
        signal.addEventListener("abort", done, { once: true });
      });
    },
    waiting: () => waiting.length + (out === null ? 0 : 1),
    empty() {
      waiting = [];
      letGo();
    },
    tidy,
    savedBytes: async () => (await files.list()).filter((one) => !builtInKeys.has(keyOf(one.name) ?? "")).reduce((sum, one) => sum + one.bytes, 0),
  };
}
