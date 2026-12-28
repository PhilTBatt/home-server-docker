import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ahead } from "../../forecast/ahead.js";
import { addDays, byDay, monthStart, type CalendarEvent, type CalendarMonth, type CalendarRead } from "../../google/calendar.js";
import type { Outing } from "../../outings/outings.js";
import type { Reminder } from "../../reminders/reminders.js";
import type { LookAsk, LookBody, LookPage } from "../types.js";
import { calendarLook, inLanes, monthDraw, reminderCards, whenWords, type CalendarParts, type CellDraw, type DayDraw } from "./calendar.js";

const today = "2026-12-22";
const now = new Date("2026-12-22T17:24:00Z");
const ask: LookAsk = { tab: null, guest: false, now, picked: null };
const timed = (title: string | null, start: string, end: string, more: Partial<CalendarEvent> = {}): CalendarEvent => ({ account: "a", title, start: `${start}:00.000Z`, end: `${end}:00.000Z`, allDay: false, kind: "event", tentative: false, location: null, ...more });
const allDay = (title: string, start: string, days = 1): CalendarEvent => ({ account: "a", title, start, end: addDays(start, days), allDay: true, kind: "event", tentative: false, location: null });
const events = [
  timed("Stand-up", "2026-12-22T09:30", "2026-12-22T10:00"), timed("Five-a-side", "2026-12-22T19:00", "2026-12-22T20:00", { guests: { yes: 9, asked: 10 } }),
  timed("Stand-up", "2026-12-23T09:30", "2026-12-23T10:00"), timed("Dentist", "2026-12-23T12:30", "2026-12-23T13:15"), timed("Sprint review", "2026-12-23T15:00", "2026-12-23T16:00"),
  allDay("Trip", "2026-12-26"), timed("Thing", "2026-12-28T11:00", "2026-12-28T12:00", { colour: 3 }),
];
const okay = { source: { state: "ok" as const, why: null }, at: "2026-12-22T17:20:00.000Z", today, timeZone: "Europe/London" as const, accounts: [{ id: "a" as const, label: "mine", state: "ok" as const, why: null, more: false }] };
const readOf = (list = events, more: Partial<CalendarRead> = {}): CalendarRead => ({ ...okay, days: byDay(list, today, 7), ...more });
const monthRead = (list = events, more: Partial<CalendarMonth> = {}): CalendarMonth => ({ ...okay, month: "2026-12", days: byDay(list, monthStart(today), 42), ...more });
const down = { source: { state: "failed" as const, why: "Sign in again on the hub" }, accounts: [], days: [] };
const reminder = (text: string, at: string | null, more: Partial<Reminder> = {}): Reminder => ({ id: text, text, kind: "reminder", mode: null, first: at ?? "", at, repeat: null, urgent: false, snoozedTo: null, firedAt: null, ...more }) as Reminder;
const list = [reminder("Bins out", "2026-12-22T21:00:00.000Z", { repeat: "weekly" }), reminder("Renew the railcard", "2027-01-04T09:00:00.000Z"), reminder("Wrap presents", "2026-12-24T18:00:00.000Z"), reminder("Quiet mode", "2026-12-22T22:00:00.000Z", { kind: "mode" })];
const leaving = (title: string, start: string, leaveAt: string, about = false) => ({ title, startMs: Date.parse(start), leaveMs: Date.parse(`${start.slice(0, 11)}${leaveAt}:00Z`), leaveAt, walk: { about } }) as Outing;

const calendar = (read = readOf(), month = monthRead()): CalendarParts["calendar"] => ({ read: async () => read, month: async () => month, last: async () => null });
async function page(parts: CalendarParts, more: Partial<LookAsk> = {}): Promise<LookPage> {
  return (await calendarLook(parts)?.({ ...ask, ...more })) as LookPage;
}
const bodyIn = (from: LookPage, tab: string) => from.tabs.find((one) => one.id === tab)?.body as LookBody;
const daysIn = (from: LookPage) => (bodyIn(from, "calendar").draw as { days: DayDraw[] }).days;

test("there's no page with neither Google nor reminders, and Reminders stands alone without Google", async () => {
  assert.equal(calendarLook({}), undefined);
  const alone = await page({ reminders: () => list });
  assert.deepEqual([alone.bar, alone.under, alone.opens, alone.tabs.map((tab) => tab.id)], ["tabs", "Your reminders", "reminder", ["reminder"]]);
  assert.deepEqual((await page({ reminders: () => list }, { guest: true })).tabs, []);
});

