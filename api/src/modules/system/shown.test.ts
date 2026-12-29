import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { featuresShown } from "./shown.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "test-qbit-key", JELLYFIN_API_KEY: "test-jellyfin-key", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", LOGIN_GUARD: "off" };
const config = readConfig(env);
const noTracker = { devices: { on: false, ping: false }, explorer: { on: false }, houseMap: undefined };

async function featuresOf(more: Partial<typeof config>): Promise<Record<string, unknown>> {
  const app = await buildApp({ logger: false, config: { ...config, ...more } });
  const reply = await app.inject({ method: "GET", url: "/system/features", headers: { authorization: "Bearer test-token-0123456789abcdef0123456789" } });
  await app.close();
  assert.equal(reply.statusCode, 200);
  return reply.json() as Record<string, unknown>;
}

const always = { devices: true, explorer: true, houseMap: true, spend: true, connections: true, countdowns: true, phoneInbox: true, diagnostics: true, labNotebook: true, settings: true, settingsGeneral: true, search: true, routines: true, goodnight: true, recap: true, timings: true, lists: true, canvas: true, wrapped: true, shared: true };

test("with every switch off and nothing set the features list is the config's features and what's built in and needs nothing, exactly", async () => {
  assert.deepEqual(featuresShown(config, false), { ...config.features, ...always });
  assert.deepEqual(await featuresOf({}), { ...config.features, ...always, phrases: true, parts: true, dogLog: true });
  assert.deepEqual(featuresShown(config, true), { ...config.features, ...always, loginSessions: true });
});

test("with UPDATE_WATCH on the features list says imageUpdates, so the phone page asks for the card only then", async () => {
  assert.equal("imageUpdates" in (await featuresOf({})), false);
  assert.equal((await featuresOf({ updateWatch: { on: true } })).imageUpdates, true);
  assert.equal(featuresShown({ ...config, updateWatch: { on: true } }, false).imageUpdates, true);
});

test("with DECK on the features list says deck, so the phone page asks for GET /deck only then", async () => {
  assert.equal("deck" in (await featuresOf({})), false);
  assert.equal((await featuresOf({ deck: { on: true, keys: 6 } })).deck, true);
});

test("with EXPLAIN on the features list says explain, so the phone page asks for GET /explain/latest only then", async () => {
  assert.equal("explain" in (await featuresOf({})), false);
  assert.equal((await featuresOf({ features: { ...config.features, chores: true }, explain: { on: true } })).explain, true);
});

test("with NFC on the features list says nfc, so the phone page asks for GET /nfc only then", async () => {
  assert.equal("nfc" in (await featuresOf({})), false);
  assert.equal((await featuresOf({ nfc: { on: true } })).nfc, true);
});

test("with the device tracker the features list says devices, so the phone asks for GET /devices only then", async () => {
  assert.equal("devices" in (await featuresOf(noTracker)), false);
  assert.equal((await featuresOf({ devices: { on: true, ping: false } })).devices, true);
});

test("a phone page left open from before still reads devicesR9 and projectsR9, each true with its own part on and the wall there", async () => {
  const devices = { devices: { on: true, ping: false } };
  const projects = { projects: { repos: [], token: "github_pat_not_real" } };
  const walled = { features: { ...config.features, wall: true } };
  for (const more of [{}, devices, projects, walled]) assert.deepEqual(["devicesR9", "projectsR9"].filter((key) => key in featuresShown({ ...config, ...noTracker, ...more }, false)), [], JSON.stringify(more));
  const both = featuresShown({ ...config, ...devices, ...projects, ...walled }, false);
  assert.deepEqual([both.devicesR9, both.projectsR9], [true, true]);
});

test("with the explorer the features list says explorer, so the phone asks for GET /explorer only then", async () => {
  assert.equal("explorer" in (await featuresOf({ ...noTracker, devices: { on: true, ping: false } })), false);
  assert.equal((await featuresOf({ devices: { on: true, ping: false }, explorer: { on: true } })).explorer, true);
});

