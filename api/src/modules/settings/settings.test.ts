import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { featureLabels, readConfig, switchKeys, type Features } from "../../config.js";
import { createModes } from "../modes/modes.js";
import { createJarvisSwitches } from "../wall/switchboard.js";
import { howGroups } from "../wall/how.js";
import { jarvisOtherGroup, settingsPage } from "./page.js";
import { hubSettings, isOn, jarvisNames, seenOf, settingCategories, settingSet, settingUnset, settingWord } from "./registry.js";
import { settingsGuest, settingsOff, settingsReaders, settingsRoutes } from "./routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "on", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const src = join(import.meta.dirname, "..", "..", "..", "src");

const notSwitches = [
  "ADGUARD_PASSWORD", "ADGUARD_URL", "ADGUARD_USER", "API_TOKEN", "BACKUP_STALE_DAYS", "BEDTIME_FROM", "BEDTIME_UNTIL", "BESZEL_PASSWORD", "BESZEL_SYSTEM",
  "BESZEL_URL", "BESZEL_USER", "BINS_EVENING", "BINS_HOUSE", "BINS_JOBS_URL", "BINS_POSTCODE", "BINS_PREMISES_URL", "BINS_STREET", "CATCH_UP_GITHUB_TOKEN",
  "CATCH_UP_REPOS", "DECKBUILDER_TOKEN", "DECK_KEYS", "DISRUPTIONS_EVENING", "DISRUPTIONS_KEY", "DISRUPTIONS_MORNING", "DISRUPTIONS_URL", "EBAY_CLIENT_ID",
  "EBAY_CLIENT_SECRET", "FIND_PHONE_SECONDS", "FOOTBALL_KEY", "FOOTBALL_MOTD", "FOOTBALL_TEAM", "FOOTBALL_UNLOCK_MINUTES", "FORECAST_LATITUDE", "FORECAST_LONGITUDE",
  "GITHUB_TOKEN", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "HEALTHCHECK_URL", "HOME_PHONE", "HUB_HOSTNAME", "JARVIS_API_TOKEN", "JELLYFIN_API_KEY", "KUMA_STATUS_PAGE",
  "KUMA_URL", "LAB_STANDIN", "LEAVE_APP_URL", "LEAVE_PLACES", "LEAVE_SPARE_MINUTES", "LEAVE_TRAIN", "LEAVE_WALK_MINUTES", "LIBRARY_GENRES", "LIBRARY_JELLYFIN_TOKEN",
  "LIBRARY_JELLYFIN_URL", "LIBRARY_JELLYFIN_USER", "LIBRARY_YOUTUBE_CHANNELS", "LOCATION_KEEP_DAYS", "LOCATION_LAN", "LOCATION_TOKEN", "METOFFICE_API_KEY",
  "MORNING_AT", "MORNING_DAYS", "NIGHTLY_TESTS_AT", "NOTIFY_BATCH_MINUTES", "NTFY_TOPIC", "OFFICE_DAYS", "PLANES_KEY", "PLANES_RADIUS_KM", "PROJECTOR_HOST",
  "PROJECTOR_TVS", "PROJECTS", "PROJECTS_GITHUB_TOKEN", "QBIT_API_KEY", "RADARR_API_KEY", "RADARR_URL", "RAIL_ARRIVALS_KEY", "RAIL_DATA_KEY", "RAIL_RADAR_BOX",
  "RAIL_RADAR_EVERY_MINUTES", "RAIL_RADAR_STATIONS", "RAIL_ROUTE_BOX", "REACH_FROM", "REACH_TIME", "REACH_WORK_PLACE", "REHEARSE_CADDYFILE", "REHEARSE_HUB",
  "RTT_TOKEN", "SCREEN_PROFILES", "SEERR_API_KEY", "SEERR_URL", "SHOW_MUM_STOPS", "SONARR_API_KEY", "SONARR_URL", "SPOTIFY_CLIENT_ID", "SPOTIFY_REDIRECT_URI",
  "STATION_BOARD_NAMES", "STEAM_API_KEY", "STEAM_ID", "TAILSCALE_CLIENT_ID", "TAILSCALE_CLIENT_SECRET", "TEACH_REPO", "TFGM_KEY", "TRAINS_ARRIVALS_URL", "TRAINS_BOARD_URL",
  "TRAINS_CHANGE_AT", "TRAINS_CHANGE_MINUTES", "TRAINS_FROM", "TRAINS_HOME_CHANGE_AT", "TRAINS_HOME_CHANGE_MINUTES", "TRAINS_HOME_FROM", "TRAINS_HOME_REMINDER",
  "TRAINS_HOME_TO", "TRAINS_HOME_WINDOW", "TRAINS_TO", "TRAIN_ALERT_DAYS", "TRAIN_ALERT_REMINDER", "TRAIN_ALERT_WINDOW", "TRAMS_CHANGE_MINUTES", "TRAMS_FROM",
  "TRAMS_HOME_FROM", "TRAMS_HOME_TO", "TRAMS_HOME_TOWARDS", "TRAMS_KEY_HEADER", "TRAMS_TO", "TRAMS_TOWARDS", "TRAMS_URL", "TRAM_TIMETABLE_URL", "WALL_PRIVATE_PAGES",
  "WALL_STANDBY", "WALL_TOKEN", "WIFI_PASSWORD", "WIFI_SSID", "WLED_URL", "XBOX_API_KEY", "YOUTUBE_API_KEY",
];
const readByOthers = ["MCP_HIDE_OFF"];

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
  assert.deepEqual([...read].filter((name) => !keys.has(name) && !others.has(name)).sort(), [], "read by the hub, and in neither list: add it to hubSettings if it's on or off or one of a few fixed words, to notSwitches in this file if it's a key, a place, a time or a number, or to notSettings in this file if it isn't a setting's name at all (a code like UTC)");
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
  const seen = seenOf({ SHARED: "on", WAND: "off", TRAM_RADAR: "live", TRAMS: "a-secret-typed-on-the-wrong-line", WALL_GLOW: "dim", BINS: "", LOCATION: "sk-test-not-a-real-key", PROJECTOR_POWER: "wake-sleep", FOOTBALL_COMPETITION: "PL", XBOX_API_BASE: "https://xbl.example/api", FORECAST_SOURCE: "metoffice", REMINDERS: " on " }, { SHARED: "on", WAND: "off", WALL_GLOW: "dim", XBOX_API_BASE: "https://xbl.example/api", FIND_PHONE_RING: "once", SEARCH: "off" });
  assert.deepEqual([seen.SHARED, seen.WAND, seen.TRAM_RADAR, seen.WALL_GLOW], [{ value: "on", given: true }, { value: "off", given: true }, { value: "live", given: true }, { value: "dim", given: true }]);
  assert.deepEqual([seen.PROJECTOR_POWER.value, seen.FOOTBALL_COMPETITION.value], ["wake-sleep", "PL"], "a word with a hyphen or capitals is still a word");
  assert.deepEqual(seen.FORECAST_SOURCE, { value: "metoffice", given: true }, "one of its own words shows even when the feature it belongs to is off and the hub never read it");
  assert.deepEqual([seen.TRAMS.value, seen.LOCATION.value], [settingSet, settingSet], "never the text itself");
  assert.deepEqual(seen.XBOX_API_BASE, { value: settingSet, given: true }, "an address is never shown, even when it's one the hub allows");
  assert.deepEqual(seen.REMINDERS, { value: "on", given: true }, "spaces round a value don't hide it");
  assert.deepEqual(seen.FIND_PHONE_RING, { value: "once", given: false }, "with no line, the default the hub chose is shown, marked as not set");
  assert.deepEqual(seen.SEARCH, { value: "off", given: false });
  assert.deepEqual(seen.BINS, { value: "off", given: false }, "an on-or-off switch with no line is off, as every one of them is unless set");
  assert.deepEqual(seen.FORECAST_SOURCE === undefined ? null : seenOf({}, {}).FORECAST_SOURCE, { value: settingUnset, given: false }, "a choice of words with no line, which the hub didn't read, is just unset: the page doesn't guess its default");
  assert.deepEqual([seenOf({}, {}).DISRUPTIONS_SOURCE, seenOf({}, {}).TRAIN_SHARE_VIEW, seenOf({}, {}).RTT_TOKEN_KIND, seenOf({}, {}).TRAM_RADAR].map((one) => one.value), ["board", "detailed", "access", "off"], "four choices are read by their own modules, which don't note what they chose, so the list says what a missing line means");
  assert.ok(readFileSync(join(src, "modules", "disruptions", "settings.ts"), "utf8").includes('sourceText === "" ? "board"') && readFileSync(join(src, "modules", "trainshare", "settings.ts"), "utf8").includes('viewText === "" ? "detailed"') && readFileSync(join(src, "modules", "rtt", "settings.ts"), "utf8").includes('kindText === "" ? "access"'), "and those are the modules' own defaults");
  for (const key of ["DEALS_SEEN", "EBAY_ENVIRONMENT", "WALL_SPEAKING", "DEALS_AI"]) assert.deepEqual(seenOf({}, { [key]: "memory" })[key], { value: settingUnset, given: false }, `${key} has no default: with its feature on a missing line stops the hub starting, so a missing line is never shown as a value`);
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
  assert.deepEqual(required, ["DEALS_AI", "DEALS_SEEN", "EBAY_ENVIRONMENT", "WALL_SPEAKING"], "the settings config.ts needs a line for whenever their feature is on");
  assert.deepEqual(hubSettings.filter((entry) => entry.needed === true).map((entry) => entry.key).sort(), required, "and exactly those are marked as having no default in the list");
  const lists = [...config.matchAll(/\breadChoice\(\s*"([A-Z][A-Z0-9_]+)",\s*\[([^\]]*)\]/g)];
  assert.ok(lists.length > 100, `${lists.length} choice lists written out in config.ts`);
  for (const [, key, words] of lists) for (const [, word] of words.matchAll(/"([^"]*)"/g)) assert.match(word, settingWord, `${key}'s choice ${word} must be a word the Switches page takes, or it shows as set`);
});

