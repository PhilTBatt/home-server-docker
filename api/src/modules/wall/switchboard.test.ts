import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { featureLabels, readConfig, switchKeys, type Features } from "../../config.js";
import { switchOfJob } from "../chores/chores.js";
import { settingsPage } from "../settings/page.js";
import { hubSettings, jarvisNames, seenOf, settingCategories } from "../settings/registry.js";
import { createJarvisSwitches, flippingOf, jarvisSwitchesKeptMs, jarvisSwitchesShape, mostJarvisSwitches, readJarvisSwitches, switchboardPage, switchCategories } from "./switchboard.js";

const allOn = Object.fromEntries(Object.keys(switchKeys).map((key) => [key, true])) as Features;
const byHand = { dealsAi: false, loginGuard: true, loginSessions: false };

test("the hub's group is every main switch, in the settings file's order, with its label and the chore that would flip it", () => {
  const page = switchboardPage({ ...allOn, morning: false }, byHand, null);
  assert.equal(page.kind, "switches");
  assert.equal(page.flipping, "on");
  const hub = page.groups[0];
  assert.equal(hub.id, "hub");
  assert.deepEqual(hub.rows.map((row) => row.key), Object.values(switchKeys));
  assert.deepEqual(hub.rows.map((row) => row.label), (Object.keys(switchKeys) as (keyof Features)[]).map((feature) => featureLabels[feature]));
  assert.deepEqual(hub.rows.find((row) => row.key === "MORNING"), { key: "MORNING", label: "the morning", on: false, value: "off", flip: "switch-on-morning" });
  assert.deepEqual(hub.rows.find((row) => row.key === "TRAIN_ALERTS"), { key: "TRAIN_ALERTS", label: "train alerts", on: true, value: "on", flip: "switch-off-train-alerts" });
  for (const row of hub.rows) assert.deepEqual(switchOfJob(row.flip ?? ""), { key: row.key, on: !row.on }, row.key);
  const shut = switchboardPage({ ...allOn, sessions: false, talk: false, projector: false, spotify: false }, byHand, null).groups[0].rows;
  assert.deepEqual(shut.filter((row) => !row.on).map((row) => [row.key, row.flip]), [["SESSIONS", null], ["SPOTIFY", "switch-on-spotify"], ["TALK", null], ["PROJECTOR", null]], "no chore switches on what the phone can't, so none is offered");
});

test("with chores or switch flipping off, nothing has a chore, and the page says which", () => {
  for (const [features, flipping] of [[{ ...allOn, chores: false }, "chores-off"], [{ ...allOn, chores: false, switches: false }, "chores-off"], [{ ...allOn, switches: false }, "off"]] as const) {
    const page = switchboardPage(features, byHand, null);
    assert.equal(page.flipping, flipping);
    assert.equal(flippingOf(features), flipping);
    assert.deepEqual(page.groups.flatMap((group) => group.rows).filter((row) => row.flip !== null), [], flipping);
  }
});

test("the AI deal checks, the login guard and a login per device are shown, but are never flipped by a chore", () => {
  const hand = switchboardPage(allOn, { dealsAi: true, loginGuard: false, loginSessions: true }, null).groups[1];
  assert.deepEqual(hand, {
    id: "hand",
    rows: [
      { key: "DEALS_AI", label: "AI deal checks", on: true, value: "on", flip: null },
      { key: "LOGIN_GUARD", label: "login guard", on: false, value: "off", flip: null },
      { key: "LOGIN_SESSIONS", label: "a login per device", on: true, value: "on", flip: null },
    ],
  });
  assert.equal(switchboardPage(allOn, byHand, null).groups[1].rows[2].on, false);
  assert.equal(switchOfJob("switch-off-login-sessions"), null, "no chore names it");
});

test("Jarvis's group is what he last told the hub, in his order, and never has a chore", () => {
  const told = createJarvisSwitches();
  assert.deepEqual(told.tell({ switches: { JARVIS_HUB_TOOLS: "on", JARVIS_VOICE: "kokoro", JARVIS_LOCKDOWN: "off" } }, 1_000), { count: 3, on: 2, changed: true });
  const page = switchboardPage(allOn, byHand, told.view(4_000));
  assert.deepEqual(page.groups[2], {
    id: "jarvis",
    rows: [
      { key: "JARVIS_HUB_TOOLS", label: "reading the hub", on: true, value: "on", flip: null },
      { key: "JARVIS_VOICE", label: "his voice", on: true, value: "kokoro", flip: null },
      { key: "JARVIS_LOCKDOWN", label: "lockdown by voice", on: false, value: "off", flip: null },
    ],
  });
  assert.equal(page.jarvisAgeMs, 3_000);
  assert.deepEqual(switchboardPage(allOn, byHand, null).groups[2], { id: "jarvis", rows: [] });
  assert.equal(switchboardPage(allOn, byHand, null).jarvisAgeMs, null);
});

