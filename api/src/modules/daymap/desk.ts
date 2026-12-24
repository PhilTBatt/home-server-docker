import type { Activity, JarvisDesk } from "../wall/jarvis.js";
import type { DayTally } from "./tally.js";

export const busyActivities: readonly Activity[] = ["thinking", "looking", "speaking"];

export function asked(before: Activity | null, now: Activity): boolean {
  return now === "thinking" && (before === null || !busyActivities.includes(before));
}

export function talliedDesk(desk: JarvisDesk, tally: DayTally): JarvisDesk {
  let last: Activity | null = null;
  return {
    ...desk,
    report(report, at) {
      if (asked(last, report.activity)) void tally.add("jarvis", at);
      last = report.activity;
      return desk.report(report, at);
    },
    openPage(id, by, at, forMs, tab) {
      void tally.add("pages", at);
      return desk.openPage(id, by, at, forMs, tab);
    },
  };
}
