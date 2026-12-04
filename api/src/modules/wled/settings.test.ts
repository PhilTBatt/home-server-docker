import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig, switchKeys } from "../../config.js";
import { readWledUrl } from "./settings.js";

const quiet: Record<string, string | undefined> = {
  API_TOKEN: "test-token-0123456789abcdef0123456789",
  QBIT_API_KEY: "test-qbit-key",
  JELLYFIN_API_KEY: "test-jellyfin-key",
  LOGIN_GUARD: "off",
  ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])),
};

test("WLED is left out unless on, and WLED_URL isn't read while it's off", () => {
  const plain = readConfig(quiet);
  assert.ok(!("wled" in plain), "left out, the config is as it was");
  assert.ok(!("wled" in readConfig({ ...quiet, WLED: "off", WLED_URL: "nonsense" })));
  assert.deepEqual(readConfig({ ...quiet, WLED: "on", WLED_URL: "http://192.168.1.40/" }).wled, { url: "http://192.168.1.40" });
  assert.equal(Object.keys(readConfig({ ...quiet, WLED: "on", WLED_URL: "http://192.168.1.40" }).features).length, Object.keys(plain.features).length, "not a switch chore");
});

test("WLED and WLED_URL are refused in the usual words", () => {
  assert.throws(() => readConfig({ ...quiet, WLED: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: WLED (off or on)" });
  assert.throws(() => readConfig({ ...quiet, WLED: "on" }), { message: "Missing settings in api/.env: WLED_URL" });
  for (const bad of ["https://192.168.1.40", "http://203.0.113.9", "http://wled.home"]) {
    assert.throws(() => readConfig({ ...quiet, WLED: "on", WLED_URL: bad }), { message: "Settings in api/.env with a value that isn't allowed: WLED_URL (the WLED controller's own address on your home network, http with an IPv4 address in 10.x, 172.16.x to 172.31.x or 192.168.x and an optional port, like http://192.168.1.40)" }, bad);
  }
});

test("WLED_URL is checked as typed: four dotted numbers, a port from 1 to 65535, never a network or broadcast address", () => {
  for (const bad of ["http://192.168.1", "http://3232235777", "http://0xC0A80101", "http://0300.0250.1.1", "http://192.168.01.40", "http://192.168.1.40.", "http://192.168.1%2e40", "http://192.168.1.40:0", "http://192.168.1.40:65536", "http://192.168.1.40:", "http://192.168.1.0", "http://192.168.1.255", "http://10.0.0.0", "http://172.31.255.255", "http://192.168.1.40/json", "http://192.168.1.40//", "http://[::1]"]) {
    assert.equal(readWledUrl(bad), null, bad);
  }
  assert.equal(readWledUrl("http://192.168.1.40"), "http://192.168.1.40");
  assert.equal(readWledUrl("http://192.168.1.40/"), "http://192.168.1.40");
  assert.equal(readWledUrl("http://10.1.2.3:8080"), "http://10.1.2.3:8080");
  assert.equal(readWledUrl("http://172.16.0.9:80"), "http://172.16.0.9");
  assert.equal(readWledUrl("http://192.168.1.40:1"), "http://192.168.1.40:1");
  assert.equal(readWledUrl("http://192.168.1.40:65535"), "http://192.168.1.40:65535");
});
