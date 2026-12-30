import assert from "node:assert/strict";
import { test } from "node:test";
import { openHouse, type Turn } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";

const pages = await hubsPages();
const did = (turn: Turn): string[] => turn.asks.filter((ask) => ask.method === "POST").map((ask) => ask.path);

async function heard(said: string): Promise<Turn> {
  const house = await openHouse({ pages });
  try {
    return await house.say(said);
  } finally {
    await house.end();
  }
}

async function same(said: string, phrase: string): Promise<void> {
  const [other, plain] = [await heard(said), await heard(phrase)];
  assert.equal(other.claude.length, 0, said);
  assert.deepEqual(other.asks, plain.asks, said);
  assert.deepEqual(other.said, plain.said, said);
}

async function leftAlone(said: string): Promise<void> {
  const turn = await heard(said);
  assert.deepEqual(did(turn), [], said);
  assert.equal(turn.claude.length, 1, said);
}

test("everyday words for the music, his voice and the server do what the set phrase does", async () => {
  await same("I'm not into this song, skip it", "next song");
  await same("Put your voice at 60", "set your volume to 60");
  await same("Everyone's asleep, keep your voice down", "speak quieter");
  await same("Just wondering how the server's doing", "how's the server");
});

test("a list, a note and a page kept up are understood in other words", async () => {
  await same("Put a coat hook on the list of things to print", "add a coat hook to the print list");
  await same("Add tea bags to the shopping list, Travis", "add tea bags to the shopping list");
  await same("Tea bags need to go on the d i y list", "add tea bags to the diy list");
  await same("Keep it up on the wall like twenty minutes", "keep this up for 20 minutes");
  await same("Don't take the trains down until I've gone", "keep the trains up until i leave");
});

test("the slideshow can be shuffled or timed in other words", async () => {
  await same("Shuffle the network pages", "show me the network pages shuffled");
  await same("Data pages, two minutes each", "show me the data pages every 2 minutes");
  await same("I can't read them, slow down", "go slower");
});

test("bedtime at a time is never bedtime now", async () => {
  await same("Make bedtime 1am", "set bedtime for 1 am");
  await same("Half ten bedtime", "bedtime at half ten");
  for (const said of ["That one for bedtime", "Bedtime in 10 minutes", "Bedtime story at 11"]) await leftAlone(said);
});

test("the same words said the other way round do nothing", async () => {
  await same("Not this, next song", "next song");
  for (const said of ["Don't skip this song", "Not the next song", "I don't like this song", "I missed the last song", "Don't go slower", "It's not slow", "Never let it go", "Don't keep the trains up until I leave", "Don't shuffle the data pages", "Hold that a minute", "Turn your voice up by 10", "How come you woke me up", "Mum's asleep", "I'm not doing that again", "I couldn't do anything this week", "Take the hook off the list of things to print"]) await leftAlone(said);
});
