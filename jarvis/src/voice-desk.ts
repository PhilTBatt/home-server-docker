import { hubApiUrl } from "./hub-tools.js";
import { mostOnlineVoices, onlineTroubles, onlineVoiceIdPattern, OnlineVoiceProblem, onlineVoiceRate, refusalCodePattern, type OnlinePick, type OnlineTrouble, type OnlineUsage, type OnlineVoice, type OnlineVoiceControl } from "./online-voice.js";
import { wavOf } from "./phone.js";
import { soundFor, withoutWakePhrase, type SpeechEngine } from "./speech.js";
import { pause } from "./wake.js";
import type { SaidWord, SaidWords } from "./said-words.js";

export const voiceTryLine = "Good evening, sir. The 18:05 is four minutes late. It still costs £12.40. I did ask.";
export const voiceToldEveryMs = 5 * 60_000;
export const voiceListAgainMs = 60_000;
export const voiceListMs = 15_000;
export const voiceWorkMs = 10_500;
export const voiceNextMs = 30_000;
export const voiceSendMs = 10_000;
export const voiceOffMs = 5 * 60_000;
export const voiceShutMs = 15_000;
export const voiceRetryMs = 15_000;
export const voiceShortestLoopMs = 1_000;
export const mostToldWords = 100;
export const mostSoundBytes = 2 * 1024 * 1024;
export const voiceWorkIdPattern = /^[0-9a-f]{16}$/;
export const voiceTokenNote = "voice on the phone: the hub wants Jarvis's own token (JARVIS_API_TOKEN in api/.env, the same value as API_TOKEN in jarvis/.env), so his voice can't be picked there";
export const voiceDeskFailures = [...onlineTroubles, "not-online", "no-speech", "failed", "too-slow", "words-full", "word-refused", "no-word", "guest", "locked"] as const;

export type VoiceDeskFailure = (typeof voiceDeskFailures)[number];
export type VoiceUses = "off" | "kokoro" | "piper" | "elevenlabs";
export type VoiceState = { engine: VoiceUses; voices: OnlineVoice[] | null; pick: OnlinePick | null; trouble: OnlineTrouble | null; code: string | null; usage: OnlineUsage | null; words: SaidWord[] | null };
export type VoiceWork = { id: string } & ({ do: "sample"; voice: string; steady: number } | { do: "use"; voice: string; steady: number } | { do: "say"; text: string } | { do: "add"; word: string; said: string } | { do: "remove"; word: string } | { do: "list" });
export type VoiceDone = { sound: Uint8Array<ArrayBuffer> } | { done: true } | { failed: VoiceDeskFailure; code?: string };
export type VoiceDesk = {
  tell(state: VoiceState, signal: AbortSignal): Promise<number>;
  next(signal: AbortSignal): Promise<{ status: number; work: VoiceWork | null; id?: string }>;
  answer(id: string, done: VoiceDone, signal: AbortSignal): Promise<number>;
};

const hidden = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800]+/gu;
const spelling = /^\p{L}[\p{L}\p{M}' -]*$/u;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function plain(text: string | null, most: number): string | null {
  if (text === null) return null;
  const flat = [...text.replace(hidden, " ").replace(/\s+/g, " ").trim()].slice(0, most).join("").trim();
  return flat === "" ? null : flat;
}

function isSpelling(value: unknown, most: number): value is string {
  return typeof value === "string" && value.length <= most && spelling.test(value);
}

function isSteady(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100;
}

function shownCode(code: string | null): string | null {
  return code !== null && refusalCodePattern.test(code) ? code : null;
}

function failureOf(error: unknown): VoiceDone {
  if (!(error instanceof OnlineVoiceProblem)) return { failed: "failed" };
  const code = shownCode(error.code);
  return { failed: error.trouble, ...(code === null ? {} : { code }) };
}

