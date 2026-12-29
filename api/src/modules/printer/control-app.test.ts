import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { testPhone, testSessions } from "../auth/test-phone.js";
import { readConfig } from "../../config.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { alreadyPaused, fileNameHeader, forPhoneOrJarvis, lightShape, noSuchFile, noSuchPicture, nothingPrinting, nothingRefused, notPaused, speedShape, startShape, yesShape } from "./control-routes.js";
import { needsDeveloper } from "./mode.js";
import { mostFileBytes } from "./prints.js";
import { printerFromPhone, printerGuest, printerLocked, printerOff } from "./routes.js";
import { lines as slicedLines } from "./sliced.js";
import { lines as startLines, notYourUpload, question } from "./start.js";
import { slicedOf } from "./test-files.js";
import { liveRig, rigCode, rigEnv, rigHost, rigSerial, worked, type PrinterRig } from "./test-rig.js";
import type { StandInMode } from "./stand-in.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { cookie: `wall_token=${fewest.WALL_TOKEN}` };
const phone = testPhone;
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const binary = { "content-type": "application/octet-stream" };

async function hubWith(mode: StandInMode = "developer", more: { env?: Record<string, string>; lockdown?: Lockdown } = {}) {
  const rig = await liveRig(mode, { dir: await mkdtemp(join(tmpdir(), "control-app-")) });
  const config = readConfig({ ...fewest, ...rigEnv, PRIVACY: "on", ...more.env, ...(more.lockdown === undefined ? {} : { LOCKDOWN: "on" }) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date("2026-12-30T10:00:00.000Z"));
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, printer: rig.parts, ...(more.lockdown === undefined ? {} : { lockdown: more.lockdown }) });
  const tap = (url: string, payload: unknown = {}) => app.inject({ method: "POST", url, headers: own, cookies: phone, payload: payload as object });
  const upload = (bytes: Buffer, name = "Hallway hook.gcode.3mf") => app.inject({ method: "POST", url: "/printer/files", headers: { ...own, ...binary, [fileNameHeader]: encodeURIComponent(name) }, cookies: phone, payload: bytes });
  return { app, rig, tap, upload };
}

async function settled<T>(rig: PrinterRig, work: Promise<T>): Promise<T> {
  return worked(rig, work);
}

const postRoutes = ["/printer/light", "/printer/pause", "/printer/stop", "/printer/resume", "/printer/speed", "/printer/again", "/printer/files", "/printer/start/ask", "/printer/start"] as const;
const alwaysForPhone: readonly string[] = ["/printer/pause", "/printer/stop"];

test("in Developer Mode the phone switches the light, changes the speed, pauses, resumes and stops, and each is recorded as working", async () => {
  const { app, rig, tap } = await hubWith();
  const lightOff = await settled(rig, tap("/printer/light", { on: false }));
  assert.equal(lightOff.statusCode, 200, lightOff.body);
  assert.deepEqual([lightOff.json().sent, lightOff.json().sure, lightOff.json().card.printer.light], [true, true, "off"]);
  assert.deepEqual([(await tap("/printer/pause")).json(), (await tap("/printer/stop")).json(), (await tap("/printer/resume")).json(), (await tap("/printer/speed", { speed: "silent" })).json()], [nothingPrinting, nothingPrinting, notPaused, nothingPrinting], "nothing is sent to an idle printer");
  rig.standIn.startPrint("benchy", "finish", 10);
  for (let steps = 0; steps < 7; steps++) rig.standIn.step();
  await rig.tick(1000);
  assert.deepEqual([(await tap("/printer/resume")).json(), (await tap("/printer/speed", { speed: "warp" })).json(), (await tap("/printer/speed", {})).json(), (await tap("/printer/light", { on: "yes" })).json(), (await tap("/printer/light", { on: true, extra: 1 })).json()], [notPaused, speedShape, speedShape, lightShape, lightShape]);
  assert.equal((await settled(rig, tap("/printer/speed", { speed: "silent" }))).json().card.printer.speed, "silent");
  assert.equal((await settled(rig, tap("/printer/pause"))).json().card.printer.state, "paused");
  assert.deepEqual((await tap("/printer/pause")).json(), alreadyPaused);
  assert.equal((await settled(rig, tap("/printer/resume"))).json().card.printer.state, "printing");
  const stopped = await settled(rig, tap("/printer/stop"));
  assert.deepEqual([stopped.json().card.printer.state, stopped.json().card.printer.word, stopped.json().card.printer.tone], ["failed", "Stopped", "quiet"]);
  const can = (await app.inject({ url: "/printer", cookies: phone })).json().can;
  assert.deepEqual([can.light.state, can.control.state, can.speed.state], ["works", "works", "works"]);
  assert.deepEqual(rig.standIn.seen().commands.filter((one) => ["pause", "resume", "stop", "print_speed"].includes(one)), ["print_speed", "pause", "resume", "stop"]);
  await app.close();
});

