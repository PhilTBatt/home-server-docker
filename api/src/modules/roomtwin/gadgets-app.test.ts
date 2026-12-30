import assert from "node:assert/strict";
import { readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { fromServer, gadgetsApp, hub, jarvis, overHttps, page, phone, wall } from "../gadgets/test-app.js";
import { gadgetUnknown, gadgetsGuest, gadgetsLocked } from "../gadgets/routes.js";
import type { RoomGadget } from "./gadgets.js";
import { draftsOnly, gadgetNotPlaced, roomGadgetsDamaged, roomGadgetsNotRead } from "./routes.js";
import { roomTwinOff, spotHelp } from "./settings.js";

const on = { ROOM_TWIN: "on", WALL_ROOM_TWIN: "on", PICO_GADGETS: "on", SENSORS: "on" };
const spot = { x: 120, y: 80, z: 74 };
const tap = { cookies: phone, headers: page };

async function stand(settings: Record<string, string> = on, more: { dir?: string; locked?: boolean } = {}) {
  let at = Date.parse("2026-12-29T12:00:00.000Z");
  const made = await gadgetsApp(settings, { ...more, now: () => new Date(at) });
  const add = async (name: string, kind: "roombox" | "pad") => {
    const added = await made.gadgets.add({ name, kind }, new Date(at));
    assert.ok(typeof added === "object");
    return { id: added.gadget.id, token: added.token };
  };
  const list = async () => (await made.app.inject({ url: "/room-twin/gadgets", ...tap })).json().gadgets as RoomGadget[];
  const put = async (id: string, payload: unknown = spot, who: object = tap) => {
    const reply = await made.app.inject({ method: "PUT", url: `/room-twin/gadgets/${id}`, payload: payload as object, ...who });
    return [reply.statusCode, reply.json()];
  };
  const takeOut = async (id: string, who: object = tap) => {
    const reply = await made.app.inject({ method: "DELETE", url: `/room-twin/gadgets/${id}`, ...who });
    return [reply.statusCode, reply.json()];
  };
  return { ...made, add, list, put, takeOut, later: (ms: number) => void (at += ms), saved: join(made.dir, "room-gadgets.json") };
}

test("the phone places a gadget, moves it and takes it out, without touching the room's own file", async () => {
  const it = await stand();
  const box = await it.add("Room box", "roombox");
  await it.app.inject({ method: "PUT", url: "/room-twin/room", headers: hub, payload: { width: 400, depth: 500, height: 250 } });
  const room = await readFile(join(it.dir, "room-twin.json"), "utf8");
  const reply = await it.app.inject({ url: "/room-twin/gadgets", ...tap });
  assert.equal(reply.headers["cache-control"], "no-store");
  assert.deepEqual(reply.json(), { guest: false, gadgets: [{ id: box.id, name: "Room box", kind: "roombox", place: null, on: null, heardAt: null, setUp: false, update: false, readings: null }] });
  assert.deepEqual(await it.put(box.id), [200, { ok: true }]);
  assert.deepEqual((await it.list())[0]?.place, spot);
  assert.equal((await stat(it.saved)).mode & 0o777, 0o600);
  assert.deepEqual(await it.put(box.id, { x: 1, y: 2 }), [400, { error: spotHelp }]);
  assert.deepEqual(await it.put("ghost-1"), [404, gadgetUnknown]);
  assert.deepEqual(await it.put("Not_An_Id"), [404, gadgetUnknown]);
  assert.deepEqual(await it.takeOut(box.id), [200, { ok: true }]);
  assert.deepEqual(await it.takeOut(box.id), [404, gadgetNotPlaced]);
  assert.equal(await readFile(join(it.dir, "room-twin.json"), "utf8"), room);
  await it.app.close();
});

test("Jarvis's token only reads where gadgets are, and the wall's token reaches none of it", async () => {
  const it = await stand();
  const box = await it.add("Room box", "roombox");
  await it.put(box.id);
  assert.equal((await it.app.inject({ url: "/room-twin/gadgets", headers: jarvis })).json().gadgets.length, 1);
  assert.deepEqual([await it.put(box.id, { x: 0, y: 0, z: 0 }, { headers: jarvis }), await it.takeOut(box.id, { headers: jarvis })], [[403, draftsOnly], [403, draftsOnly]]);
  assert.equal((await it.app.inject({ url: "/room-twin/gadgets", headers: wall })).statusCode, 401);
  assert.deepEqual([(await it.put(box.id, spot, { headers: wall }))[0], (await it.takeOut(box.id, { headers: wall }))[0]], [401, 401]);
  assert.deepEqual((await it.list())[0]?.place, spot);
  await it.app.close();
});

test("with ROOM_TWIN off, in guest mode and in a lockdown nothing is given or changed", async () => {
  const off = await stand({ PICO_GADGETS: "on" });
  const lone = await off.add("Room box", "roombox");
  assert.deepEqual((await off.app.inject({ url: "/room-twin/gadgets", ...tap })).json(), roomTwinOff);
  assert.deepEqual([await off.put(lone.id), await off.takeOut(lone.id)], [[404, roomTwinOff], [404, roomTwinOff]]);
  await off.app.close();

  const it = await stand();
  const box = await it.add("Room box", "roombox");
  await it.put(box.id);
  await it.modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.deepEqual((await it.app.inject({ url: "/room-twin/gadgets", ...tap })).json(), { guest: true, gadgets: [] });
  assert.deepEqual([await it.put(box.id), await it.takeOut(box.id)], [[409, gadgetsGuest], [409, gadgetsGuest]]);
  await it.app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "room", by: "words" } });
  assert.deepEqual((await it.app.inject({ url: "/wall/pages/room", headers: hub })).json().details.gadgets, []);
  await it.app.close();

  const locked = await stand(on, { locked: false });
  const shut = await locked.add("Room box", "roombox");
  assert.deepEqual(await locked.put(shut.id), [200, { ok: true }]);
  await locked.app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "room", by: "words" } });
  const onWall = async () => (await locked.app.inject({ url: "/wall/pages/room", headers: hub })).json().details.gadgets.length;
  assert.equal(await onWall(), 1);
  await locked.lockdown?.lock("phone", new Date());
  assert.deepEqual((await locked.app.inject({ url: "/wall/pages/room", headers: hub })).json().details.gadgets, []);
  const read = await locked.app.inject({ url: "/room-twin/gadgets", ...tap });
  assert.deepEqual([read.statusCode, read.json()], [423, gadgetsLocked]);
  assert.deepEqual([await locked.put(shut.id), await locked.takeOut(shut.id)], [[423, gadgetsLocked], [423, gadgetsLocked]]);
  await locked.app.close();
});

