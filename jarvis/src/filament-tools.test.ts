import assert from "node:assert/strict";
import { test } from "node:test";
import { whatHeCanDo } from "./abilities.js";
import { filamentReadTools } from "./filament-tools.js";
import { hubActionTools, hubNoYesTools, hubReadTools } from "./hub-tools.js";

test("Jarvis reads the filament stock with get_filament, with no yes, and has no tool that adds or changes a spool", () => {
  assert.deepEqual(filamentReadTools, ["get_filament"]);
  assert.ok(hubReadTools.includes("get_filament"));
  const every = [...hubReadTools, ...hubActionTools, ...hubNoYesTools];
  assert.deepEqual(every.filter((name) => /filament|spool/.test(name)), ["get_filament"]);
});

test("he says he can tell how much filament is left only while the hub's printer is on", () => {
  const config = { hubActions: true, web: false, pages: false, officeDays: false, dayOff: false, later: false, wallPages: "off", teach: false, brainQuestions: false, research: false, phone: false } as unknown as Parameters<typeof whatHeCanDo>[0];
  const says = "how much filament he has left, spool by spool, and which spools are out of the dry box";
  assert.equal(whatHeCanDo(config, new Set(["printer"])).includes(says), true);
  assert.equal(whatHeCanDo(config, new Set(["lights"])).includes(says), false);
});
