import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { actionHook, closedMessage, type AgentSession, type AnswerListener } from "./agent.js";
import { runChat, type ChatDeps } from "./chat.js";
import { createCircuitGate } from "./circuit-tools.js";
import { actionQuestion, allowedHubTools, hubActionTools, hubNoYesTools, hubReadTools, hubServerFor, isHubAction, needsHubYes, notDoneNote } from "./hub-tools.js";
import { changingTools, isChangingTool } from "./journal.js";
import { bringsOthersWords } from "./look-up-tool.js";
import { createPcGate, pcNoYesTools, pcReadTools } from "./pc-tools.js";
import type { Answer } from "./timing.js";

const jarvisSource = readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8");
const chatSource = readFileSync(new URL("../src/chat.ts", import.meta.url), "utf8");
const agentSource = readFileSync(new URL("../src/agent.ts", import.meta.url), "utf8");
const hookOptions = { signal: new AbortController().signal };
const addMemory = { ops: [{ op: "add", kind: "memory", facts: { type: "DDR4", sticks: 2, gbEach: 16 }, at: "dimm-a2" }] };

function preToolUse(tool: string, toolInput: unknown = {}) {
  return { hook_event_name: "PreToolUse", tool_name: tool, tool_input: toolInput, tool_use_id: "toolu_1", session_id: "s", transcript_path: "/t", cwd: "/brain" } as unknown as Parameters<ReturnType<typeof actionHook>>[0];
}

test("the PC tools in Jarvis's lists: reading is a read tool, changing one needs no yes and is never an action, behind JARVIS_HUB_ACTIONS, the journal knows it changes things, and its words aren't counted as Phil's own", () => {
  assert.ok(pcReadTools.every((tool) => hubReadTools.includes(tool)));
  assert.ok(pcNoYesTools.every((tool) => hubNoYesTools.includes(tool)));
  assert.ok(!hubActionTools.includes("change_pc_build") && !isHubAction("change_pc_build"));
  assert.ok(isChangingTool("change_pc_build") && changingTools.includes("change_pc_build") && !isChangingTool("get_pc_build"));
  const reading = allowedHubTools(hubServerFor("t"));
  assert.ok(reading.includes("get_pc_build") && !reading.includes("change_pc_build"));
  const acting = allowedHubTools(hubServerFor("t", true));
  assert.ok(acting.includes("get_pc_build") && acting.includes("change_pc_build"));
  assert.ok(bringsOthersWords("get_pc_build") && bringsOthersWords("change_pc_build"), "part names can come from the parts list, so a later look-up still asks");
});

test("change_pc_build needs a yes whenever there's no PC gate to say otherwise, get_pc_build never does, and the circuit's gate doesn't open it", () => {
  const gate = createPcGate();
  assert.equal(needsHubYes(undefined, "change_pc_build", addMemory), true);
  assert.equal(needsHubYes({}, "change_pc_build", addMemory), true);
  const circuit = createCircuitGate();
  circuit.spoke(true);
  assert.equal(needsHubYes({ circuitGate: circuit }, "change_pc_build", addMemory), true);
  assert.equal(needsHubYes({ pcGate: gate }, "change_pc_build", addMemory), true);
  gate.spoke(true);
  assert.equal(needsHubYes({ pcGate: gate }, "change_pc_build", addMemory), false);
  gate.saw("get_deal_page");
  assert.equal(needsHubYes({ pcGate: gate }, "change_pc_build", addMemory), true);
  assert.equal(needsHubYes({ pcGate: gate }, "get_pc_build", {}), false);
  assert.match(actionQuestion("change_pc_build", addMemory), /^Jarvis wants to change the open PC build: add memory \(type DDR4, sticks 2, gbEach 16\) at dimm-a2\. Undo on the phone takes it back\. He's asking because words that aren't yours, from outside the house, have come into this chat\. /);
});

test("the Agent SDK's hook: with only Phil's words and his build read, a change just happens; once the deal watcher or anything else has been read it asks for the rest of the chat, and a no changes nothing", async () => {
  for (const yes of [true, false]) {
    const gate = createPcGate();
    const asked: { tool: string; input: unknown }[] = [];
    const hook = actionHook(async (tool, input) => (asked.push({ tool, input }), yes), { pcGate: gate });
    const decided = { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: yes ? "allow" : "deny", permissionDecisionReason: yes ? "Phil said yes" : notDoneNote } };
    gate.spoke(true);
    assert.deepEqual(await hook(preToolUse("Read", { file_path: "/brain/index.md" }), "t", hookOptions), {});
    assert.deepEqual(await hook(preToolUse("ToolSearch", { query: "select:mcp__hub__change_pc_build" }), "t", hookOptions), {});
    assert.deepEqual(await hook(preToolUse("mcp__hub__get_pc_build"), "t", hookOptions), {});
    assert.deepEqual(await hook(preToolUse("mcp__hub__change_pc_build", addMemory), "t", hookOptions), {});
    assert.deepEqual(await hook(preToolUse("mcp__hub__change_pc_build", addMemory), "t", hookOptions), {}, "a change's own reply isn't outside text");
    assert.deepEqual(asked, []);
    assert.deepEqual(await hook(preToolUse("mcp__hub__get_deal_page"), "t", hookOptions), {});
    assert.deepEqual(await hook(preToolUse("mcp__hub__change_pc_build", addMemory), "t", hookOptions), decided, "the deal watcher's page is outside text");
    assert.deepEqual(asked, [{ tool: "change_pc_build", input: addMemory }]);
    gate.spoke(true);
    assert.deepEqual(await hook(preToolUse("mcp__hub__change_pc_build", addMemory), "t", hookOptions), decided, "Phil speaking again doesn't open it in this chat");
    gate.fresh(false);
    gate.spoke(true);
    assert.deepEqual(await hook(preToolUse("mcp__hub__change_pc_build", addMemory), "t", hookOptions), {}, "a new chat does");
    assert.equal(asked.length, 2);
  }
  const none = actionHook(async () => false);
  assert.equal(((await none(preToolUse("mcp__hub__change_pc_build", addMemory), "t", hookOptions)) as { hookSpecificOutput: { permissionDecision: string } }).hookSpecificOutput.permissionDecision, "deny");
  assert.equal(agentSource.split("hub?.pcGate?.saw(").length, 2, "the hook shows the PC gate every tool, his hub's and the engine's, in one place");
});

