import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { checkFacts, eventKinds, type EventKind, type Facts } from "../events/feed.js";
import { soundByJarvis, soundRoutes, soundShape, soundsOff } from "./routes.js";
import { againWithinMs, createSoundStore, keptForMs, mostKept, mostPerHour, readLabel, soundLabels } from "./store.js";

const at = new Date("2026-11-30T10:00:00.000Z");
const later = (ms: number) => new Date(at.getTime() + ms);
const open = { guest: false, muted: false };

async function serve(options: { on?: boolean; mode?: string; muted?: boolean | null; clock?: { at: Date } } = {}) {
  const posted: { kind: EventKind; facts: Facts | undefined }[] = [];
  const clock = options.clock ?? { at };
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "jarvis"));
  await app.register(soundRoutes, { prefix: "/sounds", on: options.on ?? true, events: { post: (kind, facts) => (posted.push({ kind, facts }), null) }, mode: () => options.mode ?? "normal", muted: () => (options.muted === undefined ? false : options.muted), now: () => clock.at });
  return { app, posted, clock };
}

test("the new kind reaches the household, never guests' screens, and holds only the label", () => {
  assert.equal(eventKinds["sound.heard"], "home");
  for (const label of soundLabels) assert.deepEqual(checkFacts("sound.heard", { label }), { label });
  assert.equal(checkFacts("sound.heard", {}), null);
  assert.equal(checkFacts("sound.heard", { label: "beeping", words: "hello" }), null);
});

test("a label must be exactly one of the fixed list, sent alone", () => {
  assert.equal(readLabel({ label: "beeping" }), "beeping");
  for (const body of [null, "beeping", ["beeping"], {}, { label: "Beeping" }, { label: "music" }, { label: "beeping", at: 1 }, { label: 1 }]) assert.equal(readLabel(body), null, JSON.stringify(body));
});

test("the store keeps a label and its time, newest first, with counts, and says whether ears is listening", () => {
  const store = createSoundStore();
  assert.deepEqual(store.view(at, null), { listening: null, sounds: [], counts: {} });
  assert.deepEqual(store.take("beeping", at, open), { kept: true, sound: { label: "beeping", at: at.toISOString() } });
  assert.deepEqual(store.take("doorbell", later(1_000), open), { kept: true, sound: { label: "doorbell", at: later(1_000).toISOString() } });
  assert.deepEqual(store.view(later(2_000), false), { listening: true, sounds: [{ label: "doorbell", at: later(1_000).toISOString() }, { label: "beeping", at: at.toISOString() }], counts: { beeping: 1, doorbell: 1 } });
  assert.equal(store.view(later(2_000), true).listening, false);
  assert.deepEqual(store.view(later(keptForMs + 1_001), false).sounds, []);
});

test("the store refuses in guest mode, while Jarvis says ears is muted, the same label again within 30 seconds, and over 30 an hour", () => {
  const store = createSoundStore();
  assert.deepEqual(store.take("beeping", at, { guest: true, muted: false }), { kept: false, why: "guest" });
  assert.deepEqual(store.take("beeping", at, { guest: false, muted: true }), { kept: false, why: "muted" });
  assert.equal(store.take("beeping", at, { guest: false, muted: null }).kept, true);
  assert.deepEqual(store.take("beeping", later(againWithinMs - 1), open), { kept: false, why: "again" });
  assert.equal(store.take("doorbell", later(1), open).kept, true);
  assert.equal(store.take("beeping", later(againWithinMs + 1), open).kept, true);
  const busy = createSoundStore();
  for (let i = 0; i < mostPerHour; i++) assert.equal(busy.take(soundLabels[i % soundLabels.length], later(i * (againWithinMs + 1)), open).kept, true, String(i));
  assert.deepEqual(busy.take("alarm", later(mostPerHour * (againWithinMs + 1)), open), { kept: false, why: "busy" });
  assert.equal(busy.view(later(mostPerHour * (againWithinMs + 1)), false).sounds.length, mostPerHour);
});

