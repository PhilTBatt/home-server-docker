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