test("a removed gadget's place isn't handed to the next one with its id, and a new token keeps the place", async () => {
  const it = await stand();
  const box = await it.add("Room box", "roombox");
  await it.put(box.id);
  assert.notEqual(await it.gadgets.reissue(box.id, new Date("2026-12-29T13:00:00.000Z")), box.token);
  assert.deepEqual((await it.list())[0]?.place, spot);
  assert.equal(await it.gadgets.remove(box.id), "removed");
  const next = await it.add("Another box", "roombox");
  assert.equal(next.id, box.id);
  assert.equal((await it.list())[0]?.place, null);
  await it.app.close();
});

test("with the gadgets' own file unreadable, taking one gadget out keeps the other's place", async () => {
  const before = await stand();
  const box = await before.add("Room box", "roombox");
  const pad = await before.add("Sofa pad", "pad");
  await before.put(box.id);
  await before.put(pad.id);
  await before.app.close();
  await writeFile(before.file, "{");
  const it = await stand(on, { dir: before.dir });
  assert.deepEqual(await it.list(), []);
  assert.deepEqual(await it.takeOut(box.id), [200, { ok: true }]);
  assert.deepEqual(JSON.parse(await readFile(it.saved, "utf8")).places, [{ id: pad.id, ...spot }]);
  await it.app.close();
});

