import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp, wallTokenRoutes } from "../../app.js";
import { testPhone, testSessions } from "../auth/test-phone.js";
import { readConfig } from "../../config.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { isJpeg } from "./camera.js";
import { lapseFrameCaching, lapseFrameTag, lapseWallOnly, noLapse, noLapseFrame } from "./lapse-routes.js";
import { pastPrintsStore, printLapsesStore } from "./privacy.js";
import { cameraCallers, printerGuest, printerLocked, printerOff, printerWallReads } from "./routes.js";
import { liveRig, rigEnv, type PrinterRig } from "./test-rig.js";
import { lapseFilePattern, lapseFolder, lapseFps } from "./timelapse.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { cookie: `wall_token=${fewest.WALL_TOKEN}` };
const phone = testPhone;
const someId = "0123456789ab";

async function hubWith(more: { lockdown?: Lockdown; on?: boolean } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "lapse-app-"));
  const rig = await liveRig("cloud", { dir });
  const config = readConfig({ ...fewest, ...(more.on === false ? {} : rigEnv), PRIVACY: "on", ...(more.lockdown === undefined ? {} : { LOCKDOWN: "on" }) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date("2026-12-30T10:00:00.000Z"));
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, ...(more.on === false ? {} : { printer: rig.parts }), ...(more.lockdown === undefined ? {} : { lockdown: more.lockdown }) });
  return { app, rig, dir };
}

async function printOn(rig: PrinterRig, name: string, layers = 4, frames = true): Promise<string> {
  rig.standIn.startPrint(name, "finish", layers);
  do {
    if (frames) rig.standIn.cameraFrame();
    await rig.tick(2_000);
    if (frames) rig.standIn.cameraFrame();
    await rig.tick(2_000);
  } while (rig.standIn.step());
  if (frames) rig.standIn.cameraFrame();
  await rig.tick(1000);
  await rig.tick(1000);
  await rig.parts.prints.settled();
  for (let turns = 0; turns < 20; turns++) {
    await rig.parts.lapses.settled();
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  await rig.tick(1000);
  return rig.parts.prints.last()?.id ?? "";
}

test("the timelapse's reads are in the wall's own list, and switched off every one is a plain 404", async () => {
  for (const route of ["GET /printer/lapse", "GET /printer/lapses/:id/frames/:layer"]) assert.ok(printerWallReads.has(route) && wallTokenRoutes.has(route), route);
  assert.equal(printerWallReads.has("GET /printer/lapses/:id"), false, "only the phone picks a past print");
  const { app } = await hubWith({ on: false });
  for (const url of ["/printer/lapse", `/printer/lapses/${someId}`, `/printer/lapses/${someId}/frames/1`]) assert.deepEqual([(await app.inject({ url, cookies: phone })).statusCode, (await app.inject({ url, cookies: phone })).json()], [404, printerOff], url);
  await app.close();
});

test("a print leaves a picture for each layer, kept private on disk with its id, and the phone reads the list and each picture as a JPEG of the hub's own", async () => {
  const { app, rig, dir } = await hubWith();
  assert.deepEqual((await app.inject({ url: "/printer/lapse", cookies: phone })).json(), { lapse: null });
  const id = await printOn(rig, "hallway-hook", 4);
  assert.match(id, /^[0-9a-f]{12}$/);
  const files = (await readdir(join(dir, "printer", lapseFolder))).sort();
  assert.ok(files.length >= 3, JSON.stringify(files));
  for (const name of files) assert.ok(lapseFilePattern.exec(name)?.[1] === id, name);
  assert.equal((await stat(join(dir, "printer", lapseFolder, files[0]))).mode & 0o777, 0o600);
  assert.equal((await stat(join(dir, "printer", lapseFolder))).mode & 0o777, 0o700);
  const reply = await app.inject({ url: `/printer/lapses/${id}`, cookies: phone });
  assert.deepEqual([reply.statusCode, reply.headers["cache-control"]], [200, "no-store"]);
  const lapse = reply.json().lapse as { id: string; frames: number[]; fps: number; name: string; result: string; endedClock: string };
  assert.deepEqual([lapse.id, lapse.fps, lapse.name, lapse.result, lapse.endedClock, lapse.frames.length], [id, lapseFps, "hallway-hook", "finished", "10:00", files.length]);
  assert.deepEqual(lapse.frames, [...lapse.frames].sort((a, b) => a - b));
  for (const layer of lapse.frames) {
    const frame = await app.inject({ url: `/printer/lapses/${id}/frames/${layer}`, cookies: phone });
    assert.deepEqual([frame.statusCode, frame.headers["content-type"], frame.headers["cache-control"], frame.headers["x-content-type-options"], frame.headers["content-security-policy"], isJpeg(frame.rawPayload)], [200, "image/jpeg", lapseFrameCaching, "nosniff", "default-src 'none'; sandbox", true], String(layer));
    assert.equal(frame.headers.etag, lapseFrameTag(id, layer));
  }
  assert.deepEqual((await app.inject({ url: "/printer/lapse", cookies: phone })).json().lapse, lapse, "the last print's is the one the wall plays");
  assert.doesNotMatch(lapseFrameCaching, /max-age|public/, "a browser asks the hub again before every use of a picture it kept");
  const held = { "if-none-match": lapseFrameTag(id, lapse.frames[0]) };
  const again = await app.inject({ url: `/printer/lapses/${id}/frames/${lapse.frames[0]}`, cookies: phone, headers: held });
  assert.deepEqual([again.statusCode, again.rawPayload.length, again.headers["cache-control"]], [304, 0, lapseFrameCaching]);
  assert.equal((await app.inject({ url: `/printer/lapses/${id}/frames/999`, cookies: phone, headers: { "if-none-match": lapseFrameTag(id, 999) } })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  const guest = await app.inject({ url: `/printer/lapses/${id}/frames/${lapse.frames[0]}`, cookies: phone, headers: held });
  assert.deepEqual([guest.statusCode, guest.json()], [409, printerGuest], "a picture the browser kept is refused, not confirmed, once a guest is in");
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "normal", by: "phone" } })).statusCode, 200);
  for (const url of [`/printer/lapses/${id}/frames/999`, `/printer/lapses/${id}/frames/x`, `/printer/lapses/${id}/frames/1234567`, `/printer/lapses/..%2F..%2Fpin/frames/1`]) assert.deepEqual([(await app.inject({ url, cookies: phone })).statusCode, (await app.inject({ url, cookies: phone })).json()], [404, noLapseFrame], url);
  for (const url of [`/printer/lapses/${someId}`, "/printer/lapses/nope"]) assert.deepEqual([(await app.inject({ url, cookies: phone })).statusCode, (await app.inject({ url, cookies: phone })).json()], [404, noLapse], url);
  await app.close();
});

