import assert from "node:assert/strict";
import { test } from "node:test";
import { tried } from "./any-words.js";
import { matchHeld } from "./lists.js";
import { hubsPages } from "./stand-in-pages.js";

const pages = await hubsPages();

async function left(id: string, lines: readonly string[]): Promise<void> {
  for (const said of lines) {
    const { claude, did } = await tried(id, said, { pages });
    assert.ok(claude || /^nothing/.test(did), `${said} => ${did}`);
  }
}

async function does(id: string, lines: Readonly<Record<string, RegExp>>): Promise<void> {
  for (const [said, wanted] of Object.entries(lines)) assert.match((await tried(id, said, { pages })).did, wanted, said);
}

test("an empty or tiny word never picks something off a list", async () => {
  const held = [{ id: "aaaa0001", text: "a hook for the hallway" }, { id: "aaaa0002", text: "TV" }];
  for (const said of ["", "the", "for", "a", "for the", "it", "of"]) assert.equal(matchHeld(held, said), "none", said);
  assert.equal(matchHeld(held, "hook"), held[0]);
  assert.equal(matchHeld(held, "tv"), held[1], "the whole of a short one still counts");
  for (const said of ["Take the off the print list.", "Tick the off the print list.", "Remove for from the print list."]) assert.doesNotMatch((await tried("print-remove", said, { pages })).did, /DELETE|\/done/, said);
  await does("print-remove", { "Take the hook off the print list.": /DELETE \/print-list\/aaaa0001/ });
  await does("print-tick", { "Tick the cable clip off the print list.": /aaaa0002\/done/ });
});

test("a list only gets a thing he named", async () => {
  await left("list-add", ["Add the to the shopping list.", "Add a bag of to the shopping list.", "Add nothing to the shopping list.", "Add milk sorry bread to the shopping list.", "Text Sam to add milk to the shopping list.", "Sam add milk to the shopping list.", "Put milk on my list maybe.", "Quickly add milk to the shopping list.", "Add milk eggs and what else to the shopping list."]);
  await left("print-add", ["Add a hook no a clip to the print list.", "Add a stand for my to the print list."]);
  await left("build-add", ["Add um what was it to the build list.", "Add that thing to the build list."]);
  await does("list-add", { "Add milk to the shopping list.": /"text":"milk"/, "We need milk and eggs, bung them on the shopping list.": /"text":"milk"/, "Right add milk to the shopping list.": /"text":"milk"/ });
  await does("print-add", { "Add a phone stand, no, a hook for the hallway to the print list.": /"text":"a hook for the hallway"/i });
});

test("a note or a reply is kept only when he said all of it", async () => {
  await left("note", ["Note this the boiler code is.", "Take a note Sam.", "Note this buy milk forget it.", "Take a note off the fridge.", "Leave a note for the postman.", "Take a note call the garage and turn the lights off."]);
  await left("email-reply", ["Reply to the letting agent saying um.", "Reply to Sam no Priya saying thursday's fine.", "Reply to the letting agent saying I'll be there at.", "Reply to the letting agent saying thursday's fine scrap that.", "Reply to the comment on my video saying thanks."]);
  await does("note", { "Note this buy milk.": /> buy milk/, "Make a note of this the boiler code is on the fridge.": /> the boiler code is on the fridge/ });
  await does("email-reply", { "Reply to the letting agent saying Thursday's fine.": /POST \/email\/reply/ });
});

test("wishing, wondering and nearly aren't having done it", async () => {
  await left("dogs-fed", ["I would've fed the dogs.", "The dogs have been fed too much."]);
  await left("dogs-walked", ["I could've walked the dogs."]);
  await left("work-off", ["I'd love a day off.", "No day off for me."]);
  await left("office-home", ["I'd love to be working from home today."]);
  await left("day-off", ["I'm off work tomorrow no friday."]);
  await left("find-phone", ["Did my phone ring?", "Find my phone, oh it's here."]);
  await left("found-phone", ["I've found a phone."]);
  await left("reminder-done", ["Done, no I haven't.", "I'm done with you."]);
  await left("reminder-snooze", ["Could do with a snooze."]);
  await left("undo", ["Undo that maybe.", "How do I undo that?"]);
  await does("dogs-fed", { "I've fed the dogs.": /POST \/dogs/ });
  await does("work-off", { "Day off.": /POST \/morning\/off/ });
  await does("reminder-done", { "I've done it.": /\/done/ });
});
