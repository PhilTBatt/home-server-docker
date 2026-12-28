import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { doneIn, wordsFolder } from "./any-words.js";
import { openHouse } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";

const folder = `${wordsFolder}not-for-him/`;
const lines = readdirSync(folder).sort().flatMap((name) => readFileSync(folder + name, "utf8").split("\n").map((line) => line.trim()).filter((line) => line !== "" && !line.startsWith("#")));
const justDone = [null, "turn the desk lamp on", "show me the weather", "next song", "add milk to the shopping list", "gaming mode for an hour"];
const onlyStopping = /^(?:POST \/(?:drive|door)\/stop|POST \/wall\/show\/control \{"do":"stop")|^said: The robot's stopped\.$/;

test("what the room, the telly or half a sentence says never gets anything done, on its own or straight after he's done something", async () => {
  const pages = await hubsPages();
  assert.ok(lines.length >= 700, String(lines.length));
  const set: string[] = [];
  for (const [at, line] of lines.entries()) {
    const first = justDone[at % justDone.length];
    const house = await openHouse({ pages });
    try {
      if (first !== null) await house.say(first);
      house.later(15_000);
      const { claude, did } = doneIn(await house.say(line));
      if (!claude && !/^(?:nothing|Claude)/.test(did) && !onlyStopping.test(did)) set.push(`${first ?? "nothing before"}, then ${line} => ${did}`);
    } finally {
      await house.end();
    }
  }
  assert.deepEqual(set, []);
});
