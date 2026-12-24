import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "./config.js";
import { ideaPartsMost, kitParts, kitRule, makeIdeasIn, makeIdeasRule, withMakeIdeas } from "./make-ideas.js";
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

test("the rule never has him suggest opening a charger, a power supply or a battery pack, or taking parts out of one", () => {
  for (const words of [/run off the mains or have a battery in them/, /a charger, a plug-in power supply or a battery pack/, /never suggest opening one, taking it apart or getting parts out of it/, /Use it whole, as its label says, or leave it out/]) assert.match(makeIdeasRule, words);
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

test("the rule knows the starter kit's parts and the Pico he has, says a kit part is from the kit, and never counts as his what's in neither the drawer nor the kit", () => {
  assert.ok(makeIdeasRule.includes(kitRule));
  for (const part of kitParts) assert.ok(kitRule.includes(part), part);
  for (const part of ["a joystick", "a 4x4 keypad", "a relay", "an RC522 tag reader with a fob", "a DHT11 temperature and humidity sensor"]) assert.ok((kitParts as readonly string[]).includes(part), part);
  for (const words of [/Raspberry Pi Pico 2 W/, /say it's from the starter kit/, /may not have arrived/, /mark it as from the kit/, /anything else is to get/, /never say he has a part because it would suit the idea/, /3\.3 V/, /never have the relay switch mains/]) assert.match(kitRule, words);
  for (const coming of [/OLED/i, /BME280/i, /VEML/i, /rotary|dial/i, /MOSFET/i, /battery box/i, /solder/i]) assert.doesNotMatch(kitRule, coming, "a part that's still on its way isn't his until it's in the drawer");
  assert.ok(makeIdeasRule.length < 3200, `${makeIdeasRule.length} characters`);
});
