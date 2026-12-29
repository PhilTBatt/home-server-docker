import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { sessionsOn, testPhoneCookie, testSessions } from "../auth/test-phone.js";
import { createGadgets, type GadgetKind } from "../gadgets/gadgets.js";
import { fewest, fromServer, hub, jarvis, nets, overHttps, page, wall } from "../gadgets/test-app.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { quietLogger } from "../../request-logs.js";
import { himselfOff, notYet } from "./himself-routes.js";
import { endWords, noWords, selfLimits, selfTimes, type HimselfTold, type Moved } from "./himself-shared.js";
import { padButtonsMost } from "./pad.js";
import { filmHimself } from "./routes.js";
import { usualSetup, type Look, type Order } from "./shared.js";
import { jpegOf } from "./test-jpeg.js";
import { mayDrive, notYourKey } from "./who.js";

const nap = (ms: number) => new Promise((done) => setTimeout(done, ms));
const views = Array.from({ length: 6 }, (_, view) => jpegOf(160, 120, (x, y) => 128 + 90 * Math.sin((x * (view + 2)) / 23 + view) * Math.cos((y * (view + 1)) / 31 + view * 2)));
const every = Object.keys(mayDrive).filter((route) => route.includes("/drive/himself")) as (keyof typeof mayDrive)[];
const ask = { goal: "look", words: "have a look round" };
type Ask = { code: number; body: unknown; headers: Record<string, unknown>; raw: Buffer };

async function hubWith(t: TestContext, settings: Record<string, string> = {}, signs = true) {
  const dir = await mkdtemp(join(tmpdir(), "drive-himself-"));
  const config = readConfig({ ...fewest, ...sessionsOn, WALL_LOOK: "new", MODES: "on", LOCKDOWN: "on", PICO_GADGETS: "on", DRIVE_MODE: "on", JARVIS_DRIVES: "on", ...settings });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const lockdown = createLockdown({ file: lockdownPath(dir) });
  await lockdown.load();
  const file = join(dir, "gadgets.json");
  const gadgets = createGadgets({ file });
  await gadgets.load();
  const log: string[] = [];
  const driveHimselfFile = join(dir, "drive-himself.json");
  const logger = { ...quietLogger, level: "info", stream: { write: (line: string) => void log.push(line) } };
  const app = await buildApp({ logger, loginSessions: testSessions(), config, modes, lockdown, driveFile: join(dir, "drive.json"), driveHimselfFile, driveLogsFolder: join(dir, "drive-logs"), driveFilmsFolder: join(dir, "drive-films"), driveRaceFile: join(dir, "drive-race.json"), gadgets: { gadgets, file, nets, waitMs: 60, buttonsFile: join(dir, "gadget-buttons.json"), partsFile: join(dir, "gadget-parts.json") } });
  const tokens: Partial<Record<GadgetKind, string>> = {};
  const key = async (kind: GadgetKind) => {
    if (tokens[kind] === undefined) {
      const made = await gadgets.add({ name: `My ${kind}`, kind }, new Date());
      tokens[kind] = typeof made === "object" ? made.token : assert.fail("no gadget");
    }
    return tokens[kind] as string;
  };
  const headersFor = async (who: string) => (who === "login" ? { ...page, cookie: testPhoneCookie } : who === "hub" ? hub : who === "jarvis" ? jarvis : who === "wall" ? wall : who === "pad" ? fromServer(await key("pad")) : overHttps(await key(who as GadgetKind)));
  const send = async (who: string, method: "GET" | "POST" | "PUT", path: string, body?: unknown, more: Record<string, string> = {}): Promise<Ask> => {
    const type = body === undefined ? {} : { "content-type": Buffer.isBuffer(body) ? "image/jpeg" : "application/json" };
    const reply = await app.inject({ method, url: path, headers: { ...type, ...(await headersFor(who)), ...more }, ...(body === undefined ? {} : { payload: Buffer.isBuffer(body) ? body : JSON.stringify(body) }) });
    return { code: reply.statusCode, body: String(reply.headers["content-type"]).startsWith("application/json") ? reply.json() : reply.payload, headers: reply.headers, raw: reply.rawPayload };
  };
  const world = { view: 0, on: true };
  let orders: Order[] = [];
  const live = (async () => {
    let n = 0;
    let got = 0;
    while (world.on) {
      const reply = await send("robot", "POST", "/drive/robot", { v: 1, boot: "51d00c7a", n: (n += 1), got, pretend: false, wheels: orders.at(-1)?.go === true ? [0.3, 0.3] : [0, 0], stopped: null, sweep: [{ a: 0, mm: 2000 }], at: { x: 0, y: 0, turn: (world.view * 40) % 360 }, battery: 5 });
      if (reply.code === 200) {
        got = (reply.body as Order).n;
        orders.push(reply.body as Order);
      }
      await nap(30);
    }
  })();
  const camera = (async () => {
    while (world.on) {
      const ready = await send("login", "POST", "/drive/cameras/robot/ready", { v: 1, boot: "77aa01fe", name: "Robot", kind: "phone", after: -1 }, signs ? { "x-sign": "0" } : {});
      let wanted = ready.code === 200 && (ready.body as { want: boolean }).want;
      while (wanted && world.on) {
        const told = await send("login", "POST", "/drive/cameras/robot/frame?boot=77aa01fe", views[world.view % views.length]);
        wanted = told.code === 200 && (told.body as { want: boolean }).want;
        await nap(60);
      }
      await nap(50);
    }
  })();
  t.after(async () => {
    world.on = false;
    await app.inject({ method: "POST", url: "/drive/stop", headers: hub });
    await Promise.race([Promise.all([live, camera]), nap(1000)]);
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });
  const told = async (who = "login") => (await send(who, "GET", "/drive/himself")).body as HimselfTold;
  const begin = async () => {
    await nap(100);
    assert.equal((await send("login", "POST", "/drive/start", { robot: "real" })).code, 200);
    await nap(300);
  };
  const go = async () => ((await send("jarvis", "POST", "/drive/himself/go", ask)).body as { go: string }).go;
  const look = async (id: string) => (await send("jarvis", "POST", "/drive/himself/look", { go: id })).body as { picture: number; photo: string; why?: string };
  const guests = (come: boolean) => modes.set({ mode: come ? "guest" : "normal", by: "phone", until: null }, new Date());
  return { app, dir, log, send, told, begin, go, look, guests, modes, lockdown, world, driveHimselfFile, headersFor, orders: () => orders, fresh: () => void (orders = []) };
}

