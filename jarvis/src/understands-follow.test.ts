import assert from "node:assert/strict";
import { test } from "node:test";
import { openHouse } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";

const pages = await hubsPages();

async function tookAs(first: readonly string[], said: string): Promise<string | null> {
  const house = await openHouse({ pages });
  try {
    for (const line of first) await house.say(line);
    const turn = await house.say(said);
    return turn.claude.length > 0 ? null : (/took it as "([^"]*)"/.exec(turn.notes)?.[1] ?? "just what he said");
  } finally {
    await house.end();
  }
}

test("a few words straight after the last thing are read against it", async () => {
  for (const [first, said, meant] of [
    ["turn the lights on", "Bit less, my eyes.", "dim the lights"],
    ["set the music volume to 30", "Bit less.", "music volume 20"],
    ["dim the lights", "Nah, the other way.", "brighten the lights"],
    ["make the lights blue", "Nah, looks like a fish tank, make them white.", "make the lights white"],
    ["turn the lamps on", "Led strip an all.", "turn the led strip on"],
    ["next song", "And this one.", "next song"],
    ["next song", "Go back, I liked that one.", "previous song"],
    ["gaming mode", "Actually make it two hours.", "gaming mode for 2 hours"],
    ["turn the bedroom tv on", "Nah, other one.", "turn the spare room tv on"],
    ["turn the projector on", "Wall on it.", "open the hub on the projector"],
    ["show me my trains", "And the weather.", "show me the weather"],
    ["show me the weather", "Tomorrow's.", "tomorrow's weather"],
    ["show me the moon", "Space station.", "show me the space station"],
    ["show me my calendar", "Swap it for the weather.", "show me the weather"],
    ["add milk to the shopping list", "Oh and paint, that's for the diy one.", "add paint to the diy list"],
  ]) assert.equal(await tookAs([first], said), meant, `${first} | ${said}`);
});

test("at the bench, the next wire and the next missing part need only their names", async () => {
  assert.equal(await tookAs(["walk me through my circuit", "where's the red wire go"], "Green one."), "show me the green wire");
  assert.equal(await tookAs(["carry on with my build", "I haven't got a 220"], "Or black wire, none of that either."), "i haven't got any black wire");
  assert.equal(await tookAs(["carry on with my build", "I haven't got a 220"], "And no sugar."), null);
});

test("words that could mean two things, or be for somebody else, are left to Claude", async () => {
  for (const [first, said] of [
    ["turn the bedroom tv off", "Projector instead."],
    ["dim the lights", "Bit less."],
    ["turn the lights off", "Bit less."],
    ["turn the lights on", "More tea."],
    ["turn the lights on", "Other way."],
    ["gaming mode", "An hour ago."],
    ["next song", "And this is Sam."],
    ["show me the weather", "Dinner time."],
    ["show me my calendar", "Swap it for a biscuit."],
    ["add milk to the shopping list", "And Sam, that's for the diy one."],
    ["add milk to the shopping list", "Paint, that's for the diy one."],
    ["add milk to the shopping list", "Space station."],
  ]) assert.equal(await tookAs([first], said), null, `${first} | ${said}`);
});
