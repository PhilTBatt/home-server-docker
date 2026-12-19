import { failed, hubErrorWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { dayNamed, officeDoes, saidDay, officeFailedSay, officeOffNote, officeSay, officeToday, officeWordIn, onOfficeDays, setOfficeDay } from "./office-days.js";

async function standIn(answer: (request: IncomingMessage, body: string) => { status: number; body: unknown }) {
  const seen: { method: string; url: string; body: string; auth: string }[] = [];
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      seen.push({ method: request.method ?? "", url: request.url ?? "", body, auth: request.headers.authorization ?? "" });
      const reply = answer(request, body);
      response.writeHead(reply.status, { "content-type": "application/json" });
      response.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

const signal = new AbortController().signal;

test("the words for going in and working from home, today or tomorrow, are caught, with Jarvis's name or fillers around them", () => {
  assert.deepEqual(officeWordIn("I'm going in tomorrow."), { when: "tomorrow", office: true });
  assert.deepEqual(officeWordIn("Hey Jarvis, I'm going into the office tomorrow"), { when: "tomorrow", office: true });
  assert.deepEqual(officeWordIn("I\u2019m working from home tomorrow"), { when: "tomorrow", office: false });
  assert.deepEqual(officeWordIn("Jarvis I'm not going in today please"), { when: "today", office: false });
  assert.deepEqual(officeWordIn("Right. I'm WFH tomorrow."), { when: "tomorrow", office: false }, "as the last sentence");
});

test("questions, other days and anything else aren't caught, so they go to Claude", () => {
  for (const said of ["Am I going in tomorrow?", "I'm going in on Friday", "I'm going in", "I'm going in tomorrow, what's the weather?", "I'm going in tomorrow. What time's my train?", "Tell me if I'm going in tomorrow", "I'm going out tomorrow"]) assert.equal(officeWordIn(said), null, said);
});

test("what he hears says what changed, or that it already was", () => {
  assert.equal(officeSay("Wednesday", true, true, true), "Wednesday is an office day. Your trains will be watched.");
  assert.equal(officeSay("Wednesday", true, true, false), "Wednesday is an office day.");
  assert.equal(officeSay("Friday", false, true), "Friday is a home day. No trains.");
  assert.equal(officeSay("Wednesday", true, false), "Wednesday's already an office day.");
  assert.equal(officeSay("Friday", false, false), "Friday's already a home day.");
});

test("a change posts when and office to the hub with its token, and the hub's answer picks the words", async () => {
  let trains = true;
  const hub = await standIn(() => ({ status: 200, body: { changed: true, trains, day: { day: "2026-12-02", weekday: "wed", office: true, oneOff: true }, view: {} } }));
  try {
    assert.deepEqual(await setOfficeDay("hub-token", { when: "tomorrow", office: true }, signal, hub.url), { say: "Wednesday is an office day. Your trains will be watched." });
    assert.deepEqual(hub.seen, [{ method: "POST", url: "/office-days/one-off", body: '{"when":"tomorrow","office":true,"said":true}', auth: "Bearer hub-token" }]);
    trains = false;
    assert.deepEqual(await setOfficeDay("hub-token", { when: "tomorrow", office: true }, signal, hub.url), { say: "Wednesday is an office day." }, "a day outside TRAIN_ALERT_DAYS, or train alerts off, promises no watching");
  } finally {
    await hub.close();
  }
});

test("office days off at the hub, another refusal, no hub and no token each fail in plain words", async () => {
  const off = await standIn(() => ({ status: 404, body: { error: "Office days are switched off" } }));
  const broken = await standIn(() => ({ status: 500, body: { error: "Couldn't save the one-off day" } }));
  try {
    assert.deepEqual(await setOfficeDay("t", { when: "tomorrow", office: true }, signal, off.url), { say: failed(officeFailedSay, offInHubWhy), note: officeOffNote });
    assert.deepEqual(await setOfficeDay("t", { when: "tomorrow", office: true }, signal, broken.url), { say: failed(officeFailedSay, hubErrorWhy), note: "the hub said: Couldn't save the one-off day" });
  } finally {
    await off.close();
    await broken.close();
  }
  assert.equal((await setOfficeDay("t", { when: "today", office: true }, signal, "http://127.0.0.1:1")).say, failed(officeFailedSay, hubSilentWhy));
  assert.equal((await setOfficeDay(null, { when: "today", office: true }, signal)).say, failed(officeFailedSay, hubToolsOffWhy));
});

test("the morning's first train is left out on a home day, and said as before on an office day or when the hub can't say", async () => {
  let office: unknown = false;
  const hub = await standIn(() => (office === "off" ? { status: 404, body: { error: "Office days are switched off" } } : { status: 200, body: { today: { office } } }));
  try {
    const train = async () => "Your 07:14 is on time.";
    const first = onOfficeDays("t", train, hub.url);
    assert.equal(await first(signal), null);
    office = true;
    assert.equal(await first(signal), "Your 07:14 is on time.");
    office = "off";
    assert.equal(await first(signal), "Your 07:14 is on time.");
    assert.equal(await officeToday("t", signal, hub.url), null);
  } finally {
    await hub.close();
  }
});

test("the day is named by London's clock, and tomorrow before 4am is the morning coming", () => {
  const at = (iso: string) => new Date(iso);
  assert.deepEqual(saidDay("tomorrow", at("2026-12-18T00:30:00Z")), { when: "today", name: "Friday" });
  assert.deepEqual(saidDay("tomorrow", at("2026-12-18T03:59:59Z")), { when: "today", name: "Friday" });
  assert.deepEqual(saidDay("tomorrow", at("2026-12-18T04:00:00Z")), { when: "tomorrow", name: "Saturday" });
  assert.deepEqual(saidDay("tomorrow", at("2026-12-18T23:59:00Z")), { when: "tomorrow", name: "Saturday" });
  assert.deepEqual(saidDay("today", at("2026-12-18T00:30:00Z")), { when: "today", name: "Friday" });
  assert.deepEqual(saidDay("tomorrow", at("2026-07-01T23:30:00Z")), { when: "today", name: "Thursday" }, "half past midnight in summer");
  assert.deepEqual(saidDay("tomorrow", at("2026-12-31T12:00:00Z")), { when: "tomorrow", name: "Friday" }, "over the year's end");
  assert.equal(dayNamed("2026-12-18", "then"), "Friday");
  for (const odd of [undefined, null, 5, "tomorrow", "2026-12-18T00:00"]) assert.equal(dayNamed(odd, "then"), "then");
  assert.equal(officeDoes({ when: "tomorrow", office: false }, at("2026-12-18T01:00:00Z")), "make Friday a home day");
  assert.equal(officeDoes({ when: "tomorrow", office: true }, at("2026-12-18T09:00:00Z")), "make Saturday an office day");
});
