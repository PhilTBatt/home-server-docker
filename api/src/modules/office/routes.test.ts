import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { createOfficeDays, type OfficeDays, type OneOff } from "./days.js";
import { bodyLimit, notSaved, officeOff, officeRoutes, oneOffWrong } from "./routes.js";

function setup(save: (oneOffs: OneOff[]) => Promise<void> = async () => {}) {
  const clock = { now: new Date("2026-12-01T07:00:00.000Z") };
  const office = createOfficeDays({ settings: { days: ["tue", "thu"] }, store: { load: async () => "missing", save } });
  return { clock, office, app: buildApp(office, () => clock.now) };
}

function buildApp(office: OfficeDays | undefined, now?: () => Date, trainDays?: string[]) {
  const app = Fastify();
  app.register(officeRoutes, { prefix: "/office-days", office, now, trainDays });
  return app;
}

test("both routes are a 404 that says so while OFFICE_DAYS is empty", async () => {
  const app = buildApp(undefined);
  for (const [method, url] of [["GET", "/office-days"], ["POST", "/office-days/one-off"]] as const) {
    const response = await app.inject({ method, url, payload: method === "POST" ? { when: "tomorrow", office: true } : undefined });
    assert.deepEqual([response.statusCode, response.json()], [404, officeOff], url);
  }
});

test("GET says today's and tomorrow's days, and is never kept by a browser", async () => {
  const { app } = setup();
  const response = await app.inject({ method: "GET", url: "/office-days" });
  assert.equal(response.headers["cache-control"], "no-store");
  assert.deepEqual(response.json(), { days: ["tue", "thu"], today: { day: "2026-12-01", weekday: "tue", office: true, oneOff: false }, tomorrow: { day: "2026-12-02", weekday: "wed", office: false, oneOff: false }, oneOffs: [] });
});

test("POST /one-off adds or drops a day and answers with what it is now", async () => {
  const { app } = setup();
  const going = await app.inject({ method: "POST", url: "/office-days/one-off", payload: { when: "tomorrow", office: true } });
  assert.deepEqual([going.statusCode, going.json().changed, going.json().day], [200, true, { day: "2026-12-02", weekday: "wed", office: true, oneOff: true }]);
  assert.deepEqual(going.json().view.oneOffs, [{ day: "2026-12-02", office: true }]);
  const home = await app.inject({ method: "POST", url: "/office-days/one-off", payload: { when: "today", office: false } });
  assert.deepEqual([home.json().changed, home.json().view.today.office], [true, false]);
});

test("the body must be exactly when and office, and small", async () => {
  const { app } = setup();
  for (const payload of [{}, { when: "monday", office: true }, { when: "tomorrow", office: "yes" }, { when: "tomorrow", office: true, by: "voice" }, [], ["tomorrow"]]) {
    const response = await app.inject({ method: "POST", url: "/office-days/one-off", payload: payload as object });
    assert.deepEqual([response.statusCode, response.json()], [400, oneOffWrong], JSON.stringify(payload));
  }
  const big = await app.inject({ method: "POST", url: "/office-days/one-off", headers: { "content-type": "application/json" }, payload: JSON.stringify({ when: "tomorrow", office: true, pad: "x".repeat(bodyLimit) }) });
  assert.equal(big.statusCode, 413);
});

test("a day that can't be saved is a 500 in plain words", async () => {
  const { app } = setup(async () => Promise.reject(new Error("disk full")));
  const response = await app.inject({ method: "POST", url: "/office-days/one-off", payload: { when: "tomorrow", office: true } });
  assert.deepEqual([response.statusCode, response.json()], [500, notSaved]);
});

test("POST /one-off says whether the train alerts run that day: only when it's an office day in TRAIN_ALERT_DAYS with the alerts on", async () => {
  const clock = { now: new Date("2026-12-01T07:00:00.000Z") };
  const make = (trainDays?: string[]) => buildApp(createOfficeDays({ settings: { days: ["tue", "thu"] }, store: { load: async () => "missing", save: async () => {} } }), () => clock.now, trainDays);
  const ask = async (app: ReturnType<typeof buildApp>, office: boolean) => (await app.inject({ method: "POST", url: "/office-days/one-off", payload: { when: "tomorrow", office } })).json().trains;
  assert.equal(await ask(make(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]), true), true);
  assert.equal(await ask(make(["tue", "thu"]), true), false);
  assert.equal(await ask(make(undefined), true), false);
  assert.equal(await ask(make(["wed"]), false), false);
});

test("tomorrow, as Phil says it between midnight and 4am in London, is the day he's about to wake up to; from 4am, and from a button, it's the next one", async () => {
  const { app, clock } = setup();
  const set = async (at: string, payload: object) => {
    clock.now = new Date(at);
    const response = await app.inject({ method: "POST", url: "/office-days/one-off", payload });
    return [response.statusCode, response.json().day?.day, response.json().day?.weekday];
  };
  assert.deepEqual(await set("2026-12-01T00:30:00.000Z", { when: "tomorrow", office: false, said: true }), [200, "2026-12-01", "tue"]);
  assert.deepEqual(await set("2026-12-01T03:59:00.000Z", { when: "tomorrow", office: false, said: true }), [200, "2026-12-01", "tue"]);
  assert.deepEqual(await set("2026-12-01T04:00:00.000Z", { when: "tomorrow", office: true, said: true }), [200, "2026-12-02", "wed"]);
  assert.deepEqual(await set("2026-12-01T23:59:00.000Z", { when: "tomorrow", office: true, said: true }), [200, "2026-12-02", "wed"]);
  assert.deepEqual(await set("2026-12-01T00:30:00.000Z", { when: "today", office: false, said: true }), [200, "2026-12-01", "tue"]);
  assert.deepEqual(await set("2026-12-01T00:30:00.000Z", { when: "tomorrow", office: true }), [200, "2026-12-02", "wed"], "the phone's button names the day it changes");
  assert.deepEqual(await set("2026-07-01T23:30:00.000Z", { when: "tomorrow", office: false, said: true }), [200, "2026-07-02", "thu"], "half past midnight in summer");
  assert.deepEqual((await set("2026-12-01T00:30:00.000Z", { when: "tomorrow", office: true, said: false }))[0], 400);
});