test("the week is seven days with their blocks, the month is only read while it's up, and a day can be lifted", async () => {
  let months = 0;
  const parts: CalendarParts = { calendar: { read: async () => readOf(), month: async () => (months++, monthRead()), last: async () => null }, reminders: () => list };
  const read = await page(parts);
  assert.deepEqual([read.bar, months, read.tabs.find((tab) => tab.id === "month")?.body], ["toggle", 0, null]);
  assert.deepEqual(read.tabs.map((tab) => [tab.id, tab.of]), [["calendar", undefined], ["month", undefined], ["reminder", undefined], ["tuesday", "calendar"], ["wednesday", "calendar"], ["thursday", "calendar"], ["friday", "calendar"], ["saturday", "calendar"], ["sunday", "calendar"], ["monday", "calendar"]]);
  const week = bodyIn(read, "calendar");
  assert.deepEqual([week.kick, week.big, week.sub], ["The next seven days", "Quiet one", "Three working days, then Christmas."]);
  assert.deepEqual(week.rows, [["Busiest", "Wednesday"], ["Next", "Five-a-side, 19:00"], ["Free", "Thursday"]]);
  const [first] = daysIn(read);
  assert.deepEqual([first.name, first.date, first.today, first.blocks], ["Tue", "22", true, [{ from: 9.5, to: 10, lane: 0, lanes: 1, tone: "jarvis" }, { from: 19, to: 20, lane: 0, lanes: 1, tone: "next" }]]);
  assert.deepEqual([daysIn(read)[4].allDay.length, daysIn(read)[4].blocks, daysIn(read)[4].list[0].time], [1, [], "All day"]);
  assert.equal(daysIn(read)[6].blocks[0].tone, "#8e24aa", "a title it doesn't know keeps the colour he gave it");
  assert.deepEqual((week.draw as { kinds: unknown }).kinds, [["Work", "jarvis"], ["Out", "watch"], ["Fun", "next"]]);
  assert.equal(bodyIn(await page(parts, { tab: "month" }), "month").kick, "December");
  assert.equal(months, 1);
});

test("a lifted day says what's on, when to leave, and what else that day has", async () => {
  const ahead = { days: [{ date: "2026-12-24", high: 4, sky: "cloudy", rainChance: 5 }] } as unknown as Ahead;
  const parts: CalendarParts = {
    calendar: calendar(), reminders: () => list, office: (day) => day === today, ahead: () => ahead,
    outings: async (day) => (day === "2026-12-23" ? [leaving("Dentist", "2026-12-23T12:30:00.000Z", "12:05")] : day === today ? [leaving("Five-a-side", "2026-12-22T19:00:00.000Z", "18:40", true)] : []),
    parcels: async () => [{ day: "2026-12-23", lastDay: null, status: "ordered" }, { day: "2026-12-23", lastDay: null, status: "delivered" }, { day: "2026-12-24", lastDay: "2026-12-26", status: "ordered" }],
    bins: async () => ({ at: "", updated: "", stale: false, next: [{ date: "2026-12-24", weekday: "Thursday", inDays: 2, bins: ["green bin"] }], tomorrow: null, note: null, credit: "", tried: null, failed: null }),
  };
  const read = await page(parts);
  assert.deepEqual([bodyIn(read, "tuesday").kick, bodyIn(read, "tuesday").big, bodyIn(read, "tuesday").sub], ["Today, office day", "2 things", "Five-a-side at 19:00. Leave by about 18:40. 9 of 10 coming."]);
  assert.deepEqual([bodyIn(read, "wednesday").kick, bodyIn(read, "wednesday").sub, bodyIn(read, "wednesday").rows], ["Tomorrow, home day", "Dentist at 12:30. Leave by 12:05.", [["First", "09:30"], ["Longest gap", "10:00 to 12:30"], ["Done by", "16:00"]]]);
  assert.deepEqual(daysIn(read)[1].list[0], { time: "Parcel", title: "One due", tone: "media", from: null });
  assert.deepEqual([bodyIn(read, "thursday").kick, bodyIn(read, "thursday").big, bodyIn(read, "thursday").sub, bodyIn(read, "thursday").rows], ["Christmas Eve", "Nothing booked", "Nothing in the calendar.", [["Bins", "green bin"], ["Weather", "dry, 4\u00b0"], ["Reminders", "1"]]]);
  assert.equal(daysIn(read)[2].list.length, 0, "a parcel due some time in three days isn't put on one of them");
  assert.deepEqual([bodyIn(read, "friday").kick, bodyIn(read, "friday").sub], ["Christmas Day", "It\u2019s a bank holiday."]);
  assert.equal(bodyIn(read, "monday").kick, "Boxing Day (bank holiday)");
  assert.deepEqual(bodyIn(read, "wednesday").draw, { on: 1 });
  const late = await page(parts, { now: new Date("2026-12-22T21:00:00Z") });
  assert.equal(bodyIn(late, "tuesday").sub, "That\u2019s all done for today.");
});

