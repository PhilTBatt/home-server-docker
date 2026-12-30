import assert from "node:assert/strict";
import { test } from "node:test";
import type { LightChange, LightState, RoomLight } from "../lights/adapter.js";
import { createRoom } from "../lights/room.js";
import { createHandLights, levelSaidMs, pickKeptMs } from "./lights.js";

const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((done) => setImmediate(done));
};

function rig(start: Record<string, Partial<LightState> | null> = { "big light": {}, "desk lamp": { on: true, brightness: 40 }, shelf: {} }) {
  const states = new Map(Object.entries(start).map(([name, state]) => [name, state === null ? null : { on: false, brightness: 100, warmth: null, colour: null, ...state }]));
  const sent: [string, LightChange][] = [];
  const told: string[] = [];
  const state = { now: 0, guest: false, locked: false, gone: "" };
  let timers: { at: number; work: () => void }[] = [];
  const lights = [...states.keys()].map((name): RoomLight => ({ id: name.replace(/ /g, "-"), name, role: name === "big light" ? "ceiling" : "lamp", there: () => state.gone !== name, adapter: {
    kind: "bulb",
    read: async () => states.get(name) ?? null,
    async set(change) {
      const now = states.get(name) ?? null;
      if (now === null) return false;
      sent.push([name, change]);
      states.set(name, { ...now, on: change.on ?? true, ...(change.brightness === undefined ? {} : { brightness: change.brightness }) });
      return true;
    },
  } }));
  const hand = createHandLights({
    room: () => (lights.length === 0 ? undefined : createRoom(lights)),
    tell: (words) => void told.push(words),
    guest: () => state.guest,
    locked: () => state.locked,
    now: () => state.now,
    later(ms, work) {
      const one = { at: state.now + ms, work };
      timers.push(one);
      return () => void (timers = timers.filter((other) => other !== one));
    },
  });
  const pass = async (ms: number) => {
    const until = state.now + ms;
    for (;;) {
      const next = timers.filter((one) => one.at <= until).sort((a, b) => a.at - b.at)[0];
      if (next === undefined) break;
      timers = timers.filter((one) => one !== next);
      state.now = Math.max(state.now, next.at);
      next.work();
      await settle();
    }
    state.now = until;
  };
  return { hand, states, sent, told, state, pass };
}

test("left and right go from all of them through each by name and round again, said as they go", async () => {
  const { hand, told } = rig();
  assert.equal(hand.picked(), null, "nothing's picked till it's used");
  for (const way of [1, 1, 1, 1, -1]) await hand.pick(way);
  assert.deepEqual(told, ["Big light", "Desk lamp", "Shelf", "All the lights", "Shelf"]);
  assert.equal(hand.picked(), "shelf");
});

test("what's picked is forgotten after a minute of no use, and when the light's gone", async () => {
  const { hand, state, told } = rig();
  await hand.pick(2);
  state.now = pickKeptMs - 1;
  await hand.dim(1);
  state.now += pickKeptMs - 1;
  assert.equal(hand.picked(), "desk-lamp", "using it keeps it");
  state.now += 1;
  assert.equal(hand.picked(), null);
  await hand.swap();
  assert.equal(told.at(-1), "All the lights off");
  await hand.pick(2);
  state.gone = "desk lamp";
  assert.equal(hand.picked(), "all");
});

test("dimming goes in small steps to the picked light alone, never in a flood, ends where he left it and says so once", async () => {
  const { hand, sent, told, pass } = rig();
  await hand.pick(2);
  told.length = 0;
  for (let i = 0; i < 10; i++) {
    void hand.dim(1);
    await settle();
    await pass(20);
  }
  await pass(1_000);
  assert.deepEqual(sent.at(-1), ["desk lamp", { brightness: 90 }]);
  assert.ok(sent.length <= 3 && sent.every(([name]) => name === "desk lamp"), JSON.stringify(sent));
  assert.deepEqual(told, ["Desk lamp 90%"]);
  for (let i = 0; i < 6; i++) {
    void hand.dim(-1);
    await settle();
    await pass(150);
  }
  await pass(1_000);
  assert.ok(told.length > 2 && told.length < 6 && told.at(-1) === "Desk lamp 60%", `held, the words keep up: ${told.join()}`);
});

test("a light that's off comes on low, and it never goes under the least", async () => {
  const { hand, sent, told, states, pass } = rig();
  await hand.pick(1);
  await hand.dim(-1);
  await pass(levelSaidMs);
  assert.deepEqual([sent, told.at(-1)], [[], "Big light off"], "turning down one that's off leaves it off");
  await hand.dim(1);
  await pass(500);
  assert.deepEqual(sent, [["big light", { brightness: 5 }]]);
  await hand.dim(-9);
  await pass(500);
  assert.deepEqual([states.get("big light")?.brightness, states.get("big light")?.on, told.at(-1)], [1, true, "Big light 1%"]);
});

test("dimming all of them leaves the ones that are off alone, and with none on brings them all on low", async () => {
  const { hand, sent, pass } = rig();
  await hand.dim(-2);
  assert.deepEqual(sent.splice(0), [["desk lamp", { brightness: 30 }]]);
  await hand.swap();
  sent.length = 0;
  await hand.dim(1);
  await pass(500);
  assert.deepEqual(sent, [["big light", { brightness: 5 }], ["desk lamp", { brightness: 5 }], ["shelf", { brightness: 5 }]]);
});

test("Z swaps the picked one, two quick taps put it back, and a level still on its way never turns it on again", async () => {
  const { hand, sent, told, states, pass } = rig();
  await hand.pick(2);
  await Promise.all([hand.swap(), hand.swap()]);
  assert.deepEqual(sent.splice(0), [["desk lamp", { on: false }], ["desk lamp", { on: true }]]);
  await hand.dim(1);
  await hand.dim(1);
  await hand.swap();
  await pass(2_000);
  assert.deepEqual([states.get("desk lamp")?.on, told.at(-1)], [false, "Desk lamp off"]);
});

test("one that isn't answering says so, whatever's done to it, and the others still work", async () => {
  const { hand, told, sent } = rig({ "big light": {}, "desk lamp": null });
  const silent = { ok: false, why: "nothing there", said: "Desk lamp isn’t answering" };
  assert.deepEqual(await hand.pick(2), silent);
  assert.deepEqual(told, ["Desk lamp", silent.said]);
  assert.deepEqual([await hand.dim(1), await hand.swap(), told.at(-1)], [silent, silent, silent.said]);
  assert.deepEqual((await hand.swapAll()).said, "All the lights on");
  assert.deepEqual(sent, [["big light", { on: true }]]);
  assert.equal((await rig({ lamp: null }).hand.swap()).said, "The lights aren't answering");
});

test("swapping all of them leaves what's picked alone, and with no lights, guests here or the hub locked nothing's done", async () => {
  const { hand, state, sent } = rig();
  await hand.pick(2);
  assert.equal((await hand.swapAll()).said, "All the lights off");
  assert.deepEqual([hand.picked(), sent.length], ["desk-lamp", 3]);
  for (const key of ["guest", "locked"] as const) {
    state[key] = true;
    assert.deepEqual([(await hand.pick(1)).ok, (await hand.dim(1)).ok, (await hand.swap()).ok, (await hand.swapAll()).ok, sent.length], [false, false, false, false, 3], key);
    state[key] = false;
  }
  const bare = rig({}).hand;
  assert.deepEqual([bare.on(), bare.picked(), (await bare.swapAll()).ok], [false, null, false]);
});