test("off, every address of his is a 404 that says how to turn it on, whoever may ask, and drive mode's as it was", async (t) => {
  const { send, begin } = await hubWith(t, { JARVIS_DRIVES: "off" });
  await begin();
  for (const route of every) {
    const [method, path] = route.split(" ") as ["GET" | "POST", string];
    const { code, body } = await send(mayDrive[route][0], method, path, method === "GET" ? undefined : {});
    assert.deepEqual([code, body], [404, himselfOff], route);
  }
  const look = await send("login", "GET", "/drive");
  assert.deepEqual([(look.body as Look).on, "x-jarvis" in look.headers], [true, false]);
});

test("only Jarvis's own token starts, looks or moves: not the hub's, which Claude Code has, nor a login, the wall or any gadget", async (t) => {
  const { send, begin, told } = await hubWith(t);
  await begin();
  assert.deepEqual(Object.fromEntries(every.map((route) => [route, mayDrive[route]])), {
    "GET /drive/himself": ["login", "wall", "jarvis"],
    "GET /drive/himself/live": ["login", "wall"],
    "GET /drive/himself/frame": ["login", "wall"],
    "POST /drive/himself/go": ["jarvis"],
    "POST /drive/himself/look": ["jarvis"],
    "POST /drive/himself/plan": ["jarvis"],
    "POST /drive/himself/move": ["jarvis"],
    "POST /drive/himself/hold": ["jarvis"],
    "POST /drive/himself/end": ["login", "jarvis"],
  });
  for (const route of every.filter((one) => one.startsWith("POST")))
    for (const who of ["hub", "login", "wall", "robot", "camera", "nunchuk", "controller", "handheld"]) {
      if ((mayDrive[route] as readonly string[]).includes(who)) continue;
      const { code, body } = await send(who, "POST", route.slice(5), ask);
      assert.deepEqual([code, body], [403, notYourKey], `${who} ${route}`);
    }
  for (const route of every.filter((one) => one.startsWith("GET")))
    for (const who of ["hub", "robot", "camera", "nunchuk", "controller", "handheld"]) assert.equal((await send(who, "GET", route.slice(4))).code, 403, `${who} ${route}`);
  assert.equal((await told()).on, false);
});