test("bound to the cloud the light works and pause is refused with the reason: resume isn't sent again after that, but a pause or a stop always is, with the printer's own answer", async () => {
  const { app, rig, tap } = await hubWith("cloud");
  rig.standIn.startPrint("benchy", "finish", 10);
  for (let steps = 0; steps < 7; steps++) rig.standIn.step();
  await rig.tick(1000);
  assert.equal((await settled(rig, tap("/printer/light", { on: false }))).statusCode, 200);
  const refused = await settled(rig, tap("/printer/pause"));
  assert.deepEqual([refused.statusCode, refused.json()], [409, { error: needsDeveloper, why: "refused" }]);
  const sentBefore = rig.standIn.seen().commands.length;
  assert.equal((await tap("/printer/resume")).statusCode, 409);
  assert.equal(rig.standIn.seen().commands.length, sentBefore);
  for (const url of ["/printer/pause", "/printer/stop"]) {
    const sent = await settled(rig, tap(url));
    assert.deepEqual([sent.statusCode, sent.json()], [409, { error: needsDeveloper, why: "refused" }], url);
  }
  assert.deepEqual(rig.standIn.seen().commands.slice(sentBefore), ["pause", "stop"], "each reached the printer, which answered for itself");
  const card = (await app.inject({ url: "/printer", cookies: phone })).json();
  assert.deepEqual([card.can.control, card.can.light.state, card.can.speed.state, card.printer.state], [{ state: "refused", why: needsDeveloper }, "works", "unknown", "printing"]);
  const again = await tap("/printer/again");
  assert.deepEqual([again.statusCode, again.json().card.can.control, again.json().card.can.light.state], [200, { state: "unknown", why: null }, "works"], again.body);
  assert.deepEqual([(await tap("/printer/again")).statusCode, (await tap("/printer/again")).json()], [409, nothingRefused]);
  const stopAgain = await settled(rig, tap("/printer/stop"));
  assert.deepEqual([stopAgain.statusCode, stopAgain.json(), rig.standIn.seen().commands.length], [409, { error: needsDeveloper, why: "refused" }, sentBefore + 3], "Try again lets the next tap reach the printer, which may still say no");
  await app.close();
});

