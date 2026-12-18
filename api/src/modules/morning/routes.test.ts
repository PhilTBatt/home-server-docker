import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { Features } from "../../config.js";
import { createMorning, notSpeakingTime, notWakingTime, type Morning } from "./morning.js";
import { bodyLimit, dayOffNotSaved, morning, morningByWrong, morningOff, morningOffWrong } from "./routes.js";

const allOn: Features = { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true };

function setup(at = "06:50") {
  const clock = { now: new Date(`2026-11-30T${at}:00.000Z`) };
  const saves: unknown[] = [];
  const kept = createMorning({ settings: { at: 6 * 60 + 45, days: ["mon", "tue", "wed", "thu", "fri"] }, store: { load: async () => "missing", save: async (day) => void saves.push(day) } });
  return { clock, saves, kept, app: buildApp(kept, allOn, () => clock.now) };
}

function buildApp(kept: Morning | undefined, features: Features = allOn, now?: () => Date) {
  const app = Fastify();
  app.register(morning, { prefix: "/morning", features, morning: kept, now });
  return app;
}

test("every route is a 404 that says so while MORNING is off", async () => {
  const { kept, saves } = setup();
  for (const app of [buildApp(kept, { ...allOn, morning: false }), buildApp(undefined)]) {
    for (const [method, url] of [["GET", "/morning"], ["POST", "/morning/up"], ["POST", "/morning/snooze"], ["POST", "/morning/off"]] as const) {
      const response = await app.inject({ method, url, payload: method === "POST" ? (url === "/morning/off" ? { when: "today", off: true } : { by: "phone" }) : undefined });
      assert.deepEqual([response.statusCode, response.json()], [404, morningOff], url);
    }
  }
  assert.deepEqual(saves, []);
});

test("the morning says where it's got to, and is never kept by a browser", async () => {
  const { app } = setup();
  const response = await app.inject({ method: "GET", url: "/morning" });
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["cache-control"], "no-store");
  assert.deepEqual(response.json(), { phase: "speaking", day: "2026-11-30", at: "06:45", speakSlot: 2, upAt: null, by: null, snoozedUntil: null });
});

test("I'm up and five more minutes take who said it, phone or voice, and answer with the morning as it now is", async () => {
  const { app, clock } = setup();
  const snoozed = await app.inject({ method: "POST", url: "/morning/snooze", payload: { by: "voice" } });
  assert.deepEqual([snoozed.statusCode, snoozed.json().phase, snoozed.json().snoozedUntil], [200, "snoozed", "2026-11-30T06:55:00.000Z"]);
  clock.now = new Date("2026-11-30T06:52:00.000Z");
  const up = await app.inject({ method: "POST", url: "/morning/up", payload: { by: "phone" } });
  assert.deepEqual([up.statusCode, up.json().phase, up.json().by, up.json().upAt], [200, "up", "phone", "2026-11-30T06:52:00.000Z"]);
});

test("outside the times they work, they're refused with a reason", async () => {
  const early = setup("04:20").app;
  assert.deepEqual((await early.inject({ method: "POST", url: "/morning/up", payload: { by: "phone" } })).json(), { error: notWakingTime });
  const brightening = setup("06:35").app;
  const response = await brightening.inject({ method: "POST", url: "/morning/snooze", payload: { by: "phone" } });
  assert.deepEqual([response.statusCode, response.json()], [409, { error: notSpeakingTime }]);
});

test("the body must be exactly a JSON object with by, phone or voice, and small", async () => {
  const { app, saves } = setup();
  for (const payload of [{}, { by: "words" }, { by: "PHONE" }, { by: "phone", extra: 1 }, [], { by: ["phone"] }, { by: null }]) {
    for (const url of ["/morning/up", "/morning/snooze"]) {
      const response = await app.inject({ method: "POST", url, payload: payload as object });
      assert.deepEqual([response.statusCode, response.json()], [400, morningByWrong], `${url} ${JSON.stringify(payload)}`);
    }
  }
  assert.equal((await app.inject({ method: "POST", url: "/morning/up" })).statusCode, 400);
  assert.deepEqual((await app.inject({ method: "POST", url: "/morning/up", headers: { "content-type": "application/json" }, payload: '"phone"' })).json(), morningByWrong);
  assert.equal((await app.inject({ method: "POST", url: "/morning/up", headers: { "content-type": "application/json" }, payload: JSON.stringify({ by: "phone", pad: "x".repeat(bodyLimit) }) })).statusCode, 413);
  assert.deepEqual(saves, []);
});

test("with the nightly tests on, GET /morning and the I'm up and five more minutes answers carry them as nightly; without, nothing is added", async () => {
  const clock = { now: new Date("2026-11-30T06:50:00.000Z") };
  const kept = createMorning({ settings: { at: 6 * 60 + 45, days: ["mon", "tue", "wed", "thu", "fri"] }, store: { load: async () => "missing", save: async () => {} } });
  const nightly = { at: "04:00", day: "2026-11-30", fresh: true, state: "passed" as const, endedAt: "2026-11-30T04:10:30Z", failed: [], timedOut: false, missed: null };
  const asked: string[] = [];
  const app = Fastify();
  app.register(morning, { prefix: "/morning", features: allOn, morning: kept, nightly: (at) => (asked.push(at.toISOString()), nightly), now: () => clock.now });
  const got = await app.inject({ method: "GET", url: "/morning" });
  assert.deepEqual([got.json().phase, got.json().nightly], ["speaking", nightly]);
  const snoozed = await app.inject({ method: "POST", url: "/morning/snooze", payload: { by: "phone" } });
  assert.deepEqual([snoozed.json().phase, snoozed.json().nightly], ["snoozed", nightly]);
  const up = await app.inject({ method: "POST", url: "/morning/up", payload: { by: "phone" } });
  assert.deepEqual([up.json().phase, up.json().nightly], ["up", nightly]);
  assert.deepEqual(asked, Array(3).fill("2026-11-30T06:50:00.000Z"));
  const plain = buildApp(createMorning({ settings: { at: 6 * 60 + 45, days: ["mon"] }, store: { load: async () => "missing", save: async () => {} } }), allOn, () => clock.now);
  assert.ok(!("nightly" in (await plain.inject({ method: "GET", url: "/morning" })).json()));
});

