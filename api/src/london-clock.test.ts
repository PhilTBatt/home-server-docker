import assert from "node:assert/strict";
import { test } from "node:test";
import { inQuiet } from "./modules/deals/watcher.js";
import { londonDay } from "./modules/library/library.js";
import { formatLondonTime, londonTime } from "./modules/notify/daily.js";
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
