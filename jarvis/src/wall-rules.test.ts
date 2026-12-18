import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { agentOptions } from "./agent.js";
import { chatSystem, guestChatSystem, systemFor } from "./chat.js";
import { readConfig } from "./config.js";
import { actionsEnv, allowedHubTools, firstHubTools, hubActionTools, hubCanvasTools, hubNoYesTools, hubReadTools, isHubAction, needsHubYes } from "./hub-tools.js";
import { hubToolNames } from "./stand-in-hub.js";
import { switchesOf } from "./switches.js";
import { readWallRules, wallRulesCharLimit, wallRulesFraming, wallRulesLine, withWallRules } from "./wall-rules.js";

const base = { ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "off" };
const tools = { ...base, JARVIS_HUB_TOOLS: "on", API_TOKEN: "t0k" };
const hub = { command: "/usr/local/bin/node", args: ["/mcp/dist/server.js"], token: "hub-token" };
const settings = { model: "m", system: "s", cwd: "/brain", now: () => 0, env: { PATH: "/usr/bin" } };
const realRules = new URL("../wall-rules.md", import.meta.url);

test("JARVIS_CANVAS is off unless on, needs the hub's tools, refuses anything else, and is shown with his switches", () => {
  assert.ok(!("canvas" in readConfig(base)));
  assert.ok(!("canvas" in readConfig({ ...tools, JARVIS_CANVAS: "off" })));
  assert.equal(readConfig({ ...tools, JARVIS_CANVAS: "on" }).canvas, true);
  assert.throws(() => readConfig({ ...base, JARVIS_CANVAS: "on" }), { message: "JARVIS_CANVAS is on, but cards go up through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_CANVAS=off" });
  for (const value of ["yes", "On", "words"]) assert.throws(() => readConfig({ ...tools, JARVIS_CANVAS: value }), { message: `JARVIS_CANVAS must be on or off, not "${value}"` }, value);
  assert.equal(switchesOf(readConfig(base)).JARVIS_CANVAS, "off");
  assert.equal(switchesOf(readConfig({ ...tools, JARVIS_CANVAS: "on" })).JARVIS_CANVAS, "on");
});

test("the two card tools are his only with JARVIS_CANVAS on, need no yes, and his copy of the hub's server is told to give its shorter words", () => {
  assert.deepEqual(hubCanvasTools, ["show_on_wall", "get_wall_answers"]);
  for (const tool of hubCanvasTools) {
    assert.ok(!hubReadTools.includes(tool) && !hubActionTools.includes(tool) && !hubNoYesTools.includes(tool), tool);
    assert.equal(isHubAction(tool), false, tool);
    assert.equal(needsHubYes({ musicYes: "all" }, tool), false, tool);
  }
  const off = agentOptions({ ...settings, hub });
  assert.ok(!off.allowedTools?.some((tool) => hubCanvasTools.some((name) => tool.endsWith(name))));
  assert.deepEqual(off.mcpServers?.hub, { type: "stdio", command: "/usr/local/bin/node", args: ["/mcp/dist/server.js"], env: { MCP_ACTIONS: "off", MCP_HIDE_OFF: "on", MCP_TOOLS: allowedHubTools(hub).join(","), MCP_LOAD_FIRST: firstHubTools(hub).join(",") }, alwaysLoad: true }, "off, his server is started exactly as before, told only his own tools");
  assert.ok(!allowedHubTools(hub).some((tool) => hubCanvasTools.includes(tool)), "so off, his server doesn't offer the card tools either");
  const on = agentOptions({ ...settings, hub: { ...hub, canvas: true } });
  assert.deepEqual(on.allowedTools?.filter((tool) => hubCanvasTools.some((name) => tool === `mcp__hub__${name}`)), ["mcp__hub__show_on_wall", "mcp__hub__get_wall_answers"]);
  assert.equal((on.allowedTools?.length ?? 0) - (off.allowedTools?.length ?? 0), 2);
  assert.deepEqual(on.mcpServers?.hub, { ...off.mcpServers?.hub, env: { MCP_ACTIONS: "off", MCP_HIDE_OFF: "on", MCP_CANVAS: "jarvis", MCP_TOOLS: allowedHubTools({ ...hub, canvas: true }).join(","), MCP_LOAD_FIRST: firstHubTools({ ...hub, canvas: true }).join(",") } }, "on, his server is told to give its shorter words and to offer the two card tools");
  assert.deepEqual(allowedHubTools({ ...hub, canvas: true }).filter((tool) => !allowedHubTools(hub).includes(tool)), hubCanvasTools);
  assert.deepEqual(actionsEnv({ ...hub, canvas: true }), { MCP_ACTIONS: "off", MCP_HIDE_OFF: "on", MCP_CANVAS: "jarvis" });
  assert.deepEqual(actionsEnv(hub), { MCP_ACTIONS: "off", MCP_HIDE_OFF: "on" });
  assert.equal("hooks" in on, false, "no yes is asked for a card");
  for (const actions of [false, true]) {
    assert.ok(allowedHubTools({ ...hub, actions, canvas: true }).includes("show_on_wall"), `the plain API engine too, actions ${actions}`);
    assert.ok(!allowedHubTools({ ...hub, actions }).includes("show_on_wall"), `off, actions ${actions}`);
  }
  assert.deepEqual(hubToolNames({ MCP_ACTIONS: "off", MCP_HIDE_OFF: "on", MCP_CANVAS: "jarvis" }).slice(-2), hubCanvasTools, "the lab's stand-in hub offers them as his copy would");
  assert.ok(!hubToolNames({ MCP_ACTIONS: "off", MCP_HIDE_OFF: "on", MCP_CANVAS: "on" }).includes("show_on_wall"), "and only to Jarvis's copy");
});