test("who may do what: the light, pause and stop also take the hub's and Jarvis's tokens; resume, speed, files and starting take only the phone's own login from the hub's own page", async () => {
  const { app, rig } = await hubWith();
  rig.standIn.startPrint("benchy", "finish", 10);
  for (let steps = 0; steps < 7; steps++) rig.standIn.step();
  await rig.tick(1000);
  const elsewhere = { origin: "https://evil.example", "sec-fetch-site": "cross-site" };
  for (const url of postRoutes) {
    const voice = ["/printer/light", "/printer/pause", "/printer/stop"].includes(url);
    const payload = url === "/printer/light" ? { on: true } : {};
    assert.equal((await app.inject({ method: "POST", url, payload })).statusCode, 401, `${url} with nothing`);
    assert.equal((await app.inject({ method: "POST", url, headers: wall, payload })).statusCode, 401, `${url} with the wall's token`);
    for (const [name, who] of [["the phone from another site", { cookies: phone, headers: elsewhere }], ["the phone with no origin", { cookies: phone }]] as const) {
      const reply = await app.inject({ method: "POST", url, payload, ...who });
      assert.deepEqual([reply.statusCode, reply.json()], [403, voice ? forPhoneOrJarvis : printerFromPhone], `${url} by ${name}`);
    }
    for (const [name, headers] of [["the hub's token", hub], ["Jarvis's token", jarvis]] as const) {
      const sent = app.inject({ method: "POST", url, headers: { ...headers, ...own }, payload });
      const reply = await settled(rig, sent);
      if (voice) assert.notEqual(reply.statusCode, 403, `${url} by ${name}: ${reply.body}`);
      else assert.deepEqual([reply.statusCode, reply.json()], [403, printerFromPhone], `${url} by ${name}`);
    }
  }
  assert.deepEqual(rig.standIn.seen().commands.filter((one) => ["resume", "print_speed", "project_file"].includes(one)), [], "nothing Jarvis or a token sent could resume, change the speed or start");
  for (const url of postRoutes) {
    const reply = await app.inject({ method: "POST", url, headers: own, cookies: { hub_token: fewest.API_TOKEN }, payload: url === "/printer/light" ? { on: true } : {} });
    assert.equal(reply.statusCode, 401, `${url} with the hub's token in a cookie, dressed as the phone`);
  }
  assert.deepEqual(rig.standIn.seen().commands.filter((one) => ["resume", "print_speed", "project_file"].includes(one)), []);
  const removed = await app.inject({ method: "DELETE", url: "/printer/files/00000000", headers: { ...hub, ...own } });
  assert.deepEqual([removed.statusCode, removed.json()], [403, printerFromPhone]);
  await app.close();
});

test("a sliced file is uploaded from the phone, listed with its plates and pictures, and one that can't be printed is refused in plain words and not kept", async () => {
  const { app, rig, upload } = await hubWith();
  const padding = { name: "3D/Objects/object_1.model", data: randomBytes(1_600_000), stored: true };
  const sent = await upload(slicedOf([{ plate: 1 }, { plate: 2, picture: null }], [padding]), "Hallway hook (v2).gcode.3mf");
  assert.equal(sent.statusCode, 201, sent.body);
  const file = sent.json().file;
  assert.deepEqual([file.title, file.plates.length, file.plates[0].minutes, file.plates[0].picture, file.plates[1].picture, "sendAs" in file, file.bytes > 1_600_000], ["Hallway hook (v2)", 2, 91, true, false, false, true]);
  for (const who of [{ cookies: phone }, { headers: hub }, { headers: jarvis }]) {
    const listed = await app.inject({ url: "/printer/files", ...who });
    assert.deepEqual([listed.statusCode, listed.json().files.map((one: { id: string }) => one.id), listed.json().most.fileBytes], [200, [file.id], mostFileBytes]);
  }
  assert.equal((await app.inject({ url: "/printer/files", headers: wall })).statusCode, 401);
  const picture = await app.inject({ url: `/printer/files/${file.id}/plates/1`, cookies: phone });
  assert.deepEqual([picture.statusCode, picture.headers["content-type"], picture.headers["x-content-type-options"], picture.headers["content-security-policy"], picture.rawPayload.subarray(1, 4).toString("latin1")], [200, "image/png", "nosniff", "default-src 'none'; sandbox", "PNG"]);
  for (const url of [`/printer/files/${file.id}/plates/2`, `/printer/files/${file.id}/plates/x`, `/printer/files/${file.id}/plates/99`, "/printer/files/..pin/plates/1", "/printer/files/ffffffff/plates/1"]) assert.deepEqual([(await app.inject({ url, cookies: phone })).statusCode, (await app.inject({ url, cookies: phone })).json()], [404, noSuchPicture], url);
  for (const [bytes, line] of [[slicedOf([{ plate: 1, model: "C11" }]), slicedLines["other printer"]], [slicedOf([{ plate: 1, gcode: null }]), slicedLines["not sliced"]], [Buffer.from("solid x\nendsolid\n"), slicedLines["not a zip"]]] as const) {
    const refused = await upload(bytes);
    assert.deepEqual([refused.statusCode, refused.json()], [422, { error: line }]);
  }
  assert.equal((await app.inject({ method: "POST", url: "/printer/files", headers: own, cookies: phone, payload: { file: "x" } })).statusCode, 415, "only a file's bytes");
  assert.equal((await rig.parts.files.list()).length, 1, "nothing refused was kept");
  const privacy = (await app.inject({ url: "/privacy", cookies: phone })).json().stores.find((row: { id: string }) => row.id === "print-files");
  assert.deepEqual([privacy?.title, privacy?.items, privacy?.unit], ["Sliced files for the printer", 1, "files"]);
  const gone = await app.inject({ method: "DELETE", url: `/printer/files/${file.id}`, headers: own, cookies: phone });
  assert.deepEqual([gone.statusCode, gone.json(), (await app.inject({ method: "DELETE", url: `/printer/files/${file.id}`, headers: own, cookies: phone })).json()], [200, { removed: true }, noSuchFile]);
  await app.close();
});

