import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readdir, readFile, rename, rm, rmdir } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { sessionsOn, testPhoneCookie, testSessions } from "../auth/test-phone.js";
import { createGadgets, type GadgetKind } from "../gadgets/gadgets.js";
import { fewest, fromServer, hub, jarvis, nets, overHttps, page, phone, wall } from "../gadgets/test-app.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { quietLogger } from "../../request-logs.js";
import { fakeEvolver, walker } from "../robots/test-kit.js";
import { createRobotStore } from "../robots/store.js";
import { createRunStore } from "../robots/runs.js";
import type { RaceSeen } from "./race.js";
import { camerasFull, driveModeGuest, driveModeLocked, driveModeOff, forGuests, logStuck, mostRates, nameTaken, noCamera, notDriving, notHubPage, notJpeg, notJson, notKept, ownCamera, tooBig, tooOften, wrongShape } from "./routes.js";
import { buttons, limits, times, usualSetup, type Look, type Order, type SticksReply } from "./shared.js";
import { mayDrive, notYourKey } from "./who.js";

const picture = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("not a real picture")]);
const nap = (ms: number) => new Promise((done) => setTimeout(done, ms));
const until = async (there: () => Promise<boolean>) => {
  for (let i = 0; i < 1000 && !(await there()); i += 1) await nap(10);
};
const arrived = (app: Awaited<ReturnType<typeof buildApp>>, many: number) =>
  new Promise<void>((done) => {
    let seen = 0;
    app.server.on("request", () => {
      seen += 1;
      if (seen === many) done();
    });
  });
type Ask = { code: number; body: unknown; headers: Record<string, unknown>; raw: Buffer };

