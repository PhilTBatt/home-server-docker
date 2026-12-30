import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import tls from "node:tls";
import { buildApp } from "../../app.js";
import { testPhone, testSessions } from "../auth/test-phone.js";
import { readConfig } from "../../config.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { hubSettings } from "../settings/registry.js";
import { featuresShown } from "../system/shown.js";
import { privateInGuest } from "../wall/routes.js";
import { noPlate, nothingToTrust, printerCallers, printerFromPhone, printerGuest, printerLocked, printerOff, trustNotKept } from "./routes.js";
import { makeCertificate } from "./cert.js";
import { forms, hidden, readPrinterSettings } from "./settings.js";
import { createPrinterParts, pinFileName } from "./setup.js";
import { createStandIn } from "./stand-in.js";
import { liveRig, printerRig, rigCode, rigEnv, rigHost, rigSerial, rigStart, type PrinterRig } from "./test-rig.js";
import { certificateChanged, notThePrinter, notTrustedYet, readPin, trustForMs } from "./tls.js";
import { lines, printerWallPage } from "./view.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { cookie: `wall_token=${fewest.WALL_TOKEN}` };
const phone = testPhone;
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const leftOpen: (() => void)[] = [];
after(() => {
  for (const close of leftOpen) close();
});

async function appWith(env: Record<string, string>, rig?: PrinterRig, lockdown?: Lockdown) {
  const config = readConfig({ ...fewest, ...env, ...(lockdown === undefined ? {} : { LOCKDOWN: "on" }) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date("2026-12-30T10:00:00.000Z"));
  const dir = await mkdtemp(join(tmpdir(), "printer-app-"));
  leftOpen.push(() => void rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }).catch(() => undefined));
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, opensFile: join(dir, "app-opens.json"), printerDir: dir, ...(rig === undefined ? {} : { printer: rig.parts }), ...(lockdown === undefined ? {} : { lockdown }) });
  return { app, config, dir };
}

test("what the printer keeps goes in the folder the app is given, so a test never writes into the hub's own", async () => {
  const { app, dir } = await appWith({ PRINTER: "on" });
  leftOpen.push(() => void app.close());
  await app.ready();
  const upkeep = join(dir, "printer", "upkeep.json");
  const end = performance.now() + 20_000;
  while ((await stat(upkeep).catch(() => null)) === null && performance.now() < end) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok((await stat(upkeep)).isFile(), "its upkeep file is under the folder given");
});

test("PRINTER is one switch, off unless set, a desk setting in the house group; its three settings are named when missing and refused in words that never hold the value", () => {
  assert.ok(!("printer" in readConfig(fewest)));
  assert.ok(!("printer" in readConfig({ ...fewest, PRINTER: "off", PRINTER_HOST: "nonsense" })), "nothing is read while it's off");
  const waiting = readConfig({ ...fewest, PRINTER: "on" }).printer;
  assert.deepEqual([waiting?.on, waiting?.settings, waiting?.waiting], [true, null, ["PRINTER_HOST", "PRINTER_SERIAL", "PRINTER_ACCESS_CODE"]], "on without its settings starts, and says what it's waiting for");
  const ready = readConfig({ ...fewest, ...rigEnv });
  assert.deepEqual([ready.printer?.waiting, JSON.stringify(ready.printer), String(ready.printer?.settings)], [[], `{"on":true,"settings":"${hidden}","waiting":[]}`, hidden]);
  assert.ok(ready.wall.privatePages.includes("printer") && ready.wall.privatePages.includes("timelapse"));
  for (const [name, bad] of [["PRINTER_HOST", "8.8.8.8"], ["PRINTER_HOST", "printer.local"], ["PRINTER_SERIAL", "short"], ["PRINTER_ACCESS_CODE", "tooLong123"]] as const) {
    assert.throws(() => readConfig({ ...fewest, ...rigEnv, [name]: bad }), (error: Error) => error.message === `Settings in api/.env with a value that isn't allowed: ${forms[name]}` && !error.message.includes(bad), name);
  }
  assert.throws(() => readConfig({ ...fewest, PRINTER: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: PRINTER (off or on)" });
  for (const sessions of [{ LOGIN_SESSIONS: "off" }, { LOGIN_SESSIONS: "" }]) assert.throws(() => readConfig({ ...fewest, ...rigEnv, ...sessions }), { message: "Settings in api/.env with a value that isn't allowed: PRINTER (on needs LOGIN_SESSIONS=on too)" }, "without a login per device the hub's token in a cookie would pass as the phone's tap");
  assert.ok(!("printer" in readConfig({ ...fewest, LOGIN_SESSIONS: "off" })), "off, it asks for nothing");
  assert.deepEqual(hubSettings.find((one) => one.key === "PRINTER"), { key: "PRINTER", name: "the 3D printer", category: "house", phone: "desk" });
  assert.deepEqual([featuresShown(readConfig(fewest), false).printer, featuresShown(ready, false).printer], [undefined, true]);
});

test("switched off, every printer route is a plain 404 and the wall has no printer page", async () => {
  const { app } = await appWith({});
  for (const [method, url] of [["GET", "/printer"], ["GET", "/printer/plate"], ["POST", "/printer/trust"]] as const) {
    const reply = await app.inject({ method, url, headers: method === "POST" ? own : {}, cookies: phone, ...(method === "POST" ? { payload: {} } : {}) });
    assert.deepEqual([reply.statusCode, reply.json()], [404, printerOff], url);
  }
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "printer", by: "words" } })).statusCode, 404);
  assert.ok(!(await app.inject({ url: "/wall/pages", headers: hub })).json().pages.some((page: { id: string }) => page.id === "printer"));
  await app.close();
});

