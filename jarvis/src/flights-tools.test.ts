import assert from "node:assert/strict";
import { test } from "node:test";
import { hubActionTools, hubNoYesTools, hubReadTools, isHubAction } from "./hub-tools.js";
import { isChangingTool } from "./journal.js";
import { matchers } from "./phrases.js";
import { usingOf } from "./using.js";

test("Jarvis reads the flights Phil has tracked with one tool that changes nothing, and has none for their pictures", () => {
  assert.ok(hubReadTools.includes("get_flights") && !isHubAction("get_flights") && !isChangingTool("get_flights"));
  assert.deepEqual([...hubReadTools, ...hubActionTools, ...hubNoYesTools].filter((name) => /flight/.test(name)), ["get_flights"]);
  assert.equal(usingOf("get_flights"), "models");
});

test("no set phrase takes the words for it, so they reach Claude, who has the tool", () => {
  for (const said of ["how far did my glider go?", "what was my best flight?", "did the flatter flaps help the glider?"]) {
    const taken = Object.entries(matchers).filter(([, matcher]) => matcher.run(said) !== null).map(([name]) => name);
    assert.deepEqual(taken, [], said);
  }
});