test("the store keeps at most 50", () => {
  const store = createSoundStore();
  for (let i = 0; i < mostKept + 10; i++) store.take(soundLabels[i % soundLabels.length], later(i * 60 * 60_000 / 20), open);
  assert.ok(store.view(later((mostKept + 10) * 60 * 60_000 / 20), false).sounds.length <= mostKept);
});

test("switched off, both routes are a 404 saying how to switch it on, and nothing is posted", async () => {
  const { app, posted } = await serve({ on: false });
  for (const method of ["GET", "POST"] as const) {
    const reply = await app.inject({ method, url: "/sounds", payload: method === "POST" ? { label: "beeping" } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, soundsOff]);
  }
  assert.deepEqual(posted, []);
});

test("POST /sounds keeps a label, posts sound.heard with only the label, and GET /sounds reads it", async () => {
  const { app, posted, clock } = await serve();
  const kept = await app.inject({ method: "POST", url: "/sounds", payload: { label: "beeping" } });
  assert.deepEqual([kept.statusCode, kept.json()], [201, { kept: true, sound: { label: "beeping", at: at.toISOString() } }]);
  assert.deepEqual(posted, [{ kind: "sound.heard", facts: { label: "beeping" } }]);
  clock.at = later(1_000);
  const again = await app.inject({ method: "POST", url: "/sounds", payload: { label: "beeping" } });
  assert.deepEqual([again.statusCode, again.json()], [200, { kept: false, why: "again" }]);
  assert.equal(posted.length, 1);
  const read = await app.inject({ method: "GET", url: "/sounds" });
  assert.equal(read.headers["cache-control"], "no-store");
  assert.deepEqual(read.json(), { listening: true, sounds: [{ label: "beeping", at: at.toISOString() }], counts: { beeping: 1 } });
  for (const payload of [{ label: "music" }, { label: "beeping", extra: true }, { words: "hello" }]) {
    const bad = await app.inject({ method: "POST", url: "/sounds", payload });
    assert.deepEqual([bad.statusCode, bad.json()], [400, soundShape], JSON.stringify(payload));
  }
  assert.equal((await app.inject({ method: "POST", url: "/sounds", headers: { "content-type": "application/json" }, payload: JSON.stringify({ label: "x".repeat(100) }) })).statusCode, 413);
});

test("in guest mode, or while Jarvis says ears is muted, nothing is kept or posted", async () => {
  for (const [options, why] of [[{ mode: "guest" }, "guest"], [{ muted: true }, "muted"]] as const) {
    const { app, posted } = await serve(options);
    const reply = await app.inject({ method: "POST", url: "/sounds", payload: { label: "doorbell" } });
    assert.deepEqual([reply.statusCode, reply.json()], [200, { kept: false, why }]);
    assert.deepEqual(posted, []);
    assert.deepEqual((await app.inject({ method: "GET", url: "/sounds" })).json().sounds, []);
  }
});

test("only Jarvis, or the hub's token he uses without his own, says what was heard: the phone's login and the wall's token are refused and nothing is kept", async () => {
  const { app, posted } = await serve();
  const hear = (caller: Caller, label: string) => app.inject({ method: "POST", url: "/sounds", headers: { "x-test-caller": caller }, payload: { label } });
  for (const caller of ["login", "wall", "deckbuilder", "location", "none"] as Caller[]) {
    const refused = await hear(caller, "beeping");
    assert.deepEqual([refused.statusCode, refused.json()], [403, soundByJarvis], caller);
  }
  assert.deepEqual(posted, []);
  assert.deepEqual((await app.inject({ method: "GET", url: "/sounds", headers: { "x-test-caller": "login" } })).json().sounds, [], "the phone still reads them");
  assert.equal((await hear("jarvis", soundLabels[0])).statusCode, 201);
  assert.equal((await hear("hub", soundLabels[1])).statusCode, 201);
  assert.equal(posted.length, 2);
});
