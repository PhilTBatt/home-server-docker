import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { readConfig } from "../../config.js";
import { openXblLimitPerHour } from "../xbox/settings.js";
import { connectionList, limitPers, metOfficeLimitPerDay, planesLimitPerDay } from "./list.js";
import { hostMatches, isOutside } from "./status.js";

const sourceFolder = new URL("../../../src/", import.meta.url).pathname;
const off = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "test-qbit-key", JELLYFIN_API_KEY: "test-jellyfin-key", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", LOGIN_GUARD: "off" };

function sources(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return sources(path);
    return name.endsWith(".ts") && !name.endsWith(".test.ts") && !name.includes("stand-in") ? [path] : [];
  });
}

test("each connection is one entry with a short id, a name, its hosts, the switches it's behind and its limit, and no two share an id or a host", () => {
  const ids = connectionList.map((one) => one.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const one of connectionList) {
    assert.match(one.id, /^[a-z][a-z0-9]{1,19}$/, one.id);
    assert.ok(one.name.length > 0 && one.name.length <= 40, one.id);
    assert.ok(one.hosts.length > 0, one.id);
    for (const host of one.hosts) assert.match(host, /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/, host);
    assert.ok(one.switches.length > 0, one.id);
    for (const name of one.switches) assert.match(name, /^[A-Z][A-Z0-9_]+$/, name);
    if (one.limit !== undefined) assert.ok(Number.isInteger(one.limit.most) && one.limit.most > 0 && limitPers.includes(one.limit.per), one.id);
    for (const word of one.expiry ?? []) assert.match(word, /^[a-z][a-z -]{2,19}$/, word);
  }
  for (const [i, one] of connectionList.entries()) for (const other of connectionList.slice(i + 1)) for (const host of one.hosts) for (const theirs of other.hosts) assert.ok(!hostMatches(host, theirs) && !hostMatches(theirs, host), `${one.id} and ${other.id} overlap`);
});

test("every switch or setting a connection names is one api/.env reads", () => {
  const config = [join(sourceFolder, "config.ts"), ...sources(join(sourceFolder, "modules")).filter((path) => path.endsWith("/settings.ts"))].map((path) => readFileSync(path, "utf8")).join("\n");
  for (const one of connectionList) for (const name of one.switches) assert.ok(config.includes(`"${name}"`), `${one.id}: ${name}`);
});

test("the trams, football and YouTube each have their own line, and the YouTube API's calls count under Google's", () => {
  assert.deepEqual(["tfgm", "football", "youtube"].map((id) => connectionList.find((one) => one.id === id)?.hosts), [["tfgm.com"], ["football-data.org"], ["ytimg.com", "youtube.com"]]);
  assert.ok(connectionList.find((one) => one.id === "google")?.switches.includes("LIBRARY_YOUTUBE"));
  assert.ok(connectionList.find((one) => one.id === "google")?.switches.includes("LIBRARY_YOUTUBE_SUBS"));
  assert.ok(connectionList.find((one) => one.id === "google")?.switches.includes("DELIVERIES"), "deliveries read Gmail's subjects through the same connection");
  assert.equal(connectionList.filter((one) => one.id === "hotukdeals").length, 1);
});

test("the space station's file is there with the wall's night sky, on NASA's own host and nothing wider", () => {
  const nasa = connectionList.find((one) => one.id === "nasa");
  assert.deepEqual(nasa?.hosts, ["nasa-public-data.s3.amazonaws.com"]);
  const place = { FORECAST_LATITUDE: "10.00", FORECAST_LONGITUDE: "20.00" };
  assert.equal(nasa?.on(readConfig({ ...off, ...place, WALL: "on", WALL_TOKEN: "made-up-wall-token-0123456789abcdef0123" })), true);
  assert.equal(nasa?.on(readConfig({ ...off, ...place })), false);
});

