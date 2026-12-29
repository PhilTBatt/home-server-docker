import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys, type SwitchFeature } from "../../config.js";
import { applyJob, applyLines, applyMost, choreJobFor, choresLockedWhy, createChores, pauseChoresWith, readResult } from "../chores/chores.js";
import { choresFor } from "../chores/setup.js";
import { createModes } from "../modes/modes.js";
import { createJarvisSwitches } from "../wall/switchboard.js";
import { notSwitches, problemOf, settingNames, startCheck, startProblems, type CheckAnswer } from "./check.js";
import { applyByPage, choreByPage, choreOnByHand, choreSwitchesOn, featureOfSwitch, flipBody, flipBodyOf, flipCallers, flipElsewhere, flipGuest, flipNotASwitch, flipNotRunning, flipOff, flipRules, flipWontStart, fromOwnPage, hubOrigin, noTapChoice, noTapDesk, noTapNever, noTapOffOnly, noTapUnread, noTapWhy, offOnlyWarning, ownOrigins, phoneKeys, phoneTap, switchState, tapFor, createFlipRepeats, flipRepeatRounds, flipRequestBad, flipRequestHeader, flipRequestMs, flipRequestOf, flipRequestReused, flipRequestsKept, type FlipRepeats } from "./flip.js";
import { hubSettings } from "./registry.js";
import { settingsRoutes } from "./routes.js";
import { settingsPage, type SettingRow } from "./page.js";

const placesToken = "test-places-token-0123456789abcdef0123";
const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", DAILY_SUMMARY: "off", DEALS: "off", TRAIN_ALERTS: "off", CHORES: "on", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", MORNING: "on", SWITCHES: "on", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic", SETTINGS_FLIP: "on", MORNING_AT: "06:45", WALL_LOW_POWER: "on" };
const trainsSet = { RAIL_DATA_KEY: "test-rail-key", TRAINS_FROM: "AAA", TRAINS_TO: "BBB", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/example/LDBWS/api/20220120/GetDepartureBoard", TRAIN_ALERT_DAYS: "tue,thu", TRAIN_ALERT_WINDOW: "07:00-08:30", TRAIN_ALERT_REMINDER: "06:45", TRAINS_HOME_WINDOW: "17:00-18:30", TRAINS_HOME_REMINDER: "16:45" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const json = { "content-type": "application/json" };
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };

afterEach(() => pauseChoresWith(undefined));

const one = (key: string, on: boolean) => ({ changes: [{ key, on }] });

async function hubWith(env: Record<string, string> = {}) {
  const dir = await mkdtemp(join(tmpdir(), "flip-"));
  await mkdir(join(dir, "requests"));
  await mkdir(join(dir, "results"));
  const config = readConfig({ ...fewest, ...env });
  let made = 0;
  const chores = createChores({ dir, jobs: choreJobFor(config.features.sessions, config.features.switches), apply: config.settings?.flip === true && config.features.switches, makeId: () => `${made++}`.padStart(16, "0") });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const app = await buildApp({ logger: false, config, chores, modes });
  const waiting = async () => (await readdir(join(dir, "requests"))).sort();
  type Who = { headers?: Record<string, string>; cookies?: Record<string, string> };
  const post = (url: string, body: unknown, more: Who = { cookies: phone, headers: own }) => app.inject({ method: "POST", url, headers: { ...json, ...more.headers }, ...(more.cookies === undefined ? {} : { cookies: more.cookies }), payload: JSON.stringify(body) });
  const flip = (body: unknown, more?: Who) => post("/settings/flip", body, more);
  const check = (body: unknown, more?: Who) => post("/settings/check", body, more);
  return { app, dir, modes, waiting, flip, check };
}

test("every one of the hub's switches has a rule for the phone, so a new one can't be tapped until someone decides how", () => {
  assert.deepEqual(Object.keys(flipRules).sort(), Object.keys(switchKeys).sort());
  assert.deepEqual(Object.entries(flipRules).filter(([, rule]) => rule.way === "never").map(([feature]) => feature).sort(), ["chores", "switches"], "the two the hub couldn't switch back on");
  assert.deepEqual(Object.entries(flipRules).filter(([, rule]) => rule.way === "off-only").map(([feature]) => feature).sort(), ["projector", "sessions", "talk"], "the three that open a door are only ever closed from the phone");
  assert.deepEqual(Object.entries(flipRules).filter(([, rule]) => rule.offWarning !== undefined).map(([feature]) => feature).sort(), ["morning", "trainAlerts"]);
  for (const rule of Object.values(flipRules)) assert.ok(rule.offWarning === undefined || (rule.offWarning.length <= 160 && !/[<>]/.test(rule.offWarning)));
  assert.deepEqual(tapFor("trainAlerts", true), { allowed: true, warning: null });
  assert.deepEqual(tapFor("morning", true), { allowed: true, warning: null }, "the warning is only for switching it off");
  assert.deepEqual(tapFor("morning", false), { allowed: true, warning: flipRules.morning.offWarning });
  assert.equal(tapFor("talk", true).allowed, false);
  assert.equal(tapFor("talk", false).allowed, true);
  assert.deepEqual([tapFor("chores", false).allowed, tapFor("chores", true).allowed, tapFor("switches", false).allowed], [false, false, false]);
  assert.deepEqual([featureOfSwitch("TRAIN_ALERTS"), featureOfSwitch("LOGIN_GUARD"), featureOfSwitch("train_alerts")], ["trainAlerts", null, null]);
});

test("every setting on the list has a rule for the phone: the 9 keep theirs, this feature's own switches and anything that isn't on or off are the desk's, and a door is only ever shut", () => {
  for (const entry of hubSettings) assert.ok(["both", "off-only", "desk"].includes(entry.phone), entry.key);
  for (const feature of Object.keys(flipRules) as SwitchFeature[]) {
    const way = flipRules[feature].way;
    assert.equal(hubSettings.find((entry) => entry.key === switchKeys[feature])?.phone, way === "never" ? "desk" : way, `${switchKeys[feature]} says the same in both lists`);
  }
  const rule = (key: string) => hubSettings.find((entry) => entry.key === key)?.phone;
  for (const key of ["CHORES", "SWITCHES", "SETTINGS_FLIP", "LOGIN_GUARD", "LOGIN_SESSIONS", "LOCKDOWN", "LOCKDOWN_SUGGEST", "LOCKDOWN_CONFIRM", "PRIVACY", "PRIVACY_FORGET", "DEALS_AI", "LAB", "MCP_HIDE_OFF", "MCP_HEARING"]) assert.equal(rule(key), "desk", key);
  for (const key of ["BACKUP_EXPECTED", "BACKUP_DRILL"]) assert.equal(rule(key), "desk", `${key}: switching it off silences a warning, and the question would have said nothing`);
  for (const key of ["TRAIN_EXPLORER", "WALL_VOICE", "MUSIC_BARS", "LIBRARY_PLAY", "NOTIFY_BATCH"]) assert.equal(rule(key), "off-only", `${key}: switched on it adds a route, a tool, kept text or calls outside, so it's more than a display toggle`);
  for (const entry of hubSettings.filter((one) => one.words !== undefined || one.needed === true)) assert.equal(entry.phone, "desk", `${entry.key} isn't on or off, or has no default, so the phone never changes it`);
  assert.equal(rule("WALL_WEATHER_TOP"), "desk", "three words, though the list doesn't spell them out");
  for (const key of ["GMAIL", "GOOGLE_CALENDAR", "LOCATION", "MCP_CANVAS", "MCP_PLACES", "EXPLAIN", "DEVICES_PING", "MISSION", "UPDATE_WATCH", "REMINDERS_LATER"]) assert.equal(rule(key), "off-only", `${key}: a script on the server reads this one from api/.env too, so switching it on from the phone would start something outside the hub`);
  for (const key of ["PROJECTOR"]) assert.deepEqual([rule(key), phoneTap(key, true).allowed, phoneTap(key, false)], ["off-only", false, { allowed: true, warning: offOnlyWarning }], `${key}: its other half is Jarvis's and was only ever switched on at the desk, so a tap never switches it on`);
  for (const key of ["WALL_LOW_POWER", "WALL_CITY_STANDBY", "TRAINS_HOME", "BENCH_CAMERA"]) assert.equal(rule(key), "both", key);
  assert.deepEqual(phoneTap("WALL_CITY_STANDBY", true), { allowed: true, warning: null });
  assert.deepEqual(phoneTap("WALL_CITY_STANDBY", false), { allowed: true, warning: null });
  assert.deepEqual(phoneTap("GMAIL", false), { allowed: true, warning: offOnlyWarning }, "switching off one the phone can't switch back on says so first");
  assert.deepEqual(phoneTap("TALK", false), { allowed: true, warning: offOnlyWarning });
  assert.deepEqual(phoneTap("MORNING", false), { allowed: true, warning: flipRules.morning.offWarning });
  assert.deepEqual(phoneTap("GMAIL", true), { allowed: false, status: 403, why: "GMAIL can be switched off from the phone, but it's only switched on by hand, in the hub's settings file on the server" });
  assert.deepEqual(phoneTap("TALK", true), { allowed: false, status: 403, why: "TALK can be switched off from the phone, but it's only switched on by hand, in the hub's settings file on the server" });
  assert.deepEqual(phoneTap("LOGIN_GUARD", false), { allowed: false, status: 403, why: "LOGIN_GUARD is only changed by hand, in the hub's settings file on the server, never from the phone" });
  assert.deepEqual([phoneTap("SETTINGS_FLIP", false).allowed, phoneTap("LOCKDOWN", false).allowed, phoneTap("WALL_GLOW", true).allowed, phoneTap("DEALS_AI", false).allowed], [false, false, false, false]);
  assert.deepEqual(phoneTap("CHORES", false), { allowed: false, status: 403, why: "CHORES is only ever changed by hand, in the hub's settings file on the server: switched off from here, the hub couldn't switch it back on" });
  assert.deepEqual([phoneTap("API_TOKEN", true), phoneTap("JARVIS_EARS", true), phoneTap("NOT_A_THING", false)].map((tap) => [tap.allowed, tap.allowed ? 0 : tap.status]), [[false, 400], [false, 400], [false, 400]], "a name that isn't on the list of switches at all, a key or one of Jarvis's, is a 400");
  const both = phoneKeys("both");
  const offOnly = phoneKeys("off-only");
  assert.deepEqual(both.filter((key) => offOnly.includes(key)), []);
  for (const entry of hubSettings) assert.equal(both.includes(entry.key) || offOnly.includes(entry.key), phoneTap(entry.key, false).allowed, `${entry.key}: the list the runner is checked against is exactly what the route allows`);
  for (const entry of hubSettings) assert.equal(both.includes(entry.key), phoneTap(entry.key, true).allowed, entry.key);
  for (const key of [...both, ...offOnly]) assert.match(key, /^[A-Z][A-Z0-9_]{1,40}$/);
  assert.equal(15 + applyMost * 46 <= 1024, true, "the longest list the hub can write fits the runner's limit for this job");
  const features = readConfig(fewest).features;
  assert.deepEqual([switchState("MORNING", features, {}), switchState("DAILY_SUMMARY", features, {}), switchState("WALL_CITY_STANDBY", features, { WALL_CITY_STANDBY: { value: "on", given: true } }), switchState("WALL_CITY_STANDBY", features, { WALL_CITY_STANDBY: { value: "off", given: false } }), switchState("WALL_CITY_STANDBY", features, { WALL_CITY_STANDBY: { value: "set", given: true } }), switchState("WALL_CITY_STANDBY", features, {})], [true, false, true, false, null, null]);
});

