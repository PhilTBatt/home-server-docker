import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig, switchedOff, switchKeys } from "./config.js";
import { pageIds } from "./modules/wall/pages.js";

const featureCount = Object.keys(switchKeys).length;

const complete = {
  API_TOKEN: "test-token-0123456789abcdef0123456789",
  QBIT_API_KEY: "test-qbit-key",
  JELLYFIN_API_KEY: "test-jellyfin-key",
  ALERTS: "on",
  HEARTBEAT: "on",
  DAILY_SUMMARY: "on",
  MEMORY_INBOX: "on",
  MEMORY_UPLOAD: "on",
  DEALS: "on",
  FIND_PHONE: "on",
  TRAINS: "on",
  NTFY_TOPIC: "test-topic",
  HEALTHCHECK_URL: "https://hc-ping.com/test",
  DEALS_SEEN: "memory",
  EBAY_ENVIRONMENT: "production",
  EBAY_CLIENT_ID: "test-ebay-id",
  EBAY_CLIENT_SECRET: "test-ebay-secret",
  DEALS_AI: "off",
  RAIL_DATA_KEY: "test-rail-key",
  TRAINS_FROM: "AAA",
  TRAINS_TO: "BBB",
  TRAINS_BOARD_URL: "https://api1.raildata.org.uk/test-board/",
  TRAIN_ALERTS: "on",
  TRAIN_ALERT_DAYS: "mon,wed",
  TRAIN_ALERT_WINDOW: "07:00-08:30",
  TRAIN_ALERT_REMINDER: "06:45",
  EXPIRY_ALERTS: "on",
  WATCHERS: "on",
  CATCH_UP: "on",
  MODES: "on",
  REMINDERS: "on",
  CHORES: "on",
  SESSIONS: "on",
  SPOTIFY: "on",
  SPOTIFY_CLIENT_ID: "0123456789abcdef0123456789abcdef",
  SPOTIFY_REDIRECT_URI: "https://hub.home/spotify.html",
  TALK: "on",
  WALL: "on",
  WALL_TOKEN: "test-wall-token-0123456789abcdef0123",
  WALL_SPEAKING: "wobble",
  LOGIN_GUARD: "off",
  PROJECTOR: "on",
  PROJECTOR_HOST: "192.168.1.23",
  EVENTS: "on",
  MORNING: "on",
  MORNING_AT: "06:45",
  SWITCHES: "on",
};