test("the page groups the hub's settings by category with counts, names a flip only for the switches a chore can flip and only while flipping is on, and groups Jarvis's as How Jarvis works does, by their plain names", () => {
  const config = readConfig({ ...fewest, SETTINGS: "on", SHARED: "on", CHORES: "on", SWITCHES: "on", NIGHTLY_TESTS: "off" });
  assert.ok(config.settings !== undefined);
  const page = settingsPage(config.settings.seen, config.features, null);
  assert.equal(page.jarvis, null);
  assert.deepEqual(page.hub.groups.map((group) => group.id), settingCategories.map((category) => category.id));
  assert.equal(page.hub.on + page.hub.off, hubSettings.length);
  const row = (key: string) => page.hub.groups.flatMap((group) => group.rows).find((one) => one.key === key);
  assert.deepEqual(row("SHARED"), { key: "SHARED", name: "share to the hub from any app", value: "on", given: true, on: true, flip: null, say: null, tap: false, warning: null }, "on, but not one a chore flips");
  assert.deepEqual(row("REMINDERS"), { key: "REMINDERS", name: "reminders", value: "on", given: true, on: true, flip: "switch-off-reminders", say: "reminders", tap: false, warning: null });
  assert.deepEqual([row("TALK")?.flip, row("TALK")?.say, row("TALK")?.name], ["switch-on-talk", "talk to Jarvis", "talk to Jarvis from the phone"], "what to say is the name Jarvis knows it by, whatever the page calls it");
  for (const feature of Object.keys(switchKeys) as (keyof Features)[]) assert.equal(row(switchKeys[feature])?.say, featureLabels[feature], switchKeys[feature]);
  assert.deepEqual(row("SEARCH"), { key: "SEARCH", name: "search everything the hub keeps", value: "off", given: false, on: false, flip: null, say: null, tap: false, warning: null });
  assert.deepEqual(row("FIND_PHONE_RING"), { key: "FIND_PHONE_RING", name: "how find my phone rings", value: "once", given: false, on: false, flip: null, say: null, tap: false, warning: null });
  for (const group of page.hub.groups) assert.equal(group.on, group.rows.filter((one) => one.on).length, group.id);
  for (const one of page.hub.groups.flatMap((group) => group.rows)) assert.equal(one.flip !== null, (Object.values(switchKeys) as string[]).includes(one.key), one.key);
  for (const one of page.hub.groups.flatMap((group) => group.rows)) assert.equal(one.say === null, one.flip === null, one.key);
  const noFlips = settingsPage(readConfig({ ...fewest, SETTINGS: "on" }).settings?.seen ?? {}, readConfig(fewest).features, null);
  assert.ok(noFlips.hub.groups.flatMap((group) => group.rows).every((one) => one.flip === null && one.say === null), "with SWITCHES off nothing names a flip");
  const told = settingsPage(config.settings.seen, config.features, { switches: [["JARVIS_EARS", "wake"], ["JARVIS_CAREFUL_HEARING", "off"], ["JARVIS_NEW_ONE", "on"]], ageMs: 2000 });
  assert.ok(told.jarvis !== null);
  assert.deepEqual([told.jarvis.on, told.jarvis.off, told.jarvis.ageMs], [2, 1, 2000]);
  const talking = howGroups.find((group) => group.switches.includes("JARVIS_EARS"));
  assert.deepEqual(told.jarvis.groups.map((group) => group.id), [talking?.id, jarvisOtherGroup.id], "only groups with something in them, and a switch no group names yet still shows");
  assert.deepEqual(told.jarvis.groups[0].rows.map((one) => [one.key, one.name, one.value, one.given, one.on, one.flip]), [["JARVIS_EARS", jarvisNames.JARVIS_EARS, "wake", true, true, null], ["JARVIS_CAREFUL_HEARING", jarvisNames.JARVIS_CAREFUL_HEARING, "off", true, false, null]]);
  assert.deepEqual(told.jarvis.groups[1].rows.map((one) => one.name), ["new one"], "one with no plain name yet goes by its name in the file");
});

test("SETTINGS is off unless on; off, the route is a 404 and nothing is kept; on, the phone, the hub's token and Jarvis's read it, the wall's token and a guest don't", async () => {
  assert.ok(!("settings" in readConfig(fewest)));
  assert.throws(() => readConfig({ ...fewest, SETTINGS: "yes" }), /SETTINGS \(off or on\)/);
  const off = await buildApp({ logger: false, config: readConfig(fewest) });
  const none = await off.inject({ url: "/settings", headers: hub });
  assert.deepEqual([none.statusCode, none.json()], [404, settingsOff]);
  assert.ok(!("settings" in (await off.inject({ url: "/system/features", headers: hub })).json()));
  await off.close();
  const config = readConfig({ ...fewest, SETTINGS: "on" });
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
  const config = readConfig({ ...fewest, SETTINGS: "on" });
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
