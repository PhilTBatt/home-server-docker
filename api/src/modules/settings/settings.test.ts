import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { featureLabels, readConfig, switchKeys, type SwitchFeature } from "../../config.js";
import { createModes } from "../modes/modes.js";
import { createJarvisSwitches } from "../wall/switchboard.js";
import { howGroups } from "../wall/how.js";
import { notSwitches } from "./check.js";
import { jarvisOtherGroup, settingsPage } from "./page.js";
import { hubSettings, isOn, jarvisNames, seenOf, settingCategories, settingSet, settingUnset, settingWord } from "./registry.js";
import { settingsGuest, settingsOff, settingsReaders, settingsRoutes } from "./routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "on", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const src = join(import.meta.dirname, "..", "..", "..", "src");

const readByOthers = ["MCP_HIDE_OFF", "MCP_HEARING"];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? sources(join(dir, one.name)) : one.name.endsWith(".ts") && !one.name.endsWith(".test.ts") ? [join(dir, one.name)] : []));
}

const notSettings = ["NFKC"];

function settingFiles(): string[] {
  return sources(src).filter((file) => file.endsWith("config.ts") || /(?:^|[/-])settings\.ts$/.test(file));
}

function namesQuoted(text: string): string[] {
  return [...text.matchAll(/"([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*)"/g)].map(([, name]) => name).filter((name) => !notSettings.includes(name));
}

