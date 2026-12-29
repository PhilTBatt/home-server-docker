import assert from "node:assert/strict";
import { test } from "node:test";
import { londonShiftMs, mostHoursKept } from "./london.js";
import { inQuiet } from "./modules/deals/watcher.js";
import { londonDay as calendarDay, londonMidnight } from "./modules/google/calendar.js";
import { londonDay } from "./modules/library/library.js";
import { formatLondonTime, londonTime } from "./modules/notify/daily.js";
import { londonClockOf, londonDayOf, londonLocalMs, londonLocalText } from "./modules/rtt/clock.js";
import { londonNow } from "./modules/trains/alerts.js";
import { londonOffsetMs } from "./modules/trams/timetable.js";

const clocks: Record<string, (at: Date) => unknown> = {
  londonNow,
  londonTime,
  formatLondonTime: (at) => formatLondonTime(at.toISOString()),
  inQuiet: (at) => inQuiet({ from: 60, to: 120, allow: "nothing" } as unknown as Parameters<typeof inQuiet>[0], at),
  londonDay: (at) => londonDay(at.getTime()),
  londonOffsetMs: (at) => londonOffsetMs(at.getTime()),
};

for (const [name, read] of Object.entries(clocks)) {
  test(`${name} reads London's clock without setting up the calendar again each time, which is most of what it cost`, () => {
    const kept = Intl.DateTimeFormat;
    let made = 0;
    Intl.DateTimeFormat = new Proxy(kept, {
      construct(target, args) {
        made += 1;
        return Reflect.construct(target, args) as object;
      },
    });
    try {
      for (let minute = 0; minute < 200; minute += 1) read(new Date(Date.UTC(2027, 2, 28, 0, minute)));
    } finally {
      Intl.DateTimeFormat = kept;
    }
    assert.equal(made, 0);
  });
}

test("one kept clock still says the right day and time either side of both clock changes", () => {
  const said = (iso: string) => {
    const at = new Date(iso);
    return [londonNow(at).day, londonNow(at).weekday, londonNow(at).minutes, londonTime(at).hour, formatLondonTime(iso), londonDay(at.getTime()), londonOffsetMs(at.getTime()) / 60_000];
  };
  assert.deepEqual(said("2027-03-28T00:59:00.000Z"), ["2027-03-28", "sun", 59, 0, "28 Mar at 00:59", "2027-03-28", 0]);
  assert.deepEqual(said("2027-03-28T01:00:00.000Z"), ["2027-03-28", "sun", 120, 2, "28 Mar at 02:00", "2027-03-28", 60]);
  assert.deepEqual(said("2027-07-01T23:30:00.000Z"), ["2027-07-02", "fri", 30, 0, "2 Jul at 00:30", "2027-07-02", 60]);
  assert.deepEqual(said("2027-10-31T01:30:00.000Z"), ["2027-10-31", "sun", 90, 1, "31 Oct at 01:30", "2027-10-31", 0]);
  assert.deepEqual(said("2027-12-31T23:59:59.000Z"), ["2027-12-31", "fri", 1439, 23, "31 Dec at 23:59", "2027-12-31", 0]);
});

