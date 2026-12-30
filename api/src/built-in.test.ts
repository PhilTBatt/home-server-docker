import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "./app.js";
import { adguardNeeds, beszelNeeds, binsNeeds, builtInHub, builtInLine, disruptionNeeds, featureNeeds, forecastNeeds, kumaNeeds, leaveNudgeNeeds, leftOffLine, libraryNeeds, stationBoardNeeds, steamNeeds, tailscaleNeeds, there } from "./built-in.js";
import { checkSettings, hubSettingsFine } from "./check-settings.js";
import { featureLabels, readConfig, switchKeys, waitsFor, type Config, type Features } from "./config.js";
import { notSwitches } from "./modules/settings/check.js";
import { hubSettings } from "./modules/settings/registry.js";
import { featuresShown } from "./modules/system/shown.js";

const src = join(import.meta.dirname, "..", "src");

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])) };
const rail = { RAIL_DATA_KEY: "test-rail-key", TRAINS_FROM: "AAA", TRAINS_TO: "BBB", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/example/LDBWS/api/20220120/GetDepartureBoard" };
const alerts = { TRAIN_ALERTS: "on", TRAIN_ALERT_DAYS: "tue,thu", TRAIN_ALERT_WINDOW: "07:00-08:30", TRAIN_ALERT_REMINDER: "06:45", NTFY_TOPIC: "test-topic" };
const bins = { BINS_HOUSE: "12", BINS_STREET: "Example Street", BINS_POSTCODE: "ZZ99ZZ" };
const coordinates = { FORECAST_LATITUDE: "10.00", FORECAST_LONGITUDE: "20.00" };
const wall = { WALL_TOKEN: "test-wall-token-0123456789abcdef0123" };
const steam = { STEAM_API_KEY: "0123456789ABCDEF0123456789ABCDEF", STEAM_ID: "76561190000000001" };
const spotify = { SPOTIFY_CLIENT_ID: "0123456789abcdef0123456789abcdef", SPOTIFY_REDIRECT_URI: "https://hub.home/spotify.html" };
const adguard = { ADGUARD_USER: "hub", ADGUARD_PASSWORD: "made-up-password" };
const tailscale = { TAILSCALE_CLIENT_ID: "made-up-id", TAILSCALE_CLIENT_SECRET: "made-up-secret" };
const library = { LIBRARY_JELLYFIN_USER: "0123456789abcdef0123456789abcdef", LIBRARY_JELLYFIN_TOKEN: "0123456789abcdef0123456789abcdef" };
const beszel = { BESZEL_USER: "hub@example.org", BESZEL_PASSWORD: "fake-beszel-pass" };
const kuma = { KUMA_STATUS_PAGE: "home" };
const whole = { ...fewest, ...rail, ...alerts, ...bins, ...coordinates, ...wall, ...steam, ...library, ...spotify, ...adguard, ...tailscale, ...beszel, ...kuma, LEAVE_TRAIN: "07:14", LEAVE_WALK_MINUTES: "12", HEALTHCHECK_URL: "https://hc.example/ping/test", DECKBUILDER_TOKEN: "test-game-token-0123456789abcdef0123" };

const trainsAll = { ...fewest, ...rail, ...alerts, ...wall, LEAVE_TRAIN: "07:14", LEAVE_WALK_MINUTES: "12", TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on", TRAM_TIMETABLE: "on", TRAMS_FROM: "Example Square", TRAMS_TO: "Example Quay", LEAVE_PLACES: "Work=Far End" };
const realTrains = { TRAIN_EXPLORER: "on", RTT_TOKEN: "made-up-rtt-token-0123456789", RAIL_RADAR_BOX: "-3.00,52.00,-2.50,52.30" };

const leftovers = ["on", "off", "", "maybe", "\"on\"", "'off'", " on ", "ON", "0", "on # yes", "sk-not-a-key"];

test("107 of the hub's switches are just how it works: each is named once, and is on neither the switch list nor the list of other settings", () => {
  assert.equal(builtInHub.length, 107);
  assert.equal(new Set(builtInHub).size, 107);
  const listed = new Set([...hubSettings.map((entry) => entry.key), ...notSwitches, ...Object.values(switchKeys)]);
  assert.deepEqual(builtInHub.filter((name) => listed.has(name)), []);
  assert.deepEqual(Object.keys(switchKeys), ["dailySummary", "deals", "trainAlerts", "chores", "sessions", "talk", "projector", "morning", "switches"], "the main switches that are left");
});

test("the fewest lines the hub starts with: its three keys, whether logins are guarded, and the nine main switches that are left", () => {
  assert.equal(Object.keys(fewest).length, 13);
  assert.doesNotThrow(() => readConfig(fewest));
  for (const name of Object.keys(fewest)) assert.throws(() => readConfig({ ...fewest, [name]: undefined }), new RegExp(`Missing settings in api/\\.env: ${name}$`), name);
  assert.deepEqual(checkSettings(fewest), { ok: true, line: hubSettingsFine });
});

test("a line left for any of them, whatever it says, never stops a start and never changes anything, with the hub all there or with none of what they need", () => {
  for (const [what, base] of Object.entries({ fewest, whole, "only the alerts": { ...fewest, ...rail, ...alerts }, "only the wall": { ...fewest, ...wall }, "the train explorer": trainsAll, "the real train explorer": { ...fewest, ...realTrains }, "only the box": { ...fewest, RAIL_RADAR_BOX: realTrains.RAIL_RADAR_BOX } })) {
    const config = readConfig(base);
    for (const name of builtInHub) for (const left of leftovers) assert.deepEqual(readConfig({ ...base, [name]: left }), config, `${what}: ${name}=${left}`);
    for (const left of leftovers) assert.deepEqual(readConfig({ ...base, ...Object.fromEntries(builtInHub.map((name) => [name, left])) }), config, `${what}: every one of them ${left}`);
  }
});

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? sources(join(dir, one.name)) : one.name.endsWith(".ts") && !one.name.endsWith(".test.ts") ? [join(dir, one.name)] : []));
}

