import { failed, hubErrorWhy, hubSilentWhy } from "./manner.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDayOff, fileHomeDays, alarmNothingSay, alarmOffSay, homeNothingSay, notGoingIn, whenUnsaid, workAnswerIn, workAskSay, dayOffDoes, dayOffFailedSay, dayOffNothingSay, dayOffOfficeBackFailedSay, dayOffOfficeFailedSay, dayOffSay, dayOffUndoWords, dayOffWordIn, dayOffWords, noDayOffSay } from "./day-off.js";

type Call = { path: string; method: string; body: unknown };

function fakeHub(parts: { morning?: boolean; office?: boolean; dayOff?: boolean; offTomorrow?: boolean; officeToday?: boolean; officeTomorrow?: boolean; changed?: boolean; fail?: string; early?: boolean } = {}) {
  const calls: Call[] = [];
  const offs: string[] = [];
  const ask = async (path: string, init: RequestInit, _signal: AbortSignal) => {
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
    calls.push({ path, method, body });
    assert.equal((init.headers as Record<string, string>).Authorization, "Bearer token-1");
    if (parts.fail !== undefined && path === parts.fail) return { status: 500, fields: { error: "It broke" } };
    if (path.startsWith("/morning")) {
      if (parts.morning === false) return { status: 404, fields: { error: "The morning is switched off" } };
      if (method === "GET") return { status: 200, fields: { phase: "none", ...(parts.dayOff === true ? { dayOff: true } : {}), ...(parts.offTomorrow === true ? { offTomorrow: true } : {}) } };
      offs.push(`${body.when} ${body.off}`);
      return { status: 200, fields: { changed: parts.changed ?? true, day: body.when === "tomorrow" && parts.early !== true ? "2026-12-09" : "2026-12-08", view: {} } };
    }
    if (parts.office === false) return { status: 404, fields: { error: "Office days are switched off" } };
    if (method === "GET") return { status: 200, fields: { today: { day: "2026-12-08", office: parts.officeToday ?? true, oneOff: false }, tomorrow: { day: "2026-12-09", office: parts.officeTomorrow ?? false, oneOff: false } } };
    return { status: 200, fields: { changed: true, day: { day: body.when === "tomorrow" && parts.early !== true ? "2026-12-09" : "2026-12-08" } } };
  };
  return { calls, offs, ask };
}

const signal = new AbortController().signal;
const tuesday = new Date("2026-12-08T09:00:00Z");
const make = (ask: Parameters<typeof createDayOff>[2], at = tuesday) => createDayOff("token-1", "http://hub", ask, () => at);

test("a day off is said as one of its words and today or tomorrow, on its own or as the last thing said; calling it off needs its own words, with or without a day", () => {
  assert.deepEqual(dayOffWordIn("I'm off today."), { when: "today", off: true });
  assert.deepEqual(dayOffWordIn("Jarvis, I'm off sick tomorrow"), { when: "tomorrow", off: true });
  assert.deepEqual(dayOffWordIn("Morning. I'm having a day off today."), { when: "today", off: true });
  assert.deepEqual(dayOffWordIn("Cancel my day off."), { when: null, off: false });
  assert.deepEqual(dayOffWordIn("cancel my day off tomorrow"), { when: "tomorrow", off: false });
  for (const words of dayOffWords) assert.deepEqual(dayOffWordIn(`${words} tomorrow`), { when: "tomorrow", off: true }, words);
  for (const words of dayOffUndoWords) assert.deepEqual(dayOffWordIn(words), { when: null, off: false }, words);
  for (const said of ["Am I off today?", "I'm off", "Day off", "I'm off to the shops today", "I'm off today? ", "Is tomorrow a day off?", "I'm off on Friday", "Turn the lights off today"]) assert.equal(dayOffWordIn(said), null, said);
});

test("what a day off does, as the phone asks it", () => {
  assert.equal(dayOffDoes({ when: "tomorrow", off: true }, tuesday), "make Wednesday a day off: no morning alarm, train alerts or office nudges");
  assert.equal(dayOffDoes({ when: "today", off: false }, tuesday), "call off Tuesday's day off");
  assert.equal(dayOffDoes({ when: null, off: false }, tuesday), "call off your day off");
});

