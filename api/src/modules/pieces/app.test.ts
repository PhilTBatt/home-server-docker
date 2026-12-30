import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";
import { buildApp, wallTokenRoutes } from "../../app.js";
import { createLoginSessions } from "../auth/sessions.js";
import { benchNotForJarvis } from "../bench/routes.js";
import { madeJpeg } from "../notebook/stand-in.js";
import { readConfig } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModelLibrary, libraryFolder } from "../modellibrary/library.js";
import { decodeMesh, encodeMesh } from "../modellibrary/mesh.js";
import { createModelViews } from "../modellibrary/view.js";
import { createWalk } from "../guides/walk.js";
import { createPieceParts } from "./setup.js";
import { apartFolder, createApartCache } from "./cache.js";
import { createModes } from "../modes/modes.js";
import { noStepsSays, noSuchModel, onePieceSays } from "./builds.js";
import { mostLooksADay as looksADay } from "../benchcam/looks.js";
import { stepsFailureSays } from "./desk.js";
import { assembled3mf, block, boxLaidOut, boxTogether, platesOf3mf, shifted, stlOf, tray } from "./fixtures.js";
import { createOutlines, outlineBytes, outlineOf, outlineTriangles } from "./outline.js";
import { notFoundSay, nothingShownSay, piecesCallers, piecesForJarvis, piecesFromPhone, piecesGuest, piecesLocked, piecesOff, severalSay, stepsBusy, stepsDayFull, stepsShape, writeShape } from "./routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic", LOCKDOWN: "on" };
const on = { CIRCUITS_PHOTO_CHECK: "on", LOGIN_SESSIONS: "on", PRIVACY: "on", PRIVACY_FORGET: "on" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const picture = madeJpeg({}).toString("base64");

const step = (more: Record<string, unknown> = {}) => ({ say: "Stand the box on the desk.", done: "It sits flat.", pieces: ["p1"], on: null, where: "start", way: "as-printed", holds: "rest", ...more });
const lid = step({ say: "Put the lid on top.", done: "It lies flat all round.", pieces: ["p2"], on: "p1", where: "above" });
const pin = step({ say: "Push the pin through the hinges.", done: "The lid swings.", pieces: ["p3"], on: "p1", where: "back", way: "on-its-side", holds: "push" });
const steps = [step(), lid, pin];
const written = { names: [{ piece: "p2", name: "lid" }], steps, sure: "medium" };

async function appWith(env: Record<string, string> = on) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const folder = await mkdtemp(join(tmpdir(), "pieces-app-"));
  const lockdown = createLockdown({ file: lockdownPath(folder) });
  await lockdown.load();
  let n = 0;
  const modelLibrary = createModelLibrary({ dir: folder, makeId: () => (++n).toString(16).padStart(8, "0"), pause: async () => undefined });
  const app = await buildApp({ logger: false, config, modes, lockdown, modelLibrary, modelsDir: folder, workshopLogDir: folder, loginSessions: createLoginSessions({ file: join(folder, "sessions.json") }), printListFile: join(folder, "print-list.json"), circuitsFile: join(folder, "circuits.json"), benchBuildsFile: join(folder, "bench-builds.json"), pcFile: join(folder, "pc.json") });
  const loggedIn = env.LOGIN_SESSIONS === "on" ? (await app.inject({ method: "POST", url: "/auth/login", payload: { token: fewest.API_TOKEN } })).cookies.find((one) => one.name === "hub_session")?.value : undefined;
  const cookies: Record<string, string> = loggedIn === undefined ? { hub_token: fewest.API_TOKEN } : { hub_session: loggedIn };
  const ask = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: unknown, who: Record<string, string> | null = null) => app.inject({ method, url, ...(body === undefined ? {} : { payload: JSON.stringify(body) }), headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(who ?? own) }, ...(who === null ? { cookies } : {}) });
  const box = await modelLibrary.add(platesOf3mf(boxLaidOut), "Hinge box.3mf", { origin: "own" });
  const guestMode = (mode: "guest" | "normal") => modes.set({ mode, until: null, by: "phone" }, new Date());
  const write = async (answer: unknown = written) => {
    const sent = await ask("POST", `/pieces/${box.id}/write`, { picture, words: null });
    assert.equal(sent.statusCode, 202, sent.body);
    const next = await ask("GET", "/pieces/next", undefined, jarvis);
    assert.equal(next.statusCode, 200, next.body);
    return ask("POST", `/pieces/work/${next.json().work}/answer`, { answer }, jarvis);
  };
  return { app, ask, box, write, modelLibrary, lockdown, guestMode, folder };
}

