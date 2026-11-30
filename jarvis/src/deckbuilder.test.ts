import assert from "node:assert/strict";
import { test } from "node:test";
import { agentOptions } from "./agent.js";
import { readConfig } from "./config.js";
import { allowedHubTools, hubActionTools, hubDeckbuilderTools, hubNeverTools, hubNoYesTools, hubReadTools, isHubAction } from "./hub-tools.js";
import { switchesOf } from "./switches.js";

const base = { ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "off" };
const hub = { command: "/usr/local/bin/node", args: ["/mcp/dist/server.js"], token: "hub-token" };
const settings = { model: "m", system: "s", cwd: "/brain", now: () => 0, env: { PATH: "/usr/bin" } };

test("JARVIS_DECKBUILDER is off unless on, needs the hub's tools, refuses anything else, and is shown with his switches", () => {
  assert.ok(!("deckbuilder" in readConfig(base)));
  assert.ok(!("deckbuilder" in readConfig({ ...base, JARVIS_DECKBUILDER: "off" })));
  assert.equal(readConfig({ ...base, JARVIS_HUB_TOOLS: "on", API_TOKEN: "t0k", JARVIS_DECKBUILDER: "on" }).deckbuilder, true);
  assert.throws(() => readConfig({ ...base, JARVIS_DECKBUILDER: "on" }), /JARVIS_DECKBUILDER is on, but the deckbuilder's runs are kept on the hub, so it needs JARVIS_HUB_TOOLS=on too/);
  assert.throws(() => readConfig({ ...base, JARVIS_HUB_TOOLS: "on", API_TOKEN: "t0k", JARVIS_DECKBUILDER: "yes" }), /JARVIS_DECKBUILDER must be on or off, not "yes"/);
  assert.equal(switchesOf(readConfig(base)).JARVIS_DECKBUILDER, "off");
  assert.equal(switchesOf(readConfig({ ...base, JARVIS_HUB_TOOLS: "on", API_TOKEN: "t0k", JARVIS_DECKBUILDER: "on" })).JARVIS_DECKBUILDER, "on");
});

test("the deckbuilder's read tools are his only while it's on, and never among the tools every hub chat gets", () => {
  assert.deepEqual(hubDeckbuilderTools, ["get_deckbuilder", "get_deckbuilder_run"]);
  for (const tool of hubDeckbuilderTools) assert.ok(!hubReadTools.includes(tool));
  const off = agentOptions({ ...settings, hub });
  assert.ok(!off.allowedTools?.some((tool) => tool.includes("deckbuilder")));
  const on = agentOptions({ ...settings, hub: { ...hub, deckbuilder: true } });
  assert.deepEqual(on.allowedTools?.filter((tool) => tool.includes("deckbuilder")), ["mcp__hub__get_deckbuilder", "mcp__hub__get_deckbuilder_run"]);
  assert.equal((on.allowedTools?.length ?? 0) - (off.allowedTools?.length ?? 0), 2);
  assert.ok(allowedHubTools({ ...hub, deckbuilder: true }).includes("get_deckbuilder"));
  assert.ok(!allowedHubTools(hub).includes("get_deckbuilder"));
});

test("changing a card is never his, even with the hub's actions on: it isn't an action he knows, and it's refused by name in every hub chat", () => {
  assert.deepEqual(hubNeverTools, ["set_deckbuilder_card"]);
  assert.ok(!isHubAction("set_deckbuilder_card"));
  assert.ok(![...hubActionTools, ...hubNoYesTools, ...hubReadTools].includes("set_deckbuilder_card"));
  for (const server of [hub, { ...hub, actions: true }, { ...hub, actions: true, deckbuilder: true }]) {
    assert.ok(!allowedHubTools(server).includes("set_deckbuilder_card"));
    const options = agentOptions({ ...settings, hub: server });
    assert.ok(options.disallowedTools?.includes("mcp__hub__set_deckbuilder_card"));
    assert.ok(options.disallowedTools?.includes("Read(./.git/**)"), "the brain's rule is kept");
    assert.ok(!options.allowedTools?.includes("mcp__hub__set_deckbuilder_card"));
  }
  assert.deepEqual(agentOptions(settings).disallowedTools, ["Read(./.git/**)"], "a chat without the hub is as it was");
});
