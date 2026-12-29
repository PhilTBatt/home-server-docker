import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { createModelLibrary } from "../modellibrary/library.js";
import { knownParts, type KnownPart } from "./known.js";
import { askedForMs, droppedSays } from "./known-words.js";
import type { Rendered, Renderer } from "./render.js";
import { designGuest, designLocked, designOwners, designReadyShape, designSayShape, renderFailedSays } from "./routes.js";
import { createDesignParts } from "./setup.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic", LOCKDOWN: "on" };
const phone = { cookies: { hub_token: fewest.API_TOKEN } };
const jarvis = { headers: { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` } };
const wall = { headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } };
type Who = { cookies?: Record<string, string>; headers?: Record<string, string> };
const fitted = knownParts.find((part) => part.sizes.filter((size) => size.ask !== null).length === 1) as KnownPart;
const asked = fitted.sizes.find((size) => size.ask !== null) as KnownPart["sizes"][number];

function slab(x: number, y: number, z: number): Rendered {
  const faces = [[0, 0, 0, 0, y, 0, x, y, 0], [0, 0, 0, x, y, 0, x, 0, 0], [0, 0, z, x, 0, z, x, y, z], [0, 0, z, x, y, z, 0, y, z]];
  const stl = Buffer.alloc(84 + faces.length * 50);
  stl.writeUInt32LE(faces.length, 80);
  faces.forEach((face, index) => face.forEach((value, each) => stl.writeFloatLE(value, 96 + index * 50 + each * 4)));
  return { stl, triangles: faces.length };
}

async function appWith(env: Record<string, string> = {}, render?: Renderer["render"]) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "say-lock-"))) });
  await lockdown.load();
  const dir = await mkdtemp(join(tmpdir(), "say-app-"));
  let n = 0;
  const renders: Record<string, number>[] = [];
  const answers: Rendered[] = [];
  const renderer: Renderer = {
    async render(scad, values, signal) {
      renders.push(values);
      return render !== undefined ? render(scad, values, signal) : (answers.shift() ?? slab(20, 20, 10));
    },
    running: async () => true,
  };
  const modelLibrary = createModelLibrary({ dir, makeId: () => (++n).toString(16).padStart(8, "0"), pause: async () => undefined });
  const designParts = createDesignParts({ dir, most: config.modelDesign?.most, renderer });
  const app = await buildApp({ logger: false, config, modes, lockdown, modelLibrary, designParts, printListFile: join(dir, "print-list.json"), pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json") });
  const post = (url: string, body: unknown, who: Who = phone) => app.inject({ method: "POST", url, payload: JSON.stringify(body), ...who, headers: { "content-type": "application/json", ...(who.headers ?? {}) } });
  const get = (url: string, who: Who = phone) => app.inject({ method: "GET", url, ...who });
  const state = async () => (await get("/design")).json();
  const say = async (request: string, who: Who = phone) => {
    const reply = await post("/design/say", { request }, who);
    assert.equal(reply.statusCode, 200, reply.body);
    return reply.json();
  };
  return { app, modes, lockdown, post, get, state, say, renders, answers, modelLibrary };
}

async function later<T>(ms: number, work: () => Promise<T>): Promise<T> {
  const real = Date.now;
  Date.now = () => real() + ms;
  try {
    return await work();
  } finally {
    Date.now = real;
  }
}

test("the parts the hub knows are listed and opened with Claude switched off, and Jarvis may read the list but not open one from it", async () => {
  const { app, get, post, renders } = await appWith();
  const listed = (await get("/design/ready", jarvis)).json().parts;
  assert.deepEqual(listed, knownParts.map(({ id, title, names, group, about, print }) => ({ id, title, names, group, about, print })));
  const opened = (await post("/design/ready", { id: "spacer" })).json().design;
  assert.deepEqual([opened.part, opened.ready, opened.print === "", opened.check[0], opened.unsaved], ["spacer", true, false, "20 by 20 by 10 mm", true]);
  assert.equal(renders[0].height, 10);
  for (const bad of [{}, { id: "nothing" }, { id: 5 }, { id: "spacer", scad: "cube(1);" }]) assert.deepEqual((await post("/design/ready", bad)).json(), designReadyShape, JSON.stringify(bad));
  assert.deepEqual((await post("/design/ready", { id: "spacer" }, jarvis)).json(), designOwners);
  assert.equal((await get("/design/ready", wall)).statusCode, 401);
  assert.equal((await post("/design/say", { request: "a spacer" }, wall)).statusCode, 401);
  await app.close();
});

test("said to the phone, a part is made at the sizes said and changed after, and isn't saved until he saves it", async () => {
  const { app, say, state, renders, modelLibrary } = await appWith();
  const made = await say("a spacer 12 mm tall for an M3 screw");
  assert.deepEqual([made.did, made.shown], ["made", null]);
  assert.match(made.says, /height 12 mm and screw hole 3\.4 mm for an M3/);
  assert.deepEqual([renders[0].height, renders[0].hole], [12, 3.4]);
  assert.deepEqual(await say("make it 5 mm taller"), { did: "changed", says: "The height is now 17 mm.", shown: null });
  assert.equal(renders[1].height, 17);
  assert.equal((await say("make the spacer 18 mm tall")).did, "changed", "the one that's open is changed");
  assert.equal((await say("make the spacer 17 mm tall")).did, "changed");
  const now = (await state()).design;
  assert.deepEqual([now.part, now.request, now.saved, now.params[0].value], ["spacer", "a spacer 12 mm tall for an M3 screw", null, 17]);
  assert.deepEqual(await say("make it louder"), { did: "unknown", claude: false, open: true });
  assert.deepEqual([renders.length, (await modelLibrary.list()).length], [4, 0]);
  const another = await say("a spacer 20 mm tall for an M4 screw");
  assert.deepEqual([another.did, renders[4].hole], ["made", 4.5], "a spacer is a new one, whatever's open");
  await app.close();
  const on = await appWith({ MODEL_DESIGN: "on" });
  assert.deepEqual(await on.say("a dragon with wings"), { did: "unknown", claude: true, open: false });
  assert.equal((await on.state()).claude, true);
  await on.say("a spacer 12 mm tall for an M3 screw", jarvis);
  assert.deepEqual(await on.say("make it thicker with a curly edge", jarvis), { did: "unknown", claude: true, open: true });
  assert.equal((await on.state()).work, null, "working out a change never sends it to Claude");
  await on.app.close();
});

test("said to Jarvis, a made or changed part is saved and picked for the wall, and the change replaces the one before", async () => {
  const { app, say, get, modelLibrary } = await appWith();
  assert.equal((await say("a spacer 10 mm tall for an M3 screw", jarvis)).shown, "00000001");
  assert.equal((await get("/wall/pages/model", wall)).json().details.model.id, "00000001");
  const changed = await say("make it 20 mm tall", jarvis);
  assert.deepEqual([changed.did, changed.shown, (await modelLibrary.list()).map((one) => one.id)], ["changed", "00000002", ["00000002"]]);
  assert.equal((await get("/wall/pages/model", wall)).json().details.model.id, "00000002");
  await later(11 * 60_000, async () => {
    assert.deepEqual(await say("make it taller", jarvis), { did: "unknown", claude: false, open: false }, "ten minutes on, a spoken make it is no longer the part's");
    assert.equal((await say("make it taller")).did, "changed", "the phone can still change it");
  });
  await app.close();
});

test("the same part said twice, or changed again while the last one is still being saved, leaves one model and not a pile", async () => {
  const { app, say, state, answers, modelLibrary } = await appWith();
  await say("a spacer 12 mm tall for an M3 screw", jarvis);
  await say("a spacer 12 mm tall for an M3 screw", jarvis);
  assert.equal((await modelLibrary.list()).length, 1);
  const add = modelLibrary.add.bind(modelLibrary);
  let open = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  let adding = 0;
  modelLibrary.add = async (...given) => {
    adding += 1;
    if (adding === 1) await gate;
    return add(...given);
  };
  const first = say("make it 5 mm taller", jarvis);
  while (adding < 1) await new Promise((resolve) => setImmediate(resolve));
  const second = say("make it 5 mm taller", jarvis);
  while ((await state()).design.params[0].value !== 22 || (await state()).design.rendering) await new Promise((resolve) => setImmediate(resolve));
  open();
  const [, last] = [await first, await second];
  assert.deepEqual([(await modelLibrary.list()).map((one) => one.id), (await state()).design.saved], [[last.shown], last.shown]);
  answers.push({ failed: "busy", says: "" });
  await say("make it 5 mm taller", jarvis);
  assert.equal((await state()).design.saved, last.shown);
  await say("a spacer 30 mm tall for an M3 screw", jarvis);
  assert.equal((await modelLibrary.list()).length, 2, "a different spacer is another model");
  await app.close();
});

test("a change that's undone while the one before is still being saved keeps where that one went", async () => {
  const { app, say, state, answers, modelLibrary } = await appWith();
  const add = modelLibrary.add.bind(modelLibrary);
  let open = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  let adding = 0;
  modelLibrary.add = async (...given) => {
    adding += 1;
    if (adding === 1) await gate;
    return add(...given);
  };
  const first = say("a spacer 12 mm tall for an M3 screw", jarvis);
  while (adding < 1) await new Promise((resolve) => setImmediate(resolve));
  answers.push({ failed: "busy", says: "" });
  assert.equal((await say("make it 5 mm taller", jarvis)).did, "failed");
  open();
  await first;
  assert.equal((await say("make it 6 mm taller", jarvis)).says, "The height is now 18 mm.");
  assert.deepEqual((await modelLibrary.list()).map((one) => one.id), [(await state()).design.saved]);
  await app.close();
});

test("a part he couldn't save says so and claims no wall", async () => {
  const { app, say, modelLibrary } = await appWith();
  modelLibrary.add = async () => {
    throw new Error("full");
  };
  const made = await say("a spacer, just guess", jarvis);
  assert.deepEqual([made.did, made.shown], ["made", null]);
  assert.match(made.says, /couldn't save it to your models/);
  await app.close();
});

test("a size that must fit is asked for, held two minutes through other talk, answered by a bare number and shown to the phone", async () => {
  const { app, say, state, renders } = await appWith();
  assert.deepEqual(await say(`a ${fitted.names[0]}`, jarvis), { did: "asks", says: asked.ask });
  assert.deepEqual((await state()).asks, { title: fitted.title, says: asked.ask, label: asked.label, unit: asked.unit, min: asked.min, max: asked.max, screw: false });
  assert.deepEqual([renders.length, (await state()).design], [0, null]);
  assert.deepEqual(await say("what time is it", jarvis), { did: "unknown", claude: false, open: false });
  assert.equal((await say(String(asked.max + 1), jarvis)).did, "failed");
  assert.notEqual((await state()).asks, null, "it's still being asked");
  const made = await say(`${asked.max}`, jarvis);
  assert.deepEqual([made.did, made.shown, renders[0][asked.name], (await state()).asks], ["made", "00000001", asked.max, null]);
  await say(`a ${fitted.names[0]}`);
  const guessed = await say("I don't know");
  assert.equal(guessed.did, "made");
  assert.match(guessed.says, /I guessed .*measure that before you print/);
  assert.equal(renders[1][asked.name], asked.value);
  await say(`a ${fitted.names[0]}`);
  assert.deepEqual(await say("make it taller"), { did: "unknown", claude: false, open: true }, "the part before isn't changed while a new one is being asked about");
  assert.deepEqual(await say("never mind"), { did: "dropped", says: droppedSays });
  assert.equal((await state()).asks, null);
  await say(`a ${fitted.names[0]}`);
  await later(askedForMs, async () => {
    assert.deepEqual(await say("12"), { did: "unknown", claude: false, open: true });
    assert.equal((await state()).asks, null);
  });
  await app.close();
});

test("a missing size is asked for one at a time, and the page is told which one is a screw", async () => {
  const { app, say, state, renders } = await appWith();
  assert.deepEqual(await say("a spacer", jarvis), { did: "asks", says: "How tall should the spacer be?" });
  assert.equal((await state()).asks.screw, false);
  assert.deepEqual(await say("12", jarvis), { did: "asks", says: "What screw goes through it, like M3?" });
  assert.deepEqual([(await state()).asks.screw, renders.length], [true, 0]);
  assert.equal((await say("three", jarvis)).did, "made");
  assert.deepEqual([renders[0].height, renders[0].hole], [12, 3.4]);
  await say("a spacer");
  assert.equal((await say("guess the rest")).did, "made");
  await app.close();
});

test("a size out of range is asked for again with the others kept, and one for the part that's open leaves it as it was", async () => {
  const { app, say, state, renders } = await appWith();
  const tall = await say("a spacer 200 mm tall for an M3 screw", jarvis);
  assert.deepEqual(tall, { did: "asks", says: "The height can be from 2 to 80 mm, so 200 mm won't work. Say another size." });
  assert.deepEqual([(await state()).asks.says, renders.length], [tall.says, 0]);
  assert.equal((await say("90", jarvis)).did, "failed");
  assert.equal((await state()).asks.label, "Height", "it's still being asked");
  assert.equal((await say("20", jarvis)).did, "made");
  assert.deepEqual([renders[0].height, renders[0].hole], [20, 3.4]);
  for (const said of ["make it 900 mm tall", "make the spacer 900 mm tall"]) assert.deepEqual(await say(said, jarvis), { did: "failed", says: "The height can be from 2 to 80 mm, so 900 mm won't work. It's still as it was." }, said);
  assert.deepEqual([(await state()).asks, (await state()).design.params[0].value], [null, 20]);
  await say("a box");
  const deep = await say("80 by 50 by 900");
  assert.equal(deep.did, "failed");
  assert.deepEqual([(await state()).asks.label, (await state()).asks.says], ["Height inside", deep.says]);
  await say("30");
  assert.deepEqual([renders[1].length, renders[1].width, renders[1].height], [80, 50, 30]);
  await app.close();
});

test("a render that fails is never called made: each failure has its own words, and a change that fails leaves the part as it was", async () => {
  const { app, say, state, answers, modelLibrary } = await appWith();
  for (const failed of ["not running", "busy", "too slow", "too big", "render failed"] as const) {
    answers.push({ failed, says: "raw words" });
    assert.deepEqual(await say("a spacer, just guess", jarvis), { did: "failed", says: renderFailedSays(failed, "Spacer") });
  }
  assert.equal(new Set((["not running", "busy", "too slow", "too big", "render failed"] as const).map((one) => renderFailedSays(one, "Spacer"))).size, 5);
  assert.equal((await modelLibrary.list()).length, 0);
  await say("a spacer 10 mm tall for an M3 screw", jarvis);
  answers.push({ failed: "busy", says: "raw words" });
  assert.deepEqual(await say("make it 5 mm taller", jarvis), { did: "failed", says: `${renderFailedSays("busy", "Spacer")} It's still as it was.` });
  assert.deepEqual([(await state()).design.params[0].value, (await state()).design.ready], [10, true]);
  assert.equal((await say("make it 5 mm taller", jarvis)).says, "The height is now 15 mm.", "asked again it's added once, not twice");
  answers.push(slab(400, 400, 10));
  assert.deepEqual(await say("make it 20 mm tall", jarvis), { did: "failed", says: "At those sizes it's too big for the printer. It's still as it was." });
  assert.equal((await state()).design.params[0].value, 15);
  assert.equal((await say("make it 900 mm tall", jarvis)).did, "failed");
  await app.close();
});

