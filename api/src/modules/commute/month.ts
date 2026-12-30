import { isLate, mostMinutesLate, type CommuteJourney, type CommuteWay } from "./record.js";

export type Reliable = { way: CommuteWay; train: string; days: number; onTime: number; averageLate: number | null };
export type MonthStats = { month: string; journeys: number; known: number; trains: number; late: number; cancelled: number; lost: number; changes: { made: number; missed: number } | null; reliable: Reliable | null; worst: Reliable | null };
export type MonthLine = { month: string; journeys: number; late: number; lost: number };

export const reliableLeastDays = 3;
export const monthsShown = 6;

export function monthOf(day: string): string {
  return day.slice(0, 7);
}

export function monthsBefore(month: string, count: number): string[] {
  const [year, number] = month.split("-").map(Number);
  return Array.from({ length: count }, (_none, back) => {
    const at = new Date(Date.UTC(year, number - 1 - (count - 1 - back), 1));
    return `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

function trainsByDays(journeys: readonly CommuteJourney[]): Reliable[] {
  const groups = new Map<string, { way: CommuteWay; train: string; days: number; onTime: number; ran: number; lateSum: number }>();
  for (const journey of journeys) {
    for (const train of journey.trains) {
      const key = `${journey.way}|${train.due}`;
      const group = groups.get(key) ?? { way: journey.way, train: train.due, days: 0, onTime: 0, ran: 0, lateSum: 0 };
      group.days++;
      if (!train.cancelled && train.late !== null && !isLate(train.late)) group.onTime++;
      if (!train.cancelled && train.late !== null) {
        group.ran++;
        group.lateSum += train.late;
      }
      groups.set(key, group);
    }
  }
  return [...groups.values()]
    .filter((group) => group.days >= reliableLeastDays)
    .map((group) => ({ way: group.way, train: group.train, days: group.days, onTime: group.onTime, averageLate: group.ran === 0 ? null : Math.round((group.lateSum / group.ran) * 10) / 10 }))
    .sort((a, b) => b.onTime / b.days - a.onTime / a.days || (a.averageLate ?? mostMinutesLate + 1) - (b.averageLate ?? mostMinutesLate + 1) || b.days - a.days || (a.way === b.way ? 0 : a.way === "morning" ? -1 : 1) || a.train.localeCompare(b.train));
}

export function reliableOf(journeys: readonly CommuteJourney[]): Reliable | null {
  return trainsByDays(journeys).find((train) => train.averageLate !== null) ?? null;
}

export function worstOf(journeys: readonly CommuteJourney[]): Reliable | null {
  const ranked = trainsByDays(journeys);
  const last = ranked.at(-1);
  if (last === undefined || ranked.length < 2) return null;
  const wentWrong = journeys.some((journey) => journey.way === last.way && journey.trains.some((train) => train.due === last.train && (train.cancelled || isLate(train.late))));
  return wentWrong ? last : null;
}

export function monthStats(month: string, all: readonly CommuteJourney[]): MonthStats {
  const journeys = all.filter((journey) => monthOf(journey.day) === month);
  const known = journeys.filter((journey) => journey.taken !== null);
  let trains = 0;
  let late = 0;
  for (const journey of known) {
    trains++;
    if (isLate(journey.late)) late++;
    if (journey.change?.caught !== null && journey.change?.caught !== undefined) {
      trains++;
      if (isLate(journey.change.late)) late++;
    }
  }
  const withChange = known.filter((journey) => journey.change !== null && journey.change.made !== null);
  return {
    month,
    journeys: journeys.length,
    known: known.length,
    trains,
    late,
    cancelled: journeys.filter((journey) => journey.cancelled).length,
    lost: known.reduce((sum, journey) => sum + (journey.lost ?? 0), 0),
    changes: journeys.some((journey) => journey.change !== null) ? { made: withChange.filter((journey) => journey.change?.made === true).length, missed: withChange.filter((journey) => journey.change?.made === false).length } : null,
    reliable: reliableOf(journeys),
    worst: worstOf(journeys),
  };
}

export function monthLines(month: string, all: readonly CommuteJourney[], count = monthsShown): MonthLine[] {
  return monthsBefore(month, count).map((one) => {
    const stats = monthStats(one, all);
    return { month: one, journeys: stats.journeys, late: stats.late, lost: stats.lost };
  });
}
