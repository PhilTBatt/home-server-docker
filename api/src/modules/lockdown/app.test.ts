import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { buildApp, wallTokenRoutes } from "../../app.js";
import { readConfig, type Config } from "../../config.js";
import { createLoginSessions } from "../auth/sessions.js";
import { benchFrameRead } from "../benchcam/routes.js";
import { createChores, choresLockedWhy, holdWaitingChores, pauseChoresWith } from "../chores/chores.js";
import { clearOnNtfy, lockWith, lockedNtfyWhy, postToNtfy, sendToNtfy } from "../notify/notifier.js";
import { createLockdown, lockdownPath, type Lockdown } from "./lockdown.js";
import { noPin, phoneOnly, pinShut, sessionsNeeded, switchedOff, wrongPin, wrongYes } from "./routes.js";
import { lockedWallReads, wallLockedOut } from "./gate.js";
import { printerWallReads } from "../printer/routes.js";
import { modelPictureRead } from "../models/routes.js";
import { rendersWallRead } from "../renders/routes.js";
import { libraryWallReads } from "../modellibrary/routes.js";
import { shapeWallReads } from "../shapes/routes.js";
import { driveWallReads } from "../robots/drive-routes.js";
import { driveModeWallReads, notYourKey } from "../drive/who.js";
import { notebookPhotoRead, wallReads } from "../wall/routes.js";
import { controlsWallRoutes } from "../controls/routes.js";
import { wallOpenedRoute } from "../opens/wall.js";
import { wallSpeedRoute } from "../diagnostics/speed-routes.js";
import { wallPictureRoute } from "../wall/picture-ask.js";
import { canvasPictureRead, canvasWallReads } from "../canvas/routes.js";
import { claudePageWallReach, pageServeRoute } from "../canvas/page-routes.js";
import { wandLocked } from "../wand/routes.js";

const switches = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "MODES", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "WALL", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES"];
const wallToken = "test-wall-token-0123456789abcdef0123";
const env: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(switches.map((name) => [name, "off"])), WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble" };
const bearer = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const cookie = { hub_token: "test-token-0123456789abcdef0123456789" };

afterEach(() => {
  lockWith(undefined);
  pauseChoresWith(undefined);
});

async function madeLockdown(): Promise<{ lockdown: Lockdown; file: string }> {
  const file = lockdownPath(await mkdtemp(join(tmpdir(), "lockdown-app-")));
  const lockdown = createLockdown({ file });
  await lockdown.load();
  return { lockdown, file };
}

async function built(settings: Record<string, string>, more: { lockdown?: Lockdown; sessions?: boolean } = {}) {
  const config: Config = readConfig({ ...env, ...settings, ...(more.sessions === true ? { LOGIN_SESSIONS: "on" } : {}) });
  const loginSessions = more.sessions === true ? createLoginSessions({ file: join(await mkdtemp(join(tmpdir(), "lockdown-sessions-")), "sessions.json") }) : undefined;
  return buildApp({ logger: false, config, lockdown: more.lockdown, loginSessions });
}

test("LOCKDOWN is off by default: left out of the config, and every lockdown route is a 404 that says so", async () => {
  assert.equal("lockdown" in readConfig(env), false);
  assert.equal("lockdown" in readConfig({ ...env, LOCKDOWN: "off" }), false);
  assert.deepEqual(readConfig({ ...env, LOCKDOWN: "on" }).lockdown, { on: true, suggest: false });
  assert.equal(Object.keys(readConfig({ ...env, LOCKDOWN: "on" }).features).length, 23, "not a switch chore");
  const { lockdown } = await madeLockdown();
  const app = await built({}, { lockdown });
  for (const [method, url] of [["GET", "/lockdown"], ["POST", "/lockdown"], ["POST", "/lockdown/undo/ask"], ["POST", "/lockdown/undo"]] as const) {
    const reply = await app.inject({ method, url, headers: bearer, ...(method === "POST" ? { payload: { by: "phone" } } : {}) });
    assert.deepEqual([reply.statusCode, reply.json()], [404, switchedOff], url);
  }
  assert.equal(lockdown.locked(), false);
});