test("the limits are OpenXBL's 150 an hour, the Met Office's 360 a day and adsb.lol's 500 a day", () => {
  assert.deepEqual(connectionList.find((one) => one.id === "xbox")?.limit, { most: openXblLimitPerHour, per: "hour" });
  assert.equal(openXblLimitPerHour, 150);
  assert.deepEqual(connectionList.find((one) => one.id === "metoffice")?.limit, { most: metOfficeLimitPerDay, per: "day" });
  assert.equal(metOfficeLimitPerDay, 360);
  assert.deepEqual(connectionList.find((one) => one.id === "planes")?.limit, { most: planesLimitPerDay, per: "day" });
  assert.equal(planesLimitPerDay, 500, "adsb.lol's 500 reads a day without a key; the hub keeps itself to 450");
});

test("with every switch off and nothing set, every connection says it's off; each one's own switch or setting turns it on", () => {
  const config = readConfig(off);
  assert.deepEqual(connectionList.filter((one) => one.on(config)).map((one) => one.id), []);
  const on = (more: Record<string, string>) => connectionList.filter((one) => one.on(readConfig({ ...off, ...more }))).map((one) => one.id);
  assert.deepEqual(on({ HEALTHCHECK_URL: "https://hc-ping.com/not-a-real-check" }), ["healthchecks"]);
  assert.deepEqual(on({ NTFY_TOPIC: "made-up-topic" }), ["ntfy"]);
  assert.deepEqual(on({ CATCH_UP_REPOS: "alpha/one" }), ["github"]);
  assert.deepEqual(on({ CHORES: "on", UPDATE_WATCH: "on" }), ["dockerhub", "ghcr"]);
  assert.deepEqual(on({ FORECAST_LATITUDE: "51.50", FORECAST_LONGITUDE: "-0.12" }), ["openmeteo"]);
  assert.deepEqual(on({ PLANES: "on", FORECAST_LATITUDE: "10.00", FORECAST_LONGITUDE: "20.00" }), ["openmeteo", "planes"], "the planes need home's place, which is all the forecast needs");
  assert.deepEqual(on({ RAIL_DATA_KEY: "made-up-key", TRAINS_FROM: "AAA", TRAINS_TO: "BBB", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/made-up-board" }), ["trains"]);
  assert.deepEqual(on({ BINS_HOUSE: "1", BINS_STREET: "Made Up Road", BINS_POSTCODE: "ZZ9 9ZZ" }), ["bins"]);
});

const citations = ["modules/pc/check.ts", "modules/pc/power.ts", "modules/pc/boot.ts", "modules/circuits/ratings.ts", "modules/deals/ideas.ts"];

test("the PC studio's checker and power figures and the circuit studio's ratings only cite makers' pages, and the ideas on the Deals page shops' prices: no code in them asks anything outside", () => {
  for (const path of citations) assert.doesNotMatch(readFileSync(join(sourceFolder, path), "utf8"), /\b(fetch|request|http\.|https\.|cappedJson|cappedText|import\(|from "node:)/, path);
});

test("every outside address written in the API's code belongs to a listed connection, so a new one can't be missed", () => {
  const found = new Map<string, string>();
  for (const path of sources(sourceFolder)) {
    if (citations.includes(path.slice(sourceFolder.length))) continue;
    const text = readFileSync(path, "utf8");
    for (const match of text.matchAll(/https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/g)) found.set(match[1], path.slice(sourceFolder.length));
  }
  const missed = [...found.entries()].filter(([host]) => isOutside(host) && !/(?:^|\.)example\.(?:org|com|net)$|^(?:www\.)?w3\.org$/.test(host) && !connectionList.some((one) => one.hosts.some((listed) => hostMatches(host, listed))));
  assert.deepEqual(missed.map(([host]) => host).sort(), ["calendar.google.com", "github.com", "mail.google.com", "wiki.bambulab.com", "www.realtimetrains.co.uk"], "calendar.google.com and mail.google.com are only links the phone opens from an email, never asked, github.com is only the release notes' links the image watcher shows, wiki.bambulab.com only the page a printer fault links to and www.realtimetrains.co.uk only the train pages share my train links to, never asked; for anything else add a line to connectionList in api/src/modules/connections/list.ts");
});