test("a Pico gadget is on for 90 seconds after it's heard, says when an update waits, and shows its readings only while its board is fresh", async () => {
  const it = await stand();
  const box = await it.add("Room box", "roombox");
  const mine = overHttps(box.token);
  const facts = async () => (({ on, heardAt, update }) => ({ on, heardAt, update }))((await it.list())[0] as RoomGadget);
  assert.deepEqual(await facts(), { on: null, heardAt: null, update: false });
  await it.app.inject({ url: "/gadgets/update?have=0123456789ab", headers: mine });
  assert.equal((await it.app.inject({ method: "POST", url: "/gadgets/readings", headers: mine, payload: { v: 1, board: box.id, uptime: 12, readings: { temp: 20.5, humidity: 40 } } })).statusCode, 204);
  assert.deepEqual((await it.list())[0]?.readings, { temperature: 20.5, humidity: 40, light: null, open: null, moving: null });
  it.later(89_999);
  assert.deepEqual(await facts(), { on: true, heardAt: "2026-12-29T12:00:00.000Z", update: true });
  it.later(1);
  assert.deepEqual(await facts(), { on: false, heardAt: "2026-12-29T12:00:00.000Z", update: true });
  assert.equal((await it.list())[0]?.readings?.temperature, 20.5);
  it.later(5 * 60_000);
  assert.equal((await it.list())[0]?.readings, null);
  assert.equal((await it.list())[0]?.setUp, false);
  await it.gadgets.reissue(box.id, new Date("2026-12-29T13:00:00.000Z"));
  assert.equal((await it.list())[0]?.setUp, true);
  await it.app.close();
});

test("a pad is on only while its service says one's plugged in, and never waits to be set up", async () => {
  const it = await stand();
  const pad = await it.add("Sofa pad", "pad");
  const tell = (pads: unknown) => it.app.inject({ method: "POST", url: "/gadgets/pads", headers: fromServer(pad.token), payload: { pads } });
  const seen = async () => (({ on, setUp }) => [on, setUp])((await it.list())[0] as RoomGadget);
  assert.deepEqual(await seen(), [null, true]);
  await tell([{ from: "Example USB pad", name: "Example USB pad" }]);
  assert.deepEqual(await seen(), [true, true]);
  await it.app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(pad.token), payload: { boot: "bootbootboot", n: 1, ago: 5, button: "a", action: "down" } });
  await tell([]);
  assert.deepEqual(await seen(), [false, true], "heard a moment ago, but unplugged");
  await it.app.close();
});

test("the wall's room page carries only the placed gadgets, and still draws the room when their file is damaged", async () => {
  const it = await stand();
  const box = await it.add("Room box", "roombox");
  await it.add("Other box", "roombox");
  await it.put(box.id);
  await it.app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "room", by: "words" } });
  const details = (await it.app.inject({ url: "/wall/pages/room", headers: wall })).json().details;
  assert.equal(details.kind, "room");
  assert.deepEqual(details.gadgets, (await it.list()).filter((one) => one.id === box.id));
  await it.app.close();

  const hurt = await stand();
  const one = await hurt.add("Room box", "roombox");
  await writeFile(hurt.saved, "{");
  for (const [method, url] of [["GET", "/room-twin/gadgets"], ["PUT", `/room-twin/gadgets/${one.id}`], ["DELETE", `/room-twin/gadgets/${one.id}`]] as const) {
    const reply = await hurt.app.inject({ method, url, ...tap, ...(method === "PUT" ? { payload: spot } : {}) });
    assert.deepEqual([reply.statusCode, reply.json()], [500, roomGadgetsDamaged], method);
  }
  assert.equal(await readFile(hurt.saved, "utf8"), "{");
  assert.match(roomGadgetsDamaged.error, /api\/data\/room-gadgets\.json/);
  assert.equal("damaged" in roomGadgetsNotRead, false);
  await hurt.app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "room", by: "words" } });
  const still = (await hurt.app.inject({ url: "/wall/pages/room", headers: wall })).json().details;
  assert.deepEqual([still.kind, still.gadgets], ["room", []]);
  await hurt.app.close();
});
