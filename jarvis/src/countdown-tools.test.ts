import assert from "node:assert/strict";
import { test } from "node:test";
import { countdownActionTools, countdownCancelText, countdownNoYesTools, countdownReadTools } from "./countdown-tools.js";
import { actionQuestion, allowedHubTools, hubActionTools, hubNoYesTools, hubReadTools, hubServerFor, isHubAction, needsHubYes } from "./hub-tools.js";

test("Jarvis reads countdowns with no yes, sets one with no yes, and cancelling one asks his yes every time, like a reminder", () => {
  assert.deepEqual([countdownReadTools, countdownNoYesTools, countdownActionTools], [["get_countdowns"], ["set_countdown"], ["cancel_countdown"]]);
  assert.ok(hubReadTools.includes("get_countdowns"));
  assert.ok(hubNoYesTools.includes("set_countdown") && !hubActionTools.includes("set_countdown"));
  assert.ok(hubActionTools.includes("cancel_countdown") && !hubNoYesTools.includes("cancel_countdown"));
  assert.equal(isHubAction("set_countdown"), false);
  assert.equal(isHubAction("cancel_countdown"), true);
  for (const musicYes of [undefined, "changes", "all"] as const) {
    assert.equal(needsHubYes(musicYes === undefined ? undefined : { musicYes }, "cancel_countdown"), true, String(musicYes));
    assert.equal(needsHubYes(musicYes === undefined ? undefined : { musicYes }, "set_countdown"), false, String(musicYes));
  }
});

test("reading is always allowed with the hub's tools, setting and cancelling only with the hub's actions on", () => {
  assert.ok(allowedHubTools(hubServerFor("t")).includes("get_countdowns"));
  for (const name of ["set_countdown", "cancel_countdown"]) {
    assert.ok(!allowedHubTools(hubServerFor("t", false)).includes(name), name);
    assert.ok(allowedHubTools(hubServerFor("t", true)).includes(name), name);
  }
});

test("the yes for cancelling names the countdown by id only, and an odd id is never repeated", () => {
  assert.equal(actionQuestion("cancel_countdown", { id: "0a1b2c3d" }), "Jarvis wants to cancel the countdown 0a1b2c3d, so it's gone from the wall and your phone. Type yes to let him, or anything else to stop it");
  for (const input of [{}, null, { id: "../x" }, { id: "0A1B2C3D" }, { id: 7 }, ["0a1b2c3d"]]) assert.equal(countdownCancelText(input), "cancel a countdown the hub won't accept", JSON.stringify(input));
});
