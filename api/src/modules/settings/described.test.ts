import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import type { Location } from "../location/location.js";
import { createModes } from "../modes/modes.js";
import { notSwitches } from "./check.js";
import { addressSettings, addressWords, apartWords, comparedSettings, describeSettings, inUk, placeSays, saidExample, saidHidden, saidNoAddress, saidNotSet, saidSet, settingSays, shownSettings } from "./described.js";
import { hubSettings } from "./registry.js";
import { settingsGuest } from "./routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "jarvis-token-0123456789abcdef012345678", WALL_TOKEN: "wall-token-0123456789abcdef01234567890", QBIT_API_KEY: "planted-qbit", JELLYFIN_API_KEY: "planted-jelly", LOGIN_GUARD: "off", ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])) };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };

const london = { lat: 51.51, lon: -0.13 };
const madrid = { lat: 40.42, lon: -3.7 };

test("the lists here name only settings that aren't switches, each in one list, and nothing that reads like a key, a login or a name is shown", () => {
  const known = new Set(notSwitches);
  for (const name of [...shownSettings, ...addressSettings, ...comparedSettings.flat()]) assert.ok(known.has(name), name);
  assert.deepEqual(shownSettings.filter((name) => addressSettings.includes(name)), []);
  for (const list of [shownSettings, addressSettings]) assert.equal(new Set(list).size, list.length);
  assert.deepEqual(shownSettings.filter((name) => /TOKEN|KEY$|SECRET|PASSWORD|_USER|TOPIC|_ID$|POSTCODE|STREET|HOUSE|LATITUDE|LONGITUDE|BOX|PLACE|_FROM$|_TO$|PHONE$|SSID|HOST|URL/.test(name) && name !== "BEDTIME_FROM"), []);
});

test("only a time, a number or a day is ever shown, and anything else in one of those lines is said to be hidden", () => {
  for (const [key, value] of [["MORNING_AT", "06:45"], ["OFFICE_DAYS", "tue,thu"], ["TRAIN_ALERT_WINDOW", "07:00-08:30"], ["FOOTBALL_MOTD", "sat 22:30,sun 22:30"], ["SENSORS_COLD_BELOW", "-10"], ["PRINTER_PLUG_PENCE_PER_KWH", "24.5"], ["BEDTIME_FROM", "off"], ["OFFICE_DAYS", "Tue, Thu"], ["TRAIN_ALERT_WINDOW", "07:00 - 08:30"], ["ADMIN_REACH", "lan"], ["ADMIN_REACH", "tailnet"]]) assert.equal(settingSays(key, ` ${value} `), value);
  for (const value of ["ghp_abc123", "123456", "7 Acacia Avenue", "07:00-08:30 hunter2", "51.5074", "51.51,-0.13", "0113 496 0000", "12 34", "1 ".repeat(40)]) assert.equal(settingSays("MORNING_AT", value), saidHidden, value);
  assert.equal(settingSays("MORNING_AT", undefined), saidNotSet);
  assert.equal(settingSays("MORNING_AT", "  "), saidNotSet);
});

test("a key, a name or a place says only that it's set, and one still holding an example says so", () => {
  for (const [key, value] of [["API_TOKEN", "abc"], ["BINS_STREET", "12"], ["FORECAST_LATITUDE", "51.51"], ["TRAINS_FROM", "AAA"], ["LIBRARY_GENRES", "[Rec]"], ["A_NEW_ONE", "06:45"]]) assert.equal(settingSays(key, value), saidSet, key);
  for (const value of ["<your key>", "changeme", "change-me-please", "your-key-here", "xxxx", "..."]) assert.equal(settingSays("STEAM_API_KEY", value), saidExample, value);
  assert.equal(settingSays("STEAM_API_KEY", "yourself1234"), saidSet);
});

