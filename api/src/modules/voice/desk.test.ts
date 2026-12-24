import assert from "node:assert/strict";
import { test } from "node:test";
import { clipKeptMs, createVoiceDesk, mostClips, voiceSeenMs, voiceWorkIdPattern } from "./desk.js";

const never = new AbortController().signal;
const wav = (name: string) => Buffer.from(name);

test("one thing is asked at a time, Jarvis takes it once, and his answer ends the wait", async () => {
  const desk = createVoiceDesk({ workMs: 5000 });
  const asked = desk.ask({ do: "sample", voice: "Abcd1234Efgh", steady: 50 }, never);
  assert.deepEqual(await desk.ask({ do: "say", text: "chumley" }, never), { failed: "busy" });
  const work = desk.take();
  assert.match(work?.id ?? "", voiceWorkIdPattern);
  assert.deepEqual(work, { id: work?.id, do: "sample", voice: "Abcd1234Efgh", steady: 50 });
  assert.equal(desk.take(), null, "handed out once");
  assert.equal(desk.finish("0".repeat(16), { sound: wav("a") }), "unknown");
  assert.equal(desk.finish(work?.id ?? "", { done: true }), "wrong kind", "a play needs a sound");
  assert.equal(desk.finish(work?.id ?? "", { sound: wav("a") }), "done");
  assert.deepEqual(await asked, { sound: wav("a") });
  assert.equal(desk.finish(work?.id ?? "", { sound: wav("a") }), "unknown", "answered once");
  const use = desk.ask({ do: "use", voice: "Abcd1234Efgh", steady: 50 }, never);
  assert.equal(desk.finish(desk.take()?.id ?? "", { sound: wav("a") }), "wrong kind", "a change takes no sound");
  assert.equal(desk.drop("locked"), true);
  assert.deepEqual(await use, { failed: "locked" });
  assert.equal(desk.drop("guest"), false);
});

test("nobody taking it, taking too long over it and the phone going away each end the wait in their own words, and free the desk", async () => {
  const desk = createVoiceDesk({ workMs: 20 });
  assert.deepEqual(await desk.ask({ do: "say", text: "chumley" }, never), { failed: "no-jarvis" });
  const slow = desk.ask({ do: "say", text: "chumley" }, never);
  const work = desk.take();
  assert.deepEqual(await slow, { failed: "too-slow" });
  assert.equal(desk.finish(work?.id ?? "", { sound: wav("late") }), "unknown");
  const phone = new AbortController();
  const left = desk.ask({ do: "say", text: "chumley" }, phone.signal);
  phone.abort();
  assert.deepEqual(await left, { failed: "failed" });
  assert.equal(desk.take(), null);
});

test("a wait for work ends as soon as something's asked", async () => {
  const desk = createVoiceDesk({ workMs: 5000 });
  const waiting = desk.waitForWork(60_000, never);
  const asked = desk.ask({ do: "remove", word: "Cholmondeley" }, never);
  await waiting;
  assert.equal(desk.finish(desk.take()?.id ?? "", { done: true }), "done");
  assert.deepEqual(await asked, { done: true });
});

test("a look for new voices has a place of its own: a tap goes ahead of it and neither waits for the other, and both are dropped together", async () => {
  const desk = createVoiceDesk({ workMs: 5000 });
  const list = desk.ask({ do: "list" }, never);
  assert.equal(desk.looking(), true);
  assert.deepEqual(await desk.ask({ do: "list" }, never), { failed: "busy" });
  const tap = desk.ask({ do: "say", text: "chumley" }, never);
  const first = desk.take();
  const second = desk.take();
  assert.deepEqual([first?.do, second?.do, desk.take()], ["say", "list", null]);
  assert.equal(desk.finish(second?.id ?? "", { sound: wav("a") }), "wrong kind");
  assert.equal(desk.finish(second?.id ?? "", { done: true }), "done");
  assert.deepEqual([await list, desk.looking()], [{ done: true }, false]);
  assert.equal(desk.finish(first?.id ?? "", { sound: wav("a") }), "done");
  assert.deepEqual(await tap, { sound: wav("a") });
  const both = [desk.ask({ do: "list" }, never), desk.ask({ do: "say", text: "chumley" }, never)];
  assert.equal(desk.drop("locked"), true);
  assert.deepEqual(await Promise.all(both), [{ failed: "locked" }, { failed: "locked" }]);
});

test("he's there while he's asking, and for 45 seconds after", () => {
  const desk = createVoiceDesk();
  assert.equal(desk.here(0), false);
  desk.polling(true);
  assert.equal(desk.here(1_000_000), true);
  desk.polling(false);
  desk.seen(1000);
  assert.deepEqual([desk.here(999 + voiceSeenMs), desk.here(1000 + voiceSeenMs)], [true, false]);
});

test("four sounds are kept, for two minutes each, and emptying leaves none", () => {
  const desk = createVoiceDesk();
  const ids = ["a", "b", "c", "d", "e"].map((name, at) => desk.keep(wav(name), at));
  assert.equal(desk.clips(10), mostClips);
  assert.equal(desk.clip(ids[0], 10), null, "the oldest goes first");
  assert.deepEqual(desk.clip(ids[4], 10), wav("e"));
  assert.equal(desk.clip(ids[4], 4 + clipKeptMs), null);
  assert.equal(desk.clips(4 + clipKeptMs), 0);
  const one = desk.keep(wav("f"), 5_000_000);
  desk.empty();
  assert.equal(desk.clip(one, 5_000_001), null);
});