function toldVoices(voices: readonly OnlineVoice[]): OnlineVoice[] {
  const told: OnlineVoice[] = [];
  for (const one of voices) {
    const name = plain(one.name, 40);
    if (told.length === mostOnlineVoices || name === null || !onlineVoiceIdPattern.test(one.id) || told.some((other) => other.id === one.id)) continue;
    told.push({ id: one.id, name, about: plain(one.about, 100), made: one.made });
  }
  return told;
}

export function voiceStateOf(parts: { uses: VoiceUses; voices: readonly OnlineVoice[] | null; online: Pick<OnlineVoiceControl, "picked" | "trouble" | "code" | "usage"> | null; words: Pick<SaidWords, "own"> | null }): VoiceState {
  const picked = parts.online?.picked() ?? null;
  const usage = parts.online?.usage() ?? null;
  const name = plain(picked?.name ?? null, 40);
  return {
    engine: parts.uses,
    voices: parts.online === null || parts.voices === null ? null : toldVoices(parts.voices),
    pick: picked === null || name === null || !onlineVoiceIdPattern.test(picked.id) ? null : { id: picked.id, name, steady: Math.min(100, Math.max(0, Math.round(picked.steady))) },
    trouble: parts.online?.trouble() ?? null,
    code: shownCode(parts.online?.code() ?? null),
    usage: usage === null ? null : { month: usage.month, characters: Math.max(0, Math.round(usage.characters)), most: Math.max(0, Math.round(usage.most)), costEstimateUsd: Math.max(0, usage.costEstimateUsd) },
    words: parts.words === null ? null : parts.words.own().filter((one) => isSpelling(one.word, 40) && isSpelling(one.said, 60)).slice(0, mostToldWords).map((one) => ({ word: one.word, said: one.said })),
  };
}

export function readVoiceWork(value: unknown): VoiceWork | null {
  if (!isObject(value) || typeof value.id !== "string" || !voiceWorkIdPattern.test(value.id)) return null;
  const { id } = value;
  const keys = Object.keys(value).sort().join(",");
  if ((value.do === "sample" || value.do === "use") && keys === "do,id,steady,voice" && typeof value.voice === "string" && onlineVoiceIdPattern.test(value.voice) && isSteady(value.steady)) return { id, do: value.do, voice: value.voice, steady: value.steady };
  if (value.do === "say" && keys === "do,id,text" && isSpelling(value.text, 60)) return { id, do: "say", text: value.text };
  if (value.do === "add" && keys === "do,id,said,word" && isSpelling(value.word, 40) && isSpelling(value.said, 60)) return { id, do: "add", word: value.word, said: value.said };
  if (value.do === "list" && keys === "do,id") return { id, do: "list" };
  if (value.do === "remove" && keys === "do,id,word" && isSpelling(value.word, 40)) return { id, do: "remove", word: value.word };
  return null;
}

export function voiceDesk(token: string, url = hubApiUrl): VoiceDesk {
  const auth = { Authorization: `Bearer ${token}` };
  const post = async (path: string, type: string, body: string | Uint8Array<ArrayBuffer>, signal: AbortSignal): Promise<number> => {
    const response = await fetch(`${url}/voice/${path}`, { method: "POST", headers: { ...auth, "content-type": type }, body, redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(voiceSendMs)]) });
    await response.body?.cancel().catch(() => {});
    return response.status;
  };
  return {
    tell: (state, signal) => post("told", "application/json", JSON.stringify(state), signal),
    async next(signal) {
      const response = await fetch(`${url}/voice/next`, { headers: auth, redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(voiceNextMs)]) });
      if (response.status !== 200) {
        await response.body?.cancel().catch(() => {});
        return { status: response.status, work: null };
      }
      const parsed: unknown = await response.json().catch(() => null);
      const work = readVoiceWork(parsed);
      return { status: 200, work, ...(work === null && isObject(parsed) && typeof parsed.id === "string" && voiceWorkIdPattern.test(parsed.id) ? { id: parsed.id } : {}) };
    },
    answer: (id, done, signal) => ("sound" in done ? post(`${id}/sound`, "audio/wav", done.sound, signal) : post(`${id}/done`, "application/json", JSON.stringify(done), signal)),
  };
}