test("an address says what kind it is and never what it is", () => {
  const kinds: [string, string][] = [
    ["http://planted-box:8080/path?key=planted", "a container's name, over http"],
    ["https://hub.planted.home/", "a name on the home network, over https"],
    ["192.168.77.66", "an address on a private network"],
    ["10.9.8.7:80", "an address on a private network"],
    ["http://172.31.9.9", "an address on a private network, over http"],
    ["http://172.32.9.9", "an address on the internet, over http"],
    ["100.99.88.77", "a Tailscale address"],
    ["planted.tail1234.ts.net", "a Tailscale address"],
    ["http://localhost:3000", "the container itself, over http"],
    ["http://[::1]:3000", "the container itself, over http"],
    ["https://planted.co.uk/x", "a website, over https"],
    ["https://planted.example.com", "a made-up example address, over https"],
    ["http://lab-standin.invalid:8080", "a made-up example address, over http"],
    ["none", "set to none"],
    ["planted words here", saidNoAddress],
    ["http://", saidNoAddress],
  ];
  for (const [value, says] of kinds) {
    assert.equal(addressWords(value), says, value);
    assert.ok(!addressWords(value).includes("planted"));
  }
});

test("settings in a group say which others are the same, and no key is ever compared", () => {
  const said = describeSettings({ TRAINS_FROM: "AAA", TRAINS_TO: "aaa ", TRAINS_HOME_TO: "BBB", API_TOKEN: "same", WALL_TOKEN: "same", DOOR_OPENER: "192.168.1.9", PROJECTOR_HOST: "192.168.1.9" });
  const same = Object.fromEntries(said.filter((one) => one.sameAs !== undefined).map((one) => [one.key, one.sameAs]));
  assert.deepEqual(same, { TRAINS_FROM: ["TRAINS_TO"], TRAINS_TO: ["TRAINS_FROM"], DOOR_OPENER: ["PROJECTOR_HOST"], PROJECTOR_HOST: ["DOOR_OPENER"] });
  assert.deepEqual(said.map((one) => one.key), [...notSwitches].sort());
});