test("what Jarvis tells the hub is kept for a while, says when it changed, and is forgotten after the kept time", () => {
  const told = createJarvisSwitches();
  assert.equal(told.view(0), null);
  told.tell({ switches: { JARVIS_WALL: "on" } }, 0);
  assert.deepEqual(told.tell({ switches: { JARVIS_WALL: "on" } }, 10), { count: 1, on: 1, changed: false });
  assert.deepEqual(told.tell({ switches: { JARVIS_WALL: "off" } }, 20), { count: 1, on: 0, changed: true });
  assert.deepEqual(told.view(20 + jarvisSwitchesKeptMs)?.switches, [["JARVIS_WALL", "off"]]);
  assert.equal(told.view(21 + jarvisSwitchesKeptMs), null);
});

test("only JARVIS_ names with a lower-case word each are taken, and a refusal keeps what was there", () => {
  const told = createJarvisSwitches();
  told.tell({ switches: { JARVIS_WALL: "on" } }, 0);
  const many = Object.fromEntries(Array.from({ length: mostJarvisSwitches + 1 }, (_, i) => [`JARVIS_S${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`, "on"]));
  for (const body of [
    null,
    [],
    "switches",
    { switches: [] },
    { switches: { JARVIS_WALL: "on" }, more: 1 },
    { switches: { API_TOKEN: "on" } },
    { switches: { jarvis_wall: "on" } },
    { switches: { JARVIS_W: "on" } },
    { switches: { JARVIS_WALL: "On" } },
    { switches: { JARVIS_WALL: "a persona text" } },
    { switches: { JARVIS_WALL: "sk-ant-12345" } },
    { switches: { JARVIS_WALL: 1 } },
    { switches: { JARVIS_WALL: true } },
    { switches: { JARVIS_LENGTH_CAP: "150000" } },
    { switches: many },
  ]) {
    assert.equal(readJarvisSwitches(body), null, JSON.stringify(body));
    assert.deepEqual(told.tell(body, 5), { refused: jarvisSwitchesShape });
  }
  assert.deepEqual(told.view(5)?.switches, [["JARVIS_WALL", "on"]]);
  assert.equal(readJarvisSwitches({ switches: Object.fromEntries(Object.entries(many).slice(0, mostJarvisSwitches)) })?.length, mostJarvisSwitches);
  assert.deepEqual(readJarvisSwitches({ switches: {} }), []);
  const listed = new Set(readFileSync(new URL("../../../../jarvis/src/switches.ts", import.meta.url), "utf8").match(/^\s+JARVIS_[A-Z_]+(?=:)/gm)?.map((one) => one.trim()));
  assert.ok(listed.size > 50, `${listed.size} switches found in Jarvis's own list`);
  assert.ok(listed.size + 20 <= mostJarvisSwitches, `Jarvis sends up to ${listed.size} switches, so ${mostJarvisSwitches} leaves too little room`);
});

test("without the settings list the page is the three groups it always was, with no categories, and the list only adds them", () => {
  const told = { switches: [["JARVIS_VOICE", "kokoro"]] as [string, string][], ageMs: 5 };
  const features = { ...allOn, reminders: false };
  const page = switchboardPage(features, byHand, told);
  assert.deepEqual(Object.keys(page), ["kind", "flipping", "groups", "jarvisAgeMs"]);
  assert.equal(JSON.stringify(switchboardPage(features, byHand, told, undefined)), JSON.stringify(page));
  const { categories, ...rest } = switchboardPage(features, byHand, told, settingsPage(seenOf({}, {}), features, told));
  assert.equal(categories?.length, settingCategories.length);
  assert.equal(JSON.stringify(rest), JSON.stringify(page), "everything but the categories is byte for byte the same");
});

test("the wall is told the phone's Apply is on only with SETTINGS_FLIP on, switch flipping on and the list sent, and nothing else changes with it off", () => {
  const settings = settingsPage(seenOf({}, {}), allOn, null);
  const off = switchboardPage(allOn, byHand, null, settings);
  assert.equal(JSON.stringify(switchboardPage(allOn, byHand, null, settings, false)), JSON.stringify(off), "byte for byte the same with it off");
  assert.equal("phone" in off, false);
  const { phone, ...rest } = switchboardPage(allOn, byHand, null, settings, true);
  assert.deepEqual([phone, JSON.stringify(rest)], [true, JSON.stringify(off)]);
  assert.equal("phone" in switchboardPage(allOn, byHand, null, undefined, true), false, "not without the list, as in guest mode");
  assert.equal("phone" in switchboardPage({ ...allOn, switches: false }, byHand, null, settings, true), false, "not while switch flipping is off");
});

