import assert from "node:assert/strict";
import { test } from "node:test";
import { hubActionTools, hubNoYesTools, hubReadTools, hubServerFor, isHubAction, needsHubYes } from "./hub-tools.js";
import { changingTools, isChangingTool, oneWayTools } from "./journal.js";
import { bringsOthersWords } from "./look-up-tool.js";
import { makingNoYesTools, makingReadTools } from "./making-tools.js";
import { matchers } from "./phrases.js";
import { usingOf } from "./using.js";

test("Jarvis reads what Phil's making and puts a thing in a project without a yes, and it's in his list of what he changed", () => {
  assert.deepEqual([makingReadTools, makingNoYesTools], [["get_making"], ["add_to_project"]]);
  assert.ok(hubReadTools.includes("get_making") && hubNoYesTools.includes("add_to_project") && !hubActionTools.includes("add_to_project"));
  assert.ok(!isHubAction("add_to_project") && !needsHubYes(hubServerFor("t", true), "add_to_project", { project: "walker", what: null }));
  assert.ok(isChangingTool("add_to_project") && changingTools.includes("add_to_project") && !oneWayTools.includes("add_to_project"));
  assert.deepEqual([usingOf("get_making"), usingOf("add_to_project")], ["models", "models"]);
  assert.ok(bringsOthersWords("get_making") && bringsOthersWords("add_to_project"), "a found model's title may be in either");
});

test("no set phrase takes the words for it, so they reach Claude, who has the tool", () => {
  for (const said of ["add this to the walker project", "put the door board circuit in the lamp project", "start a project called desk lamp", "what's next on the walker?", "what am I making?"]) {
    const taken = Object.entries(matchers).filter(([, matcher]) => matcher.run(said) !== null).map(([name]) => name);
    assert.deepEqual(taken, [], said);
  }
});
