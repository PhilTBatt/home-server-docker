import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModelLibrary } from "../modellibrary/library.js";
import { createDrawer } from "../parts/drawer.js";
import { createSizeBook, noSides, type Sides, type Sized } from "../parts/sizes.js";
import { fitsPart, forThing, measuredIn, thingAnswered, valuesFor, withMeasured } from "./for-things.js";
import { knownPart, knownParts, type KnownPart } from "./known.js";
import { createDesignParts } from "./setup.js";

const at = new Date("2027-01-02T10:00:00.000Z");
const sized = (name: string, size: Partial<Sides>, id: string): Sized => ({ id, name, ...noSides, ...size, changed: at.toISOString() });
const four = sized("4xAA battery box", { long: 73, wide: 62, thick: 21 }, "00000004");
const three = sized("3xAA battery box", { long: 67, wide: 46, thick: 15 }, "00000003");
const phone = sized("Pixel 7 phone", { long: 150, wide: 74, thick: 12 }, "00000007");
const mug = sized("Mug", { long: 95, across: 82.3 }, "00000008");
const lead = sized("USB lead", { thick: 3.6 }, "00000009");
const all = [four, three, phone, mug, lead];
const part = (id: string) => knownPart(id) as KnownPart;

test("each part takes the sides that matter to it, rounded up to a step so the thing still goes in", () => {
  assert.deepEqual(valuesFor(part("box"), four), { length: 74, width: 63, height: 22 });
  assert.deepEqual(valuesFor(part("phone-stand"), phone), { phone: 12 });
  assert.deepEqual(valuesFor(part("ring-holder"), mug), { inside: 82.5 });
  assert.deepEqual(valuesFor(part("ring-holder"), four), {}, "a square thing has no one width for a ring");
  assert.deepEqual(valuesFor(part("cable-clip"), lead), { cable: 4 });
  assert.deepEqual(valuesFor(part("spacer"), four), {});
  assert.equal(fitsPart(part("box"), sized("Desk", { long: 1200, wide: 600, thick: 30 }, "0000000d")), null, "too big to print isn't offered");
  for (const one of knownParts) for (const thing of all) for (const name of Object.keys(valuesFor(one, thing))) assert.ok(one.sizes.some((size) => size.name === name));
});

test("the thing a part is for is found and taken out of the words, numbers and all", () => {
  assert.deepEqual(forThing("make me a box for my 4 x aa battery box with 3 mm walls", all), { found: four, rest: "make me a box with 3 mm walls" });
  assert.deepEqual(forThing("a phone stand for my pixel 7", all), { found: phone, rest: "a phone stand" });
  assert.deepEqual(forThing("a box for my battery box", all), { several: [four, three], rest: "a box" });
  assert.equal(forThing("a hook for my coat", all), null);
  assert.equal(forThing("a box for my battery box", []), null);
  assert.deepEqual([thingAnswered("use my pixel 7 please", all)?.name, thingAnswered("the 4xaa one", all)?.name, thingAnswered("12 mm", all), thingAnswered("it's 7", all)], ["Pixel 7 phone", "4xAA battery box", null, null]);
});

test("Claude is handed the sizes of what's named, and never more words than he's allowed", () => {
  assert.equal(withMeasured("a bracket that joins my 4xAA battery box and my mug", all, 400), "a bracket that joins my 4xAA battery box and my mug (Measured: 4xAA battery box, 73 by 62 by 21 mm; Mug, 95 mm long and 82.3 mm in diameter)");
  assert.equal(withMeasured("a coat hook", all, 400), "a coat hook");
  assert.equal(withMeasured("a case for my mug", all, 30), "a case for my mug");
  assert.deepEqual(measuredIn("a case for my battery box", all), [four, three]);
});

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", NTFY_TOPIC: "test-topic", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", MODEL_DESIGN: "on" };