test("a whole turn: he asks, gets one picture, says his plan, makes one move, and the look is as it was but for the driver", async (t) => {
  const { send, begin, go, look, told, world, orders, fresh, driveHimselfFile, log } = await hubWith(t);
  await begin();
  const keys = Object.keys((await send("login", "GET", "/drive")).body as object).sort();
  const id = await go();
  const seen = await send("login", "GET", "/drive");
  assert.deepEqual([seen.headers["x-jarvis"], Object.keys(seen.body as object).sort()], ["1", keys]);
  const one = await look(id);
  assert.ok(Buffer.from(one.photo, "base64").equals(views[0] as Buffer));
  const frame = await send("wall", "GET", "/drive/himself/frame");
  assert.deepEqual([frame.code, frame.headers["content-type"], frame.headers["cache-control"], frame.raw.equals(views[0] as Buffer)], [200, "image/jpeg", "no-store", true]);
  assert.deepEqual((await send("jarvis", "POST", "/drive/himself/plan", { go: id, picture: one.picture, way: "forward", much: "some", say: "Very well. <b>Forward</b>.", saw: "I think that's a chair." })).body, { ok: true, does: "forward" });
  assert.deepEqual([(await told("wall")).phase, (await told("wall")).plan?.saw, (await told("wall")).day.used], ["saying", "I think that's a chair.", 1]);
  fresh();
  const [moved, during] = await Promise.all([send("jarvis", "POST", "/drive/himself/move", { go: id, picture: one.picture }), nap(700).then(() => send("handheld", "GET", "/drive"))]);
  assert.deepEqual((during.body as Look).driver, { id: "jarvis", name: "Jarvis", kind: "controller", go: true, drive: 0.666, slide: 0, spin: 0 });
  assert.deepEqual([(moved.body as Moved).did, (moved.body as Moved).why], ["all", null]);
  for (let tries = 0; tries < 50 && orders().at(-1)?.go === true; tries += 1) await nap(20);
  assert.ok(orders().some((order) => order.go) && orders().at(-1)?.go !== true);
  assert.equal((await send("jarvis", "POST", "/drive/himself/move", { go: id, picture: one.picture })).code, 409, "never twice from one picture");
  world.view += 1;
  assert.ok((await look(id)).picture > one.picture);
  assert.deepEqual(await readFile(driveHimselfFile, "utf8").then((text) => Object.keys(JSON.parse(text) as object)), ["date", "count"]);
  assert.deepEqual((await send("jarvis", "POST", "/drive/himself/end", { why: "found", say: "I think that's the door." })).body, { on: false });
  const over = await told();
  assert.deepEqual([over.on, over.ended?.say, over.plan, over.asked], [false, "I think that's the door.", null, null]);
  assert.equal((await send("login", "GET", "/drive/himself/frame")).code, 204);
  assert.ok(!log.join("").includes("chair") && !log.join("").includes("have a look") && !log.join("").includes(one.photo.slice(0, 40)));
});

