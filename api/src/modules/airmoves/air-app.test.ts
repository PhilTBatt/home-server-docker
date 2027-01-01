import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { sessionsOn, testSessions } from "../auth/test-phone.js";
import { createGadgets, type Gadget } from "../gadgets/gadgets.js";
import { fewest, hub, jarvis, nets, overHttps, page, phone, wall } from "../gadgets/test-app.js";
import { roomParts } from "../lights/setup.js";
import { pretendWiz } from "../lights/stand-in.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { notYourKey } from "../drive/who.js";
import { needs, unsureSaid, type AirView, type Answer } from "./moves.js";
import { airCallers, airDoesShape, airDrawers, airDrawnShape, airFull, airGuest, airLocked, airNameShape, airNameTaken, airOwnKind, airShape, airUnknown } from "./routes.js";
import { drawnShape, type ShapeName } from "./test-shapes.js";

async function house(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "air-app-"));
  const config = readConfig({ ...fewest, ...sessionsOn, WALL_LOOK: "new", MODES: "on", LOCKDOWN: "on", PICO_GADGETS: "on", DRIVE_MODE: "on" });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const lockdown = createLockdown({ file: lockdownPath(dir) });
  await lockdown.load();
  const file = join(dir, "gadgets.json");
  const gadgets = createGadgets({ file });
  await gadgets.load();
  const app = await buildApp({ logger: false, room: roomParts(config, { wiz: pretendWiz().ask }).room, loginSessions: testSessions(), config, modes, lockdown, nunchukFile: join(dir, "nunchuk.json"), airMovesFile: join(dir, "air-moves.json"), driveFile: join(dir, "drive.json"), gadgets: { file, gadgets, nets } });
  t.after(() => app.close());
  const key = async (kind: Gadget["kind"]) => {
    const made = await gadgets.add({ name: `My ${kind}`, kind }, new Date());
    return overHttps(typeof made === "object" ? made.token : assert.fail("no gadget"));
  };
  let n = 0;
  const body = (name: ShapeName, goes: number, more: object = {}) => ({ v: 1, boot: "0a1b2c3d", n: (n += 1), from: "nunchuk", every: 20, felt: drawnShape(name, { goes }), ...more });
  const send = (payload: object, who: object) => app.inject({ method: "POST", url: "/air-moves/drawn", payload, ...who });
  const change = (method: "POST" | "PUT" | "DELETE", url: string, payload?: object, headers: Record<string, string> = page) => app.inject({ method, url: `/air-moves${url}`, cookies: phone, headers, ...(payload === undefined ? {} : { payload }) });
  const view = async () => (await app.inject({ url: "/air-moves", cookies: phone })).json() as AirView;
  const shown = async (after = -1) => (await app.inject({ url: `/wall/jarvis?after=${String(after)}&step=0&screen=tvscreen01`, headers: wall })).json();
  const guests = (come: boolean) => modes.set({ mode: come ? "guest" : "normal", by: "phone", until: null }, new Date());
  return { app, key, body, send, change, view, shown, guests, lockdown };
}

test("taught from the phone and drawn with the Nunchuk's own key, a move runs what was picked and the wall says so", async (t) => {
  const it = await house(t);
  const nunchuk = { headers: await it.key("nunchuk") };
  assert.equal((await it.change("POST", "", { name: "Circle", does: { move: "open-page", with: "server" } })).statusCode, 200);
  await it.change("POST", "/m1/lesson", { on: true });
  for (let goes = 1; goes <= needs; goes += 1) assert.equal((await it.send(it.body("circle", goes), nunchuk)).json().did, "taught");
  assert.equal((await it.change("POST", "/m1/lesson", { on: false })).json().lesson, null);
  const before = await it.shown();
  const ran = (await it.send(it.body("circle", 9), nunchuk)).json() as Answer;
  assert.deepEqual([ran.did, ran.ok, ran.move], ["ran", true, "m1"]);
  const after = await it.shown();
  assert.equal(after.page?.id, "server");
  assert.match(JSON.stringify(after.controls), /Circle: Open a page/);
  assert.notDeepEqual(after.page, before.page);
  assert.equal((await it.send(it.body("zigzag", 9), nunchuk)).json().said, unsureSaid);
  assert.match(JSON.stringify((await it.shown()).controls), new RegExp(unsureSaid));
  const seen = await it.view();
  assert.deepEqual([seen.moves[0]?.words, seen.moves[0]?.ready, seen.last?.did], ["Open a page: The server", true, "unsure"]);
});

test("a move set to pick, back or the menu steps the page that's up, as the same button does", async (t) => {
  const it = await house(t);
  const nunchuk = { headers: await it.key("nunchuk") };
  await it.change("POST", "", { name: "Circle", does: null });
  await it.change("POST", "/m1/lesson", { on: true });
  for (let goes = 1; goes <= needs; goes += 1) await it.send(it.body("circle", goes), nunchuk);
  await it.change("POST", "/m1/lesson", { on: false });
  let after = (await it.shown()).seq;
  for (const [move, step] of [["pick", "choose"], ["close", "back"], ["menu", "menu"], ["menu-down", "down"], ["what-buttons-do", "buttons"]] as const) {
    await it.change("PUT", "/m1", { does: { move } });
    const ran = (await it.send(it.body("circle", 9), nunchuk)).json() as Answer;
    const now = await it.shown(after);
    assert.deepEqual([ran.did, now.controls.steps.slice(-2).map((one: { do: string }) => one.do), now.page], ["ran", [step, "used"], null], move);
    after = now.seq;
  }
});