async function until(holds: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 80 && !(await holds()); i++) await new Promise((done) => setTimeout(done, 25));
}

test("a model's shapes are sent a little at a time from the kept file, so many slow screens at once never hold it over and over", async () => {
  const { ask, box, modelLibrary, folder } = await appWith();
  const cache = createApartCache({ dir: folder, library: modelLibrary });
  await cache.facts(box);
  const kept = await readFile(join(folder, libraryFolder, apartFolder, `${box.id}.hhm`));
  const all = await Promise.all(Array.from({ length: 6 }, () => cache.mesh(box)));
  for (const one of all) {
    assert.ok("stream" in one);
    assert.ok(one.stream.readableHighWaterMark <= 64 * 1024, "a piece of it at most, whatever its size");
    assert.deepEqual([one.bytes, Buffer.concat(await one.stream.toArray()).equals(kept), one.stream.closed], [kept.length, true, true]);
  }
  const sent = await ask("GET", `/pieces/${box.id}/mesh`);
  assert.deepEqual([sent.statusCode, sent.headers["content-length"], sent.headers["content-type"], sent.rawPayload.equals(kept)], [200, String(kept.length), "application/octet-stream", true]);
});

test("a model's pieces are named and measured for the phone, and a model in one piece just says so", async () => {
  const { ask, box, modelLibrary } = await appWith();
  const read = await ask("GET", `/pieces/${box.id}`);
  assert.equal(read.statusCode, 200, read.body);
  assert.deepEqual(read.json().pieces, [{ id: "p1", name: "Box v2", size: [60, 40, 25], look: "60 by 40 mm, 25 mm tall as printed" }, { id: "p2", name: "Lid v2", size: [60, 40, 3], look: "60 by 40 mm, 3 mm tall as printed" }, { id: "p3", name: "hinge pin", size: [56, 3, 3], look: "56 by 3 mm, 3 mm tall as printed" }]);
  assert.deepEqual([read.json().places, read.json().steps, read.json().claude], ["rough", null, { on: true, working: false, failed: null, today: 0, most: 60 }]);
  const hook = await modelLibrary.add(stlOf([block([10, 20, 30])]), "Hook.stl", { origin: "own" });
  assert.equal((await ask("GET", `/pieces/${hook.id}`)).json().pieces.length, 1);
  const opened = await ask("POST", "/guides/open", { model: hook.id });
  assert.deepEqual([opened.statusCode, opened.json()], [409, { error: onePieceSays, why: "one piece" }]);
  assert.deepEqual([(await ask("POST", `/pieces/${hook.id}/write`, { picture, words: null })).json(), (await ask("PUT", `/pieces/${hook.id}/steps`, { steps: [step()], names: [] })).json()], [{ error: onePieceSays }, { error: onePieceSays }]);
  assert.deepEqual([(await ask("GET", "/pieces/ffffffff")).json(), (await ask("GET", "/pieces/nonsense")).statusCode], [{ error: noSuchModel }, 404]);
});

