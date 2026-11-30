import type { OfficeDays } from "../office/days.js";
import { londonNow, type AlertSettings } from "../trains/alerts.js";
import type { LeaveNudge } from "../trains/leave.js";

export type OfficeMoment = "home day" | "waiting" | "now";
export type ReminderWatch = { officeMoment?: (now: Date) => OfficeMoment; arrivals?: () => number };

export function officeMomentFor(parts: { officeToday: (now: Date) => boolean; leave?: Pick<LeaveNudge, "view">; start: number }): (now: Date) => OfficeMoment {
  return (now) => {
    if (!parts.officeToday(now)) return "home day";
    const state = parts.leave?.view(now).state;
    if (state !== undefined && state !== "off today") return state === "waiting" ? "waiting" : "now";
    return londonNow(now).minutes >= parts.start ? "now" : "waiting";
  };
}

export function reminderWatch(options: { office?: Pick<OfficeDays, "officeToday">; leave?: Pick<LeaveNudge, "view">; alerts?: Pick<AlertSettings, "start">; arrivals?: () => number }): ReminderWatch {
  const { office, alerts } = options;
  return {
    ...(office === undefined || alerts === undefined ? {} : { officeMoment: officeMomentFor({ officeToday: (now) => office.officeToday(now), leave: options.leave, start: alerts.start }) }),
    ...(options.arrivals === undefined ? {} : { arrivals: options.arrivals }),
  };
}
