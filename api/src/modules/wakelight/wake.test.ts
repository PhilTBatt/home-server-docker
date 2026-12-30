import assert from "node:assert/strict";
import { test } from "node:test";
import type { LightAdapter, LightChange, LightState, RoomLight } from "../lights/adapter.js";
import { createRoom } from "../lights/room.js";
import { createMorning, type MorningDay } from "../morning/morning.js";
import { createWakeLight, readFadeMinutes, wakeLevel, windLevel } from "./wake.js";

type Fake = RoomLight & { sets: LightChange[]; state: LightState };

function fake(id: string, role: RoomLight["role"], state: LightState, answering = true): Fake {
  const sets: LightChange[] = [];
  const light = { id, name: id, role, sets, state } as Fake;
  const adapter: LightAdapter = {
    kind: role === "strip" ? "strip" : "bulb",
    read: async () => (answering ? { ...light.state } : null),
    set: async (change) => {
      sets.push(change);
      light.state = { ...light.state, on: change.on ?? true, brightness: change.brightness ?? light.state.brightness };
      return true;
    },
  };
  light.adapter = adapter;
  return light;
}

function rig(options: { at?: number; days?: string[]; wake?: number; wind?: number; bedtimeFrom?: number | null; lights?: Fake[] } = {}) {
  let saved: MorningDay | "missing" = "missing";
  const world = { mode: "bedtime" as string, locked: false };
  const morning = createMorning({ settings: { at: options.at ?? 7 * 60, days: options.days ?? ["mon", "tue", "wed", "thu", "fri"] }, store: { load: async () => saved, save: async (day) => void (saved = day) }, mode: () => world.mode });
  const lights = options.lights ?? [fake("big", "ceiling", { on: false, brightness: 100, warmth: 50, colour: null }), fake("strip", "strip", { on: false, brightness: 50, warmth: null, colour: "blue" })];
  const room = createRoom(lights);
  const wake = createWakeLight({ settings: { wakeMinutes: options.wake ?? 20, windMinutes: options.wind ?? 30 }, room, morning: (now) => morning.view(now), bedtimeFrom: options.bedtimeFrom === undefined ? 22 * 60 + 30 : options.bedtimeFrom, mode: () => world.mode, locked: () => world.locked });
  return { world, morning, lights, room, wake, sent: () => lights.map((light) => light.sets.length) };
}

const at = (text: string) => new Date(text);

test("on a morning the lights fade up warm over the set time before the alarm, and stop at full when it's reached", async () => {
  const { wake, lights, sent } = rig();
  await wake.tick(at("2026-12-21T06:39:30Z"));
  assert.deepEqual(sent(), [0, 0], "nothing before the fade's start");
  await wake.tick(at("2026-12-21T06:40:00Z"));
  assert.deepEqual(lights.map((light) => light.sets[0]), [{ brightness: 1, warmth: 100 }, { brightness: 1, warmth: 100 }], "every light, strips too");
  await wake.tick(at("2026-12-21T06:40:05Z"));
  assert.deepEqual(sent(), [1, 1], "the same level isn't sent twice");
  await wake.tick(at("2026-12-21T06:50:00Z"));
  assert.deepEqual(lights[0].sets.at(-1), { brightness: 50, warmth: 100 });
  assert.deepEqual(wake.view(at("2026-12-21T06:50:00Z")).fading, { kind: "wake", percent: 50 });
  await wake.tick(at("2026-12-21T06:59:40Z"));
  assert.equal(lights[0].sets.at(-1)?.brightness, 98);
  await wake.tick(at("2026-12-21T07:00:10Z"));
  assert.deepEqual(lights[0].sets.at(-1), { brightness: 100, warmth: 100 });
  const done = sent();
  await wake.tick(at("2026-12-21T07:01:00Z"));
  await wake.tick(at("2026-12-21T07:30:00Z"));
  assert.deepEqual(sent(), done, "once it's reached nothing more is sent");
  assert.equal(wake.view(at("2026-12-21T07:30:00Z")).fading, null);
});