test("Claude writes the steps once from the pieces and one picture, through Jarvis, and they're kept with the model", async () => {
  const { ask, box, write } = await appWith();
  assert.deepEqual((await ask("POST", "/guides/open", { model: box.id })).json(), { error: noStepsSays, why: "no steps" });
  const sent = await ask("POST", `/pieces/${box.id}/write`, { picture, words: "1. Fit the \u202elid.\n2. Done" });
  assert.equal(sent.statusCode, 202, sent.body);
  assert.deepEqual((await ask("GET", `/pieces/${box.id}`)).json().claude, { on: true, working: true, failed: null, today: 1, most: 60 });
  assert.deepEqual((await ask("POST", `/pieces/${box.id}/write`, { picture, words: null })).json(), stepsBusy);
  const next = (await ask("GET", "/pieces/next", undefined, jarvis)).json();
  assert.deepEqual({ ...next, work: "", picture: next.picture.length > 100 }, { work: "", title: "Hinge box", places: "rough", pieces: [{ id: "p1", name: "Box v2", size: [60, 40, 25], plate: 1 }, { id: "p2", name: "Lid v2", size: [60, 40, 3], plate: 1 }, { id: "p3", name: "hinge pin", size: [56, 3, 3], plate: 1 }], words: "1. Fit the lid. 2. Done", picture: true });
  const answered = await ask("POST", `/pieces/work/${next.work}/answer`, { answer: written }, jarvis);
  assert.deepEqual(answered.json(), { done: true, kept: true });
  const read = (await ask("GET", `/pieces/${box.id}`)).json();
  assert.deepEqual([read.by, read.edited, read.sure, read.left, read.pieces[1].name, read.steps[1].how], ["claude", false, "medium", [], "lid", "On top of the box v2. It just sits there."]);
  assert.equal((await write({ names: [], steps: [step({ pieces: ["p9"] })], sure: "high" })).json().kept, false);
  const after = (await ask("GET", `/pieces/${box.id}`)).json();
  assert.deepEqual([after.claude.failed, after.steps.length], [stepsFailureSays["bad-answer"], 3], "a bad answer leaves the steps that were there");
});

test("only his own tap on the hub's own page sends a picture, and with the switch off he can still write the steps himself", async () => {
  const { ask, box } = await appWith();
  const path = `/pieces/${box.id}/write`;
  for (const [who, code] of [[hub, 403], [jarvis, 403], [wall, 401]] as const) assert.equal((await ask("POST", path, { picture, words: null }, who)).statusCode, code);
  for (const [who, says] of [[hub, piecesFromPhone], [jarvis, piecesCallers]] as const) assert.deepEqual((await ask("POST", path, { picture, words: null }, { ...own, ...who })).json(), says, "the hub's own page isn't enough without the phone's login");
  for (const bad of [{ picture: "no!", words: null }, { picture: "AAAA", words: null }, { picture }, { picture, words: 4 }, { picture, words: null, more: 1 }]) assert.deepEqual((await ask("POST", path, bad)).json(), writeShape, JSON.stringify(bad).slice(0, 60));
  const off = await appWith({ LOGIN_SESSIONS: "on" });
  assert.deepEqual([(await off.ask("POST", `/pieces/${off.box.id}/write`, { picture, words: null })).json(), (await off.ask("GET", "/pieces/next", undefined, jarvis)).json()], [piecesOff, piecesOff]);
  const put = await off.ask("PUT", `/pieces/${off.box.id}/steps`, { steps: [step({ way: "as-printed" }), lid], names: [{ piece: "p1", name: "base" }] });
  assert.equal(put.statusCode, 200, put.body);
  assert.deepEqual([put.json().by, put.json().left, put.json().pieces[0].name, put.json().claude.on], ["hand", ["p3"], "base", false]);
  assert.equal((await off.ask("POST", "/guides/open", { model: off.box.id })).statusCode, 201);
});

test("the cross-site check on the paid button: a page that isn't the hub's own sends nothing", async () => {
  const { app, box } = await appWith();
  const login = (await app.inject({ method: "POST", url: "/auth/login", payload: { token: fewest.API_TOKEN } })).cookies.find((one) => one.name === "hub_session")?.value ?? "";
  const reply = await app.inject({ method: "POST", url: `/pieces/${box.id}/write`, cookies: { hub_session: login }, headers: { "content-type": "application/json", origin: "https://elsewhere.example", "sec-fetch-site": "cross-site" }, payload: JSON.stringify({ picture, words: null }) });
  assert.equal(reply.statusCode, 403);
});

