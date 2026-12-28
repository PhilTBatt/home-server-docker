import assert from "node:assert/strict";
import { test } from "node:test";
import { allThings, runThings, rowsOf } from "./any-words.js";
import { strictPhrases } from "./loose.js";
import { phraseWays, wayOfId } from "./phrase-ways.js";
import { phrases } from "./phrases.js";
import { hubsPages } from "./stand-in-pages.js";

const things = allThings();
const pages = await hubsPages();
const strict = [...phraseWays.never, ...strictPhrases];
const refused = ["email-gone"];
const everyWay = 20;
const everyStrict = 6;
const everyNear = 6;
const mostly = ["lights-power", "lights-level", "music-pause", "music-play", "music-next", "trains", "find-phone", "bedtime", "morning-up", "stop", "door-stop"];
const newlyDone = ["door-stop: stop the door", "two-at-once: turn the lights on, show me the weather and then the trains"];
const knownNear = [
  "lockdown: No lockdown, thanks.",
  "stop-listening: Stop listening to that rubbish, Sam, put some proper music on.",
  "stop-listening: Stop listening to him, Priya, he's winding you up.",
  "whats-new: So what's new, you're always late.",
  "alarm-no: Sam, no, leave it, the dog's got it.",
  "lights-power: No, leave the lights on, I'm still reading.",
];

test("everything he can do by voice is on the list, with at least 40 ways to say it and ten things that sound like it and aren't", () => {
  const listed = new Map(things.map((thing) => [thing.id, thing]));
  assert.equal(listed.size, things.length, "a thing is on the list twice");
  const missing = [...phrases.map((phrase) => phrase.id).filter((id) => id !== "page"), ...pages.filter((page) => page.listed !== false).map((page) => `page:${page.id}`)].filter((id) => !listed.has(id));
  assert.deepEqual(missing, [], "a new set phrase: add it to a file in jarvis/any-words, with 40 ways people really say it and 10 near misses, then run npm run any-words -- its-id");
  const thin = things.filter((thing) => thing.ways.length < 40 || thing.near.length < 10).map((thing) => `${thing.id}: ${thing.ways.length} ways, ${thing.near.length} near misses`);
  assert.deepEqual(thin, []);
  for (const thing of things) assert.equal(thing.ways[0]?.said, thing.ways[0]?.like, `${thing.id} starts with its own set phrase`);
});

const share = things.map((thing) => ({
  ...thing,
  ways: thing.ways.filter((way, at) => way.said === way.like || at % (strict.includes(thing.id) ? everyStrict : mostly.includes(thing.id) ? 5 : everyWay) === 0),
  near: thing.near.filter((_, at) => at % (mostly.includes(thing.id) ? 2 : everyNear) === 0),
}));
const now = await runThings(share, { pages });
const plain = await runThings(share.map((thing) => ({ ...thing, near: [], ways: thing.ways.filter((way) => way.said === way.like || strict.includes(thing.id)) })), { pages, loosely: false });

test("a set phrase said just as it's written does what it always did", () => {
  const minutes = (did: string) => did.replace(/"minutes":\d+|\d\d:\d\d/g, "");
  const was = new Map(plain.ways.filter((way) => way.said === way.like).map((way) => [`${way.id}: ${way.said}`, minutes(way.did)]));
  assert.ok(was.size > 700, String(was.size));
  const changed = now.ways.filter((way) => way.said === way.like && was.get(`${way.id}: ${way.said}`) !== minutes(way.did)).map((way) => `${way.id}: ${way.said}`);
  assert.deepEqual(changed.filter((one) => !newlyDone.includes(one)), []);
});

test("what deletes, spends, unlocks or starts something is never set off by words that didn't set it off before", () => {
  const set = now.ways.filter((way) => way.fate === "right" && way.said !== way.like && strict.includes(way.id) && !refused.includes(way.id));
  assert.ok(set.length > 25, String(set.length));
  const alone = new Set(plain.ways.filter((way) => way.fate === "claude").map((way) => `${way.id}: ${way.said}`));
  assert.deepEqual(set.map((way) => `${way.id}: ${way.said}`).filter((one) => alone.has(one)), []);
});

test("what only sounds like one of them doesn't set it off", () => {
  const set = now.near.filter((one) => one.set && one.did !== null && one.other === null && !/^GET [^|]*$/.test(one.did)).map((one) => `${one.id}: ${one.said}`);
  assert.deepEqual(set.filter((one) => !knownNear.includes(one)), []);
});

test("most ways of asking are done by his own code, and hardly any do something else", () => {
  const own = [...rowsOf(now)].filter(([id]) => !id.startsWith("claude:") && !strict.includes(id));
  const add = (which: "right" | "claude" | "wrong") => own.reduce((all, [, row]) => all + row[which], 0);
  const all = add("right") + add("claude") + add("wrong");
  assert.ok(add("right") / all > 0.75, `${add("right")} of ${all} were done`);
  assert.ok(add("wrong") / all < 0.02, `${add("wrong")} of ${all} did something else`);
  for (const id of mostly) {
    const row = own.find(([one]) => one === id)?.[1];
    assert.ok(row !== undefined && row.right / (row.right + row.claude + row.wrong) >= 0.7, `${id}: ${JSON.stringify(row)}`);
  }
});
