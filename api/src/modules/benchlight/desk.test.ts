import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createLightDesk, mostOldScreens, phoneGoneMs, screenHereMs, screenWaitMs, shownWaitMs } from "./desk.js";
import type { ScreenPost, Show } from "./types.js";

const size = { width: 1920, height: 1080 };
const here = { ...size, nth: 1_001 };
const dot: Show = { kind: "dot", x: 0.5, y: 0.5, r: 0.02 };
const dark: Show = { kind: "dark" };
const ready: Show = { kind: "ready" };
const first = "screen-one";
const second = "screen-two";
const still = new AbortController().signal;

function rig(start = 1_000) {
  let time = start;
  const desk = createLightDesk(() => time);
  const poll = (id: string, seen = 0, more: Partial<ScreenPost> = {}, signal = still) => desk.screen({ id, ...size, seen, ...more }, signal);
  const seqOf = async (id: string) => {
    const reply = await poll(id);
    if (reply === null || "gone" in reply) throw new Error("no answer");
    return reply.seq;
  };
  return { desk, poll, seqOf, pass: (ms: number) => void (time += ms) };
}

async function open(answer: Promise<unknown>): Promise<boolean> {
  const waiting = Symbol("waiting");
  return (await Promise.race([answer, new Promise((done) => setImmediate(() => done(waiting)))])) === waiting;
}

const clock = (t: TestContext) => t.mock.timers.enable({ apis: ["setTimeout"] });

test("a new screen is told at once what to show, then waits, and is woken by the next thing the phone shows", async () => {
  const { desk, poll, seqOf } = rig();
  const seq = await seqOf(first);
  const next = poll(first, seq);
  assert.equal(await open(next), true);
  const told = desk.show(dot);
  assert.deepEqual(told, { seq: seq + 1, screen: here });
  assert.deepEqual(await next, { seq: told.seq, show: dot });
  assert.equal(desk.waiting(), 0);
});

test("a screen with nothing new to show is answered after 25 seconds with the same number", async (t) => {
  clock(t);
  const { desk, poll, seqOf } = rig();
  const seq = await seqOf(first);
  const next = poll(first, seq);
  t.mock.timers.tick(screenWaitMs - 1);
  assert.equal(await open(next), true);
  t.mock.timers.tick(1);
  assert.deepEqual(await next, { seq, show: ready });
  assert.deepEqual([screenWaitMs, desk.waiting()], [25_000, 0]);
});

test("a newer screen takes over: the old one is told while it waits and every time after, and can't take it back", async () => {
  const { desk, poll, seqOf } = rig();
  const seq = await seqOf(first);
  const waiting = poll(first, seq);
  assert.equal(await seqOf(second), seq);
  assert.deepEqual(await waiting, { gone: true });
  assert.deepEqual([await poll(first, seq), await poll(first, 0)], [{ gone: true }, { gone: true }]);
  const kept = poll(second, seq);
  assert.equal(await open(kept), true, "the newer one is still the screen");
  desk.show(dark);
  await kept;
});

test("only a first call takes over: a stranger that says it's painted something doesn't, unless no screen is there", async () => {
  const { poll, seqOf, pass } = rig();
  await seqOf(first);
  assert.deepEqual(await poll(second, 5), { gone: true });
  pass(screenHereMs);
  assert.ok("seq" in ((await poll(second, 5)) ?? {}), "as after the hub's restarted");
  assert.deepEqual(await poll(first, 0), { gone: true });
});

test("the numbers never start again after a restart, so a screen left up can't take a new light for one it's painted", async () => {
  const before = rig(1_000_000).desk.show(dot).seq;
  assert.ok(rig(1_005_000).desk.show(dark).seq > before);
});

test("the phone hears the screen's size until 35 seconds after it last asked, and none before one has", async () => {
  const { desk, poll, pass } = rig();
  assert.equal(desk.show(dark).screen, null);
  await poll(first, 0, { width: 800, height: 600 });
  pass(screenHereMs - 1);
  assert.deepEqual(desk.show(dark).screen, { width: 800, height: 600, nth: 1_001 });
  pass(1);
  assert.deepEqual([desk.show(dark).screen, screenHereMs], [null, 35_000]);
});

test("shown is true once the screen says it's painted that very one", async () => {
  const { desk, poll, seqOf } = rig();
  await seqOf(first);
  const { seq } = desk.show(dot);
  const asked = desk.shown(seq, still);
  await poll(first, 0);
  assert.equal(await open(asked), true, "being given it isn't painting it");
  const next = poll(first, seq);
  assert.deepEqual(await asked, { shown: true, screen: here });
  assert.deepEqual(await desk.shown(seq, still), { shown: true, screen: here });
  desk.show(dark);
  await next;
  assert.equal((await desk.shown(seq, still))?.shown, false, "it's not what's up any more");
});