test("sixty a day and no more", async () => {
  const { ask, box, write } = await appWith();
  for (let i = 0; i < looksADay; i++) assert.equal((await write()).statusCode, 200);
  const over = await ask("POST", `/pieces/${box.id}/write`, { picture, words: null });
  assert.deepEqual([over.statusCode, over.json()], [429, stepsDayFull(60)]);
});

test("the one walk runs a model's steps: every move, putting a step right while it's open, and closing", async () => {
  const { ask, box, write } = await appWith();
  await write();
  const opened = await ask("POST", "/guides/open", { model: box.id });
  assert.deepEqual([opened.statusCode, opened.json().open.guide, opened.json().say], [201, `model-${box.id}`, "Hinge box, in 3 steps. Say next step when each is done. Step 1. Stand the box on the desk."]);
  assert.equal((await ask("POST", "/guides/open/move", { to: "next" }, jarvis)).json().say, "Step 2 of 3. Put the lid on top.");
  assert.deepEqual((await ask("GET", "/guides", undefined, jarvis)).json().next, { step: 3, say: pin.say, done: pin.done });
  assert.equal((await ask("GET", `/pieces/${box.id}`)).json().open, 2);
  const put = await ask("PUT", `/pieces/${box.id}/steps`, { steps: [step(), { ...lid, say: "Drop the lid on." }, pin], names: [] });
  assert.deepEqual([put.json().by, put.json().edited, put.json().open], ["claude", true, 2]);
  assert.equal((await ask("GET", "/guides", undefined, jarvis)).json().open.say, "Drop the lid on.");
  assert.equal((await ask("POST", "/guides/open/move", { to: "step", step: 3 })).json().open.step, 3);
  assert.equal((await ask("DELETE", "/guides/open", undefined, jarvis)).statusCode, 200);
  let log = "";
  for (let i = 0; i < 40 && !log.includes("Hinge box"); i++) {
    log = (await ask("GET", "/workshop-log")).body;
    await new Promise((done) => setTimeout(done, 25));
  }
  assert.ok(log.includes("Hinge box"), `closed on its last step, it goes in the workshop log: ${log.slice(0, 200)}`);
});

