import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { sessionsOn, testSessions } from "../auth/test-phone.js";
import { fewest, gadgetsApp, hub, jarvis, page, phone, wall } from "../gadgets/test-app.js";
import { createGadgets } from "../gadgets/gadgets.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { importKind } from "./import.js";
import type { RoomLive } from "./live.js";
import { draftsOnly, roomGuest, roomLocked } from "./routes.js";

const on = { ROOM_TWIN: "on", WALL_ROOM_TWIN: "on", PROJECTOR: "on", PROJECTOR_HOST: "192.168.50.20", PRINTER: "on", FORECAST: "on", FORECAST_LATITUDE: "10.00", FORECAST_LONGITUDE: "20.00" };
const tap = { cookies: phone, headers: page };
const room = { floor: "#112233", walls: "#aabbcc", ceiling: "#ffffff" };
const item = { id: "desk1", kind: "desk", name: "Example desk", x: 200, y: 100, z: 0, width: 140, depth: 70, height: 75, turn: 0 };
const brought = { kind: importKind, v: 1, room: { width: 420, depth: 360, height: 250 }, looks: room, layouts: [{ name: "Example", items: [item], colours: { desk1: "#ff0000" } }], current: 0 };

async function stand(settings: Record<string, string> = on, locked?: boolean) {
  const clock = { at: Date.now() };
  const asked = { playing: 0, doctor: 0, tv: 0 };
  const status = () => (asked.tv++, { paired: true, pairedAt: null, busy: null, on: true, onSeenAt: new Date(clock.at).toISOString(), problem: null });
  const playing = { active: true, playing: true, item: { kind: "track" as const, name: "Example Song", by: ["Example Band"], album: null, uri: "spotify:track:made-up", durationMs: 200_000 }, progressMs: 1000, device: null, shuffle: null, repeat: null, context: null };
  const dir = await mkdtemp(join(tmpdir(), "room-live-"));
  const config = readConfig({ ...fewest, ...sessionsOn, ...settings, ...(locked === undefined ? {} : { LOCKDOWN: "on" }) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const lockdown = locked === undefined ? undefined : createLockdown({ file: lockdownPath(dir) });
  await lockdown?.load();
  if (locked === true) await lockdown?.lock("phone", new Date());
  const gadgets = createGadgets({ file: join(dir, "gadgets.json") });
  await gadgets.load();
  const app = await buildApp({
    logger: false,
    loginSessions: testSessions(),
    config,
    modes,
    lockdown,
    gadgets: { gadgets, file: join(dir, "gadgets.json"), buttonsFile: join(dir, "gadget-buttons.json"), partsFile: join(dir, "gadget-parts.json"), waitMs: 60 },
    roomTwinFile: join(dir, "room-twin.json"),
    roomGadgetsFile: join(dir, "room-gadgets.json"),
    wallNow: () => clock.at,
    printerDir: dir,
    tvs: [{ id: "example-tv", name: "Example TV", remote: { status } as never }],
    sky: { page: () => ({ sunAlt: -30, stars: [], lines: [] }), summary: () => ({ sunAlt: -30 }) } as never,
    wallSources: {
      playing: async () => (asked.playing++, playing),
      doctor: async () => (asked.doctor++, { state: "warn", summary: "", checkedAt: new Date(clock.at).toISOString(), checks: [{ name: "Backup", state: "warn", detail: "", next: null }] }),
      problems: async () => [],
      backup: async () => ({ lastRun: null }) as never,
    },
  });
  const made = { app, modes, lockdown, dir, gadgets };
  const live = async (who: object = tap) => (await made.app.inject({ url: "/room-twin/live", ...who })).json() as RoomLive;
  const open = (name: string) => made.app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: name, by: "words" } });
  const draw = (who: object = { headers: wall }) => made.app.inject({ url: "/wall", ...who });
  const send = async (method: "PUT" | "POST", url: string, payload: object, who: object = tap) => (({ statusCode, json }) => [statusCode, json()])(await made.app.inject({ method, url, payload, ...who }));
  return { ...made, clock, asked, live, open, draw, send };
}

