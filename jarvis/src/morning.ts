import type { Speaker } from "./answer-speech.js";
import { beep, joinSound, silence } from "./beep.js";
import { clockReply, errorOf, hubAsk, reasonOf, requestIn, trainTimes } from "./code-words.js";
import { emailMorning, type EmailMorning } from "./email-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { playSound } from "./speech.js";
import { pause } from "./wake.js";

export const morningPhases = ["none", "skipped", "before", "early", "brightening", "sound", "speaking", "snoozed", "up", "over"] as const;
export type MorningPhase = (typeof morningPhases)[number];
export type MorningView = { phase: MorningPhase; day: string; at: string; speakSlot: number | null };
export type MorningEvent = { kind: "morning"; view: MorningView } | { kind: "morning note"; line: string };
export type MorningNews = { events: AsyncIterable<MorningEvent> };
export type MorningAnswer = "up" | "snooze";
export type MorningWord = MorningAnswer | "stop";
export type MorningHub = { answer(kind: MorningAnswer, signal: AbortSignal): Promise<MorningView> };
export type MorningDeps = { news: MorningNews; hub: MorningHub; loud(level: number | null): Promise<void>; sound(): Promise<void>; train(signal: AbortSignal): Promise<string | null>; email?: EmailMorning; volume: number };
export type MorningUsual = () => number;
export type MorningReply = { status: number; fields: Record<string, unknown> };
export type MorningWatchDeps = { ask: (signal: AbortSignal) => Promise<MorningReply>; signal: AbortSignal; pollMs?: number; wait?: (ms: number, signal: AbortSignal) => Promise<void> };

export const morningPollMs = 10_000;
export const morningSoundMs = 5_000;
export const morningTrainMs = 3_000;
export const quieterBy = 30;
export const louderBy = 10;
export const quietest = 10;
export const wakingPhases: readonly MorningPhase[] = ["early", "brightening", "sound", "speaking", "snoozed"];

export const morningOldHubNote = "the morning: this hub doesn't have it yet, so rebuild it with docker compose up --build --wait api, then start Jarvis again";
export const morningBackNote = "the morning: the hub is answering again";
export const morningUpSay = "Good morning, sir.";
export const morningSnoozeSay = "Five more minutes, then.";
export const morningStopSay = "Quiet it is. I'll check on you in five minutes, unless you say you're up.";
export const morningFailedSay = "I couldn't tell the hub, so the morning carries on.";
export const morningHint = "Say I'm up, or five more minutes.";
export const morningGetUpSay = "Time to get up.";

export function morningUnreachableNote(why: string): string {
  return `the morning: couldn't ask the hub (${why}), so trying again every 10 seconds`;
}

export function readMorning(fields: Record<string, unknown>): MorningView | null {
  const { phase, day, at, speakSlot } = fields;
  if (typeof phase !== "string" || !(morningPhases as readonly string[]).includes(phase) || typeof day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(day) || typeof at !== "string" || !/^\d\d:\d\d$/.test(at)) return null;
  if (!(speakSlot === null || (typeof speakSlot === "number" && Number.isSafeInteger(speakSlot) && speakSlot >= 0 && speakSlot < 1000))) return null;
  if (phase === "speaking" && speakSlot === null) return null;
  return { phase: phase as MorningPhase, day, at, speakSlot };
}

