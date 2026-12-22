import type { Config } from "../../config.js";
import type { OfficeDays } from "../office/days.js";
import { dayFacts, type DayFacts } from "./print-timing.js";

export const homeAfterMinutes = 60;

export function printDay(config: Pick<Config, "features" | "modes" | "morning" | "trainAlerts" | "trainWatch">, office: OfficeDays | undefined): DayFacts {
  const back = config.trainWatch?.home?.alerts.end ?? null;
  return dayFacts({
    modes: config.features.modes ? config.modes : null,
    morning: config.features.morning ? config.morning : null,
    leave: config.features.trainAlerts ? config.trainAlerts.start : null,
    back: back === null ? null : Math.min(24 * 60, back + homeAfterMinutes),
    officeDay: office === undefined ? null : (day) => office.officeToday(new Date(`${day}T12:00:00Z`)),
  });
}