test("switched on with nothing set, the card says which settings it's waiting for and nothing is connected", async () => {
  const { app } = await appWith({ PRINTER: "on", PRINTER_HOST: rigHost });
  const reply = await app.inject({ url: "/printer", cookies: phone });
  assert.equal(reply.statusCode, 200, reply.body);
  assert.equal(reply.headers["cache-control"], "no-store");
  const card = reply.json();
  assert.deepEqual([card.live, card.why, card.printer, card.trust], [false, { kind: "settings", line: "Waiting for PRINTER_SERIAL, PRINTER_ACCESS_CODE in api/.env", settings: ["PRINTER_SERIAL", "PRINTER_ACCESS_CODE"] }, null, "none"]);
  assert.ok(!reply.body.includes(rigHost));
  const trust = await app.inject({ method: "POST", url: "/printer/trust", headers: own, cookies: phone, payload: {} });
  assert.deepEqual([trust.statusCode, trust.json()], [409, nothingToTrust]);
  await app.close();
});

test("the phone, the hub's token and Jarvis read the printer; the wall's token and no token don't; the wall gets its own page while it's open", async () => {
  const rig = await liveRig("cloud");
  rig.standIn.startPrint("benchy", "finish", 10);
  for (let steps = 0; steps < 7; steps++) rig.standIn.step();
  await rig.tick(1000);
  const { app } = await appWith(rigEnv, rig);
  for (const who of [{ cookies: phone }, { headers: hub }, { headers: jarvis }]) {
    const reply = await app.inject({ url: "/printer", ...who });
    assert.equal(reply.statusCode, 200, reply.body);
    const card = reply.json();
    assert.deepEqual([card.live, card.why, card.printer.word, card.printer.percent, card.printer.layer, card.printer.layers, card.printer.name, card.can.light.state, card.plate], [true, null, "Printing", 30, 3, 10, "benchy", "works", null]);
    for (const secret of [rigHost, rigSerial, rigCode]) assert.ok(!reply.body.includes(secret));
  }
  assert.deepEqual([(await app.inject({ url: "/printer", headers: wall })).statusCode, (await app.inject({ url: "/printer" })).statusCode], [401, 401]);
  const plate = await app.inject({ url: "/printer/plate", cookies: phone });
  assert.deepEqual([plate.statusCode, plate.json()], [404, noPlate]);
  const listed = (await app.inject({ url: "/wall/pages", headers: hub })).json().pages.find((page: { id: string }) => page.id === "printer");
  assert.deepEqual([listed?.title, listed?.say, listed?.private], ["The printer", ["show me the printer", "show me the print", "show me my printer", "put the printer on the wall"], true]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: jarvis, payload: { page: "printer", by: "words" } })).statusCode, 200, "Jarvis can put it up");
  const details = (await app.inject({ url: "/wall/pages/printer", headers: wall })).json().details;
  assert.deepEqual([details.kind, details.live, details.tone, details.word, details.percent, details.layer, details.layers, details.name, details.errors, details.guest], ["printer", true, "ok", "Printing", 30, 3, 10, "benchy", [], false]);
  await app.close();
});

