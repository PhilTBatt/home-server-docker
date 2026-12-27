import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { EventKind, Facts } from "../events/feed.js";
import type { LightChange, RoomLight } from "../lights/adapter.js";
import type { LightView } from "../lights/room.js";
import type { Mode } from "../modes/modes.js";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { createBoards } from "./boards.js";
import { createDoorLights, darkFrom } from "./door-lights.js";
import { createWallPresence } from "./presence.js";
import { createSensors } from "./sensors.js";
import { createWindowCold, openForMs, windowNote } from "./window-cold.js";

const start = Date.parse("2026-12-22T18:00:00.000Z");
const at = (minutes: number) => new Date(start + minutes * 60_000);

async function house() {
  const dir = await mkdtemp(join(tmpdir(), "sensor-rules-"));
  const boards = createBoards({ file: join(dir, "boards.json") });
  for (const [id, name, role] of [["room", "My room", "room"], ["room-door", "Door", "door"], ["room-window", "Window", "window"]] as const) await boards.add({ id, name, role }, at(0));
  const sensors = createSensors({ boards, file: null });
  const events: [EventKind, Facts][] = [];
  const state: { locked: boolean; mode: Mode | null } = { locked: false, mode: "normal" };
  return { boards, sensors, events, state, sink: { post: (kind: EventKind, facts: Facts = {}) => (events.push([kind, facts]), null) }, locked: () => state.locked, mode: () => state.mode };
}

function lights(start: Partial<Record<string, { on: boolean; answering?: boolean; role?: "ceiling" | "lamp" | "strip" }>>) {
  const now = new Map(Object.entries(start).map(([id, one]) => [id, { on: one?.on === true, answering: one?.answering !== false, role: one?.role ?? "lamp" }]));
  const sets: [string[], LightChange, string | undefined][] = [];
  const all = [...now].map(([id, one]) => ({ id, name: id, role: one.role, adapter: { kind: one.role === "strip" ? "strip" : "bulb" } }) as unknown as RoomLight);
  return {
    sets,
    now,
    room: {
      lights: () => all,
      list: async () => [...now].map(([id, one]) => ({ id, name: id, kind: "bulb", role: one.role, answering: one.answering, on: one.answering ? one.on : null, brightness: one.answering ? 100 : null, warmth: null, colour: null }) as LightView),
      set: async (asked: readonly RoomLight[], change: LightChange, by?: string) => {
        sets.push([asked.map((light) => light.id), change, by]);
        const changed = asked.filter((light) => now.get(light.id)?.answering === true);
        for (const light of changed) (now.get(light.id) as { on: boolean }).on = change.on === true;
        return { changed: changed.map((light) => light.name), silent: asked.filter((light) => !changed.includes(light)).map((light) => light.name) };
      },
    },
  };
}

test("motion in the room is a sign for the wall, and a room with no movement for the set minutes is empty until something moves", async () => {
  const { sensors, events, sink, locked, mode } = await house();
  const presence = createWallPresence({ sensors, minutes: 20, locked, mode, events: sink });
  assert.equal(presence.view(at(0)), null, "no board heard from yet, so the wall is left exactly as it was");
  sensors.take({ board: "room", uptime: 1, readings: { temp: 20, motion: true } }, at(0));
  assert.deepEqual(presence.view(at(0)), { moved: 1, empty: false });
  sensors.take({ board: "room", uptime: 61, readings: { temp: 20, motion: true } }, at(1));
  assert.deepEqual(presence.view(at(1)), { moved: 1, empty: false }, "still moving a minute later isn't a new sign");
  for (let minute = 2; minute <= 21; minute++) {
    sensors.take({ board: "room", uptime: minute * 60, readings: { temp: 20, motion: false } }, at(minute));
    presence.tick(at(minute));
    assert.deepEqual(presence.view(at(minute)), { moved: 1, empty: minute >= 21 }, `minute ${minute}: empty only 20 minutes after it last moved`);
  }
  assert.deepEqual(events, [["room.emptied", {}]]);
  presence.tick(at(22));
  assert.equal(events.length, 1, "said once");
  sensors.take({ board: "room", uptime: 9999, readings: { temp: 20, motion: true } }, at(22.5));
  assert.deepEqual(presence.view(at(22.5)), { moved: 2, empty: false });
  assert.deepEqual(events, [["room.emptied", {}], ["room.stirred", {}]]);
});

