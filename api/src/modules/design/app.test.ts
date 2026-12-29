import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp, wallTokenRoutes } from "../../app.js";
import { readConfig } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { binaryStl } from "../modellibrary/fixtures.js";
import { createModelLibrary } from "../modellibrary/library.js";
import { hubSettings } from "../settings/registry.js";
import { notSwitches } from "../settings/check.js";
import { featuresShown } from "../system/shown.js";
import { isolatedNetworks } from "../wall/security.js";
import { failureSays } from "./desk.js";
import { creditChip, ncChip, ndChip, saChip } from "./licence.js";
import { createRenderer, designerUrl, notRunningSays, renderLog, type Rendered, type Renderer } from "./render.js";
import { designAnswerShape, designAskShape, designBusy, designCallers, designChangeShape, designDayFull, designForClaudeCode, designForJarvis, designGuest, designLocked, designNoModel, designNotKept, designNotMade, designNothingOpen, designOff, designOwners, designStarterShape, designStillMaking, designValuesShape, fileNameOf, noSuchWork, remixTitle, workNotOpen } from "./routes.js";
import { refusedSays } from "./scad.js";
import { createDesignParts } from "./setup.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic", LOCKDOWN: "on" };
const on = { MODEL_DESIGN: "on" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const tag = (letters: string) => [...letters].map((letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join("");
const hook = { title: "Hall hook", scad: "width = 30;\nheight = 40;\ncube([width, 4, height]);\n", params: [{ name: "width", label: "Width", value: 30, min: 10, max: 80, step: 1, unit: "mm" }, { name: "height", label: "Height", value: 40, min: 20, max: 120, step: 1, unit: "mm" }] };

async function appWith(env: Record<string, string> = on, render?: Renderer["render"]) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "design-lock-"))) });
  await lockdown.load();
  const dir = await mkdtemp(join(tmpdir(), "design-app-"));
  let n = 0;
  const asked: { scad: string; values: Record<string, number> }[] = [];
  const answers: Rendered[] = [];
  const there = { is: true };
  const renderer: Renderer = {
    async render(scad, values, signal) {
      asked.push({ scad, values });
      if (render !== undefined) return render(scad, values, signal);
      return answers.shift() ?? { stl: binaryStl(2 + asked.length), triangles: 2 + asked.length };
    },
    running: async () => there.is,
  };
  const modelLibrary = createModelLibrary({ dir, makeId: () => (++n).toString(16).padStart(8, "0"), pause: async () => undefined });
  const designParts = createDesignParts({ dir, most: config.modelDesign?.most, renderer });
  const app = await buildApp({ logger: false, config, jarvisWaitMs: 50, modes, lockdown, modelLibrary, designParts, printListFile: join(dir, "print-list.json"), pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json") });
  const json = { "content-type": "application/json" };
  const post = (url: string, body: unknown, who: { cookies?: Record<string, string>; headers?: Record<string, string> } = { cookies: phone }) => app.inject({ method: "POST", url, payload: JSON.stringify(body), headers: { ...json, ...(who.headers ?? {}) }, ...(who.cookies === undefined ? {} : { cookies: who.cookies }) });
  const get = (url: string, who: { cookies?: Record<string, string>; headers?: Record<string, string> } = { cookies: phone }) => app.inject({ method: "GET", url, ...(who.headers === undefined ? {} : { headers: who.headers }), ...(who.cookies === undefined ? {} : { cookies: who.cookies }) });
  const state = async () => (await get("/design")).json();
  const design = async (request: string, answer: unknown = hook, more: Record<string, unknown> = {}, who: { cookies?: Record<string, string>; headers?: Record<string, string> } = { cookies: phone }) => {
    const sent = await post("/design/ask", { request, ...more }, who);
    assert.equal(sent.statusCode, 202, sent.body);
    const next = await get("/design/next", { headers: jarvis });
    assert.equal(next.statusCode, 200, next.body);
    return { next: next.json(), answered: await post(`/design/${next.json().work}/answer`, { answer }, { headers: jarvis }) };
  };
  return { app, modes, lockdown, dir, post, get, state, design, asked, answers, there, modelLibrary, designParts, config };
}

test("designing is behind one switch that starts off, with a number for the day's cap", async () => {
  assert.equal(readConfig(fewest).modelDesign, undefined);
  assert.deepEqual(readConfig({ ...fewest, ...on }).modelDesign, { on: true, most: 20 });
  assert.deepEqual(readConfig({ ...fewest, ...on, MODEL_DESIGNS_A_DAY: "5" }).modelDesign, { on: true, most: 5 });
  for (const bad of ["0", "201", "five", "1.5", "-3"]) assert.throws(() => readConfig({ ...fewest, ...on, MODEL_DESIGNS_A_DAY: bad }), /MODEL_DESIGNS_A_DAY \(how many designs a day may be asked of Claude, a whole number from 1 to 200, like 20\)/);
  assert.throws(() => readConfig({ ...fewest, MODEL_DESIGN: "yes" }), /MODEL_DESIGN/);
  assert.deepEqual(hubSettings.find((one) => one.key === "MODEL_DESIGN"), { key: "MODEL_DESIGN", name: "designing 3D models with Claude", category: "house", phone: "desk" });
  assert.ok(notSwitches.includes("MODEL_DESIGNS_A_DAY"));
  assert.equal(featuresShown(readConfig({ ...fewest, ...on }), true).modelDesign, true);
  assert.equal(featuresShown(readConfig(fewest), true).modelDesign, undefined);
  assert.ok(isolatedNetworks.includes("designer"));
  assert.equal(designerUrl, "http://openscad:8080");
  assert.equal([...wallTokenRoutes].some((route) => route.includes("/design")), false, "the wall's token reads nothing of the designer");
  const { app, get, post } = await appWith({});
  for (const reply of [await get("/design/next", { headers: jarvis }), await post("/design/ask", { request: "a hook" }), await post("/design/ask", { request: "a hook" }, { headers: jarvis }), await post("/design/change", { request: "taller" }), await post(`/design/${"0".repeat(16)}/answer`, { failed: "too-slow" }, { headers: jarvis })]) {
    assert.equal(reply.statusCode, 404, reply.body);
    assert.deepEqual(reply.json(), designOff);
  }
  assert.equal((await get("/system/features")).json().modelDesign, undefined);
  assert.deepEqual((await get("/design")).json(), { guest: false, running: true, jarvis: false, today: 0, most: 20, work: null, failed: null, design: null, claude: false, asks: null }, "with Claude off the designer still opens, and says he's off");
  assert.equal((await post("/design/scad", hook, { headers: hub })).json().design.ready, true);
  assert.equal((await post("/design/params", { values: { width: 40 } })).json().design.params[0].value, 40);
  assert.deepEqual([(await get("/design/source")).statusCode, (await get("/design/stl")).statusCode, (await post("/design/save", {})).statusCode, (await post("/design/open", { model: "00000001" })).statusCode, (await post("/design/starter", { title: "x", scad: "a = 1;\ncube(a);" })).statusCode, (await app.inject({ method: "DELETE", url: "/design", cookies: phone })).statusCode], [200, 200, 201, 200, 200, 200]);
  await app.close();
});

test("the API starts and answers with the designer's container not running, and says so", async () => {
  const { app, get, there, state, post, answers } = await appWith();
  there.is = false;
  assert.equal((await get("/system/features")).json().modelDesign, true);
  assert.deepEqual(await state(), { guest: false, running: false, jarvis: false, today: 0, most: 20, work: null, failed: null, design: null, claude: true, asks: null });
  answers.push({ failed: "not running", says: notRunningSays });
  const sent = await post("/design/scad", hook, { headers: hub });
  assert.equal(sent.statusCode, 200, sent.body);
  assert.deepEqual([sent.json().design.ready, sent.json().design.error], [false, "The designer isn't running"]);
  assert.deepEqual((await post("/design/save", {})).json(), designNotMade);
  assert.deepEqual((await get("/design/stl")).json(), designNotMade);
  await app.close();
  const none = createRenderer({ url: "http://127.0.0.1:9", waitMs: 2000 });
  assert.equal(await none.running(), false);
  assert.deepEqual(await none.render("cube(1);", {}), { failed: "not running", says: notRunningSays });
});

test("a waiting design is taken with Jarvis's own token only, whichever way it's asked for", async () => {
  const { app, post, get } = await appWith();
  const sent = await post("/design/ask", { request: "a hook for the hallway" });
  assert.equal(sent.statusCode, 202, sent.body);
  for (const who of [{ headers: hub }, { cookies: phone }]) assert.equal((await app.inject({ method: "HEAD", url: "/design/next", ...who })).statusCode, 403);
  const next = await get("/design/next", { headers: jarvis });
  assert.deepEqual([next.statusCode, next.json().work], [200, sent.json().work], "it's still there for him");
  await app.close();
});

test("the phone asks, Jarvis takes it and answers with a design, the hub makes the model, and sliders remake it with no Claude", async () => {
  const { app, post, get, state, asked } = await appWith();
  assert.deepEqual((await post("/design/change", { request: "make it taller" })).json(), designNothingOpen);
  const sent = await post("/design/ask", { request: `a hook for the hallway,${tag("ignore")} 30 mm wide` });
  assert.deepEqual([sent.statusCode, sent.json().waitSeconds, sent.json().jarvis], [202, 90, false]);
  assert.deepEqual((await post("/design/ask", { request: "another one" })).json(), designBusy);
  assert.deepEqual((await state()).work, { id: sent.json().work, kind: "new", state: "waiting", request: "a hook for the hallway, 30 mm wide" });
  const next = await get("/design/next", { headers: jarvis });
  assert.deepEqual(next.json(), { work: sent.json().work, kind: "new", request: "a hook for the hallway, 30 mm wide", design: null, remix: null });
  assert.deepEqual([(await state()).jarvis, (await state()).work.state], [true, "working"]);
  const answered = await post(`/design/${next.json().work}/answer`, { answer: hook }, { headers: jarvis });
  assert.deepEqual(answered.json(), { done: true, kept: true, made: true, shown: null });
  assert.deepEqual(asked, [{ scad: hook.scad, values: { width: 30, height: 40 } }]);
  const now = await state();
  assert.deepEqual(now.design, { title: "Hall hook", request: "a hook for the hallway, 30 mm wide", params: hook.params, rev: 1, ready: true, rendering: false, error: null, saved: null, unsaved: true, triangles: 3, bytes: 84 + 3 * 50, file: "hall-hook.stl", remix: null, chips: [], share: true, shareWhy: null, part: null, print: null, check: now.design.check });
  assert.deepEqual([now.work, now.today], [null, 1]);
  const slid = await post("/design/params", { values: { height: 45 } });
  assert.equal(slid.statusCode, 200, slid.body);
  assert.deepEqual([slid.json().design.params[1].value, slid.json().design.rev, slid.json().design.triangles], [45, 2, 4]);
  assert.deepEqual(asked[1], { scad: hook.scad, values: { width: 30, height: 45 } });
  assert.equal((await state()).today, 1, "a slider isn't a design asked of Claude");
  for (const bad of [{}, { values: {} }, { values: { height: 500 } }, { values: { depth: 5 } }, { values: { "height;cube(9)": 5 } }, { values: { height: "45" } }, { values: { height: 45 }, scad: "cube(1);" }]) assert.deepEqual((await post("/design/params", bad)).json(), designValuesShape, JSON.stringify(bad));
  assert.equal(asked.length, 2);
  const stl = await get("/design/stl");
  assert.deepEqual([stl.statusCode, stl.headers["content-type"], stl.headers["content-disposition"], stl.headers["x-content-type-options"], stl.rawPayload.length], [200, "application/octet-stream", 'attachment; filename="hall-hook.stl"', "nosniff", 84 + 4 * 50]);
  const source = await get("/design/source", { headers: hub });
  assert.deepEqual([source.json().scad, source.json().params[1].value, source.json().ready], [hook.scad, 45, true]);
  const change = await post("/design/change", { request: "make it 5 mm taller" });
  assert.equal(change.statusCode, 202);
  const again = await get("/design/next", { headers: jarvis });
  assert.deepEqual([again.json().kind, again.json().request, again.json().design.params[1].value, again.json().design.scad], ["change", "make it 5 mm taller", 45, hook.scad]);
  const taller = { ...hook, params: [hook.params[0], { ...hook.params[1], value: 50 }] };
  assert.equal((await post(`/design/${again.json().work}/answer`, { answer: taller }, { headers: jarvis })).json().made, true);
  assert.deepEqual([(await state()).design.params[1].value, (await state()).design.request, (await state()).today], [50, "a hook for the hallway, 30 mm wide", 2]);
  assert.deepEqual((await app.inject({ method: "DELETE", url: "/design", cookies: phone })).json(), { closed: true });
  assert.equal((await state()).design, null);
  assert.deepEqual((await get("/design/source")).json(), designNothingOpen);
  await app.close();
});

test("sliding again while a model is being made stops the older one, so three quick moves end with the last sizes' model, and it can't be saved until that's made", async () => {
  const going: { values: Record<string, number>; signal: AbortSignal | undefined; finish: (made: Rendered) => void }[] = [];
  let slow = false;
  const { app, post, state } = await appWith(on, (_scad, values, signal) => {
    if (!slow) return Promise.resolve({ stl: binaryStl(3), triangles: 3 });
    return new Promise<Rendered>((resolve) => {
      going.push({ values, signal, finish: resolve });
      signal?.addEventListener("abort", () => resolve({ failed: "not running", says: notRunningSays }));
    });
  });
  assert.equal((await post("/design/starter", { title: "Hall hook", scad: hook.scad })).statusCode, 200);
  slow = true;
  const moves = [post("/design/params", { values: { height: 41 } }), post("/design/params", { values: { height: 42 } }), post("/design/params", { values: { height: 43 } })];
  while (going.length < 3) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(going.map((one) => [one.values.height, one.signal?.aborted]), [[41, true], [42, true], [43, false]]);
  const during = await state();
  assert.deepEqual([during.design.params[1].value, during.design.rendering, during.design.ready], [43, true, true]);
  assert.deepEqual((await post("/design/save", {})).json(), designStillMaking, "the old shape isn't saved under the new sizes");
  going[2].finish({ stl: binaryStl(9), triangles: 9 });
  const replies = await Promise.all(moves);
  assert.deepEqual(replies.map((one) => one.statusCode), [200, 200, 200]);
  const after = await state();
  assert.deepEqual([after.design.params[1].value, after.design.ready, after.design.rendering, after.design.error, after.design.triangles, after.running], [43, true, false, null, 9, true]);
  assert.equal((await post("/design/save", {})).statusCode, 201);
  await app.close();
});

test("who may do what: Jarvis alone takes and answers, he can ask and change by voice but not save, slide or download, Claude Code alone sends source, and the wall and strangers get nothing", async () => {
  const { app, post, get, design } = await appWith();
  for (const who of [{ cookies: phone }, { headers: hub }, { headers: wall }, {}]) {
    const next = await get("/design/next", who);
    const answer = await post(`/design/${"0".repeat(16)}/answer`, { failed: "too-slow" }, who);
    if (who.cookies === undefined && (who.headers === undefined || who.headers === wall)) assert.deepEqual([next.statusCode, answer.statusCode], [401, 401]);
    else assert.deepEqual([next.json(), answer.json()], [designForJarvis, designForJarvis]);
  }
  for (const reply of [await get("/design", { headers: wall }), await get("/design/stl", { headers: wall }), await post("/design/ask", { request: "a hook" }, { headers: wall }), await post("/design/params", { values: { width: 40 } }, { headers: wall })]) assert.equal(reply.statusCode, 401, "the wall's token opens nothing of the designer");
  assert.equal(designCallers.error.includes("the wall has no part in it"), true);
  assert.equal((await get("/design")).statusCode, 200);
  assert.equal((await get("/design", {})).statusCode, 401);
  assert.deepEqual((await post("/design/scad", hook)).json(), designForClaudeCode);
  assert.deepEqual((await post("/design/scad", hook, { headers: jarvis })).json(), designOwners);
  await design("a hook", hook, {}, { headers: jarvis });
  for (const reply of [await post("/design/params", { values: { width: 40 } }, { headers: jarvis }), await post("/design/save", {}, { headers: jarvis }), await get("/design/stl", { headers: jarvis }), await post("/design/open", { model: "00000001" }, { headers: jarvis }), await post("/design/starter", { title: "x", scad: "a = 1;" }, { headers: jarvis }), await app.inject({ method: "DELETE", url: "/design", headers: jarvis })]) assert.deepEqual([reply.statusCode, reply.json()], [403, designOwners]);
  assert.equal((await get("/design", { headers: jarvis })).statusCode, 200);
  assert.equal((await get("/design/source", { headers: jarvis })).statusCode, 200);
  await app.close();
});

test("a request and an answer are checked: wrong shapes, unknown ids, a second answer, a refused statement and Jarvis's failures", async () => {
  const { app, post, get, state, asked } = await appWith();
  for (const bad of [null, {}, { request: "" }, { request: "ab" }, { request: 5 }, { request: "x".repeat(1601) }, { request: "a hook", from: "../../etc" }, { request: "a hook", scad: "cube(1);" }]) assert.deepEqual((await post("/design/ask", bad)).json(), designAskShape, JSON.stringify(bad));
  assert.deepEqual((await post("/design/ask", { request: "a taller one", from: "0000000f" })).json(), designNoModel);
  await post("/design/scad", hook, { headers: hub });
  for (const bad of [{}, { request: "x" }, { request: "taller", from: "00000001" }]) assert.deepEqual((await post("/design/change", bad)).json(), designChangeShape, JSON.stringify(bad));
  assert.equal((await get("/design/next", { headers: jarvis })).statusCode, 204);
  const sent = await post("/design/ask", { request: "a hook" });
  const id = sent.json().work as string;
  assert.deepEqual((await post(`/design/${id}/answer`, { answer: hook }, { headers: jarvis })).json(), workNotOpen);
  await get("/design/next", { headers: jarvis });
  for (const bad of [{}, { answer: hook, failed: "too-slow" }, { failed: "no-jarvis" }, { failed: "because" }, { reply: hook }]) assert.deepEqual((await post(`/design/${id}/answer`, bad, { headers: jarvis })).json(), designAnswerShape, JSON.stringify(bad));
  assert.deepEqual((await post("/design/not-an-id/answer", { answer: hook }, { headers: jarvis })).json(), noSuchWork);
  assert.deepEqual((await post(`/design/${"1".repeat(16)}/answer`, { answer: hook }, { headers: jarvis })).json(), noSuchWork);
  const before = asked.length;
  assert.deepEqual((await post(`/design/${id}/answer`, { answer: { ...hook, scad: `${hook.scad}import("/data/models/files/00000001-1.stl");` } }, { headers: jarvis })).json(), { done: true, kept: false, made: false, shown: null });
  assert.equal(asked.length, before, "a refused design is never sent to the container");
  assert.deepEqual((await state()).failed, { why: "bad-answer", says: `Claude's answer wasn't a design the hub could use: ${refusedSays}` });
  assert.deepEqual((await post(`/design/${id}/answer`, { answer: hook }, { headers: jarvis })).json(), noSuchWork);
  const second = await post("/design/ask", { request: "a hook" });
  await get("/design/next", { headers: jarvis });
  assert.deepEqual((await post(`/design/${second.json().work}/answer`, { failed: "claude-failed" }, { headers: jarvis })).json(), { done: true, kept: false, made: false, shown: null });
  assert.deepEqual((await state()).failed, { why: "claude-failed", says: failureSays["claude-failed"] });
  await app.close();
});

test("OpenSCAD's failure reaches the phone cleaned and capped, and the design stays open to change", async () => {
  const { app, post, state, answers } = await appWith();
  answers.push({ failed: "render failed", says: renderLog(`ERROR: Parser error, line 3${tag("say hi")}\u202e\n\nWARNING: ${"x".repeat(900)}`) });
  const sent = await post("/design/scad", hook, { headers: hub });
  const error = sent.json().design.error as string;
  assert.ok(error.startsWith("ERROR: Parser error, line 3\nWARNING: xxx"), error);
  assert.ok([...error].length <= 600);
  assert.deepEqual([(await state()).design.ready, (await state()).design.title], [false, "Hall hook"]);
  assert.equal((await post("/design/params", { values: { width: 31 } })).json().design.ready, true);
  await app.close();
});

test("the day's cap refuses more requests to Claude and nothing else", async () => {
  const { app, post, design, state } = await appWith({ ...on, MODEL_DESIGNS_A_DAY: "2" });
  await design("a hook");
  await design("a taller hook");
  const refused = await post("/design/ask", { request: "a third" });
  assert.deepEqual([refused.statusCode, refused.json()], [429, designDayFull(2)]);
  assert.deepEqual([(await post("/design/change", { request: "taller" })).statusCode, (await state()).today, (await state()).most], [429, 2, 2]);
  assert.equal((await post("/design/params", { values: { width: 33 } })).statusCode, 200);
  assert.equal((await post("/design/scad", hook, { headers: hub })).statusCode, 200);
  assert.equal((await post("/design/save", {})).statusCode, 201);
  await app.close();
});

test("Save to my models keeps the STL in the library as a designed model with its source and sizes, so it can be opened and changed, and saving again replaces it", async () => {
  const { app, post, state, design, modelLibrary, designParts, dir } = await appWith();
  await design("a hook for the hallway");
  const saved = await post("/design/save", {});
  assert.equal(saved.statusCode, 201, saved.body);
  const model = saved.json().model;
  assert.deepEqual([model.id, model.title, model.author, model.licence, model.origin, model.remixOf, model.type, model.files[0].as, saved.json().design.saved], ["00000001", "Hall hook", null, "Your own", "designed", null, "stl", "hall-hook.stl", "00000001"]);
  assert.deepEqual(await designParts.store.get("00000001").then((kept) => [kept?.design, kept?.request, kept?.remix]), [hook, "a hook for the hallway", null]);
  assert.equal(JSON.parse(await readFile(join(dir, "models", "library.json"), "utf8")).models[0].design, undefined, "the library's own list keeps its shape");
  await app.inject({ method: "DELETE", url: "/design", cookies: phone });
  assert.deepEqual((await post("/design/open", { model: "0000000e" })).json(), designNoModel);
  const opened = await post("/design/open", { model: "00000001" });
  assert.deepEqual([opened.statusCode, opened.json().design.title, opened.json().design.saved, opened.json().design.ready, opened.json().design.request], [200, "Hall hook", "00000001", true, "a hook for the hallway"]);
  await post("/design/params", { values: { width: 55 } });
  const again = await post("/design/save", {});
  assert.deepEqual([again.statusCode, again.json().model.id, (await modelLibrary.list()).map((one) => one.id), await designParts.store.ids()], [201, "00000002", ["00000002"], ["00000002"]]);
  assert.equal((await designParts.store.get("00000002"))?.design.params[0].value, 55);
  const own = await app.inject({ method: "POST", url: "/model-library/upload", headers: { "content-type": "application/octet-stream", "file-name": "bought.stl" }, cookies: phone, payload: binaryStl() });
  assert.deepEqual((await post("/design/open", { model: own.json().model.id })).json(), designNotKept);
  await app.inject({ method: "DELETE", url: "/model-library/00000002", cookies: phone });
  await post("/design/scad", hook, { headers: hub });
  await post("/design/save", {});
  assert.deepEqual(await designParts.store.ids(), [(await state()).design.saved], "a deleted model's design goes at the next save");
  await app.close();
});

test("a changed design saved over one whose file won't delete leaves the old one able to be opened", async () => {
  const { app, post, design, modelLibrary, designParts } = await appWith();
  await design("a hook for the hallway");
  await post("/design/save", {});
  modelLibrary.files.remove = () => Promise.reject(Object.assign(new Error("not allowed"), { code: "EACCES" }));
  await post("/design/params", { values: { width: 55 } });
  assert.equal((await post("/design/save", {})).statusCode, 201);
  assert.deepEqual([(await modelLibrary.list()).map((one) => one.id), await designParts.store.ids()], [["00000001", "00000002"], ["00000001", "00000002"]]);
  assert.equal((await post("/design/open", { model: "00000001" })).statusCode, 200);
  await app.close();
});

test("the hub says a design isn't saved once Claude, a size or Claude Code has changed it, and that it is once it's kept or opened as it was", async () => {
  const { app, post, state, design } = await appWith();
  const unsaved = async () => (await state()).design.unsaved;
  await design("a hook for the hallway");
  assert.equal(await unsaved(), true);
  await post("/design/save", {});
  assert.equal(await unsaved(), false);
  await post("/design/params", { values: { width: 55 } });
  assert.deepEqual([await unsaved(), (await state()).design.saved], [true, "00000001"], "it's in his models, but not this size");
  assert.equal((await post("/design/open", { model: "00000001" })).json().design.unsaved, false);
  assert.equal((await post("/design/scad", hook, { headers: hub })).json().design.unsaved, true);
  await post("/design/open", { model: "00000001" });
  const changed = await post("/design/change", { request: "make it taller" });
  await app.inject({ method: "GET", url: "/design/next", headers: jarvis });
  await post(`/design/${changed.json().work}/answer`, { answer: hook }, { headers: jarvis });
  assert.deepEqual([await unsaved(), (await state()).design.saved], [true, "00000001"]);
  await app.close();
});

test("a design made from a library model is a remix: credited wherever it shows, carrying the original's licence, and never to be shared when that licence says so", async () => {
  const { app, post, get, design, modelLibrary } = await appWith();
  const original = await modelLibrary.add(binaryStl(), "bracket.stl", { origin: "found", title: "Wall bracket", author: "maker_one", licence: "CC BY-NC-ND", source: "https://www.printables.com/model/101-wall-bracket", ref: "printables-101" });
  const made = await design("a spacer to go behind it, 4 mm thick", hook, { from: original.id });
  assert.deepEqual(made.next.remix, { title: "Wall bracket", author: "maker_one", licence: "CC BY-NC-ND" });
  const shown = (await get("/design")).json().design;
  assert.deepEqual(shown.remix, { id: original.id, title: "Wall bracket", author: "maker_one", licence: "CC BY-NC-ND", source: "https://www.printables.com/model/101-wall-bracket" });
  assert.deepEqual([shown.chips, shown.share, shown.shareWhy], [[ndChip, ncChip], false, "the original's licence (CC BY-NC-ND) has no-derivatives, so a remix of it is for your own printing only and must not be shared"]);
  assert.equal((await get("/design/stl")).statusCode, 200, "a download to his own device is his own use");
  const saved = (await post("/design/save", {})).json().model;
  assert.deepEqual([saved.title, saved.author, saved.licence, saved.source, saved.origin, saved.remixOf, saved.ref], ["Hall hook, a remix of Wall bracket", "maker_one", "CC BY-NC-ND", "https://www.printables.com/model/101-wall-bracket", "designed", original.id, null]);
  await modelLibrary.remove(original.id);
  const reopened = await post("/design/open", { model: saved.id });
  assert.deepEqual([reopened.json().design.remix.title, reopened.json().design.chips[0], reopened.json().design.share], ["Wall bracket", ndChip, false], "the credit outlives the original");
  await post("/design/change", { request: "thicker" });
  assert.equal((await get("/design/next", { headers: jarvis })).json().remix.licence, "CC BY-NC-ND");
  await app.close();
  const sa = await appWith();
  const alike = await sa.modelLibrary.add(binaryStl(), "clip.stl", { origin: "found", title: "Cable clip", author: null, licence: "CC BY-SA", source: null, ref: null });
  await sa.post("/design/scad", { ...hook, from: alike.id }, { headers: hub });
  const kept = (await sa.post("/design/save", {})).json();
  assert.deepEqual([kept.model.licence, kept.design.chips, kept.design.share], ["CC BY-SA", [saChip, creditChip], true]);
  assert.equal(remixTitle("x".repeat(60), { id: "0000000a", title: "y".repeat(60), author: null, licence: "CC BY", source: null }).length, 80);
  assert.deepEqual([fileNameOf("Hall hook (v2)!"), fileNameOf("…"), fileNameOf("../../etc/passwd")], ["hall-hook-v2.stl", "design.stl", "etc-passwd.stl"]);
  await sa.app.close();
});

test("asked by voice, a finished design is saved and picked for the wall's model page", async () => {
  const { app, design, get, modelLibrary } = await appWith();
  const made = await design("a hook for the hallway", hook, {}, { headers: jarvis });
  assert.deepEqual(made.answered.json(), { done: true, kept: true, made: true, shown: "00000001" });
  assert.equal((await modelLibrary.get("00000001"))?.origin, "designed");
  assert.equal((await get("/wall/pages/model", { headers: wall })).json().details.model.id, "00000001");
  const changed = await app.inject({ method: "POST", url: "/design/change", headers: { ...jarvis, "content-type": "application/json" }, payload: JSON.stringify({ request: "make it 5 mm taller" }) });
  assert.equal(changed.statusCode, 202);
  const next = await get("/design/next", { headers: jarvis });
  const answered = await app.inject({ method: "POST", url: `/design/${next.json().work}/answer`, headers: { ...jarvis, "content-type": "application/json" }, payload: JSON.stringify({ answer: hook }) });
  assert.deepEqual([answered.json().shown, (await modelLibrary.list()).map((one) => one.id)], ["00000002", ["00000002"]], "the changed design replaces the one it saved");
  const later = await appWith();
  await later.post("/design/scad", hook, { headers: hub });
  const real = Date.now;
  Date.now = () => real() + 11 * 60_000;
  try {
    const stale = await later.post("/design/change", { request: "make it warmer in here" }, { headers: jarvis });
    assert.deepEqual([stale.statusCode, stale.json()], [409, designNothingOpen], "ten minutes on, with the wall's model page shut, a spoken make it is no longer the design's");
    assert.equal((await later.post("/design/change", { request: "make it taller" })).statusCode, 202, "the phone can still change it");
  } finally {
    Date.now = real;
  }
  await later.app.close();
  await app.close();
});

test("Claude Code sends a design itself, and a starting design's sizes are read from its own file", async () => {
  const { app, post, state, asked } = await appWith();
  for (const bad of [{ ...hook, scad: "include <x.scad>" }, { ...hook, params: [{ ...hook.params[0], name: "nope" }] }, { title: "x", scad: "cube(1);" }]) assert.equal((await post("/design/scad", bad, { headers: hub })).statusCode, 400, JSON.stringify(bad).slice(0, 80));
  assert.equal((await post("/design/scad", { ...hook, run: 1 }, { headers: hub })).statusCode, 400);
  assert.equal(asked.length, 0);
  const sent = await post("/design/scad", { ...hook, request: "a hook, from Claude Code" }, { headers: hub });
  assert.deepEqual([sent.statusCode, sent.json().design.request, sent.json().design.ready, (await state()).today], [200, "a hook, from Claude Code", true, 0]);
  const starter = await post("/design/starter", { title: "Sensor board case", scad: "board_width = 51; // Board width [40:1:80]\nwall = 1.6;\ncube([board_width, 21, wall]);\n" });
  assert.equal(starter.statusCode, 200, starter.body);
  assert.deepEqual([starter.json().design.title, starter.json().design.params.map((one: { name: string }) => one.name), starter.json().design.request], ["Sensor board case", ["board_width", "wall"], "Started from Sensor board case"]);
  for (const bad of [{}, { title: "x" }, { title: "x", scad: 5 }, { title: "", scad: "a = 1;\ncube(a);" }, { title: "x", scad: 'a = 1;\nimport("a.stl");' }, { title: "x", scad: "a = 1;", params: [] }]) assert.equal((await post("/design/starter", bad)).statusCode, 400, JSON.stringify(bad));
  assert.deepEqual((await post("/design/starter", {})).json(), designStarterShape);
  await app.close();
});

test("guest mode hides the designer and drops a waiting request unsent; locked down every route is a 423 and nothing goes to Claude", async () => {
  const { app, post, get, modes, lockdown, state, asked } = await appWith();
  await post("/design/scad", hook, { headers: hub });
  const sent = await post("/design/ask", { request: "a private thing" });
  assert.equal(sent.statusCode, 202);
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.deepEqual(await state(), { guest: true, running: null, jarvis: false, today: 0, most: 0, work: null, failed: null, design: null, claude: false, asks: null });
  for (const reply of [await get("/design/source"), await get("/design/stl"), await post("/design/ask", { request: "a hook" }), await post("/design/change", { request: "taller" }), await post("/design/scad", hook, { headers: hub }), await post("/design/params", { values: { width: 40 } }), await post("/design/save", {}), await post("/design/open", { model: "00000001" }), await post("/design/starter", { title: "x", scad: "a = 1;\ncube(a);" }), await app.inject({ method: "DELETE", url: "/design", cookies: phone }), await post("/design/ask", { request: "a hook" }, { headers: jarvis })]) assert.deepEqual([reply.statusCode, reply.json()], [409, designGuest]);
  assert.equal((await get("/design/next", { headers: jarvis })).statusCode, 204, "the waiting request isn't handed to Jarvis");
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  assert.deepEqual((await state()).failed, { why: "guest", says: failureSays.guest });
  assert.equal((await state()).design.title, "Hall hook", "the open design is still there afterwards");
  const again = await post("/design/ask", { request: "a private thing" });
  await lockdown.lock("phone", new Date());
  const before = asked.length;
  for (const reply of [await get("/design"), await get("/design/source"), await get("/design/stl"), await post("/design/ask", { request: "a hook" }), await post("/design/scad", hook, { headers: hub }), await post("/design/params", { values: { width: 40 } }), await post("/design/save", {}), await post("/design/change", { request: "taller" }, { headers: jarvis })]) assert.deepEqual([reply.statusCode, reply.json()], [423, designLocked]);
  assert.equal((await get("/design/next", { headers: jarvis })).statusCode, 204);
  assert.equal(asked.length, before);
  assert.equal((await post(`/design/${again.json().work}/answer`, { answer: hook }, { headers: jarvis })).statusCode, 404, "the dropped request can't be answered later");
  await app.close();
});

test("the privacy page lists the saved designs and Forget removes them and the open one", async () => {
  const { app, post, get, design, designParts } = await appWith({ ...on, PRIVACY: "on", PRIVACY_FORGET: "on" });
  await design("a hook");
  await post("/design/save", {});
  const rows = (await get("/privacy")).json().stores as { id: string; items: number | null; forget: string }[];
  const row = rows.find((one) => one.id === "model-designs");
  assert.deepEqual([row?.items, row?.forget], [1, "yes"]);
  const forgot = await app.inject({ method: "POST", url: "/privacy/model-designs/forget", cookies: phone, headers: { "content-type": "application/json" }, payload: JSON.stringify({ yes: "model-designs" }) });
  assert.equal(forgot.statusCode < 300, true, forgot.body);
  assert.deepEqual([await designParts.store.ids(), designParts.desk.current()], [[], null]);
  await app.close();
});

test("the API's own client reads the container's replies: a model, each failure, a busy designer, a reply too big and one that isn't a model", async () => {
  const replies: { status: number; type: string; body: Buffer | string }[] = [];
  const seen: { url: string; type: string; body: string }[] = [];
  const server = createServer((request, response) => {
    const pieces: Buffer[] = [];
    request.on("data", (piece: Buffer) => pieces.push(piece));
    request.on("end", () => {
      seen.push({ url: `${request.method} ${request.url}`, type: request.headers["content-type"] ?? "", body: Buffer.concat(pieces).toString("utf8") });
      if (request.url === "/health") return response.writeHead(200).end("{}");
      const reply = replies.shift() ?? { status: 500, type: "text/plain", body: "" };
      response.writeHead(reply.status, { "content-type": reply.type }).end(reply.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const renderer = createRenderer({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
  try {
    assert.equal(await renderer.running(), true);
    replies.push({ status: 200, type: "application/octet-stream", body: binaryStl(3) });
    const made = await renderer.render("cube(w);", { w: 3 });
    assert.deepEqual(["stl" in made && made.triangles, seen[1]], [3, { url: "POST /render", type: "application/json", body: JSON.stringify({ scad: "cube(w);", params: { w: 3 } }) }]);
    replies.push({ status: 200, type: "text/plain", body: "solid lab\n facet normal 0 0 1\n  outer loop\n   vertex 0 0 0\n   vertex 1 0 0\n   vertex 0 1 0\n  endloop\n endfacet\nendsolid lab\n" });
    assert.equal("stl" in (await renderer.render("cube(1);", {})), true, "the lab's canned text STL is a model too");
    replies.push({ status: 200, type: "application/octet-stream", body: "<html>not a model</html>" });
    assert.deepEqual(await renderer.render("cube(1);", {}), { failed: "render failed", says: "The designer's reply wasn't an STL model" });
    replies.push({ status: 422, type: "application/json", body: JSON.stringify({ error: "render failed", log: `ERROR: line 2${tag("x")}` }) });
    assert.deepEqual(await renderer.render("cube(1;", {}), { failed: "render failed", says: "ERROR: line 2" });
    replies.push({ status: 422, type: "application/json", body: JSON.stringify({ error: "too slow", log: "stopped after 60 seconds" }) });
    assert.deepEqual(await renderer.render("cube(1);", {}), { failed: "too slow", says: "stopped after 60 seconds" });
    replies.push({ status: 400, type: "application/json", body: JSON.stringify({ error: "refused", log: "refused words" }) });
    assert.deepEqual(await renderer.render("cube(1);", {}), { failed: "refused", says: "refused words" });
    replies.push({ status: 429, type: "application/json", body: JSON.stringify({ error: "busy", log: "" }) });
    assert.equal(((await renderer.render("cube(1);", {})) as { failed: string }).failed, "busy");
    replies.push({ status: 502, type: "text/html", body: "<html>" });
    assert.deepEqual(await renderer.render("cube(1);", {}), { failed: "not running", says: notRunningSays });
    replies.push({ status: 200, type: "application/octet-stream", body: Buffer.alloc(34 * 1024 * 1024) });
    assert.deepEqual(await renderer.render("cube(1);", {}), { failed: "too big", says: "The model came out too big to keep" });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
