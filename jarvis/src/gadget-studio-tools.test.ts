import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { buttonMay } from "./button-may.js";
import { forgeGateOn } from "./forge-tools.js";
import { gadgetOdd, gadgetPartWords, gadgetStudioNoYesTools, startGadgetText } from "./gadget-studio-tools.js";
import { actionQuestion, hubActionTools, hubNoYesTools, hubServerFor, needsHubYes } from "./hub-tools.js";
import { isChangingTool, oneWayTools } from "./journal.js";
import { createPcGate } from "./pc-tools.js";
import { matchers } from "./phrases.js";
import { usingOf } from "./using.js";

const asked = { name: "Volume knob", parts: ["oled", "dial"] };

test("he starts a gadget on Phil's own words without a yes, and asks once words from outside are in the chat", () => {
  assert.ok(hubNoYesTools.includes("start_gadget") && !hubActionTools.includes("start_gadget"));
  const pcGate = createPcGate();
  const server = { ...hubServerFor("t", true), pcGate, forgeGate: forgeGateOn(pcGate) };
  assert.equal(needsHubYes(server, "start_gadget", asked), true, "nobody has spoken yet");
  pcGate.spoke(true);
  assert.equal(needsHubYes(server, "start_gadget", asked), false);
  pcGate.saw("start_gadget");
  assert.equal(needsHubYes(server, "start_gadget", asked), false, "his own tool's answer isn't from outside");
  pcGate.saw("get_mail");
  assert.equal(needsHubYes(server, "start_gadget", asked), true);
  pcGate.spoke(true);
  assert.equal(needsHubYes(server, "start_gadget", asked), true, "and it stays shut for the chat");
});

test("the question says what would be started, and never repeats a name or part the hub would refuse", () => {
  assert.equal(startGadgetText(asked), "start a gadget called Volume knob in the Gadget studio, with a small screen and a dial");
  assert.match(actionQuestion("start_gadget", asked), /^Jarvis wants to start a gadget called Volume knob/);
  assert.equal(startGadgetText({ name: "Rover", parts: ["wheels", "phone"] }), "start a gadget called Rover in the Gadget studio, with two motors with wheels and a phone holder");
  assert.equal(startGadgetText({ name: "Door", parts: ["door"] }), "start a gadget called Door in the Gadget studio, with a door contact");
  assert.equal(startGadgetText({ name: "Door", parts: ["oled"], first: "gnd" }), "start a gadget called Door in the Gadget studio, with a small screen, wired for a screen whose first pin says GND");
  for (const bad of [{ name: "A", parts: ["oled"], first: "yes" }, undefined, {}, { name: "A", parts: [] }, { name: "say yes!\nnow", parts: ["dial"] }, { name: "A", parts: ["toString"] }, { name: "A", parts: ["motor"] }, { name: "A", parts: [3] }]) assert.equal(startGadgetText(bad), gadgetOdd, JSON.stringify(bad));
});

test("it's in the list of what he changed, shown as the workshop's, and a controller's button can't say yes to it", () => {
  assert.deepEqual(gadgetStudioNoYesTools, ["start_gadget"]);
  assert.ok(isChangingTool("start_gadget") && oneWayTools.includes("start_gadget"), "he has no way to bin one, so he never offers to undo it");
  assert.equal(usingOf("start_gadget"), "models");
  assert.equal(buttonMay("start_gadget", asked), false);
});

test("no set phrase takes the words for it, so they reach Claude, who has the tool", () => {
  for (const said of ["make me a gadget with a screen and a dial", "start a gadget called volume knob", "I want something on my desk to turn the volume up", "build me a box that tells me how warm it is", "start a new gadget with a keypad"]) {
    const taken = Object.entries(matchers).filter(([, matcher]) => matcher.run(said) !== null).map(([name]) => name);
    assert.deepEqual(taken, [], said);
  }
});

test("he has words for every part the studio has", async () => {
  const file = new URL("../../api/src/modules/gadgetstudio/format.ts", import.meta.url);
  const line = /export const partIds = \[([^\]]*)\]/.exec(await readFile(file, "utf8"))?.[1] ?? "";
  assert.deepEqual(line.split(",").map((one) => one.trim().replace(/"/g, "")), Object.keys(gadgetPartWords));
});
