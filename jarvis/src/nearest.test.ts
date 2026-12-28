import assert from "node:assert/strict";
import { test } from "node:test";
import { nearestSay } from "./nearest.js";
import { printNotFoundSay } from "./print-list.js";
import { openHouse } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";
import { noSuchPageSay } from "./voice-more.js";

test("the nearest things are said in one short sentence, and nothing's said when there are none", () => {
  assert.equal(nearestSay([], "I've got"), "");
  assert.equal(nearestSay(["desk lamp"], "I've got"), " I've got desk lamp.");
  assert.equal(nearestSay(["desk lamp", "strip"], "I've got"), " I've got desk lamp and strip.");
  assert.equal(nearestSay(["one", "two", "three", "four", "five"], "I've got"), " I've got one, two, three and four, among others.");
});

test("a light, a TV or a scene he hasn't got gets the ones he has, and still a plain answer when the hub won't say", async () => {
  const house = await openHouse({ pages: await hubsPages() });
  try {
    assert.deepEqual((await house.say("Turn the porch light on.")).said, ["I don't know a light called porch light. I've got ceiling light, desk lamp and led strip."]);
    assert.deepEqual((await house.say("Turn the attic TV off.")).said, ["I don't know a TV called attic. I've got projector, bedroom and spare room."]);
    assert.deepEqual((await house.say("Room to study.")).said, ["I don't know a scene called study. I've got gaming, film, bed and reading."]);
    house.trouble("silent");
    assert.match((await house.say("Turn the porch light on.")).said.join(" "), /couldn't|can't/);
  } finally {
    await house.end();
  }
});

test("a page or a print he hasn't got points at the way to hear what there is, in words he knows", async () => {
  const house = await openHouse({ pages: await hubsPages() });
  try {
    assert.match(noSuchPageSay, /^I don't have a page called that\. Say show me the pages /);
    assert.deepEqual((await house.say("show me the pages")).asks.map((ask) => ask.body), [{ page: "pages", by: "words" }]);
    assert.match(printNotFoundSay, /^I can't find that on the print list\. Say what's on the print list /);
    assert.deepEqual((await house.say("what's on the print list")).asks.map((ask) => ask.path), ["/print-list"]);
  } finally {
    await house.end();
  }
});
