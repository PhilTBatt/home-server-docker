import assert from "node:assert/strict";
import { test } from "node:test";
import { openHouse, type Turn } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";

const pages = await hubsPages();
const changed = (turn: Turn): string[] => turn.asks.filter((ask) => ask.method === "POST" && !/^\/wall\/(?:looking|pages|sets)$/.test(ask.path)).map((ask) => `${ask.method} ${ask.path}`);

async function heard(said: string): Promise<Turn> {
  const house = await openHouse({ pages });
  try {
    return await house.say(said);
  } finally {
    await house.end();
  }
}

const sameAs: readonly [string, string][] = [
  ["Make the lights a bit brighter I can't see a thing.", "Brighten the lights."],
  ["Switch the light off on the printer.", "Turn the printer light off."],
  ["Shut the projector down.", "Turn the projector off."],
  ["Put the projector on we're watching a film.", "Turn the projector on."],
  ["Give us thirty minutes of gaming mode.", "Gaming mode for 30 minutes."],
  ["Three quarters of an hour of coding mode.", "Coding mode for 45 minutes."],
  ["I've gone and fed the dogs.", "I've fed the dogs."],
  ["We've just had the dogs out for a walk.", "I've walked the dogs."],
  ["I gave the dogs their breakfast.", "I've fed the dogs."],
  ["Back to the music please.", "Resume the music."],
  ["What routine have I got next?", "What's my next routine?"],
];

for (const [said, plain] of sameAs) {
  test(`"${said}" does what "${plain}" does`, async () => {
    const [other, set] = [await heard(said), await heard(plain)];
    assert.deepEqual(other.asks, set.asks);
    assert.deepEqual(other.claude, []);
  });
}

const leftAlone: readonly string[] = [
  "Have them dogs been walked",
  "Have the dogs just been fed?",
  "We're watching a film on the projector.",
  "I've got an hour of gaming left.",
  "Turn the projector down a bit.",
  "I'm not going to work from home tomorrow.",
  "Did we have the dogs out?",
];

for (const said of leftAlone) {
  test(`"${said}" changes nothing`, async () => {
    assert.deepEqual(changed(await heard(said)), []);
  });
}
