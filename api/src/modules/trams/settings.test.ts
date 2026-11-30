import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "../../config.js";
import { defaultChangeMinutes, defaultKeyHeader, defaultTramsUrl, readStop, readTowards, readTrams, safeTramsUrl, validKeyHeader } from "./settings.js";

const fewest = { API_TOKEN: "test-token", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const key = "0123456789abcdef0123456789abcdef";
const on = { ...fewest, TRAMS: "on", TFGM_KEY: key, TRAMS_FROM: "Example Square", TRAMS_TO: "Example Quay" };

test("trams are off by default: the config has no trams at all, and nothing else about them is read, even when it's wrong", () => {
  assert.ok(!("trams" in readConfig(fewest)));
  assert.ok(!("trams" in readConfig({ ...fewest, TRAMS: "off", TFGM_KEY: "has spaces", TRAMS_URL: "http://example.com", TRAMS_FROM: "<bad>", TRAMS_CHANGE_MINUTES: "99" })));
});

test("TRAMS=on needs the key and both stops, and gives TfGM's address, the key header, the way home the other way round and 8 minutes to change unless set", () => {
  assert.throws(() => readConfig({ ...fewest, TRAMS: "on" }), { message: "Missing settings in api/.env: TFGM_KEY, TRAMS_FROM, TRAMS_TO" });
  assert.deepEqual(readConfig(on).trams, { key, url: defaultTramsUrl, header: defaultKeyHeader, out: { from: "Example Square", to: "Example Quay", towards: ["Example Quay"] }, home: { from: "Example Quay", to: "Example Square", towards: ["Example Square"] }, change: 8 });
  assert.deepEqual([defaultTramsUrl, defaultKeyHeader, defaultChangeMinutes], ["https://api.tfgm.com/odata/Metrolinks", "Ocp-Apim-Subscription-Key", 8]);
});

test("each part can be set: the address, the header, the destinations that reach each stop, the way home's stops and the change minutes", () => {
  const set = readConfig({ ...on, TRAMS_URL: "https://api.tfgm.com/odata/Metrolinks/", TRAMS_KEY_HEADER: "Made-Up-Key", TRAMS_TOWARDS: "Example Quay,Far End", TRAMS_HOME_FROM: "Other Stop", TRAMS_HOME_TO: "Example Square", TRAMS_HOME_TOWARDS: "Example Square, Top End", TRAMS_CHANGE_MINUTES: "12" }).trams;
  assert.deepEqual(set, { key, url: "https://api.tfgm.com/odata/Metrolinks", header: "Made-Up-Key", out: { from: "Example Square", to: "Example Quay", towards: ["Example Quay", "Far End"] }, home: { from: "Other Stop", to: "Example Square", towards: ["Example Square", "Top End"] }, change: 12 });
});

test("TRAMS_URL must be https on tfgm.com with no user, port, query or hash", () => {
  assert.equal(safeTramsUrl("https://api.tfgm.com/odata/Metrolinks"), "https://api.tfgm.com/odata/Metrolinks");
  assert.equal(safeTramsUrl("https://tfgm.com/x"), "https://tfgm.com/x");
  for (const bad of ["http://api.tfgm.com/odata/Metrolinks", "https://api.tfgm.com.example.com/odata", "https://eviltfgm.com/odata", "https://evil-tfgm.com/odata", "https://tfgm.com.evil/odata", "https://user:pass@api.tfgm.com/odata", "https://api.tfgm.com:8443/odata", "https://api.tfgm.com/odata?$filter=x", "https://api.tfgm.com/odata#x", "https://api.tfgm.com/{x}", "https://api.tfgm.com/a b", `https://api.tfgm.com/${"a".repeat(300)}`, "ftp://api.tfgm.com/x", ""]) assert.equal(safeTramsUrl(bad), null, bad);
});

test("the settings are refused in fixed words that never show the value", () => {
  const cases: [Record<string, string>, string][] = [
    [{ TRAMS: "yes" }, "Settings in api/.env that must be on or off: TRAMS"],
    [{ TFGM_KEY: "has a space" }, "Settings in api/.env with a value that isn't allowed: TFGM_KEY (the key from developer.tfgm.com: printable characters with no spaces)"],
    [{ TRAMS_URL: "https://example.com/odata/Metrolinks" }, "Settings in api/.env with a value that isn't allowed: TRAMS_URL (an https address on tfgm.com with no user, port, ?, # or {} part, like https://api.tfgm.com/odata/Metrolinks)"],
    [{ TRAMS_KEY_HEADER: "Host" }, "Settings in api/.env with a value that isn't allowed: TRAMS_KEY_HEADER (a header name of letters, digits and dashes, like Ocp-Apim-Subscription-Key)"],
    [{ TRAMS_FROM: "Stop<script>" }, "Settings in api/.env with a value that isn't allowed: TRAMS_FROM (a stop's name as TfGM writes it, up to 40 letters, digits, spaces and ' & . ( ) -)"],
    [{ TRAMS_TO: "example square" }, "Settings in api/.env with a value that isn't allowed: TRAMS_TO (a different stop from TRAMS_FROM)"],
    [{ TRAMS_TOWARDS: "A,a" }, "Settings in api/.env with a value that isn't allowed: TRAMS_TOWARDS (up to 5 different tram destinations, each as TfGM writes it, with commas between)"],
    [{ TRAMS_HOME_TO: "Example Quay" }, "Settings in api/.env with a value that isn't allowed: TRAMS_HOME_TO (a different stop from TRAMS_HOME_FROM)"],
    [{ TRAMS_CHANGE_MINUTES: "0" }, "Settings in api/.env with a value that isn't allowed: TRAMS_CHANGE_MINUTES (the minutes from the train to the tram, a whole number from 1 to 30, like 8)"],
    [{ TRAMS_CHANGE_MINUTES: "31" }, "Settings in api/.env with a value that isn't allowed: TRAMS_CHANGE_MINUTES (the minutes from the train to the tram, a whole number from 1 to 30, like 8)"],
  ];
  for (const [change, message] of cases) {
    assert.throws(() => readConfig({ ...on, ...change }), (error: Error) => error.message === message && !error.message.includes(key), message);
  }
});

test("the stop, destination and header checks", () => {
  assert.equal(readStop("  St. Example's (East) & Co-op "), "St. Example's (East) & Co-op");
  for (const bad of ["", " ", "-Lead", "a\nb", "x".repeat(41), "Café"]) assert.equal(readStop(bad), null, bad);
  assert.deepEqual(readTowards("A, B"), ["A", "B"]);
  assert.equal(readTowards("A,B,C,D,E,F"), null);
  assert.equal(readTowards("A,"), null);
  for (const good of ["Ocp-Apim-Subscription-Key", "X-Api-Key", "apikey"]) assert.equal(validKeyHeader(good), true, good);
  for (const bad of ["host", "Cookie", "Content-Length", "Transfer-Encoding", "x y", "-x", "x:y", "", "a".repeat(65)]) assert.equal(validKeyHeader(bad), false, bad);
});

test("TRAMS doesn't join the hub's own switch list, so a switch chore never flips it", () => {
  assert.deepEqual(Object.keys(readConfig(on).features), Object.keys(readConfig(fewest).features));
  assert.deepEqual(readTrams({}).settings, null);
});