test("the workbench shows a model being put together: every piece apart, this step's lit, how each goes on, and the plain model again after", async () => {
  const { ask, box, write, lockdown, guestMode } = await appWith();
  await write();
  const page = async () => {
    const reply = await ask("GET", "/wall/look/bench", undefined, wall);
    assert.equal(reply.statusCode, 200, reply.body);
    return { under: reply.json().under, tabs: reply.json().tabs, ...reply.json().tabs.find((tab: { id: string }) => tab.id === "bench").body };
  };
  assert.equal((await ask("POST", "/pieces/start", { said: "hinge box" }, jarvis)).statusCode, 201);
  assert.equal((await ask("GET", "/wall/jarvis", undefined, wall)).json().page.id, "bench", "starting one puts the workbench up by itself");
  await ask("POST", "/guides/open/move", { to: "next" }, jarvis);
  const up = await page();
  assert.deepEqual([up.under, up.tone, up.kick, up.big, up.sub, up.rows], ["Putting the hinge box together.", "media", "Step 2 of 3", "Lid", "Put the lid on top.", [["Goes", "on top of the box v2"], ["Holds", "it just sits there"], ["Next", "Hinge pin"]]]);
  assert.deepEqual([up.tabs.map((tab: { name: string }) => tab.name), up.draw.foot], [["The parts", "Box v2", "Lid", "Hinge pin"], ["Done when: It lies flat all round."]]);
  const { draw } = up;
  assert.deepEqual([draw.thing, draw.id, draw.lit, draw.placed, draw.names], ["outline", `walk model-${box.id}`, { parts: ["p2"], joins: [] }, { parts: ["p1", "p2"], joins: [] }, { p2: "lid" }]);
  assert.deepEqual([draw.outline.size, draw.outline.bed, draw.outline.pieces.map((piece: { id: string; high: number }) => [piece.id, piece.high])], [[131.5, 80.6, 25], 256, [["p1", 25], ["p2", 3], ["p3", 3]]]);
  assert.deepEqual(draw.build, {
    kind: "piece",
    need: { kind: "piece", name: "lid", look: "60 by 40 mm, 3 mm tall as printed" },
    mark: null,
    live: null,
    note: null,
    saw: null,
    goes: { places: "rough", steps: [{ pieces: ["p1"], on: null, where: "start", way: "as-printed" }, { pieces: ["p2"], on: "p1", where: "above", way: "as-printed" }, { pieces: ["p3"], on: "p1", where: "back", way: "on-its-side" }] },
  });
  await ask("POST", "/guides/open/move", { to: "apart" });
  const parts = await page();
  assert.deepEqual([parts.kick, parts.big, parts.sub, parts.draw.apart, parts.draw.placed.parts.length], ["Hinge box", "3 pieces", "Box v2, lid and hinge pin. Say “next step” to start.", true, 3]);
  const his = await ask("GET", "/bench", undefined, jarvis);
  assert.deepEqual([his.statusCode, his.json()], [403, benchNotForJarvis], "a model's names are words from outside, whether it's at rest or being built");
  await guestMode("guest");
  assert.doesNotMatch((await ask("GET", "/wall/look/bench", undefined, wall)).body, /lid|hinge|goes/i);
  await guestMode("normal");
  await ask("DELETE", "/guides/open");
  const rest = await page();
  assert.deepEqual([rest.kick, rest.big, "build" in rest.draw], ["A model", "Hinge box", false], "the model he's just built is what's left on the workbench");
  await ask("POST", "/guides/open", { model: box.id });
  await lockdown.lock("voice", new Date());
  assert.equal((await ask("GET", "/wall/look/bench", undefined, wall)).statusCode, 423);
});

test("the phone draws them from the pieces' boxes, steps and shapes", async () => {
  const { ask, box, write } = await appWith();
  await write();
  const scene = (await ask("GET", `/pieces/${box.id}/scene`)).json();
  assert.deepEqual([scene.places, scene.pieces.map((piece: { id: string }) => piece.id), scene.steps[2]], ["rough", ["p1", "p2", "p3"], { pieces: ["p3"], on: "p1", where: "back", way: "on-its-side", stop: "hinge pin" }]);
  assert.deepEqual([Object.keys(scene.pieces[2]).sort().join(","), scene.pieces[2].yaw], ["id,max,middle,min,name,size,yaw", 30]);
  const mesh = await ask("GET", `/pieces/${box.id}/mesh`);
  assert.deepEqual([mesh.headers["x-content-type-options"], decodeMesh(mesh.rawPayload)?.header.parts.map((part) => part.name)], ["nosniff", ["Box v2", "Lid v2", "hinge pin"]]);
});

