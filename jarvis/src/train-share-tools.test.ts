import assert from "node:assert/strict";
import { test } from "node:test";
import { allowedHubTools, hubActionTools, hubNoYesTools, hubReadTools, hubServerFor, hubWallTools, isHubAction, needsHubYes } from "./hub-tools.js";
import { trainShareReadTools } from "./train-share-tools.js";

test("share my train is a read for Jarvis, the link and which train, never an action: he can't send it, Phil does from the phone", () => {
  assert.deepEqual(trainShareReadTools, ["get_train_share_link"]);
  assert.ok(hubReadTools.includes("get_train_share_link"));
  assert.ok(allowedHubTools(hubServerFor("t")).includes("get_train_share_link"));
  for (const list of [hubActionTools, hubNoYesTools, hubWallTools]) assert.ok(!list.includes("get_train_share_link"));
  assert.ok(!isHubAction("get_train_share_link"));
  assert.ok(!needsHubYes(hubServerFor("t"), "get_train_share_link"));
});