test("with HOUSE_MAP on the features list says houseMap, so the phone asks for GET /house-map only then", async () => {
  assert.equal("houseMap" in (await featuresOf({ ...noTracker, devices: { on: true, ping: false } })), false);
  assert.equal((await featuresOf({ devices: { on: true, ping: false }, houseMap: { on: true } })).houseMap, true);
  assert.equal("houseMap" in featuresShown({ ...config, ...noTracker, houseMap: { on: true } }, false), false, "never without the device tracker");
});

test("with ROOM_TWIN on the features list says roomTwin, so the phone shows its card only then, with or without the device tracker", async () => {
  assert.equal("roomTwin" in (await featuresOf({})), false);
  assert.equal((await featuresOf({ roomTwin: { on: true } })).roomTwin, true);
});

test("with PLAY_TIME on and Steam or Xbox on the features list says playTime, so the phone asks for GET /playtime only then", () => {
  const steam = { on: true as const, key: "0123456789ABCDEF0123456789ABCDEF", id: "76561190000000000" };
  assert.equal("playTime" in featuresShown(config, false), false);
  assert.equal("playTime" in featuresShown({ ...config, playTime: { on: true } }, false), false);
  assert.equal("playTime" in featuresShown({ ...config, steam }, false), false);
  assert.equal(featuresShown({ ...config, steam, playTime: { on: true } }, false).playTime, true);
});

test("with PROJECTS set the features list says projects, so the phone asks for GET /projects only then", async () => {
  assert.equal("projects" in (await featuresOf({})), false);
  assert.equal((await featuresOf({ projects: { repos: ["alpha/one"], token: "github_pat_not_real" } })).projects, true);
  assert.equal((await featuresOf({ projects: { repos: [], token: "github_pat_not_real" } })).projects, true, "the token alone, for every repo it can read");
});

test("with GOOGLE_CALENDAR on the features list says calendar, so the phone asks for GET /calendar only then", () => {
  const google = { on: true as const, clientId: "1234-abc.apps.googleusercontent.com", clientSecret: "GOCSPX-not-real-secret", scopes: [], calendar: false, gmail: false, youtube: false };
  assert.equal("calendar" in featuresShown(config, false), false);
  assert.equal("calendar" in featuresShown({ ...config, google }, false), false);
  assert.equal(featuresShown({ ...config, google: { ...google, calendar: true } }, false).calendar, true);
});

test("with GMAIL on the features list says mail, so the phone asks for GET /mail only then", () => {
  const google = { on: true as const, clientId: "1234-abc.apps.googleusercontent.com", clientSecret: "GOCSPX-not-real-secret", scopes: [], calendar: true, gmail: false, youtube: false };
  assert.equal("mail" in featuresShown({ ...config, google }, false), false);
  assert.equal(featuresShown({ ...config, google: { ...google, gmail: true } }, false).mail, true);
});

test("with WALL_CAST on (it needs WALL) the features list says cast, so the phone shows its Cast card only then", async () => {
  assert.equal("cast" in (await featuresOf({})), false);
  assert.equal("cast" in featuresShown({ ...config, wall: { ...config.wall, cast: true } }, false), false);
  assert.equal("cast" in featuresShown({ ...config, features: { ...config.features, wall: true } }, false), false);
  assert.equal((await featuresOf({ features: { ...config.features, wall: true }, wall: { ...config.wall, cast: true } })).cast, true);
});

test("with the wand (it needs the wall) the features list says wand, so the phone asks for GET /wand/state only then", async () => {
  assert.equal("wand" in (await featuresOf({})), false);
  assert.equal("wand" in featuresShown({ ...config, wall: { ...config.wall, wand: true } }, false), false);
  assert.equal("wand" in featuresShown({ ...config, features: { ...config.features, wall: true } }, false), false);
  assert.equal((await featuresOf({ features: { ...config.features, wall: true }, wall: { ...config.wall, wand: true } })).wand, true);
});