test("the drawing is cut once, let go with its model, and never tried for a shape with too much in it", async () => {
  const { box, modelLibrary, folder } = await appWith();
  const cache = createApartCache({ dir: folder, library: modelLibrary });
  let asked = 0;
  const outlines = createOutlines({ library: modelLibrary, cache: { facts: cache.facts, mesh: async (model) => { asked += 1; return cache.mesh(model); } } });
  const [first, again] = [await outlines.of(box.id), await outlines.of(box.id)];
  assert.deepEqual([first?.pieces.length, first === again, asked], [3, true, 1], "cut once and kept");
  outlines.gone(box.id);
  await outlines.of(box.id);
  assert.equal(asked, 2, "and let go with its model");
  assert.equal(await outlines.of("ffffffff"), null);
  const refused = createOutlines({ library: modelLibrary, cache: { facts: async () => ({ says: "no" }), mesh: cache.mesh } });
  assert.equal(await refused.of(box.id), null);
  const file = await cache.mesh(box);
  const small = "says" in file ? null : decodeMesh(Buffer.concat(await file.stream.toArray()));
  assert.ok(small !== null);
  const indices = new Uint32Array((outlineTriangles + 1) * 3);
  indices.set(small.indices);
  const huge = encodeMesh({ ...small.header, positions: small.positions, indices }, [1]);
  assert.equal(await createOutlines({ library: modelLibrary, cache: { facts: cache.facts, mesh: async () => ({ bytes: huge.length, stream: Readable.from([huge]) }) } }).of(box.id), null);
  const whole = await cache.mesh(box);
  assert.ok("stream" in whole);
  const unread = whole.stream;
  assert.equal(await createOutlines({ library: modelLibrary, cache: { facts: cache.facts, mesh: async () => ({ bytes: outlineBytes + 1, stream: unread }) } }).of(box.id), null);
  assert.equal(unread.destroyed, true, "and one bigger than any of those isn't even read");
  const parts = createPieceParts({ dir: folder, library: modelLibrary, views: createModelViews(), walk: () => createWalk() });
  assert.notEqual(await parts.outlines.of(box.id), null);
  await modelLibrary.remove(box.id);
  await parts.gone(box.id);
  assert.equal(await parts.outlines.of(box.id), null, "a deleted model's shape isn't kept in memory");
});

test("pieces from several plates are drawn beside each other, each in its own millimetres, and never on one bed", async () => {
  const solids = [tray([60, 40, 25], 2), shifted(block([20, 20, 4]), [5, 5, 0])];
  const points = solids.flatMap((solid) => solid.points.flat());
  const indices: number[] = [];
  const ranges = solids.map((solid, index) => {
    const from = index === 0 ? 0 : solids[0].points.length;
    const first = indices.length;
    indices.push(...solid.faces.flat().map((corner) => corner + from));
    return { first, count: indices.length - first };
  });
  const mesh = { positions: Float32Array.from(points), indices: Uint32Array.from(indices) };
  const piece = (id: string, plate: number, min: [number, number, number], max: [number, number, number]) => ({ id, name: id, plate, min, max, size: [1, 1, 1] as [number, number, number], yaw: 0, middle: [0, 0, 0] as [number, number, number] });
  const two = await outlineOf(mesh, ranges, [piece("p1", 1, [0, 0, 0], [60, 40, 25]), piece("p2", 2, [5, 5, 0], [25, 25, 4])]);
  assert.deepEqual([two?.size, two?.bed], [[90, 40, 25], undefined]);
  const across = two?.pieces[1].layers.flatMap((layer) => layer.loops.flatMap((loop) => loop.filter((_, at) => at % 2 === 0))) ?? [];
  assert.deepEqual([Math.min(...across), Math.max(...across)], [70, 90], "ten millimetres past the other plate's");
  const one = await outlineOf(mesh, ranges, [piece("p1", 1, [0, 0, 0], [60, 40, 25]), piece("p2", 1, [5, 5, 0], [25, 25, 4])]);
  assert.deepEqual([one?.size, one?.bed], [[60, 40, 25], 256]);
});

test("an assembled file's places are its own, so nothing is called rough", async () => {
  const { ask, modelLibrary } = await appWith();
  const model = await modelLibrary.add(assembled3mf(boxTogether), "Together.3mf", { origin: "own" });
  assert.equal((await ask("GET", `/pieces/${model.id}`)).json().places, "real");
});