test("Stop on any screen ends drive mode and him, an end from his phone ends only him, and neither guests nor a lockdown can keep him going", async (t) => {
  const { send, begin, go, look, told, guests, lockdown, orders, fresh, world } = await hubWith(t);
  const moving = async () => {
    world.view += 1;
    const id = await go();
    const { picture } = await look(id);
    await send("jarvis", "POST", "/drive/himself/plan", { go: id, picture, way: "forward", much: "some", say: "", saw: "" });
    const did = send("jarvis", "POST", "/drive/himself/move", { go: id, picture });
    for (let i = 0; i < 200 && orders().at(-1)?.go !== true; i += 1) await nap(20);
    assert.equal(orders().at(-1)?.go, true);
    return { did };
  };
  let did: Promise<Ask>;
  for (const [who, path, why] of [["login", "/drive/himself/end", "asked"], ["jarvis", "/drive/himself/end", "asked"], ["hub", "/drive/stop", "stopped"], ["login", "/drive/stop", "stopped"], ["handheld", "/drive/stop", "stopped"], ["controller", "/drive/stop", "stopped"], ["nunchuk", "/drive/stop", "stopped"], ["robot", "/drive/stop", "stopped"]] as const) {
    if (!((await send("login", "GET", "/drive")).body as Look).on) await begin();
    fresh();
    did = (await moving()).did;
    await send(who, "POST", path, path.endsWith("end") ? { why: "asked", say: "" } : {});
    const after = orders().length + 1;
    for (let i = 0; i < 200 && orders().length < after + 2; i += 1) await nap(30);
    assert.deepEqual(orders().slice(after).filter((order) => order.go), [], `${who} ${path}`);
    assert.ok(orders().length >= after + 2, `${who} ${path}`);
    assert.deepEqual([(await told()).on, (await told()).ended?.why], [false, why], `${who} ${path}`);
    assert.equal((await did).code, 409, `${who} ${path}`);
    assert.equal(((await send("login", "GET", "/drive")).body as Look).on, path.endsWith("end"), `${who} ${path}`);
  }
  await begin();
  await go();
  await guests(true);
  await nap(200);
  assert.deepEqual([(await told()).on, (await told()).ended, (await send("jarvis", "POST", "/drive/himself/go", ask)).code], [false, null, 409]);
  for (const [path, body] of [["go", ask], ["look", { go: "0a1b2c3d" }], ["plan", {}], ["move", {}], ["hold", { go: "0a1b2c3d" }]] as const) {
    const no = await send("jarvis", "POST", `/drive/himself/${path}`, body);
    assert.deepEqual([no.code, (no.body as { why?: string }).why], [409, "guests"], `${path} says it's the guests`);
  }
  assert.equal((await send("login", "POST", "/drive/himself/end", {})).code, 200);
  await guests(false);
  await lockdown.lock("phone", new Date());
  assert.deepEqual([(await send("jarvis", "POST", "/drive/himself/end", {})).code, (await send("jarvis", "POST", "/drive/stop", {})).body], [423, { on: false }], "a lockdown has ended it already, and Stop still answers");
  assert.equal(endWords.asked, "Stopped.");
});

test("a robot whose report is on its way as drive mode goes off is told at once, not a second later", async (t) => {
  const { send, begin, orders, world } = await hubWith(t);
  await begin();
  world.on = false;
  await nap(1500);
  const report = (n: number, got: number) => send("robot", "POST", "/drive/robot", { v: 1, boot: "51d00c7b", n, got, pretend: false, wheels: [0, 0], stopped: null, sweep: [], at: null, battery: null });
  const last = (await report(1, 0)).body as Order;
  assert.equal(last.on, true);
  await send("login", "POST", "/drive/stop", {});
  const from = Date.now();
  const off = (await report(2, last.n)).body as Order;
  assert.deepEqual([off.on, off.go], [false, false]);
  assert.ok(Date.now() - from < 700, `${Date.now() - from} ms`);
  const rested = Date.now();
  await report(3, off.n);
  assert.ok(Date.now() - rested >= 900, "and once it knows, it's asked for about once a second as before");
  assert.ok(orders().length > 0);
});

test("a robot that never says which order it had is still asked for about once a second while drive mode's off", async (t) => {
  const { send, begin, world } = await hubWith(t);
  await begin();
  world.on = false;
  await nap(1500);
  await send("login", "POST", "/drive/stop", {});
  const from = Date.now();
  for (let n = 1; n <= 4; n += 1) await send("robot", "POST", "/drive/robot", { v: 1, boot: "51d00c7b", n, got: 0, pretend: false, wheels: [0, 0], stopped: null, sweep: [], at: null, battery: null });
  assert.ok(Date.now() - from >= 2700, `${Date.now() - from} ms`);
});

test("picking a view or the menu on a controller, starting again from one, and changing the robot's set-up each stop him, and a page's own view doesn't", async (t) => {
  const { send, begin, go, told } = await hubWith(t);
  await begin();
  for (const [who, method, path, body, stops] of [["handheld", "POST", "/drive/view", { to: "next" }, true], ["controller", "POST", "/drive/view", { to: "next" }, true], ["handheld", "POST", "/drive/start", { robot: "real" }, true], ["handheld", "POST", "/drive/menu", { open: false }, true], ["login", "PUT", "/drive/setup", { ...usualSetup, top: 100 }, true], ["login", "POST", "/drive/view", { to: "robot" }, false]] as const) {
    const id = await go();
    assert.equal((await told()).go, id);
    const done = await send(who, method, path, body);
    assert.equal(done.code, 200, `${who} ${path}`);
    assert.equal((await told()).on, !stops, `${who} ${path}`);
    if (stops) assert.equal((await told()).ended?.why, "taken", `${who} ${path}`);
  }
});

