import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { builtInHub } from "../../built-in.js";
import { checkSettings, hubSettingsFine } from "../../check-settings.js";
import { readConfig, switchKeys } from "../../config.js";
import { readBatch } from "../opens/opens.js";
import { notSwitches, settingNames, startProblems } from "./check.js";
import { hubSettings } from "./registry.js";

const src = join(import.meta.dirname, "..", "..", "..", "src");
const gone = "NFC";
const wallToken = "test-wall-token-0123456789abcdef0123";
const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])) };
const withWall = { ...fewest, WALL_TOKEN: wallToken };
const leftovers = ["on", "off", "", "maybe", "\"on\"", " on ", "ON", "0", "15", "99", "on # yes", "sk-not-a-key"];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? sources(join(dir, one.name)) : one.name.endsWith(".ts") && !one.name.endsWith(".test.ts") ? [join(dir, one.name)] : []));
}

test("a line left for the Tags card's old setting, whatever it says, never stops a start, changes nothing and is said nothing about", () => {
  for (const [what, base] of Object.entries({ fewest, "with the wall": withWall })) {
    const config = readConfig(base);
    for (const left of leftovers) {
      const env = { ...base, [gone]: left };
      assert.deepEqual(readConfig(env), config, `${what}: ${left}`);
      assert.deepEqual(checkSettings(env), { ok: true, line: hubSettingsFine }, `${what}: ${left}`);
      assert.deepEqual(startProblems(env), [], `${what}: ${left}`);
    }
  }
});

test("the old setting is on no list, so no page offers it and no chore writes it, and nothing in the hub reads it; the letters stay only as the way text is tidied", () => {
  assert.deepEqual([settingNames.has(gone), hubSettings.some((entry) => entry.key === gone), notSwitches.includes(gone), (builtInHub as readonly string[]).includes(gone)], [false, false, false, false]);
  assert.deepEqual(sources(src).filter((file) => /\bNFC\b/.test(readFileSync(file, "utf8").replaceAll('normalize("NFC")', ""))).map((file) => file.slice(src.length + 1)), []);
});

test("the hub starts with the line still there, its features don't say nfc, and the tags' route isn't there for anyone", async () => {
  const app = await buildApp({ logger: false, config: readConfig({ ...withWall, [gone]: "on" }) });
  await app.ready();
  const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
  assert.equal("nfc" in (await app.inject({ url: "/system/features", headers: hub })).json(), false);
  assert.equal(app.hasRoute({ method: "GET", url: "/nfc" }), false);
  assert.equal((await app.inject({ url: "/nfc", headers: hub })).statusCode, 404);
  for (const headers of [{ authorization: `Bearer ${wallToken}` }, {}]) assert.equal((await app.inject({ url: "/nfc", headers })).statusCode, 401);
  await app.close();
});

test("an app page still open from before can send its counts with the Tags card among them, and none are refused", () => {
  assert.deepEqual(readBatch({ opens: { home: 1, "again:nfc-card": 1 } }), { home: 1, "again:nfc-card": 1 });
});