test("the body is exactly a list of 1 to 20 switches, each once with true or false, and a request from another site is turned away", () => {
  assert.deepEqual(flipBodyOf(one("DAILY_SUMMARY", true)), [{ key: "DAILY_SUMMARY", on: true }]);
  assert.deepEqual(flipBodyOf({ changes: [{ key: "DAILY_SUMMARY", on: true }, { key: "DEALS", on: false }] }), [{ key: "DAILY_SUMMARY", on: true }, { key: "DEALS", on: false }], "in the order sent");
  const many = (count: number) => ({ changes: Array.from({ length: count }, (_, at) => ({ key: `SWITCH_${at}`, on: true })) });
  assert.equal(applyMost, 20);
  assert.equal(flipBodyOf(many(applyMost))?.length, applyMost);
  assert.equal(flipBodyOf(many(applyMost + 1)), null, "one more than the most is no list at all");
  for (const bad of [null, "text", '{"changes":[{"key":"DAILY_SUMMARY","on":true}]}', [], {}, { key: "DAILY_SUMMARY", on: true }, { changes: [] }, { changes: {} }, { changes: "DAILY_SUMMARY" }, { changes: [null] }, { changes: [[]] }, { changes: [{ key: "DAILY_SUMMARY" }] }, { changes: [{ key: "DAILY_SUMMARY", on: "true" }] }, { changes: [{ key: "DAILY_SUMMARY", on: 1 }] }, { changes: [{ key: "DAILY_SUMMARY", on: true, also: 1 }] }, { changes: [{ key: "daily_summary", on: true }] }, { changes: [{ key: "../DAILY_SUMMARY", on: true }] }, { changes: [{ key: "DAILY_SUMMARY=on\nTALK", on: true }] }, { changes: [{ key: ["DAILY_SUMMARY"], on: true }] }, { changes: [{ key: "DAILY_SUMMARY", on: true }], also: 1 }, { changes: [{ key: "DAILY_SUMMARY", on: true }, { key: "DAILY_SUMMARY", on: false }] }, { changes: [{ key: "DAILY_SUMMARY", on: true }, { key: "TRAINS", on: true }, { key: "DAILY_SUMMARY", on: true }] }, { changes: [{ key: "DAILY_SUMMARY", on: true }, { key: "TRAINS" }] }]) assert.equal(flipBodyOf(bad), null, JSON.stringify(bad));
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

test("SETTINGS_FLIP is off unless on; off, the route is a 404, no row can be tapped and the chores route is as it was", async () => {
  assert.equal(readConfig({ ...fewest, SETTINGS: "off" }).settings?.flip, true, "the page is built in, so a line left for it changes nothing");
  assert.throws(() => readConfig({ ...fewest, SETTINGS_FLIP: "yes" }), /SETTINGS_FLIP \(off or on\)/);
  assert.equal(readConfig({ ...fewest, SETTINGS_FLIP: "off" }).settings?.flip, false);
  const { app, waiting, flip } = await hubWith({ SETTINGS_FLIP: "off" });
  const none = await flip(one("DAILY_SUMMARY", true));
  assert.deepEqual([none.statusCode, none.json()], [404, flipOff]);
  const noCheck = await app.inject({ method: "POST", url: "/settings/check", cookies: phone, headers: { ...json, ...own }, payload: JSON.stringify(one("DAILY_SUMMARY", true)) });
  assert.deepEqual([noCheck.statusCode, noCheck.json()], [404, flipOff], "the check is part of the same switch");
  assert.ok(!("startEnv" in (readConfig({ ...fewest, SETTINGS_FLIP: "off" }).settings ?? {})), "with it off the hub keeps no copy of what it started with");
  assert.equal(typeof readConfig(fewest).settings?.startEnv?.API_TOKEN, "string");
  const plain = await app.inject({ method: "POST", url: `/chores/${applyJob}`, cookies: phone });
  assert.equal(plain.statusCode, 400, "and the new job is no job at the chores route, as before");
  const page = (await app.inject({ url: "/settings", cookies: phone })).json();
  assert.equal(page.tapping, false);
  assert.ok(page.hub.groups.flatMap((group: { rows: SettingRow[] }) => group.rows).every((row: SettingRow) => row.tap === false && row.warning === null));
  assert.deepEqual(await waiting(), []);
  const direct = await app.inject({ method: "POST", url: "/chores/switch-on-daily-summary", cookies: phone });
  assert.equal(direct.statusCode, 200, "with the switch off the phone's login asks for a switch chore as it always could");
  assert.deepEqual(await waiting(), ["0000000000000000.job"]);
  await app.close();
});

test("a flip is taken from the phone's login and the hub's token, never Jarvis's or the wall's, and writes exactly one chore", async () => {
  const { app, dir, waiting, flip } = await hubWith();
  assert.equal((await flip(one("DAILY_SUMMARY", true), { headers: own })).statusCode, 401);
  const walls: Record<string, string>[] = [{ wall_token: fewest.WALL_TOKEN }, { hub_token: fewest.WALL_TOKEN }];
  for (const cookies of walls) assert.equal((await flip(one("DAILY_SUMMARY", true), { cookies, headers: own })).statusCode, 401);
  assert.equal((await flip(one("DAILY_SUMMARY", true), { headers: wall })).statusCode, 401);
  const his = await flip(one("DAILY_SUMMARY", true), { headers: jarvis });
  assert.deepEqual([his.statusCode, his.json()], [403, flipCallers]);
  assert.deepEqual(await waiting(), [], "nothing was written for any of them");
  const asked = await flip(one("DAILY_SUMMARY", true));
  assert.equal(asked.statusCode, 200);
  assert.deepEqual([asked.json().id, asked.json().job], ["0000000000000000", applyJob]);
  assert.deepEqual(await waiting(), ["0000000000000000.job"]);
  assert.equal(await readFile(join(dir, "requests", "0000000000000000.job"), "utf8"), "switches-apply\nDAILY_SUMMARY=on\n", "a single flip is a list of one");
  const second = await flip(one("MORNING", false), { headers: hub });
  assert.equal(second.statusCode, 409, "one at a time: the chores' own refusal comes back in its own words");
  assert.deepEqual(second.json(), { error: "A chore is already waiting for the runner to pick it up" });
  assert.deepEqual(await waiting(), ["0000000000000000.job"]);
  await app.close();
  const token = await hubWith({ HUB_HOSTNAME: "home-server" });
  assert.equal((await token.flip(one("MORNING", false), { headers: hub })).json().job, applyJob, "a script with the hub's token needs no Origin");
  await token.app.close();
  const tailnet = await hubWith({ HUB_HOSTNAME: "home-server" });
  assert.equal((await tailnet.flip(one("MORNING", false), { cookies: phone, headers: { origin: "https://home-server" } })).statusCode, 200, "the phone on the server's own short name is the hub's own page");
  await tailnet.app.close();
});

test("nothing is flipped in guest mode, while locked down, from another site, with a body that isn't the two fields, or for something that isn't a switch", async () => {
  const { app, modes, waiting, flip } = await hubWith();
  const elsewhere: Record<string, string>[] = [{ origin: "https://evil.example" }, { origin: "https://sandbox.home", host: "hub.home" }, { origin: "http://hub.home", host: "hub.home" }, { origin: "https://home-server" }, { origin: "https://evil.example", host: "hub.home", "x-forwarded-host": "evil.example" }, { origin: "https://evil.example", host: "evil.example" }, { ...own, "sec-fetch-site": "cross-site" }, { ...own, "sec-fetch-site": "same-site" }, {}, { "sec-fetch-site": "same-origin" }];
  for (const headers of elsewhere) {
    const reply = await flip(one("DAILY_SUMMARY", true), { cookies: phone, headers });
    assert.deepEqual([reply.statusCode, reply.json()], [403, flipElsewhere], JSON.stringify(headers));
  }
  const forged = await flip(one("DAILY_SUMMARY", true), { headers: { ...hub, origin: "https://evil.example", "x-forwarded-host": "evil.example" } });
  assert.deepEqual([forged.statusCode, forged.json()], [403, flipElsewhere], "what counts as the hub's own page is fixed, never taken from a header the asker sends");
  for (const body of [{ key: "DAILY_SUMMARY", on: true }, { changes: [] }, { changes: [{ key: "DAILY_SUMMARY", on: "true" }] }, { changes: [{ key: "DAILY_SUMMARY", on: true, also: 1 }] }, { changes: [{ key: "daily_summary", on: true }] }, { changes: [{ key: "DAILY_SUMMARY", on: true }, { key: "DAILY_SUMMARY", on: true }] }, "DAILY_SUMMARY"]) {
    const reply = await flip(body);
    assert.deepEqual([reply.statusCode, reply.json()], [400, flipBody], JSON.stringify(body));
  }
  const asText = await app.inject({ method: "POST", url: "/settings/flip", cookies: phone, headers: { ...own, "content-type": "text/plain" }, payload: '{"changes":[{"key":"DAILY_SUMMARY","on":true}]}' });
  assert.deepEqual([asText.statusCode, asText.json()], [400, flipBody], "the right words sent as plain text, which another site's form could do, aren't a body");
  assert.equal((await app.inject({ method: "POST", url: "/settings/flip", cookies: phone, headers: { "content-type": "application/x-www-form-urlencoded" }, payload: "key=DAILY_SUMMARY&on=true" })).statusCode, 415);
  assert.equal((await app.inject({ method: "POST", url: "/settings/flip", cookies: phone, headers: own })).statusCode, 400);
  for (const key of ["API_TOKEN", "JARVIS_EARS", "NOT_A_THING", "TRAINS_FROM", "REMINDERS", "WALL"]) {
    const reply = await flip(one(key, true));
    assert.deepEqual([reply.statusCode, reply.json()], [400, { ...flipNotASwitch, key }], key);
  }
  for (const key of ["LOGIN_GUARD", "DEALS_AI", "SETTINGS_FLIP", "WALL_GLOW", "LOCKDOWN"]) {
    for (const on of [true, false]) {
      const reply = await flip(one(key, on));
      assert.deepEqual([reply.statusCode, reply.json()], [403, { error: `${key} is only changed by hand, in the hub's settings file on the server, never from the phone`, key }], key);
    }
  }
  const door = await flip(one("GMAIL", true));
  assert.deepEqual([door.statusCode, door.json().key], [403, "GMAIL"]);
  pauseChoresWith(() => true);
  const locked = await flip(one("DAILY_SUMMARY", true));
  assert.deepEqual([locked.statusCode, locked.json()], [409, { error: choresLockedWhy }]);
  pauseChoresWith(undefined);
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const guest = await flip(one("DAILY_SUMMARY", true));
  assert.deepEqual([guest.statusCode, guest.json()], [403, flipGuest]);
  assert.deepEqual(await waiting(), [], "and not one of them wrote a chore");
  await app.close();
});

test("the two switches the hub couldn't switch back are never flipped here, the three doors only shut, and a switch already that way isn't asked for again", async () => {
  const { app, waiting, flip } = await hubWith({ TALK: "on", SESSIONS: "on" });
  for (const [key, on] of [["CHORES", false], ["CHORES", true], ["SWITCHES", false], ["SWITCHES", true]] as const) {
    const reply = await flip(one(key, on));
    assert.equal(reply.statusCode, 403, `${key} ${on}`);
    assert.match(reply.json().error, new RegExp(`^${key} is only ever changed by hand`));
    assert.equal(reply.json().key, key);
  }
  const again = await flip(one("TALK", true));
  assert.equal(again.statusCode, 403, "the door check comes before the already-on check, so the answer doesn't depend on its state");
  assert.match(again.json().error, /^TALK can be switched off from the phone/);
  const already = await flip(one("MORNING", true));
  assert.deepEqual([already.statusCode, already.json()], [409, { error: "MORNING is already on", key: "MORNING" }]);
  assert.deepEqual([(await flip(one("DAILY_SUMMARY", false))).json()], [{ error: "DAILY_SUMMARY is already off", key: "DAILY_SUMMARY" }]);
  assert.deepEqual((await flip(one("WALL_CITY_STANDBY", false))).json(), { error: "WALL_CITY_STANDBY is already off", key: "WALL_CITY_STANDBY" }, "a switch with no line is off already");
  assert.deepEqual(await waiting(), []);
  const shut = await flip(one("TALK", false));
  assert.deepEqual([shut.statusCode, shut.json().job], [200, applyJob]);
  await app.close();
  const doors = await hubWith();
  for (const key of ["SESSIONS", "TALK"]) assert.equal((await doors.flip(one(key, true))).statusCode, 403, key);
  assert.deepEqual(await doors.waiting(), []);
  await doors.app.close();
  const stopped = await hubWith({ SWITCHES: "off" });
  const reply = await stopped.flip(one("DAILY_SUMMARY", true));
  assert.deepEqual([reply.statusCode, reply.json()], [409, flipNotRunning]);
  await stopped.app.close();
});

test("no chore switches on what the phone can't: not the hub's token, not Jarvis, not a login, with flipping from the page on or off; a chore still switches them off", async () => {
  assert.deepEqual((Object.values(switchKeys) as string[]).filter((key) => !choreSwitchesOn(key)), ["CHORES", "SESSIONS", "TALK", "PROJECTOR", "SWITCHES"]);
  assert.deepEqual(["DAILY_SUMMARY", "LOGIN_GUARD", "talk"].map(choreSwitchesOn), [true, false, false]);
  for (const env of [{}, { SETTINGS_FLIP: "off" }] as Record<string, string>[]) {
    const { app, waiting } = await hubWith({ ...env, SESSIONS: "on", TALK: "on" });
    for (const name of ["chores", "sessions", "talk", "projector", "switches"]) {
      const key = name.toUpperCase();
      for (const who of [{ headers: hub }, { headers: jarvis }]) {
        const reply = await app.inject({ method: "POST", url: `/chores/switch-on-${name}`, ...who });
        assert.deepEqual([reply.statusCode, reply.json()], [403, choreOnByHand(key)], `${name} ${JSON.stringify(env)}`);
      }
      const fromPhone = await app.inject({ method: "POST", url: `/chores/switch-on-${name}`, cookies: phone });
      assert.deepEqual([fromPhone.statusCode, fromPhone.json()], [403, "SETTINGS_FLIP" in env ? choreOnByHand(key) : choreByPage], name);
    }
    assert.deepEqual(await waiting(), [], "nothing is queued for the runner");
    assert.equal((await app.inject({ method: "POST", url: "/chores/switch-off-talk", headers: jarvis })).statusCode, 200);
    assert.deepEqual(await waiting(), ["0000000000000000.job"]);
    await app.close();
  }
  const off = await hubWith({ SETTINGS_FLIP: "off" });
  assert.equal((await off.app.inject({ method: "POST", url: "/chores/switch-off-sessions", cookies: phone })).statusCode, 200);
  await off.app.close();
});

test("with flipping from the page on, the phone's login can't go round it by asking for the switch chore itself; the hub's token and Jarvis still can, and other chores are untouched", async () => {
  const { app, waiting } = await hubWith();
  for (const job of ["switch-on-daily-summary", "switch-off-chores", "switch-on-talk"]) {
    const reply = await app.inject({ method: "POST", url: `/chores/${job}`, cookies: phone });
    assert.deepEqual([reply.statusCode, reply.json()], [403, choreByPage], job);
  }
  for (const who of [{ cookies: phone }, { headers: hub }, { headers: jarvis }]) {
    const reply = await app.inject({ method: "POST", url: `/chores/${applyJob}`, ...who });
    assert.deepEqual([reply.statusCode, reply.json()], [403, applyByPage], "the list's own job is asked for by nobody at the chores route: not the phone, not the hub's token, not Jarvis");
    const sent = await app.inject({ method: "POST", url: `/chores/${applyJob}`, ...who, headers: { ...("headers" in who ? who.headers : {}), ...json }, payload: JSON.stringify(one("DAILY_SUMMARY", true)) });
    assert.equal(sent.statusCode, 403, "with a body or without");
  }
  assert.equal((await app.inject({ method: "POST", url: `/chores/${applyJob}`, headers: wall })).statusCode, 401);
  assert.deepEqual(await waiting(), []);
  assert.equal((await app.inject({ method: "POST", url: "/chores/switch-on-daily-summary", headers: wall })).statusCode, 401, "the wall's token never reaches a chore");
  assert.equal((await app.inject({ method: "POST", url: "/chores/switch-on-daily-summary", cookies: { wall_token: fewest.WALL_TOKEN } })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/chores/not-a-job", cookies: phone })).statusCode, 400);
  const his = await app.inject({ method: "POST", url: "/chores/switch-on-daily-summary", headers: jarvis });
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

test("the page is told which rows can be tapped and which way: never the desk's, the doors only while open, a warning where switching off costs something, and nothing at all for Jarvis's token", async () => {
  const config = readConfig({ ...fewest, TALK: "on", GMAIL: "on", GOOGLE_CLIENT_ID: "123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "GOCSPX-0123456789abcdef", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_LOW_POWER: "on" });
  assert.ok(config.settings !== undefined);
  const page = settingsPage(config.settings.seen, config.features, null, true);
  assert.equal(page.tapping, true);
  const rows = page.hub.groups.flatMap((group) => group.rows);
  const row = (key: string) => rows.find((one) => one.key === key);
  assert.deepEqual(rows.filter((one) => one.tap).map((one) => one.key).sort(), hubSettings.filter((entry) => phoneTap(entry.key, !(row(entry.key)?.on ?? false)).allowed).map((entry) => entry.key).sort(), "a button exactly where the route would take the opposite of how the switch is now");
  assert.ok(rows.filter((one) => one.tap).length >= phoneKeys("both").length, "every one the phone switches both ways, and the doors that are open");
  assert.deepEqual([row("CHORES")?.tap, row("SWITCHES")?.tap, row("SESSIONS")?.tap, row("TALK")?.tap, row("PROJECTOR")?.tap, row("DAILY_SUMMARY")?.tap, row("LOCATION")?.tap, row("SETTINGS_FLIP")?.tap, row("REMINDERS")], [false, false, false, true, false, true, false, false, undefined]);
  assert.deepEqual([row("WALL_CITY_STANDBY")?.tap, row("WALL_LOW_POWER")?.tap, row("GMAIL")?.tap, row("GOOGLE_CALENDAR")?.tap, row("LOGIN_GUARD")?.tap, row("WALL_GLOW")?.tap, row("WALL_SPEAKING")?.tap, row("DEALS_AI")?.tap], [true, true, true, false, false, false, false, false], "one with no line can be switched on, a door that's open can be shut and one that's shut has no button, and the desk's never do");
  assert.deepEqual([row("MORNING")?.warning, row("DAILY_SUMMARY")?.warning, row("DEALS")?.warning, row("GMAIL")?.warning, row("TALK")?.warning, row("WALL_LOW_POWER")?.warning], [flipRules.morning.offWarning, null, null, offOnlyWarning, offOnlyWarning, null], "a warning only when the tap would switch something off that says what stops, or that the phone can't switch back on");
  assert.ok(rows.every((one) => one.tap || one.warning === null));
  assert.ok(rows.filter((one) => one.flip !== null).every((one) => featureOfSwitch(one.key) !== null), "what Jarvis can be asked to flip is still only the 10");
  const odd = settingsPage({ ...config.settings.seen, WALL_CITY_STANDBY: { value: "set", given: true } }, config.features, null, true);
  assert.equal(odd.hub.groups.flatMap((group) => group.rows).find((one) => one.key === "WALL_CITY_STANDBY")?.tap, false, "a line that isn't on or off has no button");
  const off = settingsPage(config.settings.seen, { ...config.features, switches: false }, null, true);
  assert.deepEqual([off.tapping, off.hub.groups.flatMap((group) => group.rows).some((one) => one.tap)], [false, false], "with SWITCHES off there's nothing to tap");
  const { app } = await hubWith();
  const his = (await app.inject({ url: "/settings", headers: jarvis })).json();
  assert.deepEqual([his.tapping, his.hub.groups.flatMap((group: { rows: SettingRow[] }) => group.rows).some((one: SettingRow) => one.tap)], [false, false]);
  assert.equal((await app.inject({ url: "/settings", cookies: phone })).json().tapping, true);
  await app.close();
});

test("a list of changes is one chore with a line each, in the order sent, a switch with no line of its own included, and one refused item refuses the whole list and says which", async () => {
  const { app, dir, waiting, flip } = await hubWith({ TALK: "on" });
  const refusals: [{ key: string; on: boolean }[], number, string][] = [
    [[{ key: "DAILY_SUMMARY", on: true }, { key: "CHORES", on: false }, { key: "MORNING", on: false }], 403, "CHORES"],
    [[{ key: "DAILY_SUMMARY", on: true }, { key: "SESSIONS", on: true }], 403, "SESSIONS"],
    [[{ key: "DAILY_SUMMARY", on: true }, { key: "GMAIL", on: true }], 403, "GMAIL"],
    [[{ key: "DAILY_SUMMARY", on: true }, { key: "SETTINGS_FLIP", on: false }], 403, "SETTINGS_FLIP"],
    [[{ key: "DAILY_SUMMARY", on: true }, { key: "MORNING", on: true }], 409, "MORNING"],
    [[{ key: "WALL_CITY_STANDBY", on: true }, { key: "DAILY_SUMMARY", on: true }, { key: "NOT_A_THING", on: true }], 400, "NOT_A_THING"],
    [[{ key: "API_TOKEN", on: false }, { key: "DAILY_SUMMARY", on: true }], 400, "API_TOKEN"],
  ];
  for (const [changes, status, key] of refusals) {
    const reply = await flip({ changes });
    assert.deepEqual([reply.statusCode, reply.json().key], [status, key], JSON.stringify(changes));
    assert.match(reply.json().error, new RegExp(key === "NOT_A_THING" || key === "API_TOKEN" ? "isn't one of the hub's switches" : `^${key} `));
  }
  assert.deepEqual(await waiting(), [], "a list with one refused item writes nothing, the good items neither");
  const asked = await flip({ changes: [{ key: "DAILY_SUMMARY", on: true }, { key: "MORNING", on: false }, { key: "BENCH_CAMERA", on: true }, { key: "TALK", on: false }] });
  assert.deepEqual([asked.statusCode, asked.json().id, asked.json().job], [200, "0000000000000000", applyJob]);
  const written = await readFile(join(dir, "requests", "0000000000000000.job"), "utf8");
  assert.equal(written, "switches-apply\nDAILY_SUMMARY=on\nMORNING=off\nBENCH_CAMERA=on\nTALK=off\n");
  assert.match(written, /^[A-Za-z0-9_=\n-]+$/, "nothing in the file but the bytes the runner takes");
  assert.deepEqual(await waiting(), ["0000000000000000.job"], "one chore for the whole list");
  const second = await flip(one("WALL_LOW_POWER", false));
  assert.deepEqual([second.statusCode, second.json()], [409, { error: "A chore is already waiting for the runner to pick it up" }]);
  await app.close();
  const ready = { ...trainsSet, WALL_STANDBY: "20", WALL_GLOW: "dim", ADGUARD_USER: "hub", ADGUARD_PASSWORD: "not-a-real-password", WLED_URL: "http://192.168.1.40", SONARR_API_KEY: "not-a-real-key", RADARR_API_KEY: "not-a-real-key", SEERR_API_KEY: "not-a-real-key", ROOM_TWIN: "on", SPOTIFY_CLIENT_ID: "0123456789abcdef0123456789abcdef", SPOTIFY_REDIRECT_URI: "https://hub.home/spotify.html" };
  const set = { ...fewest, ...ready };
  const on = phoneKeys("both").filter((key) => switchState(key, readConfig(set).features, readConfig(set).settings?.seen ?? {}) === false && startCheck(set, [{ key, on: true }]).ok).map((key) => ({ key, on: true })).slice(0, applyMost);
  const off = phoneKeys("off-only").filter((key) => startCheck(set, [{ key, on: true }]).ok).slice(0, applyMost - on.length).map((key) => ({ key, on: false }));
  const twenty = [...on, ...off];
  const most = await hubWith({ ...ready, ...Object.fromEntries(off.map(({ key }) => [key, "on"])) });
  assert.equal(twenty.length, applyMost);
  assert.equal(startCheck(set, twenty).ok, true);
  const full = await most.flip({ changes: twenty });
  assert.equal(full.statusCode, 200, "as many as the most at once");
  assert.equal((await readFile(join(most.dir, "requests", "0000000000000000.job"), "utf8")).split("\n").length, applyMost + 2);
  assert.ok((await readFile(join(most.dir, "requests", "0000000000000000.job"))).length <= 1024);
  await most.app.close();
});

test("the check says which settings a list would leave missing or not allowed, under the change that causes it, and the flip runs the same check and queues nothing for a list that can't start", async () => {
  const { app, waiting, check, flip } = await hubWith({ ...trainsSet, LOCATION: "on", LOCATION_TOKEN: placesToken, MCP_PLACES: "on" });
  const fine = await check(one("DAILY_SUMMARY", true));
  assert.deepEqual([fine.statusCode, fine.json(), fine.headers["cache-control"]], [200, { ok: true, rows: [], general: null }, "no-store"]);
  const deals = { key: "DEALS", missing: ["DEALS_AI", "EBAY_CLIENT_ID", "EBAY_CLIENT_SECRET", "EBAY_ENVIRONMENT"], wrong: [], with: [], other: false };
  const home = { key: "TRAINS_HOME", missing: [], wrong: ["TRAINS_HOME"], with: ["TRAIN_ALERTS"], other: false };
  const three = { changes: [{ key: "DEALS", on: true }, { key: "BENCH_CAMERA", on: true }, { key: "TRAINS_HOME", on: true }] };
  const found = await check(three);
  assert.deepEqual([found.statusCode, found.json()], [200, { ok: false, rows: [deals, home], general: null }], "each problem under the change that brings it, and nothing under the one that's fine");
  const refused = await flip(three);
  assert.deepEqual([refused.statusCode, refused.json()], [409, { ...flipWontStart, check: { ok: false, rows: [deals, home], general: null } }]);
  assert.deepEqual(await waiting(), [], "nothing is queued, so nothing restarts, for a list that can't start");
  const off = await check(one("LOCATION", false));
  assert.deepEqual(off.json(), { ok: false, rows: [{ key: "LOCATION", missing: [], wrong: ["MCP_PLACES"], with: [], other: false }], general: null }, "switching off something another switch needs is caught the same way");
  assert.equal((await flip(one("LOCATION", false))).statusCode, 409);
  const together = { changes: [{ key: "TRAINS_HOME", on: true }, { key: "TRAIN_ALERTS", on: true }] };
  assert.deepEqual((await check(together)).json(), { ok: true, rows: [], general: null }, "two that need each other are fine in one list");
  assert.deepEqual(await waiting(), []);
  const sent = await flip(together);
  assert.deepEqual([sent.statusCode, sent.json().job], [200, applyJob]);
  assert.deepEqual(await waiting(), ["0000000000000000.job"], "the check itself never writes a chore; only the flip that passes it does");
  await app.close();
});

test("the check is asked by the same callers as the flip and refuses the same things in the same words, apart from a lockdown, and changes nothing", async () => {
  const { app, modes, waiting, flip, check } = await hubWith({ TALK: "on" });
  type Who = { headers?: Record<string, string>; cookies?: Record<string, string> };
  const cases: [unknown, Who | undefined, number][] = [
    [one("DAILY_SUMMARY", true), { headers: own }, 401],
    [one("DAILY_SUMMARY", true), { headers: wall }, 401],
    [one("DAILY_SUMMARY", true), { cookies: { wall_token: fewest.WALL_TOKEN }, headers: own }, 401],
    [one("DAILY_SUMMARY", true), { headers: jarvis }, 403],
    [one("DAILY_SUMMARY", true), { cookies: phone, headers: { origin: "https://evil.example" } }, 403],
    [one("DAILY_SUMMARY", true), { cookies: phone, headers: { ...own, "sec-fetch-site": "cross-site" } }, 403],
    [one("DAILY_SUMMARY", true), { cookies: phone, headers: {} }, 403],
    [one("DAILY_SUMMARY", true), { headers: { ...hub, origin: "https://evil.example" } }, 403],
    [{ key: "DAILY_SUMMARY", on: true }, undefined, 400],
    [{ changes: [] }, undefined, 400],
    [{ changes: [{ key: "DAILY_SUMMARY", on: true }, { key: "DAILY_SUMMARY", on: false }] }, undefined, 400],
    [one("NOT_A_THING", true), undefined, 400],
    [one("LOGIN_GUARD", false), undefined, 403],
    [one("SESSIONS", true), undefined, 403],
    [one("CHORES", false), undefined, 403],
    [one("MORNING", true), undefined, 409],
    [{ changes: [{ key: "DAILY_SUMMARY", on: true }, { key: "WALL_LOW_POWER", on: true }] }, undefined, 409],
  ];
  for (const [body, who, status] of cases) {
    const flipped = await flip(body, who);
    const checked = await check(body, who);
    assert.equal(flipped.statusCode, status, JSON.stringify(body));
    assert.deepEqual([checked.statusCode, checked.json()], [flipped.statusCode, flipped.json()], JSON.stringify([body, who]));
  }
  const asText = await app.inject({ method: "POST", url: "/settings/check", cookies: phone, headers: { ...own, "content-type": "text/plain" }, payload: JSON.stringify(one("DAILY_SUMMARY", true)) });
  assert.deepEqual([asText.statusCode, asText.json()], [400, flipBody]);
  assert.equal((await app.inject({ method: "POST", url: "/settings/check", cookies: phone, headers: { "content-type": "application/x-www-form-urlencoded" }, payload: "changes=DAILY_SUMMARY" })).statusCode, 415);
  assert.equal((await app.inject({ url: "/settings/check", cookies: phone })).statusCode, 404, "there's nothing to read there: it's asked with a list");
  assert.equal((await check(one("DAILY_SUMMARY", true), { headers: hub })).statusCode, 200, "the hub's token may ask, as it may flip");
  assert.equal((await check(one("DAILY_SUMMARY", true))).statusCode, 200);
  pauseChoresWith(() => true);
  const lockedFlip = await flip(one("DAILY_SUMMARY", true));
  const lockedCheck = await check(one("DAILY_SUMMARY", true));
  assert.deepEqual([lockedFlip.statusCode, lockedFlip.json(), lockedCheck.statusCode, lockedCheck.json()], [409, { error: choresLockedWhy }, 200, { ok: true, rows: [], general: null }], "the one difference: a lockdown stops the flip at the queue, and the check, which changes nothing and never reaches the queue, still answers");
  pauseChoresWith(undefined);
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const guest = await check(one("DAILY_SUMMARY", true));
  assert.deepEqual([guest.statusCode, guest.json()], [403, flipGuest]);
  assert.deepEqual(await waiting(), [], "and no check ever wrote a chore");
  await app.close();
  const stopped = await hubWith({ SWITCHES: "off" });
  const reply = await stopped.check(one("DAILY_SUMMARY", true));
  assert.deepEqual([reply.statusCode, reply.json()], [409, flipNotRunning]);
  await stopped.app.close();
});

function wordsOf(answer: CheckAnswer): string[] {
  return [...answer.rows, ...(answer.general === null ? [] : [answer.general])].flatMap((one) => [...one.missing, ...one.wrong, ...one.with]);
}

test("the check never repeats a value: every word of its answer is a setting's name from the hub's own lists, whatever the environment holds and whatever the hub's own message says", async () => {
  assert.deepEqual(problemOf("missing", "TRAINS_FROM"), { kind: "missing", name: "TRAINS_FROM", with: [] });
  assert.deepEqual(problemOf("missing", "RAIL_RADAR_STATIONS (up to 6 stations' three-letter codes whose trains the radar follows)"), { kind: "missing", name: "RAIL_RADAR_STATIONS", with: [] }, "a missing setting that comes with a hint is still only its name");
  assert.deepEqual(problemOf("wrong", "TRAINS_TO (a different station from TRAINS_FROM, like KGX or ZZTOP_SECRET, never sk-ant-0123)"), { kind: "wrong", name: "TRAINS_TO", with: ["TRAINS_FROM"] }, "of a hint only the names of other settings are kept");
  assert.deepEqual(problemOf("wrong", "WALL_CAST_TALK (on needs WALL_TOKEN set and TALK=on too)"), { kind: "wrong", name: "WALL_CAST_TALK", with: ["WALL_TOKEN", "TALK"] });
  for (const text of ["KGX (a station)", "sk-ant-0123456789 (a key)", "ZZTOP_SECRET", "", "trains_from", "https://example.invalid/TRAINS_FROM", " TRAINS_FROM", "TRAINS_FROMX (close to a name)"]) assert.deepEqual(problemOf("wrong", text), { kind: "other", name: "", with: [] }, `${text}: a message that doesn't start with a setting's name gives no words at all`);
  assert.deepEqual(notSwitches.filter((name) => hubSettings.some((entry) => entry.key === name)), []);
  assert.equal(settingNames.size, hubSettings.length + notSwitches.length);
  for (const name of settingNames) assert.match(name, /^[A-Z][A-Z0-9_]{1,40}$/);
  let raw = "";
  try {
    readConfig({ ...fewest, TRAM_RADAR: "live" });
  } catch (error) {
    raw = error instanceof Error ? error.message : "";
  }
  assert.match(raw, /TRAM_RADAR \(live needs/, "the hub's own message can hold a setting's value, which is why it's never passed on");
  assert.deepEqual(startProblems({ ...fewest, TRAM_RADAR: "live" }).map((one) => [one.kind, one.name, one.with]), [["wrong", "TRAM_RADAR", ["TRAM_TIMETABLE"]], ["wrong", "TRAM_RADAR", ["TRAMS", "TFGM_KEY"]]]);
  const ahead = startCheck({ ...fewest, TRAM_RADAR: "live" }, [{ key: "DAILY_SUMMARY", on: true }]);
  assert.deepEqual(ahead, { ok: false, rows: [], general: { missing: [], wrong: ["TRAM_RADAR"], with: ["TFGM_KEY", "TRAMS", "TRAM_TIMETABLE"], other: false } }, "something wrong that no change in the list causes is said once, apart from the rows");
  const planted = "ZZTOP_SECRET sk-planted-0123 Planted Street 9zz";
  const everything: Record<string, string> = { ...fewest };
  for (const entry of hubSettings) if (entry.words === undefined && entry.key !== "LAB") everything[entry.key] = "on";
  const bulk: Record<string, string> = { ...everything };
  for (const name of notSwitches) bulk[name] = planted;
  const loud = startCheck(bulk, [{ key: "WALL_CITY_STANDBY", on: false }]);
  assert.equal(loud.ok, false);
  assert.ok(wordsOf(loud).length > 60, `${wordsOf(loud).length} names for an environment with a bad value on every line`);
  assert.deepEqual(wordsOf(loud).filter((word) => !settingNames.has(word)), []);
  assert.doesNotMatch(JSON.stringify(loud), /ZZTOP|planted|Planted|9zz|sk-/);
  let seen = 0;
  for (const name of settingNames) {
    const answer = startCheck({ ...everything, [name]: planted }, [{ key: "WALL_CITY_STANDBY", on: false }, { key: "WALL_LOW_POWER", on: false }]);
    seen += wordsOf(answer).length;
    assert.deepEqual(wordsOf(answer).filter((word) => !settingNames.has(word)), [], name);
    assert.doesNotMatch(JSON.stringify(answer), /ZZTOP|planted|Planted|9zz|sk-/, name);
    for (const row of answer.rows) assert.ok(row.key === "WALL_CITY_STANDBY" || row.key === "WALL_LOW_POWER", "a row is only ever one of the changes asked about");
  }
  assert.ok(seen > 1000, `${seen} names seen over every setting given a planted value in turn`);
  const { app, check, flip } = await hubWith({ LOCATION: "on", LOCATION_TOKEN: placesToken, MCP_PLACES: "on" });
  const reply = await check(one("LOCATION", false));
  for (const secret of [fewest.API_TOKEN, fewest.WALL_TOKEN, fewest.JARVIS_API_TOKEN, "test-topic", "wobble", placesToken]) assert.ok(!reply.body.includes(secret) && !(await flip(one("LOCATION", false))).body.includes(secret), "no token, topic or value in either answer");
  await app.close();
});

test("the chores queue writes a list only when it's told it may, only as NAME=on or NAME=off lines, one at a time, never in a lockdown, and never by the job's name alone", async () => {
  const dir = await mkdtemp(join(tmpdir(), "apply-"));
  await mkdir(join(dir, "requests"));
  await mkdir(join(dir, "results"));
  const now = new Date();
  const waiting = async () => (await readdir(join(dir, "requests"))).sort();
  const refusedAll = { refused: "That isn't a chore", status: 409 };
  const off = createChores({ dir, jobs: choreJobFor(true, true), makeId: () => "0123456789abcdef" });
  assert.deepEqual(await off.apply?.([{ key: "DAILY_SUMMARY", on: true }], now), refusedAll, "a queue that wasn't told it may write lists doesn't");
  assert.deepEqual(await choresFor(true, {}, dir, true, false).apply?.([{ key: "DAILY_SUMMARY", on: true }], now), refusedAll, "SETTINGS_FLIP off");
  assert.deepEqual(await choresFor(true, {}, dir, false, true).apply?.([{ key: "DAILY_SUMMARY", on: true }], now), refusedAll, "SWITCHES off");
  assert.ok((await readFile(join(import.meta.dirname, "..", "..", "..", "src", "server.ts"), "utf8")).includes("}, undefined, config.features.switches, config.settings?.flip === true)\n  : undefined;"), "and the server only tells it so with SETTINGS_FLIP on");
  const on = createChores({ dir, jobs: choreJobFor(true, true), apply: true, makeId: () => "0123456789abcdef" });
  const twentyOne = Array.from({ length: applyMost + 1 }, (_, at) => ({ key: `SWITCH_${at}`, on: true }));
  for (const bad of [[], [{ key: "daily_summary", on: true }], [{ key: "DAILY_SUMMARY\nTALK=on", on: true }], [{ key: "DAILY_SUMMARY=on\nTALK", on: true }], [{ key: "A", on: true }], [{ key: "DAILY_SUMMARY; rm -rf x", on: true }], [{ key: "$(id)", on: true }], [{ key: `X${"Y".repeat(41)}`, on: true }], [{ key: "DAILY_SUMMARY", on: true }, { key: "DAILY_SUMMARY", on: false }], twentyOne]) {
    assert.equal(applyLines(bad), null, JSON.stringify(bad).slice(0, 80));
    assert.deepEqual(await on.apply?.(bad, now), refusedAll);
  }
  for (const job of [applyJob, "switches-apply\nDAILY_SUMMARY=on", "switches-apply "]) for (const queue of [off, on]) assert.deepEqual(await queue.request(job, now), refusedAll, "asked for by name, it isn't a chore: it has no list");
  assert.deepEqual(await waiting(), []);
  pauseChoresWith(() => true);
  assert.deepEqual(await on.apply?.([{ key: "DAILY_SUMMARY", on: true }], now), { refused: choresLockedWhy, status: 409 });
  pauseChoresWith(undefined);
  assert.deepEqual(await on.apply?.([{ key: "DAILY_SUMMARY", on: true }, { key: "WALL_CITY_STANDBY", on: false }], now), { id: "0123456789abcdef", job: applyJob, requestedAt: now.toISOString() });
  assert.equal(await readFile(join(dir, "requests", "0123456789abcdef.job"), "utf8"), "switches-apply\nDAILY_SUMMARY=on\nWALL_CITY_STANDBY=off\n");
  assert.deepEqual(await on.apply?.([{ key: "WALL_LOW_POWER", on: true }], now), { refused: "A chore is already waiting for the runner to pick it up", status: 409 });
  assert.deepEqual(await on.request("run-tests", now), { refused: "A chore is already waiting for the runner to pick it up", status: 409 }, "a list waits its turn with every other chore");
  assert.equal((await on.result("0123456789abcdef", now))?.state, "waiting");
  assert.equal(readResult("0123456789abcdef", JSON.stringify({ id: "0123456789abcdef", job: applyJob, state: "done", exit: 70 }))?.job, applyJob, "and its result is read back with its name");
  assert.equal(readResult("0123456789abcdef", JSON.stringify({ id: "0123456789abcdef", job: "switches-apply; rm", state: "done", exit: 0 }))?.job, null);
});

test("the route fails closed: with no check to run or a queue that can't write lists, nothing is flipped", async () => {
  const config = readConfig(fewest);
  const who: { caller: string } = { caller: "hub" };
  const asked: string[] = [];
  const plainChores = { request: async (job: string) => (asked.push(job), { refused: "no", status: 409 as const }), result: async () => null, latest: async () => null };
  const build = async (more: Record<string, unknown>) => {
    const app = Fastify();
    app.decorateRequest("caller", "none");
    app.addHook("onRequest", async (request) => {
      (request as { caller: string }).caller = who.caller;
    });
    await app.register(settingsRoutes, { prefix: "/settings", seen: config.settings?.seen, flip: true, features: config.features, jarvisSwitches: createJarvisSwitches(), guest: () => false, origins: [hubOrigin], ...more });
    return app;
  };
  const send = (app: Awaited<ReturnType<typeof build>>, url: string) => app.inject({ method: "POST", url, headers: json, payload: JSON.stringify(one("DAILY_SUMMARY", true)) });
  const noCheck = await build({ chores: plainChores });
  for (const url of ["/settings/flip", "/settings/check"]) {
    const reply = await send(noCheck, url);
    assert.deepEqual([reply.statusCode, reply.json()], [409, flipNotRunning], url);
  }
  await noCheck.close();
  const noLists = await build({ chores: plainChores, check: () => ({ ok: true, rows: [], general: null }) });
  const reply = await send(noLists, "/settings/flip");
  assert.deepEqual([reply.statusCode, reply.json()], [409, flipNotRunning]);
  assert.deepEqual(asked, [], "and the switch chore isn't asked for in its place");
  await noLists.close();
  let lists = 0;
  const failing = await build({ chores: { ...plainChores, apply: async () => (lists++, { refused: "no", status: 409 as const }) }, check: () => ({ ok: false, rows: [], general: { missing: [], wrong: [], with: [], other: true } }) });
  assert.equal((await send(failing, "/settings/flip")).statusCode, 409);
  assert.equal(lists, 0, "a list that fails the check is never handed to the queue");
  const sentLists: string[] = [];
  const odd = await build({ seen: { ...config.settings?.seen, WALL_CITY_STANDBY: { value: "set", given: true } }, chores: { ...plainChores, apply: async (changes: readonly { key: string }[]) => (sentLists.push(changes.map((change) => change.key).join(",")), { refused: "no", status: 409 as const }) }, check: () => ({ ok: true, rows: [], general: null }) });
  for (const url of ["/settings/flip", "/settings/check"]) {
    const turned = await odd.inject({ method: "POST", url, headers: json, payload: JSON.stringify({ changes: [{ key: "DAILY_SUMMARY", on: true }, { key: "WALL_CITY_STANDBY", on: true }] }) });
    assert.deepEqual([turned.statusCode, turned.json()], [409, { error: "WALL_CITY_STANDBY is set to something that isn't on or off, so it's put right by hand, in the hub's settings file on the server", key: "WALL_CITY_STANDBY" }], `${url}: a switch whose line holds something else is never flipped, since the runner would refuse the whole list`);
  }
  assert.deepEqual(sentLists, []);
  await odd.close();
  for (const caller of ["wall", "jarvis", "deckbuilder", "location", "none"]) {
    who.caller = caller;
    for (const url of ["/settings/flip", "/settings/check"]) {
      const turned = await send(failing, url);
      assert.deepEqual([turned.statusCode, turned.json()], [403, flipCallers], `${caller} ${url}`);
    }
  }
  await failing.close();
});

test("a row with no button says why in plain words, from the rule the setting already has; a row with a button, and every row when nothing is tapped from the phone, says nothing", () => {
  const config = readConfig({ ...fewest, TALK: "on", GMAIL: "on", GOOGLE_CLIENT_ID: "123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "GOCSPX-0123456789abcdef", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_LOW_POWER: "on" });
  assert.ok(config.settings !== undefined);
  const seen = { ...config.settings.seen, WALL_CITY_STANDBY: { value: "set", given: true }, RECAP_SUNDAY: { value: "set", given: true } };
  const page = settingsPage(seen, config.features, null, true);
  const rows = page.hub.groups.flatMap((group) => group.rows);
  const why = (key: string) => rows.find((one) => one.key === key)?.why;
  assert.deepEqual([why("CHORES"), why("SWITCHES")], [noTapNever, noTapNever], "the two the hub couldn't switch back on");
  assert.deepEqual([why("SESSIONS"), why("GOOGLE_CALENDAR"), why("DIARY")], [noTapOffOnly, noTapOffOnly, noTapOffOnly], "a door that's shut, whether a main switch or not");
  assert.deepEqual([why("TALK"), why("GMAIL"), why("DAILY_SUMMARY"), why("WALL_LOW_POWER")], [undefined, undefined, undefined, undefined], "a row with a button has no reason");
  assert.deepEqual([why("FORECAST_SOURCE"), why("WALL_GLOW"), why("WALL_SPEAKING"), why("XBOX_API_BASE")], [noTapChoice, noTapChoice, noTapChoice, noTapChoice], "a choice of words isn't on or off");
  assert.deepEqual([why("LOGIN_GUARD"), why("SETTINGS_FLIP"), why("DEALS_AI"), why("TRAIN_EXPLORER_STANDIN")], [noTapDesk, noTapDesk, noTapDesk, noTapDesk]);
  assert.deepEqual([why("WALL_CITY_STANDBY"), why("RECAP_SUNDAY")], [noTapUnread, noTapUnread], "a line that isn't on or off, whichever way the phone could have switched it");
  assert.ok(rows.every((one) => one.tap !== ("why" in one)), "every row has a button or a reason, never both and never neither");
  assert.ok(rows.every((one) => !("why" in one) || one.why === noTapWhy(one.key, config.features, seen)));
  for (const entry of hubSettings) {
    const now = switchState(entry.key, config.features, seen);
    assert.equal(noTapWhy(entry.key, config.features, seen) === null, now !== null && phoneTap(entry.key, !now).allowed, entry.key);
  }
  assert.equal(noTapWhy("NOT_A_SETTING", config.features, seen), null);
  for (const words of [noTapNever, noTapChoice, noTapDesk, noTapOffOnly, noTapUnread]) {
    assert.ok(words.length <= 160 && /^[A-Z].*\.$/.test(words), words);
    assert.doesNotMatch(words, /[A-Z]{3}|403|chore|registry|\.env/, "plain words, with no key name or file name");
  }
  assert.equal(new Set([noTapNever, noTapChoice, noTapDesk, noTapOffOnly, noTapUnread]).size, 5);
  for (const words of [noTapNever, noTapChoice, noTapDesk, noTapOffOnly, noTapUnread]) assert.match(words, /by hand/, words);
  for (const words of [noTapChoice, noTapDesk, noTapOffOnly, noTapUnread, offOnlyWarning]) assert.match(words, /by hand, in the hub's settings file on the server\.$/, "and where");
  const off = settingsPage(seen, { ...config.features, switches: false }, null, true);
  const untapped = settingsPage(seen, config.features, null);
  for (const one of [off, untapped]) assert.ok(one.hub.groups.flatMap((group) => group.rows).every((each) => !("why" in each)), "with nothing tapped from the phone the rows are exactly as before");
  const his = settingsPage(seen, config.features, { switches: [["JARVIS_EARS", "wake"]], ageMs: 0 }, true);
  assert.ok(his.jarvis?.groups.flatMap((group) => group.rows).every((each) => !("why" in each)), "Jarvis's rows have one sentence for all of them on the page, not one each");
  assert.deepEqual([settingsPage(seen, config.features, null, true, true).jarvisSoon, "jarvisSoon" in settingsPage(seen, config.features, null, true), "jarvisSoon" in his, "jarvisSoon" in settingsPage(seen, config.features, { switches: [], ageMs: 0 }, true, true)], [true, false, false, false]);
});

const pageId = (n: number) => n.toString(16).padStart(32, "0");

test("a request id is exactly 32 of 0 to 9 and a to f, once; the hub remembers 8 at most, for 10 minutes, and only those that started something", async () => {
  assert.equal(flipRequestHeader, "x-flip-request");
  assert.equal(flipRequestOf({}), undefined);
  assert.equal(flipRequestOf({ "x-flip-request": pageId(255) }), pageId(255));
  for (const bad of ["", "abc", pageId(1).slice(1), `${pageId(1)}0`, pageId(1).toUpperCase().replace("0", "A"), `${pageId(1).slice(1)}g`, `${pageId(1).slice(1)}\n`, ` ${pageId(1).slice(1)}`, [pageId(1), pageId(1)], 5, null]) assert.equal(flipRequestOf({ "x-flip-request": bad }), null, JSON.stringify(bad));
  assert.deepEqual([flipRequestsKept, flipRequestMs], [8, 600_000]);
  const repeats = createFlipRepeats<{ id: string }>();
  assert.equal(repeats.find(pageId(1), "a", 0), undefined);
  for (let n = 1; n <= 8; n++) repeats.keep(pageId(n), "a", Promise.resolve({ id: `${n}` }), n);
  assert.equal(repeats.size(), 8);
  assert.deepEqual(await repeats.find(pageId(1), "a", 10), { id: "1" });
  assert.equal(repeats.find(pageId(1), "b", 10), "other");
  repeats.keep(pageId(9), "a", Promise.resolve({ id: "9" }), 10);
  assert.equal(repeats.size(), 8, "a ninth pushes the oldest out");
  assert.equal(repeats.find(pageId(1), "a", 10), undefined);
  assert.deepEqual(await repeats.find(pageId(2), "a", 10), { id: "2" });
  assert.deepEqual(await repeats.find(pageId(2), "a", 2 + flipRequestMs - 1), { id: "2" });
  assert.equal(repeats.find(pageId(2), "a", 2 + flipRequestMs), undefined, "10 minutes on it's forgotten");
  assert.equal(repeats.size(), 7);
  assert.equal(repeats.find(pageId(9), "a", 5), undefined, "and a clock that went backwards forgets too");
  const fresh = createFlipRepeats<{ id: string }>();
  fresh.keep(pageId(1), "a", Promise.resolve(null), 0);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(fresh.size(), 0, "a request that started nothing isn't remembered");
  fresh.keep(pageId(2), "a", Promise.reject(new Error("the queue failed")), 0);
  assert.equal(await fresh.find(pageId(2), "a", 0), null);
  assert.equal(fresh.size(), 0, "nor one that failed");
  for (let n = 0; n < 1000; n++) fresh.keep(pageId(n), "a", new Promise(() => {}), 0);
  assert.equal(fresh.size(), 8, "however many arrive while the first are still being taken");
});

test("a repeat of the same request with the same id gets the first one's answer and starts nothing; without an id it is as before", async () => {
  const { app, modes, waiting, flip } = await hubWith();
  const id = { [flipRequestHeader]: pageId(1) };
  const mine = { cookies: phone, headers: { ...own, ...id } };
  for (const bad of ["abc", pageId(1).toUpperCase().replace(/0/g, "A"), `${pageId(1)}0`]) {
    const refused = await flip(one("DAILY_SUMMARY", true), { cookies: phone, headers: { ...own, [flipRequestHeader]: bad } });
    assert.deepEqual([refused.statusCode, refused.json()], [400, flipRequestBad], bad);
  }
  assert.deepEqual(await waiting(), [], "an id that isn't one changes nothing");
  const already = await flip(one("MORNING", true), mine);
  assert.deepEqual([already.statusCode, already.json()], [409, { error: "MORNING is already on", key: "MORNING" }]);
  const first = await flip(one("DAILY_SUMMARY", true), mine);
  assert.equal(first.statusCode, 200, "a refusal isn't remembered, so the same id can still ask");
  assert.deepEqual([first.json().id, first.json().job], ["0000000000000000", applyJob]);
  const again = await flip(one("DAILY_SUMMARY", true), mine);
  assert.deepEqual([again.statusCode, again.body], [200, first.body], "byte for byte the first answer");
  assert.deepEqual(await waiting(), ["0000000000000000.job"], "and no second chore");
  const fromHub = await flip(one("DAILY_SUMMARY", true), { headers: { ...hub, ...id } });
  assert.deepEqual([fromHub.statusCode, fromHub.json()], [409, { error: "A chore is already waiting for the runner to pick it up" }], "the same id from the hub's token isn't the login's request: it's checked from the start and never gets the login's answer");
  assert.deepEqual(await waiting(), ["0000000000000000.job"]);
  const other = await flip(one("MORNING", false), mine);
  assert.deepEqual([other.statusCode, other.json()], [400, flipRequestReused], "the same id with other changes is refused");
  const bare = await flip(one("DAILY_SUMMARY", true));
  assert.deepEqual([bare.statusCode, bare.json()], [409, { error: "A chore is already waiting for the runner to pick it up" }], "with no id a repeat is refused in the chores' own words, as before");
  const fresh = await flip(one("DAILY_SUMMARY", true), { cookies: phone, headers: { ...own, [flipRequestHeader]: pageId(2) } });
  assert.equal(fresh.statusCode, 409, "and so is the same list under a new id");
  const his = await flip(one("DAILY_SUMMARY", true), { headers: { ...jarvis, ...id } });
  assert.deepEqual([his.statusCode, his.json()], [403, flipCallers], "knowing the id opens nothing for Jarvis");
  assert.equal((await flip(one("DAILY_SUMMARY", true), { headers: { ...wall, ...id } })).statusCode, 401);
  const elsewhere = await flip(one("DAILY_SUMMARY", true), { cookies: phone, headers: { origin: "https://elsewhere.example", "sec-fetch-site": "cross-site", ...id } });
  assert.deepEqual([elsewhere.statusCode, elsewhere.json()], [403, flipElsewhere], "nor for another site");
  const check = await app.inject({ method: "POST", url: "/settings/check", headers: { ...json, ...own, [flipRequestHeader]: "abc" }, cookies: phone, payload: JSON.stringify(one("MORNING", false)) });
  assert.equal(check.statusCode, 200, "the check takes no id and ignores one");
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const guest = await flip(one("DAILY_SUMMARY", true), mine);
  assert.deepEqual([guest.statusCode, guest.json()], [403, flipGuest], "and a repeat in guest mode is turned away like any other");
  assert.deepEqual(await waiting(), ["0000000000000000.job"]);
  await app.close();
  const off = await hubWith({ SETTINGS_FLIP: "off" });
  const shut = await off.flip(one("DAILY_SUMMARY", true), { cookies: phone, headers: { ...own, [flipRequestHeader]: "abc" } });
  assert.deepEqual([shut.statusCode, shut.json()], [404, flipOff], "with flipping off the id is never looked at");
  await off.app.close();
});

test("two of the same request at once start one apply and both get its answer; one the queue refused is tried again, once however many came; the id is never logged; 10 minutes on it's a new request", async () => {
  const config = readConfig(fewest);
  const lines: string[] = [];
  let clock = 1_000_000;
  let applies = 0;
  let release: (given: { id: string; job: string; requestedAt: string } | { refused: string; status: 409 }) => void = () => {};
  const chores = { request: async () => ({ refused: "no", status: 409 as const }), result: async () => null, latest: async () => null, apply: () => (applies++, new Promise<{ id: string; job: string; requestedAt: string } | { refused: string; status: 409 }>((resolve) => (release = resolve))) };
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => void lines.push(line) } } });
  app.decorateRequest("caller", "hub");
  await app.register(settingsRoutes, { prefix: "/settings", seen: config.settings?.seen, flip: true, features: config.features, jarvisSwitches: createJarvisSwitches(), guest: () => false, origins: [hubOrigin], chores, check: () => ({ ok: true, rows: [], general: null }), now: () => clock });
  const send = (id: string, body: unknown = one("DAILY_SUMMARY", true)) => app.inject({ method: "POST", url: "/settings/flip", headers: { ...json, [flipRequestHeader]: id }, payload: JSON.stringify(body) });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const applied = async (count: number) => {
    for (let turn = 0; turn < 500 && applies < count; turn++) await settle();
    assert.equal(applies, count);
  };
  const both = [send(pageId(7)), send(pageId(7))];
  await applied(1);
  await settle();
  await settle();
  assert.equal(applies, 1, "the second waits for the first rather than asking the queue again");
  release({ id: "00000000000000aa", job: applyJob, requestedAt: "2026-01-01T00:00:00.000Z" });
  const answers = await Promise.all(both);
  assert.deepEqual(answers.map((reply) => [reply.statusCode, reply.body]), [[200, answers[0].body], [200, answers[0].body]]);
  assert.equal(answers[0].json().id, "00000000000000aa");
  assert.equal(applies, 1);
  clock += flipRequestMs - 1;
  assert.equal((await send(pageId(7))).body, answers[0].body);
  assert.equal(applies, 1);
  clock += 1;
  const later = send(pageId(7));
  await applied(2);
  release({ refused: "A chore is already waiting for the runner to pick it up", status: 409 });
  assert.deepEqual([(await later).statusCode, (await later).json()], [409, { error: "A chore is already waiting for the runner to pick it up" }], "10 minutes on, the id is a new request");
  const retried = send(pageId(7));
  await applied(3);
  release({ id: "00000000000000bb", job: applyJob, requestedAt: "2026-01-01T00:10:00.000Z" });
  assert.equal((await retried).json().id, "00000000000000bb", "a request the queue refused wasn't remembered, so the same id asks again");
  assert.equal(applies, 3);
  const three = [send(pageId(8)), send(pageId(8)), send(pageId(8))];
  await applied(4);
  for (let turn = 0; turn < 10; turn++) await settle();
  release({ refused: "A chore is already waiting for the runner to pick it up", status: 409 });
  await applied(5);
  for (let turn = 0; turn < 10; turn++) await settle();
  assert.equal(applies, 5, "three at once and the queue refused the first: one of the others asks again and the last waits for it");
  release({ id: "00000000000000cc", job: applyJob, requestedAt: "2026-01-01T00:10:00.000Z" });
  const thrice = await Promise.all(three);
  assert.deepEqual(thrice.map((reply) => reply.statusCode), [409, 200, 200]);
  assert.deepEqual([thrice[1].json().id, thrice[2].body], ["00000000000000cc", thrice[1].body]);
  assert.equal(applies, 5);
  const logged = lines.join("");
  assert.equal(logged.includes(pageId(7)), false, "the page's id is in no log line");
  assert.equal(logged.includes(pageId(8)), false);
  assert.equal(logged.includes(flipRequestHeader), false);
  assert.equal(lines.filter((line) => line.includes("came again")).length, 3);
  assert.match(lines.find((line) => line.includes("came again")) ?? "", /"flip":\{"repeat":true,"caller":"hub","id":"00000000000000aa"\}/);
  await app.close();
});

test("a copy waits for at most two earlier answers, so kept answers that keep saying the first started nothing can't hold the route: it's checked from the start, as after a refusal, and an id used for other changes is still refused", async () => {
  assert.equal(flipRepeatRounds, 2);
  const config = readConfig(fewest);
  let applies = 0;
  const chores = { request: async () => ({ refused: "no", status: 409 as const }), result: async () => null, latest: async () => null, apply: async () => (applies++, { id: "00000000000000dd", job: applyJob, requestedAt: "2026-01-01T00:00:00.000Z" }) };
  const tried = async (answers: (Promise<null> | "other")[]) => {
    let finds = 0;
    let kept = 0;
    const repeats: FlipRepeats<{ id: string; job: string; requestedAt: string }> = { find: () => answers[Math.min(finds++, answers.length - 1)], keep: () => void kept++, size: () => 1 };
    const app = Fastify();
    app.decorateRequest("caller", "hub");
    await app.register(settingsRoutes, { prefix: "/settings", seen: config.settings?.seen, flip: true, features: config.features, jarvisSwitches: createJarvisSwitches(), guest: () => false, origins: [hubOrigin], chores, check: () => ({ ok: true, rows: [], general: null }), repeats });
    const reply = await app.inject({ method: "POST", url: "/settings/flip", headers: { ...json, [flipRequestHeader]: pageId(9) }, payload: JSON.stringify(one("DAILY_SUMMARY", true)) });
    await app.close();
    return { reply, finds, kept };
  };
  const settled = Array.from({ length: 10 }, () => Promise.resolve(null));
  const { reply, finds, kept } = await tried([...settled, "other"]);
  assert.deepEqual([reply.statusCode, reply.json().id], [200, "00000000000000dd"]);
  assert.deepEqual([finds, applies, kept], [3, 1, 1], "two answers waited for, a third look, then one apply");
  const reused = await tried([Promise.resolve(null), Promise.resolve(null), "other"]);
  assert.deepEqual([reused.reply.statusCode, reused.reply.json()], [400, flipRequestReused]);
  assert.equal(applies, 1);
});