test("a part overtaken by a newer one says so instead of claiming the newer one's model", async () => {
  const waiting: ((made: Rendered) => void)[] = [];
  const { app, say, state } = await appWith({}, (_scad, _values, signal) => new Promise((resolve) => {
    waiting.push(resolve);
    signal?.addEventListener("abort", () => resolve({ failed: "not running", says: "" }));
  }));
  const first = say("a spacer 10 mm tall for an M3 screw", jarvis);
  while (waiting.length < 1) await new Promise((resolve) => setImmediate(resolve));
  const second = say("a spacer 20 mm tall for an M3 screw", jarvis);
  while (waiting.length < 2) await new Promise((resolve) => setImmediate(resolve));
  waiting[1](slab(20, 20, 20));
  assert.deepEqual([(await first).did, (await second).did, (await state()).design.params[0].value], ["failed", "made", 20]);
  await app.close();
});

test("the model is measured once for each new one, for Claude Code's designs too", async () => {
  const { app, post, state } = await appWith();
  const scad = "width = 30;\ncube(width);\n";
  await post("/design/scad", { title: "Block", scad, params: [{ name: "width", label: "Width", value: 30, min: 10, max: 80, step: 1, unit: "mm" }] }, { headers: { authorization: `Bearer ${fewest.API_TOKEN}` } });
  const design = (await state()).design;
  assert.deepEqual([design.part, design.print, design.check], [null, null, ["20 by 20 by 10 mm", "Sits flat on the bed", "Should print without supports"]]);
  await app.close();
});

test("a wrong shape is refused, guest mode hides the parts and the question, and locked down nothing is made", async () => {
  const { app, post, get, say, state, modes, lockdown, renders } = await appWith();
  for (const bad of [null, {}, { request: "" }, { request: 5 }, { request: "x".repeat(1601) }, { request: "a spacer", from: "00000001" }]) assert.deepEqual((await post("/design/say", bad)).json(), designSayShape, JSON.stringify(bad));
  await say(`a ${fitted.names[0]}`);
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.deepEqual([(await state()).asks, (await state()).claude], [null, false]);
  for (const reply of [await get("/design/ready"), await post("/design/ready", { id: "spacer" }), await post("/design/say", { request: "a spacer" }, jarvis)]) assert.deepEqual([reply.statusCode, reply.json()], [409, designGuest]);
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  await lockdown.lock("phone", new Date());
  for (const reply of [await get("/design/ready"), await post("/design/ready", { id: "spacer" }), await post("/design/say", { request: "a spacer" }, jarvis)]) assert.deepEqual([reply.statusCode, reply.json()], [423, designLocked]);
  assert.equal(renders.length, 0);
  await app.close();
});