async function hubWith(t: TestContext, options: { settings?: Record<string, string>; dir?: string; log?: string[]; driveFile?: string } = {}) {
  const dir = options.dir ?? (await mkdtemp(join(tmpdir(), "drive-mode-")));
  const config = readConfig({ ...fewest, ...sessionsOn, WALL_LOOK: "new", MODES: "on", LOCKDOWN: "on", PICO_GADGETS: "on", DRIVE_MODE: "on", ...options.settings });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const lockdown = createLockdown({ file: lockdownPath(dir) });
  await lockdown.load();
  const file = join(dir, "gadgets.json");
  const gadgets = createGadgets({ file });
  await gadgets.load();
  const store = createRobotStore({ file: join(dir, "robots.json") });
  const driveFile = options.driveFile ?? join(dir, "drive.json");
  const logger = options.log === undefined ? false : { ...quietLogger, level: "info", stream: { write: (line: string) => void options.log?.push(line) } };
  const app = await buildApp({ logger, loginSessions: testSessions(), config, modes, lockdown, driveFile, driveLogsFolder: join(dir, "drive-logs"), driveFilmsFolder: join(dir, "drive-films"), driveRaceFile: join(dir, "drive-race.json"), robots: { store, runs: createRunStore({ folder: join(dir, "runs") }), evolver: fakeEvolver(), file: join(dir, "robots.json"), folder: join(dir, "runs"), controlsFile: join(dir, "robots-controls.json") }, gadgets: { gadgets, file, nets, waitMs: 60, buttonsFile: join(dir, "gadget-buttons.json"), partsFile: join(dir, "gadget-parts.json") }, sensorsFiles: { boards: join(dir, "sensor-boards.json"), readings: null }, pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json"), opensFile: join(dir, "opens.json"), pageFavouritesFile: join(dir, "wall-favourites.json") });
  t.after(() => app.close());
  const tokens: Partial<Record<GadgetKind, string>> = {};
  const key = async (kind: GadgetKind) => {
    if (tokens[kind] === undefined) {
      const made = await gadgets.add({ name: `My ${kind}`, kind }, new Date());
      tokens[kind] = typeof made === "object" ? made.token : assert.fail("no gadget");
    }
    return tokens[kind];
  };
  const headersFor = async (who: string) => (who === "login" ? { ...page, cookie: testPhoneCookie } : who === "hub" ? hub : who === "jarvis" ? jarvis : who === "wall" ? wall : who === "pad" ? fromServer(await key("pad")) : overHttps(await key(who as GadgetKind)));
  const ask = async (who: string, method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown, more: Record<string, string> = {}): Promise<Ask> => {
    const type = body === undefined ? {} : { "content-type": Buffer.isBuffer(body) ? "image/jpeg" : "application/json" };
    const reply = await app.inject({ method, url: path, headers: { ...type, ...(await headersFor(who)), ...more }, ...(body === undefined ? {} : { payload: Buffer.isBuffer(body) || typeof body === "string" ? body : JSON.stringify(body) }) });
    return { code: reply.statusCode, body: String(reply.headers["content-type"]).startsWith("application/json") ? reply.json() : reply.payload, headers: reply.headers, raw: reply.rawPayload };
  };
  const hand = (who = "nunchuk", kind = "nunchuk", boot = "9f3a1c2e") => {
    let n = 0;
    return async (go: boolean, drive = 0, more: object = {}) => (await ask(who, "POST", "/drive/sticks", { v: 1, boot, n: (n += 1), kind, go, drive, slide: 0, spin: 0, buttons: 0, ...more })).body as SticksReply;
  };
  const robot = (who = "robot", pretend = false) => {
    let n = 0;
    return async (got: number, more: object = {}) => (await ask(who, "POST", "/drive/robot", { v: 1, boot: "51d00c7a", n: (n += 1), got, pretend, wheels: [0, 0], stopped: null, sweep: [], at: null, battery: null, ...more })).body as Order;
  };
  const camera = (id: string, name: string, after = -1, who = "login", boot = "77aa01fe") => ask(who, "POST", `/drive/cameras/${id}/ready`, { v: 1, boot, name, kind: who === "camera" ? "board" : "phone", after });
  const look = async (who = "login") => (await ask(who, "GET", "/drive")).body as Look;
  const start = (who = "login") => ask(who, "POST", "/drive/start", { robot: "real" });
  const padSticks = async (s: number[], b?: number) => (await ask("pad", "POST", "/gadgets/sticks", { s, a: 0, ...(b === undefined ? {} : { b }) })).body as { on: boolean; real?: boolean };
  let presses = 0;
  const press = async (button: string) => (await ask("pad", "POST", "/gadgets/presses", { boot: "bootbootboot", n: (presses += 1), ago: 5, button, action: "down" })).body as { ok: boolean; did: string | null };
  const onWall = async () => ((await ask("hub", "GET", "/wall/jarvis")).body as { page?: { id: string } | null }).page?.id ?? null;
  const studio = async () => {
    const made = walker();
    const saved = await store.add("Walker", { ...made, brain: { kind: "pattern", hz: 1, waves: made.joints.map(() => ({ amp: 0.5, phase: 0, mid: 0 })) } }, new Date());
    return typeof saved === "object" && "id" in saved ? saved.id : assert.fail("not saved");
  };
  const guests = (come: boolean) => modes.set({ mode: come ? "guest" : "normal", by: "phone", until: null }, new Date());
  return { app, dir, driveFile, lockdown, key, ask, hand, robot, camera, look, start, padSticks, press, onWall, studio, guests };
}

const bodies: Record<string, unknown> = { "POST /drive/start": { robot: "real" }, "PUT /drive/setup": usualSetup, "POST /drive/view": { to: "next" }, "POST /drive/menu": { open: true }, "POST /drive/wiring": { on: true }, "POST /drive/film": { on: true }, "POST /drive/race": { do: "start" }, "POST /drive/cameras/:id/ready": { v: 1, boot: "77aa01fe", name: "Robot", kind: "phone", after: 0 } };
const everyRoute = async (ask: (who: string, method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown) => Promise<Ask>, who: (route: string) => string) =>
  Object.fromEntries(
    await Promise.all(
      Object.keys(mayDrive).map(async (route) => {
        const [method, path] = route.split(" ") as ["GET" | "POST" | "PUT" | "DELETE", string];
        const { code, body } = await ask(who(route), method, path.replace(":id", "robot"), method === "GET" || method === "DELETE" ? undefined : (bodies[route] ?? {}));
        return [route, [code, body]];
      }),
    ),
  );

test("with DRIVE_MODE off every route is a 404 that says how to turn it on, a key that may not is still told so, and no file is made", async (t) => {
  const { ask, padSticks, press, driveFile } = await hubWith(t, { settings: { DRIVE_MODE: "off" } });
  const answers = await everyRoute(ask, (route) => mayDrive[route as keyof typeof mayDrive][0]);
  for (const [route, answer] of Object.entries(answers)) assert.deepEqual(answer, [404, driveModeOff], route);
  assert.deepEqual([(await ask("nunchuk", "GET", "/drive")).body, (await ask("nunchuk", "POST", "/drive/start", { robot: "real" })).body, (await ask("wall", "POST", "/drive/start", {})).body, (await ask("roombox", "PUT", "/drive/setup", {})).body], [notYourKey, notYourKey, notYourKey, notYourKey]);
  assert.deepEqual([await padSticks([0, 1, 0, 0, 0, 1]), (await press("menu")).did], [{ on: false, every: 25, rev: 0 }, "menu"]);
  await assert.rejects(access(driveFile));
  assert.equal("driveMode" in ((await ask("hub", "GET", "/system/features")).body as object), false);
});

test("his phone changes things only from the hub's own page, and a camera board sends only as itself", async (t) => {
  const { ask, camera, app, start, look } = await hubWith(t);
  assert.equal(((await ask("hub", "GET", "/system/features")).body as { driveMode?: boolean }).driveMode, true, "and the pages and Jarvis are told it's there");
  for (const headers of [{}, { origin: "https://elsewhere.example" }, { ...page, "sec-fetch-site": "cross-site" }]) assert.deepEqual((await app.inject({ method: "POST", url: "/drive/start", cookies: phone, headers, payload: { robot: "real" } })).json(), notHubPage);
  assert.equal((await app.inject({ url: "/drive", cookies: phone })).statusCode, 200, "reading needs no more than the login");
  assert.deepEqual((await camera("robot", "Robot", -1, "camera")).body, ownCamera);
  assert.deepEqual((await ask("camera", "POST", "/drive/cameras/robot/frame?boot=77aa01fe", picture)).body, ownCamera);
  assert.equal((await camera("camera-1", "Camera board", 5, "camera")).code, 200);
  await start();
  assert.deepEqual((await look()).cameras.map((one) => one.name), ["My camera"], "a board is called what he called it");
});

test("a 3DS or a camera board counts as heard from by using drive mode, one that's refused doesn't, and neither says a program version", async (t) => {
  const { ask, hand, camera } = await hubWith(t);
  const shown = async () => ((await ask("login", "GET", "/gadgets")).body as { gadgets: { id: string; kind: string; version?: string; parts: string[]; update: { heardAt: string | null; ready: boolean } }[] }).gadgets;
  await hand("handheld", "handheld")(false);
  assert.equal((await ask("camera", "GET", "/drive")).code, 403);
  assert.deepEqual((await shown()).map(({ kind, update }) => [kind, update.heardAt !== null]), [["handheld", true], ["camera", false]], "one that was refused isn't counted");
  assert.equal((await camera("camera-1", "Room", -1, "camera")).code, 200);
  assert.deepEqual((await shown()).map(({ kind, version, parts, update }) => [kind, version, parts, update.heardAt !== null, update.ready]), [["handheld", undefined, [], true, false], ["camera", undefined, [], true, false]]);
});

test("what isn't the right shape, too big, not a picture or too often is refused in one plain sentence, and a stop with a broken body still stops", async (t) => {
  const { ask, start, look, hand, camera } = await hubWith(t);
  assert.deepEqual((await ask("login", "POST", "/drive/start", '{"robot":')).body, wrongShape);
  assert.deepEqual((await ask("login", "POST", "/drive/start", { robot: "x".repeat(5000) })).body, tooBig);
  assert.deepEqual((await ask("login", "POST", "/drive/start", "robot=real", { "content-type": "application/xml" })).body, notJson);
  assert.deepEqual((await ask("login", "POST", "/drive/cameras/robot/frame?boot=77aa01fe", "x", { "content-type": "application/xml" })).body, notJpeg);
  assert.deepEqual((await ask("login", "GET", "/drive/live?after=soon")).body, wrongShape);
  assert.deepEqual((await ask("login", "POST", "/drive/robot", { v: 1, boot: "51d00c7a", n: 1, got: 0, pretend: false, wheels: [0, 0], stopped: null, sweep: [], at: null, battery: null })).body, wrongShape, "a page can't be the real robot");
  assert.deepEqual((await camera("Not an id", "Robot")).body, wrongShape);
  await start();
  await camera("robot", "Robot");
  assert.deepEqual((await ask("login", "POST", "/drive/cameras/robot/frame?boot=77aa01fe", Buffer.alloc(limits.pictureBytes + 1, 0xff))).body, tooBig);
  assert.deepEqual([(await ask("login", "POST", "/drive/cameras/robot/frame?boot=77aa01fe", Buffer.from("PNG!"))).body, (await ask("login", "POST", "/drive/cameras/robot/frame?boot=77aa01fe", { picture: 1 })).body], [notJpeg, notJpeg]);
  const push = hand();
  await ask("nunchuk", "GET", "/drive");
  const answers = await Promise.all(Array.from({ length: limits.sticksASecond + 5 }, () => push(false)));
  assert.equal(answers.filter((one) => JSON.stringify(one) === JSON.stringify(tooOften)).length, 5);
  const page = hand("login", "touch", "aaaa0001");
  await Promise.all(Array.from({ length: limits.sticksASecond }, () => page(false)));
  await Promise.all(Array.from({ length: mostRates }, (_, i) => hand("login", "touch", (0xbbbb0000 + i).toString(16))(false)));
  assert.equal((await page(false)).on, true, "so many are counted at once and no more, so the oldest is let go");
  assert.deepEqual([(await ask("nunchuk", "POST", "/drive/stop", '{"now":')).code, (await look()).on], [200, false]);
  await start();
  assert.deepEqual([(await ask("robot", "POST", "/drive/stop", "x".repeat(9000), { "content-type": "text/plain" })).body, (await look()).on], [{ on: false }, false]);
});

test("a push reaches a waiting robot at once, the robot is told about once a second while it's off, and at once when it goes on", async (t) => {
  const { start, robot, hand, look } = await hubWith(t);
  const report = robot();
  const off = await report(0);
  const waiting = report(off.n);
  await nap(50);
  let at = performance.now();
  await start();
  const first = await waiting;
  assert.deepEqual([off.on, first.on, first.go, performance.now() - at < 400], [false, true, false, true]);
  at = performance.now();
  const same = await report(first.n);
  assert.ok(performance.now() - at > times.robotWaitMs * 0.8 && same.n === first.n, "nothing new, so it was held");
  const push = hand();
  await push(false);
  const held = report(same.n);
  await nap(10);
  await push(true, 0.5);
  assert.equal((await held).drive, 0.5);
  assert.equal(typeof (await look()).robot?.backMs, "number", "how long it took to come back is known");
});

test("a screen says how old its picture is as it asks for the next, and only a logged-in page's controller is told, outside the answer itself", async (t) => {
  const { ask, start, camera } = await hubWith(t);
  await start();
  await camera("robot", "Robot", 99);
  const sticks = (who: string, kind: string, n: number, headers: Record<string, string> = {}) => ask(who, "POST", "/drive/sticks", { v: 1, boot: "9f3a1c2e", n, kind, go: false, drive: 0, slide: 0, spin: 0, buttons: 0 }, headers);
  const look = (who: string, headers: Record<string, string>) => ask(who, "GET", "/drive/cameras/robot/frame", undefined, headers);
  assert.equal((await sticks("login", "nunchuk", 1)).headers["x-sight-ms"], undefined, "nobody's watching");
  const odds: Record<string, string>[] = [{ "x-screen": "0a0b0c0d" }, { "x-seen-ms": "900" }, { "x-screen": "not one", "x-seen-ms": "900" }, { "x-screen": "0a0b0c0d", "x-seen-ms": "-5" }, { "x-screen": "0a0b0c0d", "x-seen-ms": "9e9" }];
  for (const odd of odds) assert.equal((await look("wall", odd)).code, 204);
  assert.equal((await sticks("login", "nunchuk", 2)).headers["x-sight-ms"], undefined, "half a word or an odd one says nothing");
  const watching = look("wall", { "x-screen": "0a0b0c0d", "x-seen-ms": "900" });
  await nap(30);
  const told = await sticks("login", "nunchuk", 3);
  const ms = Number(told.headers["x-sight-ms"]);
  assert.ok(ms >= 900 && ms < 1_900, String(ms));
  assert.equal((await sticks("login", "nunchuk", 4, { "x-screen": "0a0b0c0d" })).headers["x-sight-ms"], undefined, "its own picture isn't the one being watched");
  const gadget = await sticks("handheld", "handheld", 1);
  assert.equal(gadget.headers["x-sight-ms"], undefined);
  assert.deepEqual(Object.keys(told.body as object), Object.keys(gadget.body as object), "the 3DS refuses an answer with a new word in it");
  await watching;
  assert.equal((await ask("wall", "GET", "/drive", undefined, { "x-screen": "0a0b0c0d", "x-seen-ms": "gone" })).code, 200);
  assert.equal((await sticks("login", "nunchuk", 5)).headers["x-sight-ms"], undefined, "it said it's stopped showing the picture");
});

test("a camera waits to be asked for, its picture goes to a screen as it came with nothing to keep it, and a second one with its name takes over", async (t) => {
  const { ask, start, camera, look } = await hubWith(t);
  await start();
  const first = (await camera("robot", "Robot", 99)).body as { n: number; want: boolean };
  assert.equal(first.want, false);
  const waiting = camera("robot", "Robot", first.n);
  await nap(30);
  const watching = ask("wall", "GET", "/drive/cameras/robot/frame");
  assert.equal(((await waiting).body as { want: boolean }).want, true);
  assert.equal((await ask("login", "POST", "/drive/cameras/robot/frame?boot=77aa01fe", picture)).code, 200);
  const shown = await watching;
  assert.deepEqual([shown.code, shown.raw.equals(picture), shown.headers["x-frame"], shown.headers["content-type"], shown.headers["cache-control"], shown.headers["x-content-type-options"], shown.headers["content-security-policy"]], [200, true, "1", "image/jpeg", "no-store", "nosniff", "default-src 'none'; sandbox"]);
  assert.match(String(shown.headers["x-age-ms"]), /^\d+$/);
  assert.equal((await ask("handheld", "GET", "/drive/cameras/robot/frame?after=1")).code, 204);
  assert.deepEqual([(await ask("jarvis", "GET", "/drive/cameras/robot/frame")).code, (await ask("hub", "GET", "/drive/cameras/robot/frame")).code, (await ask("controller", "GET", "/drive/cameras/robot/frame")).code, (await ask("camera", "GET", "/drive/cameras/robot/frame")).code], [403, 403, 403, 403]);
  assert.deepEqual((await ask("wall", "GET", "/drive/cameras/shed/frame")).body, noCamera);
  const old = camera("room", "Room", ((await camera("room", "Room")).body as { n: number }).n);
  await nap(20);
  await camera("room", "Room", -1, "login", "88bb02ff");
  assert.deepEqual([(await old).body, (await ask("login", "POST", "/drive/cameras/room/frame?boot=77aa01fe", picture)).body], [nameTaken, nameTaken]);
  for (let i = 0; i < 6; i += 1) await camera(`eye-${i}`, `Eye ${i}`, 99, "login", "77aa01fe");
  assert.deepEqual((await camera("one-more", "One more")).body, camerasFull);
  assert.equal((await look()).cameras.length, 8);
});

test("one ask for a picture has the camera send for three seconds and no longer, however long the ask was held", async (t) => {
  const { ask, start, camera, hand } = await hubWith(t);
  await start();
  await camera("robot", "Robot", 99);
  const push = hand();
  const at = performance.now();
  const held = ask("login", "GET", "/drive/cameras/robot/frame");
  await nap(times.pictureWaitMs * 0.8);
  await push(false);
  assert.equal((await held).code, 204);
  assert.ok(performance.now() - at > times.pictureWaitMs * 0.9);
  await nap(times.watchedMs + 150 - (performance.now() - at));
  assert.equal(((await ask("login", "POST", "/drive/cameras/robot/frame?boot=77aa01fe", picture)).body as { want: boolean }).want, false);
});

test("guests arriving turn it off: whoever's waiting is told, a screen's look names nothing, no picture goes to anyone and it can't be started or changed", async (t) => {
  const { ask, start, camera, look, robot, hand, guests } = await hubWith(t);
  const report = robot();
  await start();
  const order = await report(0, { sweep: [{ a: 0, mm: 300 }], at: { x: 1, y: 1, turn: 1 } });
  const push = hand();
  await push(false);
  await push(true, 1);
  await camera("robot", "Robot", 99);
  const watching = ask("wall", "GET", "/drive/cameras/robot/frame");
  await nap(20);
  const live = (async () => {
    let seen = await look();
    while (seen.on) seen = (await ask("wall", "GET", `/drive/live?after=${seen.n}`)).body as Look;
    return seen;
  })();
  await guests(true);
  assert.equal((await look()).on, false, "at once, without waiting for the next look round");
  assert.deepEqual([(await watching).body, (await report(order.n)).on, (await push(true, 1)).view], [driveModeGuest, false, null]);
  const seen = await live;
  assert.deepEqual([seen.on, seen.robot, seen.driver, seen.cameras, seen.view, seen.wheels, seen.at, seen.battery, seen.echoes, seen.live, seen.wiring], [false, null, null, [], null, [], null, null, [], null, false]);
  assert.deepEqual(Object.keys(seen).sort(), Object.keys(await look()).sort());
  assert.deepEqual([(await push(false)).near, (await look("jarvis")).robot, (await look("controller")).cameras], [null, null, []]);
  const answers = await everyRoute(ask, (route) => ({ "POST /drive/sticks": "nunchuk", "POST /drive/robot": "robot" })[route] ?? "login");
  for (const route of ["POST /drive/start", "PUT /drive/setup", "POST /drive/view", "POST /drive/menu", "POST /drive/wiring", "POST /drive/cameras/:id/ready", "GET /drive/cameras/:id/frame", "GET /drive/logs", "GET /drive/logs/:id", "DELETE /drive/logs/:id", "POST /drive/film", "GET /drive/logs/:id/film", "GET /drive/logs/:id/film/:n", "DELETE /drive/logs/:id/film"]) assert.deepEqual(answers[route], [409, driveModeGuest], route);
  assert.deepEqual(answers["POST /drive/stop"], [200, { on: false }]);
  await guests(false);
  assert.equal((await look()).on, false, "it doesn't come back by itself");
});

test("the wiring is turned on by his own page or his controller, reaches every screen that's waiting, and needs drive mode on", async (t) => {
  const { ask, start, look, robot } = await hubWith(t);
  const show = (who: string, body: unknown = { on: true }) => ask(who, "POST", "/drive/wiring", body);
  assert.deepEqual([(await show("login")).code, (await show("login")).body], [409, notDriving]);
  await start();
  for (const body of [{}, { on: 1 }, { on: true, more: 1 }]) assert.deepEqual([(await show("login", body)).code, (await show("login", body)).body], [400, wrongShape]);
  for (const who of ["handheld", "nunchuk", "wall", "jarvis", "hub", "robot", "camera"]) assert.deepEqual((await show(who)).body, notYourKey, who);
  const waiting = ask("wall", "GET", `/drive/live?after=${(await look()).n}`);
  await nap(20);
  assert.equal(((await show("login")).body as Look).wiring, true);
  let heard = (await waiting).body as Look;
  for (let more = 0; !heard.wiring && more < 5; more += 1) heard = (await ask("wall", "GET", `/drive/live?after=${heard.n}`)).body as Look;
  assert.equal(heard.wiring, true, "a screen that was told of something else first hears of it next");
  assert.equal(((await show("controller", { on: false })).body as Look).wiring, false);
  await show("controller");
  const live = { told: [1727, 1273], felt: [true, false] };
  await robot()(0, { battery: 5.2, live });
  const seen = await look("wall");
  assert.deepEqual([seen.battery, seen.live, seen.wiring], [5.2, live, true]);
  await ask("login", "POST", "/drive/stop", {});
  assert.deepEqual([(await look()).live, (await look()).wiring], [null, false]);
});

test("a look made for guests has neither the battery nor what the motors are told, and doesn't say the wiring's up", async (t) => {
  const { ask, start, look, robot } = await hubWith(t);
  await start();
  await robot()(0, { battery: 5.2, live: { told: [1727, 1273], felt: [true, false] } });
  await ask("login", "POST", "/drive/wiring", { on: true });
  const { battery, live, wiring } = forGuests(await look());
  assert.deepEqual([battery, live, wiring], [null, null, false]);
});

test("the 3DS refuses a look with a word it doesn't know, so every look it's sent leaves the new two out", async (t) => {
  const { ask, start, look } = await hubWith(t);
  const known = "at,battery,cameras,driver,echoes,menu,n,on,robot,setup,stopped,v,view,want,wheels";
  const keys = (said: unknown) => Object.keys(said as object).sort().join(",");
  assert.equal(keys((await start("handheld")).body), known);
  assert.equal(keys((await ask("handheld", "POST", "/drive/menu", { open: true })).body), known);
  assert.equal(keys((await ask("handheld", "GET", "/drive")).body), known);
  assert.equal(keys((await ask("handheld", "GET", "/drive/live?after=-1")).body), known);
  assert.equal(keys(await look()), "at,battery,cameras,driver,echoes,live,menu,n,on,robot,setup,stopped,v,view,want,wheels,wiring");
});

test("a lockdown turns it off and shuts all of it but stop, whoever asks", async (t) => {
  const { ask, start, look, camera, robot, lockdown } = await hubWith(t);
  await start();
  const order = await robot()(0);
  await camera("robot", "Robot", 99);
  const watching = ask("login", "GET", "/drive/cameras/robot/frame");
  const { n } = await look();
  const live = (async () => {
    let reply = await ask("login", "GET", `/drive/live?after=${n}`);
    for (let more = 0; reply.code === 200 && (reply.body as Look).on && more < 20; more += 1) reply = await ask("login", "GET", `/drive/live?after=${(reply.body as Look).n}`);
    return reply;
  })();
  await nap(20);
  await lockdown.lock("phone", new Date());
  assert.equal((await watching).code, 423);
  assert.equal((await live).code, 423);
  assert.ok(order.on);
  const answers = await everyRoute(ask, (route) => mayDrive[route as keyof typeof mayDrive][0]);
  for (const [route, answer] of Object.entries(answers)) if (route !== "POST /drive/stop") assert.equal((answer as [number, unknown])[0], 423, route);
  assert.deepEqual([(await ask("login", "GET", "/drive")).body, (await ask("wall", "GET", "/drive")).code], [driveModeLocked, 423]);
  assert.deepEqual((await ask("handheld", "POST", "/drive/stop", {})).body, { on: false });
});

test("it stops by itself soon after guests arrive or a lockdown starts, with nobody asking anything", async (t) => {
  const log: string[] = [];
  const { start, guests, lockdown } = await hubWith(t, { log });
  const why = () => log.flatMap((line) => ((JSON.parse(line) as { drive?: { event: string; why?: string } }).drive?.event === "off" ? [(JSON.parse(line) as { drive: { why: string } }).drive.why] : []));
  await start();
  await guests(true);
  await nap(200);
  assert.deepEqual(why(), ["guests"]);
  await guests(false);
  await start();
  await lockdown.lock("phone", new Date());
  await nap(200);
  assert.deepEqual(why(), ["guests", "locked"]);
});

test("the set-up is saved before it's said to be, the speed a button chose is saved too, and after a restart it's kept and drive mode is off", async (t) => {
  const { ask, start, hand, look, driveFile, dir, app } = await hubWith(t);
  const three = { wheels: "three", top: 80, trim: [3, 0, -7], flip: [true, false, false] };
  assert.deepEqual(((await ask("login", "PUT", "/drive/setup", three)).body as Look).setup, three);
  assert.deepEqual(JSON.parse(await readFile(driveFile, "utf8")), three);
  assert.equal((await ask("controller", "PUT", "/drive/setup", three)).code, 403);
  await start("jarvis");
  const push = hand();
  await push(false);
  assert.equal((await push(false, 0, { buttons: buttons.faster })).top, 100);
  const keptTop = async () => (JSON.parse(await readFile(driveFile, "utf8")) as { top: number }).top;
  await until(async () => (await keptTop()) !== 80);
  assert.equal(await keptTop(), 100);
  assert.equal((await look()).on, true);
  await app.close();
  const again = await hubWith(t, { dir });
  assert.deepEqual([(await again.look()).on, (await again.look()).setup], [false, { ...three, top: 100 }]);
});

test("a set-up that couldn't be saved is put back and said so", async (t) => {
  const { ask, look, dir } = await hubWith(t, { driveFile: join(await mkdtemp(join(tmpdir(), "drive-gone-")), "gone", "drive.json") });
  assert.deepEqual([(await ask("login", "PUT", "/drive/setup", { ...usualSetup, top: 20 })).body, (await look()).setup], [notKept, usualSetup]);
  await rm(dir, { recursive: true, force: true }).catch(() => undefined);
});

test("the server's pad drives the real robot: right trigger to go, bumpers slower and faster, Y the next view, Menu the menu and B leaves, and the wall hears none of it", async (t) => {
  const { start, padSticks, press, look, robot, camera, onWall, ask, key } = await hubWith(t);
  await key("robot");
  await ask("jarvis", "POST", "/wall/page", { page: "server", by: "jarvis" });
  const before = await onWall();
  const waiting = ask("pad", "GET", "/gadgets/sticks?after=0");
  await nap(20);
  await start();
  assert.deepEqual((await waiting).body, { on: true, every: 25, rev: 1, real: true }, "the pad's told the moment it goes on");
  const report = robot();
  await camera("robot", "Robot", 99);
  await camera("room", "Room", 99);
  await padSticks([0, 0, 0, 0, 0, 0], 0);
  await padSticks([0.5, 1, -1, 0, 0, 0.45], 0);
  assert.equal((await report(0)).go, false, "the trigger isn't pulled far enough");
  await padSticks([0.5, 1, -1, 0, 0, 0.6], 0);
  const order = await report(0);
  assert.deepEqual([order.go, order.drive, order.spin, order.slide > 0 && order.slide < 0.5], [true, 1, -1, true]);
  await padSticks([0, 1, 0, 0, 0, 0.45], 0);
  assert.deepEqual([(await report(0)).go, (await look()).driver?.name, (await look()).driver?.kind], [true, "Controller", "pad"], "it's held until it's really let go");
  await padSticks([0, 0, 0, 0, 0, 0], buttons.faster);
  await padSticks([0, 0, 0, 0, 0, 0], buttons.swap);
  assert.deepEqual([(await look()).setup.top, (await look()).view], [80, "room"]);
  await padSticks([0, 0, 0, 0, 0, 0], buttons.slower);
  await padSticks([0, 0, 0, 0, 0, 0], buttons.menu);
  assert.deepEqual([(await look()).setup.top, (await look()).menu], [60, true]);
  for (const button of ["a", "y", "lb", "rb", "menu", "lt", "rt", "stick-up", "rstick-left"]) assert.equal((await press(button)).ok, false, `${button} does nothing on the wall`);
  assert.deepEqual([before !== null, await onWall()], [true, before]);
  assert.equal((await press("dpad-up")).did, "menu-up", "the D-pad is still the wall's, as in the other drive");
  assert.deepEqual([(await padSticks([0, 0, 0, 0, 0, 0], buttons.leave)).on, (await look()).on], [false, false]);
  assert.equal((await press("lb")).did, "previous-tab");
});

test("a pad service from before this can't drive, since it says a held trigger was let go as it starts, and still leaves with B", async (t) => {
  const { start, padSticks, press, look, robot } = await hubWith(t);
  await start();
  await padSticks([0, 0, 0, 0, 0, 0]);
  await padSticks([0, 1, 0, 0, 0, 1]);
  assert.deepEqual([(await look()).driver, (await robot()(0)).go], [null, false]);
  assert.equal((await press("b")).ok, false, "the wall is told nothing more");
  assert.equal((await look()).on, false);
});

test("however drive mode ends, its page comes off the wall and what was up before is back, and any other page is left alone", async (t) => {
  const { ask, start, onWall, press, padSticks, hand, guests } = await hubWith(t);
  const show = async (id: string) => assert.equal((await ask("login", "POST", "/wall/page", { page: id, by: "words" })).code, 200, id);
  const settled = async (id: string | null, how: string) => {
    for (let i = 0; i < 40 && (await onWall()) !== id; i += 1) await nap(10);
    await nap(60);
    assert.equal(await onWall(), id, how);
  };
  const nunchuk = hand();
  const ways: [string, () => Promise<unknown>][] = [
    ["his phone", () => ask("login", "POST", "/drive/stop", {})],
    ["Jarvis", () => ask("jarvis", "POST", "/drive/stop", {})],
    ["the robot", () => ask("robot", "POST", "/drive/stop", {})],
    ["the pad's B, sent as a button", () => press("b")],
    ["the pad's B, sent with the sticks and then as a button", async () => {
      await padSticks([0, 0, 0, 0, 0, 0], 0);
      await padSticks([0, 0, 0, 0, 0, 0], buttons.leave);
      await press("b");
    }],
    ["the Nunchuk", async () => {
      await nunchuk(false);
      await nunchuk(false, 0, { buttons: buttons.leave });
    }],
    ["two asks at once", () => Promise.all([ask("login", "POST", "/drive/stop", {}), ask("login", "POST", "/drive/stop", {})])],
  ];
  for (const [how, leave] of ways) {
    await ask("login", "POST", "/wall/page/back", { by: "words" });
    await show("server");
    await show("robots");
    await start();
    await show("drive");
    await leave();
    await settled("robots", how);
  }
  await ask("login", "POST", "/wall/page/back", { by: "words" });
  await start();
  await show("drive");
  await ask("login", "POST", "/drive/stop", {});
  await settled(null, "with nothing up before, the wall's own page");
  await start();
  await show("server");
  await ask("login", "POST", "/drive/stop", {});
  await settled("server", "a page that isn't the drive's");
  await start();
  await show("drive");
  await guests(true);
  await settled(null, "guests, who never see it");
  await guests(false);
  await settled(null, "and it isn't there again once they've gone");
});

test("with drive mode already off, his own stop still takes its page off the wall, and a gadget's leaves it", async (t) => {
  const { ask, onWall } = await hubWith(t);
  for (const id of ["robots", "drive"]) await ask("login", "POST", "/wall/page", { page: id, by: "words" });
  await ask("robot", "POST", "/drive/stop", {});
  await nap(60);
  assert.equal(await onWall(), "drive");
  assert.deepEqual((await ask("login", "POST", "/drive/stop", {})).body, { on: false });
  await nap(60);
  assert.equal(await onWall(), "robots");
});

test("the touch copy's Back goes to the page before with the phone's login, and to the wall's own page after that", async (t) => {
  const { ask, onWall } = await hubWith(t);
  for (const id of ["server", "robots"]) await ask("login", "POST", "/wall/page", { page: id, by: "words" });
  const back = async () => (await ask("login", "POST", "/controls/do", { screen: "abcdefabcdef", press: null, back: true })).code;
  assert.deepEqual([await back(), await onWall(), await back(), await onWall()], [200, "server", 200, null]);
});

test("the two kinds of driving never run at once: starting one ends the other", async (t) => {
  const { ask, start, look, studio, padSticks } = await hubWith(t);
  const robot = await studio();
  const inStudio = async () => ((await ask("login", "GET", "/robots/drive")).body as { driving: object | null }).driving !== null;
  await start();
  assert.equal(((await ask("login", "POST", "/robots/drive", { robot })).body as { shown: boolean }).shown, true);
  assert.deepEqual([(await look()).on, await inStudio(), await padSticks([0, 1, 0, 0, 0, 1])], [false, true, { on: true, every: 25, rev: 3 }]);
  await start();
  assert.deepEqual([(await look()).on, await inStudio(), (await padSticks([0, 1, 0, 0, 0, 1])).real], [true, false, true]);
});

test("while the wall's menu or a question of Jarvis's is up the pad is the wall's again, and the robot stops", async (t) => {
  const { ask, start, padSticks, press, robot, key } = await hubWith(t);
  await key("robot");
  const screen = (says = "") => ask("wall", "GET", `/wall/jarvis?after=-1&screen=tvscreen01${says}`);
  await screen();
  await start();
  const report = robot();
  await padSticks([0, 0, 0, 0, 0, 0], 0);
  assert.equal((await padSticks([0, 1, 0, 0, 0, 1], 0)).real, true);
  assert.equal((await report(0)).go, true);
  await screen("&drawer=menu");
  assert.deepEqual([await padSticks([0, 1, 0, 0, 0, 1], 0), (await press("a")).did], [{ on: false, every: 25, rev: 2 }, "pick"]);
  await nap(times.sticksOldMs - 100);
  await padSticks([0, 1, 0, 0, 0, 1], 0);
  await nap(150);
  assert.equal((await report(0)).go, false, "what it still sends doesn't count");
  await screen();
  assert.equal((await padSticks([0, 0, 0, 0, 0, 0], 0)).real, true);
});

test("the log says it went on and off and how much was sent, and never a stick, a picture, a name or an address with words in it", async (t) => {
  const log: string[] = [];
  const { ask, start, camera, robot, hand, padSticks } = await hubWith(t, { log });
  const at = performance.now();
  await start();
  const push = hand();
  await push(false, 0.123);
  await push(true, 0.123);
  await robot()(0, { sweep: [{ a: 7, mm: 1234 }] });
  await padSticks([0, 0.321, 0, 0, 0, 0], 0);
  await camera("secret-corner", "Secret corner", 99);
  const watching = ask("wall", "GET", "/drive/cameras/secret-corner/frame?after=-1");
  await ask("login", "POST", "/drive/cameras/secret-corner/frame?boot=77aa01fe", picture);
  await watching;
  await ask("login", "POST", "/drive/start", '{"robot":"broken');
  await ask("login", "POST", "/drive/stop", {});
  const most = Math.round((performance.now() - at) / 1000);
  const lines = log.map((line) => JSON.parse(line) as Record<string, unknown>).filter((line) => "drive" in line);
  const { seconds } = lines[1]?.drive as { seconds: number };
  assert.ok(Number.isInteger(seconds) && seconds >= 0 && seconds <= most, `${seconds} of ${most}`);
  assert.deepEqual(lines.map((line) => line.drive), [{ event: "on", want: "real" }, { event: "off", why: "asked", seconds, sticks: 3, reports: 1, pictures: 1 }]);
  assert.doesNotMatch(log.join(""), /0\.123|0\.321|1234|corner|\/drive|My nunchuk|not a real picture/i);
});

test("closing the hub lets go of everyone who's waiting, so a restart isn't held up", async (t) => {
  const log: string[] = [];
  const { app, look, start } = await hubWith(t, { log });
  await start();
  await app.listen({ port: 0, host: "127.0.0.1" });
  const { port } = app.server.address() as AddressInfo;
  const headers = { cookie: testPhoneCookie, ...page, "content-type": "application/json" };
  const both = arrived(app, 2);
  const waiting = [
    fetch(`http://127.0.0.1:${port}/drive/live?after=${(await look()).n}`, { headers }),
    fetch(`http://127.0.0.1:${port}/drive/cameras/robot/ready`, { method: "POST", headers, body: JSON.stringify({ v: 1, boot: "77aa01fe", name: "Robot", kind: "phone", after: 0 }) }),
  ];
  await both;
  await nap(100);
  const at = performance.now();
  await app.close();
  assert.ok(performance.now() - at < 2000);
  assert.deepEqual((await Promise.all(waiting)).map((reply) => reply.status), [200, 200]);
  assert.match(log.join(""), /"event":"off","why":"closing"/);
});

test("a camera that was waiting when a lockdown came is told so when it's answered, and not what's wanted", async (t) => {
  const { app, lockdown } = await hubWith(t);
  await app.listen({ port: 0, host: "127.0.0.1" });
  const { port } = app.server.address() as AddressInfo;
  const asked = arrived(app, 1);
  const waiting = fetch(`http://127.0.0.1:${port}/drive/cameras/robot/ready`, { method: "POST", headers: { cookie: testPhoneCookie, ...page, "content-type": "application/json" }, body: JSON.stringify({ v: 1, boot: "77aa01fe", name: "Robot", kind: "phone", after: 0 }) });
  await asked;
  await nap(100);
  await lockdown.lock("phone", new Date());
  await app.close();
  assert.equal((await waiting).status, 423);
});

test("only the server's pad gives its buttons up: a B on another gadget is that gadget's own, and ends nothing", async (t) => {
  const { ask, start, press, look } = await hubWith(t);
  await start();
  assert.equal((await ask("controller", "POST", "/gadgets/presses", { boot: "otherbootboot", n: 1, ago: 5, button: "b", action: "down" })).code, 200);
  assert.equal((await look()).on, true);
  await press("b");
  assert.equal((await look()).on, false);
});

test("a drive is there to read once it's over, whole for his own page and only its numbers for Claude and Jarvis, and it can be deleted", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "drive-read-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { ask, start, hand, robot, app } = await hubWith(t, { dir });
  await start();
  const push = hand();
  const report = robot();
  await push(false);
  for (let step = 0; step < 14; step += 1) {
    await push(true, 0.5);
    await report(0, { wheels: [0.5, 0.5], at: { x: 0, y: step * 20, turn: 0 }, sweep: [{ a: 0, mm: 900 - step * 20 }] });
    await nap(90);
  }
  assert.deepEqual((await ask("login", "GET", "/drive/logs")).body, { logs: [], films: {} }, "not while it's going");
  await ask("login", "POST", "/drive/stop", {});
  const { logs } = (await ask("login", "GET", "/drive/logs")).body as { logs: { id: string; robot: string; guessed: { distanceMm: number } }[] };
  assert.deepEqual([logs.length, logs[0]?.robot], [1, "My robot"]);
  const whole = (await ask("login", "GET", `/drive/logs/${logs[0]?.id}`)).body as { head: object; body: { rows: unknown[]; echoes: unknown[] } };
  assert.deepEqual(whole.head, logs[0]);
  assert.ok(whole.body.rows.length > 5 && whole.body.echoes.length > 5);
  for (const who of ["hub", "jarvis"]) {
    const told = await ask(who, "GET", "/drive/logs");
    assert.deepEqual([told.code, /"(?:rows|echoes|events)"/.test(JSON.stringify(told.body)), (await ask(who, "GET", `/drive/logs/${logs[0]?.id}`)).code], [200, false, 403]);
  }
  for (const id of ["00000000", "..%2Fdrive", "nope"]) assert.equal((await ask("login", "GET", `/drive/logs/${id}`)).code, 404, id);
  assert.deepEqual((await app.inject({ method: "DELETE", url: `/drive/logs/${logs[0]?.id}`, cookies: phone })).json(), notHubPage);
  const file = join(dir, "drive-logs", `${logs[0]?.id}.json`);
  await rename(file, `${file}.away`);
  await mkdir(file);
  const stuck = await ask("login", "DELETE", `/drive/logs/${logs[0]?.id}`);
  assert.deepEqual([stuck.code, stuck.body], [500, logStuck]);
  await rmdir(file);
  await rename(`${file}.away`, file);
  assert.deepEqual([(await ask("login", "DELETE", `/drive/logs/${logs[0]?.id}`)).body, (await ask("login", "DELETE", `/drive/logs/${logs[0]?.id}`)).code], [{ deleted: logs[0]?.id }, 404]);
  assert.deepEqual((await ask("login", "GET", "/drive/logs")).body, { logs: [], films: {} });
});

test("video is kept only while Record is on, belongs to that drive, plays back a picture at a time for his own page alone, and goes when it's deleted", async (t) => {
  const { ask, start, hand, robot, camera, dir, guests } = await hubWith(t);
  assert.deepEqual((await ask("login", "POST", "/drive/film", { on: true })).body, notDriving);
  await start();
  const push = hand();
  const report = robot();
  await camera("robot", "Robot");
  await push(false);
  const pictureOf = (n: number) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`picture ${n}`)]);
  const drive = async (from: number, steps: number) => {
    for (let step = 0; step < steps; step += 1) {
      await push(true, 0.5);
      await report(0, { wheels: [0.5, 0.5] });
      await ask("login", "GET", "/drive/cameras/robot/frame?after=-1");
      await ask("login", "POST", "/drive/cameras/robot/frame?boot=77aa01fe", pictureOf(from + step));
      await nap(90);
    }
  };
  await ask("login", "GET", "/drive/cameras/robot/frame");
  await drive(0, 6);
  assert.equal((await ask("login", "GET", "/drive")).headers["x-filming"], undefined, "off until it's pressed");
  assert.deepEqual([(await ask("nunchuk", "POST", "/drive/film", { on: true })).code, (await ask("jarvis", "POST", "/drive/film", { on: true })).code, (await ask("login", "POST", "/drive/film", { on: "yes" })).code], [403, 403, 400]);
  assert.deepEqual((await ask("login", "POST", "/drive/film", { on: true })).body, { on: true });
  const seen = await ask("handheld", "GET", "/drive");
  assert.deepEqual([seen.headers["x-filming"], "filming" in (seen.body as object)], ["1", false], "never a new word in the look: the 3DS refuses one");
  await drive(100, 6);
  assert.deepEqual((await ask("login", "POST", "/drive/film", { on: false })).body, { on: false });
  await drive(200, 5);
  await ask("login", "POST", "/drive/film", { on: true });
  await ask("login", "POST", "/drive/stop", {});
  const { logs, films } = (await ask("login", "GET", "/drive/logs")).body as { logs: { id: string }[]; films: Record<string, { frames: number; bytes: number }> };
  const id = logs[0]?.id ?? "";
  assert.ok((films[id]?.frames ?? 0) >= 5 && (films[id]?.frames ?? 0) <= 8, JSON.stringify(films));
  assert.equal("films" in ((await ask("jarvis", "GET", "/drive/logs")).body as object), false);
  const { times: when } = (await ask("login", "GET", `/drive/logs/${id}/film`)).body as { times: number[] };
  const shown = [];
  for (let n = 0; n < when.length; n += 1) shown.push(await ask("login", "GET", `/drive/logs/${id}/film/${n}`));
  assert.ok(shown.every((one) => one.code === 200 && one.headers["content-type"] === "image/jpeg" && one.headers["cache-control"] === "no-store" && one.headers["content-security-policy"] === "default-src 'none'; sandbox"));
  const numbers = shown.map((one) => Number(/picture (\d+)$/.exec(one.raw.toString("latin1"))?.[1]));
  assert.ok(numbers.filter((n) => n >= 100 && n < 106).length >= 5 && numbers.every((n) => n >= 100 && n < 106), String(numbers));
  assert.ok(when.every((time, n) => n === 0 || time >= (when[n - 1] ?? 0)) && (when[0] ?? 0) > 300, String(when));
  for (const path of [`${id}/film/${when.length}`, `${id}/film/-1`, `${id}/film/x`, "00000000/film", "00000000/film/0", "..%2Fdrive/film/0"]) assert.equal((await ask("login", "GET", `/drive/logs/${path}`)).code, 404, path);
  for (const who of ["hub", "jarvis", "wall", "handheld"]) assert.deepEqual([(await ask(who, "GET", `/drive/logs/${id}/film/0`)).code], [403], who);
  await guests(true);
  assert.equal((await ask("login", "GET", `/drive/logs/${id}/film/0`)).code, 409);
  await guests(false);
  await start();
  assert.equal((await ask("login", "GET", "/drive")).headers["x-filming"], undefined, "it's off again every time drive mode starts");
  assert.deepEqual([(await ask("login", "DELETE", `/drive/logs/${id}/film`)).code, (await ask("login", "DELETE", `/drive/logs/${id}/film`)).code, (await ask("login", "GET", `/drive/logs/${id}`)).code], [200, 404, 200]);
  assert.deepEqual(await readdir(join(dir, "drive-films")), []);
});