test("LOCKDOWN_SUGGEST needs LOCKDOWN and a phone topic, and anything but on or off is refused", () => {
  assert.deepEqual(readConfig({ ...env, LOCKDOWN: "on", LOCKDOWN_SUGGEST: "on", NTFY_TOPIC: "test-topic" }).lockdown, { on: true, suggest: true });
  assert.throws(() => readConfig({ ...env, LOCKDOWN_SUGGEST: "on", NTFY_TOPIC: "test-topic" }), { message: "Settings in api/.env with a value that isn't allowed: LOCKDOWN_SUGGEST (on needs LOCKDOWN=on too)" });
  assert.throws(() => readConfig({ ...env, LOCKDOWN: "on", LOCKDOWN_SUGGEST: "on" }), { message: "Missing settings in api/.env: NTFY_TOPIC" });
  for (const value of ["yes", "On"]) assert.throws(() => readConfig({ ...env, LOCKDOWN: value }), { message: "Settings in api/.env with a value that isn't allowed: LOCKDOWN (off or on)" });
});

test("Jarvis's token or the phone locks it down, with by voice or phone; the wall's token can't, and anything else is refused", async () => {
  const { lockdown } = await madeLockdown();
  const app = await built({ LOCKDOWN: "on" }, { lockdown });
  assert.equal((await app.inject({ method: "POST", url: "/lockdown", headers: { authorization: `Bearer ${wallToken}` }, payload: { by: "voice" } })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/lockdown", headers: { authorization: `Bearer ${wallToken}` } })).statusCode, 401);
  for (const payload of [{}, { by: "jarvis" }, { by: "voice", until: "later" }, ["voice"]]) assert.equal((await app.inject({ method: "POST", url: "/lockdown", headers: bearer, payload })).statusCode, 400, JSON.stringify(payload));
  assert.equal(lockdown.locked(), false);
  const reply = await app.inject({ method: "POST", url: "/lockdown", headers: bearer, payload: { by: "voice" } });
  assert.equal(reply.statusCode, 200);
  assert.deepEqual({ ...(reply.json() as Record<string, unknown>), since: null }, { changed: true, saved: true, locked: true, since: null, by: "voice", unreadable: false, pinSet: false });
  const read = await app.inject({ method: "GET", url: "/lockdown", headers: bearer });
  assert.equal(read.json().locked, true);
  const again = await app.inject({ method: "POST", url: "/lockdown", cookies: cookie, payload: { by: "phone" } });
  assert.equal(again.json().changed, false);
});

test("LOCKDOWN_CONFIRM is off by default and needs LOCKDOWN; on, every view the lockdown routes send says confirm: true, and locking still takes one request", async () => {
  assert.equal("confirm" in (readConfig({ ...env, LOCKDOWN: "on", LOCKDOWN_CONFIRM: "off" }).lockdown ?? {}), false);
  assert.deepEqual(readConfig({ ...env, LOCKDOWN: "on", LOCKDOWN_CONFIRM: "on" }).lockdown, { on: true, suggest: false, confirm: true });
  assert.throws(() => readConfig({ ...env, LOCKDOWN_CONFIRM: "on" }), { message: "Settings in api/.env with a value that isn't allowed: LOCKDOWN_CONFIRM (on needs LOCKDOWN=on too)" });
  assert.throws(() => readConfig({ ...env, LOCKDOWN: "on", LOCKDOWN_CONFIRM: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: LOCKDOWN_CONFIRM (off or on)" });
  const plain = await built({ LOCKDOWN: "on" }, { lockdown: (await madeLockdown()).lockdown });
  assert.equal("confirm" in (await plain.inject({ method: "GET", url: "/lockdown", headers: bearer })).json(), false, "off: the reply is as it was");
  const { lockdown } = await madeLockdown();
  const app = await built({ LOCKDOWN: "on", LOCKDOWN_CONFIRM: "on" }, { lockdown });
  assert.deepEqual((await app.inject({ method: "GET", url: "/lockdown", headers: bearer })).json(), { locked: false, since: null, by: null, unreadable: false, pinSet: false, confirm: true });
  const locked = await app.inject({ method: "POST", url: "/lockdown", headers: bearer, payload: { by: "voice" } });
  assert.deepEqual([locked.statusCode, locked.json().locked, locked.json().confirm], [200, true, true]);
  assert.equal(lockdown.locked(), true);
  assert.equal((await app.inject({ method: "POST", url: "/lockdown", headers: bearer, payload: { by: "voice", confirm: true } })).statusCode, 400, "the yes is asked by the phone and Jarvis, never sent");
});

const pin = "246810";

async function phoneApp(lockdown: Lockdown) {
  const app = await built({ LOCKDOWN: "on" }, { lockdown, sessions: true });
  const logIn = async () => {
    const reply = await app.inject({ method: "POST", url: "/auth/login", payload: { token: "test-token-0123456789abcdef0123456789" } });
    const set = reply.cookies.find((one) => one.name === "hub_session");
    assert.ok(set !== undefined);
    return { hub_session: set.value };
  };
  return { app, logIn };
}

test("locked down, the health page's doctor doesn't ask the departure board; a hub that isn't does", async () => {
  let asked = 0;
  const trains = async (lockdown: Lockdown) => {
    const doctor = { downloads: async () => Promise.reject(new Error("unused")), library: async () => Promise.reject(new Error("unused")), trains: async () => (asked++, Promise.reject(new Error("no board here"))) };
    const app = await buildApp({ logger: false, config: readConfig({ ...env, LOCKDOWN: "on", TRAINS: "on", RAIL_DATA_KEY: "test-rail-key", TRAINS_FROM: "AAA", TRAINS_TO: "BBB", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/test-board" }), lockdown, doctor });
    return ((await app.inject({ url: "/system/doctor", headers: bearer })).json() as { checks: { name: string; state: string }[] }).checks.find((one) => one.name === "Train times")?.state;
  };
  const { lockdown } = await madeLockdown();
  assert.deepEqual([await trains(lockdown), asked], ["problem", 1]);
  await lockdown.lock("phone", new Date());
  assert.deepEqual([await trains(lockdown), asked], ["off", 1]);
});

test("without logins per device nothing can undo it, the old token cookie included, and it says LOGIN_SESSIONS is needed", async () => {
  const { lockdown } = await madeLockdown();
  const app = await built({ LOCKDOWN: "on" }, { lockdown });
  await lockdown.lock("voice", new Date());
  for (const url of ["/lockdown/undo/ask", "/lockdown/undo", "/lockdown/pin"]) {
    const reply = await app.inject({ method: "POST", url, cookies: cookie, payload: { challenge: "0".repeat(32), pin } });
    assert.deepEqual([reply.statusCode, reply.json()], [403, sessionsNeeded], url);
    assert.ok(sessionsNeeded.error.length <= 200 && /set LOGIN_SESSIONS to on in the hub's settings file on the server, restart the hub/.test(sessionsNeeded.error), "the card shows 200 letters, so all of what to do fits");
  }
  assert.equal(lockdown.locked(), true);
});

test("only the phone's login undoes it, with a yes it asked for first and the undo PIN: never a Bearer token (Jarvis, Claude Code, scripts), the token cookie or the wall's token", async () => {
  const { lockdown, file } = await madeLockdown();
  const { app, logIn } = await phoneApp(lockdown);
  const phone = await logIn();
  const set = await app.inject({ method: "POST", url: "/lockdown/pin", cookies: phone, payload: { pin } });
  assert.deepEqual([set.statusCode, set.json().pinSet], [200, true]);
  assert.equal((await app.inject({ method: "POST", url: "/lockdown/pin", headers: bearer, payload: { pin: "135790", oldPin: pin } })).statusCode, 403, "a token can't change the PIN");
  await lockdown.lock("voice", new Date());
  assert.equal((await app.inject({ method: "POST", url: "/lockdown/pin", cookies: phone, payload: { pin: "135790", oldPin: pin } })).statusCode, 409, "nor can anyone while locked");
  for (const headers of [bearer, { ...bearer, cookie: `hub_session=${phone.hub_session}` }, { authorization: `Bearer ${wallToken}` }]) {
    for (const url of ["/lockdown/undo/ask", "/lockdown/undo"]) {
      const reply = await app.inject({ method: "POST", url, headers, payload: { challenge: "0".repeat(32), pin } });
      assert.ok(reply.statusCode === 403 || reply.statusCode === 401, `${url} ${JSON.stringify(headers)}`);
      if (reply.statusCode === 403) assert.deepEqual(reply.json(), phoneOnly);
    }
  }
  assert.equal((await app.inject({ method: "POST", url: "/lockdown/undo/ask", cookies: { wall_token: wallToken } })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/lockdown/undo/ask", cookies: cookie })).statusCode, 401, "the token cookie is refused with logins per device");
  assert.equal(lockdown.locked(), true);
  const wrong = await app.inject({ method: "POST", url: "/lockdown/undo", cookies: phone, payload: { challenge: "0".repeat(32), pin } });
  assert.deepEqual([wrong.statusCode, wrong.json()], [403, wrongYes], "no yes asked yet");
  const challengeOf = async () => ((await app.inject({ method: "POST", url: "/lockdown/undo/ask", cookies: phone })).json() as { challenge: string }).challenge;
  const badPin = await app.inject({ method: "POST", url: "/lockdown/undo", cookies: phone, payload: { challenge: await challengeOf(), pin: "999999" } });
  assert.deepEqual([badPin.statusCode, badPin.json()], [403, wrongPin]);
  const challenge = await challengeOf();
  assert.equal((await app.inject({ method: "POST", url: "/lockdown/undo", headers: bearer, payload: { challenge, pin } })).statusCode, 403, "the token can't use the phone's yes either");
  assert.equal((await app.inject({ method: "POST", url: "/lockdown/undo", cookies: phone, payload: { challenge } })).statusCode, 400, "a PIN is needed");
  const undone = await app.inject({ method: "POST", url: "/lockdown/undo", cookies: phone, payload: { challenge, pin } });
  assert.deepEqual([undone.statusCode, undone.json().locked], [200, false]);
  assert.equal(JSON.parse(await readFile(file, "utf8")).locked, false);
  assert.equal((await app.inject({ method: "POST", url: "/lockdown/undo/ask", cookies: phone })).statusCode, 409, "nothing to undo");
});

test("the yes belongs to the login that asked for it; with no PIN set it can't be undone from the phone; five wrong PINs shut it", async () => {
  const { lockdown } = await madeLockdown();
  const { app, logIn } = await phoneApp(lockdown);
  const phone = await logIn();
  const laptop = await logIn();
  await lockdown.lock("phone", new Date());
  const noPinYet = await app.inject({ method: "POST", url: "/lockdown/undo", cookies: phone, payload: { challenge: ((await app.inject({ method: "POST", url: "/lockdown/undo/ask", cookies: phone })).json() as { challenge: string }).challenge, pin } });
  assert.deepEqual([noPinYet.statusCode, noPinYet.json()], [409, noPin]);
  const other = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "lockdown-app-"))) });
  await other.load();
  await other.setPin(pin, null, new Date());
  await other.lock("phone", new Date());
  const second = await phoneApp(other);
  const p2 = await second.logIn();
  const l2 = await second.logIn();
  const asked = await second.app.inject({ method: "POST", url: "/lockdown/undo/ask", cookies: p2 });
  const { challenge } = asked.json() as { challenge: string };
  assert.equal((await second.app.inject({ method: "POST", url: "/lockdown/undo", cookies: l2, payload: { challenge, pin } })).statusCode, 403);
  assert.equal(other.locked(), true);
  for (let wrong = 0; wrong < 5; wrong++) {
    const c = ((await second.app.inject({ method: "POST", url: "/lockdown/undo/ask", cookies: p2 })).json() as { challenge: string }).challenge;
    assert.equal((await second.app.inject({ method: "POST", url: "/lockdown/undo", cookies: p2, payload: { challenge: c, pin: "000000" } })).statusCode, 403);
  }
  const c = ((await second.app.inject({ method: "POST", url: "/lockdown/undo/ask", cookies: p2 })).json() as { challenge: string }).challenge;
  const shut = await second.app.inject({ method: "POST", url: "/lockdown/undo", cookies: p2, payload: { challenge: c, pin } });
  assert.deepEqual([shut.statusCode, shut.json()], [429, pinShut]);
  assert.equal(other.locked(), true);
  void laptop;
});

test("an undo with a PIN longer than 12 characters is a 400 before the yes or the PIN is looked at, so it uses up neither the yes nor a try at the PIN", async () => {
  const { lockdown } = await madeLockdown();
  const { app, logIn } = await phoneApp(lockdown);
  const phone = await logIn();
  assert.equal((await app.inject({ method: "POST", url: "/lockdown/pin", cookies: phone, payload: { pin } })).statusCode, 200);
  await lockdown.lock("phone", new Date());
  const challengeOf = async () => ((await app.inject({ method: "POST", url: "/lockdown/undo/ask", cookies: phone })).json() as { challenge: string }).challenge;
  const challenge = await challengeOf();
  for (let tries = 0; tries < 6; tries++) {
    const long = await app.inject({ method: "POST", url: "/lockdown/undo", cookies: phone, payload: { challenge, pin: "1".repeat(13) } });
    assert.equal(long.statusCode, 400, `try ${tries}`);
    assert.match(long.json().error, /^Send a JSON object with challenge/);
  }
  assert.equal(lockdown.locked(), true);
  const edge = await app.inject({ method: "POST", url: "/lockdown/undo", cookies: phone, payload: { challenge, pin: "1".repeat(12) } });
  assert.deepEqual([edge.statusCode, edge.json()], [403, wrongPin], "12 characters is still a PIN to check, and the yes from before the six long ones is still good");
  const undone = await app.inject({ method: "POST", url: "/lockdown/undo", cookies: phone, payload: { challenge: await challengeOf(), pin } });
  assert.deepEqual([undone.statusCode, undone.json().locked], [200, false], "six long PINs didn't shut the PIN, as five wrong ones would have");
});

test("changing the PIN with an old PIN longer than 12 characters is a 400 before it's checked, so it doesn't count as a wrong PIN", async () => {
  const { lockdown } = await madeLockdown();
  const { app, logIn } = await phoneApp(lockdown);
  const phone = await logIn();
  assert.equal((await app.inject({ method: "POST", url: "/lockdown/pin", cookies: phone, payload: { pin } })).statusCode, 200);
  for (let tries = 0; tries < 6; tries++) {
    const long = await app.inject({ method: "POST", url: "/lockdown/pin", cookies: phone, payload: { pin: "135790", oldPin: "1".repeat(13) } });
    assert.equal(long.statusCode, 400, `try ${tries}`);
    assert.match(long.json().error, /^Send a JSON object with pin/);
  }
  const edge = await app.inject({ method: "POST", url: "/lockdown/pin", cookies: phone, payload: { pin: "135790", oldPin: "1".repeat(12) } });
  assert.deepEqual([edge.statusCode, edge.json()], [403, wrongPin], "12 characters is still a PIN to check");
  const changed = await app.inject({ method: "POST", url: "/lockdown/pin", cookies: phone, payload: { pin: "135790", oldPin: pin } });
  assert.deepEqual([changed.statusCode, changed.json().pinSet], [200, true], "six long old PINs didn't shut the PIN, as five wrong ones would have");
  await lockdown.lock("phone", new Date());
  const { challenge } = (await app.inject({ method: "POST", url: "/lockdown/undo/ask", cookies: phone })).json() as { challenge: string };
  assert.equal((await app.inject({ method: "POST", url: "/lockdown/undo", cookies: phone, payload: { challenge, pin: "135790" } })).statusCode, 200, "and the new PIN is the one that undoes");
});

test("while locked the wall's token reads only GET /wall and GET /wall/jarvis, with a 423 (never a 401 that would send it to pairing); the hub's token is unaffected", async () => {
  const { lockdown } = await madeLockdown();
  const app = await built({ LOCKDOWN: "on" }, { lockdown });
  const wall = { authorization: `Bearer ${wallToken}` };
  assert.notEqual((await app.inject({ method: "GET", url: "/wall/weather", headers: wall })).statusCode, 423);
  await lockdown.lock("voice", new Date());
  assert.equal((await app.inject({ method: "GET", url: "/wall", headers: wall })).statusCode, 200);
  const jarvis = await app.inject({ method: "GET", url: "/wall/jarvis?after=999999", headers: wall });
  assert.notEqual(jarvis.statusCode, 423);
  for (const url of ["/wall/pages/server", "/wall/weather", "/wall/wand", "/wall/voice/next", "/wall/loudness", "/wall/sky"]) {
    const reply = await app.inject({ method: "GET", url, headers: wall });
    assert.deepEqual([reply.statusCode, reply.json()], [423, wallLockedOut], url);
    const cookied = await app.inject({ method: "GET", url, cookies: { wall_token: wallToken } });
    assert.equal(cookied.statusCode, 423, url);
  }
  assert.notEqual((await app.inject({ method: "GET", url: "/wall/weather", headers: bearer })).statusCode, 423);
});

test("locking down sends the wall back to its main page at once and says so in the answer it's waiting on, not at its next picture", async () => {
  const { lockdown } = await madeLockdown();
  const app = await built({ LOCKDOWN: "on" }, { lockdown });
  const wall = { authorization: `Bearer ${wallToken}` };
  const read = async (after: number) => (await app.inject({ method: "GET", url: `/wall/jarvis?after=${after}`, headers: wall })).json();
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: bearer, payload: { page: "today", by: "words" } })).statusCode, 200);
  const before = await read(-1);
  assert.equal(before.page.tab, "today");
  assert.equal("lockdown" in before, false);
  const waiting = read(before.seq);
  await lockdown.lock("voice", new Date());
  const locked = await waiting;
  assert.deepEqual([locked.lockdown, locked.page, locked.backs], [true, null, before.backs + 1], "well inside the 20 seconds a look waits for");
  const meanwhile = await app.inject({ method: "POST", url: "/wall/page", headers: bearer, payload: { page: "today", by: "words" } });
  assert.deepEqual([meanwhile.statusCode, meanwhile.json()], [423, wandLocked], "nobody's told a page is up while the wall stays blank");
  assert.equal((await read(-1)).page, null, "a page asked for meanwhile isn't named either");
  const listed = async () => ((await app.inject({ url: "/wall/pages", headers: bearer })).json().pages as { send?: false }[]).filter((page) => page.send !== false).length;
  assert.equal(await listed(), 0, "and none is offered");
  await app.close();
});

test("while locked a page sent to the wall from the phone is refused with why, where unlocked it opens", async () => {
  const { lockdown } = await madeLockdown();
  const app = await built({ LOCKDOWN: "on" }, { lockdown });
  const send = (seq: number) => app.inject({ method: "POST", url: "/wand/gesture", headers: bearer, payload: { seq, kind: "flick-up", page: "calendar" } });
  await lockdown.lock("phone", new Date());
  const refused = await send(1);
  assert.deepEqual([refused.statusCode, refused.json()], [423, wandLocked]);
  assert.equal((await app.inject({ url: "/wand/state", headers: bearer })).json().open, null);
  const open = await built({ LOCKDOWN: "on" }, { lockdown: (await madeLockdown()).lockdown });
  assert.equal((await open.inject({ method: "POST", url: "/wand/gesture", headers: bearer, payload: { seq: 1, kind: "flick-up", page: "calendar" } })).statusCode, 200);
  await app.close();
  await open.close();
});

test("while locked the wall's picture is blank apart from the clock and says locked down; open again, it's as before", async () => {
  const { lockdown } = await madeLockdown();
  const app = await built({ LOCKDOWN: "on" }, { lockdown });
  const wall = { authorization: `Bearer ${wallToken}` };
  const before = (await app.inject({ method: "GET", url: "/wall", headers: wall })).json();
  assert.equal("lockdown" in before, false);
  await lockdown.lock("voice", new Date());
  const locked = (await app.inject({ method: "GET", url: "/wall", headers: wall })).json();
  assert.equal(locked.lockdown, true);
  assert.deepEqual([locked.items, locked.timers, locked.train, locked.playing, locked.notes, locked.remote], [[], [], null, null, null, false]);
  const off = await built({}, { lockdown });
  assert.equal("lockdown" in (await off.inject({ method: "GET", url: "/wall", headers: wall })).json(), false, "LOCKDOWN off: the picture is as it was even with a locked file");
});

test("while locked only urgent phone alerts go; with the gate unset nothing changes", async () => {
  const sent: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0]) => {
    sent.push(String(input));
    return new Response("{}");
  }) as typeof fetch;
  try {
    await postToNtfy("t", { title: "A", message: "m", tags: "x" });
    let shut = true;
    lockWith(() => shut);
    await assert.rejects(postToNtfy("t", { title: "B", message: "m", tags: "x" }), { message: lockedNtfyWhy });
    await assert.rejects(sendToNtfy("t", { title: "C", message: "m", tags: "x", unbatched: true }), { message: lockedNtfyWhy });
    await sendToNtfy("t", { title: "D", message: "m", tags: "x", urgent: true });
    await assert.rejects(clearOnNtfy("t", "leave-2026-11-30"), { message: lockedNtfyWhy }, "no clearing on ntfy while locked either");
    shut = false;
    await postToNtfy("t", { title: "E", message: "m", tags: "x" });
    assert.equal(sent.length, 3);
  } finally {
    globalThis.fetch = original;
  }
});