test("a guest chat is started with no hub, so it never gets the card tools", () => {
  const guest = agentOptions({ ...settings, cwd: "/guest", hub: undefined, brain: false });
  assert.ok(!(guest.allowedTools ?? []).some((tool) => tool.includes("wall_answers") || tool.includes("show_on_wall")));
  const jarvis = readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8");
  assert.match(jarvis, /hub: guest \? undefined : hub/);
  assert.match(jarvis, /wallRules: guest \? null : wallRules/, "nor the rules' text");
  assert.match(jarvis, /const wallRules = config\.canvas === true \? rulesFor\(await readWallRules\(\), pagesOn, pagesOn && better\) : null;/, "read once at start, and only with the switch on");
});

test("the rules file fits under its cap, with room to grow, and goes into his instructions with its own framing line", async () => {
  const rules = await readWallRules(realRules.pathname);
  assert.ok(rules.length <= wallRulesCharLimit && rules.length > wallRulesCharLimit * 0.6, String(rules.length));
  assert.match(rules, /^# Things on the wall/);
  const system = withWallRules("Base.", rules);
  assert.equal(system, `Base.\n\n${wallRulesFraming}\n${rules}`);
  assert.equal(withWallRules("Base.", null), "Base.");
  for (const words of [/Your rules for putting things on Phil's wall/, /jarvis\/wall-rules\.md/, /show_on_wall or get_wall_answers/, /open_wall_page or show_cards\)/, /the hub would refuse it/, /Never in a guest chat/]) assert.match(wallRulesFraming, words);
  assert.equal(wallRulesLine(null), "Wall cards: off");
  assert.match(wallRulesLine(rules), /^Wall cards: on, with jarvis\/wall-rules\.md \(\d+ words\)$/);
});

test("in his instructions the rules sit with the base, before the persona, and nowhere without them", () => {
  const parts = { persona: "Dry.", intro: "I'm Jarvis.", facts: null, spoken: false, notes: [], clock: false };
  const before = systemFor(chatSystem, parts);
  assert.equal(systemFor(chatSystem, { ...parts, wallRules: null }), before, "off, his instructions are exactly as before");
  const withRules = systemFor(chatSystem, { ...parts, wallRules: "Rule one." });
  assert.equal(withRules.split(wallRulesFraming).length, 2, "once");
  assert.ok(withRules.indexOf(wallRulesFraming) > withRules.indexOf(chatSystem.slice(0, 40)) && withRules.indexOf(wallRulesFraming) < withRules.indexOf("Dry."));
  assert.ok(!systemFor(guestChatSystem, { ...parts, wallRules: null }).includes(wallRulesFraming));
});

test("a missing, empty, unreadable or too long rules file stops him starting, in plain words", async () => {
  const missing = Object.assign(new Error("no such file"), { code: "ENOENT" });
  await assert.rejects(readWallRules("/app/wall-rules.md", async () => Promise.reject(missing)), { message: "JARVIS_CANVAS is on, but there's no jarvis/wall-rules.md to read. Put it back from the repo, or set JARVIS_CANVAS=off" });
  await assert.rejects(readWallRules("/app/wall-rules.md", async () => Promise.reject(new Error("permission denied"))), { message: "JARVIS_CANVAS is on, but jarvis/wall-rules.md couldn't be read: permission denied" });
  await assert.rejects(readWallRules("/app/wall-rules.md", async () => " \n\u200b "), { message: "JARVIS_CANVAS is on, but jarvis/wall-rules.md is empty. Put it back from the repo, or set JARVIS_CANVAS=off" });
  await assert.rejects(readWallRules("/app/wall-rules.md", async () => "x".repeat(wallRulesCharLimit + 1)), { message: `JARVIS_CANVAS is on, but jarvis/wall-rules.md is ${wallRulesCharLimit + 1} characters long; keep it to ${wallRulesCharLimit}, since it goes with every question` });
  assert.equal(await readWallRules("/app/wall-rules.md", async () => "x".repeat(wallRulesCharLimit)), "x".repeat(wallRulesCharLimit));
});