test("a pad that says it's all held while it wakes up, and a Nunchuk lying at any angle, don't end a go nobody's touched; a real press or push does", async (t) => {
  const { send, begin, go, told, world, fresh } = await hubWith(t);
  await begin();
  const pad = (s: number[], b: number) => send("pad", "POST", "/gadgets/sticks", { s, a: 0, b });
  let n = 0;
  const nunchuk = (more: object = {}) => send("nunchuk", "POST", "/drive/hand", { v: 1, boot: "9f3a1c2e", n: (n += 1), kind: "nunchuk", go: false, drive: 0.4, slide: -0.6, spin: 0, y: 0, buttons: 0, ...more });
  await send("login", "POST", "/drive/stop", {});
  await nunchuk();
  await begin();
  await pad([0, 0, 0, 0, 0, 1], padButtonsMost);
  const id = await go();
  assert.equal((await told()).go, id, "the pad's first word isn't a hand");
  await pad([0, 0, 0, 0, 0, 1], padButtonsMost);
  await nunchuk();
  await nunchuk({ drive: 0.42 });
  await pad([0, 0, 0, 0, 0, 0], 0);
  assert.equal((await told()).go, id);
  await pad([0, 0, 0, 0, 0, 0], 1);
  assert.equal((await told()).ended?.why, "taken");
  for (const push of [{ y: 1 }, { y: -0.4 }, { spin: 0.5 }, { drive: 0.8 }, { buttons: 1 }, { extra: 1 }, { go: true }]) {
    await nunchuk();
    await nap(600);
    const next = await go();
    assert.equal((await told()).go, next, JSON.stringify(push));
    await nunchuk(push);
    assert.equal((await told()).ended?.why, "taken", JSON.stringify(push));
  }
  world.view += 1;
  fresh();
});

test("the robot's camera page has to say it can show he's looking: an old one left open gets him refused in plain words", async (t) => {
  const { send, begin } = await hubWith(t, {}, false);
  await begin();
  const no = await send("jarvis", "POST", "/drive/himself/go", ask);
  if (no.code === 200) assert.fail("he set off with no sign");
  assert.deepEqual(no.body, { error: noWords["no-sign"], why: "no-sign" });
});

test("a camera page with nobody watching it hears at once when he sets off and when he's done, so the sign never outstays him", async (t) => {
  const { send, begin, go, world } = await hubWith(t);
  let done = false;
  await begin();
  world.on = false;
  await nap(200);
  const ready = async (sign: string) => {
    let told = { want: true, n: 0 };
    while (told.want) {
      told = (await send("login", "POST", "/drive/cameras/robot/frame?boot=77aa01fe", views[0])).body as typeof told;
      await nap(told.want ? 50 : 0);
    }
    const from = Date.now();
    const reply = await send("login", "POST", "/drive/cameras/robot/ready", { v: 1, boot: "77aa01fe", name: "Robot", kind: "phone", after: told.n }, { "x-sign": sign });
    return { code: reply.code, jarvis: reply.headers["x-jarvis"], ms: Date.now() - from };
  };
  const live = (async () => {
    for (let n = 100_000; !done; n += 1) {
      await send("robot", "POST", "/drive/robot", { v: 1, boot: "51d00c7a", n, got: 0, pretend: false, wheels: [0, 0], stopped: null, sweep: [], at: { x: 0, y: 0, turn: 0 }, battery: 5 });
      await nap(20);
    }
  })();
  const waiting = ready("0");
  await nap(1_500);
  await go();
  const up = await waiting;
  assert.deepEqual([up.code, up.jarvis], [200, "1"]);
  assert.ok(up.ms < 3_000, `${up.ms} ms`);
  const still = ready("1");
  await nap(1_500);
  await send("login", "POST", "/drive/himself/end", { why: "asked", say: "" });
  const down = await still;
  assert.deepEqual([down.code, down.jarvis], [200, undefined]);
  assert.ok(down.ms < 3_000, `${down.ms} ms`);
  const late = await ready("1");
  assert.deepEqual([late.jarvis, late.ms < 2_000], [undefined, true], "one that missed it is told on its next ask, not 20 seconds later");
  done = true;
  await live;
});