test("starting a print from the phone: pick the plate, the hub asks whether the plate is clear, and only that yes sends the file and starts it; the wall then has the plate's picture", async () => {
  const { app, rig, tap, upload } = await hubWith();
  const file = (await upload(slicedOf([{ plate: 1 }, { plate: 2 }]))).json().file;
  assert.deepEqual([(await tap("/printer/start/ask", { file: file.id })).json(), (await tap("/printer/start/ask", { file: file.id, plate: 1, now: true })).json(), (await tap("/printer/start", {})).json(), (await tap("/printer/start", { challenge: 5 })).json()], [{ error: startLines.shape }, startShape, yesShape, yesShape]);
  const single = await tap("/printer/start", { file: file.id, plate: 1 });
  assert.deepEqual([single.statusCode, single.json()], [400, yesShape], "one request naming a file can't start anything");
  const asked = await tap("/printer/start/ask", { file: file.id, plate: 2 });
  assert.equal(asked.statusCode, 200, asked.body);
  assert.deepEqual([asked.json().question, asked.json().file, asked.json().plate, asked.json().filament, asked.json().challenge.length, asked.headers["cache-control"]], [question, "Hallway hook", 2, "PLA from AMS slot 1", 32, "no-store"]);
  assert.equal(rig.ftps.calls.length, 0);
  assert.deepEqual((await tap("/printer/start", { challenge: "f".repeat(32) })).json(), { error: startLines.wrongYes });
  const started = await settled(rig, tap("/printer/start", { challenge: asked.json().challenge }));
  assert.deepEqual([started.statusCode, started.json()], [200, { started: true, file: "Hallway hook", plate: 2 }]);
  assert.deepEqual((await tap("/printer/start", { challenge: asked.json().challenge })).json(), { error: startLines.wrongYes }, "the same yes never starts a second print");
  await rig.tick(1000);
  const sentConfig = rig.ftps.calls[0];
  assert.deepEqual(sentConfig.args, ["-q", "--config", "-"]);
  assert.ok(!sentConfig.args.join(" ").includes(rigCode) && sentConfig.input.includes(`upload-file = "${rig.parts.files.path(file.id)}"`));
  const card = (await app.inject({ url: "/printer", cookies: phone })).json();
  assert.deepEqual([card.printer.state, card.printer.name, card.plate, card.can.start.state], ["preparing", "Hallway_hook", `${file.id}02`, "works"]);
  for (const who of [{ cookies: phone }, { headers: wall }, { headers: jarvis }]) {
    const plate = await app.inject({ url: "/printer/plate", ...who });
    assert.deepEqual([plate.statusCode, plate.headers["content-type"], plate.headers["printer-plate"]], [200, "image/png", `${file.id}02`]);
  }
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "printer", by: "words" } })).statusCode, 200);
  assert.equal((await app.inject({ url: "/wall/pages/printer", headers: wall })).json().details.plate, `${file.id}02`);
  const busy = await tap("/printer/start/ask", { file: file.id, plate: 1 });
  assert.deepEqual([busy.statusCode, busy.json()], [409, { error: startLines.busy }]);
  assert.equal((await rig.parts.files.list()).length, 1);
  for (const secret of [rigHost, rigSerial, rigCode]) assert.ok(!JSON.stringify([asked.json(), started.json(), card, rig.logs]).includes(secret));
  await app.close();
});

