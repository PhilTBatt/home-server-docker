import assert from "node:assert/strict";
import { test } from "node:test";
import { actionQuestion, hubActionTools, hubNoYesTools, hubReadTools, isHubAction, needsHubYes } from "./hub-tools.js";
import { clearLeavePlanText, leavePlanActionTools, leavePlanReadTools, setLeavePlanText } from "./leave-plan-tools.js";

test("Jarvis reads a leave plan freely, but setting or clearing the nudge's train is an action that needs Phil's yes every time", () => {
  assert.deepEqual(leavePlanReadTools, ["get_leave_plan"]);
  assert.deepEqual(leavePlanActionTools, ["set_leave_plan", "clear_leave_plan"]);
  assert.ok(hubReadTools.includes("get_leave_plan"));
  for (const name of leavePlanActionTools) {
    assert.ok(hubActionTools.includes(name), name);
    assert.ok(!hubNoYesTools.includes(name), name);
    assert.equal(isHubAction(name), true, name);
    assert.equal(needsHubYes({ musicYes: "all" }, name), true, name);
    assert.equal(needsHubYes({ musicYes: "changes" }, name), true, name);
  }
});

test("the yes question says which place, time and day, and that it moves when his phone buzzes; anything the hub won't take is said as that", () => {
  assert.equal(setLeavePlanText({ place: "Work", arrive: "09:00" }), 'set the leave-now nudge to the train that gets you to "Work" by 09:00, in place of your usual train, so your phone buzzes when it\'s time to leave for it');
  assert.match(setLeavePlanText({ place: "Work", arrive: "09:00", day: "tomorrow" }) ?? "", /^set the leave-now nudge tomorrow to/);
  for (const bad of [null, [], { place: "Work" }, { place: "Work", arrive: "9:00" }, { place: "<b>", arrive: "09:00" }, { place: "Work", arrive: "09:00", day: "friday" }, { place: "Work", arrive: "09:00", train: "07:12" }]) assert.equal(setLeavePlanText(bad), null, JSON.stringify(bad));
  assert.equal(clearLeavePlanText({}), "put the leave-now nudge today back to your usual train");
  assert.equal(clearLeavePlanText({ day: "tomorrow" }), "put the leave-now nudge tomorrow back to your usual train");
  assert.equal(clearLeavePlanText({ day: "monday" }), null);
  assert.match(actionQuestion("set_leave_plan", { place: "Work", arrive: "09:00" }), /^Jarvis wants to set the leave-now nudge to the train that gets you to "Work" by 09:00.*Type yes/);
  assert.match(actionQuestion("set_leave_plan", { place: "Work" }), /^Jarvis wants to set the leave-now nudge with details the hub won't accept\./);
  assert.match(actionQuestion("clear_leave_plan", { day: "x" }), /with details the hub won't accept/);
});
