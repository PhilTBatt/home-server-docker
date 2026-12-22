import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "./config.js";

const token = "test-token";

test("reads the token and actions on", () => {
  assert.deepEqual(readConfig({ API_TOKEN: token, MCP_ACTIONS: "on" }), { apiToken: token, actions: true, wallPages: false, builtPages: false, pageSets: false, places: false });
});

test("actions off means read-only", () => {
  assert.deepEqual(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off" }), { apiToken: token, actions: false, wallPages: false, builtPages: false, pageSets: false, places: false });
});

test("refuses a missing API_TOKEN and names it", () => {
  assert.throws(() => readConfig({ MCP_ACTIONS: "on" }), { message: "Missing setting: API_TOKEN" });
});

test("refuses an empty API_TOKEN", () => {
  assert.throws(() => readConfig({ API_TOKEN: "", MCP_ACTIONS: "on" }), { message: "Missing setting: API_TOKEN" });
});

test("a missing MCP_ACTIONS stops start-up rather than guessing", () => {
  assert.throws(() => readConfig({ API_TOKEN: token }), { message: "MCP_ACTIONS must be on or off" });
});

for (const value of ["", "ON", "Off", "yes", "true", "1", "read-only", " on", "on "]) {
  test(`refuses MCP_ACTIONS=${JSON.stringify(value)}`, () => {
    assert.throws(() => readConfig({ API_TOKEN: token, MCP_ACTIONS: value }), { message: "MCP_ACTIONS must be on or off" });
  });
}

test("names every problem at once", () => {
  assert.throws(() => readConfig({ MCP_ACTIONS: "maybe" }), {
    message: "Missing setting: API_TOKEN. MCP_ACTIONS must be on or off",
  });
});

test("the error never includes the token or the bad value", () => {
  assert.throws(
    () => readConfig({ API_TOKEN: token, MCP_ACTIONS: "secret-ish" }),
    (error: Error) => !error.message.includes(token) && !error.message.includes("secret-ish"),
  );
});

test("ignores other settings", () => {
  assert.deepEqual(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", QBIT_API_KEY: "other" }), { apiToken: token, actions: false, wallPages: false, builtPages: false, pageSets: false, places: false });
});

test("MCP_BUILT_PAGES is off unless it's on with MCP_WALL_PAGES on too, and anything else stops start-up", () => {
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_WALL_PAGES: "on", MCP_BUILT_PAGES: "on" }).builtPages, true);
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_WALL_PAGES: "on" }).builtPages, false);
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_WALL_PAGES: "on", MCP_BUILT_PAGES: "off" }).builtPages, false);
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_BUILT_PAGES: "on" }).builtPages, false);
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_WALL_PAGES: "on", MCP_PAGE_SETS: "on" }).pageSets, true);
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_PAGE_SETS: "on" }).pageSets, false, "page sets by Jarvis need his wall pages too");
  assert.throws(() => readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_PAGE_SETS: "yes" }), /MCP_PAGE_SETS must be on or off/);
  assert.throws(() => readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_WALL_PAGES: "on", MCP_BUILT_PAGES: "yes" }), { message: "MCP_BUILT_PAGES must be on or off" });
});

test("MCP_VOICE_MORE is left out unless it's on with MCP_WALL_PAGES on too, and anything else stops start-up", () => {
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_WALL_PAGES: "on", MCP_VOICE_MORE: "on" }).voiceMore, true);
  assert.equal("voiceMore" in readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_WALL_PAGES: "on" }), false);
  assert.equal("voiceMore" in readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_WALL_PAGES: "on", MCP_VOICE_MORE: "off" }), false);
  assert.equal("voiceMore" in readConfig({ API_TOKEN: token, MCP_ACTIONS: "on", MCP_VOICE_MORE: "on" }), false);
  assert.throws(() => readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_WALL_PAGES: "on", MCP_VOICE_MORE: "yes" }), { message: "MCP_VOICE_MORE must be on or off" });
});

test("MCP_WALL_PAGES is off unless it's on, and anything else stops start-up", () => {
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_WALL_PAGES: "on" }).wallPages, true);
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_WALL_PAGES: "off" }).wallPages, false);
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off" }).wallPages, false);
  assert.throws(() => readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_WALL_PAGES: "yes" }), { message: "MCP_WALL_PAGES must be on or off" });
});

test("MCP_PLACES is off unless it's on, and anything else stops start-up", () => {
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_PLACES: "on" }).places, true);
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off" }).places, false);
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_PLACES: "off" }).places, false);
  assert.throws(() => readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_PLACES: "yes" }), { message: "MCP_PLACES must be on or off" });
});

test("MCP_CANVAS is off unless it's on, or jarvis for Jarvis's copy, and anything else stops start-up", () => {
  assert.ok(!("canvas" in readConfig({ API_TOKEN: token, MCP_ACTIONS: "off" })), "left out, the config is as it was");
  assert.ok(!("canvas" in readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_CANVAS: "off" })));
  for (const value of ["on", "jarvis"] as const) assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_CANVAS: value }).canvas, value);
  for (const value of ["yes", "On", "claude"]) assert.throws(() => readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_CANVAS: value }), { message: "MCP_CANVAS must be on, off or jarvis" }, value);
});

test("MCP_DOOR_CLOSE is off unless it's on, and anything else stops start-up", () => {
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "on", MCP_DOOR_CLOSE: " on " }).doorClose, true);
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "on" }).doorClose, undefined);
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "on", MCP_DOOR_CLOSE: "off" }).doorClose, undefined);
  assert.throws(() => readConfig({ API_TOKEN: token, MCP_ACTIONS: "on", MCP_DOOR_CLOSE: "yes" }), { message: "MCP_DOOR_CLOSE must be on or off" });
});

test("MCP_MORNING is off unless it's on, and anything else stops start-up", () => {
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_MORNING: " on " }).morning, true);
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off" }).morning, undefined);
  assert.equal(readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_MORNING: "off" }).morning, undefined);
  assert.throws(() => readConfig({ API_TOKEN: token, MCP_ACTIONS: "off", MCP_MORNING: "yes" }), { message: "MCP_MORNING must be on or off" });
});