test("while locked every chore request is refused before anything is written, and undone they go again", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lockdown-chores-"));
  await mkdir(join(dir, "requests"));
  await mkdir(join(dir, "results"));
  const chores = createChores({ dir, makeId: () => "0123456789abcdef" });
  let shut = true;
  pauseChoresWith(() => shut);
  assert.deepEqual(await chores.request("run-tests", new Date()), { refused: choresLockedWhy, status: 409 });
  shut = false;
  const asked = await chores.request("run-tests", new Date());
  assert.equal("id" in asked, true);
});

test("on a lock the chores already waiting for the runner are moved aside, so none starts", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lockdown-held-"));
  await mkdir(join(dir, "requests"));
  await writeFile(join(dir, "requests", "0123456789abcdef.job"), "run-tests\n");
  await writeFile(join(dir, "requests", "0123456789abcdef.facts"), "check disk ok\n");
  const file = lockdownPath(dir);
  const lockdown = createLockdown({ file, onLock: () => holdWaitingChores(dir) });
  await lockdown.load();
  await lockdown.lock("phone", new Date());
  assert.deepEqual((await readdir(join(dir, "requests"))).sort(), [".held-0123456789abcdef", "0123456789abcdef.facts"]);
  assert.equal(await holdWaitingChores(join(dir, "missing")), 0);
});