test("Jarvis's switches on the wall have the phone's plain names, and every one fits the wall's 40 letters", () => {
  for (const [key, name] of Object.entries(jarvisNames)) {
    assert.ok(name.length <= 40, key);
    assert.equal(switchboardPage(allOn, byHand, { switches: [[key, "on"]], ageMs: 0 }).groups[2].rows[0].label, name);
  }
  assert.equal(switchboardPage(allOn, byHand, { switches: [["JARVIS_SOMETHING_NEW", "on"]], ageMs: 0 }).groups[2].rows[0].label, "something new");
});

test("with the settings list the page has every hub switch by category: its key, its plain name and whether the list counts it as on", () => {
  const seen = seenOf({ REMINDERS_LATER: "on", MORNING: "off", FORECAST_SOURCE: "metoffice", WALL_GLOW: "blinding", TRAMS: "a-secret-typed-on-the-wrong-line" }, { REMINDERS_LATER: "on", MORNING: "off", WALL_GLOW: "off" });
  const settings = settingsPage(seen, allOn, null);
  const categories = switchboardPage(allOn, byHand, null, settings).categories ?? [];
  assert.deepEqual(categories.map((category) => [category.id, category.name]), settingCategories.map((category) => [category.id, category.name]));
  assert.deepEqual(categories.flatMap((category) => category.rows.map((row) => row.key)).sort(), hubSettings.map((entry) => entry.key).sort());
  for (const category of categories) {
    assert.deepEqual(Object.keys(category), ["id", "name", "rows"]);
    for (const row of category.rows) assert.deepEqual(Object.keys(row), ["key", "name", "on"], row.key);
  }
  assert.deepEqual(categories.flatMap((category) => category.rows.map((row) => [row.key, row.name, row.on])), settings.hub.groups.flatMap((group) => group.rows.map((row) => [row.key, row.name, row.on])), "on is the settings list's own, so the wall and the phone's Switches page count the same");
  const onOf = (key: string) => categories.flatMap((category) => category.rows).find((row) => row.key === key)?.on;
  assert.deepEqual(["REMINDERS_LATER", "MORNING", "ROADMAP"].map(onOf), [true, false, false], "a line that says on, one that says off, and no line");
  assert.deepEqual(["FORECAST_SOURCE", "WALL_GLOW", "TRAMS", "FIND_PHONE_RING", "WALL_SPEAKING"].map(onOf), [true, false, false, false, false], "a line with one of the setting's own words counts as on; a line with anything else, a default that's a word, and nothing at all don't");
  const sent = JSON.stringify(categories);
  for (const never of ["metoffice", "blinding", "secret", "once", "unset"]) assert.equal(sent.includes(never), false, never);
});

test("only the picked fields reach the wall, whatever else the settings list holds", () => {
  const settings = settingsPage(seenOf({ REMINDERS_LATER: "on" }, {}), allOn, null);
  const planted = { ...settings, hub: { ...settings.hub, groups: settings.hub.groups.map((group) => ({ ...group, about: "planted-about", phone: "planted-rule", rows: group.rows.map((row) => ({ ...row, value: "planted-value", flip: "planted-chore", say: "planted-say", warning: "planted-warning", phone: "planted-rule" })) })) } };
  const page = switchboardPage(allOn, byHand, null, planted);
  assert.equal(JSON.stringify(page).includes("planted"), false, "a value, a chore, a warning, a category's blurb or a field added later never rides along");
  assert.deepEqual(page.categories, switchCategories(settings));
  assert.equal(JSON.stringify(switchCategories(planted)).includes("planted"), false);
});

test("the main switches and the three by hand read the same in the categories as in the hub's own groups, since both come from one reading of the settings", () => {
  const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "on", CHORES: "on", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "on", LOGIN_SESSIONS: "on", PROJECTOR: "off", EVENTS: "on", MORNING: "off", SWITCHES: "on", NTFY_TOPIC: "test-topic", SETTINGS: "on" };
  const config = readConfig(fewest);
  assert.ok(config.settings !== undefined);
  const page = switchboardPage(config.features, { dealsAi: config.deals.ai, loginGuard: config.login.guard, loginSessions: config.login.sessions === true }, null, settingsPage(config.settings.seen, config.features, null));
  const dots = new Map((page.categories ?? []).flatMap((category) => category.rows.map((row) => [row.key, row.on] as const)));
  const rows = [...page.groups[0].rows, ...page.groups[1].rows];
  assert.equal(rows.length, Object.keys(switchKeys).length + 3);
  assert.deepEqual(rows.map((row) => [row.key, dots.get(row.key)]), rows.map((row) => [row.key, row.on]));
  assert.deepEqual(rows.filter((row) => row.on).map((row) => row.key), ["CHORES", "SWITCHES", "LOGIN_GUARD", "LOGIN_SESSIONS"]);
});
