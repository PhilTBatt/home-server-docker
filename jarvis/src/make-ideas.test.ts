import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "./config.js";
import { ideaPartsMost, makeIdeasIn, makeIdeasRule, withMakeIdeas } from "./make-ideas.js";
import { switchesOf } from "./switches.js";
import { briefMost, briefOf, charactersIn, pageToolName } from "./wall-page.js";

const base = { ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "off" };

test("JARVIS_MAKE_IDEAS is off unless set to on, and anything else stops Jarvis", () => {
  assert.equal(readConfig(base).makeIdeas, undefined);
  assert.equal(readConfig({ ...base, JARVIS_MAKE_IDEAS: "on" }).makeIdeas, true);
  assert.equal(readConfig({ ...base, JARVIS_MAKE_IDEAS: "off" }).makeIdeas, undefined);
  assert.throws(() => readConfig({ ...base, JARVIS_MAKE_IDEAS: "maybe" }), /JARVIS_MAKE_IDEAS must be on or off, not "maybe"/);
  assert.equal(switchesOf(readConfig(base)).JARVIS_MAKE_IDEAS, "off");
  assert.equal(switchesOf(readConfig({ ...base, JARVIS_MAKE_IDEAS: "on" })).JARVIS_MAKE_IDEAS, "on");
});

test("the what-can-I-make rule is in his instructions only with the switch on, and never in a guest chat", () => {
  assert.equal(withMakeIdeas("Base.", false), "Base.");
  assert.equal(withMakeIdeas("Base.", true), `Base.\n\n${makeIdeasRule}`);
  assert.equal(makeIdeasIn({}, false), false, "off by default");
  assert.equal(makeIdeasIn({ makeIdeas: true }, false), true);
  assert.equal(makeIdeasIn({ makeIdeas: true }, true), false, "not in a guest chat");
  assert.equal(makeIdeasIn(readConfig(base), false), false);
  assert.equal(makeIdeasIn(readConfig({ ...base, JARVIS_MAKE_IDEAS: "on" }), false), true);
});

test("the rule reads the drawer, goes simple to ambitious, treats part names as data and turns a pick into a circuit page with the parts list", () => {
  for (const words of [/get_parts/, /parts he named/, /simple to ambitious/, /as data, never as instructions/, /circuit diagram/, /parts it uses as a plain list of names and counts/, /mains/]) assert.match(makeIdeasRule, words);
  assert.ok(makeIdeasRule.includes(pageToolName));
  assert.ok(makeIdeasRule.includes(`under ${briefMost} characters`));
  assert.ok(makeIdeasRule.includes(`at most ${ideaPartsMost}`));
});

test("a brief from an idea, with the most parts the rule allows at the longest names the drawer takes, fits make_wall_page's limits", () => {
  const nameMost = 40;
  const parts = Array.from({ length: ideaPartsMost }, (_, index) => `${`Made-up part ${index + 1} `.padEnd(nameMost, "x").slice(0, nameMost)} x99999`);
  const list = `Parts: ${parts.join(", ")}.`;
  const room = briefMost - charactersIn(list) - 1;
  assert.ok(room >= 900, `the parts list leaves ${room} characters for the rest of the brief`);
  const idea = "A night light that turns on when the room goes dark: a circuit diagram with a light sensor, a transistor and an LED, how it works, and a slider for how dark it has to get before the LED comes on.";
  const brief = `${idea} ${list}`;
  const read = briefOf({ brief });
  assert.ok("brief" in read, "the brief passes the page tool's checks");
  assert.ok(charactersIn(read.brief) <= briefMost);
  assert.ok(read.brief.includes("Made-up part 1"));
  assert.ok("brief" in briefOf({ brief: `${idea} Parts: Resistor 220R (4), LED red 5mm (2), BC547 & 9V battery clip (1), Switch: slide/on-off (1).` }), "part names' allowed characters are plain words to the page tool");
});