test("in guest mode nothing but the phone's Pause and Stop is changed, sent or shown; locked down every other route is a 423; switched off every route is a 404", async () => {
  const { app, rig, tap, upload } = await hubWith();
  const file = (await upload(slicedOf())).json().file;
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  const before = rig.standIn.seen().commands.length;
  for (const url of postRoutes.filter((one) => !alwaysForPhone.includes(one))) {
    const reply = url === "/printer/files" ? await upload(slicedOf()) : await tap(url, url === "/printer/light" ? { on: false } : {});
    assert.deepEqual([reply.statusCode, reply.json()], [409, printerGuest], url);
  }
  assert.deepEqual([(await app.inject({ url: "/printer/files", cookies: phone })).json().files, (await app.inject({ url: "/printer/files", cookies: phone })).json().guest, (await app.inject({ url: `/printer/files/${file.id}/plates/1`, cookies: phone })).statusCode, (await app.inject({ method: "DELETE", url: `/printer/files/${file.id}`, headers: own, cookies: phone })).statusCode], [[], true, 409, 409]);
  assert.deepEqual([rig.standIn.seen().commands.length, (await rig.parts.files.list()).length], [before, 1]);
  await app.close();

  const state = { locked: true };
  const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const locked = await hubWith("developer", { lockdown });
  for (const url of postRoutes.filter((one) => !alwaysForPhone.includes(one))) {
    const reply = url === "/printer/files" ? await locked.upload(slicedOf()) : await locked.tap(url, url === "/printer/light" ? { on: false } : {});
    assert.deepEqual([reply.statusCode, reply.json()], [423, printerLocked], url);
  }
  assert.deepEqual([(await locked.app.inject({ url: "/printer/files", cookies: phone })).statusCode, (await locked.app.inject({ url: "/printer/plate", headers: wall })).statusCode, (await locked.rig.parts.files.list()).length], [423, 423, 0]);
  await locked.app.close();

  const off = await buildApp({ logger: false, loginSessions: testSessions(), config: readConfig(fewest) });
  for (const url of postRoutes) {
    const reply = await off.inject({ method: "POST", url, headers: url === "/printer/files" ? { ...own, ...binary } : own, cookies: phone, payload: url === "/printer/files" ? slicedOf() : {} });
    assert.deepEqual([reply.statusCode, reply.json()], [404, printerOff], url);
  }
  assert.deepEqual([(await off.inject({ url: "/printer/files", cookies: phone })).json(), (await off.inject({ url: "/printer/files/00000000/plates/1", cookies: phone })).json(), (await off.inject({ url: "/printer/plate", headers: wall })).json()], [printerOff, printerOff, printerOff]);
  await off.close();
});

test("the API's image has curl, added in the stage that runs, and nothing else changed there", async () => {
  const dockerfile = await readFile(new URL("../../../../api/Dockerfile", import.meta.url), "utf8");
  const final = dockerfile.slice(dockerfile.lastIndexOf("\nFROM "));
  assert.match(final, /\nRUN apk add --no-cache curl\n/);
  assert.equal(dockerfile.match(/apk add/g)?.length, 1);
  assert.match(final, /\nUSER node\nCMD \["node", "--max-semi-space-size=8", "dist\/server\.js"\]$/);
});

