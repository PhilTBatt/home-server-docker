import { cutWhole, unseenCharacters } from "../../unseen.js";

export const voiceKeptMs = 15 * 60_000;
export const mostVoices = 60;
export const mostSaidWords = 100;
export const mostVoiceName = 40;
export const mostVoiceAbout = 100;
export const mostWord = 40;
export const mostSaid = 60;
export const voiceIdPattern = /^[A-Za-z0-9]{8,40}$/;
export const voiceEngines = ["kokoro", "piper", "elevenlabs", "off"] as const;
export const voiceTroubles = ["no-voice", "key", "limit", "plan", "voice-gone", "away"] as const;

export type VoiceEngine = (typeof voiceEngines)[number];
export type VoiceTrouble = (typeof voiceTroubles)[number];
export type ToldVoice = { id: string; name: string; about: string | null; made: boolean };
export type VoicePick = { id: string; name: string; steady: number };
export type VoiceUsage = { month: string; characters: number; most: number; costEstimateUsd: number };
export type SaidWord = { word: string; said: string };
export type VoiceState = { engine: VoiceEngine; voices: ToldVoice[] | null; pick: VoicePick | null; trouble: VoiceTrouble | null; code: string | null; usage: VoiceUsage | null; words: SaidWord[] | null };
export type VoiceStateView = ({ state: "known"; ageMs: number } & VoiceState) | { state: "old" } | { state: "never" };
export type VoiceTold = {
  tell(body: unknown, at: number): { changed: boolean } | null;
  view(at: number): VoiceStateView;
  forget(): void;
};

const stateKeys = ["engine", "voices", "pick", "trouble", "code", "usage", "words"];
const codePattern = /^[a-z_]{1,60}$/;
const wordPattern = /^\p{L}[\p{L}\p{M}' -]*$/u;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function hasOnly(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return isRecord(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function plain(value: unknown, most: number): string | null {
  if (typeof value !== "string" || value.length > most * 8) return null;
  const flat = cutWhole(value.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim(), most).trim();
  return flat === "" ? null : flat;
}

export function readSpelling(value: unknown, most: number): string | null {
  if (typeof value !== "string" || value.length > most * 4) return null;
  const flat = value.normalize("NFC").replace(/[\u2018\u2019]/g, "'").replace(/[\u2010\u2011]/g, "-").replace(/\s+/g, " ").trim();
  return flat.length <= most && wordPattern.test(flat) ? flat : null;
}

export function readSteady(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && !Object.is(value, -0) && value >= 0 && value <= 100 ? value : null;
}

export function readCode(value: unknown): string | null {
  return typeof value === "string" && codePattern.test(value) ? value : null;
}

export function readVoiceId(value: unknown): string | null {
  return typeof value === "string" && voiceIdPattern.test(value) ? value : null;
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1_000_000_000;
}

function readVoice(value: unknown): ToldVoice | null {
  if (!hasOnly(value, ["id", "name", "about", "made"])) return null;
  const id = readVoiceId(value.id);
  const name = plain(value.name, mostVoiceName);
  const about = value.about === null ? null : plain(value.about, mostVoiceAbout);
  if (id === null || name === null || typeof value.made !== "boolean" || (value.about !== null && typeof value.about !== "string")) return null;
  return { id, name, about, made: value.made };
}

function readPick(value: unknown): VoicePick | null {
  if (!hasOnly(value, ["id", "name", "steady"])) return null;
  const id = readVoiceId(value.id);
  const name = plain(value.name, mostVoiceName);
  const steady = readSteady(value.steady);
  return id === null || name === null || steady === null ? null : { id, name, steady };
}

function readUsage(value: unknown): VoiceUsage | null {
  if (!hasOnly(value, ["month", "characters", "most", "costEstimateUsd"])) return null;
  const { month, characters, most, costEstimateUsd } = value;
  if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !isCount(characters) || !isCount(most)) return null;
  if (typeof costEstimateUsd !== "number" || !(costEstimateUsd >= 0) || costEstimateUsd > 1_000_000) return null;
  return { month, characters, most, costEstimateUsd };
}

export function readSaidWord(value: unknown): SaidWord | null {
  if (!hasOnly(value, ["word", "said"])) return null;
  const word = readSpelling(value.word, mostWord);
  const said = readSpelling(value.said, mostSaid);
  return word === null || said === null ? null : { word, said };
}

function readAll<T>(value: unknown, most: number, read: (one: unknown) => T | null, keyOf: (one: T) => string): T[] | null {
  if (!Array.isArray(value) || value.length > most) return null;
  const all: T[] = [];
  for (const one of value as unknown[]) {
    const found = read(one);
    if (found === null || all.some((other) => keyOf(other) === keyOf(found))) return null;
    all.push(found);
  }
  return all;
}

export function readVoiceState(body: unknown): VoiceState | null {
  if (!hasOnly(body, stateKeys)) return null;
  const engine = voiceEngines.find((one) => one === body.engine);
  const trouble = body.trouble === null ? null : voiceTroubles.find((one) => one === body.trouble);
  if (engine === undefined || trouble === undefined) return null;
  const voices = body.voices === null ? null : readAll(body.voices, mostVoices, readVoice, (one) => one.id);
  const pick = body.pick === null ? null : readPick(body.pick);
  const code = readCode(body.code);
  const usage = body.usage === null ? null : readUsage(body.usage);
  const words = body.words === null ? null : readAll(body.words, mostSaidWords, readSaidWord, (one) => one.word.toLowerCase());
  if ((voices === null && body.voices !== null) || (pick === null && body.pick !== null) || (code === null && body.code !== null) || (usage === null && body.usage !== null) || (words === null && body.words !== null)) return null;
  return { engine, voices, pick, trouble, code, usage, words };
}

export function createVoiceTold(keptMs = voiceKeptMs): VoiceTold {
  let kept: { state: VoiceState; at: number } | null = null;
  let lapsed = false;
  return {
    tell(body, at) {
      const state = readVoiceState(body);
      if (state === null) return null;
      const changed = kept === null || JSON.stringify(kept.state) !== JSON.stringify(state);
      kept = { state, at };
      return { changed };
    },
    view(at) {
      if (kept !== null && at - kept.at > keptMs) {
        kept = null;
        lapsed = true;
      }
      if (kept === null) return { state: lapsed ? "old" : "never" };
      return { state: "known", ageMs: Math.max(0, at - kept.at), ...kept.state };
    },
    forget() {
      kept = null;
      lapsed = false;
    },
  };
}