test("what he says names only the parts the hub has on", () => {
  assert.equal(dayOffSay("Tuesday", true, { morning: true, office: true }, true), "Tuesday's a day off: no morning alarm and no train alerts or office nudges.");
  assert.equal(dayOffSay("Wednesday", true, { morning: true, office: false }, true), "Wednesday's a day off: no morning alarm.");
  assert.equal(dayOffSay("Wednesday", true, { morning: false, office: true }, true), "Wednesday's a day off: no train alerts or office nudges.");
  assert.equal(dayOffSay("Tuesday", true, { morning: true, office: true }, false), "Tuesday's already a day off.");
  assert.equal(dayOffSay("Tuesday", false, { morning: true, office: true }, true), "Tuesday isn't a day off any more. The morning's back on.");
  assert.equal(dayOffSay("Wednesday", false, { morning: false, office: true }, false), "Wednesday wasn't a day off.");
});

test("a day off turns off that day's morning and makes an office day a home day; calling it off puts back only what it changed", async () => {
  const hub = fakeHub({ officeToday: true });
  const act = make(hub.ask);
  assert.deepEqual(await act({ when: "today", off: true }, signal), { say: "Tuesday's a day off: no morning alarm and no train alerts or office nudges." });
  assert.deepEqual(hub.calls.filter((call) => call.method === "POST"), [{ path: "/morning/off", method: "POST", body: { when: "today", said: true, off: true } }, { path: "/office-days/one-off", method: "POST", body: { when: "today", said: true, office: false } }]);
  hub.calls.length = 0;
  await act({ when: "today", off: false }, signal);
  assert.deepEqual(hub.calls.filter((call) => call.method === "POST"), [{ path: "/morning/off", method: "POST", body: { when: "today", said: true, off: false } }, { path: "/office-days/one-off", method: "POST", body: { when: "today", said: true, office: true } }]);
  const home = fakeHub({ officeTomorrow: false });
  const other = make(home.ask);
  await other({ when: "tomorrow", off: true }, signal);
  await other({ when: "tomorrow", off: false }, signal);
  assert.equal(home.calls.some((call) => call.path === "/office-days/one-off"), false, "a day that was already a home day is left alone both ways");
});

test("a day off called off after a restart still puts back the office day he changed", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "day-off-")), "data", "home-days.json");
  const start = (ask: Parameters<typeof createDayOff>[2], at = tuesday) => createDayOff("token-1", "http://hub", ask, () => at, fileHomeDays(file));
  const hub = fakeHub({ officeTomorrow: true });
  await start(hub.ask)({ when: "tomorrow", off: true }, signal);
  assert.deepEqual([await readFile(file, "utf8"), (await stat(file)).mode & 0o777], ['["2026-12-09"]\n', 0o600]);
  hub.calls.length = 0;
  await start(hub.ask)({ when: "tomorrow", off: false }, signal);
  assert.deepEqual(hub.calls.filter((call) => call.path === "/office-days/one-off").map((call) => call.body), [{ when: "tomorrow", said: true, office: true }]);
  assert.equal(await readFile(file, "utf8"), "[]\n");
  await start(hub.ask)({ when: "tomorrow", off: true }, signal);
  await start(hub.ask, new Date("2026-12-20T09:00:00Z"))({ when: "today", off: true }, signal);
  assert.equal(await readFile(file, "utf8"), "[]\n", "days gone by aren't kept");
});

test("calling off with no day says which one it finds, today first, or that none is set", async () => {
  const hub = fakeHub({ dayOff: true, offTomorrow: true });
  await make(hub.ask)({ when: null, off: false }, signal);
  assert.deepEqual(hub.offs, ["today false"]);
  const later = fakeHub({ offTomorrow: true });
  await make(later.ask)({ when: null, off: false }, signal);
  assert.deepEqual(later.offs, ["tomorrow false"]);
  const none = fakeHub({});
  assert.equal((await make(none.ask)({ when: null, off: false }, signal)).say, noDayOffSay);
  assert.deepEqual(none.offs, []);
});

test("when the hub can't say whether a day off is set, he says that and never that there isn't one", async () => {
  const broken = await make(async () => ({ status: 500, fields: { error: "It broke" } }))({ when: null, off: false }, signal);
  assert.deepEqual(broken, { say: failed(dayOffFailedSay, hubErrorWhy), note: "the hub's morning said: It broke" });
});

