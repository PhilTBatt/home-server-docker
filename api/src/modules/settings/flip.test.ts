import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys, type Features } from "../../config.js";
import { choreJobFor, choresLockedWhy, createChores, pauseChoresWith } from "../chores/chores.js";
import { createModes } from "../modes/modes.js";
import { choreByPage, featureOfSwitch, flipBody, flipBodyOf, flipCallers, flipElsewhere, flipGuest, flipNotASwitch, flipNotRunning, flipOff, flipRules, fromOwnPage, hubOrigin, ownOrigins, tapFor } from "./flip.js";
import { settingsPage, type SettingRow } from "./page.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "on", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "on", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "on", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic", SETTINGS: "on", SETTINGS_FLIP: "on" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const json = { "content-type": "application/json" };
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };

afterEach(() => pauseChoresWith(undefined));

async function hubWith(env: Record<string, string> = {}) {
  const dir = await mkdtemp(join(tmpdir(), "flip-"));
  await mkdir(join(dir, "requests"));
  await mkdir(join(dir, "results"));
  const config = readConfig({ ...fewest, ...env });
  let made = 0;
  const chores = createChores({ dir, jobs: choreJobFor(config.features.sessions, config.features.switches), makeId: () => `${made++}`.padStart(16, "0") });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const app = await buildApp({ logger: false, config, chores, modes });
  const waiting = async () => (await readdir(join(dir, "requests"))).sort();
  const flip = (body: unknown, more: { headers?: Record<string, string>; cookies?: Record<string, string> } = { cookies: phone, headers: own }) => app.inject({ method: "POST", url: "/settings/flip", headers: { ...json, ...more.headers }, ...(more.cookies === undefined ? {} : { cookies: more.cookies }), payload: JSON.stringify(body) });
  return { app, dir, modes, waiting, flip };
}

test("every one of the hub's switches has a rule for the phone, so a new one can't be tapped until someone decides how", () => {
  assert.deepEqual(Object.keys(flipRules).sort(), Object.keys(switchKeys).sort());
  assert.deepEqual(Object.entries(flipRules).filter(([, rule]) => rule.way === "never").map(([feature]) => feature).sort(), ["chores", "switches"], "the two the hub couldn't switch back on");
  assert.deepEqual(Object.entries(flipRules).filter(([, rule]) => rule.way === "off-only").map(([feature]) => feature).sort(), ["sessions", "talk", "wall"], "the three that open a door are only ever closed from the phone");
  assert.deepEqual(Object.entries(flipRules).filter(([, rule]) => rule.offWarning !== undefined).map(([feature]) => feature).sort(), ["alerts", "heartbeat", "modes", "morning"]);
  for (const rule of Object.values(flipRules)) assert.ok(rule.offWarning === undefined || (rule.offWarning.length <= 160 && !/[<>]/.test(rule.offWarning)));
  assert.deepEqual(tapFor("reminders", true), { allowed: true, warning: null });
  assert.deepEqual(tapFor("alerts", true), { allowed: true, warning: null }, "the warning is only for switching it off");
  assert.deepEqual(tapFor("alerts", false), { allowed: true, warning: flipRules.alerts.offWarning });
  assert.equal(tapFor("talk", true).allowed, false);
  assert.equal(tapFor("talk", false).allowed, true);
  assert.deepEqual([tapFor("chores", false).allowed, tapFor("chores", true).allowed, tapFor("switches", false).allowed], [false, false, false]);
  assert.deepEqual([featureOfSwitch("TRAIN_ALERTS"), featureOfSwitch("LOGIN_GUARD"), featureOfSwitch("train_alerts")], ["trainAlerts", null, null]);
});

