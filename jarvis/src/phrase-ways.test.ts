import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { phrasesListed } from "./live-facts.js";
import { phraseToolDescription } from "./phrase-tool.js";
import { ownTools, phraseList, phraseWays, wayOf, wayOfId } from "./phrase-ways.js";
import { phrases } from "./phrases.js";

const config = readFileSync(new URL("../src/config.ts", import.meta.url), "utf8");
const everything = Object.fromEntries([...config.matchAll(/env\.(JARVIS_[A-Z_]+)/g)].map((found) => [found[1], found[1] === "JARVIS_EARS" ? "wake" : "on"]));

test("every set phrase is in exactly one group, so a new one has to be given a group before it can be used through the tool", () => {
  const listed = Object.values(phraseWays).flat() as string[];
  assert.equal(new Set(listed).size, listed.length, "none is in two groups");
  assert.deepEqual(phrases.map((phrase) => phrase.id).filter((id) => !listed.includes(id)), [], "add it to phraseWays in jarvis/src/phrase-ways.ts");
  assert.deepEqual(listed.filter((id) => !phrases.some((phrase) => phrase.id === id)), [], "a phrase that's gone");
});

test("the ones only Phil can say, and the ones that need his yes, are the ones he chose", () => {
  assert.deepEqual([...phraseWays.never].sort(), ["cant-do-clear", "conversation", "forget-page", "guest-off", "guest-on", "keep-page", "list-clear", "lockdown", "lockdown-undo", "page-mode", "review-bin", "routine", "stop-listening"]);
  assert.deepEqual([...phraseWays.asks].sort(), ["away", "away-until", "day-off"]);
});

test("whatever wording catches a phrase, the tool sees its group, and the strictest one when two fit", () => {
  for (const phrase of phrases) {
    const way = wayOfId(phrase.id);
    for (const said of phrase.says) {
      const seen = wayOf(said);
      if (phrase.id === "routine") continue;
      if (way === "never" || way === "asks") assert.equal(seen, way, `${phrase.id}: ${said}`);
      else assert.ok(seen !== null && seen !== "asks", `${phrase.id}: ${said}: ${seen}`);
    }
  }
  assert.equal(wayOf("Guest mode."), "never");
  assert.equal(wayOf("I'm off tomorrow"), "asks");
  assert.equal(wayOf("Cancel my day off tomorrow"), "does");
  assert.equal(wayOf("gaming mode for the next hour"), "does");
  assert.equal(wayOf("make me a sandwich"), null);
});

test("the list has what he can do with the settings that are on, never what only Phil can, and leaves out what has a tool of its own", () => {
  const all = phraseList(everything);
  const ids = new Set([...phraseWays.does, ...phraseWays.asks, ...phraseWays.after]);
  assert.equal(all.length, ids.size);
  for (const id of [...phraseWays.never, ...phraseWays.none]) {
    const phrase = phrases.find((one) => one.id === id);
    assert.ok(!all.some((line) => line.endsWith(`: ${phrase?.does}`)), id);
  }
  assert.ok(all.includes("[gaming, coding or bedtime] mode for [any time]: switch mode for a while, then back"), all.join("\n"));
  assert.ok(all.some((line) => line.startsWith("find my phone: ")) && all.some((line) => line.startsWith("stop ringing my phone: ")));
  assert.ok(all.includes("done: mark the reminder he just said done, within 5 minutes of a reminder"));
  const without = phraseList(everything, Object.values(ownTools));
  assert.equal(without.length, all.length - Object.keys(ownTools).length);
  assert.deepEqual(phraseList({}), []);
  assert.ok(!phraseList({ JARVIS_EARS: "wake", JARVIS_HUB_TOOLS: "on" }).some((line) => line.includes("gaming")), "not with modes off");
});

test("the list goes in his instructions, since the engine cuts a tool's description at 4,096 characters, and both stay small and name no settings", () => {
  const list = phrasesListed(phraseList(everything));
  assert.ok(list.length > 4_096 && list.length < 8_500, String(list.length));
  assert.ok(phraseToolDescription.length < 4_096, String(phraseToolDescription.length));
  for (const line of phraseList(everything)) assert.ok(!phraseToolDescription.includes(line) && list.includes(`\n- ${line}`), line);
  assert.ok(!/JARVIS_|WALL_/.test(list + phraseToolDescription), "no setting names in them");
});