test("a drive that's going as the hub shuts down is saved first", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "drive-shut-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { start, hand, robot, app } = await hubWith(t, { dir });
  await start();
  const push = hand();
  const report = robot();
  await push(false);
  for (let step = 0; step < 14; step += 1) {
    await push(true, 0.5);
    await report(0, { wheels: [0.5, 0.5] });
    await nap(90);
  }
  await app.close();
  assert.equal((await readdir(join(dir, "drive-logs"))).length, 1);
});

test("a race is run by his own page, seen by the wall as well, and the lap he's beaten the others with is there after a restart", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "drive-race-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const first = await hubWith(t, { dir });
  const race = async (what: string) => first.ask("login", "POST", "/drive/race", { do: what });
  assert.deepEqual((await race("start")).body, notDriving);
  await first.start();
  assert.deepEqual([(await race("start")).code, (await race("dance")).body], [409, wrongShape], "no robot yet");
  const report = first.robot();
  const go = async (y: number, turn = 0) => {
    await report(0, { at: { x: 0, y, turn } });
    await nap(70);
  };
  await go(0);
  const put = await race("start");
  assert.deepEqual([put.code, (put.body as RaceSeen).start], [200, { x: 0, y: 120, turn: 0 }]);
  for (let y = 0; y <= 900; y += 60) await go(y);
  const seen = await first.ask("wall", "GET", "/drive/race");
  assert.ok((seen.body as RaceSeen).lapMs !== null);
  assert.equal(seen.headers["x-race"], String((seen.body as RaceSeen).n));
  assert.deepEqual(["race" in (await first.look()), (await first.ask("handheld", "GET", "/drive/race")).code, (await first.ask("jarvis", "GET", "/drive/race")).code, (await first.ask("wall", "POST", "/drive/race", { do: "stop" })).code], [false, 403, 403, 403]);
  const done = (await race("finish")).body as RaceSeen;
  assert.equal(done.last?.kind, "first");
  assert.ok((done.best?.ms ?? 0) > 500 && (done.best?.ms ?? 0) < 5000, String(done.best?.ms));
  await first.guests(true);
  assert.equal((await first.ask("login", "GET", "/drive/race")).code, 409);
  await first.guests(false);
  await first.app.close();
  const again = await hubWith(t, { dir });
  await again.start();
  await again.robot()(0, { at: { x: 0, y: 0, turn: 0 } });
  await nap(70);
  const kept = (await again.ask("login", "GET", "/drive/race")).body as RaceSeen;
  assert.deepEqual([kept.racing, kept.lined, kept.best?.ms], [false, true, done.best?.ms]);
});