test("by voice he starts one by its name, or the one on the wall, and is told plainly what's missing", async () => {
  const { ask, box, write } = await appWith();
  const start = (said: string | null) => ask("POST", "/pieces/start", { said }, jarvis);
  assert.deepEqual([(await start("the hinge box")).statusCode, (await start("the hinge box")).json().say], [409, `${noStepsSays}.`]);
  await write();
  assert.equal((await start(null)).json().say, nothingShownSay);
  assert.equal((await start("bicycle")).json().say, notFoundSay);
  const opened = await start("hinge box");
  assert.deepEqual([opened.statusCode, opened.json().model, opened.json().open.guide], [201, box.id, `model-${box.id}`]);
  assert.equal((await start(null)).statusCode, 201, "it means the one that's open");
  assert.equal((await start("x".repeat(500))).statusCode, 404);
  assert.ok(severalSay.length > 0);
});

test("deleting the model takes its steps and closes its walk, and Forget clears them all", async () => {
  const { ask, box, write, modelLibrary } = await appWith();
  await write();
  await ask("POST", "/guides/open", { model: box.id });
  await ask("POST", "/guides/open/move", { to: "next" });
  await ask("DELETE", "/guides/open");
  assert.deepEqual((await ask("GET", "/guides")).json().builds.map((one: { id: string; step: number }) => [one.id, one.step]), [[`model-${box.id}`, 2]], "half built, it can be carried on with");
  const resumed = await ask("POST", "/guides/open", { resume: true }, jarvis);
  assert.deepEqual([resumed.statusCode, resumed.json().say], [201, "Carrying on with Hinge box. Step 2 of 3. Put the lid on top."]);
  assert.equal((await ask("DELETE", `/model-library/${box.id}`)).statusCode, 200);
  await until(async () => (await ask("GET", "/guides")).json().builds.length === 0);
  assert.deepEqual((await ask("GET", "/guides")).json().builds, [], "a half-done build goes with its model");
  assert.deepEqual([(await ask("GET", "/guides")).json().open, (await ask("GET", `/pieces/${box.id}`)).statusCode], [null, 404]);
  const second = await modelLibrary.add(platesOf3mf(boxLaidOut), "Hinge box.3mf", { origin: "own" });
  await ask("PUT", `/pieces/${second.id}/steps`, { steps, names: [] });
  assert.equal((await ask("DELETE", `/pieces/${second.id}/steps`)).json().removed, true);
  assert.equal((await ask("GET", `/pieces/${second.id}`)).json().steps, null);
  await ask("PUT", `/pieces/${second.id}/steps`, { steps, names: [] });
  const rows = (await ask("GET", "/privacy")).json().stores as { id: string; items: number }[];
  assert.equal(rows.find((row) => row.id === "model-steps")?.items, 1);
  assert.equal((await ask("POST", "/guides/open", { model: second.id })).statusCode, 201);
  assert.equal((await ask("POST", "/privacy/model-steps/forget", { yes: "model-steps" })).statusCode, 200);
  assert.equal((await ask("GET", "/guides")).json().open, null, "the open one's words are those steps, so it closes too");
  assert.equal((await ask("GET", `/pieces/${second.id}`)).json().steps, null);
});

test("Forget says so when the models' taken-apart shapes can't be deleted, still closes the walk, and works once they can", async () => {
  const { ask, box, write, folder } = await appWith();
  await write();
  assert.equal((await ask("POST", "/guides/open", { model: box.id })).statusCode, 201);
  const shapes = join(folder, libraryFolder, apartFolder);
  await rm(shapes, { recursive: true });
  await writeFile(shapes, "");
  const forget = async () => (await ask("POST", "/privacy/model-steps/forget", { yes: "model-steps" })).statusCode;
  assert.equal(await forget(), 500);
  assert.equal((await ask("GET", "/guides")).json().open, null);
  await rm(shapes);
  assert.equal(await forget(), 200);
});

test("steps that aren't the right shape change nothing", async () => {
  const { ask, box } = await appWith();
  for (const body of [{ steps: [], names: [] }, { steps }, { steps: [step({ pieces: ["p4"] })], names: [] }, { steps, names: [{ piece: "p1", name: "" }] }, { steps, names: [], by: "claude" }]) assert.deepEqual((await ask("PUT", `/pieces/${box.id}/steps`, body)).json(), stepsShape);
  assert.equal((await ask("GET", `/pieces/${box.id}`)).json().steps, null);
});