test("while locked the wall's token can't read notebook photos either, by its header or its cookie; the hub's token still can", async () => {
  const { lockdown } = await madeLockdown();
  const photo = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const notebook = { photo: async (id: string) => (id === "0123456789abcdef" ? photo : null), list: async () => [], load: async () => undefined };
  const config: Config = readConfig({ ...env, LOCKDOWN: "on", LAB_NOTEBOOK: "on", WALL_PREACT: "on" });
  const app = await buildApp({ logger: false, config, lockdown, notebook: notebook as never });
  const url = "/notebook/photos/0123456789abcdef";
  assert.equal((await app.inject({ method: "GET", url, headers: { authorization: `Bearer ${wallToken}` } })).statusCode, 200, "open, the wall reads it as before");
  await lockdown.lock("voice", new Date());
  const header = await app.inject({ method: "GET", url, headers: { authorization: `Bearer ${wallToken}` } });
  assert.deepEqual([header.statusCode, header.json()], [423, wallLockedOut]);
  assert.equal((await app.inject({ method: "GET", url, cookies: { wall_token: wallToken } })).statusCode, 423);
  assert.equal((await app.inject({ method: "GET", url, headers: bearer })).statusCode, 200);
});

function routesOf(printed: string): [string, string][] {
  const found: [string, string][] = [];
  const above: string[] = [];
  for (const line of printed.split("\n")) {
    const parts = /^((?:[│ ] {3})*)[├└]── (.*?)(?: \(([A-Z, ]+)\))?$/.exec(line);
    if (parts === null) continue;
    above.length = parts[1].length / 4;
    above.push(parts[2]);
    for (const method of (parts[3] ?? "").split(", ")) if (method !== "" && method !== "HEAD") found.push([method, above.join("")]);
  }
  return found;
}