test("the phone's own Pause and Stop work in guest mode and in a lockdown, telling nothing of the print; the hub's token, Jarvis's, the wall's and another site are still refused", async () => {
  for (const how of ["guest", "locked"] as const) {
    const state = { locked: false };
    const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
    const { app, rig, tap } = await hubWith("developer", { lockdown });
    rig.standIn.startPrint("secret-print", "finish", 10);
    for (let steps = 0; steps < 7; steps++) rig.standIn.step();
    await rig.tick(1000);
    if (how === "guest") assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
    else {
      state.locked = true;
      rig.facts.shut = true;
    }
    await rig.run(5000);
    const refused = how === "guest" ? [409, printerGuest] : [423, printerLocked];
    const before = rig.standIn.seen().commands.length;
    for (const url of alwaysForPhone) {
      for (const headers of [hub, jarvis, { ...jarvis, ...own }]) {
        const reply = await app.inject({ method: "POST", url, headers, payload: {} });
        assert.deepEqual([reply.statusCode, reply.json()], refused, `${how} ${url}`);
      }
      assert.equal((await app.inject({ method: "POST", url, headers: wall, payload: {} })).statusCode, 401);
      assert.deepEqual((await app.inject({ method: "POST", url, headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" }, cookies: phone, payload: {} })).json(), forPhoneOrJarvis);
    }
    for (const [url, payload] of [["/printer/resume", {}], ["/printer/speed", { speed: "sport" }], ["/printer/light", { on: true }]] as const) assert.deepEqual([(await tap(url, payload)).statusCode, (await tap(url, payload)).json()], refused, `${how} ${url}`);
    assert.equal(rig.standIn.seen().commands.length, before);
    const paused = await settled(rig, tap("/printer/pause"));
    assert.deepEqual([paused.statusCode, paused.json(), rig.standIn.report().gcode_state], [200, { sent: true, sure: true, card: null }, "PAUSE"], how);
    const stopped = await settled(rig, tap("/printer/stop"));
    assert.deepEqual([stopped.statusCode, stopped.json(), rig.standIn.report().gcode_state], [200, { sent: true, sure: true, card: null }, "FAILED"], how);
    assert.deepEqual(rig.standIn.seen().commands.slice(before), ["pause", "stop"]);
    assert.ok(![paused.body, stopped.body].join("").includes("secret-print"));
    assert.equal((await app.inject({ url: "/printer", cookies: phone })).body.includes("secret-print"), false);
    await app.close();
  }
});

test("just after a reconnect, with the printer's state not heard again yet, a stop is sent rather than turned away as nothing printing", async () => {
  const { app, rig, tap } = await hubWith();
  assert.deepEqual((await tap("/printer/stop")).json(), nothingPrinting);
  rig.standIn.dropAll();
  rig.standIn.startPrint("benchy", "finish", 10);
  await rig.run(4000);
  assert.deepEqual([rig.parts.link?.view().live, rig.parts.link?.view().printer?.state, rig.parts.link?.knowsState()], [true, "idle", false]);
  const stopped = await settled(rig, tap("/printer/stop"));
  assert.deepEqual([stopped.statusCode, rig.standIn.report().gcode_state], [200, "FAILED"]);
  await app.close();
});

test("a file sent from the Printer card counts as his own upload; one handed over by the models library or a share is asked about on the way to starting it", async () => {
  const { app, rig, tap, upload } = await hubWith();
  const mine = (await upload(slicedOf())).json().file;
  assert.equal((await tap("/printer/start/ask", { file: mine.id, plate: 1 })).json().check, null);
  const handed = await rig.parts.receiveSliced(slicedOf(), "Hallway hook");
  assert.ok(handed.ok);
  assert.equal((await tap("/printer/start/ask", { file: handed.file.id, plate: 1 })).json().check, notYourUpload);
  assert.equal(notYourUpload, "This file didn't come from your own upload, so check it's one you sliced.");
  await app.close();
});
