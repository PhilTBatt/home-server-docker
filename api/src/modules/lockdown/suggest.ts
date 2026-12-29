import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { londonNow } from "../trains/alerts.js";
import type { TallyView } from "../wall/security.js";
import type { Lockdown, LockdownLog } from "./lockdown.js";

export type Signs = { tally: TallyView; newDeviceAway: boolean };
export type Reason = "wrong logins" | "wrong tokens" | "wrong pairings" | "new device away";

export const suggestAt = { login: 10, token: 30, pairing: 10 };
export const suggestTickMs = 60_000;

export function reasonOf(signs: Signs): { reason: Reason; count: number } | null {
  if (signs.tally.login >= suggestAt.login) return { reason: "wrong logins", count: signs.tally.login };
  if (signs.tally.token >= suggestAt.token) return { reason: "wrong tokens", count: signs.tally.token };
  if (signs.tally.pairing >= suggestAt.pairing) return { reason: "wrong pairings", count: signs.tally.pairing };
  if (signs.newDeviceAway) return { reason: "new device away", count: 1 };
  return null;
}

const words: Record<Reason, (count: number) => string> = {
  "wrong logins": (count) => `${count} wrong logins to the hub today, so the login guard has been busy.`,
  "wrong tokens": (count) => `${count} requests with a wrong token today.`,
  "wrong pairings": (count) => `${count} wrong wall pairing codes today.`,
  "new device away": () => "A new device joined the home network while the hub is in away mode.",
};

export function suggestion(found: { reason: Reason; count: number }): Notification {
  return {
    title: "Home Hub: lock down?",
    message: `${words[found.reason](Math.min(found.count, 100_000))} If that wasn't you, lock the hub down from the phone. The hub never locks down by itself.`,
    tags: "warning",
    priority: 4,
    unbatched: true,
    click: appLinks.security,
    view: { label: "Open the hub", url: appLinks.security },
  };
}

export type Suggester = { newDevice(away: boolean): void; check(now: Date): Promise<"sent" | "none" | "locked" | "today" | "unsent"> };

export const suggestAgainMs = 10 * 60_000;

export function createSuggester(options: { lockdown: Lockdown; tally: (now: Date) => TallyView; send: (notification: Notification) => Promise<void>; log?: LockdownLog }): Suggester {
  let newDeviceAway = false;
  let sending = false;
  let sentOn: string | null = null;
  let failedAt: number | null = null;
  const log = options.log ?? (() => undefined);
  return {
    newDevice(away) {
      if (away) newDeviceAway = true;
    },
    async check(now) {
      if (options.lockdown.locked()) {
        newDeviceAway = false;
        return "locked";
      }
      const day = londonNow(now).day;
      if (sentOn === day || options.lockdown.suggestedOn() === day) {
        newDeviceAway = false;
        return "today";
      }
      const found = reasonOf({ tally: options.tally(now), newDeviceAway });
      if (found === null || sending) return "none";
      if (failedAt !== null && now.getTime() - failedAt >= 0 && now.getTime() - failedAt < suggestAgainMs) return "unsent";
      sending = true;
      try {
        await options.send(suggestion(found));
        sentOn = day;
        failedAt = null;
        newDeviceAway = false;
        if (!(await options.lockdown.markSuggested(day).catch(() => false))) log({ event: "not saved" }, "that a lockdown was suggested today couldn't be saved, so it may be suggested again after a restart");
        log({ event: "suggested", reason: found.reason }, "suggested a lockdown on the phone");
        return "sent";
      } catch {
        failedAt = now.getTime();
        log({ event: "not sent" }, "the lockdown suggestion couldn't be sent, so it's tried again in 10 minutes");
        return "unsent";
      } finally {
        sending = false;
      }
    },
  };
}
