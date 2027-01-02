import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { sessionsOn, testSessions } from "../auth/test-phone.js";
import { createEventFeed } from "../events/feed.js";
import { fewest, hub, jarvis, page, phone, wall } from "../gadgets/test-app.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { hubSettings } from "../settings/registry.js";
import { faultGone, faultsGuest, faultShape, faultsLocked, faultsOff, faultsReaders, faultsScript, faultsSenders, turnSenders } from "./routes.js";

const said = { where: "room", asked: "show me the map", said: "Here's the map.", missing: null };
const pressed = { words: "the map's stuck", from: "button", page: { page: "travel", view: "now" }, errors: [] };
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);

async function rig(settings: Record<string, string> = {}) {
  const dir = await mkdtemp(join(tmpdir(), "faults-app-"));
  const config = readConfig({ ...fewest, ...sessionsOn, LOCKDOWN: "on", WALL: "on", MODES: "on", EVENTS: "on", FAULT_REPORTS: "on", ...settings });
    const lockdown = createLockdown({ file: lockdownPath(dir) });
  await lockdown.load();
  const events = createEventFeed({ store: { load: async () => "missing", append: async () => {}, prune: async () => 0 } });
  await events.load();
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {}, events });
  const patches = { view: async () => ({ seenAt: null, next: null, waiting: [], went: [{ name: "morning", others: 0, first: 1228, last: 1230, at: "2026-12-30T10:00:00Z" }], trouble: null, asked: [] }), ask: async () => ({ added: false as const, why: "full" as const }), unask: async () => null };
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, lockdown, events, patches, faultsFolder: join(dir, "faults") });
  const as = { hub: { headers: hub }, jarvis: { headers: jarvis }, wall: { headers: wall }, login: { cookies: phone, headers: page } };
  const send = async (who: keyof typeof as, method: "GET" | "POST" | "DELETE", url: string, payload?: object, more: Record<string, string> = {}) => {
    const reply = await app.inject({ method, url, cookies: who === "login" ? phone : undefined, headers: { ...as[who].headers, ...more }, ...(payload === undefined ? {} : { payload }) });
    return { status: reply.statusCode, body: reply.headers["content-type"]?.toString().includes("json") ? reply.json() : reply.rawPayload };
  };
  return { app, modes, lockdown, events, patches, send };
}

test("FAULT_REPORTS is off unless on, the phone can only turn it off, and off every address says so and nothing is kept", async () => {
  assert.equal(readConfig(fewest).faultReports, undefined);
  assert.throws(() => readConfig({ ...fewest, FAULT_REPORTS: "yes" }), /FAULT_REPORTS \(off or on\)/);
  assert.equal(hubSettings.find((one) => one.key === "FAULT_REPORTS")?.phone, "off-only");
  const { app, send } = await rig({ FAULT_REPORTS: "off" });
  for (const [who, method, url] of [["jarvis", "POST", "/faults/turn"], ["login", "POST", "/faults"], ["login", "GET", "/faults"], ["hub", "GET", "/faults/claude"], ["hub", "GET", "/faults/0a1b2c3d/picture"], ["login", "DELETE", "/faults/0a1b2c3d"]] as const) assert.deepEqual(await send(who, method, url), { status: 404, body: faultsOff }, url);
  assert.equal("faultReports" in (await send("hub", "GET", "/system/features")).body, false);
  await app.close();
});

test("a press on the phone saves the scene: his words, the phone's page, the wall's page, the patch, what was said and what happened", async () => {
  const { app, events, send } = await rig();
  assert.equal((await send("hub", "GET", "/system/features")).body.faultReports, true);
  assert.equal((await send("jarvis", "POST", "/faults/turn", said)).status, 204);
  events.post("dogs.fed");
  events.post("place.left");
  const reached: unknown[] = [];
  const previous = events.previous;
  events.previous = (after, reach) => (reached.push(reach), previous(after, reach));
  const saved = await send("login", "POST", "/faults", pressed);
  assert.equal(saved.status, 201);
  const { faults } = (await send("hub", "GET", "/faults/claude")).body;
  const [fault] = faults;
  assert.deepEqual([faults.length, fault.id, fault.words, fault.from, fault.phone, fault.wall, fault.patch, fault.picture], [1, saved.body.id, pressed.words, "button", pressed.page, { page: "home", tab: null }, { number: 1230, at: "2026-12-30T10:00:00Z" }, "off"]);
  assert.deepEqual(fault.turns.map((one: { asked: string }) => one.asked), ["show me the map"]);
  assert.equal(fault.events.length, 1, "where he went is never in one");
  assert.deepEqual(reached, ["home"], "nor from before midnight");
  const list = (await send("login", "GET", "/faults")).body;
  assert.deepEqual([list.keptDays, list.faults[0].turns, list.faults[0].picture], [7, 1, false]);
  await app.close();
});

