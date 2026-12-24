import { createReadStream } from "node:fs";
import { chmod, copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { answerLogFile, logVersion } from "./answer-log.js";
import { elevenName, ElevenProblem, elevenProblems, sampleLimits, voiceNameMost, cleanName, wholeEnoughToKeep, type ElevenLabs, type ElevenLimits, type ElevenVoice } from "./elevenlabs.js";
import { lineStore, withInstantLines, type LineStore } from "./line-cache.js";
import { onlineTroubles, onlineVoiceIdPattern, onlineVoiceRate, OnlineVoiceProblem, steadyLevels, withCode, type OnlinePick, type OnlineTrouble, type OnlineUsage, type OnlineVoice, type OnlineVoiceControl } from "./online-voice.js";
import { inTurn } from "./private-file.js";
import { createRests, NothingSent, OnlineResting, spareVoice } from "./spare-voice.js";
import { soundFor, type SpeechEngine } from "./speech.js";
import { londonDate } from "./spend.js";

export const onlineVoiceFile = fileURLToPath(new URL("../data/online-voice.json", import.meta.url));
export const usdPerThousandCharacters = 0.04;
export const onlineBatchMs = 60_000;
export const voicesKeptMs = 10 * 60_000;
export const voicesAskedMs = 10_000;
export const workedAgainMs = 60 * 60_000;
export const mostlyUsed = 0.8;
export const owedMs = 3 * 60_000;

type ToldTrouble = Exclude<OnlineTrouble, "no-voice">;
type Told = { on: string; open: boolean };
export type OnlineVoiceKept = { pick: OnlinePick | null; month: string; characters: number; left: { month: string; characters: number } | null; told: Partial<Record<ToldTrouble, Told>>; mostly: string | null; worked: string | null };
export type OnlineVoiceStore = { load(): Promise<OnlineVoiceKept>; save(kept: OnlineVoiceKept): Promise<void> };

export const spareLines: Record<ToldTrouble, string> = {
  away: "That's my spare voice, by the way. The usual one isn't answering.",
  key: "That's my spare voice, by the way. The usual one's key has been turned down.",
  plan: "That's my spare voice, by the way. The usual one's plan has run out.",
  "voice-gone": "That's my spare voice, by the way. The usual one has gone from your account, so pick another on your phone.",
  limit: "That's my spare voice, by the way. The usual one has said all you'll pay for this month.",
};
export const spareOverLine = "That was my spare voice for a moment, by the way. The usual one's back.";
export const mostlyUsedLine = "By the way, I've used four fifths of this month's voice. I'll try to be brief.";

export const problemWords: Record<OnlineTrouble, string> = {
  ...elevenProblems,
  limit: "This month's characters are used up (JARVIS_ELEVENLABS_CHARACTERS)",
  "no-voice": "No voice is picked yet: pick one on the phone, in Settings",
};
export const lockedProblem = "The hub is locked down, so nothing goes to ElevenLabs";
export const steadyProblem = `Steadiness is a whole number from ${steadyLevels.least} to ${steadyLevels.most}`;
export const notSavedNote = "couldn't save which online voice he uses and how much of the month is gone, so a restart may forget some of it";

export const partlyLostNote = "some of what he keeps about his online voice couldn't be read, but the month's characters could, so the count goes on from there";
export const lostNote = "what he keeps about his online voice couldn't be read, and the answer log has nothing for this month, so the count starts again at nought: their own site has the real one";
export const movedNote = "ElevenLabs wouldn't make his voice with the first of their quick models, so he uses the second until he's next started";

export function recountedNote(characters: number, missing = false): string {
  return `what he keeps about his online voice ${missing ? "is missing" : "couldn't be read"}, so this month's count was added up from the answer log: ${characters} characters, give or take his last minute of talking`;
}

export function noOnlineVoice(): OnlineVoiceKept {
  return { pick: null, month: "", characters: 0, left: null, told: {}, mostly: null, worked: null };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isSteady = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= steadyLevels.least && (value as number) <= steadyLevels.most;
const isMonth = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}$/.test(value);
const isTime = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value) && !Number.isNaN(Date.parse(value));

