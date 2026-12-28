import assert from "node:assert/strict";
import { test } from "node:test";
import { createJarvisLights } from "../jarvislight/light.js";
import { readJarvisLight, jarvisLightNeeds } from "../jarvislight/settings.js";
import { jarvisLights } from "../jarvislight/setup.js";
import type { LightAdapter, LightChange, RoomLight } from "../lights/adapter.js";
import { createRoom } from "../lights/room.js";
import { lightsWaiting } from "../lights/routes.js";
import { roomParts } from "../lights/setup.js";
import type { Mode } from "../modes/modes.js";
import { createMorning, type MorningDay } from "../morning/morning.js";
import { createWakeLight } from "../wakelight/wake.js";
import { createLamp, lampHeardMs, lampId, lampLights, lampName, lampOf, lampShows } from "./lamp.js";

function made(start = 100) {
  const clock = { now: 1_000_000 };
  const timers: { at: number; run: () => void; off: boolean }[] = [];
  const lamp = createLamp({
    start,
    now: () => clock.now,
    later: (run, ms) => {
      const timer = { at: clock.now + ms, run, off: false };
      timers.push(timer);
      return () => void (timer.off = true);
    },
  });
  const pass = (ms: number) => {
    clock.now += ms;
    for (const timer of timers.filter((one) => !one.off && one.at <= clock.now)) {
      timer.off = true;
      timer.run();
    }
  };
  return { lamp, clock, pass };
}

test("a lamp nobody has heard from isn't answering: it reads as nothing, takes no change and keeps none for later", async () => {
  const { lamp } = made();
  assert.equal(await lamp.adapter.read(), null);
  assert.equal(await lamp.adapter.set({ on: true, brightness: 80 }), false);
  assert.deepEqual(lamp.state(), { on: false, brightness: 100, told: false, look: null, v: 100 }, "nothing waits to switch the lamp on when it comes back");
  assert.deepEqual(lamp.asked("0.0"), { v: 100 }, "and a lamp that has just started is told no level");
});

test("on boot the lamp says it is off and the hub agrees; after a hub restart the hub takes the lamp's own word for its level", async () => {
  const { lamp } = made();
  assert.deepEqual(lamp.asked("0.0"), { v: 100 });
  assert.deepEqual(await lamp.adapter.read(), { on: false, brightness: 100, warmth: null, colour: null });
  const restarted = made(555);
  assert.deepEqual(restarted.lamp.asked("100.40"), { v: 555 }, "no level is sent, so the lamp stays as it is");
  assert.deepEqual(await restarted.lamp.adapter.read(), { on: true, brightness: 40, warmth: null, colour: null });
});

test("a change is taken at once by a lamp that is answering, and reaches it on its next ask", async () => {
  const { lamp } = made();
  lamp.asked("0.0");
  assert.equal(await lamp.adapter.set({ brightness: 60 }), true, "no waiting on the lamp: a button on the same gadget can change it while its one connection is busy");
  assert.deepEqual(await lamp.adapter.read(), { on: true, brightness: 60, warmth: null, colour: null });
  assert.deepEqual(lamp.asked("100.0"), { v: 101, level: 60 });
  assert.deepEqual(lamp.asked("101.60"), { v: 101, level: 60 });
  assert.equal(await lamp.adapter.set({ on: false }), true);
  assert.deepEqual(lamp.asked("101.60"), { v: 102, level: 0 });
  lamp.asked("102.0");
  assert.deepEqual(await lamp.adapter.read(), { on: false, brightness: 60, warmth: null, colour: null }, "off keeps how bright it was for next time");
  assert.equal(await lamp.adapter.set({ on: true }), true);
  assert.deepEqual(lamp.asked("102.0"), { v: 103, level: 60 });
});

test("one colour: warmth and a colour switch it on and change nothing else, and brightness stays 1 to 100", async () => {
  const { lamp } = made();
  lamp.asked("0.0");
  assert.equal(await lamp.adapter.set({ warmth: 100 }), true);
  assert.deepEqual(lamp.asked("100.0"), { v: 101, level: 100 });
  assert.equal(await lamp.adapter.set({ colour: "blue", brightness: 250 }), true);
  assert.deepEqual(lamp.asked("101.100"), { v: 102, level: 100 });
  assert.equal(await lamp.adapter.set({ brightness: 0 }), true);
  assert.deepEqual(lamp.asked("102.100"), { v: 103, level: 1 });
  assert.equal(lamp.adapter.kind, "lamp");
});

