import assert from "node:assert/strict";
import { test } from "node:test";
import { createDayOff, dayOffDoes, dayOffFailedSay, dayOffNothingSay, dayOffOfficeBackFailedSay, dayOffOfficeFailedSay, dayOffSay, dayOffUndoWords, dayOffWordIn, dayOffWords, noDayOffSay } from "./day-off.js";

type Call = { path: string; method: string; body: unknown };

function fakeHub(parts: { morning?: boolean; office?: boolean; dayOff?: boolean; offTomorrow?: boolean; officeToday?: boolean; officeTomorrow?: boolean; changed?: boolean; fail?: string } = {}) {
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
      return { status: 200, fields: { changed: parts.changed ?? true, day: "2026-12-08", view: {} } };
    }
    if (parts.office === false) return { status: 404, fields: { error: "Office days are switched off" } };
    if (method === "GET") return { status: 200, fields: { today: { day: "2026-12-08", office: parts.officeToday ?? true, oneOff: false }, tomorrow: { day: "2026-12-09", office: parts.officeTomorrow ?? false, oneOff: false } } };
    return { status: 200, fields: { changed: true } };
  };
  return { calls, offs, ask };
}

const signal = new AbortController().signal;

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
  assert.equal(dayOffDoes({ when: "tomorrow", off: true }), "make tomorrow a day off: no morning alarm, train alerts or office nudges");
  assert.equal(dayOffDoes({ when: "today", off: false }), "call off today's day off");
  assert.equal(dayOffDoes({ when: null, off: false }), "call off your day off");
});

test("what he says names only the parts the hub has on", () => {
  assert.equal(dayOffSay("today", true, { morning: true, office: true }, true), "Got it, today's a day off: no morning alarm and no train alerts or office nudges.");
  assert.equal(dayOffSay("tomorrow", true, { morning: true, office: false }, true), "Got it, tomorrow's a day off: no morning alarm.");
  assert.equal(dayOffSay("tomorrow", true, { morning: false, office: true }, true), "Got it, tomorrow's a day off: no train alerts or office nudges.");
  assert.equal(dayOffSay("today", true, { morning: true, office: true }, false), "Today's already a day off.");
  assert.equal(dayOffSay("today", false, { morning: true, office: true }, true), "Okay, today isn't a day off any more. The morning's back on.");
  assert.equal(dayOffSay("tomorrow", false, { morning: false, office: true }, false), "Tomorrow wasn't a day off.");
});

test("a day off turns off that day's morning and makes an office day a home day; calling it off puts back only what it changed", async () => {
  const hub = fakeHub({ officeToday: true });
  const act = createDayOff("token-1", "http://hub", hub.ask);
  assert.deepEqual(await act({ when: "today", off: true }, signal), { say: "Got it, today's a day off: no morning alarm and no train alerts or office nudges." });
  assert.deepEqual(hub.calls.filter((call) => call.method === "POST"), [{ path: "/morning/off", method: "POST", body: { when: "today", off: true } }, { path: "/office-days/one-off", method: "POST", body: { when: "today", office: false } }]);
  hub.calls.length = 0;
  await act({ when: "today", off: false }, signal);
  assert.deepEqual(hub.calls.filter((call) => call.method === "POST"), [{ path: "/morning/off", method: "POST", body: { when: "today", off: false } }, { path: "/office-days/one-off", method: "POST", body: { when: "today", office: true } }]);
  const home = fakeHub({ officeTomorrow: false });
  const other = createDayOff("token-1", "http://hub", home.ask);
  await other({ when: "tomorrow", off: true }, signal);
  await other({ when: "tomorrow", off: false }, signal);
  assert.equal(home.calls.some((call) => call.path === "/office-days/one-off"), false, "a day that was already a home day is left alone both ways");
});

