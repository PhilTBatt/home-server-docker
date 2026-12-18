import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { createEventFeed, type EventStore, type HubEvent } from "../events/feed.js";
import { modeNames } from "../modes/modes.js";
import { createJarvisDesk } from "../wall/jarvis.js";
import { blinkEffect, createLights, flashBody, flashColours, lightsDesk, lightsSink, lookBody, looks, partyBody, partyBri, rainbowEffect, restMs, solidEffect, statePath, backMostTries, backRetryMs, type Later, type WledBody } from "./lights.js";
import { readWledUrl } from "./settings.js";

type Got = { method: string; path: string; type: string; body: WledBody };

async function standIn(status = 200): Promise<{ url: string; got: Got[]; server: Server }> {
  const got: Got[] = [];
  const server = createServer((request, response) => {
    const parts: Buffer[] = [];
    request.on("data", (part: Buffer) => parts.push(part));
    request.on("end", () => {
      got.push({ method: request.method ?? "", path: request.url ?? "", type: request.headers["content-type"] ?? "", body: JSON.parse(Buffer.concat(parts).toString("utf8")) as WledBody });
      response.writeHead(status, { "content-type": "application/json" });
      response.end(status === 200 ? '{"success":true}' : '{"error":9}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, got, server };
}

function manualLater() {
  const waiting: { run: () => void; ms: number; live: boolean }[] = [];
  const later: Later = (run, ms) => {
    const one = { run, ms, live: true };
    waiting.push(one);
    return () => {
      one.live = false;
    };
  };
  const fire = () => {
    for (const one of waiting.splice(0)) if (one.live) one.run();
  };
  return { later, waiting, fire };
}

function memoryStore(): EventStore {
  return { load: async () => "missing", append: async () => undefined, prune: async () => 0 };
}

test("each mode's look is the wall's mode colour, bedtime dim and away off", () => {
  assert.deepEqual(lookBody("normal"), { on: true, bri: 128, tt: 20, seg: [{ id: 0, col: [[0x5f, 0xd4, 0xf4]], fx: solidEffect }] });
  assert.deepEqual(lookBody("gaming").seg?.[0].col, [[0xff, 0x9f, 0x5a]]);
  assert.deepEqual(lookBody("coding").seg?.[0].col, [[0xf5, 0xd5, 0x47]]);
  assert.deepEqual(lookBody("guest").seg?.[0].col, [[0x5e, 0xe3, 0xb0]]);
  assert.deepEqual(lookBody("bedtime"), { on: true, bri: 16, tt: 20, seg: [{ id: 0, col: [[0x8f, 0xa8, 0xff]], fx: solidEffect }] });
  assert.deepEqual(lookBody("away"), { on: false, tt: 20 });
  for (const mode of modeNames) {
    const look = looks[mode];
    assert.ok(look.bri >= 1 && look.bri <= 255);
    for (const part of look.colour) assert.ok(Number.isInteger(part) && part >= 0 && part <= 255);
  }
});

test("a flash blinks the strip in its colour, softer at bedtime", () => {
  assert.deepEqual(flashBody("timer", "normal"), { on: true, bri: 255, tt: 0, seg: [{ id: 0, col: [flashColours.timer, [0, 0, 0]], fx: blinkEffect, sx: 200, ix: 128 }] });
  assert.equal(flashBody("needs", "bedtime").bri, 64);
  assert.deepEqual(flashBody("needs", "gaming").seg?.[0].col[0], flashColours.needs);
});

test("WLED_URL is plain http to a private IPv4 address and nothing else", () => {
  assert.equal(readWledUrl("http://192.168.1.40"), "http://192.168.1.40");
  assert.equal(readWledUrl("http://192.168.1.40/"), "http://192.168.1.40");
  assert.equal(readWledUrl("http://10.0.0.7:8080"), "http://10.0.0.7:8080");
  assert.equal(readWledUrl("http://172.20.1.2"), "http://172.20.1.2");
  for (const bad of ["https://192.168.1.40", "http://8.8.8.8", "http://wled.home", "http://127.0.0.1", "http://192.168.1.40/json/state", "http://user:pw@192.168.1.40", "http://192.168.1.40?x=1", "http://192.168.1.40#a", "192.168.1.40", "http://192.168.1.400", "http://172.32.0.1", ""]) {
    assert.equal(readWledUrl(bad), null, bad);
  }
});

test("a mode change posts its look to the stand-in WLED's JSON API", async () => {
  const wled = await standIn();
  try {
    const lights = createLights({ url: wled.url });
    lights.mode("gaming");
    await lights.settled();
    assert.equal(wled.got.length, 1);
    assert.deepEqual(wled.got[0], { method: "POST", path: statePath, type: "application/json", body: lookBody("gaming") });
  } finally {
    wled.server.close();
  }
});

test("changes made while one is being sent go as the latest only", async () => {
  const wled = await standIn();
  try {
    const lights = createLights({ url: wled.url });
    lights.mode("gaming");
    lights.mode("coding");
    lights.mode("bedtime");
    lights.mode("guest");
    await lights.settled();
    assert.deepEqual(wled.got.map((one) => one.body), [lookBody("gaming"), lookBody("guest")]);
  } finally {
    wled.server.close();
  }
});

test("a flash goes back to the mode's look after it, and not twice within the rest", async () => {
  const wled = await standIn();
  const clock = manualLater();
  let now = 1_000_000;
  try {
    const lights = createLights({ url: wled.url, later: clock.later, now: () => now });
    lights.mode("coding");
    await lights.settled();
    assert.equal(lights.flash("timer", false), true);
    await lights.settled();
    assert.equal(clock.waiting.length, 1);
    now += 1000;
    assert.equal(lights.flash("needs", false), false, "resting");
    clock.fire();
    await lights.settled();
    assert.deepEqual(wled.got.map((one) => one.body), [lookBody("coding"), flashBody("timer", "coding"), lookBody("coding", 0)]);
    now += restMs;
    assert.equal(lights.flash("needs", false), true);
    await lights.settled();
    assert.deepEqual(wled.got.at(-1)?.body, flashBody("needs", "coding"));
  } finally {
    wled.server.close();
  }
});

test("the party look is WLED's rainbow over the mode's colour, and bedtime and away keep their own look", () => {
  assert.deepEqual(partyBody("normal"), { on: true, bri: partyBri, tt: 20, seg: [{ id: 0, col: [[0x5f, 0xd4, 0xf4]], fx: rainbowEffect, sx: 96, ix: 128 }] });
  assert.deepEqual(partyBody("guest", 0).seg?.[0].col, [[0x5e, 0xe3, 0xb0]]);
  assert.equal(partyBody("guest", 0).tt, 0);
  assert.deepEqual(partyBody("bedtime"), lookBody("bedtime"));
  assert.deepEqual(partyBody("away"), lookBody("away"));
  assert.equal(rainbowEffect, 9);
});

test("a party puts the party look on, keeps it through mode switches and flashes, and its end goes back to the mode's look", async () => {
  const wled = await standIn();
  const clock = manualLater();
  const lines: unknown[] = [];
  try {
    const lights = createLights({ url: wled.url, later: clock.later, log: { info: (fields) => lines.push(fields) } });
    lights.party(true);
    await lights.settled();
    lights.party(true);
    await lights.settled();
    lights.mode("gaming");
    await lights.settled();
    assert.equal(lights.flash("timer", false, 0), true);
    await lights.settled();
    clock.fire();
    await lights.settled();
    lights.mode("away");
    await lights.settled();
    lights.mode("guest");
    await lights.settled();
    lights.party(false);
    await lights.settled();
    lights.party(false);
    await lights.settled();
    assert.deepEqual(wled.got.map((one) => one.body), [partyBody("normal"), partyBody("gaming"), flashBody("timer", "gaming"), partyBody("gaming", 0), lookBody("away"), partyBody("guest"), lookBody("guest")]);
    assert.deepEqual(lines.map((one) => (one as { wled: { step: string } }).wled.step), ["party", "party", "flash", "back", "party", "party", "look"]);
  } finally {
    wled.server.close();
  }
});

test("a mode change during a flash ends it with the new look, and the old way back never comes", async () => {
  const wled = await standIn();
  const clock = manualLater();
  try {
    const lights = createLights({ url: wled.url, later: clock.later });
    lights.flash("timer", false, 0);
    await lights.settled();
    lights.mode("gaming");
    clock.fire();
    await lights.settled();
    assert.deepEqual(wled.got.map((one) => one.body), [flashBody("timer", "normal"), lookBody("gaming")]);
  } finally {
    wled.server.close();
  }
});

test("away never flashes, bedtime only for what's urgent", async () => {
  const wled = await standIn();
  const clock = manualLater();
  try {
    const lights = createLights({ url: wled.url, later: clock.later });
    lights.mode("away");
    assert.equal(lights.flash("timer", true, 0), false);
    lights.mode("bedtime");
    assert.equal(lights.flash("timer", false, 0), false);
    assert.equal(lights.flash("timer", true, 0), true);
    await lights.settled();
    assert.deepEqual(wled.got.map((one) => one.body).slice(-1), [flashBody("timer", "bedtime")]);
  } finally {
    wled.server.close();
  }
});

test("a refused or unreachable WLED is logged by number only and never throws", async () => {
  const wled = await standIn(400);
  const lines: Record<string, unknown>[] = [];
  const log = { info: (fields: Record<string, unknown>) => lines.push(fields), warn: (fields: Record<string, unknown>) => lines.push(fields) };
  try {
    const lights = createLights({ url: wled.url, log });
    lights.mode("normal");
    await lights.settled();
  } finally {
    wled.server.close();
  }
  const gone = createLights({ url: wled.url, log, waitMs: 500 });
  gone.mode("gaming");
  await gone.settled();
  assert.deepEqual(lines, [{ wled: { step: "look", status: 400 } }, { wled: { step: "look", status: 0 } }]);
});

test("a redirect is never followed", async () => {
  const target = await standIn();
  const redirecting = createServer((request, response) => {
    request.resume();
    response.writeHead(307, { location: `${target.url}${statePath}` });
    response.end();
  });
  await new Promise<void>((resolve) => redirecting.listen(0, "127.0.0.1", resolve));
  const lines: Record<string, unknown>[] = [];
  try {
    const lights = createLights({ url: `http://127.0.0.1:${(redirecting.address() as AddressInfo).port}`, log: { warn: (fields) => lines.push(fields) } });
    lights.mode("gaming");
    await lights.settled();
    assert.equal(target.got.length, 0);
    assert.deepEqual(lines, [{ wled: { step: "look", status: 0 } }]);
  } finally {
    redirecting.close();
    target.server.close();
  }
});

test("the events the hub already posts drive the lights, and still reach the feed unchanged", async () => {
  const wled = await standIn();
  const clock = manualLater();
  try {
    const feed = createEventFeed({ store: memoryStore() });
    await feed.load();
    const lights = createLights({ url: wled.url, later: clock.later });
    const sink = lightsSink(feed, lights, (id) => id === "abc");
    assert.ok(sink !== undefined);
    const posted = sink.post("mode.switched", { to: "gaming", from: "normal", by: "voice" }, new Date(0)) as HubEvent;
    assert.equal(posted.kind, "mode.switched");
    await lights.settled();
    sink.post("reminder.due", { id: "def", urgent: false, late: false }, new Date(0));
    await lights.settled();
    sink.post("reminder.due", { id: "abc", urgent: false, late: false }, new Date(0));
    await lights.settled();
    sink.post("session.waiting", { name: "docker" }, new Date(restMs + 1));
    await lights.settled();
    sink.post("phone.rang", {}, new Date(restMs * 3));
    sink.post("mode.switched", { to: "nonsense", from: "normal", by: "voice" }, new Date(restMs * 3));
    await lights.settled();
    assert.deepEqual(wled.got.map((one) => one.body), [lookBody("gaming"), flashBody("timer", "gaming"), flashBody("needs", "gaming")]);
    assert.deepEqual(feed.answer(0, "owner").events.map((one) => one.kind), ["mode.switched", "reminder.due", "reminder.due", "session.waiting", "phone.rang", "mode.switched"]);
  } finally {
    wled.server.close();
  }
});

test("only a reminder set as a timer flashes, and an urgent reminder at bedtime, as before; a plain reminder, urgent or not, doesn't", async () => {
  const wled = await standIn();
  const clock = manualLater();
  try {
    const lights = createLights({ url: wled.url, later: clock.later });
    const timers = new Set(["t1", "t2"]);
    const sink = lightsSink(undefined, lights, (id) => timers.has(id));
    assert.ok(sink !== undefined);
    const due = (id: string, urgent: boolean, at: number) => sink.post("reminder.due", { id, urgent, late: false }, new Date(at));
    due("r1", false, 0);
    due("r2", true, 0);
    await lights.settled();
    assert.equal(wled.got.length, 0, "a plain reminder never flashes, urgent or not, outside bedtime");
    due("t1", false, 0);
    await lights.settled();
    assert.deepEqual(wled.got.map((one) => one.body), [flashBody("timer", "normal")]);
    lights.mode("bedtime");
    due("r3", false, restMs * 2);
    due("t2", false, restMs * 2);
    await lights.settled();
    assert.deepEqual(wled.got.map((one) => one.body).slice(1), [lookBody("bedtime")], "at bedtime a timer that isn't urgent stays dark, like a plain reminder");
    due("r4", true, restMs * 3);
    await lights.settled();
    assert.deepEqual(wled.got.map((one) => one.body).slice(1), [lookBody("bedtime"), flashBody("timer", "bedtime")], "an urgent reminder at bedtime still flashes");
    lights.mode("normal");
    await lights.settled();
    const before = wled.got.length;
    assert.equal(lightsSink(undefined, lights)?.post("reminder.due", { id: "t1", urgent: false, late: false }, new Date(restMs * 5)), null);
    await lights.settled();
    assert.equal(wled.got.length, before, "with nothing to say which reminders are timers, none is");
  } finally {
    wled.server.close();
  }
});

test("with the lights off the sink is the feed itself, or nothing", () => {
  const feed = createEventFeed({ store: memoryStore() });
  assert.equal(lightsSink(feed, undefined), feed);
  assert.equal(lightsSink(undefined, undefined), undefined);
});

test("with the feed off the lights still hear, and the sink posts nothing", async () => {
  const wled = await standIn();
  try {
    const lights = createLights({ url: wled.url });
    const sink = lightsSink(undefined, lights);
    assert.equal(sink?.post("mode.switched", { to: "coding", from: "normal", by: "typed" }), null);
    await lights.settled();
    assert.deepEqual(wled.got.map((one) => one.body), [lookBody("coding")]);
  } finally {
    wled.server.close();
  }
});

test("Jarvis starting to need a yes flashes once, even at bedtime", async () => {
  const wled = await standIn();
  const clock = manualLater();
  try {
    const lights = createLights({ url: wled.url, later: clock.later });
    lights.mode("bedtime");
    await lights.settled();
    const desk = lightsDesk(createJarvisDesk(), lights);
    const report = { muted: null, heard: null, said: null, lookUp: null };
    desk.report({ ...report, activity: "thinking" }, 0);
    desk.report({ ...report, activity: "needs" }, 1000);
    desk.report({ ...report, activity: "needs" }, restMs + 2000);
    await lights.settled();
    assert.deepEqual(wled.got.map((one) => one.body), [lookBody("bedtime"), flashBody("needs", "bedtime")]);
    assert.equal(desk.view(restMs + 2000).activity, "needs", "the desk still works as before");
  } finally {
    wled.server.close();
  }
});

test("stopped lights take no party either", async () => {
  const wled = await standIn();
  try {
    const lights = createLights({ url: wled.url });
    lights.stop();
    lights.party(true);
    await lights.settled();
    assert.equal(wled.got.length, 0);
  } finally {
    wled.server.close();
  }
});

test("stopped lights send nothing more", async () => {
  const wled = await standIn();
  try {
    const lights = createLights({ url: wled.url });
    lights.stop();
    lights.mode("gaming");
    assert.equal(lights.flash("timer", true, 0), false);
    await lights.settled();
    assert.equal(wled.got.length, 0);
  } finally {
    wled.server.close();
  }
});

test("a strip that misses the end of a flash is told again until it hears, so it never stays blinking", async () => {
  const clock = manualLater();
  const heard: WledBody[] = [];
  let down = false;
  const lights = createLights({ url: "http://192.168.50.40", later: clock.later, fetcher: (async (_url: unknown, init?: RequestInit) => {
    if (down) throw new Error("no answer");
    heard.push(JSON.parse(String(init?.body)) as WledBody);
    return new Response(null, { status: 200 });
  }) as typeof fetch });
  lights.mode("coding");
  await lights.settled();
  lights.flash("timer", false);
  await lights.settled();
  down = true;
  clock.fire();
  await lights.settled();
  assert.deepEqual(clock.waiting.map((one) => one.ms), [backRetryMs]);
  clock.fire();
  await lights.settled();
  assert.deepEqual(clock.waiting.map((one) => one.ms), [backRetryMs * 2], "a longer wait each time");
  down = false;
  clock.fire();
  await lights.settled();
  assert.deepEqual([heard.at(-1), clock.waiting.length], [lookBody("coding", 0), 0]);
});

test("it stops telling the strip after a few tries, and at once when something newer is sent", async () => {
  const clock = manualLater();
  const tries = { count: 0 };
  const lights = createLights({ url: "http://192.168.50.40", later: clock.later, now: () => 0, fetcher: (async () => {
    tries.count++;
    throw new Error("no answer");
  }) as typeof fetch });
  lights.flash("timer", false);
  await lights.settled();
  for (let i = 0; i < 20; i++) {
    clock.fire();
    await lights.settled();
  }
  assert.equal(tries.count, 2 + backMostTries, "the flash, its end, and the tries after it");
  const newer = createLights({ url: "http://192.168.50.40", later: clock.later, now: () => 0, fetcher: (async () => {
    throw new Error("no answer");
  }) as typeof fetch });
  newer.flash("timer", false);
  await newer.settled();
  clock.fire();
  await newer.settled();
  newer.mode("away");
  await newer.settled();
  assert.deepEqual(clock.waiting.map((one) => one.live), [false]);
});