const allOff = { ...complete, ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const dealSettings = { seen: "memory", ebayEnvironment: "production", ebayClientId: "test-ebay-id", ebayClientSecret: "test-ebay-secret", ai: false };

test("reads every setting into its own field", () => {
  assert.deepEqual(readConfig(complete), {
    apiToken: "test-token-0123456789abcdef0123456789",
    qbitApiKey: "test-qbit-key",
    jellyfinApiKey: "test-jellyfin-key",
    ntfyTopic: "test-topic",
    healthcheckUrl: "https://hc-ping.com/test",
    deals: dealSettings,
    trains: { key: "test-rail-key", from: "AAA", to: "BBB", boardUrl: "https://api1.raildata.org.uk/test-board" },
    trainAlerts: { days: ["mon", "wed"], start: 420, end: 510, reminder: 405 },
    catchUp: { repos: [], token: "" },
    modes: { bedtimeFrom: null, bedtimeUntil: null },
    phone: { ring: "once", seconds: 30 },
    spotify: { clientId: "0123456789abcdef0123456789abcdef", redirectUri: "https://hub.home/spotify.html" },
    wall: { token: "test-wall-token-0123456789abcdef0123", speaking: "wobble", privatePages: ["roadmap"], remote: false, standby: null, notes: false, music: false, lookUps: false, wand: false, weather: false, weatherTop: "off", builtPages: false },
    login: { guard: false, sessions: false },
    projector: { host: "192.168.1.23", power: "wake-sleep" },
    morning: { at: 405, days: ["mon", "tue", "wed", "thu", "fri"] },
    network: { adguard: false, adguardUrl: "http://adguard:3000", adguardUser: "", adguardPassword: "", tailscale: false, tailscaleClientId: "", tailscaleClientSecret: "" },
    media: { jellyfin: false, jellyfinUrl: "http://jellyfin:8096", sonarr: false, sonarrUrl: "http://sonarr:8989", sonarrKey: "", radarr: false, radarrUrl: "http://radarr:7878", radarrKey: "", qbit: false, qbitUrl: "http://qbittorrent:8081", seerr: false, seerrUrl: "http://seerr:5055", seerrKey: "", requests: false },
    beszel: { on: false, url: "http://beszel:8090", user: "", password: "", system: "" },
    kuma: { on: false, url: "http://kuma:3001", slug: "" },
    updates: { on: false },
    drill: { on: false },
    forecast: { on: false, source: "openmeteo", latitude: 0, longitude: 0, metofficeKey: "" },
    github: { on: false, token: "" },
    devices: { on: false, ping: false },
    explorer: { on: false },
    projects: { repos: [], token: "" },
    spend: { on: false },
    features: { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true },
  });
});

test("ignores anything else in the environment", () => {
  const config = readConfig({ ...complete, PATH: "/usr/bin", HOME: "/home/node" });
  assert.deepEqual(Object.keys(config), [
    "apiToken",
    "qbitApiKey",
    "jellyfinApiKey",
    "ntfyTopic",
    "healthcheckUrl",
    "deals",
    "trains",
    "trainAlerts",
    "catchUp",
    "modes",
    "phone",
    "spotify",
    "wall",
    "login",
    "projector",
    "morning",
    "network",
    "media",
    "beszel",
    "kuma",
    "updates",
    "drill",
    "forecast",
    "github",
    "devices",
    "explorer",
    "projects",
    "spend",
    "features",
  ]);
});

test("keeps values exactly as given", () => {
  const config = readConfig({ ...complete, API_TOKEN: " a=b#c 0123456789abcdef0123456789 " });
  assert.equal(config.apiToken, " a=b#c 0123456789abcdef0123456789 ");
});

test("a missing setting is named in the error", () => {
  assert.throws(() => readConfig({ ...complete, NTFY_TOPIC: undefined }), {
    message: "Missing settings in api/.env: NTFY_TOPIC",
  });
});

test("an empty setting counts as missing", () => {
  assert.throws(() => readConfig({ ...complete, HEALTHCHECK_URL: "" }), {
    message: "Missing settings in api/.env: HEALTHCHECK_URL",
  });
});

test("with nothing set, the always-needed settings and every switch are named, in a fixed order", () => {
  assert.throws(() => readConfig({}), {
    message: "Missing settings in api/.env: API_TOKEN, QBIT_API_KEY, JELLYFIN_API_KEY, ALERTS, HEARTBEAT, DAILY_SUMMARY, MEMORY_INBOX, MEMORY_UPLOAD, DEALS, FIND_PHONE, TRAINS, TRAIN_ALERTS, EXPIRY_ALERTS, WATCHERS, CATCH_UP, MODES, REMINDERS, CHORES, SESSIONS, SPOTIFY, TALK, WALL, PROJECTOR, EVENTS, MORNING, SWITCHES, LOGIN_GUARD",
  });
});

test("with every switch on and nothing else set, every other setting is named, in a fixed order", () => {
  assert.throws(() => readConfig({ ALERTS: "on", HEARTBEAT: "on", DAILY_SUMMARY: "on", MEMORY_INBOX: "on", MEMORY_UPLOAD: "on", DEALS: "on", FIND_PHONE: "on", TRAINS: "on", TRAIN_ALERTS: "on", EXPIRY_ALERTS: "on", WATCHERS: "on", CATCH_UP: "on", MODES: "on", REMINDERS: "on", CHORES: "on", SESSIONS: "on", SPOTIFY: "on", TALK: "on", WALL: "on", LOGIN_GUARD: "on", PROJECTOR: "on", EVENTS: "on", MORNING: "on", SWITCHES: "on" }), {
    message: "Missing settings in api/.env: API_TOKEN, QBIT_API_KEY, JELLYFIN_API_KEY, NTFY_TOPIC, HEALTHCHECK_URL, DEALS_SEEN, EBAY_ENVIRONMENT, EBAY_CLIENT_ID, EBAY_CLIENT_SECRET, DEALS_AI, RAIL_DATA_KEY, TRAINS_FROM, TRAINS_TO, TRAINS_BOARD_URL, TRAIN_ALERT_DAYS, TRAIN_ALERT_WINDOW, TRAIN_ALERT_REMINDER, SPOTIFY_CLIENT_ID, SPOTIFY_REDIRECT_URI, WALL_TOKEN, WALL_SPEAKING, PROJECTOR_HOST, MORNING_AT",
  });
});

test("the error never includes a setting's value", () => {
  const env = { ...complete, QBIT_API_KEY: undefined, NTFY_TOPIC: "", ALERTS: "maybe" };
  const secrets = [complete.API_TOKEN, complete.JELLYFIN_API_KEY, complete.HEALTHCHECK_URL, "maybe"];
  assert.throws(
    () => readConfig(env),
    (error: Error) => secrets.every((value) => !error.message.includes(value)),
  );
});

test("the environment passed in is left unchanged", () => {
  const env = { ...complete };
  readConfig(env);
  assert.deepEqual(env, complete);
});

test("each switch can be turned off on its own", () => {
  assert.deepEqual(readConfig({ ...complete, ALERTS: "off" }).features, {
    alerts: false,
    heartbeat: true,
    dailySummary: true,
    memoryInbox: true,
    memoryUpload: true,
    deals: true,
    findPhone: true,
    trains: true,
    trainAlerts: true,
    expiryAlerts: true,
    watchers: true,
    catchUp: true,
    modes: true,
    reminders: true,
    chores: true,
    sessions: true,
    spotify: true,
    talk: true,
    wall: true,
    projector: true, events: true, morning: true, switches: true,
  });
  assert.deepEqual(readConfig({ ...complete, HEARTBEAT: "off" }).features, {
    alerts: true,
    heartbeat: false,
    dailySummary: true,
    memoryInbox: true,
    memoryUpload: true,
    deals: true,
    findPhone: true,
    trains: true,
    trainAlerts: true,
    expiryAlerts: true,
    watchers: true,
    catchUp: true,
    modes: true,
    reminders: true,
    chores: true,
    sessions: true,
    spotify: true,
    talk: true,
    wall: true,
    projector: true, events: true, morning: true, switches: true,
  });
  assert.deepEqual(readConfig({ ...complete, DAILY_SUMMARY: "off" }).features, {
    alerts: true,
    heartbeat: true,
    dailySummary: false,
    memoryInbox: true,
    memoryUpload: true,
    deals: true,
    findPhone: true,
    trains: true,
    trainAlerts: true,
    expiryAlerts: true,
    watchers: true,
    catchUp: true,
    modes: true,
    reminders: true,
    chores: true,
    sessions: true,
    spotify: true,
    talk: true,
    wall: true,
    projector: true, events: true, morning: true, switches: true,
  });
  assert.deepEqual(readConfig({ ...complete, MEMORY_INBOX: "off" }).features, {
    alerts: true,
    heartbeat: true,
    dailySummary: true,
    memoryInbox: false,
    memoryUpload: true,
    deals: true,
    findPhone: true,
    trains: true,
    trainAlerts: true,
    expiryAlerts: true,
    watchers: true,
    catchUp: true,
    modes: true,
    reminders: true,
    chores: true,
    sessions: true,
    spotify: true,
    talk: true,
    wall: true,
    projector: true, events: true, morning: true, switches: true,
  });
  assert.deepEqual(readConfig({ ...complete, MEMORY_UPLOAD: "off" }).features, {
    alerts: true,
    heartbeat: true,
    dailySummary: true,
    memoryInbox: true,
    memoryUpload: false,
    deals: true,
    findPhone: true,
    trains: true,
    trainAlerts: true,
    expiryAlerts: true,
    watchers: true,
    catchUp: true,
    modes: true,
    reminders: true,
    chores: true,
    sessions: true,
    spotify: true,
    talk: true,
    wall: true,
    projector: true, events: true, morning: true, switches: true,
  });
});

test("a missing switch is refused like any other setting", () => {
  assert.throws(() => readConfig({ ...complete, HEARTBEAT: undefined }), {
    message: "Missing settings in api/.env: HEARTBEAT",
  });
});

test("a switch that isn't exactly on or off is refused by name", () => {
  for (const value of ["yes", "true", "1", "On", "OFF", " on", "on "]) {
    assert.throws(() => readConfig({ ...complete, ALERTS: value }), {
      message: "Settings in api/.env that must be on or off: ALERTS",
    });
  }
});

test("every switch with a bad value is named at once", () => {
  assert.throws(() => readConfig({ ...complete, ALERTS: "yes", DAILY_SUMMARY: "no" }), {
    message: "Settings in api/.env that must be on or off: ALERTS, DAILY_SUMMARY",
  });
});

test("missing settings and bad switches are reported together in one error", () => {
  assert.throws(() => readConfig({ ...complete, API_TOKEN: undefined, HEARTBEAT: "yes" }), {
    message: "Missing settings in api/.env: API_TOKEN. Settings in api/.env that must be on or off: HEARTBEAT",
  });
});

test("the ping address is only needed when the heartbeat is on", () => {
  const config = readConfig({ ...complete, HEARTBEAT: "off", HEALTHCHECK_URL: undefined });
  assert.equal(config.features.heartbeat, false);
  assert.equal(config.healthcheckUrl, "");
});

test("the ntfy topic is needed when alerts are on, even with the daily summary off", () => {
  assert.throws(() => readConfig({ ...complete, DAILY_SUMMARY: "off", NTFY_TOPIC: undefined }), {
    message: "Missing settings in api/.env: NTFY_TOPIC",
  });
});

test("the ntfy topic is needed when the daily summary is on, even with alerts off", () => {
  assert.throws(() => readConfig({ ...complete, ALERTS: "off", NTFY_TOPIC: undefined }), {
    message: "Missing settings in api/.env: NTFY_TOPIC",
  });
});

test("the ntfy topic is needed when finding the phone is on, even with everything else that sends to it off", () => {
  assert.throws(() => readConfig({ ...complete, ALERTS: "off", DAILY_SUMMARY: "off", DEALS: "off", NTFY_TOPIC: undefined }), {
    message: "Missing settings in api/.env: NTFY_TOPIC",
  });
});

test("the ntfy topic is needed when train alerts are on, even with everything else that sends to it off", () => {
  assert.throws(() => readConfig({ ...complete, ALERTS: "off", DAILY_SUMMARY: "off", DEALS: "off", FIND_PHONE: "off", NTFY_TOPIC: undefined }), {
    message: "Missing settings in api/.env: NTFY_TOPIC",
  });
});

test("the ntfy topic is needed when expiry alerts are on, even with everything else that sends to it off", () => {
  assert.throws(() => readConfig({ ...complete, ALERTS: "off", DAILY_SUMMARY: "off", DEALS: "off", FIND_PHONE: "off", TRAIN_ALERTS: "off", NTFY_TOPIC: undefined }), {
    message: "Missing settings in api/.env: NTFY_TOPIC",
  });
});

test("the ntfy topic isn't needed when alerts, the daily summary, the deal watcher, finding the phone, train alerts, expiry alerts, watchers and reminders are all off", () => {
  const config = readConfig({ ...complete, ALERTS: "off", DAILY_SUMMARY: "off", DEALS: "off", FIND_PHONE: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", REMINDERS: "off", NTFY_TOPIC: undefined });
  assert.equal(config.ntfyTopic, "");
});

test("EXPIRY_ALERTS must be written out, as exactly on or off, and needs no setting but the ntfy topic", () => {
  assert.throws(() => readConfig({ ...complete, EXPIRY_ALERTS: undefined }), { message: "Missing settings in api/.env: EXPIRY_ALERTS" });
  for (const value of ["yes", "On", "true", " on"]) assert.throws(() => readConfig({ ...complete, EXPIRY_ALERTS: value }), { message: "Settings in api/.env that must be on or off: EXPIRY_ALERTS" }, value);
  assert.equal(readConfig({ ...complete, EXPIRY_ALERTS: "off" }).features.expiryAlerts, false);
  const on = readConfig({ ...allOff, EXPIRY_ALERTS: "on", HEALTHCHECK_URL: undefined });
  assert.deepEqual(switchedOff(on.features), ["alerts", "heartbeat", "daily summary", "brain inbox", "note uploads", "deal watcher", "find my phone", "train times", "train alerts", "watchers", "catch-up", "modes", "reminders", "dev chores", "sessions", "Spotify", "talk to Jarvis", "the wall", "the projector", "the events feed", "the morning", "switch flipping"]);
});

test("WATCHERS must be written out, as exactly on or off, and needs no setting but the ntfy topic", () => {
  assert.throws(() => readConfig({ ...complete, WATCHERS: undefined }), { message: "Missing settings in api/.env: WATCHERS" });
  for (const value of ["yes", "On", "true", " on"]) assert.throws(() => readConfig({ ...complete, WATCHERS: value }), { message: "Settings in api/.env that must be on or off: WATCHERS" }, value);
  assert.equal(readConfig({ ...complete, WATCHERS: "off" }).features.watchers, false);
  const on = readConfig({ ...allOff, WATCHERS: "on", HEALTHCHECK_URL: undefined });
  assert.deepEqual(switchedOff(on.features), ["alerts", "heartbeat", "daily summary", "brain inbox", "note uploads", "deal watcher", "find my phone", "train times", "train alerts", "expiry alerts", "catch-up", "modes", "reminders", "dev chores", "sessions", "Spotify", "talk to Jarvis", "the wall", "the projector", "the events feed", "the morning", "switch flipping"]);
  assert.throws(() => readConfig({ ...allOff, WATCHERS: "on", NTFY_TOPIC: undefined }), { message: "Missing settings in api/.env: NTFY_TOPIC" });
});

const testGithubToken = "github_pat_test_0123456789abcdefghij";

test("CATCH_UP must be written out, as exactly on or off, and needs no other setting, not even the ntfy topic", () => {
  assert.throws(() => readConfig({ ...complete, CATCH_UP: undefined }), { message: "Missing settings in api/.env: CATCH_UP" });
  for (const value of ["yes", "On", "true", " on"]) assert.throws(() => readConfig({ ...complete, CATCH_UP: value }), { message: "Settings in api/.env that must be on or off: CATCH_UP" }, value);
  assert.equal(readConfig({ ...complete, CATCH_UP: "off" }).features.catchUp, false);
  const on = readConfig({ ...allOff, CATCH_UP: "on", NTFY_TOPIC: undefined, HEALTHCHECK_URL: undefined });
  assert.equal(on.features.catchUp, true);
  assert.deepEqual(on.catchUp, { repos: [], token: "" });
  assert.deepEqual(switchedOff(on.features), ["alerts", "heartbeat", "daily summary", "brain inbox", "note uploads", "deal watcher", "find my phone", "train times", "train alerts", "expiry alerts", "watchers", "modes", "reminders", "dev chores", "sessions", "Spotify", "talk to Jarvis", "the wall", "the projector", "the events feed", "the morning", "switch flipping"]);
});

test("CATCH_UP_REPOS and CATCH_UP_GITHUB_TOKEN are read as given, in order, and both may be left out", () => {
  const config = readConfig({ ...complete, CATCH_UP_REPOS: "alpha/one,Beta-2/two.three_4,gamma/.github", CATCH_UP_GITHUB_TOKEN: testGithubToken });
  assert.deepEqual(config.catchUp, { repos: ["alpha/one", "Beta-2/two.three_4", "gamma/.github"], token: testGithubToken });
  assert.deepEqual(readConfig(complete).catchUp, { repos: [], token: "" });
  assert.deepEqual(readConfig({ ...complete, CATCH_UP_REPOS: "", CATCH_UP_GITHUB_TOKEN: "" }).catchUp, { repos: [], token: "" });
});

test("CATCH_UP_REPOS takes up to ten repos, each an owner and a name as GitHub allows them, once each, and refuses anything else without repeating it", () => {
  const ten = Array.from({ length: 10 }, (_unused, index) => `alpha/repo${index}`);
  assert.equal(readConfig({ ...complete, CATCH_UP_REPOS: ten.join(",") }).catchUp.repos.length, 10);
  assert.deepEqual(readConfig({ ...complete, CATCH_UP_REPOS: `${"a".repeat(39)}/${"b".repeat(100)}` }).catchUp.repos, [`${"a".repeat(39)}/${"b".repeat(100)}`]);
  const refused = [
    [...ten, "alpha/eleven"].join(","),
    "alpha",
    "alpha/one/two",
    "alpha/",
    "/one",
    "-alpha/one",
    "alpha-/one",
    "al--pha/one",
    "al_pha/one",
    `${"a".repeat(40)}/one`,
    `alpha/${"b".repeat(101)}`,
    "alpha/.",
    "alpha/..",
    "alpha/one two",
    "alpha/one,",
    ",alpha/one",
    "alpha/one, beta/two",
    "alpha/one,ALPHA/One",
    "alpha/one?per_page=100",
    "alpha/one#x",
    "alpha/%2e%2e",
    "alpha/one\nbeta/two",
    "https://github.com/alpha/one",
  ];
  for (const value of refused) {
    assert.throws(() => readConfig({ ...complete, CATCH_UP_REPOS: value }), (error: Error) => {
      assert.equal(error.message, "Settings in api/.env with a value that isn't allowed: CATCH_UP_REPOS (up to 10 GitHub repos as owner/repo, each once, with commas and no spaces between, like alpha/one,beta/two)");
      return true;
    }, value);
  }
  assert.throws(() => readConfig({ ...complete, CATCH_UP: "off", CATCH_UP_REPOS: "alpha" }), { message: /CATCH_UP_REPOS/ }, "it's checked with the switch off too");
});

test("CATCH_UP_GITHUB_TOKEN must be a fine-grained token, and a refusal names the setting, never the token", () => {
  const refused = [`ghp_${"a".repeat(36)}`, "github_pat_short", `${testGithubToken} `, `${testGithubToken}-x`, `Bearer ${testGithubToken}`, `github_pat_${"a".repeat(251)}`];
  for (const value of refused) {
    assert.throws(() => readConfig({ ...complete, CATCH_UP_GITHUB_TOKEN: value }), (error: Error) => {
      assert.equal(error.message, "Settings in api/.env with a value that isn't allowed: CATCH_UP_GITHUB_TOKEN (a fine-grained GitHub token, starting github_pat_)");
      assert.equal(error.message.includes(value), false);
      return true;
    }, value);
  }
  assert.equal(readConfig({ ...complete, CATCH_UP_GITHUB_TOKEN: `github_pat_${"a".repeat(250)}` }).catchUp.token.length, 261);
});

test("SPOTIFY must be written out, as exactly on or off, and needs no ntfy topic", () => {
  assert.throws(() => readConfig({ ...complete, SPOTIFY: undefined }), { message: "Missing settings in api/.env: SPOTIFY" });
  for (const value of ["yes", "On", "true", " on"]) assert.throws(() => readConfig({ ...complete, SPOTIFY: value }), { message: "Settings in api/.env that must be on or off: SPOTIFY" }, value);
  const on = readConfig({ ...allOff, SPOTIFY: "on", NTFY_TOPIC: undefined, HEALTHCHECK_URL: undefined });
  assert.equal(on.features.spotify, true);
  assert.deepEqual(switchedOff(on.features), ["alerts", "heartbeat", "daily summary", "brain inbox", "note uploads", "deal watcher", "find my phone", "train times", "train alerts", "expiry alerts", "watchers", "catch-up", "modes", "reminders", "dev chores", "sessions", "talk to Jarvis", "the wall", "the projector", "the events feed", "the morning", "switch flipping"]);
  assert.deepEqual(on.spotify, { clientId: "0123456789abcdef0123456789abcdef", redirectUri: "https://hub.home/spotify.html" });
});

test("with SPOTIFY off, its client ID and redirect address aren't needed, and nothing is kept from them", () => {
  const off = readConfig({ ...allOff, SPOTIFY_CLIENT_ID: undefined, SPOTIFY_REDIRECT_URI: undefined });
  assert.deepEqual([off.features.spotify, off.spotify], [false, { clientId: "", redirectUri: "" }]);
  assert.throws(() => readConfig({ ...complete, SPOTIFY_CLIENT_ID: "", SPOTIFY_REDIRECT_URI: "" }), { message: "Missing settings in api/.env: SPOTIFY_CLIENT_ID, SPOTIFY_REDIRECT_URI" });
});

test("SPOTIFY_CLIENT_ID must be the dashboard's 32 hex characters, and a refusal names the setting, never the value", () => {
  for (const value of ["0123456789ABCDEF0123456789ABCDEF", "0123456789abcdef0123456789abcde", "0123456789abcdef0123456789abcdef0", "0123456789abcdef0123456789abcdeg", " 0123456789abcdef0123456789abcdef", "secret-looking-value"]) {
    assert.throws(() => readConfig({ ...complete, SPOTIFY_CLIENT_ID: value }), (error: Error) => {
      assert.equal(error.message, "Settings in api/.env with a value that isn't allowed: SPOTIFY_CLIENT_ID (your app's Client ID from Spotify's developer dashboard: 32 characters, 0 to 9 and a to f)");
      assert.ok(!error.message.includes(value.trim()) || value.trim() === "");
      return true;
    }, value);
  }
});

test("SPOTIFY_REDIRECT_URI takes https, or http on a loopback address with a port, written exactly, and nothing else", () => {
  for (const value of ["https://hub.home/spotify.html", "https://hub.home:8443/spotify.html", "http://127.0.0.1:8888/callback", "http://[::1]:8888/callback", "https://hub.home/"]) assert.equal(readConfig({ ...complete, SPOTIFY_REDIRECT_URI: value }).spotify.redirectUri, value, value);
  const refused = "Settings in api/.env with a value that isn't allowed: SPOTIFY_REDIRECT_URI (exactly the Redirect URI in your app's settings: an https address, or http on 127.0.0.1 or [::1] with a port, with a path and no ?, # or spaces, like https://hub.home/spotify.html)";
  for (const value of ["http://hub.home/spotify.html", "https://localhost/callback", "http://localhost:8888/callback", "http://127.0.0.1/callback", "https://hub.home", "https://hub.home/spotify.html?x=1", "https://hub.home/spotify.html#top", "https://hub.home/a b", "HTTPS://hub.home/spotify.html", "https://user:pass@hub.home/spotify.html", "ftp://hub.home/spotify.html", "spotify.html", "hub-app://callback", `https://hub.home/${"a".repeat(300)}`]) {
    assert.throws(() => readConfig({ ...complete, SPOTIFY_REDIRECT_URI: value }), { message: refused }, value);
  }
});

test("TALK must be written out, as exactly on or off, and needs no other setting", () => {
  assert.throws(() => readConfig({ ...complete, TALK: undefined }), { message: "Missing settings in api/.env: TALK" });
  for (const value of ["yes", "On", "true", " on"]) assert.throws(() => readConfig({ ...complete, TALK: value }), { message: "Settings in api/.env that must be on or off: TALK" }, value);
  const on = readConfig({ ...allOff, TALK: "on", NTFY_TOPIC: undefined, HEALTHCHECK_URL: undefined });
  assert.equal(on.features.talk, true);
  assert.deepEqual(switchedOff(on.features), ["alerts", "heartbeat", "daily summary", "brain inbox", "note uploads", "deal watcher", "find my phone", "train times", "train alerts", "expiry alerts", "watchers", "catch-up", "modes", "reminders", "dev chores", "sessions", "Spotify", "the wall", "the projector", "the events feed", "the morning", "switch flipping"]);
  assert.equal(readConfig({ ...complete, TALK: "off" }).features.talk, false);
});

test("LOGIN_GUARD must be written out, as exactly on or off, needs no other setting and isn't a feature", () => {
  assert.throws(() => readConfig({ ...complete, LOGIN_GUARD: undefined }), { message: "Missing settings in api/.env: LOGIN_GUARD" });
  assert.throws(() => readConfig({ ...complete, LOGIN_GUARD: "" }), { message: "Missing settings in api/.env: LOGIN_GUARD" });
  for (const value of ["yes", "On", "true", " on", "on "]) assert.throws(() => readConfig({ ...complete, LOGIN_GUARD: value }), { message: "Settings in api/.env that must be on or off: LOGIN_GUARD" }, value);
  const on = readConfig({ ...allOff, LOGIN_GUARD: "on", NTFY_TOPIC: undefined, HEALTHCHECK_URL: undefined });
  assert.deepEqual(on.login, { guard: true, sessions: false });
  assert.equal(switchedOff(on.features).length, featureCount);
  assert.deepEqual(readConfig({ ...complete, LOGIN_GUARD: "off" }).login, { guard: false, sessions: false });
  assert.deepEqual(readConfig({ ...complete, LOGIN_GUARD: "on" }).features, readConfig(complete).features);
});

test("LOGIN_SESSIONS is off unless written as on, needs no other setting, isn't a switch a chore can flip and takes only on or off", () => {
  assert.equal(readConfig(complete).login.sessions, false);
  assert.equal(readConfig({ ...complete, LOGIN_SESSIONS: "" }).login.sessions, false);
  assert.equal(readConfig({ ...complete, LOGIN_SESSIONS: "off" }).login.sessions, false);
  const on = readConfig({ ...allOff, LOGIN_SESSIONS: "on", NTFY_TOPIC: undefined, HEALTHCHECK_URL: undefined });
  assert.deepEqual(on.login, { guard: false, sessions: true });
  assert.deepEqual(readConfig({ ...complete, LOGIN_SESSIONS: "on", LOGIN_GUARD: "on" }).login, { guard: true, sessions: true });
  assert.deepEqual(readConfig({ ...complete, LOGIN_SESSIONS: "on" }).features, readConfig(complete).features);
  assert.equal(Object.values(switchKeys).includes("LOGIN_SESSIONS"), false);
  for (const value of ["yes", "On", "true", " on", "on ", "1"]) assert.throws(() => readConfig({ ...complete, LOGIN_SESSIONS: value }), { message: "Settings in api/.env with a value that isn't allowed: LOGIN_SESSIONS (off or on)" }, value);
});

test("FIND_PHONE must be written out, as exactly on or off", () => {
  assert.throws(() => readConfig({ ...complete, FIND_PHONE: undefined }), { message: "Missing settings in api/.env: FIND_PHONE" });
  assert.throws(() => readConfig({ ...complete, FIND_PHONE: "yes" }), { message: "Settings in api/.env that must be on or off: FIND_PHONE" });
  assert.equal(readConfig({ ...complete, FIND_PHONE: "off" }).features.findPhone, false);
});

test("a switch with a bad value doesn't make its settings required", () => {
  assert.throws(() => readConfig({ ...allOff, HEARTBEAT: "yes", HEALTHCHECK_URL: undefined }), {
    message: "Settings in api/.env that must be on or off: HEARTBEAT",
  });
});

test("the API token and service keys are needed even with every feature off", () => {
  assert.throws(
    () => readConfig({ ...allOff, API_TOKEN: undefined, QBIT_API_KEY: undefined, JELLYFIN_API_KEY: undefined }),
    { message: "Missing settings in api/.env: API_TOKEN, QBIT_API_KEY, JELLYFIN_API_KEY" },
  );
});

test("everything off still works when the feature settings are present", () => {
  const config = readConfig(allOff);
  assert.deepEqual(config.features, { alerts: false, heartbeat: false, dailySummary: false, memoryInbox: false, memoryUpload: false, deals: false, findPhone: false, trains: false, trainAlerts: false, expiryAlerts: false, watchers: false, catchUp: false, modes: false, reminders: false, chores: false, sessions: false, spotify: false, talk: false, wall: false, projector: false, events: false, morning: false, switches: false });
  assert.equal(config.ntfyTopic, "test-topic");
  assert.equal(config.healthcheckUrl, "https://hc-ping.com/test");
});

test("switchedOff lists nothing when everything is on", () => {
  assert.deepEqual(switchedOff({ alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true }), []);
});

test("switchedOff names each feature that's off, in plain words and a fixed order", () => {
  assert.deepEqual(switchedOff({ alerts: false, heartbeat: false, dailySummary: false, memoryInbox: false, memoryUpload: false, deals: false, findPhone: false, trains: false, trainAlerts: false, expiryAlerts: false, watchers: false, catchUp: false, modes: false, reminders: false, chores: false, sessions: false, spotify: false, talk: false, wall: false, projector: false, events: false, morning: false, switches: false }), [
    "alerts",
    "heartbeat",
    "daily summary",
    "brain inbox",
    "note uploads",
    "deal watcher",
    "find my phone",
    "train times",
    "train alerts",
    "expiry alerts",
    "watchers",
    "catch-up",
    "modes",
    "reminders",
    "dev chores",
    "sessions",
    "Spotify",
    "talk to Jarvis",
    "the wall",
    "the projector",
    "the events feed",
    "the morning",
    "switch flipping",
  ]);
  assert.deepEqual(switchedOff({ alerts: true, heartbeat: true, dailySummary: false, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true }), ["daily summary"]);
  assert.deepEqual(switchedOff({ alerts: false, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true }), ["alerts"]);
  assert.deepEqual(switchedOff({ alerts: true, heartbeat: true, dailySummary: true, memoryInbox: false, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true }), ["brain inbox"]);
  assert.deepEqual(switchedOff({ alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: false, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true }), ["note uploads"]);
});

test("switchedOff agrees with what readConfig reads", () => {
  const config = readConfig({ ...complete, HEARTBEAT: "off" });
  assert.deepEqual(switchedOff(config.features), ["heartbeat"]);
});

test("the brain inbox switch needs no other setting", () => {
  assert.equal(readConfig({ ...allOff, MEMORY_INBOX: "on", NTFY_TOPIC: undefined, HEALTHCHECK_URL: undefined }).features.memoryInbox, true);
});

test("a missing MEMORY_INBOX is refused, so the brain inbox can't switch itself off quietly", () => {
  assert.throws(() => readConfig({ ...complete, MEMORY_INBOX: undefined }), {
    message: "Missing settings in api/.env: MEMORY_INBOX",
  });
});

test("MEMORY_INBOX must be exactly on or off", () => {
  assert.throws(() => readConfig({ ...complete, MEMORY_INBOX: "yes" }), {
    message: "Settings in api/.env that must be on or off: MEMORY_INBOX",
  });
});

test("a missing MEMORY_UPLOAD is refused like any other switch", () => {
  assert.throws(() => readConfig({ ...complete, MEMORY_UPLOAD: undefined }), {
    message: "Missing settings in api/.env: MEMORY_UPLOAD",
  });
});

test("MEMORY_UPLOAD must be exactly on or off", () => {
  assert.throws(() => readConfig({ ...complete, MEMORY_UPLOAD: "On" }), {
    message: "Settings in api/.env that must be on or off: MEMORY_UPLOAD",
  });
});

test("note uploads and the inbox count switch separately", () => {
  const features = readConfig({ ...complete, MEMORY_INBOX: "off", MEMORY_UPLOAD: "on" }).features;
  assert.equal(features.memoryInbox, false);
  assert.equal(features.memoryUpload, true);
  assert.deepEqual(switchedOff(features), ["brain inbox"]);
});

const dealsOff = { ...complete, DEALS: "off", DEALS_SEEN: undefined, EBAY_ENVIRONMENT: undefined, EBAY_CLIENT_ID: undefined, EBAY_CLIENT_SECRET: undefined, DEALS_AI: undefined };

test("a missing DEALS is refused like any other switch", () => {
  assert.throws(() => readConfig({ ...complete, DEALS: undefined }), {
    message: "Missing settings in api/.env: DEALS",
  });
});

test("DEALS must be exactly on or off", () => {
  for (const value of ["yes", "On", "true", "sandbox"]) {
    assert.throws(() => readConfig({ ...complete, DEALS: value }), {
      message: "Settings in api/.env that must be on or off: DEALS",
    });
  }
});

test("with the deal watcher off, none of its settings are needed, and it shows as switched off", () => {
  const config = readConfig(dealsOff);
  assert.equal(config.features.deals, false);
  assert.deepEqual(config.deals, { seen: "memory", ebayEnvironment: "production", ebayClientId: "", ebayClientSecret: "", ai: false });
  assert.deepEqual(switchedOff(config.features), ["deal watcher"]);
});

test("with the deal watcher on, each of its settings is needed, and all the missing ones are named at once", () => {
  assert.throws(() => readConfig({ ...dealsOff, DEALS: "on" }), {
    message: "Missing settings in api/.env: DEALS_SEEN, EBAY_ENVIRONMENT, EBAY_CLIENT_ID, EBAY_CLIENT_SECRET, DEALS_AI",
  });
  for (const name of ["DEALS_SEEN", "EBAY_ENVIRONMENT", "EBAY_CLIENT_ID", "EBAY_CLIENT_SECRET", "DEALS_AI"]) {
    assert.throws(() => readConfig({ ...complete, [name]: undefined }), { message: `Missing settings in api/.env: ${name}` });
    assert.throws(() => readConfig({ ...complete, [name]: "" }), { message: `Missing settings in api/.env: ${name}` });
  }
});

test("the deal watcher needs the ntfy topic even with alerts and the daily summary off", () => {
  assert.throws(() => readConfig({ ...complete, ALERTS: "off", DAILY_SUMMARY: "off", NTFY_TOPIC: undefined }), {
    message: "Missing settings in api/.env: NTFY_TOPIC",
  });
  assert.equal(readConfig({ ...dealsOff, ALERTS: "off", DAILY_SUMMARY: "off", FIND_PHONE: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", REMINDERS: "off", NTFY_TOPIC: undefined }).ntfyTopic, "");
});

test("the deal watcher's settings are read as given", () => {
  const config = readConfig({ ...complete, DEALS_SEEN: "disk", EBAY_ENVIRONMENT: "sandbox", EBAY_CLIENT_ID: " id=with#odd ", EBAY_CLIENT_SECRET: "s3cret=" });
  assert.deepEqual(config.deals, { seen: "disk", ebayEnvironment: "sandbox", ebayClientId: " id=with#odd ", ebayClientSecret: "s3cret=", ai: false });
});

test("DEALS_SEEN must be memory or disk, exactly", () => {
  for (const value of ["file", "Memory", "DISK", "on", "off", " memory", "disk "]) {
    assert.throws(() => readConfig({ ...complete, DEALS_SEEN: value }), {
      message: "Settings in api/.env with a value that isn't allowed: DEALS_SEEN (memory or disk)",
    });
  }
});

test("EBAY_ENVIRONMENT must be production or sandbox, exactly", () => {
  for (const value of ["prod", "Production", "live", "test", "on"]) {
    assert.throws(() => readConfig({ ...complete, EBAY_ENVIRONMENT: value }), {
      message: "Settings in api/.env with a value that isn't allowed: EBAY_ENVIRONMENT (production or sandbox)",
    });
  }
});

test("a choice with a bad value is refused even while the deal watcher is off, so a typo can't wait for the day it's switched on", () => {
  assert.throws(() => readConfig({ ...dealsOff, DEALS_SEEN: "file" }), {
    message: "Settings in api/.env with a value that isn't allowed: DEALS_SEEN (memory or disk)",
  });
});

test("every kind of problem is reported together, in a fixed order", () => {
  assert.throws(() => readConfig({ ...complete, API_TOKEN: undefined, HEARTBEAT: "yes", DEALS_SEEN: "file", EBAY_ENVIRONMENT: "live", EBAY_CLIENT_SECRET: undefined }), {
    message:
      "Missing settings in api/.env: API_TOKEN, EBAY_CLIENT_SECRET. Settings in api/.env that must be on or off: HEARTBEAT. Settings in api/.env with a value that isn't allowed: DEALS_SEEN (memory or disk), EBAY_ENVIRONMENT (production or sandbox)",
  });
});

test("an error about the deal settings never includes the eBay keys or a bad value", () => {
  const env = { ...complete, EBAY_CLIENT_ID: "real-looking-id", EBAY_CLIENT_SECRET: "real-looking-secret", DEALS_SEEN: "somewhere-odd", NTFY_TOPIC: undefined };
  assert.throws(
    () => readConfig(env),
    (error: Error) => ["real-looking-id", "real-looking-secret", "somewhere-odd"].every((value) => !error.message.includes(value)),
  );
});

test("DEALS_AI is its own switch: exactly on or off, and off unless it says on", () => {
  assert.equal(readConfig({ ...complete, DEALS_AI: "on" }).deals.ai, true);
  assert.equal(readConfig({ ...complete, DEALS_AI: "off" }).deals.ai, false);
  assert.equal(readConfig(dealsOff).deals.ai, false);
  for (const value of ["ON", "true", "yes", "1", " on"]) {
    assert.throws(() => readConfig({ ...complete, DEALS_AI: value }), { message: "Settings in api/.env that must be on or off: DEALS_AI" });
    assert.throws(() => readConfig({ ...dealsOff, DEALS_AI: value }), { message: "Settings in api/.env that must be on or off: DEALS_AI" });
  }
});

test("with the deal watcher off, DEALS_AI=on changes nothing that's switched on", () => {
  const config = readConfig({ ...dealsOff, DEALS_AI: "on" });
  assert.equal(config.features.deals, false);
  assert.deepEqual(switchedOff(config.features), ["deal watcher"]);
});

test("DEALS_PAGE is off unless it says on, needs DEALS=on, and changes nothing else in the deal settings", () => {
  assert.equal(readConfig(complete).deals.page, undefined);
  assert.equal(readConfig({ ...complete, DEALS_PAGE: "off" }).deals.page, undefined);
  assert.equal(readConfig({ ...complete, DEALS_PAGE: "on" }).deals.page, true);
  assert.deepEqual(Object.keys(readConfig(complete).deals), ["seen", "ebayEnvironment", "ebayClientId", "ebayClientSecret", "ai"]);
  assert.throws(() => readConfig({ ...dealsOff, DEALS_PAGE: "on" }), { message: "Settings in api/.env with a value that isn't allowed: DEALS_PAGE (on needs DEALS=on too)" });
  for (const value of ["yes", "ON", "true"]) assert.throws(() => readConfig({ ...complete, DEALS_PAGE: value }), { message: "Settings in api/.env with a value that isn't allowed: DEALS_PAGE (off or on)" });
});

test("train times need the rail key, both stations and the board's address while they're on, and not while they're off", () => {
  assert.throws(() => readConfig({ ...complete, RAIL_DATA_KEY: undefined, TRAINS_FROM: undefined, TRAINS_TO: "", TRAINS_BOARD_URL: undefined }), {
    message: "Missing settings in api/.env: RAIL_DATA_KEY, TRAINS_FROM, TRAINS_TO, TRAINS_BOARD_URL",
  });
  const off = readConfig({ ...complete, TRAINS: "off", TRAIN_ALERTS: "off", RAIL_DATA_KEY: undefined, TRAINS_FROM: undefined, TRAINS_TO: undefined, TRAINS_BOARD_URL: undefined });
  assert.deepEqual([off.features.trains, off.trains], [false, { key: "", from: "", to: "", boardUrl: "" }]);
});

test("a station must be three capital letters, and the board an https address on raildata.org.uk, even while train times are off", () => {
  for (const station of ["aaa", "AAAA", "AA", "A1B", " AAA"]) {
    assert.throws(() => readConfig({ ...complete, TRAINS_TO: station }), { message: "Settings in api/.env with a value that isn't allowed: TRAINS_TO (a station's three-letter code in capitals, like KGX)" }, station);
  }
  for (const url of ["http://api1.raildata.org.uk/board", "https://raildata.org.uk.example.com/board", "https://example.com/raildata.org.uk", "https://user:pass@api1.raildata.org.uk/board", "https://api1.raildata.org.uk/board?x=1", "https://api1.raildata.org.uk/board#x", "https://api1.raildata.org.uk/LDBWS/api/20220120/GetDepartureBoard/{crs}", "not a url"]) {
    assert.throws(() => readConfig({ ...complete, TRAINS: "off", TRAIN_ALERTS: "off", TRAINS_BOARD_URL: url }), { message: "Settings in api/.env with a value that isn't allowed: TRAINS_BOARD_URL (an https address on raildata.org.uk ending just before the station code, with no ?, # or {crs} part)" }, url);
  }
  assert.equal(readConfig({ ...complete, TRAINS_BOARD_URL: "https://raildata.org.uk/x//" }).trains.boardUrl, "https://raildata.org.uk/x");
});

test("an error about the train settings never includes the rail key", () => {
  assert.throws(() => readConfig({ ...complete, RAIL_DATA_KEY: "secret-rail-key", TRAINS_FROM: "bad" }), (error: Error) => !error.message.includes("secret-rail-key"));
});

test("TRAINS must be written out, as exactly on or off", () => {
  assert.throws(() => readConfig({ ...complete, TRAINS: undefined }), { message: "Missing settings in api/.env: TRAINS" });
  assert.throws(() => readConfig({ ...complete, TRAINS: "yes" }), { message: "Settings in api/.env that must be on or off: TRAINS" });
});

test("the rail key must be printable with no spaces, said without its value, and the two stations must differ", () => {
  for (const key of ["a key", "key\u0001", "k\u00e9y"]) {
    assert.throws(() => readConfig({ ...complete, RAIL_DATA_KEY: key }), (error: Error) => error.message === "Settings in api/.env with a value that isn't allowed: RAIL_DATA_KEY (printable characters with no spaces)" && !error.message.includes(key), key);
  }
  assert.throws(() => readConfig({ ...complete, TRAINS_TO: "AAA" }), { message: "Settings in api/.env with a value that isn't allowed: TRAINS_TO (a different station from TRAINS_FROM)" });
});


const alertsOff = { ...complete, TRAIN_ALERTS: "off", TRAIN_ALERT_DAYS: undefined, TRAIN_ALERT_WINDOW: undefined, TRAIN_ALERT_REMINDER: undefined };

const journey = { TRAINS_CHANGE_AT: "CCC", TRAINS_CHANGE_MINUTES: "3", RAIL_ARRIVALS_KEY: "test-arrivals-key", TRAINS_ARRIVALS_URL: "https://api1.raildata.org.uk/test-arrivals/GetArrBoardWithDetails", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/test-board/GetDepartureBoard" };

test("with a change station, train times follow the journey through it, with the walk, the arrival board's key and address, and the detailed board next to the plain one", () => {
  assert.deepEqual(readConfig({ ...complete, ...journey }).trains, {
    key: "test-rail-key",
    from: "AAA",
    to: "BBB",
    boardUrl: "https://api1.raildata.org.uk/test-board/GetDepartureBoard",
    journey: { at: "CCC", walk: 3, arrivalsKey: "test-arrivals-key", arrivalsUrl: "https://api1.raildata.org.uk/test-arrivals/GetArrBoardWithDetails", detailsUrl: "https://api1.raildata.org.uk/test-board/GetDepBoardWithDetails" },
  });
  assert.equal(readConfig({ ...complete, ...journey, TRAINS_BOARD_URL: "https://api1.raildata.org.uk/test-board/GetDepBoardWithDetails" }).trains.journey?.detailsUrl, "https://api1.raildata.org.uk/test-board/GetDepBoardWithDetails");
  assert.equal("journey" in readConfig(complete).trains, false, "without one, train times are as before");
  assert.equal(readConfig({ ...complete, TRAINS_CHANGE_MINUTES: "3", RAIL_ARRIVALS_KEY: "test-arrivals-key" }).trains.journey, undefined, "the other journey settings do nothing on their own");
});

test("a change station needs the walk and the arrival board's key and address while train times are on, and not while they're off", () => {
  assert.throws(() => readConfig({ ...complete, TRAINS_CHANGE_AT: "CCC", TRAINS_BOARD_URL: journey.TRAINS_BOARD_URL }), { message: "Missing settings in api/.env: TRAINS_CHANGE_MINUTES, RAIL_ARRIVALS_KEY, TRAINS_ARRIVALS_URL" });
  assert.equal(readConfig({ ...complete, TRAINS: "off", TRAIN_ALERTS: "off", TRAINS_CHANGE_AT: "CCC", TRAINS_BOARD_URL: journey.TRAINS_BOARD_URL }).features.trains, false);
});

test("the change station, walk and arrival board's address are checked, and the arrival key is never shown", () => {
  for (const station of ["ccc", "CC", "CCCC", "C C"]) assert.throws(() => readConfig({ ...complete, ...journey, TRAINS_CHANGE_AT: station }), { message: "Settings in api/.env with a value that isn't allowed: TRAINS_CHANGE_AT (a station's three-letter code in capitals, like KGX)" }, station);
  for (const station of ["AAA", "BBB"]) assert.throws(() => readConfig({ ...complete, ...journey, TRAINS_CHANGE_AT: station }), { message: "Settings in api/.env with a value that isn't allowed: TRAINS_CHANGE_AT (a different station from TRAINS_FROM and TRAINS_TO)" }, station);
  for (const walk of ["0", "31", "3.5", "-1", "three", "100"]) assert.throws(() => readConfig({ ...complete, ...journey, TRAINS_CHANGE_MINUTES: walk }), { message: "Settings in api/.env with a value that isn't allowed: TRAINS_CHANGE_MINUTES (a whole number of minutes from 1 to 30, like 3)" }, walk);
  for (const walk of ["1", "30", "04"]) assert.equal(readConfig({ ...complete, ...journey, TRAINS_CHANGE_MINUTES: walk }).trains.journey?.walk, Number(walk), walk);
  for (const key of ["a key", "key\u0001"]) assert.throws(() => readConfig({ ...complete, ...journey, RAIL_ARRIVALS_KEY: key }), (error: Error) => error.message === "Settings in api/.env with a value that isn't allowed: RAIL_ARRIVALS_KEY (printable characters with no spaces)" && !error.message.includes(key), key);
  for (const url of ["https://api1.raildata.org.uk/test-arrivals/GetArrivalBoard", "https://api1.raildata.org.uk/test-arrivals/GetArrBoardWithDetails/{crs}", "https://example.com/GetArrBoardWithDetails", "http://api1.raildata.org.uk/GetArrBoardWithDetails"]) {
    assert.throws(() => readConfig({ ...complete, ...journey, TRAINS_ARRIVALS_URL: url }), { message: "Settings in api/.env with a value that isn't allowed: TRAINS_ARRIVALS_URL (the Live Arrival Board's https address on raildata.org.uk, ending in GetArrBoardWithDetails, with no ?, # or {crs} part)" }, url);
  }
  assert.throws(() => readConfig({ ...complete, ...journey, TRAINS_BOARD_URL: "https://api1.raildata.org.uk/test-board" }), { message: "Settings in api/.env with a value that isn't allowed: TRAINS_BOARD_URL (with TRAINS_CHANGE_AT set, an address ending in GetDepartureBoard or GetDepBoardWithDetails)" });
});

test("TRAIN_ALERTS must be written out, as exactly on or off", () => {
  assert.throws(() => readConfig({ ...complete, TRAIN_ALERTS: undefined }), { message: "Missing settings in api/.env: TRAIN_ALERTS" });
  assert.throws(() => readConfig({ ...complete, TRAIN_ALERTS: "On" }), { message: "Settings in api/.env that must be on or off: TRAIN_ALERTS" });
});

test("train alerts need their days, window and reminder while they're on, and not while they're off", () => {
  assert.throws(() => readConfig({ ...alertsOff, TRAIN_ALERTS: "on" }), {
    message: "Missing settings in api/.env: TRAIN_ALERT_DAYS, TRAIN_ALERT_WINDOW, TRAIN_ALERT_REMINDER",
  });
  const off = readConfig(alertsOff);
  assert.deepEqual([off.features.trainAlerts, off.trainAlerts], [false, { days: [], start: 0, end: 0, reminder: 0 }]);
  assert.deepEqual(switchedOff(off.features), ["train alerts"]);
});

test("train alerts need train times on too, said only when TRAINS is off rather than missing or wrong", () => {
  assert.throws(() => readConfig({ ...complete, TRAINS: "off" }), { message: "Settings in api/.env with a value that isn't allowed: TRAIN_ALERTS (on needs TRAINS=on too)" });
  assert.throws(() => readConfig({ ...complete, TRAINS: "yes" }), { message: "Settings in api/.env that must be on or off: TRAINS" });
  assert.throws(() => readConfig({ ...complete, TRAINS: undefined }), { message: "Missing settings in api/.env: TRAINS" });
  assert.equal(readConfig({ ...alertsOff, TRAINS: "off" }).features.trains, false);
});

test("the days are names with commas between, in any case and order, kept in the week's order without repeats", () => {
  assert.deepEqual(readConfig({ ...complete, TRAIN_ALERT_DAYS: "Wed, mon,MON" }).trainAlerts.days, ["mon", "wed"]);
  assert.deepEqual(readConfig({ ...complete, TRAIN_ALERT_DAYS: "sun,sat,fri,thu,wed,tue,mon" }).trainAlerts.days, ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
  for (const days of ["monday", "mon wed", "mon,,wed", "mon,", "1,2", "weekdays"]) {
    assert.throws(() => readConfig({ ...complete, TRAIN_ALERT_DAYS: days }), { message: "Settings in api/.env with a value that isn't allowed: TRAIN_ALERT_DAYS (days from mon, tue, wed, thu, fri, sat and sun, with commas between, like mon,wed)" }, days);
  }
});

test("the window is two 24-hour times, the first earlier, and the reminder a 24-hour time", () => {
  assert.deepEqual(readConfig({ ...complete, TRAIN_ALERT_WINDOW: "00:00 - 22:59", TRAIN_ALERT_REMINDER: "21:00" }).trainAlerts, { days: ["mon", "wed"], start: 0, end: 1379, reminder: 1260 });
  for (const window of ["7:00-8:30", "07:00-07:00", "08:30-07:00", "07:00", "07:00-24:00", "07:60-08:00", "07:00–08:30", "07:00-08:30-09:00", "22:00-23:00"]) {
    assert.throws(() => readConfig({ ...complete, TRAIN_ALERT_WINDOW: window }), { message: "Settings in api/.env with a value that isn't allowed: TRAIN_ALERT_WINDOW (two 24-hour times with a dash between, the first earlier and the second no later than 22:59, like 07:00-08:30)" }, window);
  }
  for (const reminder of ["6:45", "24:00", "06:45am", "06.45", " 06:45"]) {
    assert.throws(() => readConfig({ ...complete, TRAIN_ALERT_REMINDER: reminder }), { message: "Settings in api/.env with a value that isn't allowed: TRAIN_ALERT_REMINDER (a 24-hour time, like 06:45)" }, reminder);
  }
});

test("the reminder must come before the window ends, and no more than two hours before it ends", () => {
  assert.equal(readConfig({ ...complete, TRAIN_ALERT_REMINDER: "08:29" }).trainAlerts.reminder, 509);
  assert.equal(readConfig({ ...complete, TRAIN_ALERT_REMINDER: "06:30" }).trainAlerts.reminder, 390);
  for (const reminder of ["08:30", "09:00"]) {
    assert.throws(() => readConfig({ ...complete, TRAIN_ALERT_REMINDER: reminder }), { message: "Settings in api/.env with a value that isn't allowed: TRAIN_ALERT_REMINDER (a time before TRAIN_ALERT_WINDOW ends)" }, reminder);
  }
  for (const reminder of ["06:29", "05:00"]) {
    assert.throws(() => readConfig({ ...complete, TRAIN_ALERT_REMINDER: reminder }), { message: "Settings in api/.env with a value that isn't allowed: TRAIN_ALERT_REMINDER (no more than 2 hours before TRAIN_ALERT_WINDOW ends, since the board only looks about that far ahead)" }, reminder);
  }
});

test("MODES must be written out, as exactly on or off, and needs no other setting, not even the ntfy topic", () => {
  assert.throws(() => readConfig({ ...complete, MODES: undefined }), { message: "Missing settings in api/.env: MODES" });
  assert.throws(() => readConfig({ ...complete, MODES: "yes" }), { message: "Settings in api/.env that must be on or off: MODES" });
  assert.equal(readConfig({ ...complete, MODES: "off" }).features.modes, false);
  const on = readConfig({ ...allOff, MODES: "on", NTFY_TOPIC: undefined });
  assert.equal(on.features.modes, true);
  assert.deepEqual(on.modes, { bedtimeFrom: null, bedtimeUntil: null });
});

test("BEDTIME_FROM is off when left out or set to off, and otherwise a time from 00:00 to 05:59", () => {
  assert.equal(readConfig({ ...complete, BEDTIME_FROM: "off" }).modes.bedtimeFrom, null);
  assert.deepEqual(readConfig({ ...complete, BEDTIME_FROM: "00:30", BEDTIME_UNTIL: "07:15" }).modes, { bedtimeFrom: 30, bedtimeUntil: 435 });
  assert.deepEqual(readConfig({ ...complete, BEDTIME_FROM: "00:00", BEDTIME_UNTIL: "00:01" }).modes, { bedtimeFrom: 0, bedtimeUntil: 1 });
  assert.equal(readConfig({ ...complete, BEDTIME_FROM: "05:59", BEDTIME_UNTIL: "11:59" }).modes.bedtimeFrom, 359);
  for (const value of ["06:00", "23:30", "1:30", "01:60", "now", "On", "OFF"]) {
    assert.throws(() => readConfig({ ...complete, BEDTIME_FROM: value, BEDTIME_UNTIL: "07:00" }), { message: "Settings in api/.env with a value that isn't allowed: BEDTIME_FROM (off, or a 24-hour time from 00:00 to 05:59, like 00:30)" }, value);
  }
});

test("BEDTIME_UNTIL is needed with BEDTIME_FROM while modes are on, and is a time before midday later than BEDTIME_FROM", () => {
  assert.throws(() => readConfig({ ...complete, BEDTIME_FROM: "00:30" }), { message: "Missing settings in api/.env: BEDTIME_UNTIL" });
  assert.equal(readConfig({ ...complete, MODES: "off", BEDTIME_FROM: "00:30" }).modes.bedtimeFrom, 30);
  assert.deepEqual(readConfig({ ...complete, BEDTIME_UNTIL: "07:00" }).modes, { bedtimeFrom: null, bedtimeUntil: 420 });
  for (const value of ["12:00", "23:00", "7:00", "07:5"]) {
    assert.throws(() => readConfig({ ...complete, BEDTIME_UNTIL: value }), { message: "Settings in api/.env with a value that isn't allowed: BEDTIME_UNTIL (a 24-hour time before midday, like 07:30)" }, value);
  }
  for (const value of ["00:30", "00:10"]) {
    assert.throws(() => readConfig({ ...complete, BEDTIME_FROM: "00:30", BEDTIME_UNTIL: value }), { message: "Settings in api/.env with a value that isn't allowed: BEDTIME_UNTIL (a time later than BEDTIME_FROM)" }, value);
  }
});

test("a bad bedtime is refused even while modes are off, so a typo can't wait for the day they're switched on", () => {
  assert.throws(() => readConfig({ ...complete, MODES: "off", BEDTIME_FROM: "22:00" }), /BEDTIME_FROM/);
  assert.throws(() => readConfig({ ...complete, MODES: "off", BEDTIME_UNTIL: "19:00" }), /BEDTIME_UNTIL/);
});

test("REMINDERS must be written out, as exactly on or off, and needs the ntfy topic while it's on", () => {
  assert.throws(() => readConfig({ ...complete, REMINDERS: undefined }), { message: "Missing settings in api/.env: REMINDERS" });
  assert.throws(() => readConfig({ ...complete, REMINDERS: "On" }), { message: "Settings in api/.env that must be on or off: REMINDERS" });
  assert.equal(readConfig({ ...complete, REMINDERS: "off" }).features.reminders, false);
  assert.throws(() => readConfig({ ...allOff, REMINDERS: "on", NTFY_TOPIC: undefined }), { message: "Missing settings in api/.env: NTFY_TOPIC" });
  assert.equal(readConfig({ ...allOff, REMINDERS: "on" }).features.reminders, true);
  assert.equal(readConfig({ ...allOff, NTFY_TOPIC: undefined }).ntfyTopic, "");
});

test("FIND_PHONE_RING is once unless it says clear or repeat, and FIND_PHONE_SECONDS is 30 unless it's 10 to 120", () => {
  assert.deepEqual(readConfig(complete).phone, { ring: "once", seconds: 30 });
  assert.deepEqual(readConfig({ ...complete, FIND_PHONE_RING: "clear", FIND_PHONE_SECONDS: "10" }).phone, { ring: "clear", seconds: 10 });
  assert.deepEqual(readConfig({ ...complete, FIND_PHONE_RING: "repeat", FIND_PHONE_SECONDS: "120" }).phone, { ring: "repeat", seconds: 120 });
  for (const value of ["ring", "Once", "loud", " once"]) {
    assert.throws(() => readConfig({ ...complete, FIND_PHONE_RING: value }), { message: "Settings in api/.env with a value that isn't allowed: FIND_PHONE_RING (once or clear or repeat)" }, value);
  }
  for (const value of ["9", "121", "30.5", "thirty", "030", "-30", "1000"]) {
    assert.throws(() => readConfig({ ...complete, FIND_PHONE_SECONDS: value }), { message: "Settings in api/.env with a value that isn't allowed: FIND_PHONE_SECONDS (a whole number of seconds from 10 to 120, like 30)" }, value);
  }
  assert.throws(() => readConfig({ ...complete, FIND_PHONE: "off", FIND_PHONE_RING: "loud" }), /FIND_PHONE_RING/);
});

test("CHORES must be written out, as exactly on or off, and needs no other setting, not even the ntfy topic", () => {
  assert.throws(() => readConfig({ ...complete, CHORES: undefined }), { message: "Missing settings in api/.env: CHORES" });
  assert.throws(() => readConfig({ ...complete, CHORES: "yes" }), { message: "Settings in api/.env that must be on or off: CHORES" });
  assert.equal(readConfig({ ...complete, CHORES: "off" }).features.chores, false);
  assert.equal(readConfig({ ...allOff, CHORES: "on", NTFY_TOPIC: undefined }).features.chores, true);
});

test("SESSIONS must be written out, as exactly on or off, and needs no other setting, not even the ntfy topic", () => {
  assert.throws(() => readConfig({ ...complete, SESSIONS: undefined }), { message: "Missing settings in api/.env: SESSIONS" });
  assert.throws(() => readConfig({ ...complete, SESSIONS: "1" }), { message: "Settings in api/.env that must be on or off: SESSIONS" });
  assert.equal(readConfig({ ...complete, SESSIONS: "off" }).features.sessions, false);
  assert.equal(readConfig({ ...allOff, SESSIONS: "on", NTFY_TOPIC: undefined }).features.sessions, true);
});

test("the wall's token and speaking style are only needed while WALL is on", () => {
  const off = readConfig({ ...complete, WALL: "off", WALL_TOKEN: undefined, WALL_SPEAKING: undefined });
  assert.deepEqual(off.wall, { token: "", speaking: "wobble", privatePages: ["roadmap"], remote: false, standby: null, notes: false, music: false, lookUps: false, wand: false, weather: false, weatherTop: "off", builtPages: false });
  assert.equal(off.features.wall, false);
  assert.throws(() => readConfig({ ...complete, WALL_TOKEN: undefined }), { message: "Missing settings in api/.env: WALL_TOKEN" });
  assert.throws(() => readConfig({ ...complete, WALL_SPEAKING: "" }), { message: "Missing settings in api/.env: WALL_SPEAKING" });
});

test("the wall can speak with the string instead of the wobble", () => {
  assert.deepEqual(readConfig({ ...complete, WALL_SPEAKING: "string" }).wall, { token: "test-wall-token-0123456789abcdef0123", speaking: "string", privatePages: ["roadmap"], remote: false, standby: null, notes: false, music: false, lookUps: false, wand: false, weather: false, weatherTop: "off", builtPages: false });
});

test("the wall's speaking style is one of the two by name", () => {
  for (const value of ["Wobble", "sun", "string ", "off"]) {
    assert.throws(() => readConfig({ ...complete, WALL_SPEAKING: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_SPEAKING (wobble or string)" });
  }
});

test("the wall's token is long, printable and has no spaces, and the error never shows it", () => {
  for (const value of ["short-token", "a".repeat(31), `${"a".repeat(31)} b`, `${"a".repeat(32)}\u00e9`, "a".repeat(201)]) {
    assert.throws(
      () => readConfig({ ...complete, WALL_TOKEN: value }),
      (error: Error) => error.message === "Settings in api/.env with a value that isn't allowed: WALL_TOKEN (32 to 200 printable characters with no spaces, like what openssl rand -hex 24 prints)" && !error.message.includes(value),
    );
  }
  assert.equal(readConfig({ ...complete, WALL_TOKEN: "b".repeat(32) }).wall.token, "b".repeat(32));
  assert.equal(readConfig({ ...complete, WALL_TOKEN: "c".repeat(200) }).wall.token, "c".repeat(200));
});

test("the wall's token can't be the hub's own token", () => {
  const same = "d".repeat(48);
  assert.throws(
    () => readConfig({ ...complete, API_TOKEN: same, WALL_TOKEN: same }),
    (error: Error) => error.message === "Settings in api/.env with a value that isn't allowed: WALL_TOKEN (a different token from API_TOKEN, since it only lets a screen show the wall)" && !error.message.includes(same),
  );
});

test("JARVIS_API_TOKEN is left out unless set, so with it unset the settings are exactly as before", () => {
  assert.equal("jarvisToken" in readConfig(complete), false);
  assert.deepEqual(readConfig({ ...complete, JARVIS_API_TOKEN: "" }), readConfig(complete));
  const token = "j".repeat(48);
  assert.equal(readConfig({ ...complete, JARVIS_API_TOKEN: token }).jarvisToken, token);
  assert.equal(readConfig({ ...complete, JARVIS_API_TOKEN: "k".repeat(32) }).jarvisToken, "k".repeat(32));
  assert.equal(readConfig({ ...complete, JARVIS_API_TOKEN: "l".repeat(200) }).jarvisToken, "l".repeat(200));
  assert.equal(readConfig({ ...complete, JARVIS_API_TOKEN: "a=b#c!d~".repeat(4) }).jarvisToken, "a=b#c!d~".repeat(4));
});

test("JARVIS_API_TOKEN must be 32 to 200 printable characters with no spaces, and the error never repeats it", () => {
  for (const bad of ["short-token", "m".repeat(31), `${"a".repeat(20)} ${"b".repeat(20)}`, "x".repeat(201), `${"c".repeat(31)}\u00e9`, ` ${"d".repeat(40)}`, `${"e".repeat(40)}\t`]) {
    assert.throws(() => readConfig({ ...complete, JARVIS_API_TOKEN: bad }), (error: Error) => {
      assert.equal(error.message, "Settings in api/.env with a value that isn't allowed: JARVIS_API_TOKEN (32 to 200 printable characters with no spaces, like what openssl rand -hex 24 prints)");
      assert.ok(!error.message.includes(bad));
      return true;
    });
  }
});

test("JARVIS_API_TOKEN can't be the hub's, the wall's, the game's or the phone's location token, even one that's switched off", () => {
  const same = "s".repeat(40);
  const refusal = "JARVIS_API_TOKEN (a different token from API_TOKEN, WALL_TOKEN, DECKBUILDER_TOKEN and LOCATION_TOKEN, since it tells the hub a request is Jarvis's)";
  assert.throws(() => readConfig({ ...complete, API_TOKEN: same, JARVIS_API_TOKEN: same }), (error: Error) => error.message === `Settings in api/.env with a value that isn't allowed: ${refusal}`);
  for (const other of [{ WALL_TOKEN: same }, { WALL: "off", WALL_TOKEN: same }, { DECKBUILDER: "on", DECKBUILDER_TOKEN: same }, { DECKBUILDER_TOKEN: same }, { LOCATION: "on", LOCATION_TOKEN: same }, { LOCATION_TOKEN: same }]) {
    assert.throws(() => readConfig({ ...complete, ...other, JARVIS_API_TOKEN: same }), (error: Error) => error.message.includes(refusal) && !error.message.includes(same), JSON.stringify(Object.keys(other)));
  }
  assert.equal(readConfig({ ...complete, DECKBUILDER_TOKEN: "t".repeat(40), LOCATION_TOKEN: "u".repeat(40), JARVIS_API_TOKEN: same }).jarvisToken, same);
});

test("the wall is named among what's switched off", () => {
  assert.ok(switchedOff(readConfig({ ...complete, WALL: "off" }).features).includes("the wall"));
  assert.ok(!switchedOff(readConfig(complete).features).includes("the wall"));
});

test("PROJECTOR needs the projector's own address on the home network, an IPv4 address in a private range, and nothing else", () => {
  assert.deepEqual(readConfig(complete).projector, { host: "192.168.1.23", power: "wake-sleep" });
  assert.throws(() => readConfig({ ...complete, PROJECTOR_HOST: undefined }), { message: "Missing settings in api/.env: PROJECTOR_HOST" });
  for (const host of ["10.0.0.5", "172.16.0.1", "172.31.255.255", "192.168.0.250"]) assert.equal(readConfig({ ...complete, PROJECTOR_HOST: host }).projector.host, host);
  for (const host of ["8.8.8.8", "172.32.0.1", "172.15.0.1", "192.168.1.256", "192.168.01.2", "projector.home", "127.0.0.1", "169.254.1.1", " 192.168.1.2", "192.168.1.2:6466", "::1"]) {
    assert.throws(() => readConfig({ ...complete, PROJECTOR_HOST: host }), /Settings in api\/\.env with a value that isn't allowed: PROJECTOR_HOST/, host);
  }
  const off = readConfig({ ...complete, PROJECTOR: "off", PROJECTOR_HOST: undefined });
  assert.equal(off.features.projector, false);
  assert.equal(off.projector.host, "");
});

test("PROJECTOR_POWER is wake-sleep by default, or toggle", () => {
  assert.equal(readConfig({ ...complete, PROJECTOR_POWER: "toggle" }).projector.power, "toggle");
  assert.throws(() => readConfig({ ...complete, PROJECTOR_POWER: "on" }), { message: "Settings in api/.env with a value that isn't allowed: PROJECTOR_POWER (wake-sleep or toggle)" });
});

test("more TVs and opening the hub on them are left out unless set, and each needs PROJECTOR", () => {
  assert.equal("projectorTvs" in readConfig(complete), false);
  assert.equal("projectorTvs" in readConfig({ ...complete, PROJECTOR_TVS: "", PROJECTOR_OPEN_HUB: "off" }), false);
  assert.deepEqual(readConfig({ ...complete, PROJECTOR_TVS: "Spare Room@192.168.1.31" }).projectorTvs, { list: [{ id: "spare-room", name: "spare room", host: "192.168.1.31" }], open: null });
  assert.deepEqual(readConfig({ ...complete, PROJECTOR_OPEN_HUB: "on" }).projectorTvs, { list: [], open: { url: "https://hub.home/wall.html" } });
  assert.deepEqual(readConfig({ ...complete, PROJECTOR_TVS: "den@192.168.1.31", PROJECTOR_OPEN_HUB: "on", HUB_HOSTNAME: "example-server" }).projectorTvs?.open, { url: "https://example-server/wall.html" });
  const notAllowed = /Settings in api\/\.env with a value that isn't allowed: /;
  assert.throws(() => readConfig({ ...complete, PROJECTOR_TVS: "den@8.8.8.8" }), notAllowed);
  assert.throws(() => readConfig({ ...complete, PROJECTOR_TVS: "den@192.168.1.23" }), /PROJECTOR_TVS \(a TV can't have the projector's own address/);
  assert.throws(() => readConfig({ ...complete, PROJECTOR: "off", PROJECTOR_HOST: undefined, PROJECTOR_TVS: "den@192.168.1.31" }), /PROJECTOR_TVS \(needs PROJECTOR=on too\)/);
  assert.throws(() => readConfig({ ...complete, PROJECTOR: "off", PROJECTOR_HOST: undefined, PROJECTOR_OPEN_HUB: "on" }), /PROJECTOR_OPEN_HUB \(on needs PROJECTOR=on too\)/);
  assert.throws(() => readConfig({ ...complete, PROJECTOR_OPEN_HUB: "yes" }), /PROJECTOR_OPEN_HUB \(off or on\)/);
});

test("SCREEN_PROFILES is left out unless set to a list, isn't a switch chore, needs PROJECTOR, and puts ?screen= on the hub's link only for screens with a profile", () => {
  assert.equal("screens" in readConfig(complete), false);
  assert.equal("screens" in readConfig({ ...complete, SCREEN_PROFILES: "off" }), false);
  assert.ok(!Object.values(switchKeys).includes("SCREEN_PROFILES"));
  assert.equal(Object.keys(readConfig({ ...complete, SCREEN_PROFILES: "projector:projector:100:lively" }).features).length, Object.keys(readConfig(complete).features).length);
  assert.deepEqual(readConfig({ ...complete, PROJECTOR_TVS: "front room@192.168.1.31", SCREEN_PROFILES: "projector:projector:100:lively,front room:tv:55:calm", HUB_HOSTNAME: "example-server" }).screens, { list: [{ id: "projector", kind: "projector", inches: 100, calm: "lively" }, { id: "front-room", kind: "tv", inches: 55, calm: "calm" }], wall: "https://example-server/wall.html" });
  assert.deepEqual(readConfig({ ...complete, PROJECTOR_TVS: "front room@192.168.1.31,den@192.168.1.32", PROJECTOR_OPEN_HUB: "on", SCREEN_PROFILES: "front room:tv:55:calm" }).projectorTvs?.open, { url: "https://hub.home/wall.html", screens: ["front-room"] });
  assert.deepEqual(readConfig({ ...complete, PROJECTOR_OPEN_HUB: "on", SCREEN_PROFILES: "off" }).projectorTvs?.open, { url: "https://hub.home/wall.html" });
  assert.throws(() => readConfig({ ...complete, PROJECTOR: "off", PROJECTOR_HOST: undefined, SCREEN_PROFILES: "projector:tv:55:calm" }), /SCREEN_PROFILES \(needs PROJECTOR=on too/);
  assert.throws(() => readConfig({ ...complete, SCREEN_PROFILES: "kitchen:tv:55:calm" }), /Settings in api\/\.env with a value that isn't allowed: SCREEN_PROFILES \(off, or up to 5 screens/);
  assert.throws(() => readConfig({ ...complete, SCREEN_PROFILES: "on" }), /SCREEN_PROFILES \(off, or up to 5 screens/);
});

test("EVENTS must be written out, as exactly on or off, and needs no other setting", () => {
  assert.equal(readConfig(complete).features.events, true);
  assert.equal(readConfig({ ...complete, EVENTS: "off" }).features.events, false);
  assert.throws(() => readConfig({ ...complete, EVENTS: undefined }), { message: "Missing settings in api/.env: EVENTS" });
  assert.throws(() => readConfig({ ...complete, EVENTS: "yes" }), /EVENTS/);
  assert.deepEqual(switchedOff({ ...readConfig(complete).features, events: false }), ["the events feed"]);
});

test("WALL_PRIVATE_PAGES is the wall's pages to hide in guest mode, none when left out, and only the wall's own page names", () => {
  assert.deepEqual(readConfig(complete).wall.privatePages, ["roadmap"]);
  assert.deepEqual(readConfig({ ...complete, WALL_PRIVATE_PAGES: "deals, reminder" }).wall.privatePages, ["deals", "reminder", "roadmap"]);
  assert.throws(() => readConfig({ ...complete, WALL_PRIVATE_PAGES: "deals,stars" }), (error: Error) => error.message.includes(`Settings in api/.env with a value that isn't allowed: WALL_PRIVATE_PAGES (the wall's pages to hide in guest mode, by name, with commas between: ${pageIds.join(", ")})`) && pageIds.includes("server") && pageIds.includes("trainmap"));
});

test("PLAY_TIME on makes the play time page private in guest mode, listed or not, and once only", () => {
  assert.ok(!readConfig(complete).wall.privatePages.includes("playtime"));
  assert.deepEqual(readConfig({ ...complete, PLAY_TIME: "on" }).wall.privatePages, ["playtime", "roadmap"]);
  assert.deepEqual(readConfig({ ...complete, PLAY_TIME: "on", WALL_PRIVATE_PAGES: "deals,playtime" }).wall.privatePages, ["deals", "playtime", "roadmap"]);
});

test("WALL_STANDBY is off unless it's whole minutes from 5 to 120, and anything else is refused", () => {
  assert.equal(readConfig(complete).wall.standby, null);
  assert.equal(readConfig({ ...complete, WALL_STANDBY: "off" }).wall.standby, null);
  assert.equal(readConfig({ ...complete, WALL_STANDBY: "20" }).wall.standby, 20);
  assert.equal(readConfig({ ...complete, WALL_STANDBY: "5" }).wall.standby, 5);
  assert.equal(readConfig({ ...complete, WALL_STANDBY: "120" }).wall.standby, 120);
  for (const value of ["4", "121", "020", "on", "20m", "1.5", "-5"]) assert.throws(() => readConfig({ ...complete, WALL_STANDBY: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_STANDBY (off, or how many quiet minutes before the wall rests, from 5 to 120, like 20)" }, value);
});

test("WALL_BIG_TIMER is off unless set to on, left out of the settings while off, and anything else is refused", () => {
  assert.equal("bigTimer" in readConfig(complete).wall, false);
  assert.equal("bigTimer" in readConfig({ ...complete, WALL_BIG_TIMER: "off" }).wall, false);
  assert.equal(readConfig({ ...complete, WALL_BIG_TIMER: "on" }).wall.bigTimer, true);
  assert.equal(readConfig({ ...complete, REMINDERS: "off", WALL_BIG_TIMER: "on" }).wall.bigTimer, true, "without REMINDERS the API still starts, and there are simply no timers to show");
  for (const value of ["yes", "ON", "true"]) assert.throws(() => readConfig({ ...complete, WALL_BIG_TIMER: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_BIG_TIMER (off or on)" }, value);
});

test("WALL_SURFACES is off unless set to on, left out of the settings while off, and anything else is refused", () => {
  assert.equal("surfaces" in readConfig(complete).wall, false);
  assert.equal("surfaces" in readConfig({ ...complete, WALL_SURFACES: "off" }).wall, false);
  assert.equal(readConfig({ ...complete, WALL_SURFACES: "on" }).wall.surfaces, true);
  for (const value of ["yes", "ON", "2"]) assert.throws(() => readConfig({ ...complete, WALL_SURFACES: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_SURFACES (off or on)" }, value);
});

test("WALL_CAST is off unless set to on, left out of the settings while off, needs WALL, and anything else is refused", () => {
  assert.equal("cast" in readConfig(complete).wall, false);
  assert.equal("cast" in readConfig({ ...complete, WALL_CAST: "off" }).wall, false);
  assert.equal(readConfig({ ...complete, WALL_CAST: "on" }).wall.cast, true);
  assert.throws(() => readConfig({ ...complete, WALL: "off", WALL_TOKEN: "", WALL_CAST: "on" }), /WALL_CAST \(on needs WALL=on too\)/);
  assert.equal("cast" in readConfig({ ...complete, WALL: "off", WALL_TOKEN: "", WALL_CAST: "off" }).wall, false);
  for (const value of ["yes", "ON", "2"]) assert.throws(() => readConfig({ ...complete, WALL_CAST: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_CAST (off or on)" }, value);
});

test("WALL_CAST_TALK is off unless set to on, left out of the settings while off, needs WALL_CAST and TALK, and anything else is refused", () => {
  assert.equal("castTalk" in readConfig(complete).wall, false);
  assert.equal("castTalk" in readConfig({ ...complete, WALL_CAST: "on" }).wall, false);
  assert.equal("castTalk" in readConfig({ ...complete, WALL_CAST: "on", WALL_CAST_TALK: "off" }).wall, false);
  assert.equal(readConfig({ ...complete, WALL_CAST: "on", WALL_CAST_TALK: "on" }).wall.castTalk, true);
  assert.deepEqual({ ...readConfig({ ...complete, WALL_CAST: "on", WALL_CAST_TALK: "on" }), wall: undefined }, { ...readConfig({ ...complete, WALL_CAST: "on" }), wall: undefined }, "nothing outside the wall's settings changes");
  assert.throws(() => readConfig({ ...complete, WALL_CAST_TALK: "on" }), /WALL_CAST_TALK \(on needs WALL_CAST=on and TALK=on too\)/);
  assert.throws(() => readConfig({ ...complete, WALL_CAST: "on", TALK: "off", WALL_CAST_TALK: "on" }), /WALL_CAST_TALK \(on needs WALL_CAST=on and TALK=on too\)/);
  assert.equal("castTalk" in readConfig({ ...complete, TALK: "off", WALL_CAST_TALK: "off" }).wall, false);
  for (const value of ["yes", "ON", "2"]) assert.throws(() => readConfig({ ...complete, WALL_CAST: "on", WALL_CAST_TALK: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_CAST_TALK (off or on)" }, value);
});

test("WALL_MUSIC is off unless set to on, and anything else is refused", () => {
  assert.equal(readConfig(complete).wall.music, false);
  assert.equal(readConfig({ ...complete, WALL_MUSIC: "on" }).wall.music, true);
  assert.throws(() => readConfig({ ...complete, WALL_MUSIC: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: WALL_MUSIC (off or on)" });
});

test("WALL_LOOKUPS is off unless set to on, and anything else is refused", () => {
  assert.equal(readConfig(complete).wall.lookUps, false);
  assert.equal(readConfig({ ...complete, WALL_LOOKUPS: "on" }).wall.lookUps, true);
  assert.equal(readConfig({ ...complete, WALL_LOOKUPS: "off" }).wall.lookUps, false);
  assert.throws(() => readConfig({ ...complete, WALL_LOOKUPS: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: WALL_LOOKUPS (off or on)" });
});

test("WALL_NOTES is off unless set to on, and anything else is refused", () => {
  assert.equal(readConfig(complete).wall.notes, false);
  assert.equal(readConfig({ ...complete, WALL_NOTES: "on" }).wall.notes, true);
  assert.throws(() => readConfig({ ...complete, WALL_NOTES: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: WALL_NOTES (off or on)" });
});

test("WAND is off unless set to on, needs WALL on, and anything else is refused", () => {
  assert.equal(readConfig(complete).wall.wand, false);
  assert.equal(readConfig({ ...complete, WAND: "on" }).wall.wand, true);
  assert.equal(readConfig({ ...complete, WAND: "off" }).wall.wand, false);
  assert.throws(() => readConfig({ ...complete, WAND: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: WAND (off or on)" });
  assert.throws(() => readConfig({ ...complete, WALL: "off", WAND: "on" }), /WAND \(on needs WALL=on too\)/);
  assert.equal(readConfig({ ...complete, WALL: "off", WAND: "off" }).wall.wand, false);
});

test("WALL_REMOTE is off unless set to on, and anything else is refused", () => {
  assert.equal(readConfig(complete).wall.remote, false);
  assert.equal(readConfig({ ...complete, WALL_REMOTE: "on" }).wall.remote, true);
  assert.equal(readConfig({ ...complete, WALL_REMOTE: "off" }).wall.remote, false);
  assert.throws(() => readConfig({ ...complete, WALL_REMOTE: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: WALL_REMOTE (off or on)" });
});

test("the network's sources are off by default, AdGuard's address is the one inside Docker's network, and no login is needed while they're off", () => {
  assert.deepEqual(readConfig(complete).network, { adguard: false, adguardUrl: "http://adguard:3000", adguardUser: "", adguardPassword: "", tailscale: false, tailscaleClientId: "", tailscaleClientSecret: "" });
  assert.deepEqual(readConfig({ ...complete, NETWORK_ADGUARD: "off", NETWORK_TAILSCALE: "off" }).network, readConfig(complete).network);
});

test("NETWORK_ADGUARD=on needs the hub's own AdGuard login, and takes AdGuard's address if given", () => {
  assert.throws(() => readConfig({ ...complete, NETWORK_ADGUARD: "on" }), { message: "Missing settings in api/.env: ADGUARD_USER, ADGUARD_PASSWORD" });
  const on = readConfig({ ...complete, NETWORK_ADGUARD: "on", ADGUARD_USER: "hub-reader", ADGUARD_PASSWORD: "pass word: é", ADGUARD_URL: "https://adguard.example:8443/" });
  assert.deepEqual(on.network, { adguard: true, adguardUrl: "https://adguard.example:8443", adguardUser: "hub-reader", adguardPassword: "pass word: é", tailscale: false, tailscaleClientId: "", tailscaleClientSecret: "" });
  assert.equal(readConfig({ ...complete, NETWORK_ADGUARD: "on", ADGUARD_USER: "hub-reader", ADGUARD_PASSWORD: "p", ADGUARD_URL: "http://192.0.2.5:3000/adguard" }).network.adguardUrl, "http://192.0.2.5:3000/adguard");
  for (const value of ["http://192.0.2.5:3000/adguard", "not a url", "javascript:alert(1)"]) assert.equal(readConfig({ ...complete, ADGUARD_URL: value }).network.adguardUrl, "http://adguard:3000", "ADGUARD_URL is only read while NETWORK_ADGUARD is on");
});

test("NETWORK_TAILSCALE=on needs the trust credential's client ID and secret", () => {
  assert.throws(() => readConfig({ ...complete, NETWORK_TAILSCALE: "on" }), { message: "Missing settings in api/.env: TAILSCALE_CLIENT_ID, TAILSCALE_CLIENT_SECRET" });
  const on = readConfig({ ...complete, NETWORK_TAILSCALE: "on", TAILSCALE_CLIENT_ID: "test-client-id-0123", TAILSCALE_CLIENT_SECRET: "test-client-secret-0123456789" });
  assert.deepEqual([on.network.tailscale, on.network.tailscaleClientId, on.network.tailscaleClientSecret, on.network.adguard], [true, "test-client-id-0123", "test-client-secret-0123456789", false]);
});

test("the network's switches are off or on, and its other settings are refused when they can't be right, never showing the value", () => {
  const refused = (env: Record<string, string>, named: string) => {
    const value = Object.values(env)[0];
    assert.throws(() => readConfig({ ...complete, NETWORK_ADGUARD: "on", ADGUARD_USER: "hub-reader", ADGUARD_PASSWORD: "p", NETWORK_TAILSCALE: "on", TAILSCALE_CLIENT_ID: "k", TAILSCALE_CLIENT_SECRET: "s", ...env }), (error: Error) => error.message.startsWith(`Settings in api/.env with a value that isn't allowed: ${named} (`) && !error.message.replace(/ \([^)]*\)/g, "").includes(value), JSON.stringify(env));
  };
  for (const value of ["yes", "On", "1", "true"]) {
    refused({ NETWORK_ADGUARD: value }, "NETWORK_ADGUARD");
    refused({ NETWORK_TAILSCALE: value }, "NETWORK_TAILSCALE");
  }
  for (const value of ["adguard.example:3000", "ftp://adguard", "http://user:pass@adguard:3000", "http://adguard:3000/?x=1", "http://adguard:3000/#x", "http://adg uard", "http://", "javascript:alert(1)", "http://adguard\\:3000"]) refused({ ADGUARD_URL: value }, "ADGUARD_URL");
  for (const value of ["hub reader", "hub:reader", "x".repeat(101), "tab\tname"]) refused({ ADGUARD_USER: value }, "ADGUARD_USER");
  for (const value of ["line\nbreak", "bell\u0007", "y".repeat(201)]) refused({ ADGUARD_PASSWORD: value }, "ADGUARD_PASSWORD");
  for (const value of ["has space", "z".repeat(201), "é-client"]) refused({ TAILSCALE_CLIENT_ID: value }, "TAILSCALE_CLIENT_ID");
  for (const value of ["test client", "w".repeat(201), "test-é"]) refused({ TAILSCALE_CLIENT_SECRET: value }, "TAILSCALE_CLIENT_SECRET");
});

test("the network's switches don't join the hub's own switch list, so the switch chores and the switchboard are unchanged", () => {
  assert.equal(Object.keys(readConfig(complete).features).length, featureCount);
  assert.ok(!Object.keys(readConfig({ ...complete, NETWORK_TAILSCALE: "on", TAILSCALE_CLIENT_ID: "k", TAILSCALE_CLIENT_SECRET: "s" }).features).some((key) => /network/i.test(key)));
});

const beszelDefaults = { on: false, url: "http://beszel:8090", user: "", password: "", system: "" };
const beszelOn = { SERVER_BESZEL: "on", BESZEL_USER: "hub@example.org", BESZEL_PASSWORD: "fake-beszel-pass" };

test("container states from Beszel are off by default, and nothing else of Beszel's is read while they're off", () => {
  assert.deepEqual(readConfig(complete).beszel, beszelDefaults);
  assert.deepEqual(readConfig({ ...complete, SERVER_BESZEL: "off" }).beszel, beszelDefaults);
  assert.deepEqual(readConfig({ ...complete, BESZEL_URL: "not a url", BESZEL_USER: "no at sign", BESZEL_PASSWORD: "bell\u0007", BESZEL_SYSTEM: "tab\tname" }).beszel, beszelDefaults);
});

test("SERVER_BESZEL=on needs the read-only user's email and password, and takes Beszel's address and the system's name if given", () => {
  assert.throws(() => readConfig({ ...complete, SERVER_BESZEL: "on" }), { message: "Missing settings in api/.env: BESZEL_USER, BESZEL_PASSWORD" });
  assert.deepEqual(readConfig({ ...complete, ...beszelOn }).beszel, { on: true, url: "http://beszel:8090", user: "hub@example.org", password: "fake-beszel-pass", system: "" });
  assert.deepEqual(readConfig({ ...complete, ...beszelOn, BESZEL_URL: "https://beszel.example:8443/", BESZEL_SYSTEM: "your-server" }).beszel, { on: true, url: "https://beszel.example:8443", user: "hub@example.org", password: "fake-beszel-pass", system: "your-server" });
});

test("Beszel's settings are refused in the usual words when they can't be right, never showing the value", () => {
  const refused = (env: Record<string, string>, named: string) => {
    const value = Object.values(env)[0];
    assert.throws(() => readConfig({ ...complete, ...beszelOn, ...env }), (error: Error) => error.message.startsWith(`Settings in api/.env with a value that isn't allowed: ${named} (`) && !error.message.replace(/ \([^)]*\)/g, "").includes(value), JSON.stringify(env));
  };
  for (const value of ["yes", "On", "1", "true"]) refused({ SERVER_BESZEL: value }, "SERVER_BESZEL");
  assert.throws(() => readConfig({ ...complete, SERVER_BESZEL: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: SERVER_BESZEL (off or on)" });
  for (const value of ["beszel:8090", "ftp://beszel", "http://user:pass@beszel:8090", "http://beszel:8090/?x=1", "http://beszel:8090/#x", "http://bes zel", "javascript:alert(1)"]) refused({ BESZEL_URL: value }, "BESZEL_URL");
  for (const value of ["hub", "hub@@example.org", "hub @example.org", "@example.org", "hub@", `${"x".repeat(200)}@example.org`]) refused({ BESZEL_USER: value }, "BESZEL_USER");
  for (const value of ["line\nbreak", "bell\u0007", "y".repeat(201)]) refused({ BESZEL_PASSWORD: value }, "BESZEL_PASSWORD");
  for (const value of ["tab\tname", "s".repeat(81)]) refused({ BESZEL_SYSTEM: value }, "BESZEL_SYSTEM");
  assert.throws(() => readConfig({ ...complete, ...beszelOn, BESZEL_URL: "ftp://beszel" }), { message: "Settings in api/.env with a value that isn't allowed: BESZEL_URL (Beszel's own address, http or https, with no user, password, ?, # or spaces, like http://beszel:8090)" });
  assert.throws(() => readConfig({ ...complete, ...beszelOn, BESZEL_USER: "hub" }), { message: "Settings in api/.env with a value that isn't allowed: BESZEL_USER (the email of the hub's read-only Beszel user: 3 to 200 printable characters with one @ and no spaces)" });
  assert.throws(() => readConfig({ ...complete, ...beszelOn, BESZEL_PASSWORD: "a\nb" }), { message: "Settings in api/.env with a value that isn't allowed: BESZEL_PASSWORD (up to 200 characters with no control characters)" });
  assert.throws(() => readConfig({ ...complete, ...beszelOn, BESZEL_SYSTEM: "a\tb" }), { message: "Settings in api/.env with a value that isn't allowed: BESZEL_SYSTEM (the system's name in Beszel: up to 80 characters with no control characters)" });
});

test("SERVER_BESZEL doesn't join the hub's own switch list, so the switch chores and the switchboard are unchanged", () => {
  assert.equal(Object.keys(readConfig({ ...complete, ...beszelOn }).features).length, featureCount);
  assert.ok(!Object.keys(readConfig({ ...complete, ...beszelOn }).features).some((key) => /beszel/i.test(key)));
});

const kumaDefaults = { on: false, url: "http://kuma:3001", slug: "" };
const kumaOn = { HEALTH_KUMA: "on", KUMA_STATUS_PAGE: "home" };

test("Kuma's monitors and the update count are off by default, and nothing else of theirs is read while they're off", () => {
  assert.deepEqual([readConfig(complete).kuma, readConfig(complete).updates], [kumaDefaults, { on: false }]);
  assert.deepEqual([readConfig({ ...complete, HEALTH_KUMA: "off", SECURITY_UPDATES: "off" }).kuma, readConfig({ ...complete, SECURITY_UPDATES: "off" }).updates], [kumaDefaults, { on: false }]);
  assert.deepEqual(readConfig({ ...complete, KUMA_URL: "not a url", KUMA_STATUS_PAGE: "Not A Slug" }).kuma, kumaDefaults);
});

test("HEALTH_KUMA=on needs the status page's slug, and takes Kuma's address if given; SECURITY_UPDATES=on needs nothing more", () => {
  assert.throws(() => readConfig({ ...complete, HEALTH_KUMA: "on" }), { message: "Missing settings in api/.env: KUMA_STATUS_PAGE" });
  assert.deepEqual(readConfig({ ...complete, ...kumaOn }).kuma, { on: true, url: "http://kuma:3001", slug: "home" });
  assert.deepEqual(readConfig({ ...complete, ...kumaOn, KUMA_URL: "https://kuma.example:3443/", KUMA_STATUS_PAGE: "home-hub-2" }).kuma, { on: true, url: "https://kuma.example:3443", slug: "home-hub-2" });
  assert.deepEqual(readConfig({ ...complete, ...kumaOn, KUMA_STATUS_PAGE: "Home-Hub" }).kuma.slug, "home-hub", "Kuma lowercases a slug, so the hub does too");
  assert.deepEqual(readConfig({ ...complete, SECURITY_UPDATES: "on" }).updates, { on: true });
  assert.deepEqual(readConfig({ ...complete, SECURITY_UPDATES: "on" }).kuma, kumaDefaults);
});

test("Kuma's and the update count's settings are refused in the usual words when they can't be right, never showing the value", () => {
  const refused = (env: Record<string, string>, named: string) => {
    const value = Object.values(env)[0];
    assert.throws(() => readConfig({ ...complete, ...kumaOn, ...env }), (error: Error) => error.message.startsWith(`Settings in api/.env with a value that isn't allowed: ${named} (`) && !error.message.replace(/ \([^)]*\)/g, "").includes(value), JSON.stringify(env));
  };
  for (const value of ["yes", "On", "1", "true"]) refused({ HEALTH_KUMA: value }, "HEALTH_KUMA");
  for (const value of ["yes", "On", "1", "true"]) refused({ SECURITY_UPDATES: value }, "SECURITY_UPDATES");
  assert.throws(() => readConfig({ ...complete, HEALTH_KUMA: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: HEALTH_KUMA (off or on)" });
  assert.throws(() => readConfig({ ...complete, SECURITY_UPDATES: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: SECURITY_UPDATES (off or on)" });
  for (const value of ["kuma:3001", "ftp://kuma", "http://user:pass@kuma:3001", "http://kuma:3001/?x=1", "http://kuma:3001/#x", "http://ku ma", "javascript:alert(1)"]) refused({ KUMA_URL: value }, "KUMA_URL");
  for (const value of ["-home", "home-", "ho--me", "ho_me", "ho me", "home/x", "../x", "h\u00f3me", "a".repeat(65)]) refused({ KUMA_STATUS_PAGE: value }, "KUMA_STATUS_PAGE");
  assert.throws(() => readConfig({ ...complete, ...kumaOn, KUMA_URL: "ftp://kuma" }), { message: "Settings in api/.env with a value that isn't allowed: KUMA_URL (Uptime Kuma's own address, http or https, with no user, password, ?, # or spaces, like http://kuma:3001)" });
  assert.throws(() => readConfig({ ...complete, ...kumaOn, KUMA_STATUS_PAGE: "ho--me" }), { message: "Settings in api/.env with a value that isn't allowed: KUMA_STATUS_PAGE (the slug of Kuma's status page, the part after /status/ in its address: up to 64 letters and digits, with single dashes between, like home)" });
});

test("HEALTH_KUMA and SECURITY_UPDATES don't join the hub's own switch list, so the switch chores and the switchboard are unchanged", () => {
  const features = Object.keys(readConfig({ ...complete, ...kumaOn, SECURITY_UPDATES: "on" }).features);
  assert.equal(features.length, featureCount);
  assert.ok(!features.some((key) => /kuma|update/i.test(key)));
});

const mediaDefaults = { jellyfin: false, jellyfinUrl: "http://jellyfin:8096", sonarr: false, sonarrUrl: "http://sonarr:8989", sonarrKey: "", radarr: false, radarrUrl: "http://radarr:7878", radarrKey: "", qbit: false, qbitUrl: "http://qbittorrent:8081", seerr: false, seerrUrl: "http://seerr:5055", seerrKey: "", requests: false };

test("the media page's sources are all off by default, with the addresses inside Docker's network, and nothing else is read while they're off", () => {
  assert.deepEqual(readConfig(complete).media, mediaDefaults);
  assert.deepEqual(readConfig({ ...complete, MEDIA_JELLYFIN: "off", MEDIA_SONARR: "off", MEDIA_RADARR: "off", MEDIA_QBIT: "off", MEDIA_SEERR: "off", MEDIA_REQUESTS: "off" }).media, mediaDefaults);
  const ignored = readConfig({ ...complete, SONARR_URL: "not a url", RADARR_URL: "javascript:alert(1)", SEERR_URL: "http://192.0.2.9:5055", SONARR_API_KEY: "has space", RADARR_API_KEY: "x", SEERR_API_KEY: "\u0007" });
  assert.deepEqual(ignored.media, mediaDefaults, "addresses and keys are only read while their switch is on");
});

test("Jellyfin and qBittorrent use the keys the hub already has, and each other source needs its own key", () => {
  assert.deepEqual(readConfig({ ...complete, MEDIA_JELLYFIN: "on", MEDIA_QBIT: "on" }).media, { ...mediaDefaults, jellyfin: true, qbit: true });
  assert.throws(() => readConfig({ ...complete, MEDIA_SONARR: "on", MEDIA_RADARR: "on", MEDIA_SEERR: "on" }), { message: "Missing settings in api/.env: SONARR_API_KEY, RADARR_API_KEY, SEERR_API_KEY" });
  const on = readConfig({ ...complete, MEDIA_SONARR: "on", SONARR_API_KEY: "sonarr-key-0123456789abcdef", SONARR_URL: "https://sonarr.example:8443/sonarr/", MEDIA_RADARR: "on", RADARR_API_KEY: "radarr-key-0123456789abcdef", MEDIA_SEERR: "on", SEERR_API_KEY: "seerr-key-0123456789abcdef==", SEERR_URL: "http://192.0.2.9:5055", MEDIA_REQUESTS: "on" });
  assert.deepEqual(on.media, { ...mediaDefaults, sonarr: true, sonarrUrl: "https://sonarr.example:8443/sonarr", sonarrKey: "sonarr-key-0123456789abcdef", radarr: true, radarrKey: "radarr-key-0123456789abcdef", seerr: true, seerrUrl: "http://192.0.2.9:5055", seerrKey: "seerr-key-0123456789abcdef==", requests: true });
});

test("MEDIA_REQUESTS=on needs MEDIA_SEERR=on", () => {
  assert.throws(() => readConfig({ ...complete, MEDIA_REQUESTS: "on" }), { message: "Settings in api/.env with a value that isn't allowed: MEDIA_REQUESTS (on only with MEDIA_SEERR=on too)" });
  assert.throws(() => readConfig({ ...complete, MEDIA_REQUESTS: "on", MEDIA_SEERR: "off" }), /MEDIA_REQUESTS \(on only with MEDIA_SEERR=on too\)/);
  assert.equal(readConfig({ ...complete, MEDIA_SEERR: "on", SEERR_API_KEY: "seerr-key-0123456789" }).media.requests, false);
});

test("the media switches are off or on, and their addresses and keys are refused when they can't be right, never showing the value", () => {
  const allOnEnv = { MEDIA_SONARR: "on", SONARR_API_KEY: "sonarr-key-0123", MEDIA_RADARR: "on", RADARR_API_KEY: "radarr-key-0123", MEDIA_SEERR: "on", SEERR_API_KEY: "seerr-key-0123" };
  const refused = (env: Record<string, string>, named: string) => {
    const value = Object.values(env)[0];
    assert.throws(() => readConfig({ ...complete, ...allOnEnv, ...env }), (error: Error) => error.message.startsWith(`Settings in api/.env with a value that isn't allowed: ${named} (`) && !error.message.replace(/ \([^)]*\)/g, "").includes(value), JSON.stringify(env));
  };
  for (const name of ["MEDIA_JELLYFIN", "MEDIA_SONARR", "MEDIA_RADARR", "MEDIA_QBIT", "MEDIA_SEERR", "MEDIA_REQUESTS"]) for (const value of ["yes", "On", "1", "true"]) refused({ [name]: value }, name);
  for (const name of ["SONARR_URL", "RADARR_URL", "SEERR_URL"]) for (const value of ["sonarr.example:8989", "ftp://sonarr", "http://user:pass@sonarr:8989", "http://sonarr:8989/?apikey=1", "http://sonarr:8989/#x", "http://son arr", "http://", "javascript:alert(1)", "http://sonarr\\:8989"]) refused({ [name]: value }, name);
  for (const name of ["SONARR_API_KEY", "RADARR_API_KEY", "SEERR_API_KEY"]) for (const value of ["has space key", "short", "k".repeat(201), "key-\u00e9-0123456", "line\nbreak-0123"]) refused({ [name]: value }, name);
});

test("the media switches don't join the hub's own switch list, so the switch chores and the switchboard are unchanged", () => {
  assert.equal(Object.keys(readConfig({ ...complete, MEDIA_JELLYFIN: "on" }).features).length, featureCount);
  assert.ok(!Object.keys(readConfig({ ...complete, MEDIA_JELLYFIN: "on" }).features).some((key) => /media/i.test(key)));
});

const forecastDefaults = { on: false, source: "openmeteo", latitude: 0, longitude: 0, metofficeKey: "" };
const forecastOn = { FORECAST: "on", FORECAST_LATITUDE: "10.004", FORECAST_LONGITUDE: "20.006" };
const fakeMetofficeKey = "fake-metoffice-key-0123456789abcdef";

test("the forecast is off by default, and nothing else of the forecast's is read while it's off", () => {
  assert.deepEqual(readConfig(complete).forecast, forecastDefaults);
  assert.deepEqual(readConfig({ ...complete, FORECAST: "off" }).forecast, forecastDefaults);
  assert.deepEqual(readConfig({ ...complete, FORECAST_SOURCE: "nowhere", FORECAST_LATITUDE: "north", FORECAST_LONGITUDE: "999", METOFFICE_API_KEY: "has space" }).forecast, forecastDefaults);
});

test("FORECAST=on needs the latitude and longitude, rounds them to 2 decimal places, and asks Open-Meteo unless told otherwise", () => {
  assert.throws(() => readConfig({ ...complete, FORECAST: "on" }), { message: "Missing settings in api/.env: FORECAST_LATITUDE, FORECAST_LONGITUDE" });
  assert.deepEqual(readConfig({ ...complete, ...forecastOn }).forecast, { on: true, source: "openmeteo", latitude: 10, longitude: 20.01, metofficeKey: "" });
  assert.deepEqual(readConfig({ ...complete, ...forecastOn, FORECAST_LATITUDE: "-0.001", FORECAST_LONGITUDE: "-179.999" }).forecast, { on: true, source: "openmeteo", latitude: 0, longitude: -180, metofficeKey: "" });
  assert.deepEqual(readConfig({ ...complete, ...forecastOn, FORECAST_LATITUDE: "90", FORECAST_LONGITUDE: "0" }).forecast, { on: true, source: "openmeteo", latitude: 90, longitude: 0, metofficeKey: "" });
  assert.deepEqual(readConfig({ ...complete, ...forecastOn, METOFFICE_API_KEY: "has space" }).forecast.metofficeKey, "", "the key is only read when the source includes the Met Office");
});

test("the Met Office's key is needed only when FORECAST_SOURCE includes it", () => {
  assert.throws(() => readConfig({ ...complete, ...forecastOn, FORECAST_SOURCE: "metoffice" }), { message: "Missing settings in api/.env: METOFFICE_API_KEY" });
  assert.throws(() => readConfig({ ...complete, ...forecastOn, FORECAST_SOURCE: "both" }), { message: "Missing settings in api/.env: METOFFICE_API_KEY" });
  assert.deepEqual(readConfig({ ...complete, ...forecastOn, FORECAST_SOURCE: "both", METOFFICE_API_KEY: fakeMetofficeKey }).forecast, { on: true, source: "both", latitude: 10, longitude: 20.01, metofficeKey: fakeMetofficeKey });
  assert.deepEqual(readConfig({ ...complete, ...forecastOn, FORECAST_SOURCE: "metoffice", METOFFICE_API_KEY: fakeMetofficeKey }).forecast.source, "metoffice");
});

test("the forecast's settings are refused in the usual words when they can't be right, never showing the value", () => {
  const refused = (env: Record<string, string>, named: string) => {
    const value = Object.values(env)[0];
    assert.throws(() => readConfig({ ...complete, ...forecastOn, ...env }), (error: Error) => error.message.startsWith(`Settings in api/.env with a value that isn't allowed: ${named} (`) && !error.message.replace(/ \([^)]*\)/g, "").includes(value), JSON.stringify(env));
  };
  for (const value of ["yes", "On", "1"]) refused({ FORECAST: value }, "FORECAST");
  for (const value of ["bbc", "Both", "met office"]) refused({ FORECAST_SOURCE: value }, "FORECAST_SOURCE");
  for (const value of ["90.01", "-91", "north", "1e1", "10,5", " 10", "10.", "0x10"]) refused({ FORECAST_LATITUDE: value }, "FORECAST_LATITUDE");
  for (const value of ["180.5", "-181", "east", "Infinity"]) refused({ FORECAST_LONGITUDE: value }, "FORECAST_LONGITUDE");
  for (const value of ["short", "has a space in it", "tab\tkey-0123456789", "k".repeat(401)]) refused({ FORECAST_SOURCE: "both", METOFFICE_API_KEY: value } as Record<string, string>, "METOFFICE_API_KEY");
  assert.throws(() => readConfig({ ...complete, FORECAST: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: FORECAST (off or on)" });
  assert.throws(() => readConfig({ ...complete, ...forecastOn, FORECAST_SOURCE: "bbc" }), { message: "Settings in api/.env with a value that isn't allowed: FORECAST_SOURCE (openmeteo or metoffice or both)" });
  assert.throws(() => readConfig({ ...complete, ...forecastOn, FORECAST_LATITUDE: "91" }), { message: "Settings in api/.env with a value that isn't allowed: FORECAST_LATITUDE (a latitude in decimal degrees from -90 to 90, like 10.00)" });
  assert.throws(() => readConfig({ ...complete, ...forecastOn, FORECAST_LONGITUDE: "181" }), { message: "Settings in api/.env with a value that isn't allowed: FORECAST_LONGITUDE (a longitude in decimal degrees from -180 to 180, like 20.00)" });
  assert.throws(() => readConfig({ ...complete, ...forecastOn, FORECAST_SOURCE: "metoffice", METOFFICE_API_KEY: "short" }), { message: "Settings in api/.env with a value that isn't allowed: METOFFICE_API_KEY (the Met Office DataHub key: 10 to 400 printable characters with no spaces)" });
});

test("FORECAST doesn't join the hub's own switch list", () => {
  assert.equal(Object.keys(readConfig({ ...complete, ...forecastOn }).features).length, featureCount);
  assert.ok(!Object.keys(readConfig({ ...complete, ...forecastOn }).features).some((key) => /forecast/i.test(key)));
});

test("WALL_WEATHER is off unless set to on, does nothing without FORECAST, and anything else is refused", () => {
  assert.equal(readConfig(complete).wall.weather, false);
  assert.equal(readConfig({ ...complete, ...forecastOn, WALL_WEATHER: "on" }).wall.weather, true);
  assert.equal(readConfig({ ...complete, WALL_WEATHER: "off" }).wall.weather, false);
  assert.throws(() => readConfig({ ...complete, ...forecastOn, WALL_WEATHER: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: WALL_WEATHER (off or on)" });
  assert.equal(readConfig({ ...complete, WALL_WEATHER: "on" }).wall.weather, true, "without FORECAST the API still starts, and the hub leaves the page off, like WALL_MUSIC without SPOTIFY");
  assert.equal(readConfig({ ...complete, FORECAST: "off", WALL_WEATHER: "on" }).wall.weather, true);
});

test("WALL_WEATHER_TOP is off unless set to calm or on, does nothing without FORECAST, and anything else is refused", () => {
  assert.equal(readConfig(complete).wall.weatherTop, "off");
  for (const value of ["off", "calm", "on"] as const) assert.equal(readConfig({ ...complete, ...forecastOn, WALL_WEATHER_TOP: value }).wall.weatherTop, value);
  assert.equal(readConfig({ ...complete, WALL_WEATHER_TOP: "off" }).wall.weatherTop, "off");
  for (const value of ["yes", "ripples", "On"]) assert.throws(() => readConfig({ ...complete, ...forecastOn, WALL_WEATHER_TOP: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_WEATHER_TOP (off or calm or on)" }, value);
  for (const value of ["calm", "on"] as const) assert.equal(readConfig({ ...complete, FORECAST: "off", WALL_WEATHER_TOP: value }).wall.weatherTop, value, "without FORECAST the API still starts, and the hub draws nothing, like WALL_NOTES without MEMORY_INBOX");
});

test("WALL_BUILT_PAGES is off unless set to on, needs WALL, isn't a switch chore, and anything else is refused", () => {
  assert.equal(readConfig(complete).wall.builtPages, false);
  assert.equal(readConfig({ ...complete, WALL_BUILT_PAGES: "on" }).wall.builtPages, true);
  assert.equal(readConfig({ ...complete, WALL_BUILT_PAGES: "off" }).wall.builtPages, false);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, WALL_BUILT_PAGES: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_BUILT_PAGES (off or on)" }, value);
  assert.throws(() => readConfig({ ...complete, WALL: "off", WALL_TOKEN: "", WALL_BUILT_PAGES: "on" }), /WALL_BUILT_PAGES \(on needs WALL=on too\)/);
  assert.equal(Object.keys(readConfig({ ...complete, WALL_BUILT_PAGES: "on" }).features).length, featureCount);
});

test("the GitHub page is off by default, and its token isn't read while it's off", () => {
  assert.deepEqual(readConfig(complete).github, { on: false, token: "" });
  assert.deepEqual(readConfig({ ...complete, GITHUB: "off", GITHUB_TOKEN: "not a token" }).github, { on: false, token: "" });
});

test("GITHUB=on needs a fine-grained GitHub token, refused in the usual words without showing it", () => {
  assert.throws(() => readConfig({ ...complete, GITHUB: "on" }), { message: "Missing settings in api/.env: GITHUB_TOKEN" });
  assert.deepEqual(readConfig({ ...complete, GITHUB: "on", GITHUB_TOKEN: "github_pat_test_0123456789abcdefghij" }).github, { on: true, token: "github_pat_test_0123456789abcdefghij" });
  for (const bad of ["ghp_0123456789abcdefghij0123456789", "github_pat_short", "github_pat_test 0123456789abcdefghij"]) {
    assert.throws(() => readConfig({ ...complete, GITHUB: "on", GITHUB_TOKEN: bad }), (error: Error) => error.message === "Settings in api/.env with a value that isn't allowed: GITHUB_TOKEN (a fine-grained, read-only GitHub token, starting github_pat_)" && !error.message.includes(bad));
  }
  assert.throws(() => readConfig({ ...complete, GITHUB: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: GITHUB (off or on)" });
});

test("GITHUB doesn't join the hub's own switch list, and the catch-up token is separate", () => {
  const config = readConfig({ ...complete, GITHUB: "on", GITHUB_TOKEN: "github_pat_test_0123456789abcdefghij" });
  assert.equal(Object.keys(config.features).length, featureCount);
  assert.equal(config.catchUp.token, "");
});

test("WALL_MODE_LOOKS is off unless set to on, does nothing without MODES, and anything else is refused", () => {
  assert.equal(readConfig(complete).wall.modeLooks, undefined, "left out, the wall's settings are as they were");
  assert.equal(readConfig({ ...complete, WALL_MODE_LOOKS: "off" }).wall.modeLooks, undefined);
  assert.equal(readConfig({ ...complete, WALL_MODE_LOOKS: "on" }).wall.modeLooks, true);
  assert.equal(readConfig({ ...complete, MODES: "off", WALL_MODE_LOOKS: "on" }).wall.modeLooks, true, "without MODES the API still starts, and the hub sends no look, like WALL_MUSIC without SPOTIFY");
  for (const value of ["yes", "On", "gaming"]) assert.throws(() => readConfig({ ...complete, WALL_MODE_LOOKS: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_MODE_LOOKS (off or on)" }, value);
});

test("WALL_SKY is left out unless set to on, takes the forecast's place rounded, or reads it itself with the forecast off, needs WALL, and anything else is refused", () => {
  assert.equal(readConfig(complete).wall.sky, undefined);
  assert.equal(readConfig({ ...complete, WALL_SKY: "off", FORECAST_LATITUDE: "north" }).wall.sky, undefined, "off, the place isn't read");
  assert.deepEqual(readConfig({ ...complete, ...forecastOn, WALL_SKY: "on" }).wall.sky, { latitude: 10, longitude: 20.01 });
  assert.deepEqual(readConfig({ ...complete, WALL_SKY: "on", FORECAST_LATITUDE: "-0.004", FORECAST_LONGITUDE: "179.996" }).wall.sky, { latitude: 0, longitude: 180 });
  assert.deepEqual(readConfig({ ...complete, WALL_SKY: "on", FORECAST_LATITUDE: "10.004", FORECAST_LONGITUDE: "20.006" }).forecast, forecastDefaults, "the forecast stays off");
  assert.throws(() => readConfig({ ...complete, WALL_SKY: "on" }), { message: "Missing settings in api/.env: FORECAST_LATITUDE, FORECAST_LONGITUDE" });
  assert.throws(() => readConfig({ ...complete, WALL_SKY: "on", FORECAST_LATITUDE: "91", FORECAST_LONGITUDE: "20" }), { message: "Settings in api/.env with a value that isn't allowed: FORECAST_LATITUDE (a latitude in decimal degrees from -90 to 90, like 10.00)" });
  assert.throws(() => readConfig({ ...complete, ...forecastOn, FORECAST_LATITUDE: "91", WALL_SKY: "on" }), { message: "Settings in api/.env with a value that isn't allowed: FORECAST_LATITUDE (a latitude in decimal degrees from -90 to 90, like 10.00)" }, "said once, not twice");
  assert.throws(() => readConfig({ ...complete, ...forecastOn, WALL: "off", WALL_SKY: "on" }), /WALL_SKY \(on needs WALL=on too\)/);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, WALL_SKY: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_SKY (off or on)" }, value);
});

test("WALL_CITY_WINDOW is left out unless set to on, needs WALL, WALL_SKY and WALL_PREACT, and anything else is refused", () => {
  const sky = { WALL_SKY: "on", FORECAST_LATITUDE: "10.00", FORECAST_LONGITUDE: "20.00" };
  assert.equal(readConfig(complete).wall.cityWindow, undefined);
  assert.equal(readConfig({ ...complete, ...sky, WALL_PREACT: "on", WALL_CITY_WINDOW: "off" }).wall.cityWindow, undefined);
  assert.equal(readConfig({ ...complete, ...sky, WALL_PREACT: "on", WALL_CITY_WINDOW: "on" }).wall.cityWindow, true);
  const needs = /WALL_CITY_WINDOW \(on needs WALL=on, WALL_SKY=on and WALL_PREACT=on too\)/;
  assert.throws(() => readConfig({ ...complete, WALL_PREACT: "on", WALL_CITY_WINDOW: "on" }), needs, "without the sky");
  assert.throws(() => readConfig({ ...complete, ...sky, WALL_CITY_WINDOW: "on" }), needs, "without Preact");
  assert.throws(() => readConfig({ ...complete, ...sky, WALL: "off", WALL_PREACT: "on", WALL_CITY_WINDOW: "on" }), needs, "without the wall");
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, WALL_CITY_WINDOW: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_CITY_WINDOW (off or on)" }, value);
});

test("WALL_SHOW_MUM is left out unless set to on, needs WALL and WALL_PREACT, and SHOW_MUM_STOPS picks the tour's stops, hello always first", () => {
  assert.equal(readConfig(complete).wall.showMum, undefined);
  assert.equal(readConfig({ ...complete, WALL_PREACT: "on", WALL_SHOW_MUM: "off" }).wall.showMum, undefined);
  assert.equal(readConfig({ ...complete, WALL_PREACT: "on", WALL_SHOW_MUM: "off", SHOW_MUM_STOPS: "nonsense" }).wall.showMum, undefined, "the stops aren't read while it's off");
  assert.deepEqual(readConfig({ ...complete, WALL_PREACT: "on", WALL_SHOW_MUM: "on" }).wall.showMum, { stops: ["hello", "weather", "house", "server", "music", "fact"] });
  assert.deepEqual(readConfig({ ...complete, WALL_PREACT: "on", WALL_SHOW_MUM: "on", SHOW_MUM_STOPS: " sky, weather ,sky,hello " }).wall.showMum, { stops: ["hello", "sky", "weather"] });
  const needs = /WALL_SHOW_MUM \(on needs WALL=on and WALL_PREACT=on too\)/;
  assert.throws(() => readConfig({ ...complete, WALL_SHOW_MUM: "on" }), needs, "without Preact");
  assert.throws(() => readConfig({ ...complete, WALL: "off", WALL_PREACT: "on", WALL_SHOW_MUM: "on" }), needs, "without the wall");
  assert.throws(() => readConfig({ ...complete, WALL_PREACT: "on", WALL_SHOW_MUM: "on", SHOW_MUM_STOPS: "weather,brain" }), /SHOW_MUM_STOPS \(the tour's stops in order, with commas between: hello, weather, house, server, music, sky, fact\)/);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, WALL_SHOW_MUM: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_SHOW_MUM (off or on)" }, value);
});

test("WALL_REMEMBER is left out unless set to on, and anything else is refused", () => {
  assert.equal(readConfig(complete).wall.remember, undefined);
  assert.equal(readConfig({ ...complete, WALL_REMEMBER: "off" }).wall.remember, undefined);
  assert.equal(readConfig({ ...complete, WALL_REMEMBER: "on" }).wall.remember, true);
  assert.equal(readConfig({ ...complete, REMINDERS: "off", WALL_REMEMBER: "on" }).wall.remember, true, "without REMINDERS it's quietly off: the page has nothing to read, so it isn't listed");
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, WALL_REMEMBER: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_REMEMBER (off or on)" }, value);
});

test("SPEND is off unless set to on, refused in the usual words otherwise, and on needs the ntfy topic even with everything else that sends to it off", () => {
  assert.deepEqual(readConfig(complete).spend, { on: false });
  assert.deepEqual(readConfig({ ...complete, SPEND: "off" }).spend, { on: false });
  assert.deepEqual(readConfig({ ...complete, SPEND: "on" }).spend, { on: true });
  assert.throws(() => readConfig({ ...complete, SPEND: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: SPEND (off or on)" });
  const quiet = { ...complete, ALERTS: "off", DAILY_SUMMARY: "off", DEALS: "off", FIND_PHONE: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", REMINDERS: "off", NTFY_TOPIC: undefined };
  assert.equal(readConfig(quiet).ntfyTopic, "");
  assert.throws(() => readConfig({ ...quiet, SPEND: "on" }), { message: "Missing settings in api/.env: NTFY_TOPIC" });
});

test("NOTIFY_BATCH is left out unless set to on, and NOTIFY_BATCH_MINUTES isn't read while it's off", () => {
  assert.equal(readConfig(complete).notifyBatch, undefined, "left out, the config is as it was");
  assert.ok(!("notifyBatch" in readConfig(complete)));
  assert.equal(readConfig({ ...complete, NOTIFY_BATCH: "off", NOTIFY_BATCH_MINUTES: "nonsense" }).notifyBatch, undefined);
  assert.deepEqual(readConfig({ ...complete, NOTIFY_BATCH: "on" }).notifyBatch, { on: true, minutes: 30 });
  assert.deepEqual(readConfig({ ...complete, NOTIFY_BATCH: "on", NOTIFY_BATCH_MINUTES: "5" }).notifyBatch, { on: true, minutes: 5 });
  assert.deepEqual(readConfig({ ...complete, NOTIFY_BATCH: "on", NOTIFY_BATCH_MINUTES: "240" }).notifyBatch, { on: true, minutes: 240 });
  assert.equal(Object.keys(readConfig({ ...complete, NOTIFY_BATCH: "on" }).features).length, 23, "not a switch chore, so the runner's list doesn't change");
});

test("NFC is left out unless set to on, refused in the usual words otherwise, and isn't a switch chore", () => {
  assert.ok(!("nfc" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("nfc" in readConfig({ ...complete, NFC: "off" })));
  assert.deepEqual(readConfig({ ...complete, NFC: "on" }).nfc, { on: true });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, NFC: value }), { message: "Settings in api/.env with a value that isn't allowed: NFC (off or on)" }, value);
  assert.equal(Object.keys(readConfig({ ...complete, NFC: "on" }).features).length, featureCount);
});

test("CONNECTIONS is left out unless set to on, refused in the usual words otherwise, and isn't a switch chore", () => {
  assert.ok(!("connections" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("connections" in readConfig({ ...complete, CONNECTIONS: "off" })));
  assert.deepEqual(readConfig({ ...complete, CONNECTIONS: "on" }).connections, { on: true });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, CONNECTIONS: value }), { message: "Settings in api/.env with a value that isn't allowed: CONNECTIONS (off or on)" }, value);
  assert.equal(Object.keys(readConfig({ ...complete, CONNECTIONS: "on" }).features).length, featureCount);
});

test("GOODNIGHT is left out unless set to on, refused in the usual words otherwise, needs nothing else, and isn't a switch chore", () => {
  assert.ok(!("goodnight" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("goodnight" in readConfig({ ...complete, GOODNIGHT: "off" })));
  assert.deepEqual(readConfig({ ...complete, GOODNIGHT: "on" }).goodnight, { on: true });
  assert.deepEqual(readConfig({ ...allOff, GOODNIGHT: "on" }).goodnight, { on: true }, "the wall's page needs the wall, but the reading doesn't");
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, GOODNIGHT: value }), { message: "Settings in api/.env with a value that isn't allowed: GOODNIGHT (off or on)" }, value);
  assert.equal(Object.keys(readConfig({ ...complete, GOODNIGHT: "on" }).features).length, featureCount);
  assert.ok(!Object.values(switchKeys).includes("GOODNIGHT"));
});

test("DIAGNOSTICS is left out unless set to on, refused in the usual words otherwise, and isn't a switch chore", () => {
  assert.ok(!("diagnostics" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("diagnostics" in readConfig({ ...complete, DIAGNOSTICS: "off" })));
  assert.deepEqual(readConfig({ ...complete, DIAGNOSTICS: "on" }).diagnostics, { on: true });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, DIAGNOSTICS: value }), { message: "Settings in api/.env with a value that isn't allowed: DIAGNOSTICS (off or on)" }, value);
  assert.equal(Object.keys(readConfig({ ...complete, DIAGNOSTICS: "on" }).features).length, featureCount);
});

test("NOTIFY_BATCH and NOTIFY_BATCH_MINUTES are refused in the usual words when they can't be right", () => {
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, NOTIFY_BATCH: value }), { message: "Settings in api/.env with a value that isn't allowed: NOTIFY_BATCH (off or on)" }, value);
  for (const value of ["4", "241", "030", "1.5", "half an hour"]) {
    assert.throws(() => readConfig({ ...complete, NOTIFY_BATCH: "on", NOTIFY_BATCH_MINUTES: value }), { message: "Settings in api/.env with a value that isn't allowed: NOTIFY_BATCH_MINUTES (how many minutes the phone alerts that aren't urgent are held for before they're sent together, a whole number from 5 to 240, like 30)" }, value);
  }
});

test("XBOX_API_BASE takes only OpenXBL's two bases, xbl.io/api/v2 unless set, and isn't read while Xbox is off", () => {
  const on = { ...complete, XBOX: "on", XBOX_API_KEY: "test-xbox-key-0123456789abcdef" };
  assert.equal(readConfig(on).xbox?.base, "https://xbl.io/api/v2");
  assert.equal(readConfig({ ...on, XBOX_API_BASE: "https://xbl.io/api/v2" }).xbox?.base, "https://xbl.io/api/v2");
  assert.equal(readConfig({ ...on, XBOX_API_BASE: "https://api.xbl.io/v2" }).xbox?.base, "https://api.xbl.io/v2");
  for (const bad of ["https://api.xbl.io", "https://xbl.io/api/v2/", "http://api.xbl.io/v2", "https://example.org/api/v2", "xbl.io"]) {
    assert.throws(() => readConfig({ ...on, XBOX_API_BASE: bad }), { message: "Settings in api/.env with a value that isn't allowed: XBOX_API_BASE (https://xbl.io/api/v2 or https://api.xbl.io/v2)" }, bad);
  }
  assert.equal(readConfig({ ...complete, XBOX_API_BASE: "https://example.org" }).xbox, undefined);
});

test("WALL_VOICE is left out unless set to on, needs WALL=on, and anything else is refused", () => {
  assert.equal(readConfig(complete).wall.voice, undefined);
  assert.equal(readConfig({ ...complete, WALL_VOICE: "off" }).wall.voice, undefined);
  assert.equal(readConfig({ ...complete, WALL_VOICE: "on" }).wall.voice, true);
  assert.throws(() => readConfig({ ...complete, WALL: "off", WALL_VOICE: "on" }), /WALL_VOICE \(on needs WALL=on too\)/);
  for (const value of ["yes", "On", "wall"]) assert.throws(() => readConfig({ ...complete, WALL_VOICE: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_VOICE (off or on)" }, value);
});

test("NIGHTLY_TESTS is left out unless set to on, at 04:00 unless NIGHTLY_TESTS_AT says, and needs CHORES and the ntfy topic", () => {
  assert.ok(!("nightly" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("nightly" in readConfig({ ...complete, NIGHTLY_TESTS: "off", NIGHTLY_TESTS_AT: "nonsense" })));
  assert.deepEqual(readConfig({ ...complete, NIGHTLY_TESTS: "on" }).nightly, { on: true, at: 240 });
  assert.deepEqual(readConfig({ ...complete, NIGHTLY_TESTS: "on", NIGHTLY_TESTS_AT: "02:30" }).nightly, { on: true, at: 150 });
  assert.equal(Object.keys(readConfig({ ...complete, NIGHTLY_TESTS: "on" }).features).length, 23, "not a switch chore, so the runner's list doesn't change");
  assert.throws(() => readConfig({ ...complete, NIGHTLY_TESTS: "on", CHORES: "off" }), { message: "Settings in api/.env with a value that isn't allowed: NIGHTLY_TESTS (on needs CHORES=on too)" });
  assert.throws(() => readConfig({ ...allOff, CHORES: "on", NIGHTLY_TESTS: "on", NTFY_TOPIC: undefined }), { message: "Missing settings in api/.env: NTFY_TOPIC" });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, NIGHTLY_TESTS: value }), { message: "Settings in api/.env with a value that isn't allowed: NIGHTLY_TESTS (off or on)" }, value);
  for (const value of ["4:00", "24:00", "04:60", "0400", "four"]) assert.throws(() => readConfig({ ...complete, NIGHTLY_TESTS: "on", NIGHTLY_TESTS_AT: value }), { message: "Settings in api/.env with a value that isn't allowed: NIGHTLY_TESTS_AT (the London time the tests run each night, a 24-hour time like 04:00)" }, value);
});

test("EXPLAIN is left out unless set to on, and on needs CHORES=on", () => {
  assert.ok(!("explain" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("explain" in readConfig({ ...complete, EXPLAIN: "off" })));
  assert.deepEqual(readConfig({ ...complete, EXPLAIN: "on" }).explain, { on: true });
  assert.throws(() => readConfig({ ...complete, EXPLAIN: "on", CHORES: "off" }), { message: "Settings in api/.env with a value that isn't allowed: EXPLAIN (on needs CHORES=on too, since the runner gathers the facts and asks claude -p)" });
  for (const value of ["yes", "On"]) assert.throws(() => readConfig({ ...complete, EXPLAIN: value }), { message: "Settings in api/.env with a value that isn't allowed: EXPLAIN (off or on)" }, value);
});

test("BACKUP_DRILL is off by default, needs nothing more when on, is refused in the usual words and doesn't join the hub's own switch list", () => {
  assert.deepEqual(readConfig(complete).drill, { on: false });
  assert.deepEqual(readConfig({ ...complete, BACKUP_DRILL: "off" }).drill, { on: false });
  assert.deepEqual(readConfig({ ...complete, BACKUP_DRILL: "on" }).drill, { on: true });
  for (const value of ["yes", "On", "1", "true"]) assert.throws(() => readConfig({ ...complete, BACKUP_DRILL: value }), { message: "Settings in api/.env with a value that isn't allowed: BACKUP_DRILL (off or on)" });
  assert.deepEqual(Object.keys(readConfig({ ...complete, BACKUP_DRILL: "on" }).features), Object.keys(readConfig(complete).features));
});

test("MISSION is left out unless set to on, needs nothing more, makes mission control private in guest mode, is refused in the usual words and doesn't join the hub's own switch list", () => {
  assert.ok(!("mission" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("mission" in readConfig({ ...complete, MISSION: "off" })));
  assert.deepEqual(readConfig({ ...complete, MISSION: "on" }).mission, { on: true });
  for (const value of ["yes", "On", "1", "true"]) assert.throws(() => readConfig({ ...complete, MISSION: value }), { message: "Settings in api/.env with a value that isn't allowed: MISSION (off or on)" });
  assert.deepEqual(Object.keys(readConfig({ ...complete, MISSION: "on" }).features), Object.keys(readConfig(complete).features));
  assert.ok(!readConfig(complete).wall.privatePages.includes("mission"));
  assert.deepEqual(readConfig({ ...complete, MISSION: "on" }).wall.privatePages, ["roadmap", "mission"], "and mission control is private in guest mode");
  assert.deepEqual(readConfig({ ...complete, MISSION: "on", WALL_PRIVATE_PAGES: "deals,mission" }).wall.privatePages, ["deals", "mission", "roadmap"]);
});

test("DIARY is left out unless set to on, needs EVENTS=on, and is refused in the usual words otherwise", () => {
  assert.ok(!("diary" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("diary" in readConfig({ ...complete, DIARY: "off" })));
  assert.deepEqual(readConfig({ ...complete, EVENTS: "on", DIARY: "on" }).diary, { on: true });
  assert.equal(Object.keys(readConfig({ ...complete, EVENTS: "on", DIARY: "on" }).features).length, 23, "not a switch chore, so the runner's list doesn't change");
  assert.throws(() => readConfig({ ...complete, EVENTS: "off", DIARY: "on" }), { message: "Settings in api/.env with a value that isn't allowed: DIARY (on needs EVENTS=on too)" });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, EVENTS: "on", DIARY: value }), { message: "Settings in api/.env with a value that isn't allowed: DIARY (off or on)" }, value);
});

test("PATTERNS is left out unless set to on, needs EVENTS, and anything else is refused in the usual words", () => {
  assert.equal(readConfig(complete).patterns, undefined);
  assert.equal(readConfig({ ...complete, PATTERNS: "off" }).patterns, undefined);
  assert.deepEqual(readConfig({ ...complete, PATTERNS: "on" }).patterns, { on: true });
  assert.throws(() => readConfig({ ...complete, PATTERNS: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: PATTERNS (off or on)" });
  assert.throws(() => readConfig({ ...complete, EVENTS: "off", PATTERNS: "on" }), { message: "Settings in api/.env with a value that isn't allowed: PATTERNS (on needs EVENTS=on too, since it counts from the events feed)" });
});

test("BACKUP_EXPECTED is left out unless set to on, takes BACKUP_STALE_DAYS (2 unless set, 1 to 30), needs NTFY_TOPIC and isn't a switch chore", () => {
  assert.ok(!("backupExpected" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("backupExpected" in readConfig({ ...complete, BACKUP_EXPECTED: "off", BACKUP_STALE_DAYS: "nonsense" })), "the days aren't read while it's off");
  assert.deepEqual(readConfig({ ...complete, BACKUP_EXPECTED: "on" }).backupExpected, { staleDays: 2 });
  assert.deepEqual(readConfig({ ...complete, BACKUP_EXPECTED: "on", BACKUP_STALE_DAYS: "5" }).backupExpected, { staleDays: 5 });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, BACKUP_EXPECTED: value }), { message: "Settings in api/.env with a value that isn't allowed: BACKUP_EXPECTED (off or on)" }, value);
  for (const value of ["0", "31", "two"]) assert.throws(() => readConfig({ ...complete, BACKUP_EXPECTED: "on", BACKUP_STALE_DAYS: value }), { message: "Settings in api/.env with a value that isn't allowed: BACKUP_STALE_DAYS (how many days without a good backup before the hub warns, a whole number from 1 to 30, like 2)" }, value);
  assert.throws(() => readConfig({ ...complete, NTFY_TOPIC: "", ALERTS: "off", DAILY_SUMMARY: "off", DEALS: "off", FIND_PHONE: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", REMINDERS: "off", BACKUP_EXPECTED: "on" }), /NTFY_TOPIC/);
  assert.equal(Object.keys(readConfig({ ...complete, BACKUP_EXPECTED: "on" }).features).length, 23, "not a switch chore, so the runner's list doesn't change");
});

test("MEMORY_WATCH is left out unless set to on, needs SERVER_BESZEL, and isn't a switch chore", () => {
  assert.ok(!("memoryWatch" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("memoryWatch" in readConfig({ ...complete, ...beszelOn, MEMORY_WATCH: "off" })));
  assert.deepEqual(readConfig({ ...complete, ...beszelOn, MEMORY_WATCH: "on" }).memoryWatch, { on: true });
  assert.throws(() => readConfig({ ...complete, MEMORY_WATCH: "on" }), { message: "Settings in api/.env with a value that isn't allowed: MEMORY_WATCH (on needs SERVER_BESZEL=on too)" });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, ...beszelOn, MEMORY_WATCH: value }), { message: "Settings in api/.env with a value that isn't allowed: MEMORY_WATCH (off or on)" }, value);
  assert.equal(Object.keys(readConfig({ ...complete, ...beszelOn, MEMORY_WATCH: "on" }).features).length, 23, "not a switch chore, so the runner's list doesn't change");
});

test("UPDATE_WATCH is off unless set, adds nothing to the settings while off, and on needs CHORES=on", () => {
  assert.equal("updateWatch" in readConfig(complete), false);
  assert.equal("updateWatch" in readConfig({ ...complete, UPDATE_WATCH: "off" }), false);
  assert.deepEqual(readConfig({ ...complete, UPDATE_WATCH: "on" }).updateWatch, { on: true });
  assert.throws(() => readConfig({ ...complete, CHORES: "off", UPDATE_WATCH: "on" }), /UPDATE_WATCH \(on needs CHORES=on too\)/);
  assert.throws(() => readConfig({ ...complete, UPDATE_WATCH: "yes" }), /UPDATE_WATCH/);
});

test("GUEST_WIFI is left out unless on, WIFI_SSID and WIFI_PASSWORD aren't read while it's off, and it isn't a switch chore", () => {
  assert.ok(!("guestWifi" in readConfig(complete)));
  assert.ok(!("guestWifi" in readConfig({ ...complete, GUEST_WIFI: "off", WIFI_SSID: " bad ", WIFI_PASSWORD: "short" })));
  assert.deepEqual(readConfig({ ...complete, GUEST_WIFI: "on", WIFI_SSID: "Hub", WIFI_PASSWORD: "guest pass" }).guestWifi, { ssid: "Hub", password: "guest pass" });
  assert.equal(Object.keys(readConfig({ ...complete, GUEST_WIFI: "on", WIFI_SSID: "Hub", WIFI_PASSWORD: "guest pass" }).features).length, featureCount);
});

test("GUEST_WIFI's settings are refused by name, never repeating the network's name or password", () => {
  assert.throws(() => readConfig({ ...complete, GUEST_WIFI: "on" }), { message: "Missing settings in api/.env: WIFI_SSID, WIFI_PASSWORD" });
  for (const value of ["yes", "On"]) assert.throws(() => readConfig({ ...complete, GUEST_WIFI: value }), { message: "Settings in api/.env with a value that isn't allowed: GUEST_WIFI (off or on)" }, value);
  assert.throws(() => readConfig({ ...complete, GUEST_WIFI: "on", WIFI_SSID: "x".repeat(33), WIFI_PASSWORD: "seven77" }), (error: Error) => error.message === "Settings in api/.env with a value that isn't allowed: WIFI_SSID (the main network's name as phones see it: 1 to 32 bytes, no control characters or spaces at either end), WIFI_PASSWORD (the main network's WPA password: 8 to 63 printable characters)" && !error.message.includes("seven77"));
  assert.throws(() => readConfig({ ...complete, GUEST_WIFI: "on", WIFI_SSID: "Hub", WIFI_PASSWORD: "guest pass", MODES: "off" }), { message: "Settings in api/.env with a value that isn't allowed: GUEST_WIFI (on needs WALL=on and MODES=on too, since the code only shows in guest mode)" });
});

test("DECK is left out unless set to on, DECK_KEYS is 15 unless set, a real Stream Deck's key count, and anything else is refused", () => {
  assert.equal(readConfig(complete).deck, undefined);
  assert.equal(readConfig({ ...complete, DECK: "off", DECK_KEYS: "99" }).deck, undefined, "the key count isn't read while the deck is off");
  assert.deepEqual(readConfig({ ...complete, DECK: "on" }).deck, { on: true, keys: 15 });
  for (const keys of [6, 8, 15, 32]) assert.deepEqual(readConfig({ ...complete, DECK: "on", DECK_KEYS: String(keys) }).deck, { on: true, keys });
  assert.throws(() => readConfig({ ...complete, DECK: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: DECK (off or on)" });
  for (const keys of ["12", "36", "15 "]) assert.throws(() => readConfig({ ...complete, DECK: "on", DECK_KEYS: keys }), { message: "Settings in api/.env with a value that isn't allowed: DECK_KEYS (how many keys the deck has, like a real Stream Deck: 6, 8, 15 or 32)" }, keys);
});

test("MUSIC_BARS is off unless set to on, left out of the settings while off, needs WALL and WALL_MUSIC, and anything else is refused", () => {
  assert.equal("musicBars" in readConfig(complete).wall, false);
  assert.equal("musicBars" in readConfig({ ...complete, MUSIC_BARS: "off" }).wall, false);
  assert.equal(readConfig({ ...complete, WALL_MUSIC: "on", MUSIC_BARS: "on" }).wall.musicBars, true);
  assert.throws(() => readConfig({ ...complete, MUSIC_BARS: "on" }), /MUSIC_BARS \(on needs WALL=on and WALL_MUSIC=on too\)/);
  for (const value of ["yes", "ON", "true"]) assert.throws(() => readConfig({ ...complete, WALL_MUSIC: "on", MUSIC_BARS: value }), /MUSIC_BARS \(off or on\)/, value);
});

test("LAB_NOTEBOOK is left out unless set to on, isn't a switch chore, and anything else is refused in the usual words", () => {
  assert.ok(!("labNotebook" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("labNotebook" in readConfig({ ...complete, LAB_NOTEBOOK: "off" })));
  assert.deepEqual(readConfig({ ...complete, LAB_NOTEBOOK: "on" }).labNotebook, { on: true });
  assert.equal(Object.keys(readConfig({ ...complete, LAB_NOTEBOOK: "on" }).features).length, featureCount);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, LAB_NOTEBOOK: value }), { message: "Settings in api/.env with a value that isn't allowed: LAB_NOTEBOOK (off or on)" }, value);
});

test("PARTY is left out unless set to on, isn't a switch chore, and anything else is refused in the usual words", () => {
  assert.ok(!("party" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("party" in readConfig({ ...complete, PARTY: "off" })));
  assert.deepEqual(readConfig({ ...complete, PARTY: "on" }).party, { on: true, lights: false });
  assert.equal(Object.keys(readConfig({ ...complete, PARTY: "on" }).features).length, featureCount);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, PARTY: value }), { message: "Settings in api/.env with a value that isn't allowed: PARTY (off or on)" }, value);
});

test("PARTY_LIGHTS is off unless set, isn't a switch chore, and needs PARTY and WLED", () => {
  const wled = { WLED: "on", WLED_URL: "http://192.168.1.40" };
  assert.deepEqual(readConfig({ ...complete, PARTY: "on", ...wled, PARTY_LIGHTS: "off" }).party, { on: true, lights: false });
  assert.deepEqual(readConfig({ ...complete, PARTY: "on", ...wled, PARTY_LIGHTS: "on" }).party, { on: true, lights: true });
  assert.equal(Object.keys(readConfig({ ...complete, PARTY: "on", ...wled, PARTY_LIGHTS: "on" }).features).length, featureCount);
  for (const env of [{ PARTY_LIGHTS: "on" }, { PARTY: "on", PARTY_LIGHTS: "on" }, { PARTY_LIGHTS: "on", ...wled }, { PARTY: "off", PARTY_LIGHTS: "on", ...wled }]) assert.throws(() => readConfig({ ...complete, ...env }), { message: "Settings in api/.env with a value that isn't allowed: PARTY_LIGHTS (on needs PARTY=on and WLED=on too)" }, JSON.stringify(env));
  assert.throws(() => readConfig({ ...complete, PARTY: "on", ...wled, PARTY_LIGHTS: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: PARTY_LIGHTS (off or on)" });
});

test("DOG_LOG is left out unless set to on, isn't a switch chore, and anything else is refused in the usual words", () => {
  assert.ok(!("dogLog" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("dogLog" in readConfig({ ...complete, DOG_LOG: "off" })));
  assert.deepEqual(readConfig({ ...complete, DOG_LOG: "on" }).dogLog, { on: true });
  assert.equal(Object.keys(readConfig({ ...complete, DOG_LOG: "on" }).features).length, featureCount);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, DOG_LOG: value }), { message: "Settings in api/.env with a value that isn't allowed: DOG_LOG (off or on)" }, value);
});

test("PARTS and PARTS_DEALS are left out unless set to on, aren't switch chores, and PARTS_DEALS needs PARTS and DEALS", () => {
  assert.ok(!("parts" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("parts" in readConfig({ ...complete, PARTS: "off", PARTS_DEALS: "off" })));
  assert.deepEqual(readConfig({ ...complete, PARTS: "on" }).parts, { deals: false });
  assert.deepEqual(readConfig({ ...complete, PARTS: "on", PARTS_DEALS: "on" }).parts, { deals: true });
  assert.equal(Object.keys(readConfig({ ...complete, PARTS: "on", PARTS_DEALS: "on" }).features).length, featureCount);
  for (const env of [{ PARTS_DEALS: "on" }, { PARTS: "off", PARTS_DEALS: "on" }, { PARTS: "on", PARTS_DEALS: "on", DEALS: "off" }]) assert.throws(() => readConfig({ ...complete, ...env }), { message: "Settings in api/.env with a value that isn't allowed: PARTS_DEALS (on needs PARTS=on and DEALS=on too)" }, JSON.stringify(env));
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, PARTS: value }), { message: "Settings in api/.env with a value that isn't allowed: PARTS (off or on)" }, value);
});

test("BINS is left out unless set to on, isn't a switch chore, and on needs the house, street and postcode, keeping the council's own file addresses unless set", () => {
  assert.ok(!("bins" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("bins" in readConfig({ ...complete, BINS: "off", BINS_HOUSE: "<" })), "nothing else is read while it's off");
  assert.deepEqual(readConfig({ ...complete, BINS: "on", BINS_HOUSE: "1", BINS_STREET: "Made Up Road", BINS_POSTCODE: "ZZ9 9ZZ" }).bins, { premisesUrl: "https://opendata.leeds.gov.uk/downloads/bins/dm_premises.csv", jobsUrl: "https://opendata.leeds.gov.uk/downloads/bins/dm_jobs.csv", house: "1", street: "Made Up Road", postcode: "ZZ99ZZ", evening: 1080 });
  assert.equal(Object.keys(readConfig({ ...complete, BINS: "on", BINS_HOUSE: "1", BINS_STREET: "Made Up Road", BINS_POSTCODE: "ZZ9 9ZZ" }).features).length, Object.keys(readConfig(complete).features).length);
  assert.ok(!Object.values(switchKeys).includes("BINS"));
  assert.throws(() => readConfig({ ...complete, BINS: "on" }), { message: "Missing settings in api/.env: BINS_HOUSE, BINS_STREET, BINS_POSTCODE" });
  assert.throws(() => readConfig({ ...complete, BINS: "on", BINS_HOUSE: "1", BINS_STREET: "Made Up Road", BINS_POSTCODE: "ZZ9 9ZZ", BINS_PREMISES_URL: "https://evil.example/x.csv" }), /BINS_PREMISES_URL \(an https address of a \.csv file on opendata\.leeds\.gov\.uk/);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, BINS: value }), { message: "Settings in api/.env with a value that isn't allowed: BINS (off or on)" }, value);
});

test("PLANES is left out unless set to on, isn't a switch chore, reads home's place like the sky does and shares it with the forecast, with PLANES_RADIUS_KM and PLANES_KEY optional", () => {
  assert.ok(!("planes" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("planes" in readConfig({ ...complete, PLANES: "off", PLANES_RADIUS_KM: "99" })), "nothing else is read while it's off");
  assert.deepEqual(readConfig({ ...complete, PLANES: "on", FORECAST_LATITUDE: "10.004", FORECAST_LONGITUDE: "20.006" }).planes, { latitude: 10, longitude: 20.01, radiusKm: 20, key: "" });
  assert.deepEqual(readConfig({ ...complete, PLANES: "on", FORECAST: "on", FORECAST_LATITUDE: "10.004", FORECAST_LONGITUDE: "20.006", PLANES_RADIUS_KM: "10", PLANES_KEY: "made-up-key-123" }).planes, { latitude: 10, longitude: 20.01, radiusKm: 10, key: "made-up-key-123" });
  assert.equal(Object.keys(readConfig({ ...complete, PLANES: "on", FORECAST_LATITUDE: "1", FORECAST_LONGITUDE: "2" }).features).length, Object.keys(readConfig(complete).features).length);
  assert.ok(!Object.values(switchKeys).includes("PLANES"));
  assert.throws(() => readConfig({ ...complete, PLANES: "on" }), { message: "Missing settings in api/.env: FORECAST_LATITUDE, FORECAST_LONGITUDE" });
  assert.throws(() => readConfig({ ...complete, PLANES: "on", FORECAST: "on", FORECAST_LATITUDE: "north", FORECAST_LONGITUDE: "2" }), { message: "Settings in api/.env with a value that isn't allowed: FORECAST_LATITUDE (a latitude in decimal degrees from -90 to 90, like 10.00)" }, "said once, not twice");
  assert.throws(() => readConfig({ ...complete, PLANES: "on", FORECAST_LATITUDE: "1", FORECAST_LONGITUDE: "2", PLANES_RADIUS_KM: "100" }), { message: "Settings in api/.env with a value that isn't allowed: PLANES_RADIUS_KM (how far from home to show planes, a whole number of kilometres from 5 to 40, like 20)" });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, PLANES: value }), { message: "Settings in api/.env with a value that isn't allowed: PLANES (off or on)" }, value);
});

test("TRAIN_EXPLORER is left out unless set to on, isn't a switch chore, needs RTT_TOKEN unless TRAIN_EXPLORER_STANDIN is on, and RTT_TOKEN_KIND is access unless set", () => {
  assert.ok(!("trainExplorer" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("trainExplorer" in readConfig({ ...complete, TRAIN_EXPLORER: "off", TRAIN_EXPLORER_STANDIN: "off", RTT_TOKEN: "made-up-rtt-token-0123456789" })), "nothing else is used while it's off");
  assert.deepEqual(readConfig({ ...complete, TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on" }).trainExplorer, { standIn: true, token: "", tokenKind: "access" });
  assert.deepEqual(readConfig({ ...complete, TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "off", RTT_TOKEN: "made-up-rtt-token-0123456789", RTT_TOKEN_KIND: "refresh" }).trainExplorer, { standIn: false, token: "made-up-rtt-token-0123456789", tokenKind: "refresh" });
  assert.equal(Object.keys(readConfig({ ...complete, TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on" }).features).length, Object.keys(readConfig(complete).features).length);
  assert.ok(!Object.values(switchKeys).includes("TRAIN_EXPLORER") && !Object.values(switchKeys).includes("TRAIN_EXPLORER_STANDIN"));
  assert.throws(() => readConfig({ ...complete, TRAIN_EXPLORER: "on" }), { message: "Missing settings in api/.env: RTT_TOKEN (or TRAIN_EXPLORER_STANDIN=on to use the stand-in until the key comes)" });
  assert.throws(() => readConfig({ ...complete, TRAIN_EXPLORER_STANDIN: "on" }), { message: "Settings in api/.env with a value that isn't allowed: TRAIN_EXPLORER_STANDIN (on needs TRAIN_EXPLORER=on too)" });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, TRAIN_EXPLORER: value }), { message: "Settings in api/.env with a value that isn't allowed: TRAIN_EXPLORER (off or on)" }, value);
});

test("WATCHERS_TRAINS is left out unless set to on, isn't a switch chore, and needs WATCHERS=on and TRAIN_EXPLORER=on", () => {
  const explorer = { TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on" };
  assert.ok(!("watchTrains" in readConfig({ ...complete, ...explorer, WATCHERS: "on" })), "left out, the config is as it was");
  assert.ok(!("watchTrains" in readConfig({ ...complete, ...explorer, WATCHERS: "on", WATCHERS_TRAINS: "off" })));
  assert.equal(readConfig({ ...complete, ...explorer, WATCHERS: "on", WATCHERS_TRAINS: "on" }).watchTrains, true);
  assert.equal(Object.keys(readConfig({ ...complete, ...explorer, WATCHERS: "on", WATCHERS_TRAINS: "on" }).features).length, Object.keys(readConfig(complete).features).length);
  assert.ok(!Object.values(switchKeys).includes("WATCHERS_TRAINS"));
  const needs = { message: "Settings in api/.env with a value that isn't allowed: WATCHERS_TRAINS (on needs WATCHERS=on and TRAIN_EXPLORER=on too)" };
  assert.throws(() => readConfig({ ...complete, ...explorer, WATCHERS: "off", WATCHERS_TRAINS: "on" }), needs);
  assert.throws(() => readConfig({ ...complete, WATCHERS: "on", WATCHERS_TRAINS: "on" }), needs);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, ...explorer, WATCHERS: "on", WATCHERS_TRAINS: value }), { message: "Settings in api/.env with a value that isn't allowed: WATCHERS_TRAINS (off or on)" }, value);
});

test("TRAIN_SHARE is left out unless set to on, isn't a switch chore, needs TRAIN_EXPLORER, and TRAIN_SHARE_VIEW is detailed unless simple", () => {
  const explorer = { ...complete, TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on" };
  assert.ok(!("trainShare" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("trainShare" in readConfig({ ...explorer, TRAIN_SHARE: "off", TRAIN_SHARE_VIEW: "simple" })));
  assert.deepEqual(readConfig({ ...explorer, TRAIN_SHARE: "on" }).trainShare, { view: "detailed" });
  assert.deepEqual(readConfig({ ...explorer, TRAIN_SHARE: "on", TRAIN_SHARE_VIEW: "simple" }).trainShare, { view: "simple" });
  assert.ok(!Object.values(switchKeys).includes("TRAIN_SHARE"));
  assert.throws(() => readConfig({ ...complete, TRAIN_SHARE: "on" }), { message: "Settings in api/.env with a value that isn't allowed: TRAIN_SHARE (on needs TRAIN_EXPLORER=on too)" });
  assert.throws(() => readConfig({ ...explorer, TRAIN_SHARE: "on", TRAIN_SHARE_VIEW: "full" }), { message: "Settings in api/.env with a value that isn't allowed: TRAIN_SHARE_VIEW (detailed or simple: which of Realtime Trains' pages the link opens)" });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...explorer, TRAIN_SHARE: value }), { message: "Settings in api/.env with a value that isn't allowed: TRAIN_SHARE (off or on)" }, value);
});

test("OFFICE_DAYS is empty by default, so nothing changes; set, it's kept in the week's order, and lets TRAIN_ALERT_DAYS be left out", () => {
  assert.equal("officeDays" in readConfig(complete), false);
  assert.equal("officeDays" in readConfig({ ...complete, OFFICE_DAYS: "" }), false);
  assert.deepEqual(readConfig({ ...complete, OFFICE_DAYS: "Thu,tue" }).officeDays, { days: ["tue", "thu"] });
  assert.deepEqual(readConfig({ ...complete, OFFICE_DAYS: "tue,thu" }).trainAlerts.days, ["mon", "wed"], "both set: the alerts still keep to TRAIN_ALERT_DAYS, and need an office day too");
  assert.deepEqual(readConfig({ ...complete, OFFICE_DAYS: "tue,thu", TRAIN_ALERT_DAYS: undefined }).trainAlerts.days, ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], "office days alone: any day can be one, so the office day decides");
  assert.throws(() => readConfig({ ...complete, TRAIN_ALERT_DAYS: undefined }), { message: "Missing settings in api/.env: TRAIN_ALERT_DAYS" });
  for (const days of ["tuesday", "tue thu", "tue,", ","]) {
    assert.throws(() => readConfig({ ...complete, OFFICE_DAYS: days }), { message: "Settings in api/.env with a value that isn't allowed: OFFICE_DAYS (empty, or days from mon, tue, wed, thu, fri, sat and sun, with commas between, like tue,thu)" }, days);
  }
});

test("the change watch and the way home are carried only when on, and refused without what they need", () => {
  assert.equal("trainWatch" in readConfig(complete), false);
  assert.equal("trainWatch" in readConfig({ ...complete, TRAINS_CHANGE_WATCH: "off", TRAINS_HOME: "off" }), false);
  assert.deepEqual(readConfig({ ...complete, TRAINS_HOME: "on", TRAINS_HOME_WINDOW: "17:00-18:30", TRAINS_HOME_REMINDER: "16:45" }).trainWatch, { change: false, home: { trains: { key: "test-rail-key", from: "BBB", to: "AAA", boardUrl: "https://api1.raildata.org.uk/test-board" }, alerts: { days: ["mon", "wed"], start: 17 * 60, end: 18 * 60 + 30, reminder: 16 * 60 + 45, title: "Evening trains" } } });
  assert.throws(() => readConfig({ ...complete, TRAINS_CHANGE_WATCH: "on" }), /TRAINS_CHANGE_WATCH \(on needs TRAINS_CHANGE_AT and the journey's settings too\)/);
  assert.throws(() => readConfig({ ...complete, TRAINS_HOME: "on" }), /Missing settings in api\/\.env: TRAINS_HOME_WINDOW, TRAINS_HOME_REMINDER/);
});

test("the leave-now nudge is carried only when LEAVE_NUDGE is on or LEAVE_TRAIN is set, and refused without what it needs", () => {
  assert.equal("leave" in readConfig(complete), false);
  assert.equal("leave" in readConfig({ ...complete, LEAVE_NUDGE: "off" }), false);
  assert.deepEqual(readConfig({ ...complete, LEAVE_TRAIN: "07:14" }).leave, { nudge: false, train: "07:14", walk: 0, spare: 0, link: null });
  assert.deepEqual(readConfig({ ...complete, LEAVE_NUDGE: "on", LEAVE_TRAIN: "07:14", LEAVE_WALK_MINUTES: "12", LEAVE_SPARE_MINUTES: "3" }).leave, { nudge: true, train: "07:14", walk: 12, spare: 3, link: "https://hub.home/" });
  assert.throws(() => readConfig({ ...complete, LEAVE_NUDGE: "on" }), { message: "Missing settings in api/.env: LEAVE_TRAIN, LEAVE_WALK_MINUTES" });
  assert.throws(() => readConfig({ ...complete, LEAVE_NUDGE: "on", LEAVE_TRAIN: "06:30", LEAVE_WALK_MINUTES: "12" }), /LEAVE_TRAIN \(a train inside TRAIN_ALERT_WINDOW\)/);
  assert.throws(() => readConfig({ ...complete, TRAIN_ALERTS: "off", LEAVE_NUDGE: "on", LEAVE_TRAIN: "07:14", LEAVE_WALK_MINUTES: "12" }), /LEAVE_NUDGE \(on needs TRAIN_ALERTS=on too\)/);
});

test("DEVICES and DEVICES_PING are off unless set, take only off or on, and need nothing else", () => {
  assert.deepEqual(readConfig(complete).devices, { on: false, ping: false });
  assert.deepEqual(readConfig({ ...complete, DEVICES: "on" }).devices, { on: true, ping: false });
  assert.deepEqual(readConfig({ ...complete, DEVICES: "on", DEVICES_PING: "on" }).devices, { on: true, ping: true });
  assert.throws(() => readConfig({ ...complete, DEVICES: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: DEVICES (off or on)" });
  assert.throws(() => readConfig({ ...complete, DEVICES_PING: "sweep" }), { message: "Settings in api/.env with a value that isn't allowed: DEVICES_PING (off or on)" });
});

test("EXPLORER is off unless set, takes only off or on, and needs DEVICES on", () => {
  assert.deepEqual(readConfig(complete).explorer, { on: false });
  assert.deepEqual(readConfig({ ...complete, DEVICES: "on", EXPLORER: "on" }).explorer, { on: true });
  assert.deepEqual(readConfig({ ...complete, DEVICES: "on", EXPLORER: "off" }).explorer, { on: false });
  assert.throws(() => readConfig({ ...complete, DEVICES: "on", EXPLORER: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: EXPLORER (off or on)" });
  assert.throws(() => readConfig({ ...complete, EXPLORER: "on" }), { message: "Settings in api/.env with a value that isn't allowed: EXPLORER (on needs DEVICES=on too)" });
});

test("Xbox is off by default, adds nothing to the config while off, and its key isn't read then", () => {
  assert.equal(readConfig(complete).xbox, undefined);
  assert.equal(readConfig({ ...complete, XBOX: "off", XBOX_API_KEY: "not a key" }).xbox, undefined);
});

test("XBOX=on needs an OpenXBL key, refused in the usual words without showing it", () => {
  assert.throws(() => readConfig({ ...complete, XBOX: "on" }), { message: "Missing settings in api/.env: XBOX_API_KEY" });
  assert.deepEqual(readConfig({ ...complete, XBOX: "on", XBOX_API_KEY: "test-xbox-key-0123456789abcdef" }).xbox, { on: true, key: "test-xbox-key-0123456789abcdef", base: "https://xbl.io/api/v2" });
  for (const bad of ["short", "test xbox key 0123456789"]) {
    assert.throws(() => readConfig({ ...complete, XBOX: "on", XBOX_API_KEY: bad }), (error: Error) => error.message === "Settings in api/.env with a value that isn't allowed: XBOX_API_KEY (the OpenXBL key from xbl.io: 16 to 200 printable characters with no spaces)" && !error.message.includes(bad));
  }
  assert.throws(() => readConfig({ ...complete, XBOX: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: XBOX (off or on)" });
});

test("WALL_GAME_CARD is left out unless set to on, and anything else is refused", () => {
  assert.equal(readConfig(complete).wall.gameCard, undefined);
  assert.equal(readConfig({ ...complete, WALL_GAME_CARD: "off" }).wall.gameCard, undefined);
  assert.equal(readConfig({ ...complete, WALL_GAME_CARD: "on" }).wall.gameCard, true);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, WALL_GAME_CARD: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_GAME_CARD (off or on)" }, value);
});

test("WALL_GAMES_R9 and GAMES_FRIENDS are left out unless set to on, and anything else is refused", () => {
  assert.equal(readConfig(complete).wall.gamesR9, undefined);
  assert.equal(readConfig({ ...complete, WALL_GAMES_R9: "off" }).wall.gamesR9, undefined);
  assert.equal(readConfig({ ...complete, WALL_GAMES_R9: "on" }).wall.gamesR9, true);
  assert.equal("gamesFriends" in readConfig(complete), false);
  assert.equal("gamesFriends" in readConfig({ ...complete, GAMES_FRIENDS: "off" }), false);
  assert.deepEqual(readConfig({ ...complete, GAMES_FRIENDS: "on" }).gamesFriends, { on: true });
  for (const value of ["yes", "On", "1"]) {
    assert.throws(() => readConfig({ ...complete, WALL_GAMES_R9: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_GAMES_R9 (off or on)" }, value);
    assert.throws(() => readConfig({ ...complete, GAMES_FRIENDS: value }), { message: "Settings in api/.env with a value that isn't allowed: GAMES_FRIENDS (off or on)" }, value);
  }
});

test("HANDS is left out unless set to on, on needs WALL and WAND on, and anything else is refused", () => {
  assert.equal("hands" in readConfig(complete).wall, false);
  assert.equal("hands" in readConfig({ ...complete, HANDS: "off" }).wall, false);
  assert.equal("hands" in readConfig({ ...complete, WALL: "on", WAND: "on", HANDS: "" }).wall, false, "an empty value is the same as unset");
  assert.equal("hands" in readConfig({ ...complete, WALL: "on", WAND: "on" }).wall, false);
  assert.equal(readConfig({ ...complete, WALL: "on", WAND: "on", HANDS: "on" }).wall.hands, true);
  for (const value of ["yes", "On", "1", "ON"]) assert.throws(() => readConfig({ ...complete, WALL: "on", WAND: "on", HANDS: value }), /HANDS \(in the top-level \.env: off or on\)/, value);
  assert.throws(() => readConfig({ ...complete, WALL: "on", WAND: "off", HANDS: "on" }), /HANDS \(in the top-level \.env: on needs WALL=on and WAND=on in api\/\.env too\)/);
  assert.throws(() => readConfig({ ...complete, WALL: "off", WAND: "on", HANDS: "on" }), /HANDS \(in the top-level \.env: on needs WALL=on and WAND=on in api\/\.env too\)/);
});

test("a bad HANDS value, or HANDS on without the wall and the wand, says the line is in the top-level .env, where it lives", () => {
  assert.throws(() => readConfig({ ...complete, WALL: "on", WAND: "on", HANDS: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: HANDS (in the top-level .env: off or on)" });
  assert.throws(() => readConfig({ ...complete, HANDS: "on" }), { message: "Settings in api/.env with a value that isn't allowed: HANDS (in the top-level .env: on needs WALL=on and WAND=on in api/.env too)" });
  assert.doesNotThrow(() => readConfig({ ...complete, HANDS: "off" }));
});

test("PROJECTS is empty by default, takes up to 12 repos as owner/repo, and reads with its own PROJECTS_GITHUB_TOKEN, not GITHUB's", () => {
  const projectsToken = "github_pat_test_projects_0123456789ab";
  const withToken = { PROJECTS_GITHUB_TOKEN: projectsToken };
  assert.deepEqual(readConfig(complete).projects, { repos: [], token: "" });
  assert.deepEqual(readConfig({ ...complete, ...withToken }).projects, { repos: [], token: projectsToken }, "the token alone switches the projects on, for every repo it can read");
  assert.throws(() => readConfig({ ...complete, PROJECTS_GITHUB_TOKEN: "not a token" }), (error: Error) => error.message.includes("PROJECTS_GITHUB_TOKEN (a fine-grained") && !error.message.includes("not a token"), "a bad token is refused even with PROJECTS empty");
  assert.deepEqual(readConfig({ ...complete, ...withToken, PROJECTS: "alpha/one,beta/two" }).projects, { repos: ["alpha/one", "beta/two"], token: projectsToken }, "GITHUB stays off");
  const both = readConfig({ ...complete, ...withToken, PROJECTS: "alpha/one", GITHUB: "on", GITHUB_TOKEN: "github_pat_test_0123456789abcdefghij" });
  assert.deepEqual([both.projects.token, both.github.token], [projectsToken, "github_pat_test_0123456789abcdefghij"], "the two tokens stay separate");
  assert.throws(() => readConfig({ ...complete, PROJECTS: "alpha/one" }), { message: "Missing settings in api/.env: PROJECTS_GITHUB_TOKEN" });
  for (const bad of ["ghp_0123456789abcdefghij0123456789", "github_pat_short", `${projectsToken} `]) {
    assert.throws(() => readConfig({ ...complete, PROJECTS: "alpha/one", PROJECTS_GITHUB_TOKEN: bad }), (error: Error) => error.message === "Settings in api/.env with a value that isn't allowed: PROJECTS_GITHUB_TOKEN (a fine-grained, read-only GitHub token for the project repos, starting github_pat_)" && !error.message.includes(bad.trim()));
  }
  const message = "Settings in api/.env with a value that isn't allowed: PROJECTS (empty for every repo the token can read, or up to 12 GitHub repos as owner/repo, each once, with commas and no spaces between, like alpha/one,beta/two)";
  assert.equal(readConfig({ ...complete, ...withToken, PROJECTS: Array.from({ length: 12 }, (_, i) => `a/${i}`).join(",") }).projects.repos.length, 12);
  for (const bad of ["alpha", "alpha/one,alpha/one", "alpha/one, beta/two", Array.from({ length: 13 }, (_, i) => `a/${i}`).join(","), "https://github.com/alpha/one"]) assert.throws(() => readConfig({ ...complete, ...withToken, PROJECTS: bad }), { message }, bad);
  assert.equal(Object.keys(readConfig({ ...complete, ...withToken, PROJECTS: "alpha/one" }).features).length, featureCount);
});

test("PROJECTS_BRAIN is off unless on, and only counts while the projects are on", () => {
  const withRepos = { PROJECTS: "alpha/one", PROJECTS_GITHUB_TOKEN: "github_pat_test_projects_0123456789ab" };
  assert.equal(readConfig(complete).projectsBrain, undefined);
  assert.equal("projectsBrain" in readConfig({ ...complete, ...withRepos }), false);
  assert.deepEqual(readConfig({ ...complete, ...withRepos, PROJECTS_BRAIN: "on" }).projectsBrain, { on: true });
  assert.equal(readConfig({ ...complete, PROJECTS_BRAIN: "on" }).projectsBrain, undefined, "no token, no search");
  assert.deepEqual(readConfig({ ...complete, PROJECTS_GITHUB_TOKEN: withRepos.PROJECTS_GITHUB_TOKEN, PROJECTS_BRAIN: "on" }).projectsBrain, { on: true }, "the token's own repos count too");
  assert.throws(() => readConfig({ ...complete, ...withRepos, PROJECTS_BRAIN: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: PROJECTS_BRAIN (off or on)" });
});

test("GOOGLE_CALENDAR is off unless on, then needs the Desktop client's id and secret, and a refusal never repeats them", () => {
  assert.ok(!("google" in readConfig(complete)));
  assert.ok(!("google" in readConfig({ ...complete, GOOGLE_CALENDAR: "off", GOOGLE_CLIENT_ID: "nonsense" })));
  const id = "123456789012-abcdefghij0123456789klmnopqrstuv.apps.googleusercontent.com";
  const secret = "GOCSPX-madeUpSecretForTests01";
  assert.deepEqual(readConfig({ ...complete, GOOGLE_CALENDAR: "on", GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret }).google, { on: true, clientId: id, clientSecret: secret, scopes: ["https://www.googleapis.com/auth/calendar.readonly"], calendar: true, gmail: false, youtube: false });
  assert.throws(() => readConfig({ ...complete, GOOGLE_CALENDAR: "on" }), /Missing settings in api\/\.env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET/);
  assert.throws(() => readConfig({ ...complete, GOOGLE_CALENDAR: "maybe" }), /GOOGLE_CALENDAR \(off or on\)/);
  for (const [name, value] of [["GOOGLE_CLIENT_ID", "abc-not-an-id"], ["GOOGLE_CLIENT_SECRET", "bad secret with spaces"]]) {
    assert.throws(() => readConfig({ ...complete, GOOGLE_CALENDAR: "on", GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret, [name]: value }), (error: Error) => {
      assert.match(error.message, new RegExp(name));
      assert.ok(!error.message.includes(value));
      return true;
    });
  }
});

test("GMAIL is off unless on, then needs the same Desktop client, asks gmail.metadata beside the calendar's scope, and makes the mail page private in guest mode", () => {
  const id = "123456789012-abcdefghij0123456789klmnopqrstuv.apps.googleusercontent.com";
  const secret = "GOCSPX-madeUpSecretForTests01";
  assert.ok(!readConfig(complete).wall.privatePages.includes("mail"));
  assert.deepEqual(readConfig({ ...complete, GMAIL: "on", GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret }).google, { on: true, clientId: id, clientSecret: secret, scopes: ["https://www.googleapis.com/auth/gmail.metadata"], calendar: false, gmail: true, youtube: false });
  const both = readConfig({ ...complete, GMAIL: "on", GOOGLE_CALENDAR: "on", GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret });
  assert.deepEqual(both.google?.scopes, ["https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/gmail.metadata"]);
  assert.deepEqual(both.wall.privatePages, ["roadmap", "mail"]);
  assert.deepEqual(readConfig({ ...complete, GMAIL: "on", GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret, WALL_PRIVATE_PAGES: "deals,mail" }).wall.privatePages, ["deals", "mail", "roadmap"]);
  assert.throws(() => readConfig({ ...complete, GMAIL: "on" }), /Missing settings in api\/\.env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET/);
  assert.throws(() => readConfig({ ...complete, GMAIL: "yes" }), /GMAIL \(off or on\)/);
});

test("DELIVERIES is left out unless set to on, isn't a switch chore, and on needs GMAIL=on, adding nothing to the Google sign-in's scopes", () => {
  const id = "123456789012-abcdefghij0123456789klmnopqrstuv.apps.googleusercontent.com";
  const secret = "GOCSPX-madeUpSecretForTests01";
  const gmail = { ...complete, GMAIL: "on", GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret };
  assert.ok(!("deliveries" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("deliveries" in readConfig({ ...gmail, DELIVERIES: "off" })));
  assert.deepEqual(readConfig({ ...gmail, DELIVERIES: "on" }).deliveries, { on: true });
  assert.deepEqual(readConfig({ ...gmail, DELIVERIES: "on" }).google?.scopes, readConfig(gmail).google?.scopes);
  assert.deepEqual(readConfig({ ...gmail, DELIVERIES: "on" }).wall.privatePages, readConfig(gmail).wall.privatePages);
  assert.equal(Object.keys(readConfig({ ...gmail, DELIVERIES: "on" }).features).length, Object.keys(readConfig(complete).features).length);
  assert.ok(!Object.values(switchKeys).includes("DELIVERIES"));
  assert.throws(() => readConfig({ ...complete, DELIVERIES: "on" }), { message: "Settings in api/.env with a value that isn't allowed: DELIVERIES (on needs GMAIL=on too, since it reads the subjects Gmail already gives the hub)" });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...gmail, DELIVERIES: value }), { message: "Settings in api/.env with a value that isn't allowed: DELIVERIES (off or on)" }, value);
});

test("HUB_HOSTNAME is left out unless set, kept in lower case, and refused unless it's a hostname", () => {
  assert.equal("hubHostname" in readConfig(complete), false);
  assert.equal("hubHostname" in readConfig({ ...complete, HUB_HOSTNAME: "  " }), false);
  assert.equal(readConfig({ ...complete, HUB_HOSTNAME: " My-Box-2 " }).hubHostname, "my-box-2");
  assert.equal(readConfig({ ...complete, HUB_HOSTNAME: "a".repeat(63) }).hubHostname, "a".repeat(63));
  for (const bad of ["-box", "box-", "my box", "box.example", "a".repeat(64), "böx", "box_1"]) {
    assert.throws(() => readConfig({ ...complete, HUB_HOSTNAME: bad }), { message: /HUB_HOSTNAME \(your server's short hostname as `hostname -s` prints it, the short name before any dot/ }, bad);
  }
});

test("DECKBUILDER is left out unless set to on, then needs its own DECKBUILDER_TOKEN, unlike the hub's and the wall's, never repeated in an error", () => {
  const token = "deckbuilder-test-token-0123456789abcdef";
  assert.ok(!("deckbuilder" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("deckbuilder" in readConfig({ ...complete, DECKBUILDER: "off", DECKBUILDER_TOKEN: token })));
  assert.deepEqual(readConfig({ ...complete, DECKBUILDER: "on", DECKBUILDER_TOKEN: token }).deckbuilder, { on: true, token });
  assert.equal(Object.keys(readConfig({ ...complete, DECKBUILDER: "on", DECKBUILDER_TOKEN: token }).features).length, Object.keys(readConfig(complete).features).length, "not a switch chore");
  assert.throws(() => readConfig({ ...complete, DECKBUILDER: "on" }), /Missing settings in api\/\.env: DECKBUILDER_TOKEN/);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, DECKBUILDER: value, DECKBUILDER_TOKEN: token }), /DECKBUILDER \(off or on\)/, value);
  for (const bad of ["short-token", `${"a".repeat(20)} ${"b".repeat(20)}`, "x".repeat(201), `${"c".repeat(31)}\u00e9`]) {
    assert.throws(() => readConfig({ ...complete, DECKBUILDER: "on", DECKBUILDER_TOKEN: bad }), (error: Error) => {
      assert.match(error.message, /DECKBUILDER_TOKEN \(32 to 200 printable characters/);
      assert.ok(!error.message.includes(bad));
      return true;
    });
  }
  const hubToken = "h".repeat(40);
  assert.throws(() => readConfig({ ...complete, API_TOKEN: hubToken, DECKBUILDER: "on", DECKBUILDER_TOKEN: hubToken }), /DECKBUILDER_TOKEN \(a different token from API_TOKEN and WALL_TOKEN/);
  const wallToken = "w".repeat(40);
  assert.throws(() => readConfig({ ...complete, WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", DECKBUILDER: "on", DECKBUILDER_TOKEN: wallToken }), /DECKBUILDER_TOKEN \(a different token from API_TOKEN and WALL_TOKEN/);
  assert.throws(() => readConfig({ ...complete, DECKBUILDER: "on", DECKBUILDER_TOKEN: token, LOCATION: "on", LOCATION_TOKEN: token }), (error: Error) => {
    assert.match(error.message, /DECKBUILDER_TOKEN \(a different token from LOCATION_TOKEN, since the game's token must never post where you are/);
    assert.ok(!error.message.includes(token));
    return true;
  });
  const place = readConfig({ ...complete, DECKBUILDER: "on", DECKBUILDER_TOKEN: token, LOCATION: "on", LOCATION_TOKEN: "p".repeat(40) });
  assert.deepEqual([place.deckbuilder?.token, place.location?.token], [token, "p".repeat(40)], "two tokens of their own are fine");
  assert.equal(readConfig({ ...complete, DECKBUILDER: "on", DECKBUILDER_TOKEN: token, LOCATION_TOKEN: token }).deckbuilder?.token, token, "a LOCATION_TOKEN line with LOCATION off opens nothing, so it isn't compared");
});

test("HOUSE_MAP is off unless set, takes only off or on, and needs DEVICES on", () => {
  assert.equal("houseMap" in readConfig(complete), false);
  assert.deepEqual(readConfig({ ...complete, DEVICES: "on", HOUSE_MAP: "on" }).houseMap, { on: true });
  assert.equal("houseMap" in readConfig({ ...complete, DEVICES: "on", HOUSE_MAP: "off" }), false);
  assert.throws(() => readConfig({ ...complete, DEVICES: "on", HOUSE_MAP: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: HOUSE_MAP (off or on)" });
  assert.throws(() => readConfig({ ...complete, HOUSE_MAP: "on" }), { message: "Settings in api/.env with a value that isn't allowed: HOUSE_MAP (on needs DEVICES=on too)" });
});

test("HOUSE_SOUNDS is left out unless set to on, and anything else is refused", () => {
  assert.equal("houseSounds" in readConfig(complete), false);
  assert.equal("houseSounds" in readConfig({ ...complete, HOUSE_SOUNDS: "off" }), false);
  assert.deepEqual(readConfig({ ...complete, HOUSE_SOUNDS: "on" }).houseSounds, { on: true });
  for (const value of ["yes", "ON", "beeps"]) assert.throws(() => readConfig({ ...complete, HOUSE_SOUNDS: value }), /HOUSE_SOUNDS \(off or on\)/, value);
});

test("ROOM_TWIN is off unless set and takes only off or on; WALL_ROOM_TWIN needs ROOM_TWIN, WALL and WALL_PREACT", () => {
  assert.equal("roomTwin" in readConfig(complete), false);
  assert.deepEqual(readConfig({ ...complete, ROOM_TWIN: "on" }).roomTwin, { on: true });
  assert.equal("roomTwin" in readConfig({ ...complete, ROOM_TWIN: "off" }), false);
  assert.equal(readConfig({ ...complete, ROOM_TWIN: "on" }).wall.roomTwin, undefined);
  assert.throws(() => readConfig({ ...complete, ROOM_TWIN: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: ROOM_TWIN (off or on)" });
  const wallOn = { ...complete, WALL: "on", WALL_PREACT: "on", ROOM_TWIN: "on" };
  assert.equal(readConfig({ ...wallOn, WALL_ROOM_TWIN: "on" }).wall.roomTwin, true);
  assert.equal(readConfig({ ...wallOn, WALL_ROOM_TWIN: "off" }).wall.roomTwin, undefined);
  for (const missing of ["ROOM_TWIN", "WALL", "WALL_PREACT"]) {
    assert.throws(() => readConfig({ ...wallOn, [missing]: "off", WALL_ROOM_TWIN: "on" }), { message: /WALL_ROOM_TWIN \(on needs ROOM_TWIN=on, WALL=on and WALL_PREACT=on too\)/ }, missing);
  }
});

test("API_TOKEN must be 32 characters or more, whatever they are, so a short one stops the API starting and says why", () => {
  for (const token of ["x".repeat(31), "short", "0123456789abcdef0123456789abcde"]) assert.throws(() => readConfig({ ...complete, API_TOKEN: token }), { message: /API_TOKEN \(32 characters or more, like what openssl rand -hex 32 prints\)/ }, token);
  for (const token of ["x".repeat(32), "0123456789abcdef".repeat(4), " spaces and = signs are kept, as they always were "]) assert.equal(readConfig({ ...complete, API_TOKEN: token }).apiToken, token);
  assert.throws(() => readConfig({ ...complete, API_TOKEN: "" }), { message: /Missing settings in api\/\.env: API_TOKEN/ }, "an empty one is still missing, not short");
  assert.doesNotThrow(() => readConfig({ ...complete, API_TOKEN: "\u00e9".repeat(32) }), "it counts characters, not bytes");
  assert.throws(() => readConfig({ ...complete, API_TOKEN: "\u00e9".repeat(16) }), { message: /API_TOKEN \(32 characters or more/ }, "16 characters is short, though they take 32 bytes");
});

test("STATION_BOARDS is left out unless set to on, isn't a switch chore, and uses the train times' key and board address with TRAINS_FROM as home's station", () => {
  assert.ok(!("stationBoards" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("stationBoards" in readConfig({ ...complete, STATION_BOARDS: "off" })));
  assert.deepEqual(readConfig({ ...complete, STATION_BOARDS: "on", STATION_BOARD_NAMES: "Alpha:AAA,Gamma Town:GGG" }).stationBoards, { key: "test-rail-key", boardUrl: "https://api1.raildata.org.uk/test-board", names: [{ name: "Alpha", crs: "AAA" }, { name: "Gamma Town", crs: "GGG" }], home: "AAA" });
  assert.deepEqual(readConfig({ ...complete, TRAINS: "off", TRAIN_ALERTS: "off", STATION_BOARDS: "on" }).stationBoards?.names, [], "it doesn't need the train times on");
  assert.equal(Object.keys(readConfig({ ...complete, STATION_BOARDS: "on" }).features).length, Object.keys(readConfig(complete).features).length);
  assert.ok(!Object.values(switchKeys).includes("STATION_BOARDS"));
  const { RAIL_DATA_KEY: _key, TRAINS_BOARD_URL: _url, ...noRail } = complete;
  assert.throws(() => readConfig({ ...noRail, TRAINS: "off", TRAIN_ALERTS: "off", STATION_BOARDS: "on" }), { message: "Missing settings in api/.env: RAIL_DATA_KEY, TRAINS_BOARD_URL" });
  assert.throws(() => readConfig({ ...noRail, STATION_BOARDS: "on" }), { message: "Missing settings in api/.env: RAIL_DATA_KEY, TRAINS_BOARD_URL" }, "said once, not twice");
  assert.throws(() => readConfig({ ...complete, STATION_BOARDS: "on", STATION_BOARD_NAMES: "Alpha:aaa" }), /STATION_BOARD_NAMES \(empty, or up to 30 stations as name:CODE/);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...complete, STATION_BOARDS: value }), { message: "Settings in api/.env with a value that isn't allowed: STATION_BOARDS (off or on)" }, value);
});

test("RAIL_STATIONS and RAIL_RADAR are left out unless set to on, aren't switch chores, and RAIL_RADAR needs the train explorer", () => {
  assert.ok(!("railStations" in readConfig(complete)) && !("railRadar" in readConfig(complete)), "left out, the config is as it was");
  const radar = { RAIL_RADAR: "on", RAIL_RADAR_BOX: "-3.00,52.00,-2.50,52.30", RAIL_RADAR_STATIONS: "TQA,TQB" };
  assert.deepEqual(readConfig({ ...complete, TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on", ...radar }).railRadar, { box: { west: -3, south: 52, east: -2.5, north: 52.3 }, stations: ["TQA", "TQB"], everyMinutes: 10 });
  assert.deepEqual(readConfig({ ...complete, RAIL_STATIONS: "on", RAIL_RADAR_BOX: "-3.00,52.00,-2.50,52.30" }).railStations, { box: { west: -3, south: 52, east: -2.5, north: 52.3 } });
  assert.throws(() => readConfig({ ...complete, ...radar }), { message: "Settings in api/.env with a value that isn't allowed: RAIL_RADAR (on needs TRAIN_EXPLORER=on too, since it reads Realtime Trains through the train explorer)" });
  assert.throws(() => readConfig({ ...complete, RAIL_STATIONS: "on" }), { message: "Missing settings in api/.env: RAIL_RADAR_BOX (the area whose stations the hub keeps)" });
  for (const name of ["RAIL_RADAR", "RAIL_STATIONS"]) assert.ok(!Object.values(switchKeys).includes(name), name);
});

test("REACH_MAP is left out unless set to on, isn't a switch chore, needs the journey search, and has TRAM_TIMETABLE keep the tram network for its tram legs", () => {
  assert.ok(!("reach" in readConfig(complete)), "left out, the config is as it was");
  const on = { TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on", TRAIN_JOURNEYS: "on", REACH_MAP: "on" };
  assert.deepEqual(readConfig({ ...complete, ...on }).reach, { time: "08:00", from: "home", work: null, standIn: true });
  assert.equal(readConfig({ ...complete, ...on, TRAM_TIMETABLE: "on" }).tramTimetable?.network, true);
  assert.equal(readConfig({ ...complete, TRAM_TIMETABLE: "on" }).tramTimetable?.network, undefined, "without it the kept file is as it was");
  assert.throws(() => readConfig({ ...complete, REACH_MAP: "on" }), /REACH_MAP \(on needs TRAIN_EXPLORER=on and TRAIN_JOURNEYS=on too/);
  assert.throws(() => readConfig({ ...complete, ...on, REACH_TIME: "8am" }), /REACH_TIME/);
  for (const name of ["REACH_MAP"]) assert.ok(!Object.values(switchKeys).includes(name), name);
});

test("LEAVE_PLANNER is left out unless on, isn't a switch chore, needs the nudge, the journey search and the tram timetable, and gives the tram timetable its places' stops", () => {
  const needs = { LEAVE_NUDGE: "on", LEAVE_TRAIN: "07:14", LEAVE_WALK_MINUTES: "12", TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on", TRAIN_JOURNEYS: "on", TRAM_TIMETABLE: "on", TRAMS_FROM: "Example Square", TRAMS_TO: "Example Quay" };
  const off = readConfig({ ...complete, ...needs });
  assert.ok(!("leavePlan" in off));
  assert.equal(off.tramTimetable?.places, undefined, "off, the timetable keeps what it kept before");
  assert.ok(!("leavePlan" in readConfig({ ...complete, ...needs, LEAVE_PLANNER: "off", LEAVE_PLACES: "Work=Far End" })));
  const on = readConfig({ ...complete, ...needs, LEAVE_PLANNER: "on", LEAVE_PLACES: "Work=Far End+4,Gym=Top End" });
  assert.deepEqual(on.leavePlan, { places: [{ name: "Work", stop: "Far End", walk: 4 }, { name: "Gym", stop: "Top End", walk: 0 }] });
  assert.deepEqual(on.tramTimetable?.places, ["Far End", "Top End"]);
  assert.equal(Object.keys(on.features).length, Object.keys(readConfig(complete).features).length);
  assert.ok(!Object.values(switchKeys).includes("LEAVE_PLANNER"));
  assert.throws(() => readConfig({ ...complete, ...needs, LEAVE_PLANNER: "on" }), { message: "Missing settings in api/.env: LEAVE_PLACES" });
  assert.throws(() => readConfig({ ...complete, ...needs, LEAVE_PLANNER: "maybe" }), /must be on or off: LEAVE_PLANNER/);
  assert.throws(() => readConfig({ ...complete, ...needs, LEAVE_NUDGE: "off", LEAVE_PLANNER: "on", LEAVE_PLACES: "Work=Far End" }), /LEAVE_PLANNER \(on needs LEAVE_NUDGE=on/);
  assert.throws(() => readConfig({ ...complete, ...needs, TRAIN_JOURNEYS: "off", LEAVE_PLANNER: "on", LEAVE_PLACES: "Work=Far End" }), /LEAVE_PLANNER \(on needs TRAIN_JOURNEYS=on/);
  assert.throws(() => readConfig({ ...complete, ...needs, TRAM_TIMETABLE: "off", LEAVE_PLANNER: "on", LEAVE_PLACES: "Work=Far End" }), /LEAVE_PLANNER \(on needs TRAM_TIMETABLE=on/);
  assert.throws(() => readConfig({ ...complete, ...needs, LEAVE_PLANNER: "on", LEAVE_PLACES: "Work=<Far End>" }), /LEAVE_PLACES \(up to 8 places/);
});

test("DISRUPTIONS is left out unless set to on, isn't a switch chore, needs TRAINS, and the feed needs its own address and key", () => {
  assert.ok(!("disruptions" in readConfig(complete)));
  assert.ok(!("disruptions" in readConfig({ ...complete, DISRUPTIONS: "off" })));
  assert.deepEqual(readConfig({ ...complete, DISRUPTIONS: "on" }).disruptions, { source: "board", url: "", key: "", evening: 19 * 60, morning: 6 * 60 + 30 });
  assert.ok(!Object.values(switchKeys).includes("DISRUPTIONS"));
  assert.throws(() => readConfig({ ...complete, TRAINS: "off", DISRUPTIONS: "on" }), /DISRUPTIONS \(on needs TRAINS=on too/);
  assert.throws(() => readConfig({ ...complete, DISRUPTIONS: "on", DISRUPTIONS_SOURCE: "feed" }), { message: "Missing settings in api/.env: DISRUPTIONS_URL, DISRUPTIONS_KEY" });
  assert.equal(readConfig({ ...complete, DISRUPTIONS: "on", DISRUPTIONS_SOURCE: "both", DISRUPTIONS_URL: "https://api1.raildata.org.uk/made-up/stations/disruptions/incidents", DISRUPTIONS_KEY: "made-up-key-123456" }).disruptions?.source, "both");
});

test("TRAIN_DIAGRAM, TRAIN_MAP_LINE and RAIL_ROUTE_BOX are left out unless set, aren't switch chores, and need the train explorer", () => {
  assert.ok(!("trainLines" in readConfig(complete)), "left out, the config is as it was");
  assert.ok(!("trainLines" in readConfig({ ...complete, TRAIN_DIAGRAM: "off", TRAIN_MAP_LINE: "off" })));
  assert.deepEqual(readConfig({ ...complete, TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on", TRAIN_DIAGRAM: "on", TRAIN_MAP_LINE: "on" }).trainLines, { diagram: true, map: true, routeBox: null });
  assert.deepEqual(readConfig({ ...complete, TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on", TRAIN_MAP_LINE: "on", RAIL_STATIONS: "on", RAIL_RADAR_BOX: "-3.00,52.00,-2.50,52.30", RAIL_ROUTE_BOX: "-3.50,52.50,0.50,55.00" }).trainLines?.routeBox, { west: -3.5, south: 52.5, east: 0.5, north: 55 });
  assert.throws(() => readConfig({ ...complete, TRAIN_DIAGRAM: "on" }), { message: "Settings in api/.env with a value that isn't allowed: TRAIN_DIAGRAM (on needs TRAIN_EXPLORER=on too, since it draws the train explorer's trains)" });
  for (const name of ["TRAIN_DIAGRAM", "TRAIN_MAP_LINE"]) assert.ok(!Object.values(switchKeys).includes(name), name);
});