test("in guest mode the card is blank, the plate and trusting again are refused, and the wall's page is shut", async () => {
  const rig = await liveRig("cloud");
  rig.standIn.startPrint("secret-print", "finish", 10);
  await rig.tick(1000);
  const { app } = await appWith(rigEnv, rig);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  const card = await app.inject({ url: "/printer", cookies: phone });
  assert.deepEqual([card.statusCode, card.json().guest, card.json().printer, card.json().live], [200, true, null, false]);
  assert.ok(!card.body.includes("secret-print"));
  assert.deepEqual([(await app.inject({ url: "/printer/plate", cookies: phone })).json(), (await app.inject({ method: "POST", url: "/printer/trust", headers: own, cookies: phone, payload: {} })).json()], [printerGuest, printerGuest]);
  const open = await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "printer", by: "words" } });
  assert.deepEqual([open.statusCode, open.json()], [403, privateInGuest]);
  assert.equal((await app.inject({ url: "/wall/pages/printer", headers: wall })).statusCode, 403);
  await app.close();
});

test("locked down, every read of the printer answers 423 and the hub shows and records nothing, though the line stays up for the phone's Pause and Stop", async () => {
  const rig = await liveRig("cloud");
  const state = { locked: false };
  const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const { app } = await appWith(rigEnv, rig, lockdown);
  assert.equal((await app.inject({ url: "/printer", cookies: phone })).json().live, true);
  state.locked = true;
  rig.facts.shut = true;
  await rig.tick(1000);
  for (const [method, url] of [["GET", "/printer"], ["GET", "/printer/plate"], ["POST", "/printer/trust"]] as const) {
    const reply = await app.inject({ method, url, headers: method === "POST" ? own : {}, cookies: phone, ...(method === "POST" ? { payload: {} } : {}) });
    assert.deepEqual([reply.statusCode, reply.json()], [423, printerLocked], url);
  }
  assert.deepEqual([rig.parts.link?.view().phase, rig.standIn.seen().subscribers], ["live", 1]);
  rig.standIn.startPrint("secret-print", "finish", 10);
  await rig.run(5000);
  assert.equal(rig.parts.link?.view().printer?.name, "secret-print");
  const facts = rig.parts.watch.facts();
  assert.deepEqual([facts.link?.phase, facts.link?.live, facts.link?.printer, facts.plate, facts.ended, facts.camera?.state], ["shut", false, null, null, null, "shut"]);
  assert.ok(!JSON.stringify([facts, printerWallPage(facts, false)]).includes("secret-print"), "nothing that's shown anywhere holds what the hub hears meanwhile");
  assert.deepEqual([rig.parts.prints.current(), rig.parts.camera?.counts().opens], [null, 0]);
  state.locked = false;
  rig.facts.shut = false;
  await rig.tick(1000);
  await rig.tick(1000);
  const back = (await app.inject({ url: "/printer", cookies: phone })).json();
  assert.deepEqual([back.live, back.why], [true, null]);
  await app.close();
});

