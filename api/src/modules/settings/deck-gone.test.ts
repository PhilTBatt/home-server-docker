import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { builtInHub } from "../../built-in.js";
import { checkSettings, hubSettingsFine } from "../../check-settings.js";
import { readConfig, switchKeys } from "../../config.js";
import { notSwitches, settingNames, startProblems } from "./check.js";
import { hubSettings } from "./registry.js";

const src = join(import.meta.dirname, "..", "..", "..", "src");
const gone = ["DECK", "DECK_KEYS"];
const wallToken = "test-wall-token-0123456789abcdef0123";
const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])) };
const withWall = { ...fewest, WALL_TOKEN: wallToken };
const leftovers = ["on", "off", "", "maybe", "\"on\"", " on ", "ON", "0", "15", "99", "on # yes", "sk-not-a-key"];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? sources(join(dir, one.name)) : one.name.endsWith(".ts") && !one.name.endsWith(".test.ts") ? [join(dir, one.name)] : []));
}

test("lines left for the old Stream Deck counter's settings, whatever they say, never stop a start, change nothing and are said nothing about", () => {
  for (const [what, base] of Object.entries({ fewest, "with the wall": withWall })) {
    const config = readConfig(base);
    for (const left of leftovers) {
      const env = { ...base, DECK: left, DECK_KEYS: left };
      assert.deepEqual(readConfig(env), config, `${what}: ${left}`);
      assert.deepEqual(checkSettings(env), { ok: true, line: hubSettingsFine }, `${what}: ${left}`);
      assert.deepEqual(startProblems(env), [], `${what}: ${left}`);
    }
    assert.deepEqual(readConfig({ ...base, DECK: "on", DECK_KEYS: "99" }), config, what);
  }
});

test("the old settings are on no list, so no page offers them and no chore writes them, and nothing in the hub reads them", () => {
  for (const name of gone) {
    assert.deepEqual([settingNames.has(name), hubSettings.some((entry) => entry.key === name), notSwitches.includes(name), (builtInHub as readonly string[]).includes(name)], [false, false, false, false], name);
    assert.deepEqual(sources(src).filter((file) => new RegExp(`\\b${name}\\b`).test(readFileSync(file, "utf8"))).map((file) => file.slice(src.length + 1)), [], name);
  }
});

test("the hub starts with the lines still there, its features don't say deck, and the counter's routes aren't there for anyone", async () => {
  const app = await buildApp({ logger: false, config: readConfig({ ...withWall, DECK: "on", DECK_KEYS: "15" }) });
  await app.ready();
  const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
  assert.equal("deck" in (await app.inject({ url: "/system/features", headers: hub })).json(), false);
  for (const [method, url] of [["GET", "/deck"], ["POST", "/deck/press"]] as const) {
    const payload = method === "POST" ? { button: "back" } : undefined;
    assert.equal(app.hasRoute({ method, url }), false, `${method} ${url}`);
    assert.equal((await app.inject({ method, url, headers: hub, payload })).statusCode, 404, `${method} ${url}`);
    for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, {}]) assert.equal((await app.inject({ method, url, payload, ...auth })).statusCode, 401, `${method} ${url}`);
  }
  await app.close();
});
