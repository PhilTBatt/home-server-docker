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
const gone = ["REACH_MAP", "REACH_TIME", "REACH_FROM", "REACH_WORK_PLACE"];
const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])) };
const withTrains = { ...fewest, TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on", TRAM_TIMETABLE: "on" };
const leftovers = ["on", "off", "", "maybe", "work", "\"on\"", "'off'", " on ", "8am", "on # yes", "sk-not-a-key"];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? sources(join(dir, one.name)) : one.name.endsWith(".ts") && !one.name.endsWith(".test.ts") ? [join(dir, one.name)] : []));
}

test("lines left for how far in an hour, whatever they say, never stop a start, change nothing and are said nothing about, with the train parts on or not", () => {
  for (const [what, base] of Object.entries({ fewest, "with the trains": withTrains })) {
    const config = readConfig(base);
    for (const left of leftovers) {
      for (const lines of [...gone.map((name) => ({ [name]: left })), Object.fromEntries(gone.map((name) => [name, left]))]) {
        const env = { ...base, ...lines };
        const says = `${what}: ${Object.keys(lines).join(" ")} ${left}`;
        assert.deepEqual(readConfig(env), config, says);
        assert.deepEqual(checkSettings(env), { ok: true, line: hubSettingsFine }, says);
        assert.deepEqual(startProblems(env), startProblems(base), says);
      }
    }
  }
  assert.equal(readConfig({ ...withTrains, REACH_MAP: "on" }).tramTimetable?.network, undefined, "the weekly tram file keeps no more than it did");
});

test("the old settings are on no list, so no page offers them and no chore writes them, and nothing in the hub reads them", () => {
  for (const name of gone) {
    assert.equal(settingNames.has(name), false, name);
    assert.deepEqual([hubSettings.some((entry) => entry.key === name), notSwitches.includes(name), (builtInHub as readonly string[]).includes(name)], [false, false, false], name);
  }
  const named = sources(src).filter((file) => gone.some((name) => new RegExp(`\\b${name}\\b`).test(readFileSync(file, "utf8")))).map((file) => file.slice(src.length + 1));
  assert.deepEqual(named, []);
});

test("the hub starts with the lines still there, and the old route and feature aren't there for anyone", async () => {
  const app = await buildApp({ logger: false, config: readConfig({ ...withTrains, REACH_MAP: "on", REACH_FROM: "work" }) });
  await app.ready();
  const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
  assert.equal((await app.inject({ method: "GET", url: "/reach", headers: hub })).statusCode, 404);
  assert.equal(app.hasRoute({ method: "GET", url: "/reach" }), false);
  assert.equal("reach" in (await app.inject({ method: "GET", url: "/system/features", headers: hub })).json(), false);
  await app.close();
});
