import assert from "node:assert/strict";
import { test } from "node:test";
import { hubAbilityNames, whatHeCanDo } from "./abilities.js";
import { hubActionTools, hubNoYesTools, hubReadTools } from "./hub-tools.js";
import { sensorReadTools } from "./sensors-tools.js";

test("Jarvis reads the sensors with get_sensors, with no yes, and has no tool that adds a board, removes one or sees a token", () => {
  assert.deepEqual(sensorReadTools, ["get_sensors"]);
  assert.ok(hubReadTools.includes("get_sensors"));
  const every = [...hubReadTools, ...hubActionTools, ...hubNoYesTools];
  assert.deepEqual(every.filter((name) => /sensor/.test(name)), ["get_sensors"]);
});

test("he says he can tell how warm the room is only while the hub's sensors are on", () => {
  const config = { hubActions: true, web: false, pages: false, officeDays: false, dayOff: false, later: false, wallPages: "off", teach: false, brainQuestions: false, research: false, phone: false } as unknown as Parameters<typeof whatHeCanDo>[0];
  const says = "how warm his room is and whether its door or window is open, from his own sensor boards";
  assert.ok(hubAbilityNames.includes("sensors"));
  assert.equal(whatHeCanDo(config, new Set(["sensors"])).includes(says), true);
  assert.equal(whatHeCanDo(config, new Set(["lights"])).includes(says), false);
  const bench = whatHeCanDo(config, new Set(["picoGadgets"]));
  assert.deepEqual([bench.includes(says), bench.some((one) => one.startsWith("what his test board is reading"))], [false, true], "a bare test board gives him its own readings and claims nothing about the room");
  assert.equal(whatHeCanDo(config, new Set(["sensors"])).some((one) => one.startsWith("what his test board is reading")), false);
});
