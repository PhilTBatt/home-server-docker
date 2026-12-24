import type { PhoneSettings } from "../../config.js";
import type { PhoneHow, PhoneView } from "../phone/watch.js";

export type PhonePage = {
  kind: "phone";
  ring: PhoneSettings["ring"];
  limit: number;
  ringing: { ms: number; sends: number; failed: number } | null;
  last: { how: PhoneHow; seconds: number | null; minutesAgo: number } | null;
};

export function phonePage(view: PhoneView, settings: PhoneSettings): PhonePage {
  return {
    kind: "phone",
    ring: settings.ring,
    limit: settings.seconds,
    ringing: view.ringing === null ? null : { ms: Math.min(settings.seconds * 1000, Math.round(view.ringing.forMs)), sends: view.ringing.sends, failed: view.ringing.failed },
    last: view.last === null ? null : { how: view.last.how, seconds: view.last.ms === null ? null : Math.round(view.last.ms / 1000), minutesAgo: Math.floor(view.last.agoMs / 60_000) },
  };
}

export type RingState = "ringing" | "once" | "found" | "over";
export type Ringing = { state: RingState; ms: number; limit: number; sends: number; failed: number; seconds: number | null };

export const ringKeptMs: Readonly<Record<PhoneHow, number>> = { found: 3_000, time: 5_000, once: 10_000 };
const endedAs: Readonly<Record<PhoneHow, RingState>> = { found: "found", time: "over", once: "once" };

export function ringingNow(view: PhoneView, settings: PhoneSettings): Ringing | null {
  const { ringing, last } = view;
  if (ringing !== null) return { state: "ringing", ms: Math.min(settings.seconds * 1000, Math.round(ringing.forMs)), limit: settings.seconds, sends: ringing.sends, failed: ringing.failed, seconds: null };
  if (last === null || last.agoMs >= ringKeptMs[last.how]) return null;
  return { state: endedAs[last.how], ms: Math.round(last.agoMs), limit: settings.seconds, sends: last.sends, failed: last.failed, seconds: last.ms === null ? null : Math.round(last.ms / 1000) };
}