test("no fade on a day the morning doesn't run: a weekend, a day off, away mode and guest mode", async () => {
  const weekend = rig();
  await weekend.wake.tick(at("2026-12-19T06:50:00Z"));
  assert.deepEqual(weekend.sent(), [0, 0], "Saturday isn't one of the morning's days");
  const off = rig();
  await off.morning.setOff("tomorrow", true, at("2026-12-20T20:00:00Z"));
  await off.wake.tick(at("2026-12-21T06:50:00Z"));
  assert.deepEqual(off.sent(), [0, 0], "a day off");
  assert.deepEqual(off.wake.view(at("2026-12-20T20:00:00Z")).wake, { from: "06:40", when: "on Tuesday" });
  for (const mode of ["away", "guest"]) {
    const away = rig();
    away.world.mode = mode;
    await away.wake.tick(at("2026-12-21T06:50:00Z"));
    assert.deepEqual(away.sent(), [0, 0], mode);
    assert.deepEqual([away.wake.view(at("2026-12-21T06:50:00Z")).paused, away.wake.view(at("2026-12-21T06:50:00Z")).wake], [mode, null]);
  }
});

test("lockdown stops the fades and leaves the lights to hand", async () => {
  const { wake, world, sent, room, lights } = rig();
  await wake.tick(at("2026-12-21T06:45:00Z"));
  assert.deepEqual(sent(), [1, 1]);
  world.locked = true;
  await wake.tick(at("2026-12-21T06:50:00Z"));
  assert.deepEqual(sent(), [1, 1]);
  assert.equal(wake.view(at("2026-12-21T06:50:00Z")).paused, "lockdown");
  await room.set([lights[0]], { on: false });
  assert.deepEqual(sent(), [2, 1], "a hand still switches a light");
  world.locked = false;
  await wake.tick(at("2026-12-21T06:55:00Z"));
  assert.deepEqual(sent(), [2, 1], "and the fade that was stopped doesn't start again that morning");
});

test("a change by hand during a fade wins and stops it, and the next morning fades as usual", async () => {
  const { wake, room, lights, sent } = rig();
  await wake.tick(at("2026-12-21T06:45:00Z"));
  await room.set([lights[0]], { on: false }, "hand");
  const after = sent();
  await wake.tick(at("2026-12-21T06:50:00Z"));
  await wake.tick(at("2026-12-21T07:00:30Z"));
  assert.deepEqual(sent(), after);
  assert.equal(wake.view(at("2026-12-21T06:50:00Z")).fading, null);
  assert.deepEqual(wake.view(at("2026-12-21T06:50:00Z")).wake, { from: "06:40", when: "tomorrow" });
  await wake.tick(at("2026-12-22T06:45:00Z"));
  assert.deepEqual(lights[1].sets.at(-1), { brightness: 25, warmth: 100 });
  await room.set([lights[0]], { colour: "red" }, "scene");
  const then = sent();
  await wake.tick(at("2026-12-22T06:50:00Z"));
  assert.deepEqual(sent(), then, "a scene set mid-fade stops it too");
});

test("saying I'm up early stops the fade, and five more minutes after the alarm changes nothing", async () => {
  const early = rig();
  await early.wake.tick(at("2026-12-21T06:45:00Z"));
  await early.morning.up("voice", at("2026-12-21T06:46:00Z"));
  await early.wake.tick(at("2026-12-21T06:50:00Z"));
  assert.deepEqual(early.sent(), [1, 1]);
  const snooze = rig();
  await snooze.wake.tick(at("2026-12-21T06:59:00Z"));
  await snooze.wake.tick(at("2026-12-21T07:00:30Z"));
  const full = snooze.sent();
  assert.equal(snooze.lights[0].sets.at(-1)?.brightness, 100);
  await snooze.morning.snooze("voice", at("2026-12-21T07:01:00Z"));
  await snooze.wake.tick(at("2026-12-21T07:02:00Z"));
  await snooze.wake.tick(at("2026-12-21T07:06:30Z"));
  assert.deepEqual(snooze.sent(), full, "the lights stay as they are through a snooze");
});

test("the fade follows the London clock across both clock changes", async () => {
  const spring = rig({ days: ["sun"] });
  await spring.wake.tick(at("2027-03-28T05:49:00Z"));
  assert.equal(spring.lights[0].sets.at(-1)?.brightness, 45, "06:49 British Summer Time on the day the clocks go forward");
  assert.deepEqual(spring.wake.view(at("2027-03-27T20:00:00Z")).wake, { from: "06:40", when: "tomorrow" });
  const autumn = rig({ days: ["sun"] });
  await autumn.wake.tick(at("2027-10-31T05:50:00Z"));
  assert.deepEqual(autumn.sent(), [0, 0], "05:50 GMT on the day they go back is too early");
  await autumn.wake.tick(at("2027-10-31T06:50:00Z"));
  assert.equal(autumn.lights[0].sets.at(-1)?.brightness, 50);
});

