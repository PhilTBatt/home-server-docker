import assert from "node:assert/strict";
import { test } from "node:test";
import { hubReadTools, isHubAction } from "./hub-tools.js";
import { matchers, type MatcherName } from "./phrases.js";

const caughtBy = (said: string) => (Object.keys(matchers) as MatcherName[]).filter((name) => matchers[name].run(said) !== null);

test("what the library page says to say to him reaches Claude, with none of his own code catching it first", () => {
  for (const said of ["Play it", "Jarvis, play it", "Carry on with The Reef", "Something funny", "Surprise me", "Tell me a film you want"]) assert.deepEqual(caughtBy(said), [], said);
  assert.ok(hubReadTools.includes("search_library") && hubReadTools.includes("get_library_shelves"));
  assert.equal(isHubAction("play_library"), true, "playing something asks him first");
});