test("an answer that failed is in the next report by its address's shape, never what was asked for", async () => {
  const { app, modes, events, patches, send } = await rig();
  const reads = patches.view;
  patches.view = () => { throw new Error("broken"); };
  assert.equal((await send("login", "GET", "/roadmap?secret=abc")).status, 500);
  patches.view = reads;
  await send("login", "GET", "/nowhere");
  await send("login", "POST", "/faults", pressed);
  const failed = async () => (await send("hub", "GET", "/faults/claude")).body.faults[0].failed.map((one: { method: string; route: string; status: number }) => `${one.method} ${one.route} ${one.status}`);
  assert.deepEqual(await failed(), ["GET /roadmap 500"]);
  const answer = events.answer;
  const broken = async () => {
    events.answer = () => { throw new Error("broken"); };
    assert.equal((await send("hub", "GET", "/events/today")).status, 500);
    events.answer = answer;
  };
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  await broken();
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  await send("login", "POST", "/faults", pressed);
  assert.deepEqual(await failed(), ["GET /roadmap 500"], "a guest's isn't kept");
  await broken();
  await send("login", "POST", "/faults", { ...pressed, words: "and again" });
  assert.deepEqual(await failed(), ["GET /roadmap 500", "GET /events/today 500"]);
  await app.close();
});

test("each address takes only its own callers, and the wall none of them", async () => {
  const { app, send } = await rig();
  assert.equal((await send("jarvis", "POST", "/faults", { words: "", from: "room" })).status, 201);
  const { id } = (await send("hub", "GET", "/faults/claude")).body.faults[0];
  for (const [who, method, url, wrong] of [["login", "POST", "/faults/turn", turnSenders], ["jarvis", "GET", "/faults", faultsReaders], ["hub", "GET", "/faults", faultsReaders], ["jarvis", "GET", "/faults/claude", faultsScript], ["login", "GET", "/faults/claude", faultsScript], ["jarvis", "GET", `/faults/${id}/picture`, faultsScript], ["login", "GET", `/faults/${id}/picture`, faultsScript], ["jarvis", "DELETE", `/faults/${id}`, faultsReaders], ["hub", "DELETE", `/faults/${id}`, faultsReaders]] as const) assert.deepEqual(await send(who, method, url, method === "POST" ? said : undefined), { status: 403, body: wrong }, `${who} ${method} ${url}`);
  for (const [method, url] of [["GET", "/faults"], ["POST", "/faults"], ["POST", "/faults/turn"], ["GET", "/faults/claude"]] as const) assert.ok([401, 403].includes((await send("wall", method, url, method === "POST" ? said : undefined)).status), url);
  assert.deepEqual((await send("jarvis", "POST", "/faults", pressed)).body, faultShape, "Jarvis can't pass himself off as the button");
  assert.deepEqual((await send("login", "DELETE", "/faults/ffffffff")).body, faultGone);
  assert.deepEqual([(await send("login", "DELETE", `/faults/${id}`)).body, (await send("hub", "GET", "/faults/claude")).body.faults], [{ deleted: id }, []]);
  assert.ok(faultsSenders.error);
  await app.close();
});

test("one press sent twice by the browser is one report", async () => {
  const { app, send } = await rig();
  const key = { "save-key": "0123456789abcdef0123456789abcdef" };
  const first = await send("login", "POST", "/faults", pressed, key);
  const second = await send("login", "POST", "/faults", pressed, key);
  assert.deepEqual([first.status, second.status, second.body], [201, 200, first.body]);
  assert.equal((await send("login", "POST", "/faults", pressed, { "save-key": "x" })).status, 400);
  await app.close();
});