test("a print the camera never showed has no timelapse, and keeping one adds no running time to the camera", async () => {
  const { app, rig, dir } = await hubWith();
  const id = await printOn(rig, "no-video", 3, false);
  assert.deepEqual(await readdir(join(dir, "printer", lapseFolder)).catch(() => []), []);
  assert.deepEqual((await app.inject({ url: `/printer/lapses/${id}`, cookies: phone })).json(), noLapse);
  const opens = rig.parts.camera?.counts().opens;
  for (let turns = 0; turns < 25; turns++) {
    await app.inject({ url: "/printer/lapse", cookies: phone });
    await app.inject({ url: `/printer/lapses/${id}/frames/1`, headers: wall });
    await rig.tick(1000);
  }
  assert.deepEqual([rig.standIn.cameraWatchers(), rig.parts.camera?.counts().opens, rig.parts.camera?.view().state], [0, opens, "idle"], "reading a timelapse is not looking at the camera");
  for (const file of ["timelapse.ts", "lapse-routes.ts"]) assert.doesNotMatch(await readFile(new URL(`../../../src/modules/printer/${file}`, import.meta.url), "utf8"), /watched\(|openCamera|openPinned|cameraFrame/, file);
  await app.close();
});

test("the wall's token reads only the last print's timelapse; Jarvis's token, the hub's token and no token read none of it", async () => {
  const { app, rig } = await hubWith();
  const older = await printOn(rig, "older", 3);
  const newer = await printOn(rig, "newer", 3);
  assert.notEqual(older, newer);
  const shown = (await app.inject({ url: "/printer/lapse", headers: wall })).json().lapse as { id: string; frames: number[] };
  assert.equal(shown.id, newer);
  assert.equal((await app.inject({ url: `/printer/lapses/${newer}/frames/${shown.frames[0]}`, headers: wall })).statusCode, 200);
  const old = (await app.inject({ url: `/printer/lapses/${older}`, cookies: phone })).json().lapse as { frames: number[] };
  const refused = await app.inject({ url: `/printer/lapses/${older}/frames/${old.frames[0]}`, headers: wall });
  assert.deepEqual([refused.statusCode, refused.json()], [403, lapseWallOnly]);
  assert.equal((await app.inject({ url: `/printer/lapses/${older}/frames/${old.frames[0]}`, cookies: phone })).statusCode, 200);
  assert.equal((await app.inject({ url: `/printer/lapses/${newer}`, headers: wall })).statusCode, 401, "the list of any one print isn't the wall's");
  for (const url of ["/printer/lapse", `/printer/lapses/${newer}`, `/printer/lapses/${newer}/frames/${shown.frames[0]}`]) {
    for (const headers of [hub, jarvis]) assert.deepEqual([(await app.inject({ url, headers })).statusCode, (await app.inject({ url, headers })).json()], [403, cameraCallers], url);
    assert.equal((await app.inject({ url })).statusCode, 401, url);
  }
  await app.close();
});

test("the wall's timelapse page gives the last print's pictures by layer with its name and when it ended, and nothing at all to a guest", async () => {
  const { app, rig } = await hubWith();
  const open = async () => {
    await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "timelapse", by: "words" } });
    return (await app.inject({ url: "/wall/pages/timelapse", headers: wall })).json().details;
  };
  assert.deepEqual(await open(), { kind: "timelapse", guest: false, id: null, frames: [], fps: lapseFps, name: null, word: "", endedClock: null });
  const id = await printOn(rig, "hallway-hook", 3);
  const page = await open();
  assert.deepEqual([page.kind, page.guest, page.id, page.fps, page.name, page.word, page.endedClock, page.frames.length >= 2], ["timelapse", false, id, lapseFps, "hallway-hook", "Finished", "10:00", true]);
  assert.deepEqual(Object.keys(page).sort(), ["endedClock", "fps", "frames", "guest", "id", "kind", "name", "word"]);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  for (const url of ["/printer/lapse", `/printer/lapses/${id}`, `/printer/lapses/${id}/frames/${page.frames[0]}`]) for (const who of [{ cookies: phone }, ...(url === `/printer/lapses/${id}` ? [] : [{ headers: wall }])]) assert.deepEqual([(await app.inject({ url, ...who })).statusCode, (await app.inject({ url, ...who })).json()], [409, printerGuest], url);
  assert.notEqual((await app.inject({ url: "/wall/pages/timelapse", headers: wall })).json().details?.id, id, "the page is a private one, so a guest's wall gets none of it");
  await app.close();
});

