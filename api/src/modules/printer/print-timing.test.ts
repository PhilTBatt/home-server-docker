import assert from "node:assert/strict";
import { test } from "node:test";
import { dayFacts, inBedtime, planPrint, runsOvernight, wakeAt, whereAt, type DayFacts } from "./print-timing.js";

const officeDays = ["tue", "thu"];
const facts: DayFacts = { bedtimeFrom: 23 * 60, bedtimeUntil: 8 * 60 + 30, morningAt: 6 * 60 + 45, morningDays: ["tue", "thu"], out: { from: 7 * 60 + 30, to: 18 * 60 }, officeDay: (_day, weekday) => officeDays.includes(weekday) };
const at = (text: string) => Date.parse(text);
const plan = (when: string, minutes: number, with_: DayFacts = facts) => planPrint(at(when), minutes, with_);

test("asleep is from bedtime to that day's wake-up: the morning routine's time on its days, bedtime's end on the others", () => {
  assert.deepEqual([wakeAt("tue", facts), wakeAt("wed", facts), wakeAt("sat", facts)], [6 * 60 + 45, 8 * 60 + 30, 8 * 60 + 30]);
  assert.deepEqual(["2026-12-28T22:59:00Z", "2026-12-28T23:00:00Z", "2026-12-29T03:00:00Z", "2026-12-29T06:44:00Z", "2026-12-29T06:45:00Z"].map((when) => whereAt(at(when), facts)), ["up", "asleep", "asleep", "asleep", "up"], "Monday night into Tuesday, an office day");
  assert.deepEqual(["2026-12-29T23:30:00Z", "2026-12-30T06:45:00Z", "2026-12-30T08:29:00Z", "2026-12-30T08:30:00Z"].map((when) => whereAt(at(when), facts)), ["asleep", "asleep", "asleep", "up"], "Tuesday night into Wednesday, a home day");
  const late: DayFacts = { ...facts, bedtimeFrom: 30 };
  assert.deepEqual(["2026-12-29T23:30:00Z", "2026-12-30T00:29:00Z", "2026-12-30T00:30:00Z", "2026-12-30T08:29:00Z", "2026-12-30T08:30:00Z"].map((when) => whereAt(at(when), late)), ["up", "up", "asleep", "asleep", "up"], "a bedtime after midnight belongs to that morning");
  for (const none of [{ ...facts, bedtimeFrom: null }, { ...facts, bedtimeUntil: null, morningAt: null }] as DayFacts[]) assert.equal(whereAt(at("2026-12-30T03:00:00Z"), none), "up", "with no bedtime or no wake-up known, the hub doesn't guess");
  assert.equal(whereAt(at("2026-12-29T03:00:00Z"), { ...facts, bedtimeUntil: null }), "asleep", "the morning routine's time is enough on its own days");
  assert.equal(whereAt(at("2026-12-30T03:00:00Z"), { ...facts, bedtimeUntil: null }), "up");
});

test("on a bank holiday he isn't woken, so asleep goes on until bedtime's end, unless he's going in", () => {
  const working: DayFacts = { ...facts, morningDays: ["mon", "fri"], officeDay: () => false };
  assert.deepEqual(["2026-12-28T06:46:00Z", "2026-12-28T08:29:00Z", "2026-12-28T08:30:00Z", "2027-01-01T06:46:00Z", "2027-01-04T06:46:00Z"].map((when) => whereAt(at(when), working)), ["asleep", "asleep", "up", "asleep", "up"]);
  assert.equal(whereAt(at("2026-12-28T06:46:00Z"), { ...working, officeDay: (day) => day === "2026-12-28" }), "up");
});

