import assert from "node:assert/strict";
import { mkdtemp, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { testPhone, testSessions } from "../auth/test-phone.js";
import { readConfig } from "../../config.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { watchMs } from "./camera-link.js";
import { isJpeg } from "./camera.js";
import { cameraPicture } from "./fixtures.js";
import { backoffMostMs, quietMs } from "./link.js";
import { frameIdPattern, framesFolder } from "./frames.js";
import { printFramesStore } from "./privacy.js";
import { cameraCallers, cameraRoutes, noLastPicture, noPicture, printerGuest, printerLocked, printerOff, printerWallReads } from "./routes.js";
import { liveRig, rigEnv, type PrinterRig } from "./test-rig.js";
import { notReached } from "./tls.js";
import { cameraLines } from "./view.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { cookie: `wall_token=${fewest.WALL_TOKEN}` };
const phone = testPhone;
const routes = ["/printer/camera", "/printer/camera/last"] as const;

async function hubWith(more: { clock?: { now: number }; lockdown?: Lockdown; on?: boolean } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "camera-app-"));
  const rig = await liveRig("cloud", { dir, ...(more.clock === undefined ? {} : { clock: more.clock }) });
  const config = readConfig({ ...fewest, ...(more.on === false ? {} : rigEnv), PRIVACY: "on", ...(more.lockdown === undefined ? {} : { LOCKDOWN: "on" }) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date("2026-12-30T10:00:00.000Z"));
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, ...(more.on === false ? {} : { printer: rig.parts }), ...(more.lockdown === undefined ? {} : { lockdown: more.lockdown }) });
  return { app, rig, dir };
}

async function wallPage(app: Awaited<ReturnType<typeof buildApp>>) {
  await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "printer", by: "words" } });
  return (await app.inject({ url: "/wall/pages/printer", headers: wall })).json().details;
}