test("while locked every route the wall's token can read gets the 423 but GET /wall and GET /wall/jarvis, found by sending it to every route the API has, the cards, pictures and pages from Claude included", async () => {
  assert.deepEqual([...wallTokenRoutes].sort(), [...new Set([...wallReads, notebookPhotoRead, wallOpenedRoute, wallPictureRoute, wallSpeedRoute, ...controlsWallRoutes, ...printerWallReads, modelPictureRead, ...libraryWallReads, ...shapeWallReads, ...driveWallReads, ...driveModeWallReads, benchFrameRead, rendersWallRead])].sort());
  for (const route of lockedWallReads) assert.ok(wallTokenRoutes.has(route), route);
  const { lockdown } = await madeLockdown();
  const config: Config = readConfig({ ...env, LOCKDOWN: "on", LAB_NOTEBOOK: "on", WALL_PREACT: "on", CANVAS_PICTURES: "on", CANVAS_PAGES: "on", MODELS: "on" });
  const app = await buildApp({ logger: false, config, lockdown, claudePagesFolder: await mkdtemp(join(tmpdir(), "lockdown-pages-")) });
  await app.ready();
  const routes = routesOf(app.printRoutes({ commonPrefix: false }));
  assert.ok(routes.length > 300, `only ${routes.length} routes were read from printRoutes`);
  const urlOf = (path: string) => path.replace(/:[A-Za-z]+/g, "0").replace(/\*/g, "x");
  const wall = { authorization: `Bearer ${wallToken}` };
  const reached = new Set<string>();
  for (const [method, path] of routes) {
    const url = urlOf(path);
    if ((await app.inject({ method: method as never, url })).statusCode !== 401) continue;
    const shown = await app.inject({ method: method as never, url, headers: wall });
    if (shown.statusCode !== 401 && shown.body !== JSON.stringify(notYourKey)) reached.add(`${method} ${path.replace(/(.)\/$/, "$1")}`);
  }
  assert.deepEqual([...reached].sort(), [...wallTokenRoutes, ...canvasWallReads, canvasPictureRead, ...claudePageWallReach].sort(), "a new route the wall's token can read must be added to wallTokenRoutes or the canvas's lists, and to this test");
  await lockdown.lock("voice", new Date());
  for (const route of reached) {
    const [method, path] = route.split(" ") as [string, string];
    const header = await app.inject({ method: method as never, url: urlOf(path), headers: wall });
    const cookied = await app.inject({ method: method as never, url: urlOf(path), cookies: { wall_token: wallToken } });
    if (lockedWallReads.has(route)) assert.deepEqual([header.statusCode, cookied.statusCode], [200, 200], route);
    else assert.deepEqual([header.statusCode, header.json(), cookied.statusCode], [423, wallLockedOut, 423], route);
  }
  await app.close();
});

