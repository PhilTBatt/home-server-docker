import { benchDroppedSay, benchLookingSay } from "./benchcam.js";
import { createHash } from "node:crypto";
import { chmod, mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { backSay, pageShownSay, pagePrivateSay } from "./code-words.js";
import { forgotSay, keptSay } from "./built-words.js";
import { nothingDoneSay, nothingToUndoSay } from "./journal.js";
import { alreadyLockedSay, lockAskSay, lockCancelledSay, lockedSay, lockFailedSay, lockNoAnswerSay } from "./lockdown.js";
import { foundNothing, lookingUp, lookingUpBetter, lookUpFailed, lookUpLate, noQuestion } from "./look-up.js";
import { guestModeRefusedSay, modesOffSay, whenBackAsk, whenNotCaught } from "./modes.js";
import { morningFailedSay, morningGetUpSay, morningHint, morningSnoozeSay, morningStopSay, morningUpSay } from "./morning.js";
import { phoneWordChangedSay, phoneWordDoneSay, phoneWordNoSay, phoneWordNotDoneSay, phoneWordUnansweredSay } from "./phone-words.js";
import { noPinSay, noShowSay, nothingOpenSay } from "./pin-words.js";
import type { Config } from "./config.js";
import { inTurn } from "./private-file.js";
import { createSentences } from "./sentences.js";
import { reminderAnswerFailedSay, reminderCancelledSay, reminderDoneSay } from "./reminders.js";
import type { SpeechEngine } from "./speech.js";
import { nothingNewSay } from "./whats-new.js";

export const instantLinesDir = fileURLToPath(new URL("../data/instant-lines", import.meta.url));
export const instantLinesMost = 300;
export const instantLinesBytes = 30_000_000;

const keptFile = /^[0-9a-f]{64}\.pcm$/;

export function instantLineList(): readonly string[] {
  return [
    benchLookingSay,
    benchDroppedSay,
    phoneWordDoneSay,
    phoneWordNoSay,
    phoneWordUnansweredSay,
    phoneWordChangedSay,
    phoneWordNotDoneSay,
    lookingUp,
    lookingUpBetter,
    noQuestion,
    foundNothing,
    lookUpFailed,
    lookUpLate,
    morningUpSay,
    morningSnoozeSay,
    morningStopSay,
    morningFailedSay,
    morningHint,
    morningGetUpSay,
    reminderDoneSay,
    reminderCancelledSay,
    reminderAnswerFailedSay,
    pageShownSay,
    pagePrivateSay,
    backSay,
    modesOffSay,
    guestModeRefusedSay,
    whenBackAsk,
    whenNotCaught,
    lockAskSay,
    lockCancelledSay,
    lockNoAnswerSay,
    lockedSay,
    alreadyLockedSay,
    lockFailedSay,
    nothingDoneSay,
    nothingToUndoSay,
    nothingOpenSay,
    noPinSay,
    noShowSay,
    keptSay,
    forgotSay,
    nothingNewSay,
  ];
}

let known: ReadonlySet<string> | null = null;

export function sentencesOf(line: string): string[] {
  const sentences = createSentences({ start: "sentence" });
  return [...sentences.push(line), ...sentences.end()];
}

export function isInstantLine(text: string): boolean {
  known ??= new Set(instantLineList().flatMap(sentencesOf));
  return known.has(text);
}

export type LineVoice = { engine: string; voice: string; speed: number; rate: number };

export function lineKey(voice: LineVoice, text: string): string {
  return createHash("sha256").update(JSON.stringify([voice.engine, voice.voice, voice.speed, voice.rate, text])).digest("hex");
}

export type LineStore = { get(key: string): Promise<Uint8Array | null>; put(key: string, sound: Uint8Array): Promise<void> };

async function trim(dir: string, most: number, bytes: number): Promise<void> {
  const names = (await readdir(dir)).filter((name) => keptFile.test(name));
  const files = await Promise.all(
    names.map(async (name) => {
      const found = await stat(join(dir, name)).catch(() => null);
      return found === null ? null : { name, size: found.size, at: found.mtimeMs };
    }),
  );
  const kept = files.filter((file) => file !== null).sort((a, b) => a.at - b.at || a.name.localeCompare(b.name));
  let total = kept.reduce((sum, file) => sum + file.size, 0);
  let count = kept.length;
  for (const file of kept) {
    if (count <= most && total <= bytes) break;
    await rm(join(dir, file.name), { force: true });
    count -= 1;
    total -= file.size;
  }
}

export function lineStore(dir = instantLinesDir, most = instantLinesMost, bytes = instantLinesBytes): LineStore {
  const fileOf = (key: string) => {
    if (!/^[0-9a-f]{64}$/.test(key)) throw new Error("not a line key");
    return join(dir, `${key}.pcm`);
  };
  return {
    get: (key) =>
      inTurn(dir, async () => {
        const file = fileOf(key);
        let sound: Uint8Array;
        try {
          sound = new Uint8Array(await readFile(file));
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
          throw error;
        }
        if (sound.length === 0 || sound.length % 2 !== 0) return null;
        const now = new Date();
        await utimes(file, now, now).catch(() => {});
        return sound;
      }),
    put: (key, sound) =>
      inTurn(dir, async () => {
        const file = fileOf(key);
        if (sound.length === 0 || sound.length % 2 !== 0 || sound.length > bytes) return;
        await mkdir(dir, { recursive: true, mode: 0o700 });
        await chmod(dir, 0o700);
        const part = `${file}.part`;
        await writeFile(part, sound, { mode: 0o600 });
        await chmod(part, 0o600);
        await rename(part, file);
        await trim(dir, most, bytes);
      }),
  };
}

async function* oneText(text: string): AsyncGenerator<string> {
  yield text;
}

function joined(pieces: Uint8Array[]): Uint8Array {
  if (pieces.length === 1) return pieces[0].slice();
  const whole = new Uint8Array(pieces.reduce((sum, piece) => sum + piece.length, 0));
  let at = 0;
  for (const piece of pieces) {
    whole.set(piece, at);
    at += piece.length;
  }
  return whole;
}

export type InstantOptions = { voice: string | (() => string); speed: number; store: LineStore; lines?: (text: string) => boolean; said?: (text: string) => string; whole?: (said: string, sound: Uint8Array) => boolean };

export function withInstantLines(engine: SpeechEngine, options: InstantOptions): SpeechEngine {
  const lines = options.lines ?? isInstantLine;
  const { voice } = options;
  const keyOf = (words: string) => lineKey({ engine: engine.name, voice: typeof voice === "string" ? voice : voice(), speed: options.speed, rate: engine.sampleRate }, words);
  return {
    name: engine.name,
    sampleRate: engine.sampleRate,
    splitsSentences: engine.splitsSentences,
    check: (signal) => engine.check(signal),
    async *speak(text, signal) {
      for await (const piece of text) {
        const words = piece.trim();
        if (!lines(words)) {
          yield* engine.speak(oneText(piece), signal);
          continue;
        }
        const saidNow = () => options.said?.(words) ?? words;
        const keyNow = () => keyOf(saidNow());
        const whole = (sound: Uint8Array) => options.whole?.(saidNow(), sound) ?? true;
        const key = keyNow();
        const kept = await options.store.get(key).catch(() => null);
        signal.throwIfAborted();
        if (kept !== null && whole(kept)) {
          yield kept;
          continue;
        }
        const made: Uint8Array[] = [];
        for await (const sound of engine.speak(oneText(words), signal)) {
          made.push(sound);
          yield sound;
        }
        if (made.length === 0 || signal.aborted || keyNow() !== key) continue;
        const sound = joined(made);
        if (whole(sound)) void options.store.put(key, sound).catch(() => {});
      }
    },
  };
}

export function instantEngine(config: Pick<Config, "voice" | "kokoroVoice" | "kokoroSpeed" | "piperVoice">, engine: SpeechEngine, store: () => LineStore = () => lineStore(), said?: (text: string) => string): SpeechEngine {
  if (config.voice === "off") return engine;
  const piper = config.voice === "piper";
  return withInstantLines(engine, { voice: piper ? config.piperVoice : config.kokoroVoice, speed: piper ? 1 : config.kokoroSpeed, store: store(), said });
}
