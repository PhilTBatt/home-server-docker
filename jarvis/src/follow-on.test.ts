import assert from "node:assert/strict";
import { test } from "node:test";
import { followsOn, wasWrong } from "./follow-on.js";
import { openHouse } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";

const pages = await hubsPages();
const first = (last: string, said: string, undoable = true): string | null => followsOn(said, { phrase: last, undoable })?.phrases[0] ?? null;

test("words that mean nothing alone are read against the last thing he did", () => {
  const pairs: [string, string, string | null][] = [
    ["turn the lights on", "Actually no, off.", "turn the lights off"],
    ["turn the desk lamp on", "Bit brighter.", "brighten the desk lamp"],
    ["turn the desk lamp on", "No, thirty percent.", "set the desk lamp to 30 percent"],
    ["set the lights to 50 percent", "Too bright.", "set the lights to 30 percent"],
    ["dim the lights", "Bit more.", "set the lights to 10 percent"],
    ["set the music volume to 40", "Too loud.", "music volume 30"],
    ["make the strips red", "No, too much, orange.", "make the strips orange"],
    ["turn the lights off", "And the desk lamp.", "turn the desk lamp off"],
    ["turn the bedroom tv on", "And the other one.", "turn the spare room tv on"],
    ["show me the weather", "And tomorrow?", "tomorrow's weather"],
    ["pause the music", "Right, back on.", "resume the music"],
    ["next song", "And again.", "next song"],
    ["next song", "Go back one, I liked that.", "previous song"],
    ["louder", "Bit more.", "louder"],
    ["gaming mode for 2 hours", "Make it three.", "gaming mode for 3 hours"],
    ["gaming mode until 9", "No, half nine.", "gaming mode until half 9"],
    ["go to step five", "No, six.", "go to step 6"],
    ["add milk to the shopping list", "And bread.", "add bread to the shopping list"],
    ["add milk to the shopping list", "Read it back.", "what's on the shopping list?"],
    ["add sandpaper to the shopping list", "No, I meant the DIY list for that one.", "add sandpaper to the diy list"],
    ["show me the trains", "Keep them up till I leave.", "keep the trains up until i leave"],
    ["how's the print", "And when's it going to be done?", "when will the print be done"],
    ["turn the projector on", "Open the hub on it.", "open the hub on the projector"],
    ["set the desk lamp to 20 percent", "Too dim.", "set the desk lamp to 40 percent"],
    ["dim the lights", "That's too dim.", "set the lights to 50 percent"],
    ["next song", "Go back to the one before.", "previous song"],
    ["music volume 30", "No, I meant yours.", "set your volume to 30"],
    ["i've fed the dogs", "Walked?", "when were the dogs last walked"],
    ["next song", "Put that last one back on.", "previous song"],
    ["next song", "Go back to that one.", "previous song"],
    ["turn the lights off", "Bit too dark.", "set the lights to 30 percent"],
    ["add milk to the shopping list", "And eggs, cheese and ham.", "add eggs, cheese, ham to the shopping list"],
    ["what's on the shopping list?", "Add eggs, bacon, sausages and beans.", "add eggs, bacon, sausages, beans to the shopping list"],
  ];
  for (const [last, said, phrase] of pairs) assert.equal(first(last, said), phrase, `${last}: ${said}`);
});

test("cancelling it is an undo when it can be undone, and the opposite when that's all there is", () => {
  assert.equal(first("add milk to the shopping list", "Actually cancel that."), "undo that");
  assert.equal(first("turn the lights on", "Scrap that.", false), "turn the lights off");
  assert.equal(first("find my phone", "Cancel that.", false), "stop ringing my phone");
});

