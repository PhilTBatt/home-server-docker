import assert from "node:assert/strict";
import { test } from "node:test";
import { openHouse } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";

const pages = await hubsPages();

async function done(said: string): Promise<{ did: string[]; claude: number }> {
  const house = await openHouse({ pages });
  try {
    const turn = await house.say(said);
    return { did: turn.asks.filter((ask) => ask.method !== "GET").map((ask) => `${ask.path} ${JSON.stringify(ask.body ?? null)}`), claude: turn.claude.length };
  } finally {
    await house.end();
  }
}

const together: readonly [string, readonly string[]][] = [
  ["gaming mode lights blue and pause the music", ["gaming mode", "make the lights blue", "pause the music"]],
  ["quiet mode on lights off", ["quiet mode", "turn the lights off"]],
  ["lights off music off projector off", ["turn the lights off", "pause the music", "turn the projector off"]],
  ["show me my games and then keep that up for an hour", ["show me my games", "keep this up for an hour"]],
  ["let it go now and go back and lights on", ["let it go", "go back", "turn the lights on"]],
  ["music back on and skip this one its rubbish", ["resume the music", "next song"]],
  ["close the page and pause the music ive got a call", ["go back", "pause the music"]],
  ["goodnight lights off projector off", ["goodnight", "turn the lights off", "turn the projector off"]],
  ["the dogs have had their tea and theyve been out for a walk", ["i've fed the dogs", "i've walked the dogs"]],
];

test("two or three things in one breath are all done, in order, with or without stops between them", async () => {
  for (const [said, asks] of together) {
    const wanted: string[] = [];
    for (const ask of asks) if (!/^keep/.test(ask)) wanted.push(...(await done(ask)).did);
    const { did, claude } = await done(said);
    assert.equal(claude, 0, said);
    assert.deepEqual(asks.some((ask) => /^keep/.test(ask)) ? did.filter((one) => !one.startsWith("/wall/pin ")) : did, wanted, said);
    if (asks.some((ask) => /^keep/.test(ask))) assert.match(did.at(-1) ?? "", /^\/wall\/pin .*60/, said);
  }
});

test("a run of asks with one part he can't do himself goes to Claude whole", async () => {
  for (const said of ["im away until friday lights off and telly off", "unlock the door lights off", "lights off print the bracket", "turn off the lights order some milk", "turn the music down lights down", "when I pause the music turn the lights off", "what time do the lights go off", "he left the lights on the telly on", "close the page lights blue and ring my dentist"]) {
    const { did, claude } = await done(said);
    assert.deepEqual(did, [], said);
    assert.equal(claude, 1, said);
  }
});