test("with HANDS on (it needs the wall) the features list says hands, so the camera page sends a grab, a throw and a stretch only then", async () => {
  const wall = { features: { ...config.features, wall: true }, wall: { ...config.wall, wand: true } };
  assert.equal("hands" in (await featuresOf({})), false);
  assert.equal("hands" in (await featuresOf(wall)), false);
  assert.equal("hands" in featuresShown({ ...config, wall: { ...config.wall, wand: true, hands: true } }, false), false);
  assert.equal("hands" in featuresShown({ ...config, features: { ...config.features, wall: true }, wall: { ...config.wall, hands: true } }, false), false);
  assert.equal((await featuresOf({ ...wall, wall: { ...wall.wall, hands: true } })).hands, true);
});

test("with FOOTBALL on the features list says football, so the phone asks for GET /football only then", () => {
  assert.equal("football" in featuresShown(config, false), false);
  assert.equal(featuresShown({ ...config, football: { on: true, key: "0123456789abcdef0123456789abcdef", team: 1001, competition: "PL", motd: [{ day: "sat", minutes: 1350 }], unlockMinutes: 90 } }, false).football, true);
});

test("with the deal watcher's page there the features list says dealsPage, so the phone asks for GET /deals/page only then", () => {
  assert.equal("dealsPage" in featuresShown(config, false), false);
  assert.equal(featuresShown({ ...config, features: { ...config.features, deals: true }, deals: { ...config.deals, page: true } }, false).dealsPage, true);
  assert.equal("dealsPage" in featuresShown({ ...config, features: { ...config.features, deals: false }, deals: { ...config.deals, page: true } }, false), false);
});

test("with CONNECTIONS on the features list says connections, so the wall and phone know the page is there", () => {
  assert.equal("connections" in featuresShown({ ...config, connections: undefined }, false), false);
  assert.equal(featuresShown({ ...config, connections: { on: true } }, false).connections, true);
});

test("with COMMUTE_STATS on (it needs TRAIN_ALERTS) the features list says commute, so the phone asks for GET /commute only then", () => {
  assert.equal("commute" in featuresShown({ ...config, commute: { on: true } }, false), false);
  assert.equal("commute" in featuresShown({ ...config, features: { ...config.features, trainAlerts: true } }, false), false);
  assert.equal(featuresShown({ ...config, commute: { on: true }, features: { ...config.features, trainAlerts: true } }, false).commute, true);
});

test("with DIAGNOSTICS on the features list says diagnostics, so the wall and phone know the page is there", () => {
  assert.equal("diagnostics" in featuresShown({ ...config, diagnostics: undefined }, false), false);
  assert.equal(featuresShown({ ...config, diagnostics: { on: true } }, false).diagnostics, true);
});

test("the hub's half of nine pairs is on the features list, each only while the hub would really do it, so Jarvis can go by the hub's switch", async () => {
  const steam = { on: true as const, key: "0123456789ABCDEF0123456789ABCDEF", id: "76561190000000000" };
  const topic = { ...config, features: { ...config.features, reminders: true } };
  const walled = { ...config, features: { ...config.features, wall: true } };
  const cases: [string, typeof config, typeof config][] = [
    ["remindersLater", { ...topic, remindersLater: { on: true } }, { ...config, remindersLater: { on: true } }],
    ["lockdown", { ...config, lockdown: { on: true, suggest: false } }, config],
    ["wallPins", { ...walled, wall: { ...config.wall, pins: true } }, { ...config, wall: { ...config.wall, pins: true } }],
    ["achievements", { ...config, achievements: { on: true }, steam }, { ...config, achievements: { on: true } }],
    ["timings", config, { ...config, timings: undefined }],
    ["spend", config, { ...config, spend: { on: false } }],
    ["recapSunday", { ...config, recap: { on: true, sunday: true } }, { ...config, recap: { on: true, sunday: false } }],
    ["patterns", { ...config, patterns: { on: true } }, config],
    ["teach", { ...config, teach: { repo: "alpha/one" } }, config],
  ];
  for (const [key, on, off] of cases) {
    assert.equal((featuresShown(on, false) as Record<string, unknown>)[key], true, key);
    assert.equal(key in featuresShown(off, false), false, `${key}: left out, never false, so an older hub and one with it off look the same`);
  }
  assert.equal((await featuresOf({})).timings, true, "and the route sends them");
});