test("out is office hours on an office day, only when the hub knows them", () => {
  assert.deepEqual(["2026-12-29T07:29:00Z", "2026-12-29T07:30:00Z", "2026-12-29T12:00:00Z", "2026-12-29T17:59:00Z", "2026-12-29T18:00:00Z"].map((when) => whereAt(at(when), facts)), ["up", "out", "out", "out", "up"]);
  assert.equal(whereAt(at("2026-12-30T12:00:00Z"), facts), "up", "a home day");
  assert.equal(whereAt(at("2026-12-29T12:00:00Z"), { ...facts, out: null }), "up");
  assert.equal(whereAt(at("2026-12-30T12:00:00Z"), { ...facts, officeDay: (day) => day === "2026-12-30" }), "out", "a one-off office day counts");
  const known = dayFacts({ modes: { bedtimeFrom: 1380, bedtimeUntil: 510 }, morning: { at: 405, days: ["tue"] }, leave: 450, back: 1080, officeDay: () => true });
  assert.deepEqual([known.bedtimeFrom, known.bedtimeUntil, known.morningAt, known.morningDays, known.out], [1380, 510, 405, ["tue"], { from: 450, to: 1080 }]);
  for (const missing of [{ leave: null }, { back: null }, { officeDay: null }, { leave: 1100 }]) assert.equal(dayFacts({ modes: null, morning: null, leave: 450, back: 1080, officeDay: () => true, ...missing }).out, null, JSON.stringify(missing));
  const bare = dayFacts({ modes: null, morning: null, leave: null, back: null, officeDay: null });
  assert.deepEqual([bare.bedtimeFrom, bare.morningAt, bare.morningDays, bare.officeDay("2026-12-29", "tue")], [null, null, [], false]);
});

test("a print that ends while he's up just says when", () => {
  assert.deepEqual(plan("2026-12-30T10:00:00Z", 95), { minutes: 95, doneAt: "2026-12-30T11:35:00.000Z", doneClock: "11:35", lands: "up", line: "Done about 11:35", overnight: false, suggest: null, quiet: null });
  const through = plan("2026-12-29T20:00:00Z", 14 * 60);
  assert.deepEqual([through?.lands, through?.doneClock, through?.overnight, through?.suggest], ["up", "10:00", true, null], "it runs through the night but he's up when it ends");
});

test("a print that would end while he's asleep gets a start time that ends it when he's up, on a home day and on an office day", () => {
  const home = plan("2026-12-29T19:00:00Z", 8 * 60 + 40);
  assert.deepEqual([home?.doneClock, home?.lands, home?.line, home?.overnight], ["03:40", "asleep", "Done about 03:40, while you're asleep", true]);
  assert.deepEqual([home?.suggest?.startClock, home?.suggest?.doneClock], ["08:30", "17:10"], "to end at 08:30 it would have to start at 23:50, after bedtime, so it's the morning instead");
  const wednesday = plan("2026-12-29T14:00:00Z", 10 * 60);
  assert.deepEqual([wednesday?.doneClock, wednesday?.lands], ["00:00", "asleep"]);
  assert.deepEqual(wednesday?.suggest, { startAt: "2026-12-29T22:30:00.000Z", startClock: "22:30", doneAt: "2026-12-30T08:30:00.000Z", doneClock: "08:30", why: "up", line: "Start at 22:30 and it's done at 08:30, when you're up" }, "Tuesday night into a home day: he's up at 08:30");
  const office = plan("2026-12-28T14:00:00Z", 10 * 60);
  assert.deepEqual(office?.suggest, { startAt: "2026-12-28T20:45:00.000Z", startClock: "20:45", doneAt: "2026-12-29T06:45:00.000Z", doneClock: "06:45", why: "up", line: "Start at 20:45 and it's done at 06:45, when you're up" }, "Monday night into an office day: he's up at 06:45");
  const short = plan("2026-12-29T22:30:00Z", 120);
  assert.deepEqual([short?.doneClock, short?.lands, short?.suggest?.startClock, short?.suggest?.doneClock, short?.suggest?.line], ["00:30", "asleep", "08:30", "10:30", "Start at 08:30 and it's done at 10:30, when you're up"], "too short to start before bed and end after it: the next time he's up to tap");
  const inBed = plan("2026-12-30T01:00:00Z", 60);
  assert.deepEqual([inBed?.lands, inBed?.suggest?.startClock], ["asleep", "08:30"]);
  for (const one of [home, wednesday, office, short]) {
    assert.ok(one?.suggest !== null && one?.suggest !== undefined);
    assert.equal(whereAt(Date.parse(one.suggest.startAt), facts), "up", "he has to be up to tap Print and look at the plate");
    assert.equal(whereAt(Date.parse(one.suggest.doneAt), facts), "up");
    assert.equal(Date.parse(one.suggest.doneAt) - Date.parse(one.suggest.startAt), one.minutes * 60_000);
    assert.equal(Date.parse(one.suggest.startAt) % 300_000, 0, "on a five-minute mark");
  }
});