async function rig(things: readonly Sized[] = all) {
  const dir = await mkdtemp(join(tmpdir(), "for-things-"));
  const partSizes = createSizeBook({ file: join(dir, "part-sizes.json") });
  for (const { name, long, wide, thick, across } of things) await partSizes.save(name, { long, wide, thick, across }, at);
  const renders: Record<string, number>[] = [];
  const stl = Buffer.alloc(134);
  stl.writeUInt32LE(1, 80);
  const designParts = createDesignParts({ dir, renderer: { render: async (_scad, values) => (renders.push(values), { stl, triangles: 1 }), running: async () => true } });
  const app = await buildApp({ logger: false, config: readConfig(env), modelLibrary: createModelLibrary({ dir }), designParts, parts: { ...createDrawer({ file: join(dir, "parts.json") }), sizes: partSizes }, printListFile: join(dir, "print-list.json"), pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json") });
  const call = async (method: "GET" | "POST", url: string, payload?: object, jarvis = false) => (await app.inject({ method, url, ...(payload === undefined ? {} : { payload }), ...(jarvis ? { headers: { authorization: `Bearer ${env.JARVIS_API_TOKEN}` } } : { cookies: { hub_token: env.API_TOKEN } }) })).json();
  return { call, renders, say: (request: string) => call("POST", "/design/say", { request }) };
}

test("a part asked for by name of the thing is made from its saved size with no questions, and says where the sizes came from", async () => {
  const { say, renders } = await rig();
  const made = await say("make me a box for my 4 x aa battery box with 3 mm walls");
  assert.equal(made.did, "made", made.says);
  assert.match(made.says, /That's from your 4xAA battery box, 73 by 62 by 21 mm, with 1 mm to spare\./);
  assert.deepEqual([renders[0].length, renders[0].width, renders[0].height, renders[0].wall], [74, 63, 22, 3]);
  assert.equal((await say("a box 100 mm long for my 3xAA battery box")).did, "made");
  assert.deepEqual([renders[1].length, renders[1].width], [100, 47], "a size he said wins over the saved one");
});

test("two things with that name are asked about, and the answer finishes the part", async () => {
  const { say, renders } = await rig();
  assert.deepEqual(await say("make a box for my battery box"), { did: "asks", says: "Which one: the 3xAA battery box or the 4xAA battery box?" });
  assert.equal((await say("the 3xAA one")).did, "made");
  assert.deepEqual([renders[0].length, renders[0].width, renders[0].height], [68, 47, 16]);
});

test("a question about a size can be answered with the thing's name, and one too big says so and still waits", async () => {
  const { say, renders } = await rig([phone, sized("Door", { long: 1981, wide: 762, thick: 35 }, "0000000e")]);
  assert.equal((await say("make me a phone stand")).did, "asks");
  const big = await say("use my door");
  assert.equal(big.did, "asks");
  assert.match(big.says, /^Your Door is 1981 by 762 by 35 mm\..*How thick is your phone in its case\?$/);
  assert.equal((await say("use my pixel 7")).did, "made");
  assert.equal(renders[0].phone, 12);
});

test("the open design lists the things that fit it, and with nothing saved all is as it was", async () => {
  const { call, say } = await rig();
  await say("make me a box 80 by 50 by 30 mm");
  const fits = (await call("GET", "/design")).fits;
  assert.deepEqual(fits.map((one: { name: string; values: object }) => [one.name, one.values]).slice(0, 2), [["3xAA battery box", { length: 68, width: 47, height: 16 }], ["4xAA battery box", { length: 74, width: 63, height: 22 }]]);
  const empty = await rig([]);
  assert.equal((await empty.say("make me a box for my battery box")).did, "asks");
  assert.equal("fits" in (await empty.call("GET", "/design")), false);
});

test("a design Claude writes is asked for with the saved sizes in the words", async () => {
  const { call } = await rig();
  await call("POST", "/design/ask", { request: "a clamp for my mug" });
  assert.equal((await call("GET", "/design/next", undefined, true)).request, "a clamp for my mug (Measured: Mug, 95 mm long and 82.3 mm in diameter)");
  assert.equal((await call("GET", "/design")).work.request, "a clamp for my mug", "what's shown stays his own words");
});

test("a stand, clip, tidy, knob or wheel is never sized from something it isn't for", () => {
  const desk: Sized = { id: "0000000d", name: "Desk", long: 600, wide: 400, thick: 18, across: null, changed: "2027-01-01T12:00:00.000Z" };
  for (const id of ["phone-stand", "cable-clip", "cable-tidy", "knob", "wheel"]) {
    const part = knownParts.find((one) => one.id === id);
    assert.ok(part !== undefined);
    assert.deepEqual(valuesFor(part, desk), {}, id);
  }
  assert.equal(forThing("make me a box for the screws on my desk", [desk]), null);
});
