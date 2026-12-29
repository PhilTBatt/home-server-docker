import assert from "node:assert/strict";
import { test } from "node:test";
import { bankHolidayOn, bankHolidays, easterSunday, namedDay } from "./holidays.js";

test("Easter Sunday is worked out right for years spread over a century", () => {
  assert.deepEqual([2000, 2008, 2011, 2019, 2024, 2025, 2026, 2027, 2028, 2038, 2076].map(easterSunday), ["2000-04-23", "2008-03-23", "2011-04-24", "2019-04-21", "2024-03-31", "2025-04-20", "2026-04-05", "2027-03-28", "2028-04-16", "2038-04-25", "2076-04-19"]);
});

test("England's bank holidays move to the next working day when they fall on a weekend", () => {
  assert.deepEqual(bankHolidays(2026).map((one) => one.date), ["2026-01-01", "2026-04-03", "2026-04-06", "2026-05-04", "2026-05-25", "2026-08-31", "2026-12-25", "2026-12-28"]);
  assert.deepEqual(bankHolidays(2027).map((one) => one.date), ["2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31", "2027-08-30", "2027-12-27", "2027-12-28"]);
  assert.deepEqual(bankHolidays(2028).map((one) => one.date).filter((date) => /-(01|12)-/.test(date)), ["2028-01-03", "2028-12-25", "2028-12-26"]);
  assert.deepEqual(bankHolidays(2022).slice(-2), [{ date: "2022-12-26", name: "Boxing Day" }, { date: "2022-12-27", name: "Christmas Day (bank holiday)" }]);
  assert.equal(bankHolidayOn("2026-12-26"), null);
  assert.equal(bankHolidayOn("2026-12-28")?.name, "Boxing Day (bank holiday)");
});

test("the days with names have them, and the rest have none", () => {
  assert.deepEqual(["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-31", "2027-01-01", "2027-03-07", "2027-02-09", "2027-06-20", "2027-05-03", "2026-12-23"].map(namedDay), ["Christmas Eve", "Christmas Day", "Boxing Day", "New Year\u2019s Eve", "New Year\u2019s Day", "Mother\u2019s Day", "Pancake Day", "Father\u2019s Day", "Early May bank holiday", null]);
});

test("a year's bank holidays are worked out once however many days are asked about, and nobody can change what's kept", () => {
  const real = Date.prototype.getUTCDay;
  let looks = 0;
  Date.prototype.getUTCDay = function counted(this: Date) {
    looks += 1;
    return real.call(this);
  };
  try {
    bankHolidayOn("2031-06-02");
    const once = looks;
    assert.ok(once > 0);
    for (let day = 0; day < 365; day += 1) {
      const date = new Date(Date.UTC(2031, 0, 1 + day)).toISOString().slice(0, 10);
      const found = bankHolidayOn(date);
      if (found !== null) found.name = "changed";
    }
    assert.equal(looks, once);
  } finally {
    Date.prototype.getUTCDay = real;
  }
  for (let year = 2020; year < 2050; year += 1) for (const day of bankHolidays(year)) assert.deepEqual(bankHolidayOn(day.date), day);
  assert.deepEqual(bankHolidays(2031).map((one) => bankHolidayOn(one.date)), bankHolidays(2031));
  assert.equal(bankHolidayOn("2031-06-03"), null);
});