test("locked down, every timelapse read answers 423 for the phone and the wall", async () => {
  const state = { locked: false };
  const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const { app, rig } = await hubWith({ lockdown });
  const id = await printOn(rig, "hook", 3);
  const frames = ((await app.inject({ url: "/printer/lapse", cookies: phone })).json().lapse as { frames: number[] }).frames;
  state.locked = true;
  for (const url of ["/printer/lapse", `/printer/lapses/${id}`, `/printer/lapses/${id}/frames/${frames[0]}`]) {
    assert.deepEqual([(await app.inject({ url, cookies: phone })).statusCode, (await app.inject({ url, cookies: phone })).json()], [423, printerLocked], url);
    if (url !== `/printer/lapses/${id}`) assert.equal((await app.inject({ url, headers: wall })).statusCode, 423, url);
  }
  await app.close();
});

test("timelapses are their own row on the privacy page, forgotten there, and forgetting past prints forgets theirs too", async () => {
  const { app, rig, dir } = await hubWith();
  const id = await printOn(rig, "hook", 3);
  const row = (await app.inject({ url: "/privacy", cookies: phone })).json().stores.find((one: { id: string }) => one.id === "print-lapses");
  assert.deepEqual([row?.title, row?.items, row?.unit, row?.place, row?.bytes > 0], ["Print timelapses", 1, "timelapses", "disk", true]);
  assert.match(row?.holds ?? "", /your room/);
  assert.equal(await printLapsesStore(rig.parts.lapses).forget?.(new Date()), "forgot");
  assert.deepEqual(await readdir(join(dir, "printer", lapseFolder)), []);
  assert.deepEqual((await app.inject({ url: `/printer/lapses/${id}`, cookies: phone })).json(), noLapse);
  const again = await printOn(rig, "hook-two", 3);
  assert.ok((await readdir(join(dir, "printer", lapseFolder))).length >= 2);
  const stores = (await app.inject({ url: "/privacy", cookies: phone })).json().stores as { id: string }[];
  assert.ok(stores.some((one) => one.id === "past-prints"));
  assert.equal(await pastPrintsStore(rig.parts.prints, rig.parts.printsFile, () => rig.parts.lapses.tidy(new Set())).forget?.(new Date()), "forgot");
  assert.deepEqual(await readdir(join(dir, "printer", lapseFolder)), []);
  assert.deepEqual(await rig.parts.lapses.frames(again), []);
  await app.close();
});
