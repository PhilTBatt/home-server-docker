import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { readConfig, switchKeys } from "../../config.js";
import { readLabStandin } from "./settings.js";
import { readSearches } from "../deals/searches.js";
import { readList } from "../expiry/list.js";

const quiet: Record<string, string | undefined> = {
  API_TOKEN: "test-token-0123456789abcdef0123456789",
  QBIT_API_KEY: "test-qbit-key",
  JELLYFIN_API_KEY: "test-jellyfin-key",
  LOGIN_GUARD: "off",
  ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])),
};

const refusedHere = "Settings in api/.env with a value that isn't allowed: LAB_STANDIN (only with LAB=on, on the lab and never on the real server)";
const refusedAddress = "Settings in api/.env with a value that isn't allowed: LAB_STANDIN (the lab stand-in's own address and nothing else, like http://lab-standin.invalid:8080)";

test("lab mode is left out unless LAB=on, and with it off the config is as it was", () => {
  const plain = readConfig(quiet);
  assert.ok(!("lab" in plain));
  assert.ok(!("lab" in readConfig({ ...quiet, LAB: "off" })));
  assert.deepEqual(readConfig({ ...quiet, LAB: "on", LAB_STANDIN: "http://lab-standin.invalid:8080" }).lab, { standin: "http://lab-standin.invalid:8080" });
  assert.equal(Object.keys(readConfig({ ...quiet, LAB: "on", LAB_STANDIN: "http://lab-standin.invalid:8080" }).features).length, Object.keys(plain.features).length);
});

test("LAB is never a switch chore, so nothing on the server can flip it", async () => {
  assert.ok(!Object.values(switchKeys).includes("LAB"));
  const runner = await readFile(new URL("../../../../host/runner.sh", import.meta.url), "utf8");
  assert.doesNotMatch(runner, /\bLAB\b/);
});

test("LAB_STANDIN is refused unless LAB=on, and LAB=on needs it", () => {
  assert.throws(() => readConfig({ ...quiet, LAB_STANDIN: "http://lab-standin.invalid:8080" }), { message: refusedHere });
  assert.throws(() => readConfig({ ...quiet, LAB: "off", LAB_STANDIN: "http://lab-standin.invalid:8080" }), { message: refusedHere });
  assert.throws(() => readConfig({ ...quiet, LAB: "on" }), { message: "Missing settings in api/.env: LAB_STANDIN" });
  assert.throws(() => readConfig({ ...quiet, LAB: "yes", LAB_STANDIN: "http://lab-standin.invalid:8080" }), { message: "Settings in api/.env with a value that isn't allowed: LAB (off or on), LAB_STANDIN (only with LAB=on, on the lab and never on the real server)" });
});

test("LAB_STANDIN takes the stand-in's internal name only", () => {
  for (const bad of ["https://lab-standin:8080", "http://lab-standin.example.com:8080", "http://lab-standin-2:8080", "http://evil.example/lab-standin", "http://user@lab-standin.invalid:8080", "http://lab-standin.invalid:8080/path", "http://lab-standin.invalid:8080//", "http://lab-standin.invalid:0", "http://lab-standin.invalid:65536", "http://lab-standin.invalid:08080", "http://lab-standin.invalid:", "http://LAB-STANDIN:8080", "http://192.168.1.40:8080", "http://lab-standin.invalid:8080?x=1", "http://lab-standin.invalid:8080#x", " http://lab-standin.invalid:8080"]) {
    assert.equal(readLabStandin(bad), null, bad);
    assert.throws(() => readConfig({ ...quiet, LAB: "on", LAB_STANDIN: bad }), { message: refusedAddress }, bad);
  }
  assert.equal(readLabStandin("http://lab-standin.invalid:8080"), "http://lab-standin.invalid:8080");
  assert.equal(readLabStandin("http://lab-standin.invalid:8080/"), "http://lab-standin.invalid:8080");
  assert.equal(readLabStandin("http://lab-standin.invalid"), "http://lab-standin.invalid");
  assert.equal(readLabStandin("http://lab-standin.invalid:80"), "http://lab-standin.invalid");
  assert.equal(readLabStandin("http://lab-standin.invalid:65535"), "http://lab-standin.invalid:65535");
});

test("the real host checks stay as they were with LAB on or off: the board must still be on raildata.org.uk", () => {
  const trains = { ...quiet, TRAINS: "on", RAIL_DATA_KEY: "test-rail-key", TRAINS_FROM: "AAA", TRAINS_TO: "BBB" };
  for (const lab of [{}, { LAB: "on", LAB_STANDIN: "http://lab-standin.invalid:8080" }]) {
    assert.throws(() => readConfig({ ...trains, ...lab, TRAINS_BOARD_URL: "https://lab-standin.invalid:8080/LDBWS/api/20220120/GetDepartureBoard" }), /TRAINS_BOARD_URL/);
    assert.throws(() => readConfig({ ...trains, ...lab, TRAINS_BOARD_URL: "http://lab-standin.invalid:8080/LDBWS/api/20220120/GetDepartureBoard" }), /TRAINS_BOARD_URL/);
    assert.equal(readConfig({ ...trains, ...lab, TRAINS_BOARD_URL: "https://api1.raildata.org.uk/example/LDBWS/api/20220120/GetDepartureBoard" }).trains.boardUrl, "https://api1.raildata.org.uk/example/LDBWS/api/20220120/GetDepartureBoard");
  }
});

test("the lab's own settings file is read whole by the API, with lab mode on and only made-up values", async () => {
  const text = await readFile(new URL("../../../../lab/api.env", import.meta.url), "utf8");
  const env: Record<string, string> = {};
  for (const line of text.split("\n")) {
    if (line === "" || line.startsWith("#")) continue;
    const at = line.indexOf("=");
    assert.ok(at > 0, line);
    env[line.slice(0, at)] = line.slice(at + 1);
  }
  assert.ok(!("API_TOKEN" in env), "the lab's token is made on the lab and never kept in the repo");
  const config = readConfig({ ...env, API_TOKEN: "test-token-0123456789abcdef0123456789" });
  assert.deepEqual(config.lab, { standin: "http://lab-standin.invalid:8080" });
  assert.equal(env.LAB, "on");
  for (const [name, value] of Object.entries(env)) {
    if (!/^https?:\/\//.test(value)) continue;
    const host = new URL(value).hostname;
    assert.ok(["lab-standin.invalid", "raildata.org.uk", "api1.raildata.org.uk", "hc-ping.com", "hub.home", "192.168.1.40"].includes(host), `${name} points at ${host}`);
  }
});

test("the lab's searches and expiry list are read by the real readers", async () => {
  const searches = readSearches(await readFile(new URL("../../../../lab/deals-searches.json", import.meta.url), "utf8"), ["ebay"]);
  assert.deepEqual(searches.searches.map((one) => [one.id, one.on]), [["lab", true]]);
  const items = readList(await readFile(new URL("../../../../lab/expiry-items.json", import.meta.url), "utf8"));
  assert.deepEqual(items.map((item) => item.name), ["Lab subscription", "Lab licence"]);
});
