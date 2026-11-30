import { afterWindowMinutes, type AlertSettings } from "../trains/alerts.js";
import type { TrainSettings } from "../trains/board.js";
import type { LeaveSettings } from "../trains/leave-settings.js";
import type { HomeTrains } from "../trains/watch-settings.js";
import type { WaySettings } from "./record.js";

export function commuteWaysFor(parts: { trains: TrainSettings; alerts: AlertSettings; leave?: LeaveSettings; home?: HomeTrains | null }): WaySettings[] {
  const morning: WaySettings = { way: "morning", start: parts.alerts.start, end: parts.alerts.end, from: parts.alerts.reminder, until: parts.alerts.end + afterWindowMinutes, walk: parts.trains.journey?.walk ?? null, planned: parts.leave?.train ?? null, walkTo: parts.leave?.walk ?? 0 };
  const home = parts.home ?? null;
  if (home === null) return [morning];
  return [morning, { way: "evening", start: home.alerts.start, end: home.alerts.end, from: home.alerts.reminder, until: home.alerts.end + afterWindowMinutes, walk: home.trains.journey?.walk ?? null, planned: null, walkTo: 0 }];
}
