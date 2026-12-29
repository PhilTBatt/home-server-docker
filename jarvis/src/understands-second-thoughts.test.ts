import assert from "node:assert/strict";
import { test } from "node:test";
import { doneIn, tried } from "./any-words.js";
import { openHouse } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";
import { haltIn, haltOnly, plainHaltIn } from "./stopping.js";

const pages = await hubsPages();

async function left(...lines: readonly string[]): Promise<void> {
  for (const said of lines) {
    const { claude, did } = await tried("lights-power", said, { pages });
    assert.ok(claude, `${said} => ${did}`);
  }
}

async function does(lines: Readonly<Record<string, readonly RegExp[]>>): Promise<void> {
  for (const [said, wanted] of Object.entries(lines)) {
    const { did } = await tried("lights-power", said, { pages });
    for (const one of wanted) assert.match(did, one, said);
  }
}

test("a no with no comma before it still takes the ask back", async () => {
  await left("Turn the lights off no I can't see", "Projector on no it's too late", "I'm going to bed no I'm still up", "I've fed the dogs no I'm lying", "Dim the lights I've changed my mind", "I've fed the dogs that's a lie");
});

test("lights and modes that are only talked about aren't changed", async () => {
  await left("There's bedtime mode gaming mode coding mode", "In gaming mode the lights go red music plays", "Bedtime mode's lights off", "He sat there lights off music on", "Tomorrow lights off music on", "Turn the music on at nine turn the lights off", "We have the lights on not off", "I just gave the dogs", "Put him to sleep with the bedroom telly on");
  await does({ "Lights off music on": [/"on":false/, /spotify\/play/], "I gave the dogs their tea": [/POST \/dogs/] });
});

test("a room's name before its light isn't the start of another ask", async () => {
  await does({
    "Put the kitchen light off and the bedroom light on": [/"kitchen light","on":false/, /"bedroom light","on":true/],
    "Turn the desk light off and the bedroom light on": [/"desk light","on":false/, /"bedroom light","on":true/],
  });
});

test("a correction never turns off what it names, or loses what was to be added", async () => {
  await left("Turn the lights off, no, drive mode", "Add bread to the shopping list, no, the build list");
});

test("an um before an ask for a list changes nothing", async () => {
  await does({ "Um, add a hook to the print list.": [/"text":"a hook"/], "Um add milk to the shopping list": [/"text":"milk"/] });
  await left("Um, Priya add a hook to the print list.");
});

test("a flustered no stops what moves and still puts the last thing right", async () => {
  assert.ok(haltIn("No no no, turn them off") && !plainHaltIn("No no no, turn them off") && !haltOnly("No no no, turn them off"));
  assert.ok(haltOnly("Stop stop stop") && haltOnly("No no no no"));
  const house = await openHouse({ pages });
  try {
    await house.say("turn the lights on");
    house.later(5_000);
    const { did } = doneIn(await house.say("No no no, turn them off"));
    assert.match(did, /"on":false/);
  } finally {
    await house.end();
  }
});

test("a long run of corrections is given up on quickly", async () => {
  const long = Array(12).fill("turn the lights off, no, the telly").join(", no, ");
  await left(long);
});

test("a misheard word never takes away a stop", async () => {
  const lines = ["stop them robots", "stop them robots, it's on my foot", "hes on my foot stop", "theyre in the way stop", "youve hit the wall stop", "weve crashed stop", "ummm you're hurting me, stop", "uhhh it's on my foot stop", "jarv it's on my foot stop", "uhhh that's enough stop", "get orf stop", "robot stopit stop", "the door stopit stop"];
  for (const said of lines) {
    assert.ok(haltIn(said), said);
    assert.match((await tried("drive-off", said, { pages })).did, /POST \/drive\/stop/, said);
  }
  for (const said of ["Turn the light off, no, Let's have drive mode off.", "Turn the light off, no, Let's have the cameras off."]) assert.match((await tried("drive-off", said, { pages })).did, /POST \/drive\/stop/, said);
});

test("plain orders with a few more words round them still work", async () => {
  await does({
    "Go on, turn the lights off": [/^POST \/lights\/set \{"target":"lights","on":false\}$/],
    "Put the music on pause for a bit": [/^POST \/spotify\/pause$/],
    "Can we have the printer's light on?": [/^POST \/printer\/light/],
    "I said turn the lights off": [/"on":false/],
    "I've got to go into the office tomorrow": [/"office":true/],
    "I'm working from home, no, I'm going into the office tomorrow": [/"office":true/],
    "I'd like you to find my phone": [/POST \/phone\/find/],
    "Let me add milk to the shopping list": [/"text":"milk"/],
    "Add carrots, no, not carrots, cabbage to the shopping list": [/"text":"cabbage"/],
  });
  assert.match((await tried("stop-ring", "Stop ringing it, I've got it here", { pages })).did, /POST \/phone\/found/);
  assert.match((await tried("not-now", "I'm in the middle of a match, not now", { pages })).did, /say later/);
  assert.match((await tried("page-mode-cancel", "Go on, cancel it.", { pages })).did, /page mode cancel/);
});

test("a stop that didn't get through is said on the phone, whatever else he asked", async () => {
  const house = await openHouse({ pages });
  try {
    house.hub.driving = true;
    house.trouble("error");
    assert.match((await house.phone("Whoa there, what time is it")).said.join(" "), /I couldn't get through to the robot or the door/);
    house.trouble("none");
    const { said, asks } = await house.phone("Whoa there, what time is it");
    assert.ok(asks.some((ask) => ask.path === "/drive/stop"));
    assert.doesNotMatch(said.join(" "), /couldn't get through/);
  } finally {
    await house.end();
  }
});