function namesRead(text: string): string[] {
  const byReader = [...text.matchAll(/\b(?:read|readChoice|readSwitch|readStation|value|mediaSwitch|onOrOff|switchOf|toggle|needed|url|coordinate)\(\s*"([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*)"/g)].map(([, name]) => name);
  const byEnv = [...text.matchAll(/\benv(?:\.([A-Z][A-Z0-9_]+)|\["([A-Z][A-Z0-9_]+)"\])/g)].map(([, dotted, quoted]) => dotted ?? quoted);
  return [...byReader, ...byEnv];
}

test("every setting the hub reads is either on the switch list or on the list of things that aren't switches, so a new one has to be put somewhere", () => {
  const keys = new Set(hubSettings.map((entry) => entry.key));
  const others = new Set(notSwitches);
  const read = new Set(sources(src).flatMap((file) => namesRead(readFileSync(file, "utf8"))));
  for (const file of settingFiles()) for (const name of namesQuoted(readFileSync(file, "utf8"))) read.add(name);
  for (const key of Object.values(switchKeys)) read.add(key);
  assert.ok(settingFiles().length >= 40, `${settingFiles().length} files that read settings`);
  assert.ok(read.size > 280, `${read.size} setting names found in the hub's source`);
  assert.deepEqual([...read].filter((name) => !keys.has(name) && !others.has(name)).sort(), [], "read by the hub, and in neither list: add it to hubSettings if it's on or off or one of a few fixed words, to notSwitches in check.ts if it's a key, a place, a time or a number, or to notSettings in this file if it isn't a setting's name at all (a code like UTC)");
  assert.deepEqual(notSwitches.filter((name) => keys.has(name)), [], "in both lists");
  assert.deepEqual(notSwitches.filter((name) => !read.has(name)), [], "on the not-a-switch list but no longer read");
  assert.deepEqual([...keys].filter((key) => !read.has(key) && !readByOthers.includes(key)).sort(), [], "on the switch list but no longer read by the hub");
  assert.deepEqual(namesRead('const a = value("NEW_THING"); const b = env.OTHER_THING ?? ""; const c = env["THIRD_THING"]; const d = onOrOff("FOURTH_THING");'), ["NEW_THING", "FOURTH_THING", "OTHER_THING", "THIRD_THING"], "a setting read through env or one of today's helpers is seen in any file");
  assert.deepEqual(namesQuoted('const a = brandNewHelper(env, "NEW_THING"); const b = stationOf(text, "OTHER_THING"); const c = text.normalize("NFKC");'), ["NEW_THING", "OTHER_THING"], "and in config.ts and the modules' settings files, any name in capitals in quotes is taken as a setting, whatever reads it");
});

test("the list is tidy: no setting twice, every category used and known, names short plain words, and nothing that looks like a key, an address or a place", () => {
  const keys = hubSettings.map((entry) => entry.key);
  assert.deepEqual(keys.filter((key, at) => keys.indexOf(key) !== at), []);
  const names = hubSettings.map((entry) => entry.name);
  assert.deepEqual(names.filter((name, at) => names.indexOf(name) !== at), [], "two settings with the same name can't be told apart on the page");
  const ids = settingCategories.map((category) => category.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const entry of hubSettings) {
    assert.ok(ids.includes(entry.category), `${entry.key} is in ${entry.category}`);
    assert.match(entry.key, /^[A-Z][A-Z0-9_]{1,40}$/);
    assert.ok(entry.name.length >= 3 && entry.name.length <= 48 && entry.name.trim() === entry.name && !/[<>{}"]/.test(entry.name), entry.name);
    assert.doesNotMatch(entry.key, /(TOKEN|KEY|SECRET|PASSWORD|URL|_ID|TOPIC|HOST|SSID|POSTCODE|LATITUDE|LONGITUDE|_FROM|_TO|REPOS?|CHANNELS|NAMES)$/, `${entry.key} looks like something that isn't a switch`);
    for (const word of entry.words ?? []) assert.match(word, settingWord, `${entry.key}'s word ${word} is one the page can show`);
  }
  for (const category of settingCategories) {
    const size = hubSettings.filter((entry) => entry.category === category.id).length;
    assert.ok(size > 0 && size <= 25, `${category.id} has ${size} settings: split it once it's over 25`);
    assert.ok(category.name.length <= 40 && category.about.length <= 120);
  }
  for (const [key, name] of Object.entries(jarvisNames)) {
    assert.match(key, /^JARVIS_[A-Z_]{2,30}$/);
    assert.ok(name.length >= 3 && name.length <= 48 && !/[<>{}"]/.test(name), name);
  }
  assert.deepEqual(howGroups.flatMap((group) => group.switches).filter((key) => jarvisNames[key] === undefined), [], "a switch of Jarvis's with no plain name");
});

test("a value is only ever on, off, one of that setting's own words, set or unset, and always a word the page will take", () => {
  const seen = seenOf({ WALL_LOW_POWER: "on", PARTY: "off", TRAM_RADAR: "live", TRAMS: "a-secret-typed-on-the-wrong-line", WALL_GLOW: "dim", PLANES: "", LOCATION: "sk-test-not-a-real-key", PROJECTOR_POWER: "wake-sleep", FOOTBALL_COMPETITION: "PL", XBOX_API_BASE: "https://xbl.example/api", FORECAST_SOURCE: "metoffice", WALL_CITY_STANDBY: " on ", REMINDERS: "on" }, { WALL_LOW_POWER: "on", PARTY: "off", WALL_GLOW: "dim", XBOX_API_BASE: "https://xbl.example/api", WALL_SPEAKING: "wobble", NFC: "off" });
  assert.deepEqual([seen.WALL_LOW_POWER, seen.PARTY, seen.TRAM_RADAR, seen.WALL_GLOW], [{ value: "on", given: true }, { value: "off", given: true }, { value: "live", given: true }, { value: "dim", given: true }]);
  assert.deepEqual([seen.PROJECTOR_POWER.value, seen.FOOTBALL_COMPETITION.value], ["wake-sleep", "PL"], "a word with a hyphen or capitals is still a word");
  assert.deepEqual(seen.FORECAST_SOURCE, { value: "metoffice", given: true }, "one of its own words shows even when the feature it belongs to is off and the hub never read it");
  assert.deepEqual([seen.TRAMS.value, seen.LOCATION.value], [settingSet, settingSet], "never the text itself");
  assert.deepEqual(seen.XBOX_API_BASE, { value: settingSet, given: true }, "an address is never shown, even when it's one the hub allows");
  assert.deepEqual(seen.WALL_CITY_STANDBY, { value: "on", given: true }, "spaces round a value don't hide it");
  assert.equal("REMINDERS" in seen, false, "what's built in isn't a switch, so a line left for one isn't shown");
  assert.deepEqual(seen.WALL_SPEAKING, { value: "wobble", given: false }, "with no line, the default the hub chose is shown, marked as not set");
  assert.deepEqual(seen.NFC, { value: "off", given: false });
  assert.deepEqual(seen.PLANES, { value: "off", given: false }, "an on-or-off switch with no line is off, as every one of them is unless set");
  assert.deepEqual(seen.FORECAST_SOURCE === undefined ? null : seenOf({}, {}).FORECAST_SOURCE, { value: settingUnset, given: false }, "a choice of words with no line, which the hub didn't read, is just unset: the page doesn't guess its default");
  assert.deepEqual([seenOf({}, {}).DISRUPTIONS_SOURCE, seenOf({}, {}).TRAIN_SHARE_VIEW, seenOf({}, {}).RTT_TOKEN_KIND, seenOf({}, {}).TRAM_RADAR].map((one) => one.value), ["board", "detailed", "access", "off"], "four choices are read by their own modules, which don't note what they chose, so the list says what a missing line means");
  assert.ok(readFileSync(join(src, "modules", "disruptions", "settings.ts"), "utf8").includes('sourceText === "" ? "board"') && readFileSync(join(src, "modules", "trainshare", "settings.ts"), "utf8").includes('viewText === "" ? "detailed"') && readFileSync(join(src, "modules", "rtt", "settings.ts"), "utf8").includes('kindText === "" ? "access"'), "and those are the modules' own defaults");
  for (const key of ["EBAY_ENVIRONMENT", "DEALS_AI"]) assert.deepEqual(seenOf({}, { [key]: "production" })[key], { value: settingUnset, given: false }, `${key} has no default: with its feature on a missing line stops the hub starting, so a missing line is never shown as a value`);
  assert.deepEqual(seenOf({}, {}).XBOX_API_BASE, { value: settingUnset, given: false }, "a setting that isn't on or off never reads off just because it has no line");
  assert.deepEqual(seenOf({}, { XBOX_API_BASE: "https://xbl.example/api" }).XBOX_API_BASE, { value: settingUnset, given: false }, "a default that's an address isn't shown either, and isn't called set when nothing was");
  assert.equal(seenOf({ WALL_GLOW: "blinding" }, { WALL_GLOW: "off" }).WALL_GLOW.value, settingSet, "a value the hub refused isn't shown, nor mistaken for the default");
  assert.ok(!JSON.stringify(seen).includes("secret") && !JSON.stringify(seen).includes("sk-test") && !JSON.stringify(seen).includes("xbl.example"));
  assert.deepEqual(Object.keys(seen).sort(), hubSettings.map((entry) => entry.key).sort(), "only settings on the list, so a key or a place can't ride along");
  for (const one of Object.values(seen)) assert.match(one.value, settingWord);
  assert.deepEqual(["on", "dim", "PL", "off", settingSet].map((value) => isOn({ value, given: true })), [true, true, true, false, false]);
  assert.deepEqual(["on", "once", "off", settingUnset].map((value) => isOn({ value, given: false })), [true, false, false, false], "a default that's a word, like how the phone rings, doesn't count as something switched on");
  const config = readFileSync(join(src, "config.ts"), "utf8");
  const required = [...[...config.matchAll(/\breadChoice\(\s*"([A-Z][A-Z0-9_]+)",\s*(?:\[[^\]]*\](?: as const)?|[A-Za-z]+),\s*([^)]+?)\)/g)].filter(([, , needed]) => needed.trim() !== "false").map(([, key]) => key), ...[...config.matchAll(/\breadSwitch\(\s*"([A-Z][A-Z0-9_]+)",\s*([^)]+)\)/g)].filter(([, , needed]) => needed.trim() !== "false").map(([, key]) => key)].sort();
  assert.deepEqual(required, ["DEALS_AI", "EBAY_ENVIRONMENT"], "the settings config.ts needs a line for whenever their feature is on");
  assert.deepEqual(hubSettings.filter((entry) => entry.needed === true).map((entry) => entry.key).sort(), required, "and exactly those are marked as having no default in the list");
  const lists = [...config.matchAll(/\breadChoice\(\s*"([A-Z][A-Z0-9_]+)",\s*\[([^\]]*)\]/g)];
  assert.ok(lists.length > 60, `${lists.length} choice lists written out in config.ts`);
  for (const [, key, words] of lists) for (const [, word] of words.matchAll(/"([^"]*)"/g)) assert.match(word, settingWord, `${key}'s choice ${word} must be a word the Switches page takes, or it shows as set`);
});

test("the page groups the hub's settings by category with counts, names a flip only for the switches a chore can flip and only while flipping is on, and groups Jarvis's as How Jarvis works does, by their plain names", () => {
  const config = readConfig({ ...fewest, WALL_LOW_POWER: "on", MORNING: "on", MORNING_AT: "06:45", CHORES: "on", SWITCHES: "on", NIGHTLY_TESTS: "off" });
  assert.ok(config.settings !== undefined);
  const page = settingsPage(config.settings.seen, config.features, null);
  assert.equal(page.jarvis, null);
  assert.deepEqual(page.hub.groups.map((group) => group.id), settingCategories.map((category) => category.id));
  assert.equal(page.hub.on + page.hub.off, hubSettings.length);
  const row = (key: string) => page.hub.groups.flatMap((group) => group.rows).find((one) => one.key === key);
  assert.deepEqual(row("WALL_LOW_POWER"), { key: "WALL_LOW_POWER", name: "low power for a slow screen", value: "on", given: true, on: true, flip: null, say: null, tap: false, warning: null }, "on, but not one a chore flips");
  assert.deepEqual(row("MORNING"), { key: "MORNING", name: "the wake-up in the morning", value: "on", given: true, on: true, flip: "switch-off-morning", say: "the morning", tap: false, warning: null });
  assert.deepEqual(["REMINDERS", "WALL", "SETTINGS"].map(row), [undefined, undefined, undefined], "what's built in has no row");
  assert.deepEqual([row("TALK")?.flip, row("TALK")?.say, row("TALK")?.name], [null, null, "talk to Jarvis from the phone"], "TALK is off, and no chore switches it on, so nothing says to ask for one");
  assert.deepEqual(["CHORES", "SWITCHES"].map((key) => [row(key)?.flip, row(key)?.say]), [["switch-off-chores", "dev chores"], ["switch-off-switches", "switch flipping"]], "while they're on, a chore can still switch them off");
  const byHand = ["CHORES", "SESSIONS", "TALK", "PROJECTOR", "SWITCHES"];
  for (const feature of Object.keys(switchKeys) as SwitchFeature[]) assert.equal(row(switchKeys[feature])?.say, row(switchKeys[feature])?.on === false && byHand.includes(switchKeys[feature]) ? null : featureLabels[feature], switchKeys[feature]);
  const talkOn = settingsPage(readConfig({ ...fewest, CHORES: "on", SWITCHES: "on", TALK: "on" }).settings?.seen ?? {}, config.features, null).hub.groups.flatMap((group) => group.rows).find((one) => one.key === "TALK");
  assert.deepEqual([talkOn?.flip, talkOn?.say], ["switch-off-talk", "talk to Jarvis"], "what to say is the name Jarvis knows it by, whatever the page calls it");
  assert.deepEqual(row("NFC"), { key: "NFC", name: "the Tags card, for trying NFC tags", value: "off", given: false, on: false, flip: null, say: null, tap: false, warning: null });
  assert.deepEqual(row("PROJECTOR_POWER"), { key: "PROJECTOR_POWER", name: "how the projector is turned on and off", value: "wake-sleep", given: false, on: false, flip: null, say: null, tap: false, warning: null });
  for (const group of page.hub.groups) assert.equal(group.on, group.rows.filter((one) => one.on).length, group.id);
  for (const one of page.hub.groups.flatMap((group) => group.rows)) assert.equal(one.flip !== null, (Object.values(switchKeys) as string[]).includes(one.key) && (one.on || !byHand.includes(one.key)), one.key);
  for (const one of page.hub.groups.flatMap((group) => group.rows)) assert.equal(one.say === null, one.flip === null, one.key);
  const noFlips = settingsPage(readConfig(fewest).settings?.seen ?? {}, readConfig(fewest).features, null);
  assert.ok(noFlips.hub.groups.flatMap((group) => group.rows).every((one) => one.flip === null && one.say === null), "with SWITCHES off nothing names a flip");
  const told = settingsPage(config.settings.seen, config.features, { switches: [["JARVIS_EARS", "wake"], ["JARVIS_CONVERSATION", "off"], ["JARVIS_NEW_ONE", "on"]], ageMs: 2000 });
  assert.ok(told.jarvis !== null);
  assert.deepEqual([told.jarvis.on, told.jarvis.off, told.jarvis.ageMs], [2, 1, 2000]);
  const talking = howGroups.find((group) => group.switches.includes("JARVIS_EARS"));
  assert.deepEqual(told.jarvis.groups.map((group) => group.id), [talking?.id, jarvisOtherGroup.id], "only groups with something in them, and a switch no group names yet still shows");
  assert.deepEqual(told.jarvis.groups[0].rows.map((one) => [one.key, one.name, one.value, one.given, one.on, one.flip]), [["JARVIS_EARS", jarvisNames.JARVIS_EARS, "wake", true, true, null], ["JARVIS_CONVERSATION", jarvisNames.JARVIS_CONVERSATION, "off", true, false, null]]);
  assert.deepEqual(told.jarvis.groups[1].rows.map((one) => one.name), ["new one"], "one with no plain name yet goes by its name in the file");
});

test("the Switches page is built in: the phone, the hub's token and Jarvis's read it, the wall's token and a guest don't, and with no list handed to it the route is a 404", async () => {
  for (const left of ["on", "off", "yes"]) assert.equal(readConfig({ ...fewest, SETTINGS: left }).settings?.on, true, left);
  const off = await buildApp({ logger: false, config: { ...readConfig(fewest), settings: undefined } });
  const none = await off.inject({ url: "/settings", headers: hub });
  assert.deepEqual([none.statusCode, none.json()], [404, settingsOff]);
  assert.ok(!("settings" in (await off.inject({ url: "/system/features", headers: hub })).json()));
  await off.close();
  const config = readConfig(fewest);
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const app = await buildApp({ logger: false, config, modes });
  assert.equal((await app.inject({ url: "/system/features", headers: hub })).json().settings, true);
  for (const who of [{ headers: hub }, { cookies: phone }, { headers: jarvis }]) {
    const reply = await app.inject({ url: "/settings", ...who });
    assert.equal(reply.statusCode, 200);
    assert.equal(reply.headers["cache-control"], "no-store");
    assert.equal(reply.json().hub.groups.length, settingCategories.length);
    assert.ok(!reply.body.includes(fewest.API_TOKEN) && !reply.body.includes(fewest.WALL_TOKEN) && !reply.body.includes("test-topic"), "no token or topic in it");
  }
  const walls = await app.inject({ url: "/settings", headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } });
  assert.equal(walls.statusCode, 401, "the lock turns the wall's token away before the route is reached");
  assert.equal((await app.inject({ url: "/settings" })).statusCode, 401);
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const guest = await app.inject({ url: "/settings", cookies: phone });
  assert.deepEqual([guest.statusCode, guest.json()], [403, settingsGuest]);
  await app.close();
});

test("the route checks who's asking for itself, so it doesn't lean on the lock alone: only the phone's login, the hub's token and Jarvis's", async () => {
  const config = readConfig(fewest);
  const who: { caller: string } = { caller: "none" };
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => {
    (request as { caller: string }).caller = who.caller;
  });
  await app.register(settingsRoutes, { prefix: "/settings", seen: config.settings?.seen, features: config.features, jarvisSwitches: createJarvisSwitches(), guest: () => false });
  for (const caller of ["wall", "deckbuilder", "location", "none"]) {
    who.caller = caller;
    const reply = await app.inject({ url: "/settings" });
    assert.deepEqual([reply.statusCode, reply.json()], [403, settingsReaders], caller);
  }
  for (const caller of ["login", "hub", "jarvis"]) {
    who.caller = caller;
    assert.equal((await app.inject({ url: "/settings" })).statusCode, 200, caller);
  }
  await app.close();
});
