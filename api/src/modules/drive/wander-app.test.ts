import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { quietLogger } from "../../request-logs.js";
import { sessionsOn, testPhoneCookie, testSessions } from "../auth/test-phone.js";
import { createGadgets, type GadgetKind } from "../gadgets/gadgets.js";
import { fewest, fromServer, hub, jarvis, nets, overHttps, page, wall } from "../gadgets/test-app.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { driveModeOff } from "./routes.js";
import type { Look, Order } from "./shared.js";
import { jpegOf } from "./test-jpeg.js";
import { wanderNo, wanderShape, wanderTaken } from "./wander-routes.js";
import { wanderId, wanderTimes, type WanderTold } from "./wander-shared.js";
import { mayDrive, notYourKey } from "./who.js";

const nap = (ms: number) => new Promise((done) => setTimeout(done, ms));
const picture = jpegOf(160, 120, (x, y) => 128 + 90 * Math.sin(x / 9) * Math.cos(y / 13));
const angles = [-45, -30, -15, 0, 15, 30, 45];
const everyone = ["login", "hub", "jarvis", "wall", "robot", "camera", "nunchuk", "controller", "handheld"] as const;

async function hubWith(t: TestContext, settings: Record<string, string> = {}, robot = true) {
  const dir = await mkdtemp(join(tmpdir(), "drive-wander-"));
  const config = readConfig({ ...fewest, ...sessionsOn, WALL_LOOK: "new", MODES: "on", LOCKDOWN: "on", PICO_GADGETS: "on", DRIVE_MODE: "on", ...settings });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const lockdown = createLockdown({ file: lockdownPath(dir) });
  await lockdown.load();
  const file = join(dir, "gadgets.json");
  const gadgets = createGadgets({ file });
  await gadgets.load();
  const app = await buildApp({ logger: quietLogger, loginSessions: testSessions(), config, modes, lockdown, driveFile: join(dir, "drive.json"), driveHimselfFile: join(dir, "drive-himself.json"), driveLogsFolder: join(dir, "drive-logs"), driveFilmsFolder: join(dir, "drive-films"), driveRaceFile: join(dir, "drive-race.json"), gadgets: { gadgets, file, nets, waitMs: 60, buttonsFile: join(dir, "gadget-buttons.json"), partsFile: join(dir, "gadget-parts.json") } });
  const tokens: Partial<Record<GadgetKind, string>> = {};
  const key = async (kind: GadgetKind) => {
    if (tokens[kind] === undefined) {
      const made = await gadgets.add({ name: `My ${kind}`, kind }, new Date());
      tokens[kind] = typeof made === "object" ? made.token : assert.fail("no gadget");
    }
    return tokens[kind] as string;
  };
  const headersFor = async (who: string) => (who === "login" ? { ...page, cookie: testPhoneCookie } : who === "hub" ? hub : who === "jarvis" ? jarvis : who === "wall" ? wall : who === "pad" ? fromServer(await key("pad")) : overHttps(await key(who as GadgetKind)));
  const send = async (who: string, method: "GET" | "POST" | "PUT", path: string, body?: unknown, more: Record<string, string> = {}) => {
    const type = body === undefined ? {} : { "content-type": Buffer.isBuffer(body) ? "image/jpeg" : "application/json" };
    const reply = await app.inject({ method, url: path, headers: { ...type, ...(await headersFor(who)), ...more }, ...(body === undefined ? {} : { payload: Buffer.isBuffer(body) || typeof body === "string" ? body : JSON.stringify(body) }) });
    return { code: reply.statusCode, body: String(reply.headers["content-type"]).startsWith("application/json") ? reply.json() : reply.payload };
  };
  const world = { on: true, robot, keep: null as string | null };
  let orders: Order[] = [];
  const live = (async () => {
    let n = 0;
    let got = 0;
    while (world.on) {
      await nap(30);
      if (!world.robot) continue;
      const reply = await send("robot", "POST", "/drive/robot", { v: 1, boot: "51d00c7a", n: (n += 1), got, pretend: false, wheels: orders.at(-1)?.go === true ? [0.3, 0.3] : [0, 0], stopped: null, sweep: angles.map((a) => ({ a, mm: 2000 })), at: { x: 0, y: n, turn: 0 }, battery: 5 });
      if (reply.code !== 200) continue;
      got = (reply.body as Order).n;
      orders.push(reply.body as Order);
    }
  })();
  const kept = (async () => {
    while (world.on) {
      if (world.keep !== null) await send("login", "POST", "/drive/wander/keep", { go: world.keep });
      await nap(200);
    }
  })();
  t.after(async () => {
    world.on = false;
    await app.inject({ method: "POST", url: "/drive/stop", headers: hub });
    await Promise.race([Promise.all([live, kept]), nap(1000)]);
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });
  const told = async () => (await send("login", "GET", "/drive/wander")).body as WanderTold;
  const begin = async () => {
    await nap(100);
    assert.equal((await send("login", "POST", "/drive/start", { robot: "real" })).code, 200);
    await nap(300);
  };
  const until = async (done: () => boolean, words: string) => {
    for (let tries = 0; tries < 250 && !done(); tries += 1) await nap(20);
    assert.ok(done(), words);
  };
  const go = async () => {
    const started = await send("login", "POST", "/drive/wander/start", {});
    assert.equal(started.code, 200, JSON.stringify(started.body));
    const { on, go: id } = started.body as WanderTold;
    assert.ok(on && id !== null);
    world.keep = id;
    orders = [];
    await until(() => orders.at(-1)?.go === true, "it sets off");
    return id;
  };
  const stands = async (words: string) => {
    await nap(150);
    const from = orders.length;
    await until(() => orders.length >= from + 3, `${words}: the robot still hears`);
    assert.deepEqual(orders.slice(from).filter((order) => order.go || order.drive !== 0 || order.spin !== 0), [], words);
  };
  const guests = (come: boolean) => modes.set({ mode: come ? "guest" : "normal", by: "phone", until: null }, new Date());
  return { send, told, begin, go, stands, until, guests, lockdown, world, orders: () => orders };
}

