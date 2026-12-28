import assert from "node:assert/strict";
import { test } from "node:test";
import { allThings, before } from "./any-words.js";
import { openHouse, type HubAsk, type Trouble, type Turn } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";

const pages = await hubsPages();
const things = allThings().filter((thing) => !thing.id.startsWith("claude:") && !thing.id.startsWith("no-i-meant"));
const troubles: readonly Trouble[] = ["error", "silent", "off"];
const saysNot = /\b(?:couldn't|can't|isn't|aren't|not|no|nothing|never|won't|off in the hub|switched off)\b/i;
const outOfHisHead = ["walk-again"];

async function saidAs(id: string, said: string, trouble: Trouble): Promise<Turn> {
  const house = await openHouse({ pages });
  try {
    await before[id]?.(house);
    house.later(1_000);
    house.trouble(trouble);
    return await house.say(said);
  } finally {
    await house.end();
  }
}

const theHubs = (turn: Turn): HubAsk[] => turn.asks.filter((ask) => ask.method !== "HERE" && !ask.path.startsWith("/wall/looking"));

test("when the hub gives an error, says nothing or has it switched off, no set phrase claims to have done it", async () => {
  const claimed: string[] = [];
  let tried = 0;
  for (const [at, thing] of things.entries()) {
    const small = /^(?:page|tab):/.test(thing.id);
    for (const [which, trouble] of troubles.entries()) {
      if (small && which !== at % troubles.length) continue;
      for (const like of small ? [thing.ways[0].like] : new Set(thing.ways.map((way) => way.like))) {
        const turn = await saidAs(thing.id, like, trouble);
        if (turn.claude.length > 0 || turn.said.length === 0 || theHubs(turn).length === 0 || outOfHisHead.includes(thing.id)) continue;
        tried++;
        if (!saysNot.test(turn.said.join(" "))) claimed.push(`${trouble}, ${like}: ${turn.said.join(" ")}`);
      }
    }
  }
  assert.ok(tried > 600, String(tried));
  assert.deepEqual(claimed, []);
});

const percent = (level: unknown): string => String(level);
const claims: readonly [RegExp, (path: string, body: Record<string, unknown>) => string[]][] = [
  [/^POST \/lights\/set$/, (_, body) => [String(body.target), body.on === undefined ? "" : body.on === true ? " on" : " off", body.brightness === undefined ? "" : `${percent(body.brightness)} percent`, String(body.colour ?? "")]],
  [/^POST \/projector\/tvs\/[^/]+\/power$/, (path, body) => [path.split("/")[3].replace(/-/g, " "), body.on === true ? " on" : " off"]],
  [/^POST \/projector\/power$/, (_, body) => ["projector", body.on === true ? " on" : " off"]],
  [/^POST \/spotify\/volume$/, (_, body) => ["music", `${percent(body.percent)}%`]],
  [/^POST \/mode$/, (_, body) => (body.mode === "normal" ? [] : [String(body.mode)])],
  [/^POST \/lists\/[^/]+\/items$/, (_, body) => [String(body.text)]],
  [/^POST \/roadmap\/asked$/, (_, body) => [String(body.words)]],
  [/^POST \/print-list$/, (_, body) => [String(body.text)]],
  [/^POST \/dogs$/, (_, body) => [String(body.what)]],
  [/^POST \/scenes\/[^/]+\/set$/, (path) => [path.split("/")[2]]],
  [/^POST \/printer\/light$/, (_, body) => ["light", body.on === true ? " on" : " off"]],
];

test("what he says he's done is what the hub was asked, said the usual way or any other", async () => {
  const wrong: string[] = [];
  let checked = 0;
  for (const thing of things) {
    if (!/^(?:lights-|tv-power|projector-|printer-light|room-scene|music-volume|gaming|coding|bedtime$|mode-for|list-add|print-add|build-add|dogs-(?:fed|walked)$|two-at-once)/.test(thing.id)) continue;
    for (const way of thing.ways.filter((one, at) => one.said === one.like || at % 6 === 0)) {
      const turn = await saidAs(thing.id, way.said, "none");
      if (turn.claude.length > 0) continue;
      const said = turn.said.join(" ").toLowerCase();
      if (/^i don't know a\b/.test(said)) continue;
      for (const ask of theHubs(turn)) {
        const wants = claims.find(([route]) => route.test(`${ask.method} ${ask.path}`))?.[1](ask.path, (ask.body ?? {}) as Record<string, unknown>);
        if (wants === undefined) continue;
        checked++;
        const missing = wants.filter((one) => !said.includes(one.toLowerCase()));
        if (missing.length > 0) wrong.push(`${way.said}: ${turn.said.join(" ")}, but the hub was asked ${ask.path} ${JSON.stringify(ask.body)}`);
      }
    }
  }
  assert.ok(checked > 250, String(checked));
  assert.deepEqual(wrong, []);
});