test("a day off today skips the morning, says so, is saved, and can be called off again; asking twice changes nothing", async () => {
  const { app, saves } = setup();
  const set = await app.inject({ method: "POST", url: "/morning/off", payload: { when: "today", off: true } });
  assert.equal(set.statusCode, 200);
  assert.deepEqual(set.json(), { changed: true, day: "2026-11-30", view: { phase: "skipped", day: "2026-11-30", at: "06:45", speakSlot: null, upAt: null, by: null, snoozedUntil: null, dayOff: true } });
  assert.deepEqual(saves.at(-1), { day: "2026-11-30", upAt: null, by: null, snoozedUntil: null, off: ["2026-11-30"] });
  const again = await app.inject({ method: "POST", url: "/morning/off", payload: { when: "today", off: true } });
  assert.equal(again.json().changed, false);
  assert.equal(saves.length, 1, "nothing saved when nothing changed");
  const up = await app.inject({ method: "POST", url: "/morning/up", payload: { by: "voice" } });
  assert.equal(up.statusCode, 409, "nothing to stop on a day off");
  const back = await app.inject({ method: "POST", url: "/morning/off", payload: { when: "today", off: false } });
  assert.deepEqual([back.json().changed, back.json().view.phase, "dayOff" in back.json().view], [true, "speaking", false]);
  assert.deepEqual(saves.at(-1), { day: "2026-11-30", upAt: null, by: null, snoozedUntil: null });
});

test("a day off tomorrow shows on today's morning as offTomorrow, then skips tomorrow's, and is gone the day after", async () => {
  const { app, clock } = setup("20:00");
  const set = await app.inject({ method: "POST", url: "/morning/off", payload: { when: "tomorrow", off: true } });
  assert.deepEqual([set.json().changed, set.json().day, set.json().view.offTomorrow, set.json().view.phase], [true, "2026-12-01", true, "over"]);
  clock.now = new Date("2026-12-01T06:50:00.000Z");
  const next = await app.inject({ method: "GET", url: "/morning" });
  assert.deepEqual([next.json().phase, next.json().dayOff, next.json().offTomorrow], ["skipped", true, undefined]);
  clock.now = new Date("2026-12-02T06:50:00.000Z");
  const after = await app.inject({ method: "GET", url: "/morning" });
  assert.deepEqual([after.json().phase, after.json().dayOff], ["speaking", undefined]);
});

test("a day off needs when, today or tomorrow, and off, true or false, and nothing else", async () => {
  const { app, saves } = setup();
  for (const payload of [{}, { when: "today" }, { off: true }, { when: "monday", off: true }, { when: "today", off: "yes" }, { when: "today", off: true, by: "phone" }, []]) {
    const response = await app.inject({ method: "POST", url: "/morning/off", payload: payload as object });
    assert.deepEqual([response.statusCode, response.json()], [400, morningOffWrong], JSON.stringify(payload));
  }
  assert.deepEqual(saves, []);
});

test("a day off that couldn't be saved is a 500 that says so", async () => {
  const kept = createMorning({ settings: { at: 405, days: ["mon"] }, store: { load: async () => "missing", save: async () => Promise.reject(new Error("disk full")) } });
  await kept.load(new Date("2026-11-30T05:00:00.000Z"));
  const app = Fastify();
  app.register(morning, { prefix: "/morning", features: allOn, morning: kept, now: () => new Date("2026-11-30T05:00:00.000Z") });
  const reply = await app.inject({ method: "POST", url: "/morning/off", payload: { when: "today", off: true } });
  assert.deepEqual([reply.statusCode, reply.json()], [500, dayOffNotSaved]);
  assert.equal((await app.inject({ method: "GET", url: "/morning" })).json().dayOff, undefined);
});

test("a day off tomorrow, as Phil says it between midnight and 4am, turns off the alarm he's about to wake to, and the answer says which day that is", async () => {
  const { app, clock } = setup();
  clock.now = new Date("2026-12-01T00:40:00.000Z");
  const said = await app.inject({ method: "POST", url: "/morning/off", payload: { when: "tomorrow", off: true, said: true } });
  assert.deepEqual([said.json().changed, said.json().day, said.json().view.phase, said.json().view.dayOff], [true, "2026-12-01", "skipped", true]);
  const undone = await app.inject({ method: "POST", url: "/morning/off", payload: { when: "tomorrow", off: false, said: true } });
  assert.deepEqual([undone.json().changed, undone.json().day], [true, "2026-12-01"]);
  clock.now = new Date("2026-12-01T04:00:00.000Z");
  const later = await app.inject({ method: "POST", url: "/morning/off", payload: { when: "tomorrow", off: true, said: true } });
  assert.deepEqual([later.json().day, later.json().view.offTomorrow], ["2026-12-02", true]);
  assert.equal((await app.inject({ method: "POST", url: "/morning/off", payload: { when: "tomorrow", off: true, said: "yes" } })).statusCode, 400);
});
