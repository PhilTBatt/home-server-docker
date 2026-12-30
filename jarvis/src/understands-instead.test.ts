import assert from "node:assert/strict";
import { test } from "node:test";
import { openHouse } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";

const pages = await hubsPages();

async function done(said: string): Promise<{ did: string[]; claude: number }> {
  const house = await openHouse({ pages });
  try {
    const turn = await house.say(said);
    return { did: turn.asks.filter((ask) => ask.method === "POST").map((ask) => `${ask.path} ${JSON.stringify(ask.body)}`), claude: turn.claude.length };
  } finally {
    await house.end();
  }
}

test("when he changes his mind in the same breath, only what he ended up wanting is done", async () => {
  for (const [said, like] of [
    ["Lights off, no we need to see the crisps, lights at thirty percent.", "Set the lights to 30 percent."],
    ["Lights off as well. Actually not off, dim.", "Dim the lights."],
    ["Show me tonight's weather, no, tomorrow's.", "Show me tomorrow's weather."],
    ["Put the wall on the spare room, no, on the projector.", "Put the wall on the projector."],
    ["Bedroom telly on and lights on, no not the lights, just the telly.", "Turn on the bedroom TV."],
    ["Bedtime at ten, no, eleven.", "Bedtime at eleven."],
    ["Lights off and music off, no, just lights off, leave the music.", "Turn the lights off."],
  ]) assert.deepEqual((await done(said)).did, (await done(like)).did, said);
});

test("this one, not that one, shows this one", async () => {
  for (const [said, like] of [["Show me the weather for tomorrow not tonight.", "Show me tomorrow's weather."], ["Show me tonight's weather not the week.", "Show me tonight's weather."]]) assert.deepEqual((await done(said)).did, (await done(like)).did, said);
});

test("a change of mind he can't be sure of does nothing by itself", async () => {
  for (const said of ["Lights off, no leave them on actually.", "Turn the lights on, not the desk lamp.", "Lights off, no, I'm going to sleep in a bit."]) assert.deepEqual(await done(said), { did: [], claude: 1 }, said);
});
