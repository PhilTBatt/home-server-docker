import assert from "node:assert/strict";
import { test } from "node:test";
import { openHouse, type House, type Turn } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";

const pages = await hubsPages();
const done = (turn: Turn): string[] => turn.asks.filter((ask) => ask.method === "POST").map((ask) => ask.path);

async function inHouse(work: (house: House) => Promise<void>): Promise<void> {
  const house = await openHouse({ pages });
  try {
    await work(house);
  } finally {
    await house.end();
  }
}

test("something asked for and taken back with a reason after it is left to Claude in his own words", async () => {
  for (const said of ["Coding mode, nah forget it, I'm shattered.", "Bedtime mode, no wait, not yet, the match is on.", "Make the lights blue, no don't, it looks horrible.", "Dim the lights, nah leave them as they are.", "Pause the music, no leave it, I love this one.", "Turn the projector off, no wait there's another one after.", "Show me the printer, no it's alright, I can see it from here.", "Make it thicker, no actually leave it how it is.", "Show me the weather and then the trains, no forget all that.", "I'm working from home today, no wait I've got to go in."]) {
    await inHouse(async (house) => {
      const turn = await house.say(said);
      assert.deepEqual(done(turn), [], said);
      assert.equal(turn.claude.length, 1, said);
      assert.ok(turn.claude[0].startsWith(said), said);
    });
  }
});

test("an undo taken back leaves the last thing as it is", async () => {
  await inHouse(async (house) => {
    await house.say("Pause the music.");
    const turn = await house.say("Undo that, no leave it, I like it quiet.");
    assert.deepEqual(done(turn), []);
    assert.equal(turn.claude.length, 1);
  });
});

test("a quiz he changes his mind about ending carries on", async () => {
  await inHouse(async (house) => {
    await house.say("quiz me");
    const turn = await house.say("Stop the quiz, no wait, keep going.");
    assert.doesNotMatch(turn.said.join(" "), /Quiz stopped/);
  });
});

test("a new order after the change of mind is still done, and so is a plain one", async () => {
  for (const [said, path] of [["Gaming mode, no, coding mode.", "/mode"], ["Lights red, no, sorry, blue.", "/lights/set"], ["Show me the weather, no wait, show me the trains.", "/wall/page"], ["Make the lights blue, it's dark in here.", "/lights/set"]]) {
    await inHouse(async (house) => assert.deepEqual(done(await house.say(said)), [path], said));
  }
});

test("a stop taken back still stops", async () => {
  await inHouse(async (house) => assert.deepEqual((await house.say("Stop the door, no it's fine, let it go.")).said, ["The door isn't moving."]));
});
