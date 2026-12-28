import { requestIn } from "./code-words.js";
import type { EarsAnswer, EarsVoice, Unscored } from "./ears-client.js";
import { typeYes } from "./hub-tools.js";
import type { FollowAsk, WakeEvent, WakeLend } from "./wake.js";

export const yesListenMs = 10_000;
export const yesStartMs = 6_000;
export const yesCapMs = 45_000;
export const yesOrphanMs = 5_000;
export const yesBusyMs = 35_000;
export const yesQuietMs = 20_000;
export const yesQuietCheckMs = 100;
export const yesWords = ["yes", "yeah", "yep", "yup"];
export const yesBlockWords = ["no", "not", "don't", "dont", "wait", "stop", "cancel", "never", "but", "hang", "hold", "maybe", "unless"];
export const yesTail = "Say yes, go ahead, to let me.";
export const yesLongerSay = "Say it a bit longer, like yes, go ahead.";
export const yesAgainNote = "too short to check it was your voice, so he asked again";
export const yesShortNote = "still too short to check it was your voice, so it doesn't count";
export const yesNoVoiceIdNote = "a spoken yes only counts when ears checks the voice, and ears has voice ID off: set EARS_VOICE_ID=observe in ears/.env and start ears again, or type yes";
export const yesUncheckedNote = "ears couldn't check the voice this time, so it doesn't count";
export const yesUnquietNote = "his speech hadn't gone quiet in time, so he didn't ask out loud, and it's a no: ask again";
export const yesTalkingNote = "you'd already started talking to him, so he didn't ask out loud, and it's a no: ask again";
export const yesNothingNote = "no spoken answer heard";
export const yesStoppedWhy = "the question was answered or stopped";
export const yesBusyWhy = "he's already listening for a yes";
export const yesUnstartedWhy = "ears didn't start listening, usually because it's already recording something else";

export type YesListened = { kind: "heard"; text: string | null; problem: string | null; voice?: EarsVoice; unscored?: Unscored } | { kind: "none"; why: string };
export type YesVerdict = "yes" | "no" | "nothing" | "short" | "unchecked" | "not yours" | "no voice id";
export type YesListen = { take(event: WakeEvent): boolean; listen(withinMs: number, signal: AbortSignal): Promise<YesListened>; busy(): boolean };
export type YesListenDeps = { follow: FollowAsk; lend?: () => WakeLend; cancel?: (id: number) => void; now?: () => number; startMs?: number; capMs?: number; orphanMs?: number; busyMs?: number };

export function yesListeningNote(seconds: number): string {
  return `or say yes, go ahead: he's listening for ${seconds} seconds after asking, no Hey Jarvis needed, and it counts only in your voice`;
}

export function yesLateWhy(ms: number): string {
  return `ears hadn't finished within ${Math.round(ms / 1000)} seconds`;
}

export function spokenYesIn(text: string): boolean {
  if (/\?\s*$/.test(text)) return false;
  const words = requestIn(text).split(/\s+/).filter((word) => word !== "");
  return words.length > 0 && yesWords.includes(words[0]) && !words.some((word) => yesBlockWords.includes(word));
}

export function askedCore(question: string): string {
  const core = question.replace(` ${typeYes}`, "").replace(typeYes, "").trim().replace(/^Jarvis wants\b/, "I want");
  return `${core}${/[.!?]$/.test(core) ? "" : "."}`;
}

export function spokenYesAsk(question: string): string {
  return `${askedCore(question)} ${yesTail}`;
}

export function judgeYes(listened: YesListened): YesVerdict {
  if (listened.kind === "none") return "nothing";
  const voice = listened.voice;
  if (listened.text === null) return voice !== undefined && voice.score !== null && !voice.owner ? "not yours" : "nothing";
  if (!spokenYesIn(listened.text)) return "no";
  if (voice === undefined) return listened.unscored === undefined ? "no voice id" : listened.unscored === "unchecked" ? "unchecked" : "short";
  if (voice.score === null) return "short";
  return voice.owner ? "yes" : "not yours";
}

function scoreOf(voice: EarsVoice | undefined): string {
  return voice === undefined || voice.score === null ? "" : `, ${voice.score.toFixed(2)}`;
}