test("something that began on an earlier day says all day, or until when it ends, never the time it began", async () => {
  const away = timed("Weekend away", "2026-12-25T18:00", "2026-12-27T16:00");
  const over = <T extends { date: string; events: CalendarEvent[] }>(days: T[]) => days.map((day) => (["2026-12-26", "2026-12-27"].includes(day.date) ? { ...day, events: [away] } : day));
  const read = { ...readOf([away]), days: over(readOf([away]).days) };
  const month = { ...monthRead([away]), days: over(monthRead([away]).days) };
  const said = async (more: Partial<LookAsk> = {}) => {
    const found = await page({ calendar: calendar(read, month) }, more);
    return { subs: ["friday", "saturday", "sunday"].map((tab) => bodyIn(found, tab)?.sub), times: daysIn(found).flatMap((day) => day.list.map((one) => one.time)), page: found };
  };
  const his = await said();
  assert.deepEqual([his.subs, his.times], [["Weekend away at 18:00.", "Weekend away, all day.", "Weekend away, until 16:00."], ["18:00", "All day", "Until 16:00"]]);
  assert.deepEqual((await said({ guest: true })).subs, ["Busy at 18:00.", "Busy all day.", "Busy until 16:00."]);
  assert.equal((await said({ now: new Date("2026-12-25T20:00:00Z") })).subs[0], "Weekend away, until Sunday.", "on the day it began, the day it ends");
  assert.equal((await said({ now: new Date("2026-12-26T09:00:00Z") })).subs[1], "Weekend away, all day.");
  const past = await said({ now: new Date("2026-12-28T09:00:00Z"), tab: "month" });
  const picks = (bodyIn(past.page, "month").draw as { picks: Record<string, { sub: string }> }).picks;
  assert.deepEqual(["2026-12-25", "2026-12-26", "2026-12-27"].map((day) => picks[day].sub), ["Weekend away was at 18:00.", "Weekend away, all day.", "Weekend away, until 16:00."]);
  const gig = timed("Gig", "2026-12-22T19:00", "2026-12-23T01:00");
  assert.equal(bodyIn(await page({ calendar: calendar(readOf([gig])) }, { now: new Date("2026-12-22T20:00:00Z") }), "tuesday").sub, "Gig, until 01:00.", "a late night still says its time");
});

test("something that's on already is said to be on now, never next, and a guest hears only until when", async () => {
  const film = timed("Late film", "2026-12-22T22:00", "2026-12-23T01:00");
  const rowsAt = async (when: string, guest = false) => bodyIn(await page({ calendar: calendar(readOf([...events, film])) }, { now: new Date(when), guest }), "calendar").rows[1];
  assert.deepEqual(await rowsAt("2026-12-22T18:59:00Z"), ["Next", "Five-a-side, 19:00"]);
  assert.deepEqual(await rowsAt("2026-12-22T19:01:00Z"), ["On now", "Five-a-side, until 20:00"]);
  assert.deepEqual(await rowsAt("2026-12-22T19:01:00Z", true), ["On now", "until 20:00"]);
  assert.deepEqual(await rowsAt("2026-12-22T23:58:00Z"), ["On now", "Late film, until 01:00"]);
  const long = bodyIn(await page({ calendar: calendar(readOf([timed("Quarterly planning with everybody in the building", "2026-12-22T17:00", "2026-12-22T18:00")])) }), "calendar").rows[0];
  assert.ok(long[0] === "On now" && long[1].endsWith("\u2026, until 18:00") && long[1].length <= 30, long.join(" "));
});

test("a week away counts once, and on a working day's evening the days left don't count today", async () => {
  const leave = allDay("Trip", "2026-12-26", 9);
  const read = await page({ calendar: calendar(readOf([leave, ...events.slice(0, 6)])) }, { now: new Date("2026-12-22T21:00:00Z") });
  assert.deepEqual([bodyIn(read, "calendar").big, bodyIn(read, "calendar").sub], ["Quiet one", "Two working days, then Christmas."]);
  const six = readOf(events, { at: "2026-12-22T14:20:00.000Z" });
  const kept = await page({ calendar: { read: async () => readOf([], down), month: async () => monthRead(), last: async () => six } }, { now: new Date("2026-12-23T00:01:00Z") });
  assert.equal(bodyIn(kept, "calendar").kick, "The next six days", "last night's read has one day fewer to give");
});

