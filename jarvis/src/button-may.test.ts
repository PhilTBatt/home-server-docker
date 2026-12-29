import assert from "node:assert/strict";
import { test } from "node:test";
import { buttonGateOn, buttonMay, buttonMayTools, buttonNever, buttonNeverTools, houseWords, houseWordsTools } from "./button-may.js";
import { ownTextTools, toolFinder } from "./circuit-tools.js";
import { forgeGateOn } from "./forge-tools.js";
import * as hubLists from "./hub-tools.js";
import { bringsOthersWords, lookUpToolName } from "./look-up-tool.js";
import { createPcGate } from "./pc-tools.js";
import { phraseToolName } from "./phrase-tool.js";
import { researchToolName } from "./research.js";
import { filmToolName } from "./film-tool.js";
import { pageToolName } from "./wall-page.js";

const readOnly = [...hubLists.hubReadTools, ...hubLists.hubDeckbuilderTools, ...hubLists.hubPlacesTools, "get_wall_answers"];

function hisTools(): string[] {
  const lists = Object.entries(hubLists).filter(([name, value]) => /^hub\w*(?:Tools|Controls|Changes)$/.test(name) && Array.isArray(value));
  assert.ok(lists.length >= 15, "hub-tools.ts's lists were found");
  return [...new Set([...lists.flatMap(([, value]) => value as string[]), lookUpToolName, pageToolName, researchToolName, filmToolName, phraseToolName])];
}

test("every tool of his that isn't only for reading is sorted into what a button may say yes to or what it never may, once, so a new one is decided on and never guessed", () => {
  const sorted = [...buttonMayTools, ...buttonNeverTools];
  assert.equal(new Set(sorted).size, sorted.length, "none is in both, or twice");
  const all = hisTools();
  for (const tool of all) {
    if (readOnly.includes(tool)) {
      assert.deepEqual([sorted.includes(tool), hubLists.needsHubYes({ musicYes: "all" }, tool, {})], [false, false], `${tool} only reads, so he never asks a yes for it`);
      continue;
    }
    assert.ok(sorted.includes(tool), `${tool} isn't sorted: put it in buttonMayTools or buttonNever in button-may.ts, and in buttonNever if there's any doubt`);
  }
  assert.deepEqual(sorted.filter((tool) => !all.includes(tool)), [], "and nothing is sorted that he hasn't got");
});

test("a button may never say yes to a door, the printer, a restart, an update, deleting, forgetting, spending, a routine, a watcher, or anything unknown", () => {
  const input = { text: "put the bins out", scene: "film", uri: "spotify:track:0123456789012345678901" };
  for (const tool of buttonMayTools) assert.equal(buttonMay(tool, input), true, tool);
  for (const tool of [...buttonNeverTools, ...readOnly, "something_new", "", "constructor", "Set_Scene", "mcp__hub__set_scene"]) assert.equal(buttonMay(tool, input), false, tool);
  for (const tool of buttonMayTools) assert.doesNotMatch(tool, /door|print|mute|restart|update|delete|remove|cancel|clear|forget|undo|stop(?!_robot_run)|buy|order|request|send|chore|routine|watcher|watch_|later|pattern|circuit|design|download|lock|guest|mode|look_up|make_|save|vote|transfer/, `${tool} looks like something that needs his voice`);
  for (const tool of ["open_door", "close_door", "stop_print", "restart_apps", "update_container", "run_chore", "clear_list", "cancel_reminder", "request_media", "send_to_phone", "set_later", "save_routine", "use_phrase", "look_up"]) assert.ok(buttonNeverTools.includes(tool), tool);
  assert.ok(Object.values(buttonNever).every((tools) => tools.length > 0));
});

test("a reminder with what looks like a web address in it needs more than a button, and so does one with no words", () => {
  assert.equal(buttonMay("set_reminder", { text: "ring mum", urgent: true, repeat: "daily" }), true);
  for (const input of [{ text: "go to www.example.com" }, { text: "example.com\u200b/login" }, {}, null, { text: 4 }]) assert.equal(buttonMay("set_reminder", input), false, JSON.stringify(input));
});

test("the gate is open only for Phil's own question in a chat where nothing from outside the house has been read, and stays shut for the rest of that chat", () => {
  const pc = createPcGate();
  const forge = forgeGateOn(pc);
  const gate = buttonGateOn(pc);
  assert.equal(gate.asks(), true, "shut before he's asked anything");
  pc.spoke(true);
  assert.equal(gate.asks(), false);
  for (const tool of ["get_scenes", "set_scene", "get_robot", "start_robot_run", "get_library", "scan_library", "get_mode", "Read", toolFinder]) pc.saw(tool);
  assert.equal(gate.asks(), false, "the house's own words, his notes and the tools a button may say yes to don't shut it");
  pc.spoke(false);
  assert.equal(gate.asks(), true, "not for a question that wasn't in his own words");
  for (const tool of ["get_calendar", "get_mail", "get_spotify_search", "get_spotify_playing", "get_library_shelves", "get_reminders", "get_pc_build", "look_up", "mcp__web__look_up", "something_new", undefined]) {
    pc.fresh(false);
    pc.spoke(true);
    assert.equal(gate.asks(), false, `${tool}: open to begin with`);
    pc.saw(tool);
    assert.equal(gate.asks(), true, `${tool} brings words from outside`);
    pc.spoke(true);
    assert.equal(gate.asks(), true, `${tool}: still shut for his next question in that chat`);
  }
  pc.fresh(true);
  pc.spoke(true);
  assert.equal(gate.asks(), true, "a chat picked up again may have read anything");
  pc.fresh(false);
  pc.spoke(true);
  assert.deepEqual([gate.asks(), pc.asks(), forge.asks()], [false, false, false], "a new chat opens all three, and the other two still hear everything");
  pc.saw("get_circuit");
  assert.deepEqual([pc.asks(), forge.asks()], [true, true]);
});

test("words count as the house's own only where the rest of his code says so too, or for the few reads named here", () => {
  for (const tool of hubLists.hubReadTools) if (houseWords(tool)) assert.ok(!bringsOthersWords(tool) || houseWordsTools.includes(tool), tool);
  assert.deepEqual(houseWordsTools.filter((tool) => !hubLists.hubReadTools.includes(tool)), []);
  for (const tool of ownTextTools) assert.equal(houseWords(tool), false, "his notes are let through by the gate itself");
});
