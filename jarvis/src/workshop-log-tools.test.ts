import assert from "node:assert/strict";
import { test } from "node:test";
import { whatHeCanDo } from "./abilities.js";
import { hubActionTools, hubNoYesTools, hubReadTools } from "./hub-tools.js";
import { bringsOthersWords, bringsOutsideText, ownWordsTools } from "./look-up-tool.js";
import { workshopLogReadTools } from "./workshop-log-tools.js";

test("Jarvis reads the workshop log with get_workshop_log, with no yes, and has no tool that adds or changes an entry", () => {
  assert.deepEqual(workshopLogReadTools, ["get_workshop_log"]);
  assert.ok(hubReadTools.includes("get_workshop_log"));
  const every = [...hubReadTools, ...hubActionTools, ...hubNoYesTools];
  assert.deepEqual(every.filter((name) => /workshop/.test(name)), ["get_workshop_log"]);
});

test("what the log returns counts as text from outside the house, since a title or a model's name can come from a file", () => {
  assert.equal(bringsOutsideText("get_workshop_log"), true);
  assert.equal(bringsOthersWords("get_workshop_log"), true);
  assert.ok(!ownWordsTools.includes("get_workshop_log"));
});

test("he says he can answer from the workshop log whatever is switched on", () => {
  const config = { hubActions: true, web: false, pages: false, officeDays: false, dayOff: false, later: false, wallPages: "off", teach: false, brainQuestions: false, research: false, phone: false } as unknown as Parameters<typeof whatHeCanDo>[0];
  assert.equal(whatHeCanDo(config, new Set()).some((line) => line.startsWith("his workshop log")), true);
});