test("while it's the pretend robot he's driving, the real one's camera page isn't told he's looking, since he isn't looking through it", async (t) => {
  const { send, begin, world } = await hubWith(t);
  await begin();
  assert.equal((await send("login", "POST", "/drive/start", { robot: "pretend" })).code, 200);
  let n = 0;
  const live = (async () => {
    while (world.on) {
      await send("login", "POST", "/drive/robot", { v: 1, boot: "0c0c0c0c", n: (n += 1), got: 0, pretend: true, wheels: [0, 0], stopped: null, sweep: [{ a: 0, mm: 2000 }], at: { x: 0, y: 0, turn: 0 }, battery: 5 });
      await nap(30);
    }
  })();
  const eye = send("login", "POST", "/drive/cameras/pretend-robot/ready", { v: 1, boot: "0d0d0d0d", name: "Pretend robot", kind: "pretend", after: -1 });
  await nap(300);
  const started = await send("jarvis", "POST", "/drive/himself/go", ask);
  assert.equal(started.code, 200, JSON.stringify(started.body));
  const frame = await send("login", "POST", "/drive/cameras/robot/frame?boot=77aa01fe", views[0]);
  const pretend = await send("login", "POST", "/drive/cameras/pretend-robot/frame?boot=0d0d0d0d", views[1]);
  assert.deepEqual([(await send("login", "GET", "/drive")).headers["x-jarvis"], pretend.headers["x-jarvis"], frame.headers["x-jarvis"]], ["1", "1", undefined]);
  world.on = false;
  await Promise.all([live, eye]);
});

test("asked the moment drive mode's come on, before the robot's been heard from, he waits for it and sets off", async (t) => {
  const { send } = await hubWith(t);
  await nap(300);
  for (let turn = 0; turn < 4; turn++) {
    await send("login", "POST", "/drive/stop");
    assert.equal((await send("login", "POST", "/drive/start", { robot: "real" })).code, 200);
    const did = await send("jarvis", "POST", "/drive/himself/go", ask);
    assert.equal(did.code, 200, JSON.stringify(did.body));
  }
});

test("a camera that isn't the robot's isn't hurried while he drives", async (t) => {
  const { app, send, begin, go, headersFor } = await hubWith(t);
  await begin();
  await go();
  const room = app.inject({ method: "POST", url: "/drive/cameras/room/ready", headers: { ...(await headersFor("login")), "content-type": "application/json", "x-sign": "0" }, payload: JSON.stringify({ v: 1, boot: "66aa01fe", name: "Room", kind: "phone", after: 0 }) }).then(() => "answered");
  assert.equal(await Promise.race([room, nap(700).then(() => "waiting")]), "waiting");
});

test("a party counts as guests, though guest mode's off: he won't set off, and one starting ends his go", async (t) => {
  const { app, send, begin, go, told, headersFor } = await hubWith(t, { PARTY: "on" });
  await begin();
  const party = async (what: string, body: unknown) => (await app.inject({ method: "POST", url: `/party/${what}`, headers: { ...(await headersFor("login")), "content-type": "application/json" }, payload: JSON.stringify(body) })).statusCode;
  await go();
  assert.equal((await told()).on, true);
  assert.equal(await party("start", { guests: 4 }), 200);
  await nap(200);
  assert.deepEqual([(await told()).on, (await told()).ended?.why], [false, "guests"]);
  assert.deepEqual((await send("jarvis", "POST", "/drive/himself/go", ask)).body, { error: "There are guests here, so I'm staying put.", why: "guests" });
  assert.equal(await party("end", {}), 200);
  assert.equal((await send("jarvis", "POST", "/drive/himself/go", ask)).code, 200);
});

test("a start that's refused because somebody has the controls doesn't say he's stopped", async (t) => {
  const { send, begin } = await hubWith(t);
  await begin();
  await send("login", "POST", "/drive/sticks", { v: 1, boot: "9f3a1c2e", n: 1, kind: "keys", go: true, drive: 0, slide: 0, spin: 0, buttons: 0 });
  assert.deepEqual((await send("jarvis", "POST", "/drive/himself/go", ask)).body, { error: noWords.taken, why: "taken" });
});