test("the live room asks nothing new of Spotify, has the doctor look when nobody has lately, and shows the wall's page on the TV only once a screen has drawn it lately", async () => {
  const it = await stand();
  const before = await it.live();
  assert.deepEqual(before.tv, { state: "on", title: "", under: "" });
  assert.deepEqual(before.server, { state: "unknown", words: "No alerts, but not checked lately" });
  assert.deepEqual((await it.live()).server, { state: "warn", words: "Backup needs a look" }, "with no wall on");
  assert.deepEqual(before.printer, { state: "unknown", percent: null, words: "Waiting for its settings" });
  assert.deepEqual([before.guest, before.sky?.words, before.sky?.stars], [false, "Night", true]);
  assert.deepEqual([it.asked.playing, it.asked.doctor], [0, 1]);
  await it.draw({ headers: hub });
  await it.draw({ headers: jarvis });
  assert.equal((await it.live()).tv?.title, "", "the hub's token and Jarvis's aren't a screen");
  await it.draw();
  const asked = { ...it.asked };
  const after = await it.live();
  assert.deepEqual(after.tv, { state: "on", title: "Home", under: "Example Song · Example Band" });
  assert.deepEqual(after.server, { state: "warn", words: "Backup needs a look" });
  await it.open("room");
  assert.equal((await it.live()).tv?.title, "Your room in 3D");
  assert.deepEqual([it.asked.playing, it.asked.doctor], [asked.playing, asked.doctor], "only what was read already");
  it.clock.at += 90_001;
  assert.deepEqual((await it.live()).tv, { state: "on", title: "", under: "" });
  await it.draw({ cookies: phone });
  assert.equal((await it.live()).tv?.title, "Your room in 3D", "a screen signed in with the login counts");
  it.clock.at += 31 * 60_000;
  await it.draw();
  assert.equal((await it.live()).tv?.title, "Home", "a page whose time is up has gone back to Home");
  assert.doesNotMatch(JSON.stringify(await it.live()), /192\.168|example-tv/);
  await it.app.close();
});

test("the live room is there for the phone and Jarvis, never the wall's token, and a 404 with ROOM_TWIN off", async () => {
  const it = await stand();
  assert.equal((await it.live({ headers: jarvis })).guest, false);
  assert.equal((await it.app.inject({ url: "/room-twin/live", headers: wall })).statusCode, 401);
  await it.app.close();
  const off = await stand({});
  assert.equal((await off.app.inject({ url: "/room-twin/live", ...tap })).statusCode, 404);
  await off.app.close();
});

test("with nothing switched on that could tell it, each part is null", async () => {
  const it = await gadgetsApp({ ROOM_TWIN: "on", WALL_TOKEN: "" });
  const live = (await it.app.inject({ url: "/room-twin/live", ...tap })).json() as RoomLive;
  assert.deepEqual([live.sky, live.tv, live.printer], [null, null, null]);
  await it.app.close();
});

test("a guest and a lockdown get the sky only, on the phone and the wall, and the TVs aren't even looked at", async () => {
  const it = await stand();
  await it.draw();
  await it.open("room");
  const onWall = async (made: Awaited<ReturnType<typeof stand>>) => (await made.app.inject({ url: "/wall/pages/room", headers: hub })).json().details;
  assert.equal((await onWall(it)).live.tv.title, "Your room in 3D");
  await it.modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  it.asked.tv = 0;
  await it.open("room");
  for (const live of [await it.live(), (await onWall(it)).live]) assert.deepEqual([live.guest, live.sky?.words, live.tv, live.server, live.printer], [true, "Night", null, null, null]);
  assert.equal(it.asked.tv, 0);
  assert.deepEqual(await it.send("POST", "/room-twin/import", brought), [409, roomGuest]);
  await it.app.close();

  const shut = await stand(on, false);
  await shut.open("room");
  assert.equal((await onWall(shut)).live.tv.state, "on");
  await shut.lockdown?.lock("phone", new Date());
  const { live } = await onWall(shut);
  assert.deepEqual([live.sky?.words, live.tv, live.server, live.printer], ["Night", null, null, null]);
  const refused = await shut.app.inject({ url: "/room-twin/live", ...tap });
  assert.deepEqual([refused.statusCode, refused.json()], [423, roomLocked]);
  assert.deepEqual(await shut.send("POST", "/room-twin/import", brought), [423, roomLocked]);
  await shut.app.close();
});

test("the phone brings a room in with its colours and changes them, Jarvis can't, and the wall's page has the shown layout's", async () => {
  const it = await stand();
  assert.deepEqual(await it.send("POST", "/room-twin/import", brought, { headers: jarvis }), [403, draftsOnly]);
  assert.deepEqual(await it.send("PUT", "/room-twin/looks", { room }, { headers: jarvis }), [403, draftsOnly]);
  for (const [method, url] of [["POST", "/room-twin/import"], ["PUT", "/room-twin/looks"]] as const) assert.equal((await it.send(method, url, {}, { headers: wall }))[0], 401);
  const [code, answer] = await it.send("POST", "/room-twin/import", brought);
  const { id } = answer as { id: string };
  assert.equal(code, 200);
  assert.deepEqual(await it.send("PUT", "/room-twin/looks", { layout: id, item: "desk1", colour: "#00ff00" }), [200, { ok: true }]);
  const shown = (await it.app.inject({ url: "/room-twin", ...tap })).json();
  assert.deepEqual([shown.room, shown.current, shown.looks], [brought.room, id, { room, layouts: { [id]: { desk1: "#00ff00" } } }]);
  await it.open("room");
  assert.deepEqual((await it.app.inject({ url: "/wall/pages/room", headers: wall })).json().details.looks, { room, items: { desk1: "#00ff00" } });
  assert.deepEqual(JSON.parse(await readFile(join(it.dir, "room-looks.json"), "utf8")).layouts, { [id]: { desk1: "#00ff00" } });
  await it.app.close();
});
