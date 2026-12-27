import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createGadgets } from "../gadgets/gadgets.js";
import { fewest, fromServer, hub, jarvis, nets, overHttps, phone, page, wall } from "../gadgets/test-app.js";
import { sessionsOn, testSessions } from "../auth/test-phone.js";
import { createModes } from "../modes/modes.js";
import { fakeEvolver, walker } from "./test-kit.js";
import { createRobotStore } from "./store.js";
import { createRunStore } from "./runs.js";

async function hubWith(settings: Record<string, string> = {}) {
  const dir = await mkdtemp(join(tmpdir(), "drive-app-"));
  const config = readConfig({ ...fewest, ...sessionsOn, WALL: "on", WALL_LOOK: "new", WALL_TRACKPAD: "on", MODES: "on", ...settings });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const file = join(dir, "gadgets.json");
  const gadgets = createGadgets({ file });
  await gadgets.load();
  const store = createRobotStore({ file: join(dir, "robots.json") });
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, robots: { store, runs: createRunStore({ folder: join(dir, "runs") }), evolver: fakeEvolver(), file: join(dir, "robots.json"), folder: join(dir, "runs"), controlsFile: join(dir, "robots-controls.json") }, gadgets: { gadgets, file, nets, waitMs: 60, buttonsFile: join(dir, "gadget-buttons.json"), partsFile: join(dir, "gadget-parts.json") }, sensorsFiles: { boards: join(dir, "sensor-boards.json"), readings: null }, pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json"), opensFile: join(dir, "opens.json"), pageFavouritesFile: join(dir, "wall-favourites.json") });
  const made = await gadgets.add({ name: "Sofa pad", kind: "pad" }, new Date());
  const pad = typeof made === "object" ? made.token : assert.fail("no pad");
  const robot = walker();
  const saved = await store.add("Walker", { ...robot, brain: { kind: "pattern", hz: 1, waves: robot.joints.map(() => ({ amp: 0.5, phase: 0, mid: 0 })) } }, new Date());
  const id = typeof saved === "object" && "id" in saved ? saved.id : assert.fail("not saved");
  let n = 0;
  const press = async (button: string) => (await app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(pad), payload: { boot: "bootbootboot", n: ++n, ago: 5, button, action: "down" } })).json();
  const drive = (robotId: string = id) => app.inject({ method: "POST", url: "/robots/drive", cookies: phone, headers: page, payload: { robot: robotId } });
  const openOn = async () => (await app.inject({ url: "/wall/jarvis", headers: hub })).json().page?.id ?? null;
  return { app, modes, pad, id, press, drive, openOn };
}

test("on the whole hub: his phone puts the robot on the wall, his controller's sticks are the robot's, B or Y leaves, and then every button is back to its usual job", async () => {
  const { app, pad, press, drive, openOn } = await hubWith();
  assert.equal((await press("menu")).did, "menu");
  await press("b");
  assert.equal((await drive()).json().shown, true);
  assert.equal(await openOn(), "robots");
  const sticks = () => app.inject({ method: "POST", url: "/gadgets/sticks", headers: fromServer(pad), payload: { s: [0, 1, 0, 0, 0, 0], a: 0 } });
  assert.deepEqual([(await sticks()).statusCode, (await sticks()).json().on], [200, true]);
  const look = (await app.inject({ url: "/wall/look/robots", headers: wall })).json();
  assert.deepEqual([look.title, look.tabs.length, look.tabs[0].body.draw.look], ["Walker", 1, "drive"]);
  assert.equal((await press("stick-up")).ok, false, "a stick isn't a page turned while it's driving");
  assert.equal(await openOn(), "robots");
  assert.equal((await press("b")).did, "close");
  assert.equal(await openOn(), null);
  assert.equal((await sticks()).json().on, false, "and the pad is told to stop sending");
  assert.equal((await press("menu")).did, "menu");
  await drive();
  assert.equal((await press("y")).did, "close");
  assert.deepEqual([await openOn(), (await sticks()).json().on], [null, false]);
  await app.close();
});

test("on the whole hub: the wall's token follows a drive and can't start one, a pad's token sends its sticks from the server's own door and nowhere else, and guest mode ends it", async () => {
  const { app, modes, pad, id, drive } = await hubWith();
  assert.equal((await app.inject({ method: "POST", url: "/robots/drive", headers: wall, payload: { robot: id } })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/robots/drive/stop", headers: wall, payload: {} })).statusCode, 401);
  assert.equal((await app.inject({ url: "/robots/drive", headers: wall })).statusCode, 401);
  assert.equal((await app.inject({ url: "/robots/drive/live", headers: wall })).statusCode, 404, "nothing is being driven");
  assert.equal((await app.inject({ method: "POST", url: "/robots/drive", headers: jarvis, payload: { robot: "open" } })).json().shown, true, "let me drive my robot");
  assert.equal((await app.inject({ method: "POST", url: "/gadgets/sticks", headers: overHttps(pad), payload: { s: [0, 1, 0, 0, 0, 0], a: 0 } })).statusCode, 401);
  await drive();
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.equal((await app.inject({ url: "/robots/drive", cookies: phone, headers: page })).json().driving, null);
  assert.equal((await app.inject({ url: "/robots/drive/live", headers: wall })).statusCode, 409);
  assert.doesNotMatch(JSON.stringify((await app.inject({ url: "/wall/look/robots", headers: wall })).json()), /Walker|hipl/);
  assert.equal((await drive()).statusCode, 409);
  await app.close();
});
