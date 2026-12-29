import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { sessionsOn, testSessions } from "../auth/test-phone.js";
import { createGadgets } from "../gadgets/gadgets.js";
import { fewest, hub, jarvis, nets, overHttps, wall } from "../gadgets/test-app.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { mazePageTitle } from "../wallpages/maze.js";
import type { MazeView } from "./maze.js";
import { mazeFull, mazeNotForJarvis, mazeOff, mazeSayWrong, mazeShut, mostMazeWaiting } from "./routes.js";

async function sofa(t: TestContext, settings: Record<string, string> = {}) {
  const dir = await mkdtemp(join(tmpdir(), "maze-app-"));
  const config = readConfig({ ...fewest, ...sessionsOn, WALL_LOOK: "new", MODES: "on", LOCKDOWN: "on", PICO_GADGETS: "on", DRIVE_MODE: "on", ...settings });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const lockdown = createLockdown({ file: lockdownPath(dir) });
  await lockdown.load();
  const file = join(dir, "gadgets.json");
  const gadgets = createGadgets({ file });
  await gadgets.load();
  const mazeFile = join(dir, "maze.json");
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, lockdown, mazeFile, nunchukFile: join(dir, "nunchuk.json"), driveFile: join(dir, "drive.json"), driveLogsFolder: join(dir, "logs"), driveFilmsFolder: join(dir, "films"), driveRaceFile: join(dir, "race.json"), gadgets: { gadgets, file, nets, waitMs: 60, buttonsFile: join(dir, "gb.json"), partsFile: join(dir, "gp.json") } });
  t.after(() => app.close());
  const nunchuk = async (name: string) => {
    const made = await gadgets.add({ name, kind: "nunchuk" }, new Date());
    const token = typeof made === "object" ? made.token : assert.fail("no gadget");
    let n = 0;
    const send = async (more: object = {}) => (await app.inject({ method: "POST", url: "/drive/hand", headers: overHttps(token), payload: { v: 1, boot: "9f3a1c2e", n: (n += 1), kind: "nunchuk", go: false, drive: 0, slide: 0, spin: 0, buttons: 0, y: 0, ...more } })).json() as { set: string };
    await send();
    return { send, tapZ: async () => (await send({ go: true }), send()), tapC: async () => (await send({ buttons: 1 }), send()) };
  };
  const read = (query = "", headers: Record<string, string> = wall) => app.inject({ url: `/wall/maze${query}`, headers });
  const look = async (query = "") => (await read(query)).json() as MazeView;
  const open = () => app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "maze", by: "words" } });
  const up = async () => ((await app.inject({ url: "/wall/jarvis?after=-1", headers: wall })).json() as { page: { id: string } | null }).page?.id ?? null;
  const guests = () => modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  return { app, nunchuk, read, look, open, up, guests, lockdown, mazeFile };
}

test("the Nunchuk plays the maze: Z starts it, the tilt reaches the screen, C leaves in one, and a time home is kept", async (t) => {
  const it = await sofa(t);
  const mine = await it.nunchuk("My Nunchuk");
  assert.deepEqual([(await it.read()).statusCode, (await it.read()).json()], [409, mazeShut]);
  assert.equal((await it.open()).statusCode, 200);
  assert.equal((await mine.send()).set, "game");
  await mine.tapZ();
  await mine.send({ slide: 0.5, drive: 0.25 });
  const first = await it.look();
  assert.deepEqual([first.round?.slots, first.holds.map(({ slot, x, y }) => [slot, x, y])], [[1], [[1, 0.5, 0.25]]]);
  await mine.send({ spin: -1, y: 1 });
  assert.deepEqual((await it.look()).holds.map(({ x, y }) => [x, y]), [[-1, 1]], "the stick does it too");
  const other = await it.nunchuk("The other one");
  await other.send({ slide: 1 });
  assert.equal((await it.look()).holds.length, 1);
  await other.tapZ();
  const race = await it.look();
  assert.deepEqual(race.round?.slots, [1, 2]);
  assert.ok(!JSON.stringify(race).includes("Nunchuk") && !JSON.stringify(race).includes("9f3a1c2e"), "a screen isn't told whose it is");
  await new Promise((done) => setTimeout(done, 1_000));
  assert.deepEqual((await it.look(`?say=done:${race.round?.n}:2:1800`)).won, { slot: 2, ms: 1_800, best: true });
  assert.equal((await it.app.inject({ url: "/wall/look/maze", headers: wall })).json().tabs[0].body.kick, "Best time 0:01.8");
  await mine.tapC();
  assert.equal(await it.up(), null);
  await it.app.close();
  assert.equal(await readFile(it.mazeFile, "utf8"), '{"bestMs":1800}\n');
});

test("with guests here the page shows and the Nunchuk does nothing, and the keys play for no best time", async (t) => {
  const it = await sofa(t);
  const mine = await it.nunchuk("My Nunchuk");
  await it.guests();
  assert.equal((await it.open()).statusCode, 200);
  await mine.tapZ();
  assert.equal((await it.look()).round, null);
  assert.equal((await it.app.inject({ url: "/wall/look/maze", headers: wall })).json().tabs[0].body.big, mazePageTitle);
  const { round } = await it.look("?say=start:0");
  await new Promise((done) => setTimeout(done, 600));
  assert.deepEqual([(await it.look(`?say=done:${round?.n}:1:1500`)).won, (await it.look()).best], [{ slot: 1, ms: 1_500, best: false }, null]);
});

test("nobody plays without a key, with Jarvis's, in a lockdown or in the old look, and what a page says is checked", async (t) => {
  const it = await sofa(t);
  await it.open();
  assert.equal((await it.read("", {})).statusCode, 401);
  assert.deepEqual([(await it.read("", jarvis)).statusCode, (await it.read("", jarvis)).json()], [403, mazeNotForJarvis]);
  assert.deepEqual([(await it.read("?say=win")).statusCode, (await it.read("?say=win")).json()], [400, mazeSayWrong]);
  assert.equal((await it.read("?after=x")).statusCode, 400);
  assert.equal((await it.read()).statusCode, 200);
  await it.lockdown.lock("phone", new Date());
  assert.equal((await it.read()).statusCode, 423);
  assert.equal((await it.read("", hub)).statusCode, 423);
  const old = await sofa(t, { WALL_LOOK: "old" });
  assert.equal((await old.open()).statusCode, 404);
  assert.deepEqual([(await old.read()).statusCode, (await old.read()).json()], [404, mazeOff]);
});

test("a ninth screen waiting is told to come back later, and one that has something to say is still heard", async (t) => {
  const it = await sofa(t);
  await it.open();
  const { seq } = await it.look();
  const waiting = Array.from({ length: mostMazeWaiting }, () => it.read(`?after=${seq}`).then((one) => one));
  await new Promise((done) => setTimeout(done, 200));
  const ninth = await it.read(`?after=${seq}`);
  assert.deepEqual([ninth.statusCode, ninth.json()], [503, mazeFull]);
  assert.equal((await it.read("?say=start:0")).statusCode, 200);
  for (const one of await Promise.all(waiting)) assert.equal(one.statusCode, 200);
  assert.equal((await it.read(`?after=${seq}`)).statusCode, 200);
});
