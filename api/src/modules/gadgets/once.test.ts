import assert from "node:assert/strict";
import { test } from "node:test";
import { createSavedButtons } from "./buttons.js";
import { clipButtons, padButtons } from "./defaults.js";
import type { Gadget } from "./gadgets.js";
import { createRunners, type RunAsk, type RunDone } from "./moves.js";
import { knownLastMs, matchesToKnow, mostTwins, readsLastMs, sameWithinMs, twinWaitsMs } from "./once.js";
import { createPresses, mostAgoMs, type Press } from "./presses.js";

const pad: Gadget = { id: "pad-1", name: "Pads", kind: "pad", addedAt: "2026-12-24T10:00:00.000Z", tokenAt: "2026-12-24T10:00:00.000Z" };
const clip: Gadget = { ...pad, id: "clipon-1", name: "Clip-on", kind: "clipon" };
const mine = "Xbox Wireless Controller";
const other = "Xbox Wireless Controller (2)";

function rig(answer: (ask: RunAsk) => RunDone = (ask) => ({ ok: true, said: ask.move.name })) {
  const ran: string[] = [];
  const clock = { now: 1_000_000 };
  const saved = createSavedButtons({ read: async () => JSON.stringify({ v: 1, gadgets: {} }), save: async () => {} });
  const runners = createRunners();
  for (const group of ["wall", "tv", "house", "jarvis"] as const) {
    runners.register(group, async (ask) => {
      ran.push(`${ask.gadget.kind} ${ask.move.id}${ask.how === "press" ? "" : `:${ask.how}`}`);
      return answer(ask);
    });
  }
  const presses = createPresses({ saved, runners, locked: () => false, now: () => clock.now, later: () => () => {} });
  let n = 0;
  const send = (gadget: Gadget, button: string, action: Press["action"] = "down", more: Partial<Press> = {}) => presses.press(gadget, { boot: "bootbootboot", n: ++n, ago: 10, button, action, ...(gadget === pad ? { from: mine } : {}), ...more });
  const both = async (button: string, first: Gadget, gap = 40) => {
    await send(first, button);
    clock.now += gap;
    await send(first === pad ? clip : pad, button);
    clock.now += 300;
  };
  const known = async () => {
    presses.reads(clip.id, true);
    for (let i = 0; i < matchesToKnow; i += 1) await both("a", pad);
    clock.now += twinWaitsMs + 1;
    ran.length = 0;
  };
  return { presses, saved, clock, ran, send, both, known };
}

test("a controller that's on Bluetooth and on the clip-on's cable is pressed once, whichever way is heard first, and both ways' next presses still count", async () => {
  const one = rig();
  await one.both("a", pad);
  await one.both("a", clip);
  assert.deepEqual(one.ran, ["pad pick", "clipon pick"]);
  for (const gadget of [pad, pad, clip, clip]) {
    await one.send(gadget, "dpad-down");
    one.clock.now += 60;
  }
  assert.deepEqual(one.ran.slice(2), ["pad menu-down", "pad menu-down"], "two quick presses heard as two and two are two");
});

test("one alone is never held back: a clip-on by itself, a game pad by itself, and either's stick", async () => {
  const one = rig();
  one.presses.reads(clip.id, true);
  for (let i = 0; i < 3; i += 1) {
    await one.send(clip, "a");
    await one.send(clip, "a", "up");
    one.clock.now += 100;
  }
  assert.equal(one.ran.length, 3);
  one.clock.now += 5_000;
  for (let i = 0; i < 3; i += 1) {
    await one.send(pad, "a");
    one.clock.now += 100;
  }
  assert.equal(one.ran.length, 6);
  const sticks = padButtons.filter((name) => !(clipButtons as readonly string[]).includes(name));
  assert.equal(sticks.length, 8);
});

test("presses further apart than one press can be heard are two, however alike", async () => {
  const one = rig();
  await one.send(pad, "a");
  one.clock.now += sameWithinMs + 20;
  await one.send(clip, "a");
  assert.equal(one.ran.length, 2);
  const late = rig();
  await late.send(pad, "a");
  late.clock.now += 900;
  await late.send(clip, "a", "down", { ago: 890 });
  assert.equal(late.ran.length, 1, "the clip-on's told late, and says how old it is");
});

test("once it's known they're one controller, the clip-on's own buttons are the ones that count, and what it leaves alone is still the pad's", async () => {
  const one = rig();
  await one.known();
  await one.both("x", pad);
  await one.both("x", clip);
  await one.both("y", pad);
  assert.deepEqual(one.ran, ["clipon menu", "clipon menu", "clipon home"], "not Tell me more or Everything you can do, which the pad's X and Y are");
  one.ran.length = 0;
  assert.deepEqual([(await one.send(clip, "lt")).ok, (await one.send(pad, "lt")).did], [true, "stop-talking"], "the left trigger isn't set on the clip-on, so it doesn't say it does nothing while the pad's does something");
  const held = await one.send(pad, "b");
  assert.deepEqual([held.ok, held.did, held.hold, held.again], [true, null, null, null], "the pad's is answered quietly, with no hold and no repeat to start");
  assert.equal((await one.send(pad, "b", "held")).did, null);
  assert.equal((await one.send(pad, "b", "up")).did, null);
  assert.deepEqual(one.ran, ["pad stop-talking"]);
});