test("calling off with no day says which one it finds, today first, or that none is set", async () => {
  const hub = fakeHub({ dayOff: true, offTomorrow: true });
  await createDayOff("token-1", "http://hub", hub.ask)({ when: null, off: false }, signal);
  assert.deepEqual(hub.offs, ["today false"]);
  const later = fakeHub({ offTomorrow: true });
  await createDayOff("token-1", "http://hub", later.ask)({ when: null, off: false }, signal);
  assert.deepEqual(later.offs, ["tomorrow false"]);
  const none = fakeHub({});
  assert.equal((await createDayOff("token-1", "http://hub", none.ask)({ when: null, off: false }, signal)).say, noDayOffSay);
  assert.deepEqual(none.offs, []);
});

test("with only one part on in the hub, the other is skipped; with neither, he says there's nothing to turn off; a failure says so with the hub's words", async () => {
  const noMorning = fakeHub({ morning: false });
  assert.equal((await createDayOff("token-1", "http://hub", noMorning.ask)({ when: "today", off: true }, signal)).say, "Got it, today's a day off: no train alerts or office nudges.");
  const noOffice = fakeHub({ office: false });
  assert.equal((await createDayOff("token-1", "http://hub", noOffice.ask)({ when: "today", off: true }, signal)).say, "Got it, today's a day off: no morning alarm.");
  const neither = fakeHub({ morning: false, office: false });
  const nothing = await createDayOff("token-1", "http://hub", neither.ask)({ when: "today", off: true }, signal);
  assert.deepEqual(nothing, { say: dayOffNothingSay, note: "set MORNING=on with MORNING_AT, or OFFICE_DAYS, in api/.env for a day off to change anything" });
  const broken = fakeHub({ fail: "/morning/off" });
  assert.deepEqual(await createDayOff("token-1", "http://hub", broken.ask)({ when: "today", off: true }, signal), { say: dayOffFailedSay, note: "the hub's morning said: It broke" });
  const thrown = await createDayOff("token-1", "http://hub", async () => Promise.reject(new Error("connect ECONNREFUSED")))({ when: "today", off: true }, signal);
  assert.deepEqual(thrown, { say: dayOffFailedSay, note: "couldn't reach the hub: connect ECONNREFUSED" });
});

test("with the hub's morning off, calling off with no day finds the office day he made a home day, and puts it back", async () => {
  const hub = fakeHub({ morning: false, officeToday: true });
  const act = createDayOff("token-1", "http://hub", hub.ask);
  await act({ when: "today", off: true }, signal);
  hub.calls.length = 0;
  assert.deepEqual(await act({ when: null, off: false }, signal), { say: "Okay, today isn't a day off any more." });
  assert.deepEqual(hub.calls.filter((call) => call.method === "POST" && call.path === "/office-days/one-off"), [{ path: "/office-days/one-off", method: "POST", body: { when: "today", office: true } }]);
  assert.equal((await act({ when: null, off: false }, signal)).say, noDayOffSay, "once it's back, there's none to find");
});

test("when the morning changed but the office days then fail, he says what was done and what wasn't, not that it all failed", async () => {
  const parts: Parameters<typeof fakeHub>[0] = { officeToday: true, fail: "/office-days/one-off" };
  const hub = fakeHub(parts);
  const act = createDayOff("token-1", "http://hub", hub.ask);
  assert.deepEqual(await act({ when: "today", off: true }, signal), { say: `Got it, today's a day off: no morning alarm. ${dayOffOfficeFailedSay}`, note: "the hub's office days said: It broke" });
  const fine = { officeToday: true } as Parameters<typeof fakeHub>[0] & object;
  const back = fakeHub(fine);
  const again = createDayOff("token-1", "http://hub", back.ask);
  await again({ when: "today", off: true }, signal);
  fine.fail = "/office-days/one-off";
  assert.deepEqual(await again({ when: "today", off: false }, signal), { say: `Okay, today isn't a day off any more. The morning's back on. ${dayOffOfficeBackFailedSay}`, note: "the hub's office days said: It broke" });
  const unchanged = fakeHub({ officeToday: true, changed: false, fail: "/office-days/one-off" });
  assert.deepEqual(await createDayOff("token-1", "http://hub", unchanged.ask)({ when: "today", off: true }, signal), { say: dayOffFailedSay, note: "the hub's office days said: It broke" });
});