test("a line for somebody else, a new thing to do and something taken off a list aren't follow-ons", () => {
  for (const [last, said, undoable = true] of [["turn the lights on", "Sam, do you want a brew?"], ["add milk to the shopping list", "Never mind the rest."], ["add milk to the shopping list", "Take that off again."], ["turn the lights on", "Tell me a joke."], ["show me the weather", "What's the capital of Peru?"], ["next song", "No more."], ["find my phone", "No more."], ["turn the lights off", "I meant at ten."], ["add milk to the shopping list", "And no eggs."], ["add milk to the shopping list", "I meant tomorrow."], ["add milk to the shopping list", "I said two."], ["add milk to the shopping list", "And nothing else."], ["add milk to the shopping list", "And Sam."], ["add milk to the shopping list", "And one more thing."], ["add milk to the shopping list", "No, I meant the other one."], ["add milk to the shopping list", "Eggs are off, by the way."], ["bedtime at 11", "Scrap that.", false], ["add milk to the shopping list", "And relax."], ["add milk to the shopping list", "And him."], ["add milk to the shopping list", "And the rest."], ["add milk to the shopping list", "And Bob's your uncle."], ["add milk to the shopping list", "Sam too."], ["add milk to the shopping list", "Tired as well."], ["add milk to the shopping list", "I meant for tomorrow."], ["add milk to the shopping list", "I meant next week."], ["turn the lights off", "I meant for tomorrow."], ["turn the lights off", "Cool, thanks."], ["music volume 40", "Not that one."], ["set the desk lamp to 20 percent", "Not that dim."], ["make the lamp red", "Not that red."], ["set the music volume to 40", "It's too dark."], ["set the music volume to 40", "Bit dimmer."], ["pause the music", "Turn them off."], ["what's on thursday", "Cancel it."], ["show me the weather", "Turn them off."], ["turn the projector on", "Turn them back off."], ["i'm working from home tomorrow", "No, today."], ["i've fed the dogs", "No, walked."], ["add milk to the shopping list", "Put the kettle on."], ["add milk to the shopping list", "And the time?"], ["add milk to the shopping list", "No milk today."], ["add milk to the shopping list", "No, Sam's bought milk."]] as [string, string, boolean?][]) assert.equal(first(last, said, undoable), null, `${last}: ${said}`);
  assert.equal(followsOn("And Saturday?", { phrase: "show me tonight's weather", undoable: true }), null, "a day the weather page hasn't got is for Claude, not the calendar");
});

test("only the wrong thing is put back first, never the thing he's still talking about", () => {
  assert.ok(wasWrong("No, I meant the ceiling light.", "turn the desk lamp on", "turn the ceiling light on"));
  assert.ok(!wasWrong("No, thirty percent.", "turn the desk lamp on", "set the desk lamp to 30 percent"));
  assert.ok(!wasWrong("I mean eggs as well.", "add milk to the shopping list", "add eggs to the shopping list"));
  assert.ok(!wasWrong("And the ceiling light.", "turn the desk lamp on", "turn the ceiling light on"));
  assert.ok(!wasWrong("No, the calendar.", "show me the weather", "show me the calendar"), "a page only needs the right one");
});

test("in the room, the wrong light goes back before the right one comes on, he says both, and two minutes later it means nothing", async () => {
  const house = await openHouse({ pages });
  try {
    await house.say("Turn the desk lamp on.");
    const meant = await house.say("No, I meant the ceiling light.");
    assert.deepEqual(meant.asks.map((ask) => ask.body), [{ target: "desk lamp", on: false }, { target: "ceiling light", on: true }]);
    assert.deepEqual(meant.said, ["The desk lamp is off now. The ceiling light is on."]);
    house.later(121_000);
    const late = await house.say("And the lamps.");
    assert.equal(late.asks.length, 0);
    assert.equal(late.claude.length, 1);
    assert.match(late.claude[0], /^And the lamps\./, "Claude gets his own words");
  } finally {
    await house.end();
  }
});

test("after something Claude answered, a line that hangs off it goes to Claude too", async () => {
  const house = await openHouse({ pages });
  try {
    await house.say("Will it rain on Saturday?");
    const next = await house.say("And Sunday?");
    assert.equal(next.asks.length, 0);
    assert.equal(next.claude.length, 1);
  } finally {
    await house.end();
  }
});