test("towards bedtime the bulbs that are on dim to their lowest, and go off when bedtime mode starts; strips and lights that are off are left alone", async () => {
  const lights = [fake("big", "ceiling", { on: true, brightness: 80, warmth: 30, colour: null }), fake("desk", "lamp", { on: false, brightness: 100, warmth: 50, colour: null }), fake("strip", "strip", { on: true, brightness: 50, warmth: null, colour: "blue" }), fake("bed", "lamp", { on: true, brightness: 100, warmth: 50, colour: null }, false)];
  const { wake, world, sent } = rig({ lights });
  world.mode = "normal";
  await wake.tick(at("2026-12-21T21:59:00Z"));
  assert.deepEqual(sent(), [0, 0, 0, 0]);
  await wake.tick(at("2026-12-21T22:00:00Z"));
  assert.deepEqual(lights[0].sets, [{ brightness: 80 }]);
  await wake.tick(at("2026-12-21T22:15:00Z"));
  assert.deepEqual(lights[0].sets.at(-1), { brightness: 45 });
  assert.deepEqual(wake.view(at("2026-12-21T22:15:00Z")).fading, { kind: "wind", percent: 50 });
  await wake.tick(at("2026-12-21T22:29:30Z"));
  assert.deepEqual(lights[0].sets.at(-1), { brightness: 11 });
  world.mode = "bedtime";
  await wake.tick(at("2026-12-21T22:30:10Z"));
  assert.deepEqual(lights[0].sets.at(-1), { on: false });
  assert.deepEqual(sent().slice(1), [0, 0, 0], "the lamp that was off, the strip and the bulb that didn't answer were never touched");
  const done = sent();
  await wake.tick(at("2026-12-21T22:31:00Z"));
  assert.deepEqual(sent(), done);
});

test("a lamp that's already lower than the fade goes is never turned up by it, and goes off with the rest", async () => {
  const lamp = fake("wooden", "lamp", { on: true, brightness: 4, warmth: null, colour: null });
  const { wake, world } = rig({ lights: [lamp] });
  world.mode = "normal";
  for (const time of ["22:00:00", "22:10:00", "22:29:30"]) await wake.tick(at(`2026-12-21T${time}Z`));
  assert.deepEqual([...new Set(lamp.sets.map((change) => change.brightness))], [4]);
  world.mode = "bedtime";
  await wake.tick(at("2026-12-21T22:30:10Z"));
  assert.deepEqual(lamp.sets.at(-1), { on: false });
});

test("the bulbs go off at bedtime even when the mode changes a little after the minute it's set for", async () => {
  const { wake, world, lights } = rig({ lights: [fake("big", "ceiling", { on: true, brightness: 80, warmth: 30, colour: null })] });
  world.mode = "normal";
  await wake.tick(at("2026-12-21T22:29:45Z"));
  await wake.tick(at("2026-12-21T22:30:05Z"));
  assert.deepEqual(lights[0].sets, [{ brightness: 11 }], "the mode's own check, every 30 seconds, hasn't come round yet");
  world.mode = "bedtime";
  await wake.tick(at("2026-12-21T22:30:25Z"));
  assert.deepEqual(lights[0].sets.at(-1), { on: false });
});