function readPick(value: unknown): OnlinePick | null {
  if (!isObject(value) || typeof value.id !== "string" || !onlineVoiceIdPattern.test(value.id) || !isSteady(value.steady)) return null;
  return typeof value.name === "string" && value.name !== "" && cleanName(value.name, voiceNameMost) === value.name ? { id: value.id, name: value.name, steady: value.steady } : null;
}

function readUsed(value: unknown): { month: string; characters: number } | null {
  if (!isObject(value) || !(value.month === "" || isMonth(value.month)) || !Number.isSafeInteger(value.characters) || (value.characters as number) < 0) return null;
  return { month: value.month as string, characters: value.characters as number };
}

export function readOnlineVoice(value: unknown): OnlineVoiceKept | null {
  if (!isObject(value) || !isObject(value.told)) return null;
  const pick = value.pick === null ? null : readPick(value.pick);
  if (pick === null && value.pick !== null) return null;
  const used = readUsed(value);
  if (used === null || !(value.left === null || readUsed(value.left) !== null)) return null;
  if (!(value.mostly === null || isMonth(value.mostly)) || !(value.worked === null || isTime(value.worked))) return null;
  const told: OnlineVoiceKept["told"] = {};
  for (const [trouble, when] of Object.entries(value.told)) {
    if (trouble === "no-voice" || !(onlineTroubles as readonly string[]).includes(trouble) || !isObject(when) || typeof when.on !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(when.on) || typeof when.open !== "boolean") return null;
    told[trouble as ToldTrouble] = { on: when.on, open: when.open };
  }
  return { pick, ...used, left: value.left === null ? null : readUsed(value.left), told, mostly: value.mostly as string | null, worked: value.worked as string | null };
}

function charactersIn(line: string, month: string): number {
  if (!line.includes('"online-voice"')) return 0;
  try {
    const fields: unknown = JSON.parse(line);
    if (!isObject(fields) || fields.kind !== "online-voice" || typeof fields.at !== "string" || Number.isNaN(Date.parse(fields.at)) || londonDate(new Date(fields.at)).slice(0, 7) !== month) return 0;
    return Number.isSafeInteger(fields.characters) && (fields.characters as number) > 0 ? (fields.characters as number) : 0;
  } catch {
    return 0;
  }
}

export async function countedInLog(file: string, month: string): Promise<number> {
  const stream = createReadStream(file, { encoding: "utf8" });
  let characters = 0;
  try {
    await new Promise<void>((resolve, reject) => stream.once("open", () => resolve()).once("error", reject));
    for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) characters += charactersIn(line, month);
  } catch {
    return characters;
  } finally {
    stream.destroy();
  }
  return characters;
}

export function fileOnlineVoice(file = onlineVoiceFile, note: (line: string) => void = () => {}, log = answerLogFile, now: () => Date = () => new Date()): OnlineVoiceStore {
  const recounted = async (): Promise<{ month: string; characters: number }> => {
    const month = londonDate(now()).slice(0, 7);
    return { month, characters: await countedInLog(log, month) };
  };
  const save = (kept: OnlineVoiceKept): Promise<void> =>
    inTurn(file, async () => {
      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      const next = `${file}.next`;
      await writeFile(next, `${JSON.stringify(kept)}\n`, { mode: 0o600 });
      await chmod(next, 0o600);
      await rename(next, file);
    });
  const putBack = async (kept: OnlineVoiceKept): Promise<OnlineVoiceKept> => {
    await save(kept).catch(() => note(notSavedNote));
    return kept;
  };
  return {
    async load() {
      let value: unknown = null;
      try {
        value = JSON.parse(await readFile(file, "utf8"));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          const used = await recounted();
          if (used.characters === 0) return noOnlineVoice();
          note(recountedNote(used.characters, true));
          return putBack({ ...noOnlineVoice(), ...used });
        }
      }
      const kept = readOnlineVoice(value);
      if (kept !== null) return kept;
      const beside = `${file}.unread-${now().toISOString().replace(/[^0-9]/g, "")}`;
      await copyFile(file, beside).catch(() => rename(file, beside)).catch(() => {});
      const pick = isObject(value) ? readPick(value.pick) : null;
      const known = readUsed(value);
      if (known !== null) {
        note(partlyLostNote);
        return putBack({ ...noOnlineVoice(), ...known, pick });
      }
      const used = await recounted();
      note(used.characters === 0 ? lostNote : recountedNote(used.characters));
      return putBack({ ...noOnlineVoice(), ...(used.characters === 0 ? {} : used), pick });
    },
    save,
  };
}

