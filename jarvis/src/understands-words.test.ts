import assert from "node:assert/strict";
import { test } from "node:test";
import { openHouse } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";

const pages = await hubsPages();
const looking = /^GET \/(?:wall\/(?:looking|pages|sets)|mode)$/;

async function did(said: string): Promise<{ asks: string[]; claude: string[]; said: string }> {
  const house = await openHouse({ pages });
  try {
    const turn = await house.say(said);
    return { asks: turn.asks.map((ask) => `${ask.method} ${ask.path} ${JSON.stringify(ask.body)}`).filter((ask) => !looking.test(ask.split(" ").slice(0, 2).join(" "))), claude: turn.claude, said: turn.said.join(" ") };
  } finally {
    await house.end();
  }
}

const same: readonly [string, string][] = [
  ["Show us the weather for two minutes.", "Show me the weather for two minutes."],
  ["Bring the road map up.", "Show me the roadmap."],
  ["Um show me, show me the back ups.", "Show me the backups."],
  ["Show me the cue.", "Show me the queue."],
  ["Turn them lights off.", "Turn the lights off."],
  ["Turn of the lights.", "Turn the lights off."],
  ["Turn the lights blew, blue.", "Turn the lights blue."],
  ["Turn the project her on.", "Turn the projector on."],
  ["Cheers Travis, lights off.", "Turn the lights off."],
  ["Turn the lights on Jervis I can't see.", "Turn the lights on."],
  ["Where's me phone, find me phone.", "Find my phone."],
  ["Summat sounds off, show me the printer.", "Show me the printer."],
  ["Nowt on telly, show me the library.", "Show me the library."],
  ["Gaming mode for three quarters of an hour.", "Gaming mode for 45 minutes."],
  ["Quite mode on.", "Quiet mode on."],
  ["Have them dogs been walked?", "Have the dogs been walked?"],
];

test("a word heard wrong, split in two or said the northern way does what the plain words do", async () => {
  for (const [said, plain] of same) {
    const [one, other] = [await did(said), await did(plain)];
    assert.deepEqual(one.claude, [], said);
    assert.deepEqual(one.asks, other.asks, said);
    assert.equal(one.said, other.said, said);
  }
});

test("the same words in an ordinary sentence do nothing", async () => {
  for (const said of [
    "Turn of the century music is great.",
    "She gave them lights to the neighbours.",
    "They left them lights on at school.",
    "Don't turn them lights off.",
    "There's a road map in the car.",
    "I need a new cue for snooker.",
    "I told Travis it's bedtime.",
    "It's quite dark in here.",
    "The lights are off at the moment.",
    "She lost me phone at work.",
    "Nowt on telly.",
  ]) {
    const turn = await did(said);
    assert.deepEqual(turn.asks, [], said);
    assert.equal(turn.claude.length, 1, said);
  }
});

test("what goes on a list, and what Claude is sent, stay in his words", async () => {
  assert.match((await did("Add a bread board to the shopping list.")).asks.join(), /"bread board"/);
  assert.match((await did("What's the wevver like in Peru?")).claude[0] ?? "", /wevver/);
});

test("a wording that needs exact words isn't mended into them", async () => {
  for (const said of ["Guessed mode on.", "Lock our hub down.", "Take them eggs off the shopping list.", "Unlock the front door for us."]) assert.deepEqual((await did(said)).asks.filter((ask) => !ask.startsWith("GET ")), [], said);
});