test("the dimming stops at a change by hand, doesn't start in bedtime, guest or away mode, and without bedtime mode starting leaves the lights low", async () => {
  const by = (mode: string) => {
    const made = rig({ lights: [fake("big", "ceiling", { on: true, brightness: 80, warmth: 30, colour: null })] });
    made.world.mode = mode;
    return made;
  };
  const hand = by("gaming");
  await hand.wake.tick(at("2026-12-21T22:10:00Z"));
  await hand.room.set(hand.lights, { brightness: 100 });
  await hand.wake.tick(at("2026-12-21T22:20:00Z"));
  hand.world.mode = "bedtime";
  await hand.wake.tick(at("2026-12-21T22:30:10Z"));
  assert.deepEqual(hand.lights[0].sets, [{ brightness: 57 }, { brightness: 100 }], "what was set by hand is left, and bedtime doesn't switch it off");
  for (const mode of ["bedtime", "guest", "away"]) {
    const none = by(mode);
    await none.wake.tick(at("2026-12-21T22:10:00Z"));
    assert.deepEqual(none.sent(), [0], mode);
  }
  const stays = by("coding");
  await stays.wake.tick(at("2026-12-21T22:29:00Z"));
  await stays.wake.tick(at("2026-12-21T22:31:00Z"));
  assert.deepEqual(stays.lights[0].sets, [{ brightness: 12 }], "no bedtime mode, so nothing switches it off");
  assert.equal(stays.wake.view(at("2026-12-21T22:31:00Z")).fading, null);
});

test("a bedtime after midnight dims across midnight, and 0 minutes turns a half off", async () => {
  const late = rig({ bedtimeFrom: 15, lights: [fake("big", "ceiling", { on: true, brightness: 100, warmth: 30, colour: null })] });
  late.world.mode = "normal";
  await late.wake.tick(at("2026-12-21T23:50:00Z"));
  assert.deepEqual(late.lights[0].sets, [{ brightness: 85 }]);
  await late.wake.tick(at("2026-12-22T00:05:00Z"));
  assert.deepEqual(late.lights[0].sets.at(-1), { brightness: 40 });
  assert.deepEqual(late.wake.view(at("2026-12-21T20:00:00Z")).wind, { from: "23:45", when: "today" });
  const none = rig({ wake: 0, wind: 0, lights: [fake("big", "ceiling", { on: true, brightness: 100, warmth: 30, colour: null })] });
  none.world.mode = "normal";
  await none.wake.tick(at("2026-12-21T06:50:00Z"));
  await none.wake.tick(at("2026-12-21T22:15:00Z"));
  assert.deepEqual(none.sent(), [0]);
  assert.deepEqual([none.wake.view(at("2026-12-21T12:00:00Z")).wake, none.wake.view(at("2026-12-21T12:00:00Z")).wind], [null, null]);
});

test("what's next: today before the fade, tomorrow after it, the next morning day by name, and what it's waiting for", () => {
  const { wake } = rig();
  assert.deepEqual(wake.view(at("2026-12-21T05:00:00Z")), { fading: null, wake: { from: "06:40", when: "today" }, wind: { from: "22:00", when: "today" }, waits: [], paused: null });
  assert.deepEqual(wake.view(at("2026-12-21T12:00:00Z")).wake, { from: "06:40", when: "tomorrow" });
  assert.deepEqual(wake.view(at("2026-12-18T12:00:00Z")).wake, { from: "06:40", when: "on Monday" });
  assert.deepEqual(wake.view(at("2026-12-25T12:00:00Z")).wake, { from: "06:40", when: "on Tuesday" }, "Monday the 28th is a bank holiday");
  assert.deepEqual(wake.view(at("2026-12-21T22:10:00Z")).wind, { from: "22:00", when: "tomorrow" });
  const room = createRoom([]);
  const bare = createWakeLight({ settings: { wakeMinutes: 20, windMinutes: 30 }, room, bedtimeFrom: null, mode: () => "normal" });
  assert.deepEqual(bare.view(at("2026-12-21T12:00:00Z")), { fading: null, wake: null, wind: null, waits: ["MORNING", "BEDTIME_FROM"], paused: null });
});

test("the fade lengths are whole minutes with a most, and the levels stay in range", () => {
  assert.deepEqual([readFadeMinutes("", 20, 60), readFadeMinutes("0", 20, 60), readFadeMinutes("60", 20, 60), readFadeMinutes("61", 20, 60), readFadeMinutes("ten", 20, 60), readFadeMinutes("-5", 20, 60), readFadeMinutes("2.5", 20, 60)], [20, 0, 60, null, null, null, null]);
  assert.deepEqual([wakeLevel(0), wakeLevel(0.5), wakeLevel(1), wakeLevel(3)], [1, 50, 100, 100]);
  assert.deepEqual([windLevel(80, 0), windLevel(80, 0.5), windLevel(80, 1), windLevel(5, 0.5), windLevel(80, 7)], [80, 45, 10, 5, 10]);
});