test("a change the lamp never picks up is withdrawn after three seconds, so it can't switch the lamp on hours later", async () => {
  const { lamp, pass } = made();
  lamp.asked("0.0");
  assert.equal(await lamp.adapter.set({ on: true, brightness: 70 }), true);
  assert.equal(await lamp.adapter.set({ brightness: 30 }), true, "a second change before the first was picked up");
  pass(lampHeardMs - 1);
  assert.deepEqual([lamp.state().on, lamp.state().brightness], [true, 30]);
  pass(1);
  assert.deepEqual([lamp.state().on, lamp.state().told, lamp.state().v], [false, false, 103], "back to what the lamp last had, under a new version");
  pass(60 * 60_000);
  assert.deepEqual(lamp.asked("0.0"), { v: 103 }, "the lamp comes back an hour later and is told nothing");
  assert.equal(await lamp.adapter.set({ brightness: 50 }), true);
  lamp.asked("103.0");
  lamp.asked("104.50");
  pass(lampHeardMs + 1);
  assert.deepEqual([lamp.state().on, lamp.state().brightness, lamp.state().v], [true, 50, 104], "a change the lamp did pick up stays");
  assert.equal(lampHeardMs, 3000);
});

test("a box that restarts is given its last level straight away, and only a hub that restarted too leaves it off", async () => {
  const { lamp } = made();
  lamp.asked("0.0");
  await lamp.adapter.set({ on: true, brightness: 60 });
  lamp.asked("101.60");
  assert.deepEqual(lamp.asked("0.0"), { v: 101, level: 60 }, "the box has just started and says it is off");
  assert.deepEqual(made(500).lamp.asked("0.0"), { v: 500 }, "a hub that has just started has no level to give");
});

test("a change the lamp took but couldn't say so in time is put back when it next asks, so lights off stays off", async () => {
  const { lamp, pass } = made();
  lamp.asked("0.60");
  assert.equal(await lamp.adapter.set({ on: true, brightness: 60 }), true);
  lamp.asked("101.60");
  assert.equal(await lamp.adapter.set({ on: false }), true);
  assert.deepEqual(lamp.asked("101.60"), { v: 102, level: 0 }, "the lamp is told, and goes off");
  lamp.show.show({ state: "thinking", dim: false } as never);
  pass(lampHeardMs + 1);
  assert.equal(lamp.state().on, true, "its next ask is late, so the change is withdrawn");
  assert.deepEqual(lamp.asked("102.0"), { v: 105, level: 0, show: "thinking" }, "the version it has is one that carried the change, so it did take it");
  assert.deepEqual([lamp.state().on, lamp.asked("105.0")?.level], [false, 0], "and off it stays");
  assert.equal(await lamp.adapter.set({ on: true, brightness: 30 }), true);
  pass(lampHeardMs + 1);
  assert.equal(lamp.asked("105.0")?.level, 0, "a change it never had is still withdrawn");
  assert.equal(lamp.asked("106.0")?.level, 0, "and an old version said later brings nothing back");
});

test("the lamp is answering only while something has asked in the last three seconds, and only a well-formed ask counts", async () => {
  const { lamp, pass } = made();
  for (const bad of [undefined, "", "x", "1", "1.", ".1", "1.2.3", "1.101", "-1.5", "1.5 ", "12345678901.5", "1.1000"]) assert.equal(lamp.asked(bad), null, String(bad));
  assert.equal(lamp.answering(), false, "none of those was the lamp");
  lamp.asked("0.0");
  pass(lampHeardMs);
  assert.equal(lamp.answering(), true);
  pass(1);
  assert.equal(lamp.answering(), false);
  assert.equal(await lamp.adapter.read(), null);
});

