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

async function leftToClaude(lines: readonly string[]): Promise<void> {
  for (const said of lines) {
    await inHouse(async (house) => {
      const turn = await house.say(said);
      assert.deepEqual(done(turn), [], said);
      assert.equal(turn.claude.length, 1, said);
      assert.ok(turn.claude[0].startsWith(said), said);
    });
  }
}

test("an order he takes back without saying no is left to Claude in his own words", async () => {
  await leftToClaude(["Gaming mode, not yet though.", "Turn the projector off, just not right now.", "Dim the lights, I've changed my mind.", "Make the lights blue, I take that back.", "Show me the map, not today.", "Turn the lights off, sorry that was for Sam.", "Dim the lights, I was talking to Priya.", "Projector on, or should I.", "Coding mode, that wasn't for you.", "Goodnight, no I'm still up.", "Film scene, you know what, it's fine."]);
});

test("an order there is no need for is left to Claude", async () => {
  await leftToClaude(["Turn the lights off, they're already off.", "Turn the projector off, we're still watching.", "Lights off, oh Sam's done it."]);
});

test("him saying what he is about to do, or asking himself, is no order", async () => {
  await leftToClaude(["Let me just turn the projector off.", "I need to go and dim the lights.", "Shall I turn the lights off.", "Put the wall on the projector eventually."]);
});

test("a saying that begins like an order is no order", async () => {
  await leftToClaude(["I'm up for it.", "I'm up to here with this.", "I'm back to work.", "Room to breathe.", "I'm leaving it for now."]);
});

test("a reason after an order leaves it an order, and so does a new one after a change of mind", async () => {
  for (const [said, path] of [["Turn the lights off, Sam's asleep.", "/lights/set"], ["Pause the music, I'm on the phone.", "/spotify/pause"], ["Dim the lights, it's too bright.", "/lights/set"], ["Turn the lights off, I've changed my mind, make them red.", "/lights/set"], ["Let me see the weather.", "/wall/page"], ["I'm going to bed.", "/mode"]]) {
    await inHouse(async (house) => assert.deepEqual(done(await house.say(said)), [path], said));
  }
});

test("a real stop still stops, whatever comes after it", async () => {
  for (const said of ["Stop the robot, I was talking to Sam.", "Stop the robot, not yet though.", "Let me just stop the robot."]) {
    await inHouse(async (house) => {
      const turn = await house.say(said);
      assert.equal(turn.claude.length, 0, said);
      assert.match(turn.said.join(" "), /robot's stopped|Drive mode's off/, said);
    });
  }
});
