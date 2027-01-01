import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { buildApp, wallTokenRoutes } from "../../app.js";
import { readConfig } from "../../config.js";
import { testPhone, testSessions } from "../auth/test-phone.js";
import { labJpg, labMp4 } from "../lab/blender-files.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { binaryStl } from "../modellibrary/fixtures.js";
import { createModelLibrary } from "../modellibrary/library.js";
import { createModes } from "../modes/modes.js";
import { createBlender } from "./blender.js";
import { benchFlat } from "../bench/routes.js";
import { failedSays } from "./desk.js";
import { noSuchRender, readAsked, rendersAfterShape, rendersBusy, rendersCallers, rendersFinishing, rendersForJarvis, rendersGuest, rendersLocked, rendersNoModel, rendersNoModels, rendersNoRoom, rendersNotRunning, rendersShape, rendersStopped, rendersWallRead } from "./routes.js";
import { rendersBroken } from "./store.js";
import { standInBlender, until } from "./test-kit.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic", LOCKDOWN: "on", PRIVACY: "on", PRIVACY_FORGET: "on" };
const hub = { headers: { authorization: `Bearer ${fewest.API_TOKEN}` } };
const jarvis = { headers: { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` } };
const wall = { headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } };
const phone = { cookies: testPhone };
type Who = { headers?: Record<string, string>; cookies?: Record<string, string> };

async function rig(t: TestContext, more: { models?: number; damaged?: boolean } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "renders-app-"));
  const config = readConfig(fewest);
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const lockdown = createLockdown({ file: lockdownPath(dir) });
  await lockdown.load();
  let n = 0;
  const modelLibrary = createModelLibrary({ dir, makeId: () => (++n).toString(16).padStart(8, "0"), pause: async () => undefined });
  for (let one = 0; one < (more.models ?? 1); one += 1) await modelLibrary.add(binaryStl(), "hook.stl", { origin: "own", title: "Example hook" });
  if (more.damaged === true) {
    await mkdir(join(dir, "models"), { recursive: true });
    await writeFile(join(dir, "models", "renders.json"), "{ half");
  }
  const standIn = await standInBlender();
  const lines: string[] = [];
  const logger = { level: "info", stream: { write: (line: string) => void lines.push(line) } } as never;
  const app = await buildApp({ logger, loginSessions: testSessions(), config, modes, lockdown, modelLibrary, modelsDir: dir, blender: createBlender({ url: standIn.url }), opensFile: join(dir, "app-opens.json"), pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json"), benchBuildsFile: join(dir, "bench-builds.json") });
  t.after(async () => {
    await app.close();
    await standIn.close();
  });
  const ask = (who: Who, method: "GET" | "POST" | "DELETE", url: string, payload?: object, headers: Record<string, string> = {}) => app.inject({ method, url, ...who, headers: { ...who.headers, ...headers }, ...(payload === undefined ? {} : { payload }) });
  const made = async (kind: "still" | "turn", who: Who = phone) => {
    const reply = await ask(who, "POST", "/renders", { kind });
    assert.equal(reply.statusCode, 202, reply.body);
    return (await ask(phone, "GET", "/renders")).json().renders[0].id as string;
  };
  return { app, ask, made, modes, lockdown, standIn, lines, modelLibrary };
}

test("the phone asks for a picture, sees it in the list and opens the file; the wall reads the file and nothing else", async (t) => {
  const { ask, made, standIn } = await rig(t);
  assert.ok(wallTokenRoutes.has(rendersWallRead));
  assert.deepEqual((await ask(phone, "GET", "/renders")).json(), { guest: false, running: true, job: null, failed: null, renders: [] });
  const id = await made("still");
  const list = (await ask(hub, "GET", "/renders")).json();
  assert.deepEqual(list.renders.map((one: Record<string, unknown>) => [one.id, one.model, one.title, one.kind, one.bytes, Object.keys(one).sort().join()]), [[id, "00000001", "Example hook", "still", labJpg.length, "bytes,id,kind,made,model,seconds,title"]]);
  for (const who of [phone, hub, wall]) {
    const file = await ask(who, "GET", `/renders/${id}/file`);
    assert.deepEqual([file.statusCode, file.headers["content-type"], file.headers["x-content-type-options"], file.headers["content-security-policy"], file.headers["content-length"], file.rawPayload.equals(labJpg)], [200, "image/jpeg", "nosniff", "default-src 'none'; sandbox", String(labJpg.length), true]);
  }
  assert.deepEqual((await ask(jarvis, "GET", `/renders/${id}/file`)).json(), rendersCallers);
  assert.equal((await ask(wall, "GET", "/renders")).statusCode, 401);
  for (const odd of ["0000ffff", "..%2f..%2fetc", "nope"]) assert.deepEqual((await ask(phone, "GET", `/renders/${odd}/file`)).json(), noSuchRender, odd);
  assert.deepEqual([(await ask(phone, "DELETE", `/renders/${id}`)).json(), (await ask(phone, "DELETE", `/renders/${id}`)).json(), (await ask(phone, "GET", `/renders/${id}/file`)).statusCode], [{ removed: true }, noSuchRender, 404]);
  assert.equal(standIn.sent.length, 1);
});

test("a film is sent in the pieces a phone asks for, so it plays there", async (t) => {
  const { ask, made } = await rig(t);
  const id = await made("turn");
  const whole = await ask(phone, "GET", `/renders/${id}/file`);
  assert.deepEqual([whole.statusCode, whole.headers["content-type"], whole.headers["accept-ranges"], whole.rawPayload.equals(labMp4)], [200, "video/mp4", "bytes", true]);
  const first = await ask(wall, "GET", `/renders/${id}/file`, undefined, { range: "bytes=0-1" });
  assert.deepEqual([first.statusCode, first.headers["content-range"], first.headers["content-length"], first.rawPayload.equals(labMp4.subarray(0, 2))], [206, `bytes 0-1/${labMp4.length}`, "2", true]);
  const rest = await ask(phone, "GET", `/renders/${id}/file`, undefined, { range: "bytes=100-" });
  assert.deepEqual([rest.statusCode, rest.headers["content-range"], rest.rawPayload.equals(labMp4.subarray(100))], [206, `bytes 100-${labMp4.length - 1}/${labMp4.length}`, true]);
  const past = await ask(phone, "GET", `/renders/${id}/file`, undefined, { range: "bytes=9999999-" });
  assert.deepEqual([past.statusCode, past.headers["content-range"]], [416, `bytes */${labMp4.length}`]);
});

test("what's wrong with an ask is said in plain words at once", async (t) => {
  for (const bad of [null, [], {}, { kind: "gif" }, { kind: "still", model: null }, { kind: "still", model: "../x" }, { kind: "still", colour: "red" }]) assert.equal(readAsked(bad), null, JSON.stringify(bad));
  const none = await rig(t, { models: 0 });
  const empty = await none.ask(phone, "POST", "/renders", { kind: "still" });
  assert.deepEqual([empty.statusCode, empty.json()], [404, rendersNoModels]);
  const { ask, standIn } = await rig(t);
  const all: [number, object, object, () => void][] = [
    [400, rendersShape, { kind: "gif" }, () => undefined],
    [404, rendersNoModel, { kind: "still", model: "0000ffff" }, () => undefined],
    [409, rendersFinishing, { kind: "still" }, () => void (standIn.refuse = { status: 429, error: "busy" })],
    [503, rendersNoRoom, { kind: "still" }, () => void (standIn.refuse = { status: 503, error: "no room" })],
    [422, { error: "The film couldn't be made: the model is too detailed for the picture maker." }, { kind: "turn" }, () => void (standIn.refuse = { status: 422, error: "too detailed" })],
    [503, rendersNotRunning, { kind: "still" }, () => void (standIn.healthy = false)],
  ];
  for (const [status, says, payload, first] of all) {
    first();
    const reply = await ask(jarvis, "POST", "/renders", payload);
    assert.deepEqual([reply.statusCode, reply.json()], [status, says]);
  }
});

test("a model too big for the picture maker is refused at once in plain words, and never sent", async (t) => {
  const { ask, standIn, modelLibrary } = await rig(t, { models: 0 });
  const triangles = Math.ceil((41 * 1024 * 1024) / 50);
  await modelLibrary.add(Buffer.concat([Buffer.alloc(80), Buffer.from(Uint32Array.of(triangles).buffer), Buffer.alloc(triangles * 50)]), "heavy.stl", { origin: "own", title: "Example hook" });
  const reply = await ask(phone, "POST", "/renders", { kind: "still" });
  assert.deepEqual([reply.statusCode, reply.json(), standIn.sent.length], [422, { error: "The picture couldn't be made: the model's file is too big for the picture maker." }, 0]);
});

test("one at a time, whoever asks, and Jarvis can stop it by voice", async (t) => {
  const { ask, standIn } = await rig(t);
  standIn.holding = true;
  const asked = ask(phone, "POST", "/renders", { kind: "turn" });
  await until(() => standIn.waiting(), "the film starting");
  const second = await ask(jarvis, "POST", "/renders", { kind: "still" });
  assert.deepEqual([second.statusCode, second.json()], [409, rendersBusy]);
  const { job } = (await ask(phone, "GET", "/renders")).json();
  assert.deepEqual([Object.keys(job).sort().join(), job.by, job.kind, job.of], ["by,done,id,kind,model,of,started,title", "phone", "turn", 72]);
  assert.deepEqual((await ask(jarvis, "DELETE", "/renders/job")).json(), { stopped: true });
  assert.equal((await asked).statusCode, 202);
  await until(() => standIn.hungUp === 1, "Blender being hung up on");
  assert.deepEqual((await ask(phone, "DELETE", "/renders/job")).json(), { stopped: false });
});

test("Jarvis's own picture goes on the workbench and into his news, which only he reads; the titles there stay out of his token's reach", async (t) => {
  const { ask, made, lines } = await rig(t);
  for (const who of [phone, hub]) assert.deepEqual([(await ask(who, "GET", "/renders/news")).statusCode, (await ask(who, "GET", "/renders/news")).json()], [403, rendersForJarvis]);
  const { seq } = (await ask(jarvis, "GET", "/renders/news")).json();
  const own = await made("still");
  assert.notEqual((await ask(hub, "GET", "/bench")).json().what, "picture", "one from the phone isn't put up by itself");
  const his = await made("turn", jarvis);
  assert.notEqual(own, his);
  await until(async () => (await ask(hub, "GET", "/bench")).json().what === "picture", "the film going on the workbench");
  const up = (await ask(hub, "GET", "/bench")).json();
  assert.deepEqual([up.id, up.title, up.draw], [his, "Example hook", { by: "picture", id: his, film: true }]);
  assert.equal((await ask(jarvis, "GET", "/bench")).statusCode, 403);
  assert.deepEqual((await ask(jarvis, "GET", `/renders/news?after=${seq}`)).json(), { seq: seq + 1, quiet: false, news: [{ seq: seq + 1, ended: "made", says: "The film of Example hook is ready." }] });
  assert.deepEqual((await ask(jarvis, "GET", `/renders/news?after=${seq + 1}`)).json().news, []);
  for (const bad of ["x", "-1", ""]) assert.deepEqual((await ask(jarvis, "GET", `/renders/news?after=${bad}`)).json(), rendersAfterShape, bad);
  for (const [method, url] of [["GET", "/renders"], ["DELETE", `/renders/${his}`]] as const) assert.deepEqual((await ask(jarvis, method, url)).json(), rendersCallers);
  const shown = await ask(phone, "POST", "/bench/show", { what: "picture", id: own });
  assert.deepEqual([shown.statusCode, (await ask(hub, "GET", "/bench")).json().id], [200, own]);
  const logged = lines.filter((line) => line.includes('"renders"'));
  assert.ok(logged.length >= 4 && !logged.join("").includes("Example"), "ids and numbers only");
});

test("a picture Jarvis made never closes a walk-through that's open", async (t) => {
  const { ask, made } = await rig(t);
  assert.equal((await ask(phone, "POST", "/guides/open", { guide: "door" }, { origin: "https://hub.home", "sec-fetch-site": "same-origin" })).statusCode, 201);
  await made("still", jarvis);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual([(await ask(hub, "GET", "/bench")).json().what, (await ask(hub, "GET", "/bench")).json().id], ["walk", "door"]);
});

test("with guests here nothing's shown or made and the one in hand stops; locked down, every route is a 423 and it stops at once", async (t) => {
  const { ask, made, modes, lockdown, standIn } = await rig(t);
  const id = await made("still");
  standIn.holding = true;
  const first = ask(phone, "POST", "/renders", { kind: "turn" });
  await until(() => standIn.waiting(), "the film starting");
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.deepEqual((await ask(phone, "GET", "/renders")).json(), { guest: true, running: false, job: null, failed: null, renders: [] });
  await until(() => standIn.hungUp === 1, "guests stopping it");
  assert.deepEqual([(await first).statusCode, (await first).json()], [409, rendersGuest]);
  const every = [[phone, "POST", "/renders"], [jarvis, "DELETE", "/renders/job"], [jarvis, "GET", "/renders/news"], [phone, "DELETE", `/renders/${id}`], [phone, "GET", `/renders/${id}/file`], [wall, "GET", `/renders/${id}/file`]] as const;
  for (const [who, method, url] of every) {
    const reply = await ask(who, method, url, method === "POST" ? { kind: "still" } : undefined);
    assert.deepEqual([reply.statusCode, reply.json()], [409, rendersGuest], `${method} ${url}`);
  }
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  const second = ask(phone, "POST", "/renders", { kind: "turn" });
  await until(() => standIn.waiting(), "the film starting again");
  await lockdown.lock("phone", new Date());
  await until(() => standIn.hungUp === 2, "the lockdown stopping it with nobody asking");
  assert.equal((await second).statusCode, 423);
  for (const [who, method, url] of [...every, [phone, "GET", "/renders"] as const]) {
    const reply = await ask(who, method, url, method === "POST" ? { kind: "still" } : undefined);
    assert.equal(reply.statusCode, 423, `${method} ${url}`);
    if (who !== wall) assert.deepEqual(reply.json(), rendersLocked);
  }
});

test("deleting the model takes its pictures, and Forget on the privacy page empties the store it counts", async (t) => {
  const { ask, made, modelLibrary } = await rig(t, { models: 2 });
  await made("still");
  const [{ model }] = (await ask(phone, "GET", "/renders")).json().renders;
  assert.equal((await ask(phone, "DELETE", `/model-library/${model}`)).statusCode, 200);
  assert.deepEqual((await ask(phone, "GET", "/renders")).json().renders, []);
  await made("turn");
  const row = async () => (await ask(phone, "GET", "/privacy")).json().stores.find((one: { id: string }) => one.id === "renders");
  assert.deepEqual([(await row()).title, (await row()).items, (await row()).bytes], ["Blender pictures of your models", 1, labMp4.length]);
  assert.equal((await ask(phone, "POST", "/privacy/renders/forget", { yes: "renders" })).json().done, "forgot");
  assert.deepEqual([(await row()).items, (await ask(phone, "GET", "/renders")).json().renders, (await modelLibrary.list()).length], [0, [], 1]);
});

test("a damaged list says so and starts nothing, rather than a picture with nowhere to go", async (t) => {
  const { ask, standIn } = await rig(t, { damaged: true });
  for (const reply of [await ask(phone, "GET", "/renders"), await ask(phone, "POST", "/renders", { kind: "still" }), await ask(phone, "DELETE", "/renders/0000ffff")]) assert.deepEqual([reply.statusCode, reply.json()], [500, { error: rendersBroken }]);
  assert.equal(standIn.sent.length, 0);
});

test("what Jarvis gets back for asking holds the picture's id and its kind, and never the model's title", async (t) => {
  const { ask, standIn } = await rig(t);
  standIn.holding = true;
  const reply = await ask(jarvis, "POST", "/renders", { kind: "turn" });
  const { job } = (await ask(phone, "GET", "/renders")).json();
  assert.deepEqual([reply.statusCode, reply.json(), job.title], [202, { job: { id: job.id, kind: "turn" } }, "Example hook"]);
});

test("one stopped while it's starting is a 409 in plain words, and a file that can't be read is the hub's own fault", async (t) => {
  const { ask, standIn, modelLibrary } = await rig(t);
  standIn.slow = true;
  const asked = ask(phone, "POST", "/renders", { kind: "still" });
  await until(() => standIn.looks.length > 0, "the container being asked how it is");
  assert.deepEqual((await ask(jarvis, "DELETE", "/renders/job")).json(), { stopped: true });
  for (const go of standIn.looks.splice(0)) go();
  assert.deepEqual([(await asked).statusCode, (await asked).json()], [409, rendersStopped]);
  standIn.slow = false;
  modelLibrary.files.stream = async () => Promise.reject(new Error("gone wrong"));
  const unread = await ask(phone, "POST", "/renders", { kind: "still" });
  assert.deepEqual([unread.statusCode, unread.json()], [500, { error: failedSays("still", "not read") }]);
});

test("a picture on the workbench isn't turned, tipped or zoomed by anyone, and says so; a model there still is", async (t) => {
  const { ask, made } = await rig(t);
  const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
  const id = await made("still");
  assert.equal((await ask(phone, "POST", "/bench/show", { what: "picture", id })).json().wall, "opened");
  assert.equal(benchFlat.error, "That's a picture, so it doesn't turn", "Jarvis knows it by these words");
  const before = (await ask(hub, "GET", "/bench")).json().look;
  for (const [who, payload] of [[jarvis, { step: "left" }], [jarvis, { step: "in" }], [jarvis, { step: "reset" }], [phone, { seq: 1, yaw: 9, pitch: 40, zoom: 2 }], [phone, { reset: true }]] as const) {
    const reply = await ask(who, "POST", "/bench/look", payload, own);
    assert.deepEqual([reply.statusCode, reply.json()], [409, benchFlat], JSON.stringify(payload));
  }
  assert.deepEqual((await ask(hub, "GET", "/bench")).json().look, before);
  await ask(phone, "POST", "/bench/show", { what: "model", id: "00000001" });
  assert.equal((await ask(jarvis, "POST", "/bench/look", { step: "left" })).statusCode, 200);
  await ask(phone, "POST", "/bench/show", { what: "picture", id });
  await ask(phone, "DELETE", `/renders/${id}`);
  assert.equal((await ask(jarvis, "POST", "/bench/look", { step: "left" })).statusCode, 200, "nor is one that's been deleted in the way");
});