test("what Jarvis is doing is told as a state, never frames, beside the lamp's own level, and ends when he does", async () => {
  const { lamp } = made();
  lamp.asked("0.0");
  await lamp.adapter.set({ brightness: 40 });
  lamp.asked("100.0");
  lamp.asked("101.40");
  lamp.show.show({ state: "thinking", dim: false });
  assert.deepEqual(lamp.asked("101.40"), { v: 102, level: 40, show: "thinking" });
  lamp.show.show({ state: "listening", dim: true });
  assert.deepEqual(lamp.asked("102.40"), { v: 103, level: 40, show: "listening", dim: true });
  lamp.show.show(null);
  assert.deepEqual(lamp.asked("103.40"), { v: 104, level: 40 }, "back to exactly the lamp's own level");
  lamp.show.show({ state: "speaking", dim: false });
  lamp.show.stop();
  assert.deepEqual(lamp.asked("104.40"), { v: 106, level: 40 });
  assert.equal(lamp.show.kind, "lamp");
  await lamp.show.settled();
});

test("the one Jarvis light decides for the lamp too: nothing in a lockdown or away, dim at bedtime, shown to a guest", () => {
  const tell = (mode: Mode, locked: boolean) => {
    const { lamp } = made();
    lamp.asked("0.0");
    const lights = createJarvisLights({ lights: [lamp.show], mode: () => mode, locked: () => locked, later: () => () => undefined, now: () => 0 });
    lights.heard("thinking");
    return lamp.asked("100.0");
  };
  assert.deepEqual(tell("normal", false), { v: 101, show: "thinking" });
  assert.deepEqual(tell("guest", false), { v: 101, show: "thinking" });
  assert.deepEqual(tell("bedtime", false), { v: 101, show: "thinking", dim: true });
  assert.deepEqual(tell("away", false), { v: 100 });
  assert.deepEqual(tell("normal", true), { v: 100 });
});

test("there is one lamp for a hub's settings, only with Pico gadgets on, and it joins the room and the Jarvis light by itself", () => {
  const on = { picoGadgets: { on: true as const } };
  assert.equal(lampOf({}), undefined);
  assert.equal(lampOf(on), lampOf(on), "the room and the gadget's route share the one lamp");
  assert.notEqual(lampOf(on), lampOf({ picoGadgets: { on: true as const } }), "another hub, another lamp");
  assert.deepEqual(lampShows({}), []);
  assert.deepEqual(lampShows(on), [lampOf(on)?.show]);
  assert.deepEqual(lampLights({}), []);
  assert.deepEqual(lampLights(on, ["desk", lampId]), [], "a bulb he has called the same keeps the name");
  const [light] = lampLights(on);
  assert.deepEqual([light.id, light.name, light.role, light.adapter.kind], [lampId, lampName, "lamp", "lamp"]);
  assert.match(lampName, /^[a-z0-9]+(?: [a-z0-9]+){0,2}$/);
  const shown = jarvisLights({ jarvisLight: { on: true }, ...on }, { mode: () => "normal", locked: () => false });
  assert.ok(shown !== undefined, "the Jarvis light works with the lamp alone, no strip");
  shown.stop();
  const off = { ...on };
  const without = jarvisLights(off, { mode: () => "normal", locked: () => false });
  without?.heard("thinking");
  assert.equal(lampOf(off)?.state().look, null, "and only with its one switch on");
  without?.stop();
});

