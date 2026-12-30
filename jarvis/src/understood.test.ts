import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { allThings, runThings } from "./any-words.js";
import { strictPhrases } from "./loose.js";
import { phraseWays } from "./phrase-ways.js";
import { hubsPages } from "./stand-in-pages.js";

const things = allThings(fileURLToPath(new URL("../any-words/understood/", import.meta.url)));
const strict = [...phraseWays.never, ...strictPhrases];
const share = things.map((thing) => ({
  ...thing,
  ways: thing.ways.filter((way, at) => way.said === way.like || at % 4 === 0),
  near: thing.near.filter((_, at) => strict.includes(thing.id) || at % 3 === 0),
}));
const done = await runThings(share, { pages: await hubsPages() });

test("what he's been taught to understand, he still does", () => {
  const ways = done.ways.filter((way) => way.said !== way.like);
  assert.ok(ways.length > 250, String(ways.length));
  assert.deepEqual(ways.filter((way) => way.fate !== "right").map((way) => `${way.id}: ${way.said} => ${way.did}`), []);
});

test("what he's been taught to leave alone, he still does", () => {
  assert.ok(done.near.length > 300, String(done.near.length));
  const acted = (did: string | null) => did !== null && !did.startsWith("nothing");
  assert.deepEqual(done.near.filter((near) => near.set || (near.other === null && acted(near.did))).map((near) => `${near.id}: ${near.said} => ${near.did}`), []);
});