export type Lined = (engine: SpeechEngine, options: { voice: () => string; speed: number; lines?: (text: string) => boolean; whole?: (said: string, sound: Uint8Array) => boolean }) => SpeechEngine;

export type OnlineVoiceDeps = {
  eleven: ElevenLabs;
  spare: SpeechEngine;
  most: number;
  kept: OnlineVoiceKept;
  save: (kept: OnlineVoiceKept) => Promise<void>;
  record: (line: object) => Promise<void>;
  shut: () => boolean;
  quiet: () => boolean;
  note: (line: string) => void;
  lined?: Lined;
  store?: LineStore;
  now?: () => Date;
  headStartMs?: number;
  lateMs?: number;
  batchMs?: number;
};

export type OnlineVoiceMade = { engine: SpeechEngine; control: OnlineVoiceControl; last(ended?: string): string | null; unsaid(): void; close(): Promise<void> };

export function costOf(characters: number): number {
  return Number(((characters / 1000) * usdPerThousandCharacters).toFixed(6));
}

export function createOnlineVoice(deps: OnlineVoiceDeps): OnlineVoiceMade {
  const { eleven, most } = deps;
  const now = deps.now ?? (() => new Date());
  const store = deps.store ?? lineStore();
  const lined: Lined = deps.lined ?? ((engine, options) => withInstantLines(engine, { ...options, store }));
  const kept: OnlineVoiceKept = structuredClone(deps.kept);
  const rests = createRests(() => now().getTime());
  const listeners = new Set<() => void>();
  let listed: { at: number; voices: OnlineVoice[] } | null = null;
  let listAsked = 0;
  let overLimit = false;
  let owed: { why: ToldTrouble; code: string | null; at: number } | null = null;
  let refused: { trouble: OnlineTrouble; code: string } | null = null;
  let movedTold = false;
  let takeBack: (() => void) | null = null;
  let batch = { characters: 0, requests: 0 };
  let batching: NodeJS.Timeout | undefined;
  let writing: Promise<void> = Promise.resolve();
  let saving: Promise<void> | null = null;
  let again = false;
  let saveFailed = false;

  const changed = () => {
    for (const listener of listeners) listener();
  };

  const keep = (): Promise<void> => {
    if (saving !== null) {
      again = true;
      return saving;
    }
    saving = (async () => {
      do {
        again = false;
        try {
          await deps.save(structuredClone(kept));
          saveFailed = false;
        } catch {
          if (!saveFailed) deps.note(notSavedNote);
          saveFailed = true;
        }
      } while (again);
      saving = null;
    })();
    return saving;
  };

  const roll = () => {
    const month = londonDate(now()).slice(0, 7);
    if (kept.month === month) return;
    const left = { month: kept.month, characters: kept.characters };
    kept.characters = kept.left?.month === month ? kept.left.characters : 0;
    kept.month = month;
    if (left.characters > 0 || kept.left?.month === month) kept.left = left;
    overLimit = false;
    void keep();
  };

  const trouble = (): OnlineTrouble | null => {
    roll();
    if (kept.pick === null) return "no-voice";
    return overLimit || kept.characters >= most ? "limit" : rests.trouble();
  };

  const code = (): string | null => {
    const now = trouble();
    return refused !== null && refused.trouble === now ? refused.code : null;
  };

  const watched = (job: () => void) => {
    const before = [trouble(), code()].join();
    job();
    if ([trouble(), code()].join() !== before) changed();
  };

  const flush = (): Promise<void> => {
    clearTimeout(batching);
    batching = undefined;
    if (batch.characters <= 0) return writing;
    const { characters, requests } = batch;
    batch = { characters: 0, requests: 0 };
    writing = writing.then(() => deps.record({ v: logVersion, kind: "online-voice", at: now().toISOString(), characters, requests: Math.max(1, requests), costEstimateUsd: costOf(characters) })).catch(() => {});
    changed();
    return writing;
  };

  const count = (characters: number, requests: number) => {
    kept.characters = Math.max(0, kept.characters + characters);
    batch.characters += characters;
    batch.requests += requests;
    if (batching === undefined) {
      batching = setTimeout(() => void flush(), deps.batchMs ?? onlineBatchMs);
      batching.unref();
    }
    void keep();
  };

  async function send(words: string, voice: ElevenVoice, signal: AbortSignal, started?: () => void, limits?: ElevenLimits): Promise<Uint8Array> {
    if (deps.shut()) throw new NothingSent();
    const characters = [...words].length;
    roll();
    if (overLimit || kept.characters + characters > most) {
      watched(() => (overLimit = true));
      throw new OnlineVoiceProblem("limit", problemWords.limit);
    }
    const { month } = kept;
    count(characters, 1);
    const charged = (told: number) => {
      roll();
      if (told > characters && kept.month === month) count(told - characters, 0);
    };
    try {
      return await eleven.sound(words, voice, signal, started, limits, charged);
    } catch (error) {
      if (error instanceof ElevenProblem && error.unused) {
        roll();
        if (kept.month === month) count(-characters, -1);
      }
      throw error;
    } finally {
      const moved = eleven.moved();
      if (moved !== null && !movedTold) {
        movedTold = true;
        deps.note(withCode(movedNote, moved.code));
      }
    }
  }

  const failed = (why: OnlineTrouble, said: string | null = null) =>
    watched(() => {
      rests.failed(why);
      refused = said === null ? null : { trouble: why, code: said };
      if (why === "voice-gone") listed = null;
      if (kept.worked === null) return;
      if (now().getTime() - Date.parse(kept.worked) >= workedAgainMs) for (const told of Object.values(kept.told)) told.open = false;
      kept.worked = null;
      void keep();
    });

  const worked = () =>
    watched(() => {
      rests.worked();
      refused = null;
      if (kept.worked !== null) return;
      kept.worked = now().toISOString();
      void keep();
    });

  async function live(words: string, signal: AbortSignal, started: () => void, anyway: boolean): Promise<Uint8Array> {
    const { pick } = kept;
    if (pick === null) throw new OnlineVoiceProblem("no-voice", problemWords["no-voice"]);
    const resting = rests.resting();
    if (resting !== null && !(anyway && resting === "away")) throw new OnlineResting(resting, problemWords[resting]);
    try {
      const sound = await send(words, pick, signal, started);
      if (kept.pick === pick) worked();
      return sound;
    } catch (error) {
      if (!signal.aborted && kept.pick === pick && error instanceof ElevenProblem) failed(error.trouble, error.code);
      throw error;
    }
  }

  const speaking = (make: (words: string, signal: AbortSignal) => Promise<Uint8Array>): SpeechEngine => ({
    name: elevenName,
    sampleRate: onlineVoiceRate,
    splitsSentences: false,
    async *speak(text, signal) {
      for await (const piece of text) if (piece.trim() !== "") yield await make(piece.trim(), signal);
    },
    async check(signal) {
      const { pick } = kept;
      if (pick === null) throw new OnlineVoiceProblem("no-voice", problemWords["no-voice"]);
      await named(pick.id, signal);
    },
  });

  const voiceKey = (voice: ElevenVoice) => `${voice.id} ${eleven.model()} ${voice.steady}`;

  async function list(signal: AbortSignal, options: { fresh?: boolean } = {}): Promise<OnlineVoice[]> {
    if (deps.shut()) throw new OnlineVoiceProblem("away", lockedProblem);
    const at = now().getTime();
    if (listed === null || at - listed.at >= voicesKeptMs || at < listed.at || (options.fresh === true && at - listAsked >= voicesAskedMs)) {
      listAsked = at;
      listed = { at, voices: await eleven.voices(signal) };
    }
    return listed.voices.map((voice) => ({ ...voice }));
  }

  async function named(id: string, signal: AbortSignal): Promise<OnlineVoice> {
    const mine = (voice: OnlineVoice) => voice.id === id;
    const found = (await list(signal)).find(mine) ?? (await list(signal, { fresh: true })).find(mine);
    if (found === undefined) throw new OnlineVoiceProblem("voice-gone", problemWords["voice-gone"]);
    return found;
  }

  const mayTell = (why: ToldTrouble): boolean => {
    const told = kept.told[why];
    const today = londonDate(now());
    if (told === undefined) return true;
    return why === "limit" ? told.on.slice(0, 7) !== today.slice(0, 7) : !told.open && told.on !== today;
  };

  const engine = spareVoice({
    online: (started, anyway = false) => lined(speaking((words, signal) => live(words, signal, started, anyway)), { voice: () => (kept.pick === null ? "none" : voiceKey(kept.pick)), speed: 1, whole: wholeEnoughToKeep }),
    spare: deps.spare,
    slow: () => failed("away"),
    stepped: (why) => {
      if (why !== "no-voice") owed = { why, code: refused?.trouble === why ? refused.code : null, at: now().getTime() };
    },
    headStartMs: deps.headStartMs,
    lateMs: deps.lateMs,
  });

  return {
    engine,
    control: {
      picked: () => (kept.pick === null ? null : { ...kept.pick }),
      trouble,
      code,
      usage(): OnlineUsage {
        roll();
        return { month: kept.month, characters: kept.characters, most, costEstimateUsd: costOf(kept.characters) };
      },
      list,
      async pick(id, steady, signal) {
        if (!isSteady(steady)) throw new Error(steadyProblem);
        const voice = await named(id, signal);
        const pick = { id, name: voice.name, steady };
        kept.pick = pick;
        rests.worked();
        refused = null;
        await keep();
        changed();
        return { ...pick };
      },
      async sample(id, steady, line, signal) {
        if (!isSteady(steady)) throw new Error(steadyProblem);
        const voice = { id, steady };
        const make = async (words: string, within: AbortSignal) => {
          await named(id, within);
          const sound = await send(words, voice, within, undefined, sampleLimits);
          if (rests.trouble() !== null && rests.trouble() !== "voice-gone") worked();
          return sound;
        };
        return soundFor(lined(speaking(make), { voice: () => voiceKey(voice), speed: 1, lines: () => true, whole: wholeEnoughToKeep }), line, signal);
      },
      changed(listener) {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    },
    last(ended = "") {
      if (deps.quiet() || /\?["'\u2019\u201d)\]]*\s*$/.test(ended)) return null;
      const since = owed;
      const why = since === null || now().getTime() - since.at >= owedMs ? null : since.why;
      owed = null;
      takeBack = null;
      roll();
      if (why !== null && mayTell(why)) {
        const before = kept.told[why];
        kept.told[why] = { on: londonDate(now()), open: true };
        takeBack = () => {
          if (before === undefined) delete kept.told[why];
          else kept.told[why] = before;
          owed ??= since;
        };
        void keep();
        const over = trouble() === null;
        deps.note(`${over ? "the spare voice spoke for a moment" : "that's the spare voice"}: ${withCode(problemWords[why], since?.code ?? null)}`);
        return over ? spareOverLine : spareLines[why];
      }
      if (kept.characters < most * mostlyUsed || kept.mostly === kept.month || trouble() !== null) return null;
      const before = kept.mostly;
      kept.mostly = kept.month;
      takeBack = () => (kept.mostly = before);
      void keep();
      deps.note("over four fifths of the month's characters for his online voice are used");
      return mostlyUsedLine;
    },
    unsaid() {
      if (takeBack === null) return;
      takeBack();
      takeBack = null;
      void keep();
    },
    async close() {
      await flush();
      await saving;
    },
  };
}