test("a page passes on what a plugged-in Nunchuk drew, and a hand or a glove sent from a page is taught beside it", async (t) => {
  const it = await house(t);
  const login = { cookies: phone, headers: page };
  await it.change("POST", "", { name: "Circle", does: { move: "home" } });
  await it.change("POST", "/m1/lesson", { on: true });
  for (let goes = 1; goes <= needs; goes += 1) await it.send(it.body("circle", goes), login);
  for (let goes = 1; goes <= needs; goes += 1) await it.send(it.body("circle", goes, { from: "hand" }), login);
  await it.change("POST", "/m1/lesson", { on: false });
  assert.deepEqual((await it.view()).moves[0]?.takes, { nunchuk: needs, hand: needs });
  await it.shown();
  assert.deepEqual([(await it.send(it.body("circle", 9), login)).json().move, (await it.send(it.body("circle", 9, { from: "hand" }), login)).json().move], ["m1", "m1"]);
});

test("only the Nunchuk's key or the hub's own page may draw, a gadget only as itself, and only the phone's login may teach or read", async (t) => {
  const it = await house(t);
  const nunchuk = { headers: await it.key("nunchuk") };
  const tried = async (payload: object, who: object) => {
    const reply = await it.send(payload, who);
    return [reply.statusCode, reply.json()];
  };
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }]) assert.deepEqual(await tried(it.body("circle", 1), who), [403, airDrawers]);
  assert.deepEqual(await tried(it.body("circle", 1), { headers: await it.key("controller") }), [403, notYourKey]);
  assert.equal((await it.send(it.body("circle", 1), { headers: wall })).statusCode, 401);
  assert.deepEqual(await tried(it.body("circle", 1, { from: "hand" }), nunchuk), [403, airOwnKind]);
  assert.deepEqual(await tried({ v: 1 }, nunchuk), [400, airDrawnShape]);
  assert.equal((await it.send({ ...it.body("circle", 1), more: "x".repeat(9000) }, nunchuk)).statusCode, 413);
  for (const [method, url, payload] of [["POST", "", { name: "A", does: null }], ["PUT", "/m1", { name: "A" }], ["DELETE", "/m1", undefined], ["POST", "/m1/lesson", { on: true }], ["POST", "/m1/forget", { what: "all" }]] as const) {
    for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }]) assert.deepEqual((await it.app.inject({ method, url: `/air-moves${url}`, ...who, ...(payload === undefined ? {} : { payload }) })).json(), airCallers, `${method} ${url}`);
    assert.equal((await it.app.inject({ method, url: `/air-moves${url}`, ...nunchuk, ...(payload === undefined ? {} : { payload }) })).statusCode, 401, `${method} ${url}`);
  }
  for (const headers of [hub, jarvis]) assert.deepEqual((await it.app.inject({ url: "/air-moves", headers })).json(), airCallers);
  assert.equal((await it.view()).moves.length, 0);
});

test("guests and a lockdown stop moves being drawn, taught and read", async (t) => {
  const it = await house(t);
  const nunchuk = { headers: await it.key("nunchuk") };
  await it.change("POST", "", { name: "Circle", does: { move: "home" } });
  const all = async () => {
    const replies = [await it.send(it.body("circle", 1), nunchuk), await it.change("POST", "/m1/lesson", { on: true }), await it.app.inject({ url: "/air-moves", cookies: phone })];
    return replies.map((one) => [one.statusCode, one.json()]);
  };
  await it.guests(true);
  assert.deepEqual(await all(), Array.from({ length: 3 }, () => [409, airGuest]));
  await it.guests(false);
  assert.equal((await it.view()).moves.length, 1);
  await it.lockdown.lock("phone", new Date());
  assert.deepEqual(await all(), Array.from({ length: 3 }, () => [423, airLocked]));
});

test("each wrong ask is told what's wrong with it, in words", async (t) => {
  const it = await house(t);
  const said = async (...ask: Parameters<typeof it.change>) => {
    const reply = await it.change(...ask);
    return [reply.statusCode, reply.json()];
  };
  assert.deepEqual(await said("POST", "", { name: "", does: null }), [400, airNameShape]);
  assert.deepEqual(await said("POST", "", { name: "Circle", does: { move: "talk" } }), [400, airDoesShape]);
  assert.deepEqual(await said("POST", "", { name: "Circle" }), [400, airShape]);
  for (let at = 1; at <= 12; at += 1) assert.equal((await it.change("POST", "", { name: `Move ${String(at)}`, does: null })).statusCode, 200);
  assert.deepEqual(await said("POST", "", { name: "Circle", does: null }), [409, airFull]);
  assert.deepEqual(await said("PUT", "/m1", { name: "Move 2" }), [409, airNameTaken]);
  assert.deepEqual(await said("PUT", "/m1", {}), [400, airShape]);
  assert.deepEqual(await said("PUT", "/m99", { name: "Gone" }), [404, airUnknown]);
  assert.deepEqual(await said("DELETE", "/m99"), [404, airUnknown]);
  assert.deepEqual(await said("POST", "/m1/lesson", { on: 1 }), [400, airShape]);
  assert.deepEqual(await said("POST", "/m1/forget", { what: "some" }), [400, airShape]);
  assert.deepEqual((await it.change("PUT", "/m1", { does: { move: "home" } })).json().moves[0].does, { move: "home" });
  assert.equal((await it.change("PUT", "/m1", { name: "Ring" })).json().moves[0].does.move, "home");
});