test("nothing in the hub reads one of them past the list: not through env, and not by name through any helper", () => {
  const names = builtInHub.join("|");
  const looks = new RegExp(`\\benv\\.(?:${names})\\b|\\benv\\["(?:${names})"\\]|\\b(?!has\\b|includes\\b)\\w+\\((?:env, *)?"(?:${names})"`, "g");
  assert.deepEqual(['if (env.TRAINS === "off")', 'env["WALL"]', 'value("BINS")', 'readChoice("WALL_SKY", ["off", "on"])', 'onOff(env, "SEARCH")', 'env.TRAINS_FROM', 'value("WALL_TOKEN")'].map((line) => (line.match(looks) ?? []).length), [1, 1, 1, 1, 1, 0, 0]);
  const found = sources(src).filter((file) => !file.endsWith(join("src", "built-in.ts"))).flatMap((file) => [...readFileSync(file, "utf8").matchAll(looks)].map(([look]) => `${file.slice(src.length + 1)}: ${look}`));
  assert.deepEqual(found, []);
});


function named(text: string): string[] {
  return [...new Set(text.match(new RegExp(`(?<![A-Z0-9_-])(?:${builtInHub.join("|")})(?![A-Z0-9_])`, "g")) ?? [])];
}

function toolsIn(text: string): [string, string][] {
  const [before, ...parts] = text.split(/(?:name: |registerTool\(\s*)"([a-z0-9_]+)"/);
  return [["", before], ...parts.flatMap((part, at): [string, string][] => (at % 2 === 0 ? [[part, parts[at + 1]]] : []))];
}

test("no message, refusal or tool description tells him to turn on a switch that's gone: the hub's code and its tools' never name one", () => {
  assert.deepEqual(['"Bin days are switched off: set BINS to on"', "(WATCHERS)", "needs WALL=on and WALL_PREACT=on", "WALL_TOKEN, BINS_HOUSE, M-SEARCH and JARVIS_MODES"].map(named), [["BINS"], ["WATCHERS"], ["WALL", "WALL_PREACT"], []]);
  assert.deepEqual(toolsIn('one name: "get_a", says server.registerTool(\n  "set_b", two'), [["", "one "], ["get_a", ", says server."], ["set_b", ", two"]]);
  const repo = join(src, "..", "..");
  const tools = sources(join(repo, "mcp", "src"));
  assert.ok(tools.some((file) => file.endsWith(join("src", "tools.ts"))), "the tools' descriptions are there to read");
  const told = [
    ...sources(src).filter((file) => !file.endsWith(join("src", "built-in.ts"))).map((file): [string, string] => [file.slice(repo.length + 1), readFileSync(file, "utf8")]),
    ...tools.flatMap((file) => toolsIn(readFileSync(file, "utf8")).map(([name, text]): [string, string] => [name === "" ? file.slice(repo.length + 1) : name, text])),
  ];
  assert.deepEqual(told.flatMap(([where, text]) => named(text).map((name) => `${where}: ${name}`)), []);
});

test("a part that's off says it's switched off, as Jarvis listens for, and names every setting it's really waiting for", async () => {
  const app = await buildApp({ logger: false, config: readConfig(fewest) });
  const waits: [string, readonly string[]][] = [
    ["/reminders", featureNeeds.reminders], ["/watchers", featureNeeds.watchers], ["/expiry", featureNeeds.expiryAlerts], ["/forecast", forecastNeeds], ["/sky", ["WALL_TOKEN", ...forecastNeeds]], ["/bins", binsNeeds], ["/disruptions", disruptionNeeds],
    ["/stations", stationBoardNeeds], ["/trains/leave", ["TRAIN_ALERTS=on", ...leaveNudgeNeeds]], ["/commute", ["TRAIN_ALERTS=on"]], ["/playtime", [...steamNeeds, "XBOX=on"]], ["/achievements", [...steamNeeds, "XBOX=on"]], ["/steam", steamNeeds], ["/library", libraryNeeds], ["/network", [...adguardNeeds, ...tailscaleNeeds]], ["/deckbuilder", ["DECKBUILDER_TOKEN"]],
    ["/containers", beszelNeeds], ["/monitors", kumaNeeds],
  ];
  for (const [url, needs] of waits) {
    const reply = await app.inject({ url, headers: { authorization: `Bearer ${fewest.API_TOKEN}` } });
    assert.equal(reply.statusCode, 404, url);
    assert.match(reply.json().error, / (?:is|are) switched off: (?:it|they) needs? /, url);
    assert.deepEqual(needs.filter((name) => !reply.json().error.includes(name)), [], `${url}: ${reply.json().error}`);
  }
  await app.close();
});

test("each of the hub's 23 parts that's built in is on exactly when what it needs is set, and says which setting it waits for", () => {
  const bare = readConfig(fewest).features;
  const on = (Object.keys(featureLabels) as (keyof Features)[]).filter((feature) => bare[feature]);
  assert.deepEqual(on.sort(), ["catchUp", "events", "memoryInbox", "memoryUpload", "modes"], "with none of it set, only what needs nothing");
  assert.deepEqual(Object.entries(featureNeeds).filter(([, needs]) => needs.length === 0).map(([feature]) => feature).sort(), on);
  const given: Record<string, Record<string, string>> = { NTFY_TOPIC: { NTFY_TOPIC: "test-topic" }, HEALTHCHECK_URL: { HEALTHCHECK_URL: "https://hc.example/ping/test" }, RAIL_DATA_KEY: rail, WALL_TOKEN: wall, SPOTIFY_CLIENT_ID: spotify, SPOTIFY_REDIRECT_URI: spotify };
  for (const [feature, needs] of Object.entries(featureNeeds) as [keyof Features, readonly string[]][]) {
    assert.deepEqual(waitsFor(feature), needs, feature);
    for (const name of needs) {
      assert.ok(notSwitches.includes(name), `${name} is a key, an address or a token, never a switch`);
      assert.equal(readConfig({ ...fewest, ...given[name] }).features[feature], true, feature);
      assert.equal(readConfig({ ...whole, TRAIN_ALERTS: "off", [name]: "" }).features[feature], false, `${feature} without ${name}`);
    }
  }
  assert.deepEqual([waitsFor("trainAlerts"), waitsFor("talk")], [["TRAIN_ALERTS"], ["TALK"]], "a part with a switch of its own waits for that");
});

test("the rest of what's built in is there with what it needs, and plainly off without it, with the hub starting either way", () => {
  const parts: [string, (config: Config) => boolean, Record<string, string>][] = [
    ["the forecast", (config) => config.forecast.on, coordinates],
    ["the night sky", (config) => config.wall.sky !== undefined, { ...coordinates, ...wall }],
    ["the window over the city", (config) => config.wall.cityWindow === true, { ...coordinates, ...wall }],
    ["bin day", (config) => config.bins !== undefined, bins],
    ["any station's board", (config) => config.stationBoards !== undefined, rail],
    ["train disruptions", (config) => config.disruptions !== undefined, { ...rail, NTFY_TOPIC: "test-topic" }],
    ["commute stats", (config) => config.commute?.on === true, { ...rail, ...alerts }],
    ["the leave buzz", (config) => config.leave?.nudge === true, { ...rail, ...alerts, LEAVE_TRAIN: "07:14", LEAVE_WALK_MINUTES: "12" }],
    ["Steam", (config) => config.steam?.on === true, steam],
    ["achievements, with Steam", (config) => config.achievements?.on === true, steam],
    ["achievements, with Xbox", (config) => config.achievements?.on === true, { XBOX: "on", XBOX_API_KEY: "made-up-xbox-key-0123" }],
    ["the library", (config) => config.library?.on === true, library],
    ["Sonarr", (config) => config.media.sonarr, { SONARR_API_KEY: "made-up-key" }],
    ["Radarr", (config) => config.media.radarr, { RADARR_API_KEY: "made-up-key" }],
    ["Seerr", (config) => config.media.seerr, { SEERR_API_KEY: "made-up-key" }],
    ["asking Seerr for a film", (config) => config.media.requests, { SEERR_API_KEY: "made-up-key" }],
    ["AdGuard on the network page", (config) => config.network.adguard && !config.network.tailscale, adguard],
    ["Tailscale on the network page", (config) => config.network.tailscale && !config.network.adguard, tailscale],
    ["play time", (config) => config.playTime?.on === true, steam],
    ["the library on the wall", (config) => featuresShown(config, false).libraryWall === true, { ...library, ...wall }],
    ["the server's apps, from Beszel", (config) => config.beszel.on, beszel],
    ["Kuma's monitors", (config) => config.kuma.on, kuma],
    ["the map of the UK", (config) => config.wall.map === true, wall],
    ["marks on the map", (config) => config.wall.mapMarks === true, wall],
    ["a clock or a card beside the wall", (config) => config.wall.surfaces === true, wall],
    ["touching the wall", (config) => config.wall.touch === true, wall],
    ["the wand", (config) => config.wall.wand, wall],
    ["the deckbuilder", (config) => config.deckbuilder?.on === true, { DECKBUILDER_TOKEN: "test-game-token-0123456789abcdef0123" }],
    ["journeys from A to B", (config) => config.trainExplorer?.journeys === true, { TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on" }],
    ["the train diagram", (config) => config.trainLines?.diagram === true, { TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on" }],
    ["the station places", (config) => config.railStations !== undefined, realTrains],
    ["the train on the map", (config) => config.trainLines?.map === true, realTrains],
    ["the leave planner", (config) => config.leavePlan !== undefined, trainsAll],
    ["sorting the wall's pages", (config) => config.pageReview?.on === true, wall],
    ["what Jarvis is doing in the glow", (config) => config.wall.glowStates === true, { ...wall, WALL_GLOW: "dim" }],
    ["keeping a page up", (config) => config.wall.pins === true, wall],
    ["the trackpad", (config) => config.wall.trackpad === true, wall],
    ["the wall's newer pages", (config) => config.wall.folders === true && config.wall.pageSets === true && config.wall.city === true && config.wall.cast === true && config.wall.remote && config.wall.notes && config.wall.music && config.wall.lookUps && config.wall.weather && config.wall.builtPages && config.wall.showMum !== undefined, wall],
  ];
  for (const [what, on, needs] of parts) {
    assert.equal(on(readConfig(fewest)), false, `${what} with nothing set`);
    assert.equal(on(readConfig({ ...fewest, ...needs })), true, what);
  }
  const bare = readConfig(fewest);
  assert.deepEqual([bare.phrases, bare.routines, bare.search, bare.countdowns, bare.phoneInbox, bare.labNotebook, bare.connections, bare.diagnostics, bare.devices, bare.explorer, bare.houseMap, bare.recap, bare.goodnight, bare.timings, bare.lists, bare.canvas, bare.wrapped, bare.dogLog, bare.shared, bare.roadmap].map((one) => one?.on), Array.from({ length: 20 }, () => true), "these need nothing");
  assert.deepEqual([bare.media.jellyfin, bare.media.qbit], [true, true], "the hub never starts without their keys");
  assert.deepEqual([bare.parts, bare.settings?.on, bare.settings?.flip, bare.settingsGeneral?.on], [{ deals: false }, true, false, true]);
  assert.deepEqual(Object.entries(bare.wall).filter(([, value]) => value === true), [], "and with no WALL_TOKEN nothing of the wall's is on");
});

test("half of a pair, or a key without the stations that go with it, still stops a start, naming what's missing", () => {
  const missing = (env: Record<string, string>) => {
    try {
      readConfig({ ...fewest, ...env });
      return "";
    } catch (error) {
      return error instanceof Error ? error.message : "";
    }
  };
  assert.equal(missing({ FORECAST_LATITUDE: "10.00" }), "Missing settings in api/.env: FORECAST_LONGITUDE");
  assert.equal(missing({ FORECAST_LONGITUDE: "20.00" }), "Missing settings in api/.env: FORECAST_LATITUDE");
  assert.equal(missing({ BINS_STREET: "Example Street" }), "Missing settings in api/.env: BINS_HOUSE, BINS_POSTCODE");
  assert.equal(missing({ RAIL_DATA_KEY: "test-rail-key" }), "Missing settings in api/.env: TRAINS_FROM, TRAINS_TO, TRAINS_BOARD_URL");
  assert.equal(missing({ LEAVE_WALK_MINUTES: "12" }), "", "a walk with no train of yours isn't half of anything yet");
});

test("half of Steam's, the library's, Spotify's, AdGuard's or Tailscale's pair leaves that part off and never stops a start", () => {
  const on = (config: Config) => [config.steam?.on === true, config.library?.on === true, config.features.spotify, config.network.adguard, config.network.tailscale];
  assert.deepEqual(on(readConfig({ ...fewest, ...steam, ...library, ...spotify, ...adguard, ...tailscale })), [true, true, true, true, true]);
  for (const [name, value] of Object.entries({ ...steam, ...library, ...spotify, ...adguard, ...tailscale })) assert.deepEqual(on(readConfig({ ...fewest, [name]: value })), [false, false, false, false, false], name);
});

test("a switch that's still one says which setting it needs when what it needs is built in", () => {
  const wrong = (env: Record<string, string>) => assert.throws(() => readConfig({ ...fewest, ...env }), new RegExp(`${Object.keys(env)[0]} \\((?:dim or )?on needs (?:ROOM_TWIN=on and )?(?:NTFY_TOPIC|RAIL_DATA_KEY|WALL_TOKEN|FORECAST_LATITUDE|LIBRARY_JELLYFIN_USER)`), Object.keys(env)[0]);
  for (const name of ["WALL_GLOW", "WALL_VOICE", "MUSIC_BARS", "WALL_ROOM_TWIN", "WALL_CAST_TALK", "WALL_PAIR_WINDOW", "REMINDERS_LATER", "FORECAST_HERE", "LIBRARY_PLAY", "LIBRARY_PHONE"]) wrong({ [name]: "on" });
  wrong({ TRAIN_ALERTS: "on", NTFY_TOPIC: "test-topic", TRAIN_ALERT_DAYS: "tue", TRAIN_ALERT_WINDOW: "07:00-08:30", TRAIN_ALERT_REMINDER: "06:45" });
  for (const text of sources(src).map((file) => readFileSync(file, "utf8"))) assert.doesNotMatch(text, new RegExp(`\\(on (?:only )?needs [^)"]*\\b(?:${builtInHub.join("|")})=on`));
});

test("at the start the hub names the lines that do nothing, once, without what they say, and the check before a restart does too", () => {
  assert.equal(builtInLine(whole), null);
  assert.equal(builtInLine({ ...whole, WALL: "", BINS: "  " }), null, "an empty line says nothing");
  assert.equal(builtInLine({ ...whole, WALL: "on" }), "Built in now, so this line in api/.env does nothing. It can go once you're sure you won't undo this: WALL");
  assert.equal(builtInLine({ ...whole, WALL: "on", BINS: "a-secret", REMINDERS: "off" }), "Built in now, so these lines in api/.env do nothing. They can go once you're sure you won't undo this: REMINDERS, WALL, BINS");
  assert.equal(builtInLine({ ...whole, WALL: "on", DEVICES: "on", EXPLORER: "on" }), "Built in now, so these lines in api/.env do nothing. They can go once you're sure you won't undo this: WALL, DEVICES, EXPLORER. Keep DEVICES and EXPLORER until the new home-hub-scout is installed, since the one from before still reads them: bash host/hub-update.sh offers it");
  assert.match(builtInLine({ ...whole, DEVICES: "on" }) ?? "", /: DEVICES\. Keep DEVICES until the new home-hub-scout is installed, since the one from before still reads it: bash host\/hub-update\.sh offers it$/);
  assert.deepEqual(checkSettings({ ...whole, WALL: "off" }), { ok: true, line: `${hubSettingsFine}\nBuilt in now, so this line in api/.env does nothing. It can go once you're sure you won't undo this: WALL` });
  assert.match(checkSettings({ ...whole, WALL: "off", WALL_TOKEN: "short" }).line, /^The hub wouldn't start with these settings\. .*WALL_TOKEN/);
  assert.match(readFileSync(join(src, "server.ts"), "utf8"), /\nconst builtIn = builtInLine\(process\.env\);\nif \(builtIn !== null\) app\.log\.info\(builtIn\);\n/);
});

test("a part left off for a line that's missing or can't be used is named once at the start, and in the check before a restart, never with what it says", () => {
  assert.deepEqual([leftOffLine(undefined), leftOffLine([])], [null, null]);
  assert.equal(leftOffLine(["BESZEL_PASSWORD"]), "Left off for now, since this line in api/.env is missing or can't be used: BESZEL_PASSWORD");
  assert.deepEqual(checkSettings({ ...whole, BESZEL_USER: "not-an-email", KUMA_STATUS_PAGE: "ho--me" }), { ok: true, line: `${hubSettingsFine}\nLeft off for now, since these lines in api/.env are missing or can't be used: BESZEL_USER, KUMA_STATUS_PAGE` });
  assert.deepEqual(checkSettings({ ...whole, SONARR_API_KEY: "planted value", STEAM_ID: "planted" }), { ok: true, line: `${hubSettingsFine}\nLeft off for now, since these lines in api/.env are missing or can't be used: SONARR_API_KEY, STEAM_ID` });
  assert.match(readFileSync(join(src, "server.ts"), "utf8"), /\nconst leftOff = leftOffLine\(config\.leftOff\);\nif \(leftOff !== null\) app\.log\.warn\(leftOff\);\n/);
});

test("a line named by more than one part is said once, and never quoted", () => {
  assert.equal(leftOffLine(["LEAVE_PLACES", "LEAVE_PLACES"]), "Left off for now, since this line in api/.env is missing or can't be used: LEAVE_PLACES");
  assert.equal(readConfig(trainsAll).leftOff, undefined);
  assert.deepEqual(checkSettings({ ...fewest, LEAVE_PLACES: "planted <place>" }), { ok: true, line: `${hubSettingsFine}\n${leftOffLine(["LEAVE_PLACES"])}` });
});

test("half of a login is off with the missing line named, and none of it says nothing", () => {
  const pairs = [adguardNeeds, tailscaleNeeds, steamNeeds, libraryNeeds, beszelNeeds, featureNeeds.spotify];
  const good: Record<string, string> = { ADGUARD_USER: "hub-reader", ADGUARD_PASSWORD: "p", TAILSCALE_CLIENT_ID: "k", TAILSCALE_CLIENT_SECRET: "s", STEAM_API_KEY: "0123456789ABCDEF0123456789ABCDEF", STEAM_ID: "76561190000000000", LIBRARY_JELLYFIN_USER: "0123456789abcdef0123456789abcdef", LIBRARY_JELLYFIN_TOKEN: "0123456789abcdef0123456789abcdef", BESZEL_USER: "hub@example.org", BESZEL_PASSWORD: "made-up-password", SPOTIFY_CLIENT_ID: "0123456789abcdef0123456789abcdef", SPOTIFY_REDIRECT_URI: "https://hub.home/spotify.html" };
  for (const pair of pairs) {
    const none = { ...fewest, ...Object.fromEntries(pair.map((name) => [name, ""])) };
    assert.equal(readConfig(none).leftOff, undefined, pair.join());
    for (const name of pair) assert.deepEqual(readConfig({ ...none, [name]: good[name] }).leftOff, pair.filter((other) => other !== name), name);
    assert.equal(readConfig({ ...none, ...Object.fromEntries(pair.map((name) => [name, good[name]])) }).leftOff, undefined, pair.join());
  }
});

test("there means every one of the names has something in it", () => {
  assert.deepEqual([there({}, "A"), there({ A: "" }, "A"), there({ A: "x" }, "A"), there({ A: "x" }, "A", "B"), there({ A: "x", B: "y" }, "A", "B"), there({})], [false, false, true, false, true, true]);
});
