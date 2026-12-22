import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { actionHook } from "./agent.js";
import { doorActionTools, doorNoYesTools, doorReadTools, hisWordsOnly, roomOnly, roomOnlyTools } from "./door-tools.js";
import { actionQuestion, actionsEnv, allowedHubTools, hubActionTools, hubNoYesTools, hubReadTools, hubServerFor, isHubAction, needsHubYes, notDoneNote } from "./hub-tools.js";
import { changingTools, isChangingTool, oneWayTools } from "./journal.js";

const chatSource = readFileSync(new URL("../src/chat.ts", import.meta.url), "utf8");
const hookOptions = { signal: new AbortController().signal };

function preToolUse(tool: string) {
  return { hook_event_name: "PreToolUse", tool_name: tool, tool_input: {}, tool_use_id: "toolu_1", session_id: "s", transcript_path: "/t", cwd: "/brain" } as unknown as Parameters<ReturnType<typeof actionHook>>[0];
}

test("the door's tools in Jarvis's lists: reading is a read tool, opening and closing are actions that need a yes, stopping needs none, and all three are in the journal as one-way", () => {
  assert.deepEqual([doorReadTools, doorActionTools, doorNoYesTools], [["get_door"], ["open_door", "close_door"], ["stop_door"]]);
  assert.ok(doorReadTools.every((tool) => hubReadTools.includes(tool)));
  assert.ok(doorActionTools.every((tool) => hubActionTools.includes(tool) && isHubAction(tool) && !hubNoYesTools.includes(tool)));
  assert.ok(doorNoYesTools.every((tool) => hubNoYesTools.includes(tool) && !hubActionTools.includes(tool)));
  for (const tool of ["open_door", "close_door", "stop_door"]) assert.ok(isChangingTool(tool) && changingTools.includes(tool) && oneWayTools.includes(tool), `${tool}: an undo must never move the door`);
  assert.ok(!isChangingTool("get_door"));
  const reading = allowedHubTools(hubServerFor("t"));
  assert.deepEqual(["get_door", "open_door", "close_door", "stop_door"].map((tool) => reading.includes(tool)), [true, false, false, false]);
  const acting = allowedHubTools(hubServerFor("t", true));
  assert.deepEqual(["get_door", "open_door", "close_door", "stop_door"].map((tool) => acting.includes(tool)), [true, true, true, true]);
});

test("opening and closing always ask, whatever the music or reminder settings say, and the question says plainly what will move", () => {
  for (const server of [undefined, {}, { musicYes: "none" as const }]) {
    assert.equal(needsHubYes(server as Parameters<typeof needsHubYes>[0], "open_door", {}), true);
    assert.equal(needsHubYes(server as Parameters<typeof needsHubYes>[0], "close_door", {}), true);
    assert.equal(needsHubYes(server as Parameters<typeof needsHubYes>[0], "stop_door", {}), false);
    assert.equal(needsHubYes(server as Parameters<typeof needsHubYes>[0], "get_door", {}), false);
  }
  assert.match(actionQuestion("open_door", {}), /^Jarvis wants to open the door of your room\. /);
  assert.match(actionQuestion("close_door", {}), /^Jarvis wants to close the door of your room, once the doorway has been clear for a moment \(the hub opens it again if anything is in the doorway\)\. /);
});

test("the Agent SDK's hook asks before open_door and close_door and does nothing on a no; stop_door goes straight through", async () => {
  for (const yes of [true, false]) {
    const asked: string[] = [];
    const hook = actionHook(async (tool) => (asked.push(tool), yes), {});
    for (const tool of ["open_door", "close_door"]) {
      assert.deepEqual(await hook(preToolUse(`mcp__hub__${tool}`), "t", hookOptions), { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: yes ? "allow" : "deny", permissionDecisionReason: yes ? "Phil said yes" : notDoneNote } });
    }
    assert.deepEqual(asked, ["open_door", "close_door"]);
    assert.deepEqual(await hook(preToolUse("mcp__hub__stop_door"), "t", hookOptions), {});
    assert.deepEqual(asked, ["open_door", "close_door"]);
  }
});

test("a close asked through the phone is never done: the chat says no before any question is put, since nobody there can see the doorway", () => {
  assert.deepEqual(roomOnlyTools, ["close_door"]);
  assert.deepEqual([roomOnly("close_door", true), roomOnly("close_door", false), roomOnly("open_door", true), roomOnly("stop_door", true)], [true, false, false, false]);
  assert.deepEqual([hisWordsOnly("close_door", null), hisWordsOnly("close_door", "close the door"), hisWordsOnly("open_door", null), hisWordsOnly("stop_door", null)], [true, false, false, false], "something set for later, a routine that starts itself or another voice never closes it");
  assert.match(chatSource, /const confirm = \(tool: string, input: unknown\): Promise<boolean> => \{\n    if \(roomOnly\(shortName\(tool\), deps\.fromPhone === true\)\) return Promise\.resolve\(false\);/);
});

test("closing the door is only in his own copy of the hub's tools: his MCP server is told so with his actions, and never without them", () => {
  assert.deepEqual(actionsEnv({ ...hubServerFor("t", true), doorClose: true }), { MCP_ACTIONS: "on", MCP_HIDE_OFF: "on", MCP_DOOR_CLOSE: "on" });
  assert.deepEqual(actionsEnv({ ...hubServerFor("t"), doorClose: true }), { MCP_ACTIONS: "off", MCP_HIDE_OFF: "on" });
  assert.deepEqual(actionsEnv(hubServerFor("t", true)), { MCP_ACTIONS: "on", MCP_HIDE_OFF: "on" });
  assert.match(readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8"), /config\.hubActions \? \{ doorClose: true \} : \{\}/);
});
