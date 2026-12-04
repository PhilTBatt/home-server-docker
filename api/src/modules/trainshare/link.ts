import { dayAfter, dayPattern } from "../rtt/clock.js";

export const shareViews = ["detailed", "simple"] as const;
export type ShareView = (typeof shareViews)[number];

export const rttPublicOrigin = "https://www.realtimetrains.co.uk";
export const realIdentityPattern = /^[A-Z][0-9]{5}$/;
export const standInIdentityPattern = /^S[A-D][0-9]{4}$/;
export const shareLinkPattern = /^https:\/\/www\.realtimetrains\.co\.uk\/service\/gb-nr:[A-Z][A-Z0-9][0-9]{4}\/\d{4}-\d{2}-\d{2}(\/detailed)?$/;
export const daysBack = 1;
export const daysAhead = 6;
export const shareTitle = "My train";
export const shareText = "Follow my train on Realtime Trains";

export const shareUnverified: readonly { what: string; why: string }[] = [
  { what: "the API's identity is the page's", why: "the new API's spec gives identity like L01525 and RTT's public pages are /service/gb-nr:P35195/<date>/detailed, the same shape, but no live reply has been compared with a page yet" },
  { what: "the simple view", why: "the path with no /detailed answered with RTT's own page, but no link of that shape was found published anywhere: TRAIN_SHARE_VIEW=detailed is the one seen in use" },
  { what: "anyone can open it", why: "RTT's pages sit behind a browser check, so the hub's research couldn't see one whole; that someone with no RTT login sees the train is believed, not seen" },
];

export function realDay(day: string): boolean {
  if (!dayPattern.test(day)) return false;
  const [year, month, date] = day.split("-").map(Number);
  const made = new Date(Date.UTC(year, month - 1, date));
  return made.getUTCFullYear() === year && made.getUTCMonth() === month - 1 && made.getUTCDate() === date;
}

export function dayInReach(day: string, today: string): boolean {
  if (!realDay(day) || !realDay(today)) return false;
  return day >= dayAfter(today, -daysBack) && day <= dayAfter(today, daysAhead);
}

export function shareLink(parts: { identity: string; date: string; view: ShareView; standIn: boolean; today: string }): string | null {
  const identity = parts.standIn ? standInIdentityPattern : realIdentityPattern;
  if (!identity.test(parts.identity) || !dayInReach(parts.date, parts.today) || !(shareViews as readonly string[]).includes(parts.view)) return null;
  const url = new URL(`${rttPublicOrigin}/service/gb-nr:${parts.identity}/${parts.date}${parts.view === "detailed" ? "/detailed" : ""}`);
  const text = url.href;
  if (url.origin !== rttPublicOrigin || url.search !== "" || url.hash !== "" || !shareLinkPattern.test(text)) return null;
  return text;
}