test("a print that would end while he's out at the office is timed for when he's home, or started when he's back", () => {
  const morning = plan("2026-12-29T07:00:00Z", 4 * 60);
  assert.deepEqual([morning?.doneClock, morning?.lands, morning?.line], ["11:00", "out", "Done about 11:00, while you're out"]);
  assert.deepEqual([morning?.suggest?.startClock, morning?.suggest?.doneClock, morning?.suggest?.why], ["18:00", "22:00", "up"], "four hours can't end after six from a start before half seven, so it waits until he's back");
  const long = plan("2026-12-29T06:50:00Z", 10 * 60 + 40);
  assert.deepEqual([long?.doneClock, long?.lands, long?.suggest?.startClock, long?.suggest?.doneClock, long?.suggest?.line], ["17:30", "out", "07:20", "18:00", "Start at 07:20 and it's done at 18:00, when you're home"]);
  assert.equal(plan("2026-12-30T07:00:00Z", 4 * 60)?.lands, "up", "a home day");
  assert.equal(plan("2026-12-29T07:00:00Z", 4 * 60, { ...facts, out: null })?.lands, "up", "office hours the hub doesn't know aren't guessed");
});

test("when Quiet would slow it at bedtime no finish time is promised: it says later than that, and suggests a start that keeps the whole print clear of bedtime", () => {
  const home: DayFacts = { ...facts, bedtimeFrom: 30, bedtimeUntil: 7 * 60, morningAt: null, out: null };
  assert.deepEqual(["2026-12-30T00:29:00Z", "2026-12-30T00:30:00Z", "2026-12-30T06:59:00Z", "2026-12-30T07:00:00Z"].map((when) => inBedtime(at(when), home)), [false, true, true, false]);
  assert.deepEqual([inBedtime(at("2026-12-29T23:30:00Z"), facts), inBedtime(at("2026-12-29T12:00:00Z"), facts), inBedtime(at("2026-12-29T03:00:00Z"), { ...facts, bedtimeUntil: null })], [true, false, false]);
  const ten = plan("2026-12-29T19:00:00Z", 10 * 60, home);
  assert.equal(ten?.suggest?.line, "Start at 21:00 and it's done at 07:00, when you're up", "without Quiet");
  assert.deepEqual([ten?.quiet?.later, ten?.quiet?.line, ten?.quiet?.suggest?.line], [true, "Done some time after 05:00, as Quiet slows it at bedtime", "Start at 07:00 and it's done at 17:00, when you're up"], "after bedtime, with the plain line");
  const five = plan("2026-12-29T21:00:00Z", 5 * 60, home);
  assert.deepEqual([five?.doneClock, five?.quiet?.suggest?.startClock], ["02:00", "07:00"]);
  const through = plan("2026-12-29T20:00:00Z", 14 * 60, home);
  assert.deepEqual([through?.lands, through?.suggest, through?.quiet?.later, through?.quiet?.suggest?.line], ["up", null, true, "Start at 07:00 and it's done at 21:00, when you're up"], "it would end while he's up, but nobody can say when");
  const office = plan("2026-12-29T14:00:00Z", 8 * 60, { ...home, out: { from: 13 * 60, to: 23 * 60 } });
  assert.deepEqual([office?.lands, office?.quiet === null, office?.suggest?.startClock], ["out", false, "23:00"]);
  assert.deepEqual([office?.quiet?.later, office?.quiet?.line, office?.quiet?.suggest?.startClock], [false, "Done about 22:00, while you're out", "07:00"], "tonight's run misses bedtime but the suggested one wouldn't");
  const long = plan("2026-12-29T19:00:00Z", 30 * 60, home);
  assert.deepEqual([long?.doneClock, long?.lands, long?.suggest?.line, long?.quiet?.suggest?.line], ["01:00", "asleep", "Start at 07:00 and it's done at 13:00, when you're up", "Start at 07:00 and it's done some time after 13:00, as Quiet slows it at bedtime"], "too long to miss bedtime whenever it starts");
  for (const one of [ten, five, through, office]) {
    const suggest = one?.quiet?.suggest;
    assert.ok(suggest !== null && suggest !== undefined);
    for (let when = Date.parse(suggest.startAt); when <= Date.parse(suggest.doneAt); when += 60_000) assert.ok(!inBedtime(when, home), suggest.line);
  }
  assert.equal(plan("2026-12-30T10:00:00Z", 60, home)?.quiet, null);
  assert.equal(plan("2026-12-29T19:00:00Z", 600, { ...home, bedtimeFrom: null })?.quiet, null, "with no bedtime set there's nothing to say");
  assert.equal(plan("2026-12-29T19:00:00Z", 100_000, home)?.quiet?.later, true);
});