test("a sensor that never stops saying something's moving still gives the wall a sign every few minutes, inside the shortest time before it rests", async () => {
  const { sensors, sink, locked, mode } = await house();
  const presence = createWallPresence({ sensors, minutes: 20, locked, mode, events: sink });
  let signs = 0;
  let last = -1;
  let since = 0;
  for (let minute = 0; minute <= 60; minute++) {
    sensors.take({ board: "room", uptime: minute * 60 + 1, readings: { motion: true } }, at(minute));
    const now = presence.view(at(minute))?.moved ?? -1;
    since = now === last ? since + 1 : 0;
    if (now !== last) signs += 1;
    last = now;
    assert.ok(since < 5, `minute ${minute}: ${since} minutes with no sign, and WALL_STANDBY can be 5`);
  }
  assert.equal(signs, 16);
});

test("the wall rule does nothing in bedtime or away mode or in lockdown, lets a board that's gone quiet decide nothing, and ignores every other board", async () => {
  const { sensors, events, sink, state, locked, mode } = await house();
  const presence = createWallPresence({ sensors, minutes: 5, locked, mode, events: sink });
  sensors.take({ board: "room-door", uptime: 1, readings: { open: true } }, at(0));
  assert.equal(presence.view(at(0)), null, "a door isn't the room");
  sensors.take({ board: "room", uptime: 1, readings: { temp: 20, motion: false } }, at(0));
  for (let minute = 1; minute <= 6; minute++) sensors.take({ board: "room", uptime: minute * 60, readings: { motion: false } }, at(minute));
  for (const held of ["bedtime", "away"] as const) {
    state.mode = held;
    presence.tick(at(6));
    assert.equal(presence.view(at(6)), null, held);
  }
  assert.deepEqual(events, [], "going empty while he's asleep or out isn't said");
  state.mode = "guest";
  assert.deepEqual(presence.view(at(6)), { moved: 0, empty: true }, "with guests here the room still behaves as a room");
  state.mode = "normal";
  state.locked = true;
  assert.equal(presence.view(at(6)), null);
  sensors.take({ board: "room", uptime: 999, readings: { motion: true } }, at(7));
  assert.deepEqual(events, [], "nothing acts in lockdown");
  state.locked = false;
  assert.deepEqual(presence.view(at(7)), { moved: 1, empty: false });
  assert.equal(presence.view(at(13)), null, "not heard from for five minutes: the wall goes back to its own rule");
  presence.tick(at(40));
  assert.equal(presence.view(at(40)), null);
  sensors.take({ board: "room", uptime: 1, readings: { motion: false } }, at(41));
  presence.tick(at(41));
  assert.deepEqual(presence.view(at(41)), { moved: 1, empty: false }, "a board coming back never starts as an empty room");
  presence.stop();
  sensors.take({ board: "room", uptime: 61, readings: { motion: true } }, at(42));
  assert.deepEqual(presence.view(at(42)), { moved: 1, empty: false }, "stopped, it hears nothing more");
});

test("the door opening after dark turns the room's bulbs on, once, only when they're all off, and leaves the strips alone", async () => {
  const { sensors, events, sink, locked, mode } = await house();
  const lit = lights({ "big-light": { on: false, role: "ceiling" }, desk: { on: false }, strip: { on: true, role: "strip" } });
  let dark: boolean | null = true;
  const rule = createDoorLights({ sensors, room: lit.room, dark: () => dark, locked, mode, events: sink });
  rule.stop();
  const door = async (open: boolean, minute: number) => {
    const heard: Parameters<typeof rule.onReading>[0][] = [];
    const stop = sensors.onReading((reading) => heard.push(reading));
    sensors.take({ board: "room-door", uptime: minute * 60, readings: { open } }, at(minute));
    stop();
    return rule.onReading(heard[0]);
  };
  assert.equal(await door(true, 0), "not opened", "the first thing a board says isn't a door opening");
  assert.equal(await door(true, 1), "not opened", "still open isn't opening");
  assert.equal(await door(false, 2), "not opened");
  assert.equal(await door(true, 3), "lit");
  assert.deepEqual(lit.sets, [[["big-light", "desk"], { on: true }, "hand"]]);
  assert.deepEqual(events, [["door.lit", { count: 2 }]]);
  await door(false, 4);
  assert.equal(await door(true, 5), "on already", "a light he's put on is his to keep as it is");
  lit.now.set("big-light", { on: false, answering: true, role: "ceiling" });
  await door(false, 6);
  assert.equal(await door(true, 7), "on already", "even one lamp on counts");
  lit.now.set("desk", { on: false, answering: true, role: "lamp" });
  dark = false;
  await door(false, 8);
  assert.equal(await door(true, 9), "light");
  dark = null;
  await door(false, 10);
  assert.equal(await door(true, 11), "light", "not knowing whether it's dark is a no");
  assert.equal(lit.sets.length, 1);
  dark = true;
  await door(false, 12);
  assert.equal(await door(true, 72), "not opened", "a door opened some time in the hour its board was cut off hasn't opened just now");
  await door(false, 73);
  assert.equal(await door(true, 74), "lit", "the next real opening counts again");
  lit.sets.length = 0;
  lit.now.set("desk", { on: false, answering: true, role: "lamp" });
  sensors.take({ board: "room-window", uptime: 1, readings: { open: false } }, at(11));
  const heard: Parameters<typeof rule.onReading>[0][] = [];
  sensors.onReading((reading) => heard.push(reading));
  sensors.take({ board: "room-window", uptime: 61, readings: { open: true } }, at(12));
  dark = true;
  assert.equal(await rule.onReading(heard[0]), "not opened", "a window isn't a door");
});