const pushed = (n: number, go: boolean, drive: number) => ({ v: 1, boot: "0badcafe", n, kind: "touch", go, drive, slide: 0, spin: 0, buttons: 0 });

test("with drive mode off at the hub it's a 404, and with it off for now nothing sets off", async (t) => {
  const without = await hubWith(t, { DRIVE_MODE: "off" }, false);
  assert.deepEqual(await without.send("login", "GET", "/drive/wander"), { code: 404, body: driveModeOff });
  assert.deepEqual(await without.send("login", "POST", "/drive/wander/start", {}), { code: 404, body: driveModeOff });
  const { send, told } = await hubWith(t);
  assert.deepEqual(await send("login", "POST", "/drive/wander/start", {}), { code: 409, body: wanderNo("off") });
  assert.equal((await told()).on, false);
});

test("only somebody logged in sets it off or keeps it going, on the hub's own page, and anybody who can stop drive mode can stop it", async (t) => {
  const { send, begin, go, told, stands, world } = await hubWith(t);
  await begin();
  assert.deepEqual([mayDrive["POST /drive/wander/start"], mayDrive["POST /drive/wander/keep"], mayDrive["POST /drive/wander/stop"]], [["login"], ["login"], mayDrive["POST /drive/stop"]]);
  for (const who of everyone.filter((one) => one !== "login"))
    for (const path of ["start", "keep"]) assert.deepEqual(await send(who, "POST", `/drive/wander/${path}`, {}), { code: 403, body: notYourKey }, `${who} ${path}`);
  assert.equal((await send("login", "POST", "/drive/wander/start", {}, { origin: "https://elsewhere.example" })).code, 403);
  assert.equal((await told()).on, false);
  for (const who of everyone.filter((one) => one !== "wall" && one !== "camera")) {
    await go();
    const stopped = await send(who, "POST", "/drive/wander/stop", who === "hub" ? "not json" : {});
    world.keep = null;
    assert.equal(stopped.code, 200, who);
    assert.deepEqual([(stopped.body as WanderTold).on, (stopped.body as WanderTold).ended?.why], [false, "asked"], who);
    await stands(who);
  }
  assert.equal(((await send("login", "GET", "/drive")).body as Look).on, true, "drive mode stays on");
});