test("shown gives up after 4 seconds, and at once when something else is shown instead", async (t) => {
  clock(t);
  const { desk, seqOf } = rig();
  await seqOf(first);
  const asked = desk.shown(desk.show(dot).seq, still);
  t.mock.timers.tick(shownWaitMs - 1);
  assert.equal(await open(asked), true);
  t.mock.timers.tick(1);
  assert.deepEqual([await asked, shownWaitMs], [{ shown: false, screen: here }, 4_000]);
  const passed = desk.shown(desk.show(dot).seq, still);
  desk.show(dark);
  assert.deepEqual(await passed, { shown: false, screen: here });
});

test("a screen that's gone quiet doesn't count as showing what it painted", async (t) => {
  clock(t);
  const { desk, poll, seqOf, pass } = rig();
  await seqOf(first);
  const { seq } = desk.show(dot);
  const left = new AbortController();
  const last = poll(first, seq, {}, left.signal);
  left.abort();
  assert.equal(await last, null);
  pass(screenHereMs);
  const asked = desk.shown(seq, still);
  t.mock.timers.tick(shownWaitMs);
  assert.deepEqual(await asked, { shown: false, screen: null });
});

test("90 seconds with no word from the phone puts a light out by itself, and the waiting screen is told", async () => {
  const { desk, poll, seqOf, pass } = rig();
  await seqOf(first);
  const { seq } = desk.show(dot);
  const next = poll(first, seq);
  pass(phoneGoneMs - 1);
  desk.sweep();
  assert.equal(await open(next), true);
  pass(1);
  desk.sweep();
  assert.deepEqual([await next, phoneGoneMs], [{ seq: seq + 1, show: ready }, 90_000]);
  pass(phoneGoneMs);
  desk.sweep();
  assert.deepEqual(await poll(first, 0), { seq: seq + 1, show: ready }, "ready stays ready");
});

test("asking whether it's shown counts as a word from the phone, and the screen asking doesn't", async () => {
  const { desk, poll, pass, seqOf } = rig();
  await seqOf(first);
  const { seq } = desk.show(dot);
  pass(phoneGoneMs - 1);
  const up = poll(first, seq);
  assert.equal((await desk.shown(seq, still))?.shown, true);
  pass(phoneGoneMs - 1);
  assert.deepEqual(await poll(first, 0), { seq, show: dot });
  pass(1);
  assert.deepEqual(await poll(first, 0), { seq: seq + 1, show: ready });
  await up;
});

test("clearing it puts the light out, forgets the screen and lets go of whoever's waiting for a light", async () => {
  const { desk, poll, seqOf } = rig();
  await seqOf(first);
  const { seq } = desk.show(dot);
  const next = poll(first, seq);
  desk.clear();
  assert.deepEqual(await next, { seq: seq + 1, show: ready });
  assert.equal(desk.show(dark).screen, null);
  assert.ok("seq" in ((await poll(first, seq)) ?? {}), "the same screen may come back");
});

test("a caller that leaves is let go of, and old screens are only remembered so far back", async () => {
  const { desk, poll, seqOf } = rig();
  const seq = await seqOf(first);
  const left = new AbortController();
  const waits = [poll(first, seq, {}, left.signal), desk.shown(seq + 1, left.signal)];
  left.abort();
  assert.equal(await waits[0], null);
  await waits[1];
  assert.equal(desk.waiting(), 0);
  for (let one = 0; one <= mostOldScreens; one += 1) await seqOf(`screen-${one}-later`);
  assert.ok("seq" in ((await poll(first, 0)) ?? {}));
});

test("each screen that takes over has a number of its own, though it's the same size, and keeps it while it stays", async () => {
  const { desk, seqOf } = rig();
  await seqOf(first);
  const one = desk.show(dark).screen?.nth;
  await seqOf(first);
  assert.equal(desk.show(dark).screen?.nth, one);
  await seqOf(second);
  assert.notEqual(desk.show(dark).screen?.nth, one);
});

test("asking only whether a screen is there, with a number that isn't up, changes no light and doesn't keep one on", async () => {
  const { desk, seqOf, pass } = rig();
  await seqOf(first);
  const { seq } = desk.show(dot);
  pass(phoneGoneMs - 1);
  assert.deepEqual(await desk.shown(0, still), { shown: false, screen: null });
  assert.equal(await seqOf(first), seq);
  pass(1);
  assert.ok((await seqOf(first)) > seq);
});
