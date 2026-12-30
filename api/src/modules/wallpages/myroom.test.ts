import assert from "node:assert/strict";
import { test } from "node:test";
import type { LightView } from "../lights/room.js";
import type { BoardView } from "../sensors/sensors.js";
import type { LookAsk, LookPage } from "../look/types.js";
import { degrees, myroomLook, warmth, type MyRoomParts } from "./myroom.js";

const ask: LookAsk = { tab: null, guest: false, now: new Date("2026-12-22T18:25:00Z"), picked: null };
const light = (role: LightView["role"], more: Partial<LightView> = {}): LightView => ({ id: role, name: role === "ceiling" ? "ceiling light" : "lamp", kind: "tasmota", role, answering: true, on: false, brightness: null, warmth: null, colour: null, ...more }) as LightView;
const board = (role: BoardView["role"], more: Partial<BoardView> = {}): BoardView => ({ id: role, name: role, role, heardAt: null, quiet: false, temp: null, humidity: null, light: null, pressure: null, motion: null, open: null, trend: [], ...more }) as BoardView;
const open = (now: boolean) => ({ now, since: null }) as unknown as BoardView["open"];
const read = async (parts: MyRoomParts, more: Partial<LookAsk> = {}) => (await myroomLook(parts)?.({ ...ask, ...more })) as LookPage;
const body = (page: LookPage) => page.tabs[0]?.body;

test("how warm it is, the window and the lights are all on it, in plain words", async () => {
  const page = await read({ lights: async () => [light("lamp", { on: true, brightness: 40 }), light("ceiling")], boards: () => [board("room", { temp: 20.4, humidity: 48 }), board("window", { open: open(false) })] });
  assert.deepEqual([body(page)?.big, body(page)?.sub, body(page)?.rows], ["20.5°", "Lamp’s on and the window’s shut.", [["Damp in the air", "48%"], ["Lights on", "1 of 2"]]]);
  assert.deepEqual(body(page)?.draw, { kind: "room", lamp: 0.4, big: 0, open: false, cards: [["Warm enough", "20.5°", "next"], ["Window", "Shut", "field"], ["Lamp", "40%", "next"], ["Big light", "Off", "soft"]] });
});

test("a board that's gone quiet and a light that doesn't answer say so, never shut or off", async () => {
  const page = await read({ lights: async () => [light("lamp", { answering: false, on: null })], boards: () => [board("window", { quiet: true, open: open(false) })] });
  assert.deepEqual(body(page)?.draw?.cards, [["Window", "No answer", "field"], ["Lamp", "No answer", "soft"]]);
  assert.ok(!/shut|open/.test(body(page)?.sub ?? ""));
});

test("one half failing leaves the other, both failing is a failure, and nothing set up is no page", async () => {
  const half = await read({ lights: async () => { throw new Error("no"); }, boards: () => [board("room", { temp: 18 })] });
  assert.deepEqual([body(half)?.state, body(half)?.big], ["ok", "18°"]);
  const none = await read({ lights: async () => { throw new Error("no"); }, boards: () => { throw new Error("no"); } });
  assert.equal(body(none)?.state, "failed");
  assert.equal(body(await read({ boards: () => [] }))?.state, "empty");
  assert.equal(myroomLook({}), undefined);
});

test("the light the Nunchuk has picked is the one drawn and ringed, all of them ring both, and with no lights the page is as it was", async () => {
  const lights = [light("ceiling", { id: "big", name: "big light" }), light("lamp", { id: "desk", name: "desk lamp", on: true, brightness: 40 }), light("strip", { id: "shelf", name: "shelf strip by the bed", on: true, brightness: 70 })];
  const draw = async (picked: string | null) => body(await read({ lights: async () => lights, picked: () => picked, boards: () => [board("room", { temp: 20 })] }))?.draw as { lamp: number; cards: string[][]; picked: unknown };
  assert.equal((await draw(null)).picked, null);
  const shelf = await draw("shelf");
  assert.deepEqual([shelf.lamp, shelf.cards[1], shelf.picked], [0.7, ["Shelf strip by the bed", "70%", "next"], { lamp: 1, big: null }]);
  assert.deepEqual((await draw("big")).picked, { lamp: null, big: 2 });
  assert.deepEqual((await draw("all")).picked, { lamp: 1, big: 2 });
  assert.equal("picked" in (body(await read({ lights: async () => [], picked: () => null, boards: () => [board("room", { temp: 20 })] }))?.draw ?? {}), false);
});

test("a guest is given nothing, without a light or a board being asked", async () => {
  let asked = 0;
  const page = await read({ lights: async () => (asked++, []), boards: () => (asked++, []) }, { guest: true });
  assert.deepEqual([page.tabs, asked], [[], 0]);
});

test("half degrees, a real minus and a word for each warmth", () => {
  assert.deepEqual([degrees(20.26), degrees(-1.5), degrees(19)], ["20.5°", "−1.5°", "19°"]);
  assert.deepEqual([10, 17, 20, 27].map(warmth), ["Cold", "A bit cool", "Warm enough", "Warm"]);
});