test("it carries on while its page keeps asking, and stops when the page goes quiet", async (t) => {
  const { send, begin, go, told, stands, world, until, orders } = await hubWith(t);
  await begin();
  const id = await go();
  await nap(wanderTimes.keepMostMs + 700);
  assert.equal((await told()).go, id);
  assert.equal(((await send("login", "GET", "/drive")).body as Look).driver?.id, wanderId);
  assert.equal(((await send("wall", "GET", "/drive/wander")).body as WanderTold).on, true);
  assert.deepEqual(await send("login", "POST", "/drive/wander/keep", { go: "0a1b2c3d" }), { code: 409, body: wanderNo("over") });
  assert.equal((await told()).on, true);
  world.keep = null;
  const quiet = performance.now();
  await until(() => orders().at(-1)?.go === false, "it stops by itself");
  assert.ok(performance.now() - quiet < wanderTimes.keepMostMs + 800);
  await stands("quiet page");
  assert.equal((await told()).ended?.why, "lost");
  assert.deepEqual(await send("login", "POST", "/drive/wander/keep", { go: id }), { code: 409, body: wanderNo("lost") });
  await stands("a late keep");
});

test("a person's stick, a Nunchuk, the menu or a new set-up takes it back, with Jarvis's own driving off or on", async (t) => {
  for (const drives of ["off", "on"]) {
    const { send, begin, go, told, stands, world } = await hubWith(t, { JARVIS_DRIVES: drives });
    await begin();
    const setup = ((await send("login", "GET", "/drive")).body as Look).setup;
    const ways: [string, () => Promise<unknown>][] = [
      ["a stick", async () => {
        for (let n = 1; n <= 3; n += 1) await send("controller", "POST", "/drive/sticks", pushed(n, n > 1, n > 1 ? 0.5 : 0));
        await send("controller", "POST", "/drive/sticks", pushed(4, false, 0));
      }],
      ["a Nunchuk", async () => {
        const hand = (n: number, y: number) => send("nunchuk", "POST", "/drive/hand", { v: 1, boot: "0badf00d", n, kind: "nunchuk", go: false, drive: 0, slide: 0, spin: 0, buttons: 0, y });
        assert.equal((await hand(1, 0)).code, 200);
        await hand(2, 0.9);
        await hand(3, 0);
      }],
      ["one of a Nunchuk's extra buttons", async () => {
        const hand = (n: number, extra: number) => send("nunchuk", "POST", "/drive/hand", { v: 1, boot: "0badf00e", n, kind: "nunchuk", go: false, drive: 0, slide: 0, spin: 0, buttons: 0, y: 0, extra });
        assert.equal((await hand(1, 0)).code, 200);
        await hand(2, 1);
        await hand(3, 0);
      }],
      ["the menu", async () => {
        await send("login", "POST", "/drive/menu", { open: true });
        await send("login", "POST", "/drive/menu", { open: false });
      }],
      ["the wiring, from a controller", () => send("controller", "POST", "/drive/wiring", { on: true })],
      ["the set-up", () => send("login", "PUT", "/drive/setup", setup)],
      ["a pad's button", () => send("pad", "POST", "/gadgets/presses", { boot: "bootbootboot", n: 1, ago: 5, button: "a", action: "down" })],
    ];
    for (const [words, take] of ways) {
      await go();
      await take();
      const { on, ended } = await told();
      assert.deepEqual([on, ended?.why], [false, "taken"], `${words}, drives ${drives}`);
      await stands(words);
      world.keep = null;
      await nap(wanderTimes.handOldMs);
    }
  }
});

test("Stop, guests and a lockdown end it, and guests can't set it off", async (t) => {
  const { send, begin, go, told, stands, guests, lockdown, world, until, orders } = await hubWith(t);
  await begin();
  await go();
  await send("handheld", "POST", "/drive/stop", {});
  await stands("Stop");
  assert.equal((await told()).ended?.why, "stopped");
  await begin();
  await go();
  await guests(true);
  await until(() => orders().at(-1)?.go === false, "guests stop it");
  await stands("guests");
  assert.equal((await told()).ended?.why, "guests");
  for (const path of ["start", "keep"]) {
    const no = await send("login", "POST", `/drive/wander/${path}`, path === "start" ? {} : { go: "0a1b2c3d" });
    assert.deepEqual([no.code, (no.body as { why?: string }).why], [409, "guests"], path);
  }
  assert.equal((await send("login", "POST", "/drive/wander/stop", {})).code, 200);
  await guests(false);
  await begin();
  await go();
  await lockdown.lock("phone", new Date());
  await nap(300);
  world.keep = null;
  assert.equal((await send("robot", "POST", "/drive/robot", {})).code, 423, "the robot's told nothing more, so it stops itself");
  assert.deepEqual([(await send("login", "POST", "/drive/wander/start", {})).code, (await send("jarvis", "POST", "/drive/wander/stop", {})).code, (await send("jarvis", "POST", "/drive/stop", {})).code], [423, 423, 200]);
});