test("guest mode and a lockdown hide all of it, and a picture that was waiting is dropped unsent", async () => {
  const { ask, box, write, guestMode, lockdown } = await appWith();
  await write();
  await ask("POST", "/guides/open", { model: box.id });
  await ask("POST", `/pieces/${box.id}/write`, { picture, words: null });
  await guestMode("guest");
  const every: ["GET" | "POST" | "PUT" | "DELETE", string, unknown?][] = [["GET", `/pieces/${box.id}`], ["GET", `/pieces/${box.id}/scene`], ["GET", `/pieces/${box.id}/mesh`], ["POST", `/pieces/${box.id}/write`, { picture, words: null }], ["PUT", `/pieces/${box.id}/steps`, { steps, names: [] }], ["DELETE", `/pieces/${box.id}/steps`], ["POST", "/pieces/start", { said: "hinge box" }]];
  for (const [method, url, body] of every) assert.deepEqual([(await ask(method, url, body)).statusCode, (await ask(method, url, body)).json()], [409, piecesGuest], `${method} ${url}`);
  assert.equal((await ask("POST", "/guides/open", { model: box.id })).statusCode, 409);
  assert.equal((await ask("GET", "/pieces/next", undefined, jarvis)).statusCode, 204);
  await guestMode("normal");
  assert.equal((await ask("GET", `/pieces/${box.id}`)).json().claude.failed, stepsFailureSays.guest);
  await lockdown.lock("voice", new Date());
  for (const [method, url, body] of every) assert.deepEqual([(await ask(method, url, body)).statusCode, (await ask(method, url, body)).json()], [423, piecesLocked], `${method} ${url}`);
});

test("steps thrown away once Jarvis had the picture never say nothing went to Claude", async () => {
  const { ask, box, guestMode } = await appWith();
  await ask("POST", `/pieces/${box.id}/write`, { picture, words: null });
  const { work } = (await ask("GET", "/pieces/next", undefined, jarvis)).json();
  await guestMode("guest");
  assert.deepEqual((await ask("POST", `/pieces/work/${work}/answer`, { answer: written }, jarvis)).json(), { done: true, kept: false });
  await guestMode("normal");
  assert.deepEqual([(await ask("GET", `/pieces/${box.id}`)).json().claude.failed, (await ask("GET", `/pieces/${box.id}`)).json().steps], [stepsFailureSays["guest-late"], null]);
});

test("who may do what: the wall's token reads none of it, Jarvis takes and answers, and nobody else does either's job", async () => {
  const { ask, box } = await appWith();
  assert.deepEqual([...wallTokenRoutes].filter((route) => route.includes("/pieces")), []);
  for (const [method, url, body] of [["GET", `/pieces/${box.id}/scene`], ["GET", `/pieces/${box.id}/mesh`], ["POST", "/pieces/start", { said: "hinge box" }]] as const) assert.equal((await ask(method, url, body, wall)).statusCode, 401, `${method} ${url}`);
  for (const [method, url, body] of [["GET", `/pieces/${box.id}`], ["PUT", `/pieces/${box.id}/steps`, { steps, names: [] }], ["DELETE", `/pieces/${box.id}/steps`]] as const) assert.equal((await ask(method, url, body, jarvis)).statusCode, 403, `${method} ${url}`);
  assert.deepEqual((await ask("GET", `/pieces/${box.id}`, undefined, jarvis)).json(), piecesCallers);
  for (const who of [hub, null]) assert.deepEqual((await ask("GET", "/pieces/next", undefined, who)).json(), piecesForJarvis);
  assert.deepEqual((await ask("POST", `/pieces/work/${"a".repeat(16)}/answer`, { answer: written }, hub)).json(), piecesForJarvis);
  assert.equal((await ask("POST", `/pieces/work/${"a".repeat(16)}/answer`, { answer: written }, jarvis)).statusCode, 404);
});
