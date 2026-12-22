import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig, type Config, type Features } from "../../config.js";
import { doorParts } from "../door/setup.js";
import { localHost } from "../lockdown/gate.js";
import { roomParts } from "../lights/setup.js";
import { createModes } from "../modes/modes.js";
import { loadedSensors } from "../sensors/setup.js";
import { settingNames } from "../settings/check.js";
import { wakeLightFor } from "../wakelight/setup.js";
import { startTrial, trialFeatures, trialFetch, trialParts, TrialRefused } from "./trial.js";

const everything: Record<string, string> = {
  API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", WALL_TOKEN: "test-wall-token-0123456789abcdef0123",
  NTFY_TOPIC: "test-topic", HEALTHCHECK_URL: "https://hc-ping.com/made-up", LOGIN_GUARD: "off", LOGIN_SESSIONS: "on",
  DAILY_SUMMARY: "on", DEALS: "on", DEALS_SEEN: "disk", EBAY_ENVIRONMENT: "sandbox", EBAY_CLIENT_ID: "made-up", EBAY_CLIENT_SECRET: "made-up", DEALS_AI: "on",
  RAIL_DATA_KEY: "made-up-key", TRAINS_FROM: "KGX", TRAINS_TO: "YRK", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/a/GetDepBoardWithDetails",
  TRAIN_ALERTS: "on", TRAIN_ALERT_DAYS: "mon", TRAIN_ALERT_WINDOW: "07:00-08:30", TRAIN_ALERT_REMINDER: "06:45",
  CHORES: "on", SESSIONS: "on", SWITCHES: "on", SETTINGS_FLIP: "on", TALK: "on", MORNING: "on", MORNING_AT: "06:45",
  SPOTIFY: "on", SPOTIFY_CLIENT_ID: "0123456789abcdef0123456789abcdef", SPOTIFY_REDIRECT_URI: "https://hub.home/spotify.html",
  PROJECTOR: "on", PROJECTOR_HOST: "192.168.1.23", PROJECTOR_TVS: "bedroom@192.168.1.31",
  BACKUP_EXPECTED: "on", NIGHTLY_TESTS: "on", DIARY: "on", NOTIFY_BATCH: "on", GOODNIGHT: "on", PARTY: "on", PARTY_LIGHTS: "on", REMINDERS_LATER: "on", WATCHERS_ACT: "on", UPDATE_WATCH: "on",
  LIGHTS: "on", LIGHTS_BULBS: "desk@192.168.1.51", WLED: "on", WLED_URL: "http://192.168.1.40", WAKE_LIGHT: "on",
  DOOR: "on", DOOR_OPENER: "192.168.1.60", DOOR_SENSOR: "192.168.1.61", SENSORS: "on", SENSORS_DOOR_LIGHTS: "on", SENSORS_WINDOW_PING: "on", SENSORS_WAKE_WALL: "on", FORECAST_LATITUDE: "10.00", FORECAST_LONGITUDE: "20.00",
  PRINTER: "on", PRINTER_HOST: "192.168.1.70", PRINTER_SERIAL: "03919ZTESTSERIAL", PRINTER_ACCESS_CODE: "Zx81Qw7k", PRINT_WATCH: "on",
  PRINTER_PLUG: "on", PRINTER_PLUG_HOST: "192.168.1.71", PRINTER_PLUG_PASSWORD: "made-up-password-1", WALL_CAST_TALK: "on", WALL_VOICE: "on",
};

const offParts = Object.entries(trialParts).filter(([, what]) => what === "off").map(([key]) => key as keyof Config);
const offFeatures = Object.entries(trialFeatures).filter(([, what]) => what === "off").map(([key]) => key as keyof Features);

test("with TRIAL=on nothing that acts is in the config, whatever the copied settings file says, and without it the file counts as before", async () => {
  const real = readConfig(everything);
  assert.equal(real.trial, undefined);
  for (const key of ["door", "room", "wled", "sensors", "printer", "printWatch", "projectorTvs", "backupExpected", "nightly", "diary", "notifyBatch", "goodnight", "party", "remindersLater", "watchersAct", "updateWatch", "routines", "jarvisToken"] as const) assert.notEqual(real[key], undefined, `${key} is on in the real hub, so the trial has it to turn off`);
  assert.deepEqual(offFeatures.filter((key) => !real.features[key]), [], "and so is every feature");
  assert.deepEqual(readConfig({ ...everything, TRIAL: "off" }), { ...real, settings: readConfig({ ...everything, TRIAL: "off" }).settings }, "off is the same as not there");

  const trial = readConfig({ ...everything, TRIAL: "on" });
  assert.deepEqual(trial.trial, { on: true });
  assert.deepEqual(offParts.filter((key) => trial[key] !== undefined), []);
  assert.deepEqual(offFeatures.filter((key) => trial.features[key]), []);
  assert.deepEqual([trial.ntfyTopic, trial.healthcheckUrl, trial.spotify.clientId, trial.media.requests, trial.parts?.deals, trial.settings?.flip, trial.settings?.startEnv, trial.wall.voice, trial.wall.castTalk], ["", "", "", false, false, false, undefined, undefined, undefined]);
  assert.deepEqual([trial.features.wall, trial.features.trains, trial.features.modes, trial.lockdown], [true, true, true, real.lockdown], "what only shows is still there to compare, and guest mode and lockdown still count");
  assert.deepEqual([trial.apiToken, trial.login], [real.apiToken, real.login], "the same login works there");

  assert.deepEqual(roomParts(trial), { lights: undefined, room: undefined });
  assert.equal(doorParts(trial, { dir: "/nowhere" }), undefined);
  assert.equal(await loadedSensors(trial), undefined);
  assert.equal(wakeLightFor(trial, { room: undefined, morning: undefined, mode: () => null }), undefined);
  assert.notEqual(roomParts(real).room, undefined);
  assert.notEqual(doorParts(real, { dir: "/nowhere" }), undefined);
});