test("the clocks changing: times are London's on both sides of the change, and the print's length is real minutes", () => {
  const spring = plan("2027-03-27T18:00:00Z", 9 * 60);
  assert.deepEqual([spring?.doneAt, spring?.doneClock, spring?.lands], ["2027-03-28T03:00:00.000Z", "04:00", "asleep"], "the night the clocks go forward: nine hours on from 18:00 is 04:00");
  assert.deepEqual([spring?.suggest?.startAt, spring?.suggest?.startClock, spring?.suggest?.doneAt, spring?.suggest?.doneClock], ["2027-03-27T22:30:00.000Z", "22:30", "2027-03-28T07:30:00.000Z", "08:30"]);
  const autumn = plan("2026-10-24T17:00:00Z", 11 * 60);
  assert.deepEqual([autumn?.doneAt, autumn?.doneClock, autumn?.lands], ["2026-10-25T04:00:00.000Z", "04:00", "asleep"], "the night the clocks go back: 18:00 British Summer Time plus eleven hours is 04:00 GMT");
  assert.deepEqual([autumn?.suggest?.startAt, autumn?.suggest?.startClock, autumn?.suggest?.doneAt, autumn?.suggest?.doneClock], ["2026-10-24T21:30:00.000Z", "22:30", "2026-10-25T08:30:00.000Z", "08:30"], "22:30 to 08:30 on the clock, eleven real hours");
  assert.equal(Date.parse(autumn?.suggest?.doneAt ?? "") - Date.parse(autumn?.suggest?.startAt ?? ""), 11 * 60 * 60_000);
  assert.deepEqual(["2026-10-25T00:30:00Z", "2026-10-25T01:30:00Z", "2026-10-25T08:29:00Z", "2026-10-25T08:30:00Z"].map((when) => whereAt(at(when), facts)), ["asleep", "asleep", "asleep", "up"], "01:30 happens twice that night and is asleep both times");
});

test("with nothing known about his day there's a finish time and no suggestion; nonsense gets nothing", () => {
  const bare = dayFacts({ modes: null, morning: null, leave: null, back: null, officeDay: null });
  assert.deepEqual(planPrint(at("2026-12-29T19:00:00Z"), 520, bare), { minutes: 520, doneAt: "2026-12-30T03:40:00.000Z", doneClock: "03:40", lands: "up", line: "Done about 03:40", overnight: false, suggest: null, quiet: null });
  for (const minutes of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, 100_001]) assert.equal(planPrint(at("2026-12-29T19:00:00Z"), minutes, facts), null, String(minutes));
  assert.equal(planPrint(Number.NaN, 60, facts), null);
  const never: DayFacts = { ...facts, bedtimeFrom: 12 * 60, bedtimeUntil: 11 * 60 + 59, morningAt: null };
  assert.deepEqual([planPrint(at("2026-12-29T12:30:00Z"), 60, never)?.lands, planPrint(at("2026-12-29T12:30:00Z"), 60, never)?.suggest], ["asleep", null], "if he's never up for both ends, it says so and suggests nothing");
  assert.deepEqual([runsOvernight(at("2026-12-29T20:00:00Z"), 60, facts), runsOvernight(at("2026-12-29T22:30:00Z"), 60, facts), runsOvernight(at("2026-12-30T09:00:00Z"), 600, facts)], [false, true, false]);
});