test("the lamp is in the room only while a gadget has the light fitted, in the lamps group, with LIGHTS on and no bulb or strip", async () => {
  const config = { picoGadgets: { on: true as const }, room: { strips: [], lights: { bulbs: [] }, wake: null } };
  const { room } = roomParts(config);
  assert.ok(room !== undefined);
  assert.deepEqual(room.lights(), []);
  assert.deepEqual(room.groups(), []);
  assert.equal(room.find("lamps")?.length, 0);
  assert.equal(room.find("wooden lamp"), null);
  let fitted = false;
  lampOf(config)?.fit(() => fitted);
  fitted = true;
  assert.deepEqual(room.lights().map((light) => light.id), [lampId]);
  assert.deepEqual(room.groups(), ["all", "lamps"]);
  for (const words of ["the wooden lamp", "the wooden light", "Wooden light", "my wooden lights"]) assert.deepEqual(room.find(words)?.map((light) => light.id), [lampId], words);
  assert.deepEqual([room.find("the wooden table"), room.find("the wooden strip")], [null, null]);
  assert.deepEqual(room.find("lamps")?.map((light) => light.id), [lampId]);
  assert.deepEqual(room.find("all")?.map((light) => light.id), [lampId]);
  assert.deepEqual(await room.list(), [{ id: lampId, name: lampName, kind: "lamp", role: "lamp", answering: false, on: null, brightness: null, warmth: null, colour: null }]);
  assert.deepEqual(await room.set(room.lights(), { on: true }), { changed: [], silent: [lampName] }, "a lamp that isn't answering is named as silent, like a bulb");
  assert.equal(roomParts({ room: config.room }).room?.lights().length, 0, "with Pico gadgets off there is no lamp");
  assert.equal(roomParts({ picoGadgets: { on: true as const } }).room, undefined, "and with LIGHTS off no room");
  const plain = createRoom([{ id: "desk", name: "desk", role: "lamp", adapter: { kind: "bulb", read: async () => null, set: async () => true } }]);
  assert.equal(plain.lights().length, 1, "a light with nothing to say about being there is always there");
  assert.ok((lightsWaiting as readonly string[]).includes("PICO_GADGETS"));
});

test("JARVIS_LIGHT needs a light to show on: the strip or the room box's lamp will do", () => {
  assert.deepEqual(readJarvisLight(false, { strip: false, lamp: false }), { settings: null, notAllowed: [] });
  assert.deepEqual(readJarvisLight(true, { strip: true }), { settings: { on: true }, notAllowed: [] });
  assert.deepEqual(readJarvisLight(true, { strip: false, lamp: true }), { settings: { on: true }, notAllowed: [] });
  assert.deepEqual(readJarvisLight(true, { strip: false, lamp: false }), { settings: null, notAllowed: [jarvisLightNeeds] });
  assert.deepEqual(readJarvisLight(true, { strip: false }), { settings: null, notAllowed: [jarvisLightNeeds] });
  assert.ok(jarvisLightNeeds.includes("WLED=on") && jarvisLightNeeds.includes("PICO_GADGETS=on"));
});

test("the wake-up light fades the lamp up in the morning and dims it towards bedtime, like a bulb and unlike a strip", async () => {
  const sets: Record<string, LightChange[]> = { lamp: [], strip: [] };
  const state = { lamp: { on: true, brightness: 80 }, strip: { on: true, brightness: 50 } };
  const light = (id: "lamp" | "strip", kind: LightAdapter["kind"]): RoomLight => ({
    id,
    name: id,
    role: kind === "strip" ? "strip" : "lamp",
    adapter: {
      kind,
      read: async () => ({ ...state[id], warmth: null, colour: null }),
      set: async (change) => {
        sets[id].push(change);
        state[id] = { on: change.on ?? true, brightness: change.brightness ?? state[id].brightness };
        return true;
      },
    },
  });
  let saved: MorningDay | "missing" = "missing";
  const world = { mode: "normal" };
  const morning = createMorning({ settings: { at: 7 * 60, days: ["mon", "tue", "wed", "thu", "fri"] }, store: { load: async () => saved, save: async (day) => void (saved = day) }, mode: () => world.mode });
  const wake = createWakeLight({ settings: { wakeMinutes: 20, windMinutes: 30 }, room: createRoom([light("lamp", "lamp"), light("strip", "strip")]), morning: (now) => morning.view(now), bedtimeFrom: 22 * 60 + 30, mode: () => world.mode, locked: () => false });
  await wake.tick(new Date("2026-12-21T22:00:00Z"));
  await wake.tick(new Date("2026-12-21T22:15:00Z"));
  assert.deepEqual(sets.lamp.at(-1), { brightness: 45 }, "the lamp dims with the bulbs");
  assert.deepEqual(sets.strip, [], "a strip keeps its mode colour");
  world.mode = "bedtime";
  await wake.tick(new Date("2026-12-21T22:30:10Z"));
  assert.deepEqual(sets.lamp.at(-1), { on: false });
  sets.lamp.length = 0;
  await wake.tick(new Date("2026-12-22T06:50:00Z"));
  assert.ok(sets.lamp.length === 1 && sets.lamp[0].brightness !== undefined && sets.lamp[0].brightness > 1, "and it fades up before the alarm with every other light");
});