test("TRIAL is a known name that takes only on or off", () => {
  assert.ok(settingNames.has("TRIAL"));
  assert.doesNotThrow(() => readConfig({ ...everything, TRIAL: "off" }));
  assert.throws(() => readConfig({ ...everything, TRIAL: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: TRIAL (off or on)" });
});

test("the server puts the trial's wall on every request before anything else is made", async () => {
  const server = await readFile(new URL("../../../src/server.ts", import.meta.url), "utf8");
  assert.match(server, /const config = readConfig\(process\.env\);\nconst inLab = startLab\(config\.lab\);\nconst onTrial = startTrial\(config\);\n/);
});

test("in a trial a request that could act is refused before it leaves: nothing but reading outside, nothing at all to a device in the house, and never a ping; the hub's own containers still answer", async () => {
  const sent: string[] = [];
  const inner = (async (input: Parameters<typeof fetch>[0]) => {
    sent.push(input instanceof Request ? input.url : String(input));
    return new Response("ok");
  }) as typeof fetch;
  const gate = trialFetch(inner);
  const refused: [string, RequestInit?][] = [
    ["https://ntfy.sh/test-topic", { method: "POST", body: "x" }], ["https://ntfy.sh/test-topic/hub/clear", { method: "PUT" }], ["https://ntfy.sh/test-topic"], ["https://hc-ping.com/made-up"],
    ["https://accounts.spotify.com/api/token", { method: "POST" }], ["https://api.spotify.com/v1/me/player/play", { method: "PUT" }], ["https://api.ebay.com/x", { method: "delete" }],
    ["http://192.168.1.60/relay/0?turn=on"], ["http://192.168.1.40/json/state", { method: "POST" }], ["http://10.0.0.8/"], ["http://hub.home/"], ["http://projector.local/"], ["http://[fd00::1]/"], ["not an address"],
  ];
  for (const [address, init] of refused) await assert.rejects(gate(address, init), TrialRefused, address);
  await assert.rejects(gate(new Request("https://ntfy.sh/test-topic", { method: "POST", body: "x" })), TrialRefused);
  await assert.rejects(gate(new URL("http://192.168.1.60/on")), TrialRefused);
  assert.deepEqual(sent, []);
  for (const [address, init] of [["https://api1.raildata.org.uk/board"], ["http://beszel:8090/api/login", { method: "POST" }], ["http://jellyfin:8096/x"], ["http://127.0.0.1:3000/health"], ["https://api.open-meteo.com/v1/forecast", { method: "get" }]] as [string, RequestInit?][]) assert.equal((await gate(address, init)).status, 200);
  assert.equal(sent.length, 5);
  assert.equal(localHost("192.168.1.60"), true, "a lockdown leaves the house's own devices reachable; a trial doesn't");
  const target = { fetch: inner };
  assert.equal(startTrial({}, target), false);
  assert.equal(target.fetch, inner);
  assert.equal(startTrial({ trial: { on: true } }, target), true);
  await assert.rejects(target.fetch("https://ntfy.sh/test-topic", { method: "POST" }), TrialRefused);
});

test("a trial hub says so to the phone, opens its pages, and every route that acts is switched off", async () => {
  const config = readConfig({ ...everything, TRIAL: "on" });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "", send: async () => {} });
  await modes.load(new Date());
  const app = await buildApp({ logger: false, config, modes });
  const headers = { authorization: `Bearer ${everything.API_TOKEN}` };
  const features = (await app.inject({ method: "GET", url: "/system/features", headers })).json();
  assert.deepEqual([features.trial, features.wall, features.printer, features.door, features.lights, features.sensors, features.scenes, features.wakeLight, features.chores, features.talk, features.projector, features.spotify, features.reminders, features.watchers, features.deals, features.alerts], [true, true, undefined, undefined, undefined, undefined, undefined, undefined, false, false, false, false, false, false, false, false]);
  const acts: ["GET" | "POST", string, Record<string, unknown>?][] = [["POST", "/door/open", {}], ["POST", "/door/close", {}], ["POST", "/printer/pause", {}], ["GET", "/printer"], ["GET", "/printer/camera"], ["GET", "/scenes"], ["GET", "/wake-light"], ["GET", "/sensors"], ["GET", "/reminders"], ["GET", "/watchers"], ["GET", "/chores/jobs"], ["GET", "/projector"], ["GET", "/spotify/playing"], ["POST", "/phone/find", {}], ["GET", "/deals/status"]];
  for (const [method, url, payload] of acts) {
    const reply = await app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload }) });
    assert.deepEqual([reply.statusCode, /^Route /.test(reply.json().message ?? "")], [404, false], `${method} ${url} is there and switched off: ${reply.body}`);
  }
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: { authorization: `Bearer ${everything.JARVIS_API_TOKEN}` } })).statusCode, 401, "Jarvis's own token opens nothing there");
  await app.close();
});
