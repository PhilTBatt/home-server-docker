import type { Config } from "../../config.js";
import type { JourneySearch } from "../journeys/search.js";
import type { LeaveNudge } from "../trains/leave.js";
import type { TramTimetable } from "../trams/timetable.js";
import { createLeavePlanner, standInTrip, type LeavePlanFacts, type LeavePlanner } from "./plan.js";

export function leavePlannerFor(config: Pick<Config, "leavePlan" | "leave" | "trains" | "trainAlerts" | "tramTimetable">, search: JourneySearch | undefined, timetable: TramTimetable | undefined, nudge: LeaveNudge | undefined, log?: (facts: LeavePlanFacts) => void): LeavePlanner | undefined {
  const settings = config.leavePlan;
  const read = timetable?.timetable?.bind(timetable);
  if (settings === undefined || search === undefined || read === undefined || nudge === undefined || config.leave === undefined || config.tramTimetable === undefined) return undefined;
  const { canChoose, choose, chosen } = nudge;
  if (canChoose === undefined || choose === undefined || chosen === undefined) return undefined;
  return createLeavePlanner({
    settings,
    search,
    timetable: read,
    nudge: { canChoose, choose, chosen },
    trains: search.client.standIn ? standInTrip : { from: config.trains.from, to: config.trains.to, via: config.trains.journey?.at ?? null },
    walk: config.leave.walk,
    spare: config.leave.spare,
    tramChange: config.tramTimetable.change,
    window: { start: config.trainAlerts.start, end: config.trainAlerts.end },
    log,
  });
}