test("the corners of the UK are in it, places abroad aren't, and a dropped minus sign or a swap is named as the likely slip", () => {
  const inside = { landsEnd: [50.07, -5.71], scilly: [49.92, -6.3], lizard: [49.96, -5.2], southampton: [50.9, -1.4], dover: [51.13, 1.31], margate: [51.39, 1.39], lowestoft: [52.48, 1.76], cromer: [52.93, 1.3], skegness: [53.14, 0.34], spurn: [53.58, 0.12], flamborough: [54.12, -0.08], whitby: [54.49, -0.61], stDavids: [51.88, -5.27], holyhead: [53.31, -4.63], belfast: [54.6, -5.93], enniskillen: [54.34, -7.63], derry: [55, -7.31], berwick: [55.77, -2], craster: [55.47, -1.59], stKilda: [57.81, -8.58], peterhead: [57.51, -1.78], stornoway: [58.21, -6.39], johnOGroats: [58.64, -3.07], kirkwall: [58.98, -2.96], lerwick: [60.15, -1.14] };
  for (const [name, [lat, lon]] of Object.entries(inside)) assert.equal(inUk({ lat, lon }), true, name);
  const abroad = { madrid: [40.42, -3.7], paris: [48.86, 2.35], calais: [50.95, 1.86], amsterdam: [52.37, 4.9], cork: [51.9, -8.47], dublin: [53.35, -6.26], reykjavik: [64.15, -21.9], sydney: [-33.87, 151.21], nowhere: [0, 0], example: [10, 20], northSea: [55, 1.6] };
  for (const [name, [lat, lon]] of Object.entries(abroad)) assert.equal(inUk({ lat, lon }), false, name);
  assert.match(placeSays({ lat: 55, lon: 1.6 }, null, null)?.hint ?? "", /minus sign were the other way round$/);
  assert.match(placeSays({ lat: -0.13, lon: 51.51 }, null, null)?.hint ?? "", /were swapped$/);
  assert.match(placeSays({ lat: 1.6, lon: 55 }, null, null)?.hint ?? "", /swapped and the longitude's minus sign/);
  assert.deepEqual(placeSays(madrid, null, null), { country: "outside the UK" });
});

test("the place says how far it is from the saved home in three steps, and whether the train map covers it", () => {
  const box = { west: -1, south: 51, east: 1, north: 52 };
  assert.equal(placeSays(null, london, box), null);
  assert.deepEqual(placeSays(london, { lat: 51.52, lon: -0.13 }, box), { country: "in or right beside the UK", fromSavedHome: "under 5 km", trainMap: "inside the train map's area" });
  assert.deepEqual(placeSays(madrid, london, box), { country: "outside the UK", fromSavedHome: "over 50 km", trainMap: "outside the train map's area" });
  assert.deepEqual([4_999, 5_000, 49_999, 50_000].map(apartWords), ["under 5 km", "between 5 and 50 km", "between 5 and 50 km", "over 50 km"]);
});

test("GET /settings/described gives the hub's token and the phone everything but a value, and turns away Jarvis, the wall, a guest and a stranger", async () => {
  const env = { ...fewest, TRAIN_EXPLORER: "on", RTT_TOKEN: "planted-rtt-token-0123456789", RAIL_RADAR_BOX: "-1.00,51.00,0.50,52.00", FORECAST_LATITUDE: "40.42", FORECAST_LONGITUDE: "-3.70", NTFY_TOPIC: "planted-topic", STEAM_API_KEY: "ABCDEF0123456789ABCDEF0123456789", STEAM_ID: "76561190000000001", LOCATION: "on", LOCATION_TOKEN: "planted-location-0123456789abcdef0123456", OFFICE_DAYS: "tue,thu" };
  const config = readConfig(env);
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  let broken = false;
  const location = { spots: async () => {
    if (broken) throw new Error("planted fault");
    return [{ id: "gym", name: "planted-gym", lat: 40.42, lon: -3.7, radius: 100 }, { id: "home", name: "planted-home", lat: 51.51, lon: -0.13, radius: 100 }];
  } } as unknown as Location;
  const app = await buildApp({ logger: false, config, modes, location });
  const url = "/settings/described";
  const reply = await app.inject({ url, headers: hub });
  assert.equal(reply.statusCode, 200);
  assert.equal(reply.headers["cache-control"], "no-store");
  const body = reply.json();
  assert.deepEqual(body.place, { country: "outside the UK", fromSavedHome: "over 50 km", trainMap: "outside the train map's area" });
  assert.equal(body.settings.find((one: { key: string }) => one.key === "OFFICE_DAYS").says, "tue,thu");
  assert.deepEqual(body.switches.find((one: { key: string }) => one.key === "TRAIN_EXPLORER"), { key: "TRAIN_EXPLORER", name: hubSettings.find((one) => one.key === "TRAIN_EXPLORER")?.name, value: "on", given: true });
  assert.deepEqual(body.switches.map((one: { key: string }) => one.key).sort(), hubSettings.map((one) => one.key).sort());
  assert.equal(body.jarvis, null);
  assert.ok(body.missing.includes("RAIL_DATA_KEY") && !body.missing.includes("NTFY_TOPIC"));
  for (const hidden of ["planted", "40.42", "-3.7", "51.51", "51.00", env.STEAM_API_KEY, env.STEAM_ID, env.API_TOKEN, env.JARVIS_API_TOKEN, env.WALL_TOKEN]) assert.ok(!reply.body.includes(hidden), hidden);
  assert.equal((await app.inject({ url, cookies: { hub_token: fewest.API_TOKEN } })).statusCode, 200);
  assert.equal((await app.inject({ url, headers: { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` } })).statusCode, 403);
  assert.equal((await app.inject({ url, headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } })).statusCode, 401);
  assert.equal((await app.inject({ url })).statusCode, 401);
  broken = true;
  assert.deepEqual((await app.inject({ url, headers: hub })).json().place, { country: "outside the UK", trainMap: "outside the train map's area" }, "a places file that can't be read only leaves the distance out");
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const guest = await app.inject({ url, headers: hub });
  assert.deepEqual([guest.statusCode, guest.json()], [403, settingsGuest]);
  await app.close();
});

test("a value planted in every setting that isn't a switch reaches nobody", () => {
  const said = JSON.stringify(describeSettings(Object.fromEntries(notSwitches.map((name, at) => [name, `planted${at}.example`]))));
  assert.ok(!said.includes("planted"), said);
});