test("the trains' own clock reads and undoes London's time by the same sums, and asks the system's calendar once an hour at most", () => {
  const whole = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  const bySystemClock = (at: number) => {
    const parts = Object.fromEntries(whole.formatToParts(new Date(at)).map((part) => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
  };
  const real = Intl.DateTimeFormat.prototype.formatToParts;
  for (const change of [Date.UTC(2027, 2, 28, 1), Date.UTC(2027, 9, 31, 1)]) {
    for (let at = change - 3 * 3_600_000; at <= change + 3 * 3_600_000; at += 47_123) {
      const text = bySystemClock(at);
      assert.equal(londonLocalText(at), text, new Date(at).toISOString());
      assert.equal(`${londonDayOf(at)}T${londonClockOf(at)}`, text.slice(0, 16));
    }
  }
  assert.equal(londonLocalText(Date.UTC(1971, 6, 1, 12, 0, 5)), "1971-07-01T13:00:05");
  assert.equal(londonLocalText(Date.UTC(2101, 6, 1, 12, 0, 5)), bySystemClock(Date.UTC(2101, 6, 1, 12, 0, 5)));
  assert.throws(() => londonDayOf(Number.NaN), RangeError);
  let sums = 0;
  Intl.DateTimeFormat.prototype.formatToParts = function counted(...given) {
    sums += 1;
    return real.apply(this, given);
  };
  try {
    for (let minute = 0; minute < 1440; minute += 1) {
      const at = londonLocalMs("2033-07-05", minute);
      assert.equal(at, Date.UTC(2033, 6, 5, 0, minute) - 3_600_000);
      assert.equal(londonDayOf(at), "2033-07-05");
    }
  } finally {
    Intl.DateTimeFormat.prototype.formatToParts = real;
  }
  assert.ok(sums <= 26, String(sums));
  sums = 0;
  Intl.DateTimeFormat.prototype.formatToParts = function counted(...given) {
    sums += 1;
    return real.apply(this, given);
  };
  const format = Object.getOwnPropertyDescriptor(Intl.DateTimeFormat.prototype, "format")!;
  Object.defineProperty(Intl.DateTimeFormat.prototype, "format", { configurable: true, get(this: Intl.DateTimeFormat) {
    sums += 1;
    return format.get!.call(this) as unknown;
  } });
  try {
    for (let turn = 0; turn < 500; turn += 1) {
      assert.equal(calendarDay(new Date(Date.UTC(2033, 6, 4, 23, turn % 60))), "2033-07-05");
      assert.equal(londonMidnight("2033-07-05").getTime(), Date.UTC(2033, 6, 4, 23));
      assert.equal(londonOffsetMs(Date.UTC(2033, 6, 5, 12) + turn), 3_600_000);
    }
  } finally {
    Intl.DateTimeFormat.prototype.formatToParts = real;
    Object.defineProperty(Intl.DateTimeFormat.prototype, "format", format);
  }
  assert.ok(sums <= 4, String(sums));
});

const asked = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const bySystem = (at: number) => {
  const parts = asked.formatToParts(new Date(at));
  const part = (type: string) => parts.find((one) => one.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")} ${part("weekday").toLowerCase()} ${part("hour")}:${part("minute")}`;
};
const byHub = (at: number) => {
  const { day, weekday, minutes } = londonNow(new Date(at));
  const { day: again, hour } = londonTime(new Date(at));
  assert.deepEqual([again, hour], [day, Math.floor(minutes / 60)]);
  return `${day} ${weekday} ${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
};

test("the hub's own sums agree with the system's calendar at every minute round each clock change, and at odd times in 130 years", () => {
  const minute = 60_000;
  for (let year = 1972; year < 2100; year += 1) {
    for (const month of [2, 9]) {
      const last = new Date(Date.UTC(year, month + 1, 0));
      const change = Date.UTC(year, month, last.getUTCDate() - last.getUTCDay(), 1);
      const step = year >= 2020 && year <= 2040 ? minute : 13 * minute;
      for (let at = change - 65 * minute; at <= change + 65 * minute; at += step) assert.equal(byHub(at), bySystem(at), new Date(at).toISOString());
    }
  }
  for (let turn = 0; turn < 4000; turn += 1) {
    const at = Date.UTC(1970, 0, 1) + turn * 1_063_000_007;
    assert.equal(byHub(at), bySystem(at), new Date(at).toISOString());
  }
  assert.throws(() => londonNow(new Date(Number.NaN)), RangeError);
  assert.throws(() => londonTime(new Date(Number.NaN)), RangeError);
});

test("reading London's clock ten thousand times in a week asks the system's calendar once an hour of it at most, and what's kept never grows without end", () => {
  const real = Intl.DateTimeFormat.prototype.formatToParts;
  let sums = 0;
  Intl.DateTimeFormat.prototype.formatToParts = function counted(...given) {
    sums += 1;
    return real.apply(this, given);
  };
  try {
    const from = Date.UTC(2031, 5, 2);
    for (let minute = 0; minute < 10_000; minute += 1) londonNow(new Date(from + minute * 60_000));
    assert.ok(sums <= 168, String(sums));
    sums = 0;
    for (let minute = 0; minute < 10_000; minute += 1) londonTime(new Date(from + minute * 60_000));
    assert.equal(sums, 0);
    for (let hour = 0; hour < mostHoursKept + 10; hour += 1) londonShiftMs(Date.UTC(2050, 0, 1, hour));
    sums = 0;
    londonShiftMs(Date.UTC(2050, 0, 1));
    assert.equal(sums, 1, "the oldest were let go");
  } finally {
    Intl.DateTimeFormat.prototype.formatToParts = real;
  }
});