export function askHubForMorning(token: string, url = hubApiUrl): MorningWatchDeps["ask"] {
  return (signal) => hubAsk("/morning", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
}

export function watchMorning(deps: MorningWatchDeps): MorningNews {
  const wait = deps.wait ?? pause;
  async function* events(): AsyncGenerator<MorningEvent> {
    let failing: string | null = null;
    let off = false;
    let last = "";
    let told: MorningView | null = null;
    while (!deps.signal.aborted) {
      let why: string | null = null;
      try {
        const reply = await deps.ask(deps.signal);
        const view = reply.status === 200 ? readMorning(reply.fields) : null;
        off = reply.status === 404 && typeof reply.fields.error === "string" && /switched off/i.test(reply.fields.error);
        if (off) {
          if (failing !== null) yield { kind: "morning note", line: morningBackNote };
          failing = null;
          last = "";
          if (told !== null) yield { kind: "morning", view: { ...told, phase: "none", speakSlot: null } };
          told = null;
        } else if (reply.status === 404) why = morningOldHubNote;
        else if (view === null) why = morningUnreachableNote(reply.status === 200 ? "its answer couldn't be read" : errorOf(reply.fields, reply.status));
        else {
          if (failing !== null) yield { kind: "morning note", line: morningBackNote };
          failing = null;
          const key = `${view.day} ${view.phase} ${view.speakSlot ?? ""}`;
          if (key !== last) {
            last = key;
            told = view;
            yield { kind: "morning", view };
          }
        }
      } catch (error) {
        if (deps.signal.aborted) return;
        why = morningUnreachableNote(reasonOf(error));
      }
      if (why !== null && why !== failing && !off) yield { kind: "morning note", line: why };
      if (why !== null && !off) failing = why;
      await wait(deps.pollMs ?? morningPollMs, deps.signal).catch(() => {});
    }
  }
  return { events: events() };
}

export function hubMorning(token: string, url = hubApiUrl): MorningHub {
  return {
    async answer(kind, signal) {
      const { status, fields } = await hubAsk(`/morning/${kind}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ by: "voice" }) }, signal, url);
      if (status !== 200) throw new Error(`the hub said: ${errorOf(fields, status)}`);
      const view = readMorning(fields);
      if (view === null) throw new Error("the hub's answer couldn't be read");
      return view;
    },
  };
}

export const upWords = ["i'm up", "im up", "i am up", "i'm awake", "im awake", "i am awake", "i'm getting up", "im getting up", "i am getting up", "getting up", "i'm up now", "i'm awake now", "good morning", "morning"];
export const stopWords = ["stop", "stop it", "stop that", "stop the alarm", "stop the alarm please", "turn the alarm off", "turn off the alarm", "alarm off", "be quiet", "quiet", "shush", "shh", "shut up", "enough", "that's enough", "stop talking", "stop saying that", "leave me alone"];
export const alarmOffWords = ["turn off the morning alarm", "turn the morning alarm off", "switch off the morning alarm", "switch the morning alarm off", "stop the morning alarm", "cancel the morning alarm", "morning alarm off", "turn off my alarm", "turn my alarm off", "switch off my alarm", "switch my alarm off", "turn off my morning alarm", "turn my morning alarm off", "cancel my alarm", "cancel my morning alarm"];
export function alarmAskSay(name: string): string {
  return `The alarm isn't going. Do you mean ${name}'s?`;
}

export const alarmWakingSay = "I can't turn it off while it's still waking you. Say I'm up when you are.";
export function alarmLeftSay(name: string): string {
  return `I've left ${name}'s alarm on, sir.`;
}

export const alarmAnswers = ["yes", "no"] as const;
export const snoozeWords = ["five more minutes", "5 more minutes", "five more mins", "5 more mins", "five minutes more", "give me five more minutes", "give me five minutes", "just five more minutes", "snooze", "snooze it"];

export function morningAnswerIn(said: string): MorningWord | null {
  const words = requestIn(said).replace(/^(?:ok|okay|alright|all right|yes|yeah) /, "");
  if (upWords.includes(words)) return "up";
  if (snoozeWords.includes(words)) return "snooze";
  if (stopWords.includes(words) || alarmOffWords.includes(words)) return "stop";
  return null;
}

export function alarmOffIn(said: string): boolean {
  if (/\?\s*$/.test(said)) return false;
  return alarmOffWords.includes(requestIn(said).replace(/^(?:ok|okay|alright|all right|yes|yeah) /, ""));
}

export function alarmAnswerIn(said: string): "yes" | "no" | null {
  const words = requestIn(said);
  if (/^(?:yes|yeah|yep|yes i do|i do|yes tomorrow|tomorrow|tomorrow's|yes tomorrow's|that's right|correct)$/.test(words)) return "yes";
  if (/^(?:no|nope|no i don't|i don't|no leave it|leave it|never mind|not tomorrow|no thanks|no thank you)$/.test(words)) return "no";
  return null;
}

export function morningAnswerOf(word: MorningWord): MorningAnswer {
  return word === "stop" ? "snooze" : word;
}

export function morningLevel(volume: number, slot: number): number {
  return Math.min(100, Math.max(quietest, volume - quieterBy) + Math.max(0, slot) * louderBy);
}

export function soundLevel(volume: number): number {
  return Math.max(quietest, volume - quieterBy);
}

export function morningSay(now: Date, first: boolean, train: string | null, email: string | null = null): string {
  const time = clockReply("time", now).say;
  return first ? ["Good morning.", time, train, email === null || /[.!?]$/.test(email) ? email : `${email}.`, morningHint].filter((part) => part !== null).join(" ") : `${time} ${morningGetUpSay}`;
}

export function morningSound(rate: number): Uint8Array {
  return joinSound([beep(rate, 523, 320), silence(rate, 160), beep(rate, 659, 320), silence(rate, 160), beep(rate, 784, 560)]);
}

export function firstTrain(token: string, url = hubApiUrl): (signal: AbortSignal) => Promise<string | null> {
  return async (signal) => {
    const reply = await trainTimes(token, signal, url, 1);
    return reply.say.startsWith("I couldn't") ? null : reply.say;
  };
}

export function morningWiring(options: { token: string; signal: AbortSignal; speaker: Speaker | null; volume: number; setVolume: ((level: number) => Promise<void>) | null; onServer?: (on: boolean) => void; url?: string; usual?: MorningUsual }): MorningDeps {
  const { speaker, volume, setVolume } = options;
  return {
    news: watchMorning({ ask: askHubForMorning(options.token, options.url), signal: options.signal }),
    hub: hubMorning(options.token, options.url),
    loud: async (level) => {
      options.onServer?.(level !== null);
      await setVolume?.(level ?? options.usual?.() ?? volume);
    },
    sound: async () => {
      if (speaker === null) return;
      const rate = speaker.engine.sampleRate;
      await playSound(morningSound(rate), speaker.device, rate, (start) => {
        const player = speaker.startPlayer(start);
        speaker.lastPlayer.ended = player.ended ?? Promise.resolve();
        return player;
      }, AbortSignal.any([options.signal, AbortSignal.timeout(morningSoundMs)]));
    },
    train: firstTrain(options.token, options.url),
    email: emailMorning(options.token, options.url),
    volume,
  };
}
