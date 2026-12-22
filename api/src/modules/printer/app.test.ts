import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { hubSettings } from "../settings/registry.js";
import { featuresShown } from "../system/shown.js";
import { privateInGuest } from "../wall/routes.js";
import { noPlate, nothingToTrust, printerCallers, printerFromPhone, printerGuest, printerLocked, printerOff, trustNotKept } from "./routes.js";
import { forms, hidden } from "./settings.js";
import { liveRig, printerRig, rigCode, rigEnv, rigHost, rigSerial, type PrinterRig } from "./test-rig.js";
import { certificateChanged } from "./tls.js";
import { lines } from "./view.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { cookie: `wall_token=${fewest.WALL_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };

async function appWith(env: Record<string, string>, rig?: PrinterRig, lockdown?: Lockdown) {
  const config = readConfig({ ...fewest, ...env, ...(lockdown === undefined ? {} : { LOCKDOWN: "on" }) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date("2026-12-30T10:00:00.000Z"));
  const app = await buildApp({ logger: false, config, modes, ...(rig === undefined ? {} : { printer: rig.parts }), ...(lockdown === undefined ? {} : { lockdown }) });
  return { app, config };
}

test("PRINTER is one switch, off unless set, a desk setting in the house group; its three settings are named when missing and refused in words that never hold the value", () => {
  assert.ok(!("printer" in readConfig(fewest)));
  assert.ok(!("printer" in readConfig({ ...fewest, PRINTER: "off", PRINTER_HOST: "nonsense" })), "nothing is read while it's off");
  const waiting = readConfig({ ...fewest, PRINTER: "on" }).printer;
  assert.deepEqual([waiting?.on, waiting?.settings, waiting?.waiting], [true, null, ["PRINTER_HOST", "PRINTER_SERIAL", "PRINTER_ACCESS_CODE"]], "on without its settings starts, and says what it's waiting for");
  const ready = readConfig({ ...fewest, ...rigEnv });
  assert.deepEqual([ready.printer?.waiting, JSON.stringify(ready.printer), String(ready.printer?.settings)], [[], `{"on":true,"settings":"${hidden}","waiting":[]}`, hidden]);
  assert.ok(ready.wall.privatePages.includes("printer") && !readConfig(fewest).wall.privatePages.includes("printer"));
  for (const [name, bad] of [["PRINTER_HOST", "8.8.8.8"], ["PRINTER_HOST", "printer.local"], ["PRINTER_SERIAL", "short"], ["PRINTER_ACCESS_CODE", "tooLong123"]] as const) {
    assert.throws(() => readConfig({ ...fewest, ...rigEnv, [name]: bad }), (error: Error) => error.message === `Settings in api/.env with a value that isn't allowed: ${forms[name]}` && !error.message.includes(bad), name);
  }
  assert.throws(() => readConfig({ ...fewest, PRINTER: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: PRINTER (off or on)" });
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
  assert.deepEqual([listed?.title, listed?.say, listed?.private], ["The 3D printer", ["show me the printer", "show me the print", "show me my printer", "put the printer on the wall"], true]);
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

test("locked down, every printer route answers 423 and the line to the printer is closed", async () => {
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
  assert.deepEqual([rig.parts.watch.facts().link?.phase, rig.standIn.seen().subscribers], ["shut", 1]);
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
