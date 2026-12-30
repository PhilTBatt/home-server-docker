import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import { notSwitches } from "./check.js";
import { hubSettings } from "./registry.js";
import { waitingAlerts, waitingAlertsMore, waitingGroup, waitingRight, waitingRightMany, waitingWhere, waitingWhereMany, withWaiting } from "./waiting.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])) };
const all = { ...fewest, RAIL_DATA_KEY: "test-rail-key", TRAINS_FROM: "AAA", TRAINS_TO: "BBB", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/example/LDBWS/api/20220120/GetDepartureBoard", TRAIN_ALERTS: "on", TRAIN_ALERT_DAYS: "tue", TRAIN_ALERT_WINDOW: "07:00-08:30", TRAIN_ALERT_REMINDER: "06:45", NTFY_TOPIC: "test-topic", SPOTIFY_CLIENT_ID: "0123456789abcdef0123456789abcdef", SPOTIFY_REDIRECT_URI: "https://hub.home/spotify.html", LEAVE_TRAIN: "07:14", LEAVE_WALK_MINUTES: "12", FORECAST_LATITUDE: "10.00", FORECAST_LONGITUDE: "20.00", BINS_HOUSE: "12", BINS_STREET: "Example Street", BINS_POSTCODE: "ZZ99ZZ", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", HEALTHCHECK_URL: "https://hc.example/ping/test", BESZEL_USER: "hub@example.org", BESZEL_PASSWORD: "fake-beszel-pass", KUMA_STATUS_PAGE: "home" };

test("the Settings page names what each part that's off is waiting for, by the setting's name only, and says nothing once they're all there", () => {
  const group = waitingGroup(readConfig(fewest));
  assert.ok(group !== null);
  assert.deepEqual(group.rows.map((row) => [row.id, row.value]), [
    ["waiting-phone", "Waiting for NTFY_TOPIC"],
    ["waiting-wall", "Waiting for WALL_TOKEN"],
    ["waiting-trains", "Waiting for RAIL_DATA_KEY"],
    ["waiting-leave", "Waiting for TRAIN_ALERTS, LEAVE_TRAIN and LEAVE_WALK_MINUTES"],
    ["waiting-forecast", "Waiting for FORECAST_LATITUDE and FORECAST_LONGITUDE"],
    ["waiting-bins", "Waiting for BINS_HOUSE, BINS_STREET and BINS_POSTCODE"],
    ["waiting-spotify", "Waiting for SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI"],
    ["waiting-beszel", "Waiting for BESZEL_USER and BESZEL_PASSWORD"],
    ["waiting-kuma", "Waiting for KUMA_STATUS_PAGE"],
    ["waiting-heartbeat", "Waiting for HEALTHCHECK_URL"],
  ]);
  const known = new Set([...hubSettings.map((entry) => entry.key), ...notSwitches]);
  for (const row of group.rows) {
    assert.ok([...row.value.matchAll(/[A-Z_]{4,}/g)].every(([name]) => known.has(name)), row.value);
    assert.ok(/^[a-z][a-z0-9-]{1,39}$/.test(row.id) && row.name.length <= 60 && row.value.length <= 80 && row.where.length <= 200 && !row.set && row.link === null, `${row.id} is a row the phone's page takes`);
  }
  assert.deepEqual([group.rows[0].where, group.rows[3].where, group.rows[4].where], [waitingWhere, waitingAlertsMore, waitingWhereMany]);
  for (const words of [waitingWhere, waitingWhereMany, waitingAlertsMore]) assert.match(words, /[Ss]et (it|each of them|the rest) in the hub's settings file on the server, then restart the hub\.$/, "what to do, where, and what makes it count");
  for (const words of [waitingAlerts, waitingAlertsMore]) assert.match(words, /^Switch on train alerts \(TRAIN_ALERTS\)/);
  assert.match(waitingAlerts, /the Switches page has it\.$/, "the one of them that's a switch isn't sent to the file");
  assert.equal(waitingGroup(readConfig(all)), null);
  assert.deepEqual(waitingGroup(readConfig({ ...all, HEALTHCHECK_URL: "", FORECAST_LATITUDE: "", FORECAST_LONGITUDE: "" }))?.rows.map((row) => row.id), ["waiting-forecast", "waiting-heartbeat"], "only what's still off");
  const leaving = (env: Record<string, string>) => waitingGroup(readConfig({ ...all, ...env }))?.rows.map((row) => [row.id, row.value, row.where]);
  assert.deepEqual(leaving({ TRAIN_ALERTS: "off" }), [["waiting-leave", "Waiting for TRAIN_ALERTS", waitingAlerts]], "what's already there isn't asked for again, and its line is there already, saying off");
  assert.deepEqual(leaving({ LEAVE_WALK_MINUTES: "" }), [["waiting-leave", "Waiting for LEAVE_WALK_MINUTES", waitingWhere]]);
  const page = { groups: [{ id: "one", name: "One", about: "The first", rows: [] }] };
  assert.equal(withWaiting(page, null), page);
  assert.deepEqual(withWaiting(page, group).groups.map((one) => one.id), ["one", "waiting"]);
});

test("a line that's there and can't be used is asked for in a form that can be, never as if it weren't there", () => {
  const says = (env: Record<string, string>) => waitingGroup(readConfig({ ...all, ...env }))?.rows.map((row) => [row.id, row.value, row.where]);
  assert.deepEqual(says({ SPOTIFY_CLIENT_ID: "nope" }), [["waiting-spotify", "Waiting for a usable SPOTIFY_CLIENT_ID", waitingRight]]);
  assert.deepEqual(says({ SPOTIFY_CLIENT_ID: "nope", SPOTIFY_REDIRECT_URI: "" }), [["waiting-spotify", "Waiting for a usable SPOTIFY_REDIRECT_URI and SPOTIFY_CLIENT_ID", waitingRightMany]]);
  assert.deepEqual(says({ KUMA_URL: "ftp://kuma" }), [["waiting-kuma", "Waiting for a usable KUMA_URL", waitingRight]]);
  assert.deepEqual(says({ BESZEL_PASSWORD: "" }), [["waiting-beszel", "Waiting for BESZEL_PASSWORD", waitingWhere]], "one that's only missing is only waited for");
  const worst = says({ BESZEL_URL: "nope", BESZEL_USER: "nope", BESZEL_PASSWORD: "a\nb", BESZEL_SYSTEM: "a\tb" }) ?? [];
  assert.ok(worst.length === 1 && worst[0][1].length <= 80, "the phone's page takes a value of 80 characters at most");
});

test("GET /settings/general carries it after the page's own groups, without a value in it, and the whole page is as it was when nothing is waiting", async () => {
  const read = async (env: Record<string, string>) => {
    const app = await buildApp({ logger: false, config: readConfig(env) });
    const reply = await app.inject({ url: "/settings/general", headers: { authorization: `Bearer ${fewest.API_TOKEN}` } });
    await app.close();
    assert.equal(reply.statusCode, 200);
    return reply;
  };
  const some = await read({ ...all, HEALTHCHECK_URL: "", WALL_TOKEN: "" });
  assert.deepEqual(some.json().groups.at(-1), waitingGroup(readConfig({ ...all, HEALTHCHECK_URL: "", WALL_TOKEN: "" })));
  for (const value of [all.RAIL_DATA_KEY, all.NTFY_TOPIC, all.BINS_STREET, all.BESZEL_PASSWORD, all.API_TOKEN]) assert.ok(!some.body.includes(value), "a name only, never what's set");
  const none = (await read(all)).json();
  assert.equal(none.groups.some((group: { id: string }) => group.id === "waiting"), false);
  assert.deepEqual(some.json().groups.slice(0, -1).map((group: { id: string }) => group.id), none.groups.map((group: { id: string }) => group.id));
});
