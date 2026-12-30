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

test("a paid design is only asked for by a plain order", async () => {
  await left("design-new", ["Design me a... no actually I'll find one online.", "Could you design a headphone stand if I wanted one?", "Design me a hook for the hallway when I've measured it.", "Could you design a shelf one day, do you reckon?", "Design me a hook, or should I buy one?", "Design me a lamp, Priya."]);
  await left("design-change", ["Make it thicker, no actually leave it how it is.", "Make it thicker if I ask you to.", "Make it 5 mm taller?"]);
  await does("design-new", { "Could you design me a hook for the hallway?": /^(?!.*POST \/design\/(?:ask|change)).*POST \/design\/say/, "Design me a box for when I go camping.": /^(?!.*POST \/design\/(?:ask|change)).*POST \/design\/say/ });
  await does("design-change", { "Make it thicker, please.": /^(?!.*POST \/design\/(?:ask|change)).*POST \/design\/say/ });
});

test("looking up isn't always looking something up", async () => {
  await left("look-up", ["Look up Sam, there's a massive spider.", "Look up. There's a bird.", "Look up at the sky.", "Google says it's shut on Sundays.", "Google maps is broken.", "Look up how tall giraffes are later."]);
  await does("look-up", { "Look up how tall giraffes are.": /HERE web/, "Look up when the clocks change.": /HERE web/, "Look up what happens if you eat a crayon.": /HERE web/, "Google when the clocks change.": /HERE web/ });
});

test("sending, driving, cancelling and going away wait for a plain order", async () => {
  await left("email-send", ["Send it?"]);
  await left("email-reply", ["Reply to the letting agent saying Thursday's fine if he asks."]);
  await left("reminder-cancel", ["Cancel it?"]);
  await left("that-phone", ["Ping that to my phone."]);
  await left("drive-himself", ["Send the robot to look for the dog's bed after tea.", "Could the robot find the door?"]);
  await left("away-until", ["I'm away until Friday, no hang on, I'm not going now.", "I'm away until Sunday if the train runs."]);
  await left("page-mode", ["Let's make a page about volcanoes, no let's not.", "Let's make a page about volcanoes one day."]);
  await does("email-reply", { "Email the garage back and ask when it'll be ready.": /POST \/email\/reply/ });
  await does("reminder-cancel", { "Cancel it.": /DELETE \/reminders/ });
});

test("what's said to somebody else, asked about or said of something else isn't an order", async () => {
  await left("bedtime", ["I love you too mum, now go to bed."]);
  await left("stop-listening", ["Stop listening to him, Priya."]);
  await left("work-off", ["Turn it off for the day."]);
  await left("print-tick", ["Put the hook down as printed on the print list."]);
  await left("note", ["Make a note when I say."]);
  await does("dogs-walked-asked", { "Have them dogs been walked?": /^GET \/dogs/, "have them dogs been walked": /^GET \/dogs/ });
  await does("list-add", { "Put milk back on the shopping list.": /"text":"milk"/, "Put a cream for my back on the shopping list.": /"cream for my back"/ });
});
