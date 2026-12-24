import assert from "node:assert/strict";
import { test } from "node:test";
import { fiveASideNoYesTools, fiveASideReadTools } from "./five-a-side-tools.js";
import { allowedHubTools, hubActionTools, hubNoYesTools, hubReadTools, hubServerFor, isHubAction, needsHubYes } from "./hub-tools.js";
import { changingTools } from "./journal.js";
import { bringsOthersWords } from "./look-up-tool.js";

test("Jarvis reads the five-a-side scores and notes one with no yes, and only with the hub's actions on", () => {
  assert.deepEqual([fiveASideReadTools, fiveASideNoYesTools], [["get_five_a_side"], ["note_score"]]);
  assert.ok(hubReadTools.includes("get_five_a_side") && hubNoYesTools.includes("note_score") && !hubActionTools.includes("note_score"));
  assert.deepEqual([isHubAction("note_score"), needsHubYes({ musicYes: "all" }, "note_score")], [false, false]);
  assert.ok(allowedHubTools(hubServerFor("t", false)).includes("get_five_a_side"));
  assert.deepEqual([allowedHubTools(hubServerFor("t", false)).includes("note_score"), allowedHubTools(hubServerFor("t", true)).includes("note_score")], [false, true]);
});

test("a noted score is in what he says he's changed, and the scores are only numbers Phil gave, never words from outside", () => {
  assert.ok(changingTools.includes("note_score"));
  assert.deepEqual([bringsOthersWords("note_score"), bringsOthersWords("get_five_a_side")], [false, false]);
});