test("guest mode saves nothing, hides the reports everywhere, and a lockdown shuts them and empties what was said", async () => {
  const { app, modes, lockdown, events, send } = await rig();
  await send("jarvis", "POST", "/faults/turn", said);
  const { id } = (await send("login", "POST", "/faults", pressed)).body;
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  for (const [who, method, url, body] of [["jarvis", "POST", "/faults/turn", said], ["jarvis", "POST", "/faults", { words: "", from: "room" }], ["login", "POST", "/faults", pressed], ["login", "DELETE", `/faults/${id}`, undefined]] as const) assert.deepEqual(await send(who, method, url, body), { status: 403, body: faultsGuest }, `${method} ${url}`);
  assert.deepEqual((await send("hub", "GET", "/faults/claude")).body, { guest: true, faults: [] });
  assert.deepEqual((await send("login", "GET", "/faults")).body, { keptDays: 7, most: 20, faults: [], guest: true });
  events.post("dogs.fed");
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  assert.equal((await send("login", "GET", "/faults")).body.faults.length, 1);
  assert.equal((await send("login", "POST", "/faults", { ...pressed, words: "after guests" })).status, 201);
  const [after] = (await send("hub", "GET", "/faults/claude")).body.faults;
  assert.deepEqual([after.turns.length, after.events.filter((one: { title: string }) => /fed/i.test(one.title))], [1, []], "what happened with guests here isn't in it");
  await lockdown.setPin("482913", null, new Date());
  await lockdown.lock("phone", new Date());
  for (const [who, method, url, body] of [["jarvis", "POST", "/faults/turn", said], ["login", "POST", "/faults", pressed], ["login", "GET", "/faults", undefined], ["hub", "GET", "/faults/claude", undefined], ["hub", "GET", `/faults/${id}/picture`, undefined], ["login", "DELETE", `/faults/${id}`, undefined]] as const) assert.deepEqual(await send(who, method, url, body), { status: 423, body: faultsLocked }, `${method} ${url}`);
  const { challenge } = lockdown.askUndo("login a", new Date()) as { challenge: string };
  assert.equal(await lockdown.undo("login a", challenge, "482913", new Date()), "undone");
  await send("login", "POST", "/faults", { ...pressed, words: "after a lockdown" });
  assert.deepEqual((await send("hub", "GET", "/faults/claude")).body.faults[0].turns, []);
  await app.close();
});

test("the wall's picture goes in a report only while the server's script has been asking for it, and never once it says stop", async () => {
  const { app, modes, send } = await rig();
  const shown = async () => {
    for (;;) {
      const id = (await app.inject({ url: "/wall/jarvis?after=-1", headers: wall })).json().picture?.id;
      if (id !== undefined) return app.inject({ method: "POST", url: `/wall/picture/shot?id=${id}&page=home`, payload: jpeg, headers: { ...wall, "content-type": "image/jpeg" } });
    }
  };
  await send("login", "POST", "/faults", pressed);
  assert.equal((await send("hub", "GET", "/faults/claude")).body.faults[0].picture, "off");
  const asked = app.inject({ method: "POST", url: "/wall/picture", headers: hub });
  await shown();
  await asked;
  const { id } = (await send("login", "POST", "/faults", pressed)).body;
  await shown();
  for (let tries = 0; tries < 100 && (await send("hub", "GET", "/faults/claude")).body.faults[0].picture !== "yes"; tries++) await new Promise((done) => setTimeout(done, 5));
  assert.deepEqual((await send("hub", "GET", `/faults/${id}/picture`)).body, jpeg);
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.equal((await send("hub", "GET", `/faults/${id}/picture`)).status, 404);
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  for (const who of ["jarvis", "login"] as const) assert.equal((await send(who, "POST", "/wall/picture/stop")).status, 403);
  assert.equal((await send("hub", "POST", "/wall/picture/stop")).status, 204);
  await send("login", "POST", "/faults", pressed);
  assert.equal((await send("hub", "GET", "/faults/claude")).body.faults[0].picture, "off");
  await app.close();
});

test("guests arriving while a report is being put together stop it", async () => {
  const { app, modes, patches, send } = await rig();
  const reads = patches.view;
  patches.view = async () => (await modes.set({ mode: "guest", until: null, by: "phone" }, new Date()), reads());
  assert.deepEqual(await send("login", "POST", "/faults", pressed), { status: 403, body: faultsGuest });
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  assert.deepEqual((await send("hub", "GET", "/faults/claude")).body.faults, []);
  await app.close();
});

test("reports past their week go as the hub starts, even with the switch off since", async () => {
  const folder = join(await mkdtemp(join(tmpdir(), "faults-old-")), "faults");
  const old = new Date(Date.now() - 8 * 86_400_000).toISOString();
  await mkdir(folder);
  await writeFile(join(folder, "faults.json"), JSON.stringify({ faults: [{ id: "0a1b2c3d", at: old, from: "room", words: "old", phone: null, wall: null, patch: null, turns: [], events: [], failed: [], pageErrors: [], picture: "yes" }] }));
  await writeFile(join(folder, "0a1b2c3d.jpg"), jpeg);
  const app = await buildApp({ logger: false, config: readConfig({ ...fewest }), faultsFolder: folder });
  await app.ready();
  assert.deepEqual(await readdir(folder), ["faults.json"]);
  await app.close();
});