test("an end that comes broken or far too big still ends him, and Record asked for as he sets off never comes on", async (t) => {
  const { app, send, begin, go, told, headersFor } = await hubWith(t);
  await begin();
  for (const payload of ["{broken", JSON.stringify({ why: "asked", say: "a".repeat(5000) })]) {
    await go();
    const reply = await app.inject({ method: "POST", url: "/drive/himself/end", headers: { ...(await headersFor("login")), "content-type": "application/json" }, payload });
    assert.deepEqual([reply.statusCode, reply.json(), (await told()).on], [200, { on: false }, false]);
  }
  const [film, started] = await Promise.all([send("login", "POST", "/drive/film", { on: true }), send("jarvis", "POST", "/drive/himself/go", ask)]);
  const look = await send("login", "GET", "/drive");
  assert.ok(!(look.headers["x-filming"] === "1" && look.headers["x-jarvis"] === "1"), JSON.stringify([film.body, started.body]));
});

test("a button on the server's pad that's the wall's stops him too, and still does what it does on the wall", async (t) => {
  const { send, begin, go, told } = await hubWith(t);
  await begin();
  await go();
  const pressed = await send("pad", "POST", "/gadgets/presses", { boot: "bootbootboot", n: 1, ago: 5, button: "a", action: "down" });
  assert.equal(pressed.code, 200);
  assert.deepEqual([(await told()).on, (await told()).ended?.why], [false, "taken"]);
});

test("if his own connection drops in the middle of a move, the robot stops", async (t) => {
  const { app, send, begin, go, look, orders, headersFor } = await hubWith(t);
  await app.listen({ port: 0, host: "127.0.0.1" });
  const { port } = app.server.address() as AddressInfo;
  await begin();
  const id = await go();
  const { picture } = await look(id);
  await send("jarvis", "POST", "/drive/himself/plan", { go: id, picture, way: "forward", much: "some", say: "", saw: "" });
  const headers = { ...(await headersFor("jarvis")), "content-type": "application/json" };
  const call = request({ port, host: "127.0.0.1", method: "POST", path: "/drive/himself/move", headers });
  call.on("error", () => {});
  call.end(JSON.stringify({ go: id, picture }));
  for (let i = 0; i < 80 && orders().at(-1)?.go !== true; i += 1) await nap(20);
  assert.equal(orders().at(-1)?.go, true);
  call.destroy();
  const at = Date.now();
  while (orders().at(-1)?.go === true && Date.now() - at < 5000) await nap(20);
  assert.equal(orders().at(-1)?.go, false);
  assert.ok(Date.now() - at < selfTimes.moveMostMs / 2, "long before the move would have ended by itself");
});

test("Record can't be on while he drives, bedtime keeps him still, and no picture is ever on the disk", async (t) => {
  const { send, begin, go, look, told, modes, dir } = await hubWith(t);
  await begin();
  const id = await go();
  await look(id);
  assert.deepEqual([(await send("login", "POST", "/drive/film", { on: true })).body], [filmHimself]);
  await modes.set({ mode: "bedtime", by: "phone", until: null }, new Date());
  await nap(200);
  assert.equal((await told()).ended?.why, "bedtime");
  assert.deepEqual((await send("jarvis", "POST", "/drive/himself/go", ask)).body, { error: "It's bedtime, so I'm staying put.", why: "bedtime" }, "he never set off, so he doesn't say he's stopped");
  for (const why of ["guests", "locked", "no-robot", "no-picture", "tipped", "low", "day", "off", "recording", "taken", "no-sign"] as const) assert.doesNotMatch(notYet(why).error, /I've stopped|I've given up/, why);
  const files = await readdir(dir, { recursive: true });
  for (const file of files) {
    const bytes = await readFile(join(dir, file)).catch(() => Buffer.alloc(0));
    assert.equal(bytes.includes(Buffer.from([0xff, 0xd8, 0xff])), false, file);
  }
});

test("the page and the wall hear of a change at once, and what's too odd is refused in plain words", async (t) => {
  const { send, begin, go, told } = await hubWith(t);
  await begin();
  const { n } = await told();
  const waiting = send("wall", "GET", `/drive/himself/live?after=${n}`);
  const id = await go();
  assert.equal(((await waiting).body as HimselfTold).go, id);
  assert.equal((await send("jarvis", "POST", "/drive/himself/go", { ...ask, speed: 1 })).code, 400);
  assert.equal((await send("jarvis", "POST", "/drive/himself/move", { go: id, picture: 1, ms: 9000 })).code, 400);
  assert.equal((await send("jarvis", "POST", "/drive/himself/look", { go: "00000000" })).code, 409);
  assert.equal((await told()).day.most, selfLimits.picturesADay);
  assert.ok(selfTimes.moveMostMs <= 1800);
});