test("with only one part on in the hub, the other is skipped; with neither, he says there's nothing to turn off; a failure says so with the hub's words", async () => {
  const noMorning = fakeHub({ morning: false });
  assert.equal((await make(noMorning.ask)({ when: "today", off: true }, signal)).say, "Tuesday's a day off: no train alerts or office nudges.");
  const noOffice = fakeHub({ office: false });
  assert.equal((await make(noOffice.ask)({ when: "today", off: true }, signal)).say, "Tuesday's a day off: no morning alarm.");
  const neither = fakeHub({ morning: false, office: false });
  const nothing = await make(neither.ask)({ when: "today", off: true }, signal);
  assert.deepEqual(nothing, { say: dayOffNothingSay, note: "set MORNING=on with MORNING_AT, or OFFICE_DAYS, in api/.env for a day off to change anything" });
  const broken = fakeHub({ fail: "/morning/off" });
  assert.deepEqual(await make(broken.ask)({ when: "today", off: true }, signal), { say: failed(dayOffFailedSay, hubErrorWhy), note: "the hub's morning said: It broke" });
  const thrown = await make(async () => Promise.reject(new Error("connect ECONNREFUSED")))({ when: "today", off: true }, signal);
  assert.deepEqual(thrown, { say: failed(dayOffFailedSay, hubSilentWhy), note: "couldn't reach the hub: connect ECONNREFUSED" });
});

test("with the hub's morning off, calling off with no day finds the office day he made a home day, and puts it back", async () => {
  const hub = fakeHub({ morning: false, officeToday: true });
  const act = make(hub.ask);
  await act({ when: "today", off: true }, signal);
  hub.calls.length = 0;
  assert.deepEqual(await act({ when: null, off: false }, signal), { say: "Tuesday isn't a day off any more." });
  assert.deepEqual(hub.calls.filter((call) => call.method === "POST" && call.path === "/office-days/one-off"), [{ path: "/office-days/one-off", method: "POST", body: { when: "today", office: true } }]);
  assert.equal((await act({ when: null, off: false }, signal)).say, noDayOffSay, "once it's back, there's none to find");
});

test("when the morning changed but the office days then fail, he says what was done and what wasn't, not that it all failed", async () => {
  const parts: Parameters<typeof fakeHub>[0] = { officeToday: true, fail: "/office-days/one-off" };
  const hub = fakeHub(parts);
  const act = make(hub.ask);
  assert.deepEqual(await act({ when: "today", off: true }, signal), { say: `Tuesday's a day off: no morning alarm. ${dayOffOfficeFailedSay}`, note: "the hub's office days said: It broke" });
  const fine = { officeToday: true } as Parameters<typeof fakeHub>[0] & object;
  const back = fakeHub(fine);
  const again = make(back.ask);
  await again({ when: "today", off: true }, signal);
  fine.fail = "/office-days/one-off";
  assert.deepEqual(await again({ when: "today", off: false }, signal), { say: `Tuesday isn't a day off any more. The morning's back on. ${dayOffOfficeBackFailedSay}`, note: "the hub's office days said: It broke" });
  const unchanged = fakeHub({ officeToday: true, changed: false, fail: "/office-days/one-off" });
  assert.deepEqual(await make(unchanged.ask)({ when: "today", off: true }, signal), { say: failed(dayOffFailedSay, hubErrorWhy), note: "the hub's office days said: It broke" });
});

test("the other ways of saying a day off are caught with their day, and never as a question", () => {
  for (const said of ["Make today a non-work day.", "Jarvis, make today a non work day please", "Make today a day off", "Today's a day off.", "Today is a non-working day", "Set today as a day off", "Make it a day off today"]) assert.deepEqual(dayOffWordIn(said), { when: "today", off: true }, said);
  for (const said of ["Make tomorrow a day off.", "I've got the day off tomorrow", "I'm off work tomorrow", "It's my day off tomorrow", "I'm not at work tomorrow"]) assert.deepEqual(dayOffWordIn(said), { when: "tomorrow", off: true }, said);
  for (const said of ["Is today a day off?", "Make today a good day", "Make today a day off for the dog", "I've got the day off", "Today's a day"]) assert.equal(dayOffWordIn(said), null, said);
});

test("not going into work is its own phrase, with a day or without, and isn't the home-day words or a question", () => {
  for (const said of ["I'm not going into work.", "Jarvis, I'm not going into work", "I am not going to work", "I won't be going into work", "Right. I'm not going in to work."]) assert.deepEqual(notGoingIn(said), { when: null }, said);
  assert.deepEqual(notGoingIn("I'm not going into work today."), { when: "today" });
  assert.deepEqual(notGoingIn("I'm not going into work tomorrow"), { when: "tomorrow" });
  for (const said of ["Am I not going into work?", "I'm not going in tomorrow", "I'm not going into work on Friday", "I'm not going into the garden", "I'm going into work"]) assert.equal(notGoingIn(said), null, said);
});