test("the wrong shape is refused, and moves nothing", async (t) => {
  const { send, begin, told } = await hubWith(t);
  await begin();
  for (const [path, body] of [["start", { fast: true }], ["start", []], ["start", null], ["start", undefined], ["keep", {}], ["keep", { go: "x" }], ["keep", { go: "0a1b2c3d", more: 1 }], ["keep", []]] as const) {
    assert.deepEqual(await send("login", "POST", `/drive/wander/${path}`, body), { code: 400, body: wanderShape }, `${path} ${JSON.stringify(body)}`);
  }
  assert.equal((await send("login", "POST", "/drive/wander/keep", "{")).code, 400);
  assert.equal((await told()).on, false);
});

test("it and Jarvis never drive at once: whoever's second is told somebody's got the controls", async (t) => {
  const { send, begin, go, told, world } = await hubWith(t, { JARVIS_DRIVES: "on" });
  await begin();
  const ask = { goal: "look", words: "have a look round" };
  await send("login", "POST", "/drive/cameras/robot/ready", { v: 1, boot: "77aa01fe", name: "Robot", kind: "phone", after: -1 }, { "x-sign": "1" });
  await send("login", "POST", "/drive/wander/start", {});
  const early = await send("jarvis", "POST", "/drive/himself/go", ask);
  assert.deepEqual([early.code, (early.body as { why: string }).why, (await told()).on], [409, "taken", true], "while it's still looking");
  await go();
  const his = await send("jarvis", "POST", "/drive/himself/go", ask);
  assert.deepEqual([his.code, (his.body as { why: string }).why, (await told()).on], [409, "taken", true]);
  world.keep = null;
  await send("login", "POST", "/drive/wander/stop", {});
  await send("login", "POST", "/drive/cameras/robot/ready", { v: 1, boot: "77aa01fe", name: "Robot", kind: "phone", after: -1 }, { "x-sign": "1" });
  await send("login", "GET", "/drive/cameras/robot/frame?after=-1");
  await send("login", "POST", "/drive/cameras/robot/frame?boot=77aa01fe", picture);
  const started = await send("jarvis", "POST", "/drive/himself/go", ask);
  assert.equal(started.code, 200, JSON.stringify(started.body));
  assert.deepEqual(await send("login", "POST", "/drive/wander/start", {}), { code: 409, body: { error: wanderTaken, why: "taken" } });
  assert.equal(((await send("jarvis", "GET", "/drive/himself")).body as { on: boolean }).on, true, "and his go is left alone");
});

test("with no robot heard it waits a moment, then says so", async (t) => {
  const { send, world } = await hubWith(t, {}, false);
  await send("login", "POST", "/drive/start", { robot: "real" });
  const no = await send("login", "POST", "/drive/wander/start", {});
  assert.deepEqual([no.code, (no.body as { why: string; error: string }).why, (no.body as { error: string }).error], [409, "no-robot", "The hub can't hear the robot, so it's staying put."]);
  const waiting = send("login", "POST", "/drive/wander/start", {});
  world.robot = true;
  assert.equal((await waiting).code, 200);
});

test("Stop calls off a start that's still waiting to hear the robot", async (t) => {
  const it = await hubWith(t, {}, false);
  assert.equal((await it.send("login", "POST", "/drive/start", { robot: "real" })).code, 200);
  const waiting = it.send("login", "POST", "/drive/wander/start", {});
  await nap(150);
  assert.equal((await it.send("login", "POST", "/drive/wander/stop", {})).code, 200);
  it.world.robot = true;
  const reply = await waiting;
  assert.deepEqual([reply.code, (reply.body as { why: string }).why], [409, "asked"]);
  await nap(300);
  assert.equal((await it.told()).on, false);
});

test("a party on the hub counts as guests, so it won't set off", async (t) => {
  const it = await hubWith(t, { PARTY: "on" });
  await it.begin();
  await it.go();
  assert.equal((await it.send("login", "POST", "/party/start", { guests: 4 })).code, 200);
  await it.stands("a party stops it");
  assert.equal((await it.told()).ended?.why, "guests");
  const again = await it.send("login", "POST", "/drive/wander/start", {});
  assert.deepEqual([again.code, (again.body as { why: string }).why], [409, "guests"]);
});