test("the body is exactly a switch's name and true or false, and a request from another site is turned away", () => {
  assert.deepEqual(flipBodyOf({ key: "REMINDERS", on: true }), { key: "REMINDERS", on: true });
  for (const bad of [null, "text", '{"key":"REMINDERS","on":true}', [], {}, { key: "REMINDERS" }, { key: "REMINDERS", on: "true" }, { key: "REMINDERS", on: 1 }, { key: "REMINDERS", on: true, also: 1 }, { key: "reminders", on: true }, { key: "../REMINDERS", on: true }, { key: ["REMINDERS"], on: true }]) assert.equal(flipBodyOf(bad), null, JSON.stringify(bad));
  const origins = ownOrigins("home-server");
  assert.deepEqual([hubOrigin, ownOrigins(undefined), origins], ["https://hub.home", ["https://hub.home"], ["https://hub.home", "https://home-server"]]);
  assert.equal(fromOwnPage({}, origins, false), true, "a script with the hub's token sends neither header");
  assert.equal(fromOwnPage({}, origins, true), false, "a browser always says where a POST came from, so the phone's login without an Origin is turned away");
  assert.equal(fromOwnPage({ "sec-fetch-site": "same-origin" }, origins, true), false);
  assert.equal(fromOwnPage({ origin: "https://hub.home", "sec-fetch-site": "same-origin" }, origins, true), true);
  assert.equal(fromOwnPage({ origin: "https://hub.home" }, origins, true), true);
  assert.equal(fromOwnPage({ origin: "https://home-server" }, origins, true), true, "the server's own short name is the hub's page too");
  assert.equal(fromOwnPage({ origin: "https://home-server" }, ownOrigins(undefined), true), false, "but only when the hub has one");
  for (const headers of [{ origin: "https://evil.example" }, { origin: "https://sandbox.home" }, { origin: "https://hub.home.evil.example" }, { origin: "https://nothub.home" }, { origin: "http://hub.home" }, { origin: "https://HUB.home" }, { origin: "https://hub.home/" }, { origin: "https://hub.home:8443" }, { origin: "https://hub.home." }, { origin: "null" }, { origin: "" }, { origin: ["https://hub.home", "https://hub.home"] }, { "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" }, { "sec-fetch-site": "none" }, { origin: "https://hub.home", "sec-fetch-site": "cross-site" }, { origin: "file://hub.home" }]) for (const browser of [true, false]) assert.equal(fromOwnPage(headers, origins, browser), false, JSON.stringify(headers));
});

test("SETTINGS_FLIP is off unless on and needs SETTINGS; off, the route is a 404, no row can be tapped and the chores route is as it was", async () => {
  assert.throws(() => readConfig({ ...fewest, SETTINGS: "off" }), /SETTINGS_FLIP \(on needs SETTINGS=on too\)/);
  assert.throws(() => readConfig({ ...fewest, SETTINGS_FLIP: "yes" }), /SETTINGS_FLIP \(off or on\)/);
  assert.equal(readConfig({ ...fewest, SETTINGS_FLIP: "off" }).settings?.flip, false);
  const { app, waiting, flip } = await hubWith({ SETTINGS_FLIP: "off" });
  const none = await flip({ key: "REMINDERS", on: true });
  assert.deepEqual([none.statusCode, none.json()], [404, flipOff]);
  const page = (await app.inject({ url: "/settings", cookies: phone })).json();
  assert.equal(page.tapping, false);
  assert.ok(page.hub.groups.flatMap((group: { rows: SettingRow[] }) => group.rows).every((row: SettingRow) => row.tap === false && row.warning === null));
  assert.deepEqual(await waiting(), []);
  const direct = await app.inject({ method: "POST", url: "/chores/switch-on-reminders", cookies: phone });
  assert.equal(direct.statusCode, 200, "with the switch off the phone's login asks for a switch chore as it always could");
  assert.deepEqual(await waiting(), ["0000000000000000.job"]);
  await app.close();
});

test("a flip is taken from the phone's login and the hub's token, never Jarvis's or the wall's, and writes exactly one chore", async () => {
  const { app, dir, waiting, flip } = await hubWith();
  assert.equal((await flip({ key: "REMINDERS", on: true }, { headers: own })).statusCode, 401);
  const walls: Record<string, string>[] = [{ wall_token: fewest.WALL_TOKEN }, { hub_token: fewest.WALL_TOKEN }];
  for (const cookies of walls) assert.equal((await flip({ key: "REMINDERS", on: true }, { cookies, headers: own })).statusCode, 401);
  assert.equal((await flip({ key: "REMINDERS", on: true }, { headers: wall })).statusCode, 401);
  const his = await flip({ key: "REMINDERS", on: true }, { headers: jarvis });
  assert.deepEqual([his.statusCode, his.json()], [403, flipCallers]);
  assert.deepEqual(await waiting(), [], "nothing was written for any of them");
  const asked = await flip({ key: "REMINDERS", on: true });
  assert.equal(asked.statusCode, 200);
  assert.deepEqual([asked.json().id, asked.json().job], ["0000000000000000", "switch-on-reminders"]);
  assert.deepEqual(await waiting(), ["0000000000000000.job"]);
  assert.equal(await readFile(join(dir, "requests", "0000000000000000.job"), "utf8"), "switch-on-reminders\n");
  const second = await flip({ key: "ALERTS", on: false }, { headers: hub });
  assert.equal(second.statusCode, 409, "one at a time: the chores' own refusal comes back in its own words");
  assert.deepEqual(second.json(), { error: "A chore is already waiting for the runner to pick it up" });
  assert.deepEqual(await waiting(), ["0000000000000000.job"]);
  await app.close();
  const token = await hubWith({ HUB_HOSTNAME: "home-server" });
  assert.equal((await token.flip({ key: "ALERTS", on: false }, { headers: hub })).json().job, "switch-off-alerts", "a script with the hub's token needs no Origin");
  await token.app.close();
  const tailnet = await hubWith({ HUB_HOSTNAME: "home-server" });
  assert.equal((await tailnet.flip({ key: "ALERTS", on: false }, { cookies: phone, headers: { origin: "https://home-server" } })).statusCode, 200, "the phone on the server's own short name is the hub's own page");
  await tailnet.app.close();
});

