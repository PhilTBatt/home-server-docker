import { londonStamp } from "./code-words.js";
import { minutesIn } from "./reminders.js";
import { pause } from "./wake.js";

export type SnoozeWord = { minutes: number | null };
export type SnoozeEvent = { kind: "snooze" };
export type Alert = { say: string; outside: boolean; why: string; ms: number };
export type Snoozes = {
  remember(alert: Alert): void;
  last(nowMs: number): Alert | null;
  forget(): void;
  later(alert: Alert, minutes: number, nowMs: number): number | null;
  take(nowMs: number): Alert[];
  waiting(): number;
  events: AsyncIterable<SnoozeEvent>;
};

export const snoozeWindowMs = 5 * 60_000;
export const notNowMinutes = 30;
export const snoozeMostWaiting = 10;
export const snoozePollMs = 10_000;
export const whySnoozed = "you asked me to say it again later";
export const nothingToSnoozeSay = "There's nothing I've just said by myself to say again later.";
export const snoozeFullSay = `I'm already holding ${snoozeMostWaiting} things to say again, so I've left this one.`;

const notNowWords = ["not now", "not right now", "not now thanks", "tell me later", "say it later", "say that later", "remind me later"];
const againPattern = /^(?:(?:say|tell me) (?:it|that) again|tell me again|remind me again|again|say (?:it|that)|tell me) in (.+)$/;

export function snoozeWordIn(said: string): SnoozeWord | null {
  const words = said.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim().replace(/^(?:(?:hey|hi|ok|okay) )?(?:\S*vis )?/, "").replace(/^(?:(?:ok|okay|thanks|thank you|cheers|please|just) )+/, "").replace(/(?: (?:please|thanks|thank you|jarvis|cheers|then))+$/, "");
  if (notNowWords.includes(words)) return { minutes: null };
  const again = againPattern.exec(words);
  if (again === null) return null;
  const minutes = minutesIn(again[1]);
  return minutes === null ? null : { minutes };
}

export function snoozeMinutes(word: SnoozeWord): number {
  return word.minutes ?? notNowMinutes;
}

export function snoozedSay(dueMs: number): string {
  return `All right, I'll say it again at ${londonStamp(new Date(dueMs)).slice(11)}.`;
}

export function againSay(alert: Alert): string {
  return `Again, as you asked: ${alert.say}`;
}

export function notSaidAgainNote(mode: string): string {
  return `a line you snoozed came due, but it isn't said in ${mode} mode`;
}

export function createSnoozes(options: { signal: AbortSignal; pollMs?: number; wait?: (ms: number, signal: AbortSignal) => Promise<void>; now?: () => number }): Snoozes {
  const wait = options.wait ?? pause;
  const now = options.now ?? (() => Date.now());
  let last: Alert | null = null;
  let held: { alert: Alert; dueMs: number }[] = [];
  async function* events(): AsyncGenerator<SnoozeEvent> {
    while (!options.signal.aborted) {
      await wait(options.pollMs ?? snoozePollMs, options.signal).catch(() => {});
      if (options.signal.aborted) return;
      if (held.some((one) => one.dueMs <= now())) yield { kind: "snooze" };
    }
  }
  return {
    remember(alert) {
      last = alert;
    },
    last(nowMs) {
      return last !== null && nowMs - last.ms <= snoozeWindowMs ? last : null;
    },
    forget() {
      last = null;
    },
    later(alert, minutes, nowMs) {
      if (held.length >= snoozeMostWaiting) return null;
      const dueMs = nowMs + minutes * 60_000;
      held = [...held, { alert, dueMs }];
      return dueMs;
    },
    take(nowMs) {
      const due = held.filter((one) => one.dueMs <= nowMs);
      held = held.filter((one) => one.dueMs > nowMs);
      return due.map((one) => one.alert);
    },
    waiting: () => held.length,
    events: events(),
  };
}
