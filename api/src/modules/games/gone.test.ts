import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { builtInHub } from "../../built-in.js";
import { checkSettings, hubSettingsFine } from "../../check-settings.js";
import { readConfig, switchKeys } from "../../config.js";
import { notSwitches, settingNames, startProblems } from "../settings/check.js";
import { hubSettings } from "../settings/registry.js";

const src = join(import.meta.dirname, "..", "..", "..", "src");
const gone = "WALL_GAMES";
const wallToken = "test-wall-token-0123456789abcdef0123";
const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])) };
const withWall = { ...fewest, WALL_TOKEN: wallToken };
const leftovers = ["on", "off", "", "maybe", "\"on\"", "'off'", " on ", "ON", "0", "on # yes", "sk-not-a-key"];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? sources(join(dir, one.name)) : one.name.endsWith(".ts") && !one.name.endsWith(".test.ts") ? [join(dir, one.name)] : []));
}

test("a line left for the wall game's old setting, whatever it says, never stops a start, changes nothing and is said nothing about, with the wall there or not", () => {
  for (const [what, base] of Object.entries({ fewest, "with the wall": withWall })) {
    const config = readConfig(base);
    for (const left of leftovers) {
      assert.deepEqual(readConfig({ ...base, [gone]: left }), config, `${what}: ${left}`);
      assert.deepEqual(checkSettings({ ...base, [gone]: left }), { ok: true, line: hubSettingsFine }, `${what}: ${left}`);
      assert.deepEqual(startProblems({ ...base, [gone]: left }), [], `${what}: ${left}`);
    }
  }
});

test("the old setting is on no list, so no page offers it and no chore writes it, and nothing in the hub reads it", () => {
  assert.equal(settingNames.has(gone), false);
  assert.deepEqual([hubSettings.some((entry) => entry.key === gone), notSwitches.includes(gone), (builtInHub as readonly string[]).includes(gone)], [false, false, false]);
  const named = sources(src).filter((file) => new RegExp(`\\b${gone}\\b`).test(readFileSync(file, "utf8"))).map((file) => file.slice(src.length + 1));
  assert.deepEqual(named, []);
});

test("the hub starts with the line still there, the wall's picture says nothing of games, and the game's old routes aren't there for anyone", async () => {
  const app = await buildApp({ logger: false, config: readConfig({ ...withWall, [gone]: "on" }) });
  await app.ready();
  const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
  const wall = { authorization: `Bearer ${wallToken}` };
  const picture = await app.inject({ method: "GET", url: "/wall", headers: wall });
  assert.equal(picture.statusCode, 200);
  assert.equal("games" in picture.json(), false);
  const old: [string, string][] = [["POST", "/games/pong"], ["GET", "/games/pong"], ["DELETE", "/games/pong"], ["POST", "/games/pong/join"], ["GET", "/games/pong/me"], ["POST", "/games/pong/aim"], ["POST", "/games/pong/leave"], ["GET", "/wall/pong"]];
  const routes = app.printRoutes({ commonPrefix: false });
  assert.doesNotMatch(routes, /pong/);
  for (const [method, url] of old) {
    assert.equal((await app.inject({ method: method as never, url, headers: hub })).statusCode, 404, `${method} ${url}`);
    assert.equal((await app.inject({ method: method as never, url, cookies: { game_seat: "a".repeat(64) } })).statusCode, 401, `${method} ${url} with only an old seat`);
  }
  assert.equal((await app.inject({ method: "GET", url: "/wall/pong", headers: wall })).statusCode, 401, "the wall's token opens only the wall's own reads");
  await app.close();
});