test("a reminder that waits for him to get home or the next office day is there, never nothing to do", async () => {
  const waits = [reminder("Water the plant", null, { kind: "home" }), reminder("Ask about the desk", null, { kind: "office" }), reminder("Gone off already", null, { kind: "home", firedAt: "2026-12-22T09:00:00.000Z" })];
  const alone = bodyIn(await page({ reminders: () => waits }), "reminder");
  assert.deepEqual([alone.state, alone.kick, alone.big, alone.rows], ["ok", "When you get home", "Water the plant", [["Today", "none left"], ["Next 7 days", "0"], ["To add one", "just tell me"]]]);
  const both = bodyIn(await page({ reminders: () => [...waits, ...list] }), "reminder");
  assert.deepEqual((both.draw as { cards: string[][] }).cards.map((card) => card[2]), ["Tonight, 21:00", "Thursday, 18:00", "4 January, 09:00", "When you get home", "Next office day"]);
});

test("a guest gets the times and nothing that says what they are", async () => {
  let told = 0;
  const parts: CalendarParts = { calendar: calendar(), reminders: () => list, office: () => true, outings: async () => (told++, []), parcels: async () => (told++, []), bins: async () => (told++, null as never) };
  for (const tab of [null, "month", "wednesday"]) {
    const read = await page(parts, { guest: true, tab });
    assert.equal(read.tabs.some((one) => one.id === "reminder"), false);
    const text = JSON.stringify(read);
    for (const word of ["Stand-up", "Five-a-side", "Dentist", "Sprint", "Trip", "Thing", "railcard", "Bins", "office", "home day", "day off", "working", "9 of 10", "#8e24aa", "\"jarvis\",\"lane", "Out\""]) assert.equal(text.includes(word), false, `${tab}: ${word}`);
    assert.deepEqual(daysIn(read)[1].list.map((one) => [one.time, one.title, one.tone]), [["09:30", "Busy", "soft"], ["12:30", "Busy", "soft"], ["15:00", "Busy", "soft"]]);
  }
  assert.equal(told, 0);
  const off: CalendarEvent = { ...allDay("Quokka leave", "2026-12-23"), kind: "out-of-office" };
  const guest = await page({ calendar: calendar(readOf([...events, off]), monthRead([...events, off, timed("Quokka lunch", "2026-12-21T12:00", "2026-12-21T13:00")])), reminders: () => list }, { guest: true, tab: "month" });
  assert.equal(daysIn(guest)[1].off, false, "a day off isn't marked");
  assert.equal(bodyIn(guest, "month").sub, "Only the times show while guests are here.");
  const picks = (bodyIn(guest, "month").draw as { picks: Record<string, { sub: string }> }).picks;
  assert.equal(picks["2026-12-21"].sub, "Been and gone.");
  assert.equal(bodyIn(guest, "tuesday").tone, "jarvis", "nor does its colour say what kind of day it is");
  assert.doesNotMatch(JSON.stringify(guest), /Quokka|Reminders/);
});

test("one account that can't be read is said, and none at all says why, with the last good week if there's one", async () => {
  const half = await page({ calendar: calendar(readOf(events, { accounts: [...okay.accounts, { id: "b", label: "other", state: "failed", why: "no", more: false }] })) });
  assert.match(bodyIn(half, "calendar").sub, /One calendar couldn\u2019t be read, so there may be more\.$/);
  assert.deepEqual(bodyIn(half, "calendar").rows.map((row) => row[0]), ["Busiest", "Next"], "no day's called free with half of it unread");
  const cut = await page({ calendar: calendar(readOf(events, { accounts: [{ ...okay.accounts[0], more: true }] })) });
  assert.match(bodyIn(cut, "calendar").sub, /There\u2019s more than I can read at once, so later days may be missing some\.$/);
  const none = await page({ calendar: { ...calendar(readOf([], down)), last: async () => null } as CalendarParts["calendar"], reminders: () => list }, { tab: "month" });
  assert.deepEqual(none.tabs.map((tab) => [tab.id, tab.body?.state]), [["calendar", "failed"], ["month", "failed"], ["reminder", "ok"]]);
  assert.equal(bodyIn(none, "calendar").sub, "Sign in again on the hub.");
  const old = await page({ calendar: { read: async () => readOf([], down), month: async () => monthRead(), last: async () => readOf(events, { at: "2026-12-22T14:20:00.000Z" }) } });
  assert.equal(bodyIn(old, "calendar").sub, "From 14:20, since Google isn\u2019t answering. Three working days, then Christmas.");
  assert.match(bodyIn(old, "wednesday").sub, /^From 14:20/);
  assert.match(bodyIn(half, "wednesday").sub, /there may be more\.$/);
  const ancient = await page({ calendar: { read: async () => readOf([], down), month: async () => monthRead(), last: async () => readOf(events, { at: "2026-12-20T14:20:00.000Z" }) } });
  assert.equal(bodyIn(ancient, "calendar").state, "failed");
  const thrown = await page({ calendar: { read: async () => Promise.reject(new Error("no")), month: async () => monthRead(), last: async () => null } });
  assert.equal(bodyIn(thrown, "calendar").sub, "I\u2019ll keep trying.");
});

