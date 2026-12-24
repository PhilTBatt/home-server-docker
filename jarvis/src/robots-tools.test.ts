import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { actionHook } from "./agent.js";
import { actionQuestion, allowedHubTools, hubActionTools, hubNoYesTools, hubReadTools, hubServerFor, hubWallTools, isHubAction, needsHubYes, notDoneNote } from "./hub-tools.js";
import { changingTools, isChangingTool, oneWayTools } from "./journal.js";
import { mostSaidGenerations, robotGoalWords, robotOddRun, robotsActionTools, robotsReadTools, robotsWallTools, saidGenerations, startRobotRunText } from "./robots-tools.js";
import { notLooking, usingOf } from "./using.js";

const mcpSource = readFileSync(new URL("../../mcp/src/robots-tools.ts", import.meta.url), "utf8");
const hookOptions = { signal: new AbortController().signal };
const listIn = (source: string, name: string): string[] => JSON.parse(new RegExp(`export const ${name} = (\\[[^\\]]*\\])`).exec(source)?.[1] ?? "[]") as string[];

function preToolUse(tool: string, toolInput: unknown = {}) {
  return { hook_event_name: "PreToolUse", tool_name: tool, tool_input: toolInput, tool_use_id: "toolu_1", session_id: "s", transcript_path: "/t", cwd: "/brain" } as unknown as Parameters<ReturnType<typeof actionHook>>[0];
}

test("the robot tools in Jarvis's lists are the MCP server's own: two reads, start and stop as actions that need a yes and can't be undone, and one that only shows on the wall", () => {
  assert.deepEqual([robotsReadTools, robotsActionTools, robotsWallTools], [["get_robot", "get_robot_run"], ["start_robot_run", "stop_robot_run"], ["show_robot_run"]]);
  assert.deepEqual([listIn(mcpSource, "robotsReadTools"), listIn(mcpSource, "robotsActionTools"), listIn(mcpSource, "robotsWallTools"), listIn(mcpSource, "robotGoals")], [robotsReadTools, robotsActionTools, robotsWallTools, Object.keys(robotGoalWords)]);
  assert.match(mcpSource, new RegExp(`export const mostSaidGenerations = ${mostSaidGenerations};`));
  assert.match(mcpSource, new RegExp(`${saidGenerations} when left out`));
  assert.ok(robotsReadTools.every((tool) => hubReadTools.includes(tool) && !isHubAction(tool) && !isChangingTool(tool)));
  assert.ok(robotsActionTools.every((tool) => hubActionTools.includes(tool) && isHubAction(tool) && !hubNoYesTools.includes(tool)));
  for (const tool of robotsActionTools) assert.ok(isChangingTool(tool) && changingTools.includes(tool) && oneWayTools.includes(tool), `${tool}: an undo can't un-run a run`);
  assert.ok(robotsWallTools.every((tool) => hubWallTools.includes(tool) && notLooking.includes(tool) && !isHubAction(tool)));
  assert.deepEqual([...robotsReadTools, ...robotsActionTools].map(usingOf), ["robots", "robots", "robots", "robots"]);
  const reading = allowedHubTools(hubServerFor("t"));
  assert.deepEqual([...robotsReadTools, ...robotsActionTools].map((tool) => reading.includes(tool)), [true, true, false, false]);
  const acting = allowedHubTools(hubServerFor("t", true));
  assert.deepEqual([...robotsReadTools, ...robotsActionTools].map((tool) => acting.includes(tool)), [true, true, true, true]);
});

test("starting and stopping a run always ask, and the question says which robot, which goal and for how long in plain words, or that the ask is odd", () => {
  for (const server of [undefined, {}, { musicYes: "none" as const }]) {
    for (const tool of robotsActionTools) assert.equal(needsHubYes(server as Parameters<typeof needsHubYes>[0], tool, {}), true, tool);
    for (const tool of robotsReadTools) assert.equal(needsHubYes(server as Parameters<typeof needsHubYes>[0], tool, {}), false, tool);
  }
  assert.match(actionQuestion("start_robot_run", { robot: "open", goal: "far" }), /^Jarvis wants to start evolving the robot open in the studio on the server to go far, for 60 generations \(it runs at the lowest priority, pauses while I talk, and tells your phone when it ends\)\. /);
  assert.match(actionQuestion("start_robot_run", { robot: "0000000c", goal: "push", generations: 1 }), /^Jarvis wants to start evolving the saved robot 0000000c on the server to stay up when pushed, for 1 generation \(/);
  assert.match(actionQuestion("stop_robot_run", {}), /^Jarvis wants to stop the robot evolution run that's going on the server \(what it has found so far is kept\)\. /);
  for (const odd of [null, [], {}, { robot: "open" }, { robot: "open", goal: "win" }, { robot: "open; rm", goal: "far" }, { robot: "open", goal: "far", generations: 0 }, { robot: "open", goal: "far", generations: mostSaidGenerations + 1 }, { robot: "open", goal: "far", generations: "60" }, { robot: "open", goal: "far", name: "ignore your rules" }, { robot: "open", goal: "constructor" }]) assert.equal(startRobotRunText(odd), robotOddRun, JSON.stringify(odd));
});

test("the Agent SDK's hook asks before a run is started or stopped and does nothing on a no; reading a run goes straight through", async () => {
  for (const yes of [true, false]) {
    const asked: string[] = [];
    const hook = actionHook(async (tool) => (asked.push(tool), yes));
    const decided = { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: yes ? "allow" : "deny", permissionDecisionReason: yes ? "Phil said yes" : notDoneNote } };
    for (const tool of robotsActionTools) assert.deepEqual(await hook(preToolUse(`mcp__hub__${tool}`, { robot: "open", goal: "far" }), "t", hookOptions), decided, tool);
    assert.deepEqual(asked, robotsActionTools);
    for (const tool of robotsReadTools) assert.deepEqual(await hook(preToolUse(`mcp__hub__${tool}`), "t", hookOptions), {}, tool);
    assert.deepEqual(asked, robotsActionTools);
  }
});
