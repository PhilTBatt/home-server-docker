import { addDays } from "./calendar.js";

export type NamedDay = { date: string; name: string };

const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const dateOf = (year: number, month: number, day: number) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  return dateOf(year, month, ((h + l - 7 * m + 114) % 31) + 1);
}

function nthWeekday(year: number, month: number, weekday: number, nth: number): string {
  const first = dateOf(year, month, 1);
  return addDays(first, ((weekday - weekdayOf(first) + 7) % 7) + (nth - 1) * 7);
}

function lastMonday(year: number, month: number): string {
  const last = addDays(dateOf(month === 12 ? year + 1 : year, month === 12 ? 1 : month + 1, 1), -1);
  return addDays(last, -((weekdayOf(last) + 6) % 7));
}

export function bankHolidays(year: number): NamedDay[] {
  const easter = easterSunday(year);
  const taken: NamedDay[] = [];
  const observed = (date: string, name: string) => {
    let day = date;
    while ([0, 6].includes(weekdayOf(day)) || taken.some((one) => one.date === day)) day = addDays(day, 1);
    taken.push({ date: day, name: day === date ? name : `${name} (bank holiday)` });
  };
  observed(dateOf(year, 1, 1), "New Year\u2019s Day");
  taken.push({ date: addDays(easter, -2), name: "Good Friday" }, { date: addDays(easter, 1), name: "Easter Monday" }, { date: nthWeekday(year, 5, 1, 1), name: "Early May bank holiday" }, { date: lastMonday(year, 5), name: "Spring bank holiday" }, { date: lastMonday(year, 8), name: "Summer bank holiday" });
  if (weekdayOf(dateOf(year, 12, 25)) === 0) {
    observed(dateOf(year, 12, 26), "Boxing Day");
    observed(dateOf(year, 12, 25), "Christmas Day");
  } else {
    observed(dateOf(year, 12, 25), "Christmas Day");
    observed(dateOf(year, 12, 26), "Boxing Day");
  }
  return taken.sort((one, two) => one.date.localeCompare(two.date));
}

const keptYears = new Map<number, readonly Readonly<NamedDay>[]>();
const mostYearsKept = 20;

export function bankHolidayOn(date: string): NamedDay | null {
  const year = Number(date.slice(0, 4));
  let days = keptYears.get(year);
  if (days === undefined) {
    days = bankHolidays(year);
    if (keptYears.size >= mostYearsKept) keptYears.clear();
    keptYears.set(year, days);
  }
  const found = days.find((one) => one.date === date);
  return found === undefined ? null : { ...found };
}

export function namedDay(date: string): string | null {
  const year = Number(date.slice(0, 4));
  const easter = easterSunday(year);
  const names: Record<string, string> = {
    [nthWeekday(year, 6, 0, 3)]: "Father\u2019s Day",
    [addDays(easter, -21)]: "Mother\u2019s Day",
    [addDays(easter, -47)]: "Pancake Day",
    [easter]: "Easter Sunday",
    [dateOf(year, 2, 14)]: "Valentine\u2019s Day",
    [dateOf(year, 10, 31)]: "Halloween",
    [dateOf(year, 11, 5)]: "Bonfire Night",
    [dateOf(year, 12, 24)]: "Christmas Eve",
    [dateOf(year, 12, 25)]: "Christmas Day",
    [dateOf(year, 12, 26)]: "Boxing Day",
    [dateOf(year, 12, 31)]: "New Year\u2019s Eve",
    [dateOf(year, 1, 1)]: "New Year\u2019s Day",
  };
  return names[date] ?? bankHolidayOn(date)?.name ?? null;
}