export function yesHeardNote(verdict: YesVerdict, listened: YesListened): string | null {
  if (verdict === "no") return null;
  if (verdict === "short") return yesShortNote;
  if (verdict === "no voice id") return yesNoVoiceIdNote;
  if (verdict === "unchecked") return yesUncheckedNote;
  if (listened.kind === "none") return `couldn't hear an answer: ${listened.why}`;
  if (verdict === "yes") return `a spoken yes in your voice${scoreOf(listened.voice)}`;
  if (verdict === "not yours") return `that didn't sound like your voice${scoreOf(listened.voice)}, so it doesn't count`;
  return listened.problem === null ? yesNothingNote : `couldn't turn the answer into words: ${listened.problem}`;
}

export const yesOtherRecordingWhy = "ears answered about another recording";

function heardOf(answer: EarsAnswer, id: number): YesListened {
  if (answer.status !== 200 || answer.last === null) return { kind: "none", why: answer.error ?? answer.reason ?? `ears answered ${answer.status}` };
  if (typeof answer.lastId === "number" && answer.lastId !== id) return { kind: "none", why: yesOtherRecordingWhy };
  const { voice, unscored } = answer.last;
  return { kind: "heard", text: answer.last.text, problem: answer.last.textProblem, ...(voice === undefined ? {} : { voice }), ...(unscored === undefined ? {} : { unscored }) };
}

export function createYesListen(deps: YesListenDeps): YesListen {
  const now = deps.now ?? (() => performance.now());
  let wanting: { id: number | null; finish(result: YesListened): void } | null = null;
  let orphanUntil: number | null = null;
  let recording: { id: number; until: number } | null = null;
  const dropped = new Set<number>();
  const drop = (id: number) => {
    dropped.add(id);
    deps.cancel?.(id);
  };
  const orphaned = () => {
    if (orphanUntil === null || now() > orphanUntil) return false;
    orphanUntil = null;
    return true;
  };
  return {
    take(event) {
      if (event.kind === "wake" && event.follow !== true) recording = { id: event.id, until: now() + (deps.busyMs ?? yesBusyMs) };
      if (event.kind === "done" && recording?.id === event.id) recording = null;
      if (event.kind === "done" && dropped.delete(event.id)) return true;
      if (event.kind === "wake" && event.follow === true) {
        if (wanting !== null && wanting.id === null) {
          wanting.id = event.id;
          return true;
        }
        if (wanting === null && orphaned()) {
          drop(event.id);
          return true;
        }
        return false;
      }
      if (event.kind === "no follow-up") {
        if (wanting !== null && wanting.id === null) {
          wanting.finish({ kind: "none", why: event.why });
          return true;
        }
        return wanting === null && orphaned();
      }
      if (event.kind === "done" && wanting !== null && wanting.id === event.id) {
        wanting.finish(heardOf(event.answer, event.id));
        return true;
      }
      return false;
    },
    busy: () => recording !== null && now() < recording.until,
    listen(withinMs, signal) {
      if (wanting !== null) return Promise.resolve({ kind: "none", why: yesBusyWhy });
      if (signal.aborted) return Promise.resolve({ kind: "none", why: yesStoppedWhy });
      const startMs = deps.startMs ?? yesStartMs;
      const capMs = deps.capMs ?? yesCapMs;
      const lent = deps.lend?.() ?? { ready: Promise.resolve(), back: () => {} };
      return new Promise((resolve) => {
        let asked = false;
        let unstarted: ReturnType<typeof setTimeout> | null = null;
        const mine: { id: number | null; finish(result: YesListened): void } = {
          id: null,
          finish(result) {
            if (wanting !== mine) return;
            wanting = null;
            if (unstarted !== null) clearTimeout(unstarted);
            clearTimeout(late);
            signal.removeEventListener("abort", stopped);
            lent.back();
            resolve(result);
          },
        };
        const abandon = (why: string) => {
          if (wanting !== mine) return;
          if (mine.id !== null) drop(mine.id);
          else if (asked && deps.follow.take() === null) orphanUntil = now() + (deps.orphanMs ?? yesOrphanMs);
          mine.finish({ kind: "none", why });
        };
        const stopped = () => abandon(yesStoppedWhy);
        const late = setTimeout(() => abandon(yesLateWhy(capMs)), capMs);
        wanting = mine;
        signal.addEventListener("abort", stopped, { once: true });
        void lent.ready.then(() => {
          if (wanting !== mine) return;
          asked = true;
          unstarted = setTimeout(() => {
            if (mine.id === null) abandon(yesUnstartedWhy);
          }, startMs);
          deps.follow.ask(withinMs);
        });
      });
    },
  };
}