test("things at the same time stand side by side, three wide at most, and share the room only with each other", () => {
  assert.deepEqual(inLanes([{ from: 540, to: 660 }, { from: 570, to: 600 }, { from: 600, to: 660 }, { from: 700, to: 760 }]).map((one) => [one.lane, one.lanes]), [[0, 2], [1, 2], [1, 2], [0, 1]]);
  assert.deepEqual(inLanes(Array.from({ length: 5 }, () => ({ from: 540, to: 600 }))).map((one) => [one.lane, one.lanes]), [[0, 3], [1, 3], [2, 3], [2, 3], [2, 3]]);
  assert.deepEqual(inLanes([{ from: 540, to: 540 }, { from: 545, to: 600 }]).map((one) => one.lane), [0, 1], "a moment still takes up room");
});

test("the month has a cell a day, three blocks and how many more, and words for each day pointed at", async () => {
  const many = Array.from({ length: 12 }, (_, i) => timed(`Meeting ${i}`, `2026-12-23T${String(8 + i).padStart(2, "0")}:00`, `2026-12-23T${String(8 + i).padStart(2, "0")}:30`));
  const read = monthRead([...many, timed("Later", "2027-01-14T09:00", "2027-01-14T10:00")]);
  const draw = monthDraw(read, false, () => ({ kick: "", big: "", sub: "", rows: [] })) as { weeks: number; cells: CellDraw[]; picks: Record<string, unknown> };
  assert.deepEqual([draw.weeks, draw.cells.length, Object.keys(draw.picks).length], [5, 35, 31]);
  const cell = draw.cells.find((one) => one.key === "2026-12-23") as CellDraw;
  assert.deepEqual([cell.blocks.length, cell.more, cell.list.length, cell.extra], [3, 9, 5, 7]);
  assert.deepEqual([draw.cells[0].inside, draw.cells[1].date, draw.cells[1].past], [false, "1", true]);
  const body = bodyIn(await page({ calendar: calendar(readOf(), monthRead()) }, { tab: "month" }), "month");
  assert.deepEqual([body.big, body.sub, body.rows], ["7 things", "This is your busiest week.", [["Stand-up", "2 times"], ["Days off", "2"]]]);
  const picks = (body.draw as { picks: Record<string, { kick: string; big: string; sub: string }> }).picks;
  assert.deepEqual([picks["2026-12-22"].sub, picks["2026-12-01"].sub, picks["2026-12-31"].kick], ["Five-a-side at 19:00. 9 of 10 coming.", "Nothing in the calendar.", "New Year\u2019s Eve"]);
});

test("reminders come soonest first, with their day in words, and one that went off is late until it's ticked", async () => {
  const late = reminder("Ring the bank", null, { firedAt: "2026-12-22T09:00:00.000Z" });
  const body = bodyIn(await page({ reminders: () => [...list, late], parcels: async () => [{ day: "2026-12-23", lastDay: null, status: "ordered" }] }), "reminder");
  assert.deepEqual([body.kick, body.big, body.sub, body.rows], ["Tonight, 21:00", "Bins out", "Every week.", [["Today", "1 left"], ["Next 7 days", "2"], ["Late", "Ring the bank"]]]);
  assert.deepEqual((body.draw as { cards: string[][] }).cards.map((card) => [card[0], card[2]]), [["Bins out", "Tonight, 21:00"], ["A parcel\u2019s due", "Tomorrow"], ["Wrap presents", "Thursday, 18:00"], ["Renew the railcard", "4 January, 09:00"]]);
  assert.equal(reminderCards([reminder("x\u202ey", "2026-12-22T21:00:00.000Z")], now).cards[0].title, "x y");
  assert.equal(whenWords(Date.parse("2026-12-23T00:30:00Z"), now), "Tomorrow, 00:30");
  const empty = bodyIn(await page({ reminders: () => [] }), "reminder");
  assert.deepEqual([empty.state, empty.big, empty.draw], ["empty", "Nothing to do", null]);
});
