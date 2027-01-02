import assert from "node:assert/strict";
import { withoutLeadingThis } from "./code-words.js";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { himselfWords } from "./drive-himself-words.js";
import { phrasesListed } from "./live-facts.js";
import { phraseToolDescription } from "./phrase-tool.js";
import { isSetPhrase, changesThings, droneNone, emailNone, freeAfterOutside, ownTools, phraseList, phraseWays, wayOf, wayOfId } from "./phrase-ways.js";
import { phrases } from "./phrases.js";
import { followedNames, hubThere } from "./twins.js";

const config = readFileSync(new URL("../src/config.ts", import.meta.url), "utf8");
const everything = Object.fromEntries([...[...config.matchAll(/env\.(JARVIS_[A-Z_]+)/g)].map((found) => found[1]), ...followedNames, hubThere].map((name) => [name, name === "JARVIS_EARS" ? "wake" : "on"]));

test("every set phrase is in exactly one group, so a new one has to be given a group before it can be used through the tool", () => {
  const listed = [...Object.values(phraseWays).flat(), ...emailNone, ...droneNone] as string[];
  assert.equal(new Set(listed).size, listed.length, "none is in two groups");
  assert.deepEqual(phrases.map((phrase) => phrase.id).filter((id) => !listed.includes(id)), [], "add it to phraseWays in jarvis/src/phrase-ways.ts");
  assert.deepEqual(listed.filter((id) => !phrases.some((phrase) => phrase.id === id)), [], "a phrase that's gone");
});

test("the ones only Phil can say, and the ones that need his yes, are the ones he chose", () => {
  assert.deepEqual([...phraseWays.never].sort(), ["cant-do-clear", "conversation", "drive-himself", "drive-on", "fault-report", "favourite-add", "favourite-remove", "forget-page", "guest-off", "guest-on", "keep-page", "list-clear", "lockdown", "lockdown-undo", "page-mode", "review-bin", "routine", "routine-run-after-all", "stop-listening"]);
  assert.deepEqual([...phraseWays.asks].sort(), ["away", "away-until", "day-off"]);
  for (const said of himselfWords) assert.equal(wayOf(said), "never", `${said}: no tool of Claude's may send the robot off`);
});

test("what has a tool of his own that asks first is in a group of its own, off the list, and every phrase that's free after someone else's words is a real one Claude can use", () => {
  assert.deepEqual([...phraseWays.tools].sort(), ["list-remove", "reminder-cancel", "reminder-stop", "that-phone"]);
  for (const id of phraseWays.tools) assert.ok(!phraseList(everything).some((line) => line.endsWith(`: ${phrases.find((one) => one.id === id)?.does}`)), id);
  for (const id of freeAfterOutside) assert.ok(([...phraseWays.does, "research-findings", "email-important"] as string[]).includes(id), id);
  for (const [said, changes] of [["gaming mode", true], ["set the alarm volume to 10", true], ["undo that", true], ["note this buy milk", true], ["what's your volume", false], ["train times", false], ["what did you find", false], ["faster", false], ["stop ringing my phone", false], ["go on", false], ["stop", false], ["keep the calendar up for 12 hours", true], ["words that fit nothing", true]] as const) assert.equal(changesThings(said), changes, said);
});

test("whatever wording catches a phrase, the tool sees its group, and the strictest one when two fit", () => {
  for (const phrase of phrases) {
    const way = wayOfId(phrase.id);
    for (const said of phrase.says) {
      const seen = wayOf(said);
      if (phrase.id === "routine") continue;
      if (way === "never" || way === "asks" || way === "tools") assert.equal(seen, way, `${phrase.id}: ${said}`);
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
  for (const id of [...phraseWays.never, ...phraseWays.none, ...emailNone, ...droneNone]) {
    const phrase = phrases.find((one) => one.id === id);
    assert.ok(!all.some((line) => line.endsWith(`: ${phrase?.does}`)), id);
  }
  assert.ok(all.includes("[gaming, coding or bedtime] mode for [any time]: switch mode for a while, then back"), all.join("\n"));
  assert.ok(all.some((line) => line.startsWith("find my phone: ")) && all.some((line) => line.startsWith("stop ringing my phone: ")));
  assert.ok(all.includes("done: mark the reminder he just said done, within 5 minutes of a reminder"));
  const without = phraseList(everything, Object.values(ownTools));
  assert.equal(without.length, all.length - Object.keys(ownTools).length);
  assert.deepEqual(phraseList({}), []);
  assert.ok(all.includes("next page: go to the next page") && all.includes("previous page: go back a page"), "never a bare next or previous, which do nothing to a page with no slideshow on");
  const modes = (hub: string) => phraseList({ JARVIS_EARS: "wake", HUB: hub }).some((line) => line.includes("gaming"));
  assert.deepEqual([modes("on"), modes("off")], [true, false], "the modes come with the hub's tools, and not without them");
  assert.ok(!phraseList({ JARVIS_EARS: "wake", HUB: "on" }).some((line) => line.includes("the dogs were fed")), "not with the dog log off");
});

test("with the hub's email reader off the email phrases are none of his: not on the list, not known to the tool, and not set phrases when he says one", () => {
  const off = ["EMAIL_READER"];
  const email = phrases.filter((phrase) => phrase.hub?.includes("EMAIL_READER") === true);
  const shared = phrases.filter((phrase) => !email.includes(phrase)).flatMap((phrase) => phrase.says);
  const says = email.flatMap((phrase) => phrase.says).filter((said) => !shared.includes(said));
  assert.ok(says.length > 15);
  for (const said of says) {
    assert.ok(isSetPhrase(said) && wayOf(said) !== null, said);
    assert.deepEqual([isSetPhrase(said, off), wayOf(said, off), changesThings(said, off)], [false, null, true], said);
  }
  assert.deepEqual([wayOf("gaming mode", off), isSetPhrase("find my phone", off), changesThings("train times", off)], ["does", true, false]);
  const about = (list: string[]) => list.filter((line) => /email|^reply to \[who\]/.test(line)).length;
  assert.deepEqual([about(phraseList(everything)), about(phraseList({ ...everything, EMAIL_READER: "off" }))], [3, 0]);
});

test("the list goes in his instructions, since the engine cuts a tool's description at 4,096 characters, and both stay small and name no settings", () => {
  const list = phrasesListed(phraseList(everything));
  assert.ok(list.length > 4_096 && list.length < 10_600, String(list.length));
  assert.ok(phraseToolDescription.length < 4_096, String(phraseToolDescription.length));
  for (const line of phraseList(everything)) assert.ok(!phraseToolDescription.includes(line) && list.includes(`\n- ${line}`), line);
  assert.ok(!/JARVIS_|WALL_/.test(list + phraseToolDescription), "no setting names in them");
});

test("a leading this is taken as the end of his name only when the rest is one of his set phrases, and nothing else changes", () => {
  assert.equal(withoutLeadingThis("this can you find my phone please", isSetPhrase), "can you find my phone please");
  assert.equal(withoutLeadingThis("This. Stop ringing my phone.", isSetPhrase), "Stop ringing my phone.");
  assert.equal(withoutLeadingThis("This, bedtime mode", isSetPhrase), "bedtime mode");
  for (const said of ["This is the best one yet.", "This weekend, what's the weather?", "this", "This.", "Find my phone this minute", "Is this the right train?", "This time tomorrow, where will I be?"]) assert.equal(withoutLeadingThis(said, isSetPhrase), said, said);
});