export type VoiceDoDeps = { list?: (signal: AbortSignal) => Promise<void>; engine: () => SpeechEngine | null; online: OnlineVoiceControl | null; words: SaidWords | null; line?: string; said?: (text: string) => string };

function sameLetters(one: string, other: string): boolean {
  const letters = (text: string) => text.toLowerCase().replace(/[ -]+/g, " ").trim();
  return letters(one) === letters(other);
}

async function doVoiceWork(work: VoiceWork, deps: VoiceDoDeps, signal: AbortSignal): Promise<VoiceDone> {
  if (work.do === "sample" || work.do === "use") {
    if (deps.online === null) return { failed: "not-online" };
    if (work.do === "use") {
      await deps.online.pick(work.voice, work.steady, signal);
      return { done: true };
    }
    const line = deps.line ?? voiceTryLine;
    return { sound: wavOf(await deps.online.sample(work.voice, work.steady, deps.said?.(line) ?? line, signal), onlineVoiceRate) };
  }
  if (work.do === "list") {
    if (deps.online === null || deps.list === undefined) return { failed: "not-online" };
    await deps.list(signal);
    return { done: true };
  }
  if (work.do === "say") {
    const engine = deps.engine();
    return engine === null ? { failed: "no-speech" } : { sound: wavOf(await soundFor(engine, `${work.text}.`, signal), engine.sampleRate) };
  }
  if (deps.words === null) return { failed: "failed" };
  if (work.do === "remove") return (await deps.words.remove(work.word)) ? { done: true } : { failed: "no-word" };
  const kept = await deps.words.add(work.word, work.said);
  if ("added" in kept) return { done: true };
  if (deps.words.own().length >= mostToldWords) return { failed: "words-full" };
  return { failed: sameLetters(work.word, work.said) || withoutWakePhrase(work.said) !== work.said ? "word-refused" : "failed" };
}

export async function voiceWorkDone(work: VoiceWork, deps: VoiceDoDeps, signal: AbortSignal, ms = voiceWorkMs): Promise<VoiceDone> {
  const limit = AbortSignal.timeout(ms);
  const within = AbortSignal.any([signal, limit]);
  const late = new Promise<VoiceDone>((resolve) => within.addEventListener("abort", () => resolve({ failed: "too-slow" }), { once: true }));
  const made = doVoiceWork(work, deps, within).catch((error: unknown): VoiceDone => (limit.aborted ? { failed: "too-slow" } : failureOf(error)));
  const done = await Promise.race([made, late]);
  return "sound" in done && (done.sound.length <= 44 || done.sound.length > mostSoundBytes) ? { failed: "failed" } : done;
}

const workNames: Readonly<Record<VoiceWork["do"], string>> = { sample: "a voice played", use: "a voice picked", say: "a word played", add: "a word added", remove: "a word taken out", list: "his voices looked up afresh" };

export type VoiceDeskDeps = Omit<VoiceDoDeps, "list"> & {
  desk: VoiceDesk;
  uses: VoiceUses;
  note: (line: string) => void;
  signal: AbortSignal;
  shut?: () => "guest" | "locked" | null;
  now?: () => number;
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
  workMs?: number;
  shortestLoopMs?: number;
};