test("nothing is flipped in guest mode, while locked down, from another site, with a body that isn't the two fields, or for something that isn't a switch", async () => {
  const { app, modes, waiting, flip } = await hubWith();
  const elsewhere: Record<string, string>[] = [{ origin: "https://evil.example" }, { origin: "https://sandbox.home", host: "hub.home" }, { origin: "http://hub.home", host: "hub.home" }, { origin: "https://home-server" }, { origin: "https://evil.example", host: "hub.home", "x-forwarded-host": "evil.example" }, { origin: "https://evil.example", host: "evil.example" }, { ...own, "sec-fetch-site": "cross-site" }, { ...own, "sec-fetch-site": "same-site" }, {}, { "sec-fetch-site": "same-origin" }];
  for (const headers of elsewhere) {
    const reply = await flip({ key: "REMINDERS", on: true }, { cookies: phone, headers });
    assert.deepEqual([reply.statusCode, reply.json()], [403, flipElsewhere], JSON.stringify(headers));
  }
  const forged = await flip({ key: "REMINDERS", on: true }, { headers: { ...hub, origin: "https://evil.example", "x-forwarded-host": "evil.example" } });
  assert.deepEqual([forged.statusCode, forged.json()], [403, flipElsewhere], "what counts as the hub's own page is fixed, never taken from a header the asker sends");
  for (const body of [{ key: "REMINDERS" }, { key: "REMINDERS", on: "true" }, { key: "REMINDERS", on: true, also: 1 }, { key: "reminders", on: true }, "REMINDERS"]) {
    const reply = await flip(body);
    assert.deepEqual([reply.statusCode, reply.json()], [400, flipBody], JSON.stringify(body));
  }
  const asText = await app.inject({ method: "POST", url: "/settings/flip", cookies: phone, headers: { ...own, "content-type": "text/plain" }, payload: '{"key":"REMINDERS","on":true}' });
  assert.deepEqual([asText.statusCode, asText.json()], [400, flipBody], "the right words sent as plain text, which another site's form could do, aren't a body");
  assert.equal((await app.inject({ method: "POST", url: "/settings/flip", cookies: phone, headers: { "content-type": "application/x-www-form-urlencoded" }, payload: "key=REMINDERS&on=true" })).statusCode, 415);
  assert.equal((await app.inject({ method: "POST", url: "/settings/flip", cookies: phone, headers: own })).statusCode, 400);
  for (const key of ["LOGIN_GUARD", "DEALS_AI", "JARVIS_EARS", "SETTINGS_FLIP", "NOT_A_THING"]) {
    const reply = await flip({ key, on: true });
    assert.deepEqual([reply.statusCode, reply.json()], [400, flipNotASwitch], key);
  }
  pauseChoresWith(() => true);
  const locked = await flip({ key: "REMINDERS", on: true });
  assert.deepEqual([locked.statusCode, locked.json()], [409, { error: choresLockedWhy }]);
  pauseChoresWith(undefined);
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const guest = await flip({ key: "REMINDERS", on: true });
  assert.deepEqual([guest.statusCode, guest.json()], [403, flipGuest]);
  assert.deepEqual(await waiting(), [], "and not one of them wrote a chore");
  await app.close();
});

test("the two switches the hub couldn't switch back are never flipped here, the three doors only shut, and a switch already that way isn't asked for again", async () => {
  const { app, waiting, flip } = await hubWith({ TALK: "on", SESSIONS: "on" });
  for (const [key, on] of [["CHORES", false], ["CHORES", true], ["SWITCHES", false], ["SWITCHES", true]] as const) {
    const reply = await flip({ key, on });
    assert.equal(reply.statusCode, 403, `${key} ${on}`);
    assert.match(reply.json().error, new RegExp(`^${key} is only ever changed in api/\\.env`));
  }
  const again = await flip({ key: "TALK", on: true });
  assert.equal(again.statusCode, 403, "the door check comes before the already-on check, so the answer doesn't depend on its state");
  assert.match(again.json().error, /^TALK can be switched off from the phone/);
  const already = await flip({ key: "ALERTS", on: true });
  assert.deepEqual([already.statusCode, already.json()], [409, { error: "ALERTS is already on" }]);
  assert.deepEqual([(await flip({ key: "REMINDERS", on: false })).json()], [{ error: "REMINDERS is already off" }]);
  assert.deepEqual(await waiting(), []);
  const shut = await flip({ key: "TALK", on: false });
  assert.deepEqual([shut.statusCode, shut.json().job], [200, "switch-off-talk"]);
  await app.close();
  const doors = await hubWith();
  for (const key of ["SESSIONS", "TALK"]) assert.equal((await doors.flip({ key, on: true })).statusCode, 403, key);
  assert.deepEqual(await doors.waiting(), []);
  await doors.app.close();
  const stopped = await hubWith({ SWITCHES: "off" });
  const reply = await stopped.flip({ key: "REMINDERS", on: true });
  assert.deepEqual([reply.statusCode, reply.json()], [409, flipNotRunning]);
  await stopped.app.close();
});

