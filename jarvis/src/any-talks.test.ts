import assert from "node:assert/strict";
import { test } from "node:test";
import { allTalks, talkThrough, type TurnResult } from "./any-talks.js";
import { hubsPages } from "./stand-in-pages.js";

const talks = allTalks();
const pages = await hubsPages();
const results: TurnResult[][] = [];
for (const talk of talks) results.push(await talkThrough(talk, { pages }));
const turns = results.flat();
const line = (turn: TurnResult): string => `${turn.title} ${turn.at}: ${turn.said} => ${turn.did} (${turn.words}), not ${turn.wanted} (${turn.wantedWords})`;

test("at least 60 whole conversations of five to twelve turns are on the list", () => {
  assert.ok(talks.length >= 60, String(talks.length));
  assert.deepEqual(talks.filter((talk) => talk.turns.length < 5 || talk.turns.length > 12).map((talk) => `${talk.title}: ${talk.turns.length}`), []);
  assert.equal(new Set(talks.map((talk) => talk.title)).size, talks.length, "two conversations have the same title");
});

test("talking to him all the way through never gets something done, or said, that the plain set phrases wouldn't", () => {
  assert.deepEqual(turns.filter((turn) => turn.fate === "wrong").map(line), []);
});

test("he keeps up: nearly every turn is done, and what's left goes to Claude", () => {
  const fine = turns.filter((turn) => turn.fate === "right" || turn.mayLeave).length;
  assert.ok(fine / turns.length > 0.95, `${fine} of ${turns.length}`);
  const whole = results.filter((talk) => talk.every((turn) => turn.fate === "right" || turn.mayLeave)).length;
  assert.ok(whole / results.length > 0.75, `${whole} of ${results.length} all the way through`);
});
