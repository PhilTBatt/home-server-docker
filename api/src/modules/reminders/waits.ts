import type { OfficeDays } from "../office/days.js";
import { clockMinutes, londonNow, type AlertSettings } from "../trains/alerts.js";
import type { LeaveNudge } from "../trains/leave.js";

export type OfficeMoment = "home day" | "waiting" | "now";
export type ReminderWatch = { officeMoment?: (now: Date) => OfficeMoment; arrivals?: () => number };

export function passedMark(marks: Map<string, number>, key: string, count: number): boolean {
  const mark = marks.get(key);
  if (mark === undefined || count < mark) {
    marks.set(key, count);
    return false;
  }
  return count > mark;
}

export function officeMomentFor(parts: { officeToday: (now: Date) => boolean; leave?: Pick<LeaveNudge, "view">; start: number }): (now: Date) => OfficeMoment {
  return (now) => {
    if (!parts.officeToday(now)) return "home day";
    const { minutes } = londonNow(now);
    const view = parts.leave?.view(now);
    if (view !== undefined && view.state !== "off today") return view.state === "waiting" && minutes <= (clockMinutes(view.leaveAt ?? "") ?? minutes) ? "waiting" : "now";
    return minutes >= parts.start ? "now" : "waiting";
  };
}

export function reminderWatch(options: { office?: Pick<OfficeDays, "officeToday">; leave?: Pick<LeaveNudge, "view">; alerts?: Pick<AlertSettings, "start">; arrivals?: () => number }): ReminderWatch {
  const { office, alerts } = options;
  return {
    ...(office === undefined || alerts === undefined ? {} : { officeMoment: officeMomentFor({ officeToday: (now) => office.officeToday(now), leave: options.leave, start: alerts.start }) }),
    ...(options.arrivals === undefined ? {} : { arrivals: options.arrivals }),
  };
}