async function keptOnDisk(dir: string, count: number): Promise<string[]> {
  for (let tries = 0; tries < 500; tries++) {
    const files = await readdir(join(dir, "printer", framesFolder)).catch(() => []);
    if (files.length === count && !files.some((name) => name.startsWith("."))) return files;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return readdir(join(dir, "printer", framesFolder)).catch(() => []);
}

async function lastNoted(app: Awaited<ReturnType<typeof buildApp>>): Promise<void> {
  for (let tries = 0; tries < 500; tries++) {
    if ((await app.inject({ url: "/printer", cookies: phone })).json().camera.last !== null) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

async function seconds(rig: PrinterRig, count: number, frames = true): Promise<void> {
  for (let second = 0; second < count; second++) {
    if (frames) rig.standIn.cameraFrame();
    await rig.tick(1000);
  }
}

test("the camera's two reads are in the wall's list and the camera's own list, and switched off they're a plain 404", async () => {
  assert.deepEqual([...cameraRoutes].sort(), ["GET /printer/camera", "GET /printer/camera/last"]);
  for (const route of cameraRoutes) assert.ok(printerWallReads.has(route));
  const { app } = await hubWith({ on: false });
  for (const url of routes) assert.deepEqual([(await app.inject({ url, cookies: phone })).statusCode, (await app.inject({ url, cookies: phone })).json()], [404, printerOff]);
  await app.close();
});

test("the phone and the wall get the newest picture as a JPEG that's never cached; Jarvis's token, the hub's token and no token get nothing", async () => {
  const { app, rig } = await hubWith({ clock: { now: Date.now() } });
  const first = await app.inject({ url: "/printer/camera", cookies: phone });
  assert.deepEqual([first.statusCode, first.json(), first.headers["cache-control"]], [404, noPicture, "no-store"]);
  assert.equal(rig.standIn.cameraWatchers(), 0, "nothing was open before anyone looked");
  await seconds(rig, 2);
  assert.equal(rig.standIn.cameraWatchers(), 1, "asking is what opens it");
  const got = await app.inject({ url: "/printer/camera?t=12345", cookies: phone });
  assert.deepEqual([got.statusCode, got.headers["content-type"], got.headers["cache-control"], got.headers["x-content-type-options"], got.headers["content-security-policy"], got.headers["printer-camera-age"]], [200, "image/jpeg", "no-store", "nosniff", "default-src 'none'; sandbox", "0"]);
  assert.ok(isJpeg(got.rawPayload) && got.rawPayload.equals(cameraPicture(0)));
  const onWall = await app.inject({ url: "/printer/camera", headers: wall });
  assert.deepEqual([onWall.statusCode, onWall.headers["content-type"]], [200, "image/jpeg"]);
  for (const url of routes) {
    for (const headers of [hub, jarvis]) {
      const refused = await app.inject({ url, headers });
      assert.deepEqual([refused.statusCode, refused.json()], [403, cameraCallers], url);
      assert.equal((await app.inject({ method: "HEAD", url, headers })).statusCode, 403, `${url}, only its headers`);
    }
    assert.equal((await app.inject({ url })).statusCode, 401, url);
    assert.equal((await app.inject({ method: "POST", url, cookies: phone, payload: {} })).statusCode, 404, "there's nothing to send the camera");
  }
  const card = (await app.inject({ url: "/printer", cookies: phone })).json();
  assert.deepEqual([card.camera.state, card.camera.line, card.camera.last], ["live", null, null]);
  assert.ok(!JSON.stringify(card).includes("jpeg"));
  const page = (await wallPage(app));
  assert.deepEqual(page.camera, { live: true, line: null, last: null, lastClock: null });
  await app.close();
});

test("a token that isn't the phone's or the wall's doesn't count as looking: the camera stays closed", async () => {
  const { app, rig } = await hubWith();
  for (let second = 0; second < 5; second++) {
    await app.inject({ url: "/printer/camera", headers: hub });
    await app.inject({ url: "/printer/camera", headers: jarvis });
    await app.inject({ url: "/printer/camera" });
    await seconds(rig, 1);
  }
  assert.deepEqual([rig.standIn.cameraWatchers(), rig.parts.camera?.counts().opens], [0, 0]);
  await app.close();
});

test("it isn't a recording: with no print and nobody looking for 20 seconds the line is closed and the picture is gone, and nothing was written to disk", async () => {
  const { app, rig, dir } = await hubWith();
  await app.inject({ url: "/printer/camera", cookies: phone });
  await seconds(rig, 3);
  assert.equal((await app.inject({ url: "/printer/camera", cookies: phone })).statusCode, 200);
  await seconds(rig, watchMs / 1000 + 1);
  assert.equal(rig.standIn.cameraWatchers(), 0);
  assert.equal(rig.parts.camera?.latest(), null);
  assert.deepEqual(await readdir(join(dir, "printer", framesFolder)).catch(() => []), []);
  assert.deepEqual((await app.inject({ url: "/printer/camera/last", cookies: phone })).json(), noLastPicture);
  await app.close();
});

test("a print keeps the camera open with nobody looking, and the last picture as it finishes is the one thing kept: one small private file, shown afterwards with its time, listed and forgotten on the privacy page", async () => {
  const { app, rig, dir } = await hubWith();
  rig.standIn.startPrint("hook", "finish", 3);
  await seconds(rig, 3);
  assert.equal(rig.standIn.cameraWatchers(), 1);
  while (rig.standIn.step()) await seconds(rig, 1);
  await seconds(rig, 2);
  assert.equal(rig.parts.watch.facts().link?.printer?.state, "finished");
  const files = await keptOnDisk(dir, 1);
  await lastNoted(app);
  await rig.tick();
  assert.equal(files.length, 1);
  assert.ok(frameIdPattern.test(files[0].slice(0, -4)) && files[0].endsWith(".jpg"));
  assert.equal((await stat(join(dir, "printer", framesFolder, files[0]))).mode & 0o777, 0o600);
  assert.equal((await stat(join(dir, "printer", framesFolder))).mode & 0o777, 0o700);
  assert.equal(rig.standIn.cameraWatchers(), 0, "and the line is closed once the print is over");
  const card = (await app.inject({ url: "/printer", cookies: phone })).json();
  assert.deepEqual([card.camera.last.id, card.camera.last.clock, card.camera.state], [files[0].slice(0, -4), "10:00", "waiting"]);
  const page = (await wallPage(app));
  assert.deepEqual(page.camera, { live: false, line: null, last: files[0].slice(0, -4), lastClock: "10:00" });
  for (const who of [{ cookies: phone }, { headers: wall }]) {
    const last = await app.inject({ url: "/printer/camera/last?v=1", ...who });
    assert.deepEqual([last.statusCode, last.headers["content-type"], last.headers["cache-control"], isJpeg(last.rawPayload)], [200, "image/jpeg", "no-store", true]);
  }
  assert.equal(rig.parts.camera?.counts().opens, 1, "reading the kept picture doesn't open the camera");
  const row = (await app.inject({ url: "/privacy", cookies: phone })).json().stores.find((one: { id: string }) => one.id === "print-frames");
  assert.deepEqual([row?.title, row?.items, row?.unit, row?.place], ["Last camera picture of each print", 1, "pictures", "disk"]);
  assert.equal(await printFramesStore(rig.parts.frames).forget?.(new Date()), "forgot");
  assert.deepEqual(await readdir(join(dir, "printer", framesFolder)), []);
  assert.deepEqual((await app.inject({ url: "/printer/camera/last", cookies: phone })).json(), noLastPicture);
  rig.standIn.startPrint("hook-two", "fail", 4);
  await seconds(rig, 3);
  assert.equal((await app.inject({ url: "/printer", cookies: phone })).json().camera.last, null, "a new print has no last picture yet");
  while (rig.standIn.step()) await seconds(rig, 1);
  await seconds(rig, 2);
  assert.equal(rig.parts.watch.facts().link?.printer?.state, "failed");
  assert.equal((await keptOnDisk(dir, 1)).length, 1, "a failed print keeps its last picture too");
  await app.close();
});

test("a printer that drops off in the middle of a print isn't dialled for ever: after a minute without its line the camera rests, the open record waits, and both carry on when the line is back", async () => {
  const { app, rig } = await hubWith();
  rig.standIn.startPrint("hook", "finish", 6);
  await seconds(rig, 3);
  rig.standIn.step();
  await seconds(rig, 2);
  assert.deepEqual([rig.standIn.cameraWatchers(), rig.parts.prints.current()?.name], [1, "hook"]);
  rig.facts.fail = notReached;
  rig.facts.cameraFail = notReached;
  rig.standIn.dropAll();
  rig.standIn.dropCamera();
  await seconds(rig, 10);
  assert.equal(rig.parts.link?.view().live, false);
  assert.ok(["preparing", "printing"].includes(rig.parts.link?.view().printer?.state ?? ""), "the last state is still held");
  assert.notEqual(rig.parts.camera?.view().state, "idle", "a short drop keeps the camera trying");
  await seconds(rig, quietMs / 1000);
  const opens = rig.parts.camera?.counts().opens;
  await seconds(rig, 600);
  assert.deepEqual([rig.parts.camera?.counts().opens, rig.parts.camera?.view().state], [opens, "idle"]);
  assert.equal(rig.parts.prints.current()?.name, "hook", "nothing is decided about the print while the printer can't be heard");
  rig.facts.fail = null;
  rig.facts.cameraFail = null;
  const both = () => rig.parts.link?.view().live === true && rig.standIn.cameraWatchers() === 1;
  for (let waited = 0; waited < (2 * backoffMostMs) / 1000 + 10 && !both(); waited++) await seconds(rig, 1);
  assert.deepEqual([rig.parts.link?.view().live, rig.standIn.cameraWatchers()], [true, 1]);
  await app.close();
});

test("with Video off on the printer the card says so, and a camera that can't be reached says it isn't answering", async () => {
  const { app, rig } = await hubWith();
  rig.standIn.setVideo(false);
  rig.standIn.startPrint("hook", "finish", 30);
  await seconds(rig, 14);
  const card = (await app.inject({ url: "/printer", cookies: phone })).json();
  assert.deepEqual([card.camera.state, card.camera.line], ["off", cameraLines.off]);
  assert.match(cameraLines.off, /^Camera is off on the printer/);
  assert.deepEqual((await wallPage(app)).camera, { live: false, line: cameraLines.off, last: null, lastClock: null });
  assert.deepEqual((await app.inject({ url: "/printer/camera", cookies: phone })).json(), noPicture);
  rig.facts.cameraFail = "the printer couldn't be reached";
  await seconds(rig, 40);
  const quiet = (await app.inject({ url: "/printer", cookies: phone })).json();
  assert.deepEqual([quiet.camera.state, quiet.camera.line], ["quiet", cameraLines.quiet]);
  await app.close();
});

test("in guest mode the camera is hidden from the phone and the wall, and the card says nothing of it", async () => {
  const { app, rig } = await hubWith();
  rig.standIn.startPrint("hook", "finish", 30);
  await seconds(rig, 3);
  assert.equal((await app.inject({ url: "/printer/camera", cookies: phone })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  for (const url of routes) for (const who of [{ cookies: phone }, { headers: wall }]) assert.deepEqual([(await app.inject({ url, ...who })).statusCode, (await app.inject({ url, ...who })).json()], [409, printerGuest], url);
  assert.equal((await app.inject({ url: "/printer", cookies: phone })).json().camera, null);
  await app.close();
});

test("locked down, the camera answers 423, its line is closed and looking doesn't open it", async () => {
  const state = { locked: false };
  const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const { app, rig } = await hubWith({ lockdown });
  rig.standIn.startPrint("hook", "finish", 30);
  await seconds(rig, 3);
  assert.equal(rig.standIn.cameraWatchers(), 1);
  state.locked = true;
  rig.facts.shut = true;
  await seconds(rig, 1);
  for (const url of routes) for (const who of [{ cookies: phone }, { headers: wall }]) {
    const reply = await app.inject({ url, ...who });
    assert.equal(reply.statusCode, 423, url);
  }
  assert.deepEqual((await app.inject({ url: "/printer/camera", cookies: phone })).json(), printerLocked);
  await seconds(rig, 30);
  assert.deepEqual([rig.standIn.cameraWatchers(), rig.parts.camera?.view().state, rig.parts.camera?.counts().opens], [0, "shut", 1]);
  await app.close();
});