test("the door rule holds in bedtime, away and lockdown, works with guests, and says nothing when no bulb answers", async () => {
  const { sensors, events, sink, state, locked, mode } = await house();
  const lit = lights({ desk: { on: false } });
  const rule = createDoorLights({ sensors, room: lit.room, dark: () => true, locked, mode, events: sink });
  let minute = 0;
  const opens = async () => {
    const heard: Parameters<typeof rule.onReading>[0][] = [];
    const stop = sensors.onReading((reading) => heard.push(reading));
    sensors.take({ board: "room-door", uptime: 1, readings: { open: false } }, at(minute++));
    sensors.take({ board: "room-door", uptime: 1, readings: { open: true } }, at(minute++));
    stop();
    return rule.onReading(heard[1]);
  };
  rule.stop();
  for (const held of ["bedtime", "away"] as const) {
    state.mode = held;
    assert.equal(await opens(), "held", held);
  }
  state.mode = "normal";
  state.locked = true;
  assert.equal(await opens(), "held", "lockdown");
  state.locked = false;
  assert.deepEqual([lit.sets, events], [[], []]);
  lit.now.set("desk", { on: false, answering: false, role: "lamp" });
  assert.equal(await opens(), "silent", "the wall switch is off: nothing to switch, nothing said");
  assert.deepEqual(events, []);
  lit.now.set("desk", { on: false, answering: true, role: "lamp" });
  state.mode = "guest";
  assert.equal(await opens(), "lit");
  const strips = lights({ strip: { on: false, role: "strip" } });
  const only = createDoorLights({ sensors, room: strips.room, dark: () => true, locked, mode });
  only.stop();
  const heard: Parameters<typeof rule.onReading>[0][] = [];
  sensors.onReading((reading) => heard.push(reading));
  sensors.take({ board: "room-door", uptime: 1, readings: { open: false } }, at(minute++));
  sensors.take({ board: "room-door", uptime: 1, readings: { open: true } }, at(minute++));
  assert.equal(await only.onReading(heard[1]), "lit", "with no bulbs at all, the strips are the room's lights");
  assert.deepEqual(strips.sets[0][0], ["strip"]);
});

test("dark is the sky's own word when the sky is on, else today's sunrise and sunset, else unknown", () => {
  assert.deepEqual(["day", "twilight", "night"].map((word) => darkFrom({ sky: () => word as "day" })(at(0))), [false, true, true]);
  const today = () => ({ sunrise: "2026-12-22T08:20:00.000Z", sunset: "2026-12-22T15:50:00.000Z" });
  assert.deepEqual([new Date("2026-12-22T07:00:00Z"), new Date("2026-12-22T12:00:00Z"), new Date("2026-12-22T15:50:00Z"), new Date("2026-12-22T23:00:00Z")].map(darkFrom({ today })), [true, false, true, true]);
  assert.equal(darkFrom({})(at(0)), null);
  assert.equal(darkFrom({ today: () => null })(at(0)), null);
  assert.equal(darkFrom({ today: () => ({ sunrise: null, sunset: "2026-12-22T15:50:00.000Z" }) })(at(0)), null);
  assert.equal(darkFrom({ today: () => ({ sunrise: "soon", sunset: "later" }) })(at(0)), null);
});