test("with no day said it's today before midday in London and tomorrow from midday, summer and winter", () => {
  assert.equal(whenUnsaid(new Date("2026-12-14T07:30:00Z")), "today");
  assert.equal(whenUnsaid(new Date("2026-12-14T11:59:00Z")), "today");
  assert.equal(whenUnsaid(new Date("2026-12-14T12:00:00Z")), "tomorrow");
  assert.equal(whenUnsaid(new Date("2026-12-14T23:30:00Z")), "tomorrow");
  assert.equal(whenUnsaid(new Date("2026-12-14T00:30:00Z")), "today");
  assert.equal(whenUnsaid(new Date("2026-07-14T10:59:00Z")), "today", "11:59 in London");
  assert.equal(whenUnsaid(new Date("2026-07-14T11:00:00Z")), "tomorrow", "midday in London");
  assert.equal(workAskSay("Friday"), "Is Friday a day off, or are you working from home?");
});

test("the answer to which one is read from a few short words, and nothing else counts", () => {
  for (const said of ["Day off.", "A day off", "It's a day off", "Off", "I'm off sick", "Not working"]) assert.equal(workAnswerIn(said), "off", said);
  for (const said of ["Working from home.", "From home", "Home", "WFH", "I'm working from home", "Just working from home"]) assert.equal(workAnswerIn(said), "home", said);
  for (const said of ["What's the weather?", "Yes", "Neither", "Day", "Home time", "Turn the lights off"]) assert.equal(workAnswerIn(said), null, said);
});

test("working from home changes only the office day, leaving the morning alone, and says so when office days are off", async () => {
  const hub = fakeHub();
  assert.deepEqual(await make(hub.ask)({ when: "today", off: true, home: true }, signal), { say: "Tuesday is a home day. No trains." });
  assert.deepEqual(hub.calls, [{ path: "/office-days/one-off", method: "POST", body: { when: "today", said: true, office: false } }]);
  assert.deepEqual(hub.offs, [], "the morning alarm isn't touched");
  const off = fakeHub({ office: false });
  assert.equal((await make(off.ask)({ when: "tomorrow", off: true, home: true }, signal)).say, homeNothingSay);
  const broken = fakeHub({ fail: "/office-days/one-off" });
  assert.equal((await make(broken.ask)({ when: "today", off: true, home: true }, signal)).say, failed(dayOffFailedSay, hubErrorWhy));
  assert.equal(dayOffDoes({ when: "tomorrow", off: true, home: true }, tuesday), "make Wednesday a home day: no train alerts or office nudges, and the morning alarm stays");
});

test("turning off just the alarm asks only the morning, never the office days, and says when the morning's off or it was off already", async () => {
  const hub = fakeHub();
  assert.deepEqual(await make(hub.ask)({ when: "tomorrow", off: true, alarm: true }, signal), { say: alarmOffSay("Wednesday", true) });
  assert.deepEqual(hub.calls, [{ path: "/morning/off", method: "POST", body: { when: "tomorrow", said: true, off: true } }]);
  const already = fakeHub({ changed: false });
  assert.equal((await make(already.ask)({ when: "tomorrow", off: true, alarm: true }, signal)).say, "Wednesday's morning alarm was already off.");
  const off = fakeHub({ morning: false });
  assert.equal((await make(off.ask)({ when: "tomorrow", off: true, alarm: true }, signal)).say, alarmNothingSay);
  assert.equal(dayOffDoes({ when: "tomorrow", off: true, alarm: true }, tuesday), "turn off Wednesday's morning alarm");
});

test("tomorrow said between midnight and 4am is the day he's about to wake up to, in what's asked of the hub, what's changed and what's said", async () => {
  const early = new Date("2026-12-08T01:10:00Z");
  const hub = fakeHub({ officeToday: true, officeTomorrow: false, early: true });
  assert.deepEqual(await make(hub.ask, early)({ when: "tomorrow", off: true }, signal), { say: "Tuesday's a day off: no morning alarm and no train alerts or office nudges." });
  assert.deepEqual(hub.calls.filter((call) => call.method === "POST").map((call) => call.body), [{ when: "tomorrow", said: true, off: true }, { when: "tomorrow", said: true, office: false }], "the hub hears his own word and that he said it");
  assert.equal((await make(hub.ask, early)({ when: "tomorrow", off: true, home: true }, signal)).say, "Tuesday is a home day. No trains.");
  assert.equal((await make(hub.ask, early)({ when: "tomorrow", off: true, alarm: true }, signal)).say, alarmOffSay("Tuesday", true));
  assert.equal(dayOffDoes({ when: "tomorrow", off: true }, early), "make Tuesday a day off: no morning alarm, train alerts or office nudges");
  const noMorning = fakeHub({ morning: false, officeToday: true, early: true });
  assert.equal((await make(noMorning.ask, early)({ when: "tomorrow", off: true }, signal)).say, "Tuesday's a day off: no train alerts or office nudges.");
});
