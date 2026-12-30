import assert from "node:assert/strict";
import { test } from "node:test";
import { tried } from "./any-words.js";
import { hubsPages } from "./stand-in-pages.js";

const pages = await hubsPages();

async function left(id: string, lines: readonly string[]): Promise<void> {
  for (const said of lines) {
    const { claude, did } = await tried(id, said, { pages });
    assert.ok(claude, `${said} => ${did}`);
  }
}

async function does(id: string, lines: Readonly<Record<string, RegExp>>): Promise<void> {
  for (const [said, wanted] of Object.entries(lines)) assert.match((await tried(id, said, { pages })).did, wanted, said);
}

test("a paid design is for a thing to print, wanted now", async () => {
  await left("design-new", ["Design me a hook next week.", "Design me a hook when Priya gets back.", "Design me a clip, she said.", "Design me a clip, oh there's one here.", "Design me a hook for", "Design me a poster.", "Design me a website about dogs.", "Design school was hard."]);
  await left("design-change", ["Make it thicker tomorrow.", "Change it to a latte.", "Make it over to Priya's."]);
  await does("design-new", { "Design me a card holder.": /^(?!.*POST \/design\/(?:ask|change)).*POST \/design\/say/, "Design me a box for my kitchen.": /^(?!.*POST \/design\/(?:ask|change)).*POST \/design\/say/, "Design me a hook to go on the wall.": /^(?!.*POST \/design\/(?:ask|change)).*POST \/design\/say/ });
  await does("design-change", { "Change it to a round one.": /^(?!.*POST \/design\/(?:ask|change)).*POST \/design\/say/ });
});

test("the robot doesn't set off for later, for somebody else or for a game", async () => {
  await left("drive-himself", ["Robot, go to the kitchen at half past six.", "Robot, go to the kitchen when Priya gets in.", "Robot, find my shoes, found them.", "Go and find your brother.", "Go and find the ball Priya.", "Find the exit in this game."]);
  await does("drive-himself", { "Robot, go to the kitchen.": /POST \/drive\/himself\/go/, "Robot, find the dog's bed.": /POST \/drive\/himself\/go/, "Robot, stop.": /POST \/drive\/stop/, "Robot, stop when you get there.": /POST \/drive\/stop/ });
});

test("a look-up needs something to look up, and to be wanted now", async () => {
  await left("look-up", ["Google it.", "Google how to mend a", "Look up the, um", "Google how to mend a chair when I get home.", "Google how to mend a chair unless Priya knows.", "Google how to mend a chair, I said to Priya."]);
  await does("look-up", { "Look up what time the shop shuts tomorrow.": /HERE web/, "Look up what happens when we get old.": /HERE web/, "Look up what vitamin a is.": /HERE web/ });
});

test("a list needs a thing, and a page or a build isn't started for later", async () => {
  await left("print-add", ["Add another to the print list.", "I'll add a hook to the print list."]);
  await left("build-add", ["Priya add a light to the build list."]);
  await left("print-remove", ["Take the off the print list."]);
  await left("print-tick", ["Mark the as printed on the print list."]);
  await left("page-mode", ["Let's make a page about dogs tomorrow.", "Let's make a page about dogs, I said to Priya."]);
  await left("walk-start", ["Let's build the door sensor tomorrow."]);
  await left("music-volume", ["I set the music volume to 40."]);
  await does("print-add", { "Um, add another hook to the print list.": /"text":"another hook"/ });
  await does("page-mode", { "Let's make a page about the weekend.": /page mode start/ });
  await does("walk-back", { "I put it in wrong, go back a step.": /"to":"back"/ });
});

test("a page isn't cancelled or finished by words taken back, and stop still stops it", async () => {
  await does("page-mode-cancel", { "Cancel that, no wait keep it.": /page mode heard/, "Cancel that.": /page mode cancel/, "Stop.": /page mode cancel/, "Stop that, no wait, leave it.": /page mode cancel/ });
  await does("page-mode-done", { "I'm done, no wait I'm not.": /page mode heard/, "No wait, I'm done.": /page mode done/ });
});