test("a window open ten minutes while it's colder outside than the setting sends one ping for that opening", async () => {
  const { sensors, events, sink, locked } = await house();
  const sent: Notification[] = [];
  let outside: number | null = 4.4;
  const rule = createWindowCold({ sensors, outside: () => outside, below: 8, send: async (note) => void sent.push(note), locked, events: sink });
  const says = (open: boolean, minute: number) => sensors.take({ board: "room-window", uptime: minute * 60, readings: { open } }, at(minute));
  says(false, 0);
  assert.equal(await rule.tick(at(0)), 0);
  says(true, 1);
  for (let minute = 2; minute <= 10; minute++) {
    says(true, minute);
    assert.equal(await rule.tick(at(minute)), 0, `minute ${minute}: not yet ten minutes`);
  }
  says(true, 11);
  assert.equal(await rule.tick(at(11)), 1);
  assert.deepEqual(sent, [{ title: "Your window's open and it's cold out", message: "Open since 18:01, and it's 4\u00b0C outside.", tags: "snowflake", click: appLinks.sensors }]);
  assert.deepEqual(events, [["window.cold", {}]]);
  for (let minute = 12; minute < 40; minute++) {
    says(true, minute);
    assert.equal(await rule.tick(at(minute)), 0, "one ping an opening");
  }
  says(false, 40);
  await rule.tick(at(40));
  says(true, 41);
  says(true, 52);
  assert.equal(await rule.tick(at(52)), 1, "shut and opened again is a new opening");
  assert.equal(sent.length, 2);
  assert.equal(openForMs, 600_000);
  assert.equal(windowNote(at(0), -2.6, true).title, "A window's open and it's cold out");
  assert.equal(windowNote(at(0), -2.6, true).message, "Open since 18:00, and it's -3\u00b0C outside.");
});

test("an opening he's been pinged about isn't pinged again when its board goes quiet and comes back, or when the hub restarts", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sensor-told-"));
  const { boards, events, sink, locked } = await house();
  const file = join(dir, "readings.json");
  const sent: Notification[] = [];
  const begin = async () => {
    const sensors = createSensors({ boards, file });
    await sensors.load();
    return { sensors, rule: createWindowCold({ sensors, outside: () => 2, below: 8, send: async (note) => void sent.push(note), locked, events: sink }) };
  };
  const says = (sensors: Awaited<ReturnType<typeof begin>>["sensors"], open: boolean, minute: number) => sensors.take({ board: "room-window", uptime: minute * 60, readings: { open } }, at(minute));
  const first = await begin();
  for (const [open, minute] of [[false, 0], [true, 1], [true, 11]] as const) says(first.sensors, open, minute);
  assert.equal(await first.rule.tick(at(11)), 1);
  assert.equal(await first.rule.tick(at(20)), 0, "gone quiet");
  says(first.sensors, true, 30);
  assert.equal(await first.rule.tick(at(30)), 0, "back, and still the same opening");
  await first.sensors.tick(at(31));
  const after = await begin();
  says(after.sensors, true, 32);
  assert.equal(await after.rule.tick(at(32)), 0, "the hub restarted, and still the same opening");
  says(after.sensors, false, 33);
  says(after.sensors, true, 34);
  says(after.sensors, true, 44);
  assert.equal(await after.rule.tick(at(44)), 1, "shut and opened again is a new one");
  assert.deepEqual([sent.length, events.length], [2, 2]);
});

test("no ping when it isn't cold, when the temperature isn't known, in lockdown, or from a window not heard from; a ping that couldn't be sent is tried again", async () => {
  const { sensors, events, sink, state, locked } = await house();
  const sent: Notification[] = [];
  let outside: number | null = 8;
  let failing = false;
  const rule = createWindowCold({ sensors, outside: () => outside, below: 8, send: async (note) => {
    if (failing) throw new Error("no network");
    sent.push(note);
  }, locked, events: sink });
  sensors.take({ board: "room-window", uptime: 1, readings: { open: false } }, at(0));
  sensors.take({ board: "room-window", uptime: 61, readings: { open: true } }, at(1));
  sensors.take({ board: "room-window", uptime: 900, readings: { open: true } }, at(15));
  assert.equal(await rule.tick(at(15)), 0, "8 degrees isn't below 8");
  outside = null;
  assert.equal(await rule.tick(at(15)), 0, "the forecast hasn't answered");
  outside = 2;
  state.locked = true;
  assert.equal(await rule.tick(at(15)), 0, "lockdown");
  state.locked = false;
  assert.equal(await rule.tick(at(21)), 0, "not heard from for five minutes, so its open may be stale");
  sensors.take({ board: "room-window", uptime: 1500, readings: { open: true } }, at(25));
  failing = true;
  assert.equal(await rule.tick(at(25)), 0);
  assert.deepEqual([sent, events], [[], []]);
  failing = false;
  assert.equal(await rule.tick(at(26)), 1, "it turned cold while the window was already open, and the first try failed: it still pings once");
  assert.equal(await rule.tick(at(27)), 0);
  assert.equal(sent.length, 1);
});
