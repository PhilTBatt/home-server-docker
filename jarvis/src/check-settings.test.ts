import assert from "node:assert/strict";
import { test } from "node:test";
import { checkSettings, jarvisSettingsFine } from "./check-settings.js";
import { withoutValue } from "./config.js";

const base = { ANTHROPIC_API_KEY: "not-a-real-key", JARVIS_LOG: "off" };

test("settings he would start with are fine, by his own reading of them", () => {
  assert.deepEqual(checkSettings(base), { ok: true, line: jarvisSettingsFine });
});

test("two settings stuck on one line are refused by the first one's name, and what the line holds is never printed", () => {
  const found = checkSettings({ ...base, JARVIS_INTERRUPT: "onJARVIS_RESEARCH=on" });
  assert.deepEqual(found, { ok: false, line: "Jarvis wouldn't start with these settings. JARVIS_INTERRUPT must be on or off." });
});

test("a refusal never repeats the value, since a stuck line can hold a key", () => {
  const found = checkSettings({ ...base, JARVIS_VOLUME: "80ANTHROPIC_API_KEY=sk-not-a-real-key" });
  assert.equal(found.ok, false);
  assert.ok(found.line.includes("JARVIS_VOLUME must be a whole number from 0 to 100, like 80"), found.line);
  assert.ok(!found.line.includes("sk-not-a-real-key") && !found.line.includes("not \""), found.line);
});

test("the value comes off the end of every kind of refusal, and a refusal with no value is left as it is", () => {
  assert.equal(withoutValue('JARVIS_ENGINE must be sdk or api, not "sdkk"'), "JARVIS_ENGINE must be sdk or api");
  assert.equal(withoutValue('JARVIS_KOKORO_VOICE must be one of Kokoro\'s voice names, like bm_george, or a blend like bm_george(2)+bm_fable(1), not "a "quoted" thing"'), "JARVIS_KOKORO_VOICE must be one of Kokoro's voice names, like bm_george, or a blend like bm_george(2)+bm_fable(1)");
  assert.equal(withoutValue('JARVIS_X must be on or off not "maybe" in jarvis/.env'), "JARVIS_X must be on or off in jarvis/.env");
  assert.equal(withoutValue("Missing setting: JARVIS_LOG (on or off)"), "Missing setting: JARVIS_LOG (on or off)");
  assert.equal(withoutValue("No brain at /brain. Mount ~/hub-memory there, read-only."), "No brain at /brain. Mount ~/hub-memory there, read-only.");
});

test("a spend limit he can't read doesn't stop him: the check says which, by name, and never what it holds", () => {
  const found = checkSettings({ ...base, JARVIS_LOG: "on", JARVIS_HUB_TOOLS: "on", API_TOKEN: "not-a-real-token", JARVIS_SPEND_MONTH: "60ANTHROPIC_API_KEY=sk-not-a-real-key" });
  assert.equal(found.ok, true);
  assert.deepEqual(found.line.split("\n"), [jarvisSettingsFine, "JARVIS_SPEND_MONTH can't be read, so there's no limit for it: it must be a number of US dollars above 0 and at most 100000, with at most two decimal places, like 5 or 2.50."]);
});