test("a second person's controller is another one, and one taken for his by chance is let go again after a press", async () => {
  const one = rig();
  await one.known();
  await one.send(pad, "a", "down", { from: other });
  assert.deepEqual(one.ran, ["pad pick"]);
  await one.send(pad, "b");
  assert.deepEqual(one.ran, ["pad pick"], "his, and the clip-on hasn't said it");
  one.clock.now += twinWaitsMs + 20;
  await one.send(pad, "b");
  assert.deepEqual(one.ran, ["pad pick", "pad close"], "so it isn't his after all");
});

test("the pad's presses count again as soon as the clip-on's reader has no controller, or it hasn't been heard for a few seconds", async () => {
  const one = rig();
  await one.known();
  one.presses.reads(clip.id, false);
  await one.send(pad, "b");
  assert.deepEqual(one.ran, ["pad close"]);
  const gone = rig();
  await gone.known();
  gone.clock.now += readsLastMs;
  await gone.send(pad, "b");
  assert.deepEqual(gone.ran, ["pad close"]);
});

test("while Jarvis is asking or a robot's being driven the pad comes first, as only it can say yes or drive", async () => {
  const one = rig();
  let on = true;
  await one.known();
  one.presses.padFirst(() => on);
  await one.both("a", clip);
  await one.both("a", pad);
  assert.deepEqual(one.ran, ["pad pick", "pad pick"]);
  on = false;
  await one.both("a", pad);
  assert.equal(one.ran.at(-1), "clipon pick");
});

test("while a robot's driven the pad service keeps what the sticks and buttons drive with and the hub never hears those, so the clip-on's own of them do nothing for as long as it lasts, with or without the pair known", async () => {
  for (const paired of [true, false]) {
    const one = rig();
    let driving = false;
    one.presses.takeOver(({ button }) => (driving && ["a", "lb"].includes(button) ? {} : null), () => driving);
    if (paired) await one.known();
    driving = true;
    for (let i = 0; i < 4; i += 1) {
      for (const button of ["a", "lb"]) {
        const reply = await one.send(clip, button);
        assert.deepEqual([reply.ok, reply.said], [true, ""], "and its screen doesn't say nothing's set for it");
      }
      one.clock.now += twinWaitsMs + 500;
    }
    assert.deepEqual(one.ran, []);
    driving = false;
    await one.send(clip, "a");
    assert.deepEqual(one.ran, ["clipon pick"]);
  }
});

test("a press only one way hears doesn't part them, whichever way it was, so the next X is still the clip-on's", async () => {
  const one = rig();
  await one.known();
  await one.send(clip, "lb");
  one.clock.now += twinWaitsMs + 500;
  await one.send(pad, "lt");
  one.clock.now += twinWaitsMs + 500;
  one.presses.reads(clip.id, true);
  await one.both("x", pad);
  assert.deepEqual(one.ran, ["clipon previous-tab", "pad stop-talking", "clipon menu"]);
});

test("two people on the same button at once are two presses, and his controller is still known for his", async () => {
  const one = rig();
  await one.known();
  await one.send(pad, "dpad-down", "down", { from: other });
  one.clock.now += 100;
  await one.send(pad, "dpad-down");
  one.clock.now += 20;
  await one.send(clip, "dpad-down");
  assert.deepEqual(one.ran, ["pad menu-down", "clipon menu-down"]);
  one.clock.now += 1_000;
  await one.send(clip, "dpad-up");
  one.clock.now += 50;
  await one.send(pad, "dpad-up", "down", { from: other });
  one.clock.now += 20;
  await one.send(pad, "dpad-up");
  assert.deepEqual(one.ran.slice(2), ["clipon menu-up", "pad menu-up"]);
  one.clock.now += 1_000;
  await one.both("x", pad);
  assert.equal(one.ran.at(-1), "clipon menu");
});

test("joined again under another name, it's known again after a few seconds, and counts once from the first press after that", async () => {
  const one = rig();
  await one.known();
  one.clock.now += knownLastMs;
  one.presses.reads(clip.id, true);
  for (const button of ["a", "a", "x"]) {
    await one.send(pad, button, "down", { from: other });
    one.clock.now += 40;
    await one.send(clip, button);
    one.clock.now += 500;
  }
  assert.deepEqual(one.ran, ["pad pick", "pad pick", "clipon menu"]);
});

test("a press that was refused didn't count, so the other way's still does", async () => {
  const one = rig((ask) => (ask.gadget.kind === "clipon" ? { ok: false, why: "never", said: "Not this one" } : { ok: true, said: "Yes" }));
  await one.both("a", clip);
  assert.deepEqual(one.ran, ["clipon pick", "pad pick"]);
});

test("removing the clip-on or the pad forgets the pairing, and a storm of presses is kept short", async () => {
  for (const gone of [clip, pad]) {
    const one = rig();
    await one.known();
    one.presses.forget(gone.id);
    one.presses.reads(clip.id, true);
    await one.send(pad, "b");
    assert.deepEqual(one.ran, ["pad close"], gone.id);
  }
  const one = rig();
  for (let i = 0; i < mostTwins * 3; i += 1) await one.send(clip, "a");
  assert.equal(one.ran.length, mostTwins * 3);
  assert.ok(twinWaitsMs >= mostAgoMs + sameWithinMs, "a press told as late as the hub takes them still finds its other half");
});