export function watchVoiceDesk(deps: VoiceDeskDeps): Promise<void> {
  const { desk, online, words, signal } = deps;
  const wait = deps.wait ?? pause;
  const now = deps.now ?? (() => performance.now());
  const shut = () => deps.shut?.() ?? null;
  const rest = (ms: number) => wait(ms, signal).catch(() => {});
  let voices: OnlineVoice[] | null = null;
  let due = Number.NEGATIVE_INFINITY;
  let telling: Promise<void> | null = null;
  let again = false;
  let looking: Promise<void> | null = null;
  let lists = 0;
  let newest = 0;
  let failing: string | null = null;
  let refused: number | null = null;
  const once = (line: string) => {
    if (failing !== line) deps.note(line);
    failing = line;
  };

  const sendState = async (): Promise<void> => {
    if (shut() !== null || signal.aborted) return;
    const status = await desk.tell(voiceStateOf({ uses: deps.uses, voices, online, words }), signal).catch(() => 0);
    if (signal.aborted) return;
    if (status !== 200) due = Math.min(due, now() + voiceListAgainMs);
    if (status === 400 && refused !== 400) deps.note("voice on the phone: the hub didn't take how his voice is set, so the API and Jarvis may be from different updates");
    refused = status === 200 ? null : status;
  };
  const tell = (): Promise<void> => {
    again = true;
    telling ??= (async () => {
      while (again) {
        again = false;
        await sendState().catch(() => {});
      }
      telling = null;
    })();
    return telling;
  };
  const listed = async (within: AbortSignal, fresh: boolean): Promise<void> => {
    if (online === null) return;
    const mine = ++lists;
    const found = await online.list(within, { fresh });
    if (mine < newest) return;
    newest = mine;
    voices = [...found];
  };
  const look = (): Promise<void> => {
    if (online === null) return Promise.resolve();
    looking ??= listed(AbortSignal.any([signal, AbortSignal.timeout(voiceListMs)]), false)
      .catch(() => void (due = Math.min(due, now() + voiceListAgainMs)))
      .then(tell)
      .finally(() => {
        looking = null;
      });
    return looking;
  };

  const doing = { ...deps, list: (within: AbortSignal) => listed(within, true) };
  const handle = async (work: VoiceWork): Promise<void> => {
    const why = shut();
    const began = now();
    const done: VoiceDone = why !== null ? { failed: why } : await voiceWorkDone(work, doing, signal, deps.workMs);
    if (signal.aborted) return;
    if ("done" in done || work.do === "list") await tell();
    const status = await desk.answer(work.id, done, signal).catch(() => 0);
    if (work.do === "sample" || work.do === "say") void tell();
    deps.note(`voice on the phone: ${workNames[work.do]}, ${"failed" in done ? `but not done (${done.failed}${done.code === undefined ? "" : `, their word for it: ${done.code}`})` : "done"}, ${Math.round(now() - began)} ms${status === 200 ? "" : `; the hub didn't take it (${status === 0 ? "not reached" : status})`}`);
  };

  const stops = [online?.changed(() => void tell()), words?.changed(() => void tell())];
  signal.addEventListener("abort", () => stops.forEach((stop) => stop?.()), { once: true });

  return (async () => {
    while (!signal.aborted) {
      const started = now();
      if (shut() !== null) {
        due = Number.NEGATIVE_INFINITY;
        await rest(voiceShutMs);
        continue;
      }
      if (now() >= due) {
        due = now() + voiceToldEveryMs;
        void tell();
        void look();
      }
      try {
        const reply = await desk.next(signal);
        if (reply.status === 403 || reply.status === 404) {
          if (reply.status === 403) once(voiceTokenNote);
          due = Number.NEGATIVE_INFINITY;
          await rest(voiceOffMs);
          continue;
        }
        if (reply.status !== 200 && reply.status !== 204) throw new Error(`the hub answered ${reply.status}`);
        failing = null;
        if (reply.id !== undefined) await desk.answer(reply.id, { failed: "failed" }, signal);
        if (reply.work !== null) {
          const handled = handle(reply.work);
          if (reply.work.do !== "list") await handled;
          continue;
        }
      } catch {
        if (signal.aborted) return;
        once("voice on the phone: couldn't ask the hub, so trying again shortly");
        due = Number.NEGATIVE_INFINITY;
        await rest(voiceRetryMs);
        continue;
      }
      const left = (deps.shortestLoopMs ?? voiceShortestLoopMs) - (now() - started);
      if (left > 0) await rest(left);
    }
  })();
}