test("the routes that need no credential are a fixed list, found by sending nothing to every route the API has, and none of them reads a body over 1 KiB from a caller nobody has checked", async () => {
  const mostOpenBody = 1024;
  const config: Config = readConfig({ ...env, LOCKDOWN: "on", LAB_NOTEBOOK: "on", WALL_PREACT: "on", WALL_PAIR_WINDOW: "on", CANVAS_PICTURES: "on", CANVAS_PAGES: "on" });
  const app = await buildApp({ logger: false, config, claudePagesFolder: await mkdtemp(join(tmpdir(), "open-pages-")) });
  await app.ready();
  const routes = routesOf(app.printRoutes({ commonPrefix: false }));
  assert.ok(routes.length > 300, `only ${routes.length} routes were read from printRoutes`);
  const urlOf = (path: string) => path.replace(/:[A-Za-z]+/g, "0").replace(/\*/g, "x");
  const turnedAway = (reply: { statusCode: number; body: string }) => reply.statusCode === 401 && reply.body === JSON.stringify({ error: "Unauthorized" });
  const open: string[] = [];
  for (const [method, path] of routes) {
    if (!turnedAway(await app.inject({ method: method as never, url: urlOf(path) }))) open.push(`${method} ${path.replace(/(.)\/$/, "$1")}`);
  }
  assert.deepEqual(open.sort(), ["POST /auth/login", "POST /auth/logout", "POST /gadgets/join", "POST /wall/pair", "GET /wall/pair", "POST /wall/logout", pageServeRoute].sort(), "a new route that needs no credential must be added to this list, with a small bodyLimit if it takes a body");
  const withBody = open.filter((route) => !route.startsWith("GET "));
  assert.deepEqual(withBody.sort(), ["POST /auth/login", "POST /auth/logout", "POST /gadgets/join", "POST /wall/logout", "POST /wall/pair"]);
  for (const route of withBody) {
    const [method, path] = route.split(" ") as [string, string];
    for (const type of ["application/json", "text/plain"]) {
      const over = await app.inject({ method: method as never, url: urlOf(path), headers: { "content-type": type }, payload: `{"a":"${"x".repeat(mostOpenBody - 7)}"}` });
      assert.equal(over.statusCode, 413, `${route} read a body of ${mostOpenBody + 1} bytes sent as ${type} with no credential`);
    }
  }
  const guarded = await app.inject({ method: "POST", url: "/wall/pair/confirm", headers: { "content-type": "application/json" }, payload: `{"a":"${"x".repeat(2_000_000)}"}` });
  assert.equal(guarded.statusCode, 401, "a route that needs a credential turns the caller away before any body is read");
  await app.close();
});