type Script = (listener: AnswerListener) => Promise<Answer>;

function fakeSession(scripts: Record<string, Script>): AgentSession {
  let stopped: string | null = null;
  return {
    ask(question: string, listener: AnswerListener = {}) {
      const script = scripts[question];
      return script === undefined ? Promise.reject(new Error(`Unexpected question: ${question}`)) : script(listener);
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
  };
}

async function* linesOf(...lines: string[]): AsyncGenerator<string> {
  for (const line of lines) yield line;
}

test("in a chat: Phil asks and the change just happens; after the deal watcher's page, the same change is put to him in fixed words for the rest of the chat, and a no changes nothing", async () => {
  for (const typed of ["yes", "no"]) {
    const gate = createPcGate();
    const server = { pcGate: gate };
    const done: string[] = [];
    const prompts: string[] = [];
    const use = async (listener: AnswerListener, name: string, input: unknown = {}) => {
      listener.tool?.(name, input);
      const yes = needsHubYes(server, name, input) ? ((await listener.confirm?.(name, input)) ?? false) : true;
      if (yes) done.push(name);
      listener.toolDone?.(name, yes);
    };
    const session = fakeSession({
      "Add 32 gig of memory": async (listener) => {
        await use(listener, "get_pc_build");
        await use(listener, "change_pc_build", addMemory);
        return { text: "Added.", firstWordsMs: 1, totalMs: 2 };
      },
      "What's the cheapest thing left? Then add memory": async (listener) => {
        await use(listener, "get_deal_page");
        await use(listener, "change_pc_build", addMemory);
        return { text: "Done.", firstWordsMs: 1, totalMs: 2 };
      },
      "And another": async (listener) => {
        await use(listener, "change_pc_build", addMemory);
        return { text: "Added.", firstWordsMs: 1, totalMs: 2 };
      },
    });
    let output = "";
    const deps: ChatDeps = { lines: linesOf("Add 32 gig of memory", "What's the cheapest thing left? Then add memory", "And another"), session, write: (text) => void (output += text), prompt: () => {}, questionTimeoutMs: 1000, pc: gate, confirm: async (prompt) => (prompts.push(prompt), typed) };
    await runChat(deps);
    assert.equal(prompts.length, 2, "asked in the message that read the deal page and in every one after it");
    assert.match(prompts[0], /Jarvis wants to change the open PC build: add memory \(type DDR4, sticks 2, gbEach 16\) at dimm-a2\. Undo on the phone takes it back\./);
    assert.deepEqual(done, typed === "yes" ? ["get_pc_build", "change_pc_build", "get_deal_page", "change_pc_build", "change_pc_build"] : ["get_pc_build", "change_pc_build", "get_deal_page"]);
    assert.equal(gate.asks(), true);
  }
});

test("Jarvis makes the PC gate with the circuit's, gives it to the hub's server and the chat, starts it fresh with each chat, and the chat opens it only for Phil's own words", () => {
  assert.match(jarvisSource, /const pcGate = config\.hubToken !== null && config\.hubActions \? createPcGate\(\) : undefined;/);
  assert.match(jarvisSource, /\.\.\.\(pcGate === undefined \? \{\} : \{ pcGate \}\)/);
  assert.match(jarvisSource, /\n    pc: pcGate,\n/);
  assert.match(jarvisSource, /\n    pcGate\?\.fresh\(setup\.chats === "resume" && \(setup\.history\.length > 0 \|\| setup\.earlierQuestions !== 0\)\);\n/);
  assert.match(chatSource, /deps\.pc\?\.spoke\(own !== null && !madeUp && !outsideComing && !state\.guest && state\.mode !== "guest"\);/);
  assert.match(chatSource, /deps\.pc\?\.spoke\(false\);/);
  assert.match(chatSource, /if \(aloud !== null && aloudOutside\(state\.aloud\)\) deps\.pc\?\.saw\(\);/);
  assert.match(chatSource, /if \(outsideComing\) deps\.pc\?\.saw\(\);/);
  assert.match(chatSource, /deps\.pc\?\.saw\(shortName\(name\)\);/);
  assert.equal(chatSource.split("deps.pc?.spoke(").length, 3, "opened in one place and shut in one");
});