test("a changed certificate is said plainly with nothing connected, and only the phone's own login from the hub's own page can trust it again", async () => {
  const rig = printerRig("cloud");
  rig.facts.fail = certificateChanged;
  await rig.tick();
  const { app } = await appWith(rigEnv, rig);
  const card = (await app.inject({ url: "/printer", cookies: phone })).json();
  assert.deepEqual([card.live, card.trust, card.why], [false, "changed", { kind: "certificate", line: lines.certificate, settings: [] }]);
  for (const who of [{ headers: { ...hub, ...own } }, { headers: { ...jarvis, ...own } }, { cookies: phone }, { cookies: phone, headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" } }, { cookies: phone, headers: { origin: "https://hub.home", "sec-fetch-site": "same-site" } }]) {
    const refused = await app.inject({ method: "POST", url: "/printer/trust", payload: {}, ...who });
    assert.deepEqual([refused.statusCode, refused.json()], [403, printerFromPhone], JSON.stringify(Object.keys(who)));
  }
  assert.equal((await app.inject({ method: "POST", url: "/printer/trust", headers: wall, payload: {} })).statusCode, 401);
  assert.equal(rig.facts.forgets, 0, "nothing refused forgot the note");
  rig.facts.forgetFails = true;
  const failed = await app.inject({ method: "POST", url: "/printer/trust", headers: own, cookies: phone, payload: {} });
  assert.deepEqual([failed.statusCode, failed.json()], [500, trustNotKept]);
  rig.facts.forgetFails = false;
  rig.facts.fail = null;
  const trusted = await app.inject({ method: "POST", url: "/printer/trust", headers: own, cookies: phone, payload: {} });
  assert.equal(trusted.statusCode, 200, trusted.body);
  assert.equal(rig.facts.forgets, 1);
  await rig.tick(1000);
  await rig.tick(1000);
  assert.equal((await app.inject({ url: "/printer", cookies: phone })).json().live, true, "it reconnects at once, not five minutes later");
  const again = await app.inject({ method: "POST", url: "/printer/trust", headers: own, cookies: phone, payload: {} });
  assert.deepEqual([again.statusCode, again.json()], [409, nothingToTrust], "a note that's fine is never forgotten");
  assert.equal(rig.facts.forgets, 1);
  await app.close();
});

test("a caller that isn't the phone, the hub or Jarvis is refused by name", async () => {
  const { printerRoutes } = await import("./routes.js");
  const { default: Fastify } = await import("fastify");
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => {
    (request as unknown as { caller: string }).caller = String(request.headers["x-caller"] ?? "none");
  });
  const rig = await liveRig("cloud");
  await app.register(printerRoutes, { prefix: "/printer", on: true, watch: rig.parts.watch, guest: () => false, locked: () => false, origins: ["https://hub.home"] });
  for (const caller of ["wall", "deckbuilder", "location", "none"]) {
    const reply = await app.inject({ url: "/printer", headers: { "x-caller": caller } });
    assert.deepEqual([reply.statusCode, reply.json()], [403, printerCallers], caller);
  }
  assert.equal((await app.inject({ url: "/printer", headers: { "x-caller": "jarvis" } })).statusCode, 200);
  await app.close();
});

async function untilTrue(rig: { tick(): Promise<void> }, check: () => boolean): Promise<void> {
  for (let tries = 0; tries < 300 && !check(); tries++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    await rig.tick();
  }
  assert.equal(check(), true);
}

async function realPrinter(serial: string, accessCode: string) {
  const standIn = createStandIn({ serial: rigSerial, accessCode, mode: "developer" });
  const made = makeCertificate(serial);
  const got: Buffer[] = [];
  const server = tls.createServer({ key: made.key, cert: made.cert }, (socket) => {
    socket.on("data", (chunk: Buffer) => void got.push(chunk));
    standIn.attach(socket);
  });
  server.on("tlsClientError", () => undefined);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  leftOpen.push(() => {
    standIn.dropAll();
    server.close();
  });
  return { got, port: (server.address() as net.AddressInfo).port, fingerprint: made.fingerprint };
}

async function partsFor(port: () => number) {
  const dir = await mkdtemp(join(tmpdir(), "printer-first-"));
  const clock = { now: rigStart };
  const read = readPrinterSettings(rigEnv);
  const parts = createPrinterParts({
    settings: { on: true, settings: read.settings, waiting: read.missing },
    shut: () => false,
    now: () => clock.now,
    dir,
    openCamera: async () => ({ ok: false, why: "no camera" }),
    connect: (options) => {
      assert.deepEqual([options.host, options.port], [rigHost, 8883]);
      return tls.connect({ host: "127.0.0.1", port: port(), rejectUnauthorized: false }) as never;
    },
  });
  leftOpen.push(() => parts.stop());
  await parts.ready();
  const rig = { parts, tick: async () => parts.tick() } as unknown as PrinterRig;
  return { rig, parts, clock, pinFile: join(dir, "printer", pinFileName) };
}

test("the first time the hub meets the printer it sends nothing, least of all the access code, until Trust this printer is tapped on the phone; the hub's and Jarvis's tokens can't tap it", async () => {
  const printer = await realPrinter(rigSerial, rigCode);
  const { rig, parts, clock, pinFile } = await partsFor(() => printer.port);
  parts.tick();
  await untilTrue(rig, () => parts.link?.view().problem === notTrustedYet);
  const { app } = await appWith(rigEnv, rig);
  const card = (await app.inject({ url: "/printer", cookies: phone })).json();
  assert.deepEqual([card.live, card.trust, card.why], [false, "first", { kind: "first", line: lines.first, settings: [] }]);
  for (let turns = 0; turns < 5; turns++) {
    clock.now += 6 * 60_000;
    parts.tick();
    await new Promise((resolve) => setTimeout(resolve, 30));
    await untilTrue(rig, () => parts.link?.view().phase === "waiting");
  }
  await untilTrue(rig, () => parts.link?.view().problem === notTrustedYet);
  assert.deepEqual([parts.link?.view().problem, printer.got.length], [notTrustedYet, 0], "tried again and again, and still not a byte sent");
  await assert.rejects(stat(pinFile));
  for (const who of [{ headers: { ...hub, ...own } }, { headers: { ...jarvis, ...own } }, { cookies: phone }]) {
    const refused = await app.inject({ method: "POST", url: "/printer/trust", payload: {}, ...who });
    assert.deepEqual([refused.statusCode, refused.json()], [403, printerFromPhone]);
  }
  clock.now += 6 * 60_000;
  parts.tick();
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(printer.got.length, 0, "a refused tap trusted nothing");
  const trusted = await app.inject({ method: "POST", url: "/printer/trust", headers: own, cookies: phone, payload: {} });
  assert.equal(trusted.statusCode, 200, trusted.body);
  await untilTrue(rig, () => parts.link?.view().live === true);
  assert.equal(readPin(await readFile(pinFile, "utf8")), printer.fingerprint);
  assert.ok(Buffer.concat(printer.got).includes(Buffer.from(rigCode)), "only now is the access code sent");
  assert.equal((await app.inject({ url: "/printer", cookies: phone })).json().trust, "new");
  assert.deepEqual((await app.inject({ method: "POST", url: "/printer/trust", headers: own, cookies: phone, payload: {} })).json(), nothingToTrust);
  await app.close();
});

test("something else answering at the printer's address is never offered to trust, the first time or after a tap that found the real one gone", async () => {
  const stranger = await realPrinter("someone-else", rigCode);
  const real = await realPrinter(rigSerial, rigCode);
  let port = stranger.port;
  const { rig, parts, clock, pinFile } = await partsFor(() => port);
  parts.tick();
  await untilTrue(rig, () => parts.link?.view().problem === notThePrinter);
  const { app } = await appWith(rigEnv, rig);
  const card = (await app.inject({ url: "/printer", cookies: phone })).json();
  assert.deepEqual([card.live, card.trust, card.why], [false, "none", { kind: "not the printer", line: lines.notThePrinter, settings: ["PRINTER_HOST", "PRINTER_SERIAL"] }]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/printer/trust", headers: own, cookies: phone, payload: {} })).json(), nothingToTrust);
  port = real.port;
  clock.now += 6 * 60_000;
  parts.tick();
  await untilTrue(rig, () => parts.link?.view().problem === notTrustedYet);
  port = stranger.port;
  assert.equal((await app.inject({ method: "POST", url: "/printer/trust", headers: own, cookies: phone, payload: {} })).statusCode, 200);
  await untilTrue(rig, () => parts.link?.view().problem === notThePrinter);
  port = real.port;
  assert.ok(trustForMs < 6 * 60_000);
  clock.now += 6 * 60_000;
  parts.tick();
  await untilTrue(rig, () => parts.link?.view().problem === notTrustedYet);
  assert.deepEqual([stranger.got.length, real.got.length], [0, 0], "the yes ran out: it isn't left lying for whatever answers later");
  await assert.rejects(stat(pinFile));
  await app.close();
});