test("with flipping from the page on, the phone's login can't go round it by asking for the switch chore itself; the hub's token and Jarvis still can, and other chores are untouched", async () => {
  const { app, waiting } = await hubWith();
  for (const job of ["switch-on-reminders", "switch-off-chores", "switch-on-talk"]) {
    const reply = await app.inject({ method: "POST", url: `/chores/${job}`, cookies: phone });
    assert.deepEqual([reply.statusCode, reply.json()], [403, choreByPage], job);
  }
  assert.deepEqual(await waiting(), []);
  assert.equal((await app.inject({ method: "POST", url: "/chores/switch-on-reminders", headers: wall })).statusCode, 401, "the wall's token never reaches a chore");
  assert.equal((await app.inject({ method: "POST", url: "/chores/switch-on-reminders", cookies: { wall_token: fewest.WALL_TOKEN } })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/chores/not-a-job", cookies: phone })).statusCode, 400);
  const his = await app.inject({ method: "POST", url: "/chores/switch-on-reminders", headers: jarvis });
  assert.equal(his.statusCode, 200, "Jarvis asks his own yes first, in his own code");
  assert.deepEqual(await waiting(), ["0000000000000000.job"]);
  await app.close();
  const other = await hubWith();
  assert.equal((await other.app.inject({ method: "POST", url: "/chores/run-tests", cookies: phone })).statusCode, 200, "a chore that isn't a switch is asked for from the phone as before");
  await other.app.close();
  const token = await hubWith();
  assert.equal((await token.app.inject({ method: "POST", url: "/chores/switch-off-chores", headers: hub })).statusCode, 200, "the hub's token keeps the reach record 0097 gave it");
  pauseChoresWith(() => true);
  const locked = await token.app.inject({ method: "POST", url: "/chores/run-tests", headers: hub });
  assert.deepEqual([locked.statusCode, locked.json()], [409, { error: choresLockedWhy }], "and a lockdown still stops every chore at the route");
  await token.app.close();
});

test("the page is told which rows can be tapped and which way: never the two, the doors only while open, a warning for the four, and nothing at all for Jarvis's token", async () => {
  const config = readConfig({ ...fewest, TALK: "on" });
  assert.ok(config.settings !== undefined);
  const page = settingsPage(config.settings.seen, config.features, null, true);
  assert.equal(page.tapping, true);
  const rows = page.hub.groups.flatMap((group) => group.rows);
  const row = (key: string) => rows.find((one) => one.key === key);
  assert.deepEqual(rows.filter((one) => one.tap).map((one) => one.key).sort(), (Object.keys(switchKeys) as (keyof Features)[]).filter((feature) => tapFor(feature, !config.features[feature]).allowed).map((feature) => switchKeys[feature]).sort());
  assert.deepEqual([row("CHORES")?.tap, row("SWITCHES")?.tap, row("SESSIONS")?.tap, row("TALK")?.tap, row("WALL")?.tap, row("REMINDERS")?.tap, row("SHARED")?.tap, row("SETTINGS_FLIP")?.tap], [false, false, false, true, true, true, false, false]);
  assert.deepEqual([row("ALERTS")?.warning, row("REMINDERS")?.warning, row("HEARTBEAT")?.warning], [flipRules.alerts.offWarning, null, null], "a warning only for one of the four, and only when the tap would switch it off");
  assert.ok(rows.every((one) => one.tap || one.warning === null));
  assert.ok(rows.filter((one) => one.tap).every((one) => one.flip !== null), "a row that can be tapped is always one the chore flips");
  const off = settingsPage(config.settings.seen, { ...config.features, switches: false }, null, true);
  assert.deepEqual([off.tapping, off.hub.groups.flatMap((group) => group.rows).some((one) => one.tap)], [false, false], "with SWITCHES off there's nothing to tap");
  const { app } = await hubWith();
  const his = (await app.inject({ url: "/settings", headers: jarvis })).json();
  assert.deepEqual([his.tapping, his.hub.groups.flatMap((group: { rows: SettingRow[] }) => group.rows).some((one: SettingRow) => one.tap)], [false, false]);
  assert.equal((await app.inject({ url: "/settings", cookies: phone })).json().tapping, true);
  await app.close();
});
