import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { mock, test } from "node:test";
import type { AnswerSpeech } from "./answer-speech.js";
import type { BrainTools } from "./brain-tools.js";
import type { SpeechReport } from "./speech-queue.js";
import { chatModel, lookingUpNote, questionTimeoutMs, runChat, toolNote } from "./chat.js";
import { actionQuestion } from "./hub-tools.js";
import { liveFacts, type FactsInput } from "./live-facts.js";
import { answerMarginMs, betterLookUpModels, betterLookUpWithinMs, lookingUp, lookingUpBetter, lookUpsLine, lookUpWithinMs, noNumbers, questionCap, type Helped, type Helper, type LookedUp } from "./look-up.js";
import { apiHelper, searchPriceUsd } from "./look-up-api.js";
import { claudeHelper, helperArgs, helperSettings } from "./look-up-claude.js";
import { lookUpLine, lookUpNumbers } from "./look-up-log.js";
import { lookUpServer } from "./look-up-sdk.js";
import { afterOutsideNo, afterOutsideRefused, betterLookUpChoice, betterLookUpMs, betterLookUpNoTime, betterLookUpLate, betterLookUpSeconds, betterLookUpToolDefinition, betterLookUpUnasked, createLookUpTool, lookUpEndings, lookUpQualityField, lookUpToolDefinition, lookUpToolDescription, oneLookUp, tooLong, withLookUp, wrongLookUpQuality, type BetterLookUps } from "./look-up-tool.js";
import { answerCost, pricesPerMTok } from "./prices.js";
import { askedForBetter, betterAsked, qualities } from "./wall-page.js";
import { betterModel } from "./wall-page-claude.js";

const jarvisSource = readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8");
const answered = (answer: string): Helped => ({ answer, error: null, numbers: { ...noNumbers, searches: 1 }, found: ["example.org"], opened: [], refused: [] });
const asking = "Have a better look for the tide times.";

function made(settings: { on?: boolean; afterOutside?: "ask" | "block"; quick?: Helper; better?: Helper; withinMs?: number } = {}) {
  const used: string[] = [];
  const recorded: LookedUp[] = [];
  const quick: Helper = settings.quick ?? (async (question) => (used.push(`quick: ${question}`), answered("High tide is at six.")));
  const better: BetterLookUps = { helper: settings.better ?? (async (question) => (used.push(`better: ${question}`), answered("High tide is at 6.04."))), models: { quick: chatModel, better: "opus" }, ...(settings.withinMs === undefined ? {} : { withinMs: settings.withinMs }) };
  const tool = createLookUpTool({ helper: quick, now: () => 0, record: async (looked) => void recorded.push(looked), ...(settings.afterOutside === undefined ? {} : { afterOutside: settings.afterOutside }), ...(settings.on === false ? {} : { better }) });
  tool.said(asking);
  tool.allow();
  return { tool, used, recorded };
}

function sdkTool(server: ReturnType<typeof lookUpServer>) {
  return (server.instance as unknown as { _registeredTools: Record<string, { description?: string; inputSchema?: unknown; handler: (input: unknown, extra: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }> }> })._registeredTools.look_up;
}

test("off, look_up is offered and run exactly as before: no quality in its definition, its description or the Agent SDK's copy, and a quality sent anyway is ignored", async () => {
  const brain: BrainTools = { definitions: [], run: async () => ({ content: "", isError: false }) };
  const { tool, used, recorded } = made({ on: false });
  assert.equal(tool.better, false);
  assert.equal(withLookUp(brain, tool).definitions[0], lookUpToolDefinition);
  assert.ok(!/quality|better|Opus/.test(lookUpToolDescription));
  assert.equal(sdkTool(lookUpServer(tool)).description, lookUpToolDescription);
  assert.deepEqual(Object.keys((sdkTool(lookUpServer(tool)).inputSchema as { shape?: Record<string, unknown> }).shape ?? {}), ["question"]);
  const sdk = readFileSync(new URL("../src/look-up-sdk.ts", import.meta.url), "utf8");
  assert.match(sdk, /^ {2}return createSdkMcpServer\(\{\n {4}name: webServerName,\n {4}alwaysLoad: true,\n {4}tools: \[\n {6}tool\(lookUpToolName, lookUpToolDescription, \{ question: z\.string\(\) \}, async \(input\) => \{/m, "the copy with no quality is the plain one");
  assert.equal(tool.startsBetter({ question: "tides", quality: "better" }), false);
  assert.equal((await tool.run({ question: "tides", quality: "better" })).isError, false);
  assert.deepEqual(used, ["quick: tides"]);
  assert.equal("model" in recorded[0], false, "and nothing new in the logs");
  assert.equal("model" in lookUpLine("auto", "claude", recorded[0], new Date(0)), false);
  assert.equal(lookUpsLine("claude", null), lookUpsLine("claude", null, undefined));
  assert.equal(toolNote("look_up", { question: "tides", quality: "better" }), "looking up: tides");
  assert.equal(actionQuestion("look_up", { question: "tides" }), actionQuestion("look_up", { question: "tides", quality: "quick" }));
});

test("on, look_up offers quality, quick or better, in its definition, its description and the Agent SDK's copy, and says when to choose better: only when Phil asks, never on his own", () => {
  const brain: BrainTools = { definitions: [], run: async () => ({ content: "", isError: false }) };
  const { tool } = made();
  assert.equal(tool.better, true);
  assert.equal(withLookUp(brain, tool).definitions[0], betterLookUpToolDefinition);
  assert.deepEqual(betterLookUpToolDefinition, { name: "look_up", description: `${lookUpToolDescription} ${betterLookUpChoice}`, input_schema: { type: "object", properties: { question: { type: "string", description: `The one thing to look up, in at most ${questionCap} characters.` }, quality: { type: "string", enum: [...qualities], description: lookUpQualityField } }, required: ["question"], additionalProperties: false } });
  assert.equal(sdkTool(lookUpServer(tool)).description, betterLookUpToolDefinition.description);
  assert.deepEqual(Object.keys((sdkTool(lookUpServer(tool)).inputSchema as { shape?: Record<string, unknown> }).shape ?? {}), ["question", "quality"]);
  for (const words of [new RegExp(`only when Phil asks for ${betterAsked}`), /runs on Opus and can take up to a minute and a half/, /Otherwise leave it out or set quick/, /Never choose better yourself/]) assert.match(betterLookUpChoice, words);
  for (const words of [/^quick \(the default\) or better \(on Opus, up to a minute and a half\)/, new RegExp(`only when Phil asks for ${betterAsked}`)]) assert.match(lookUpQualityField, words);
  assert.equal(betterAsked, "a better, more careful, more thorough or more detailed one, the best one, or for it to take longer");
  for (const text of [betterLookUpChoice, lookUpQualityField, wrongLookUpQuality, betterLookUpUnasked, betterLookUpLate]) assert.ok(!text.includes('"'), text);
});

test("on, quality is read strictly: left out or quick is quick, better is better, and anything else looks nothing up and leaves the message's look-up unused", async () => {
  const { tool, used } = made();
  for (const quality of ["Better", " better", "best", "opus", "", null, 1, true, ["better"]]) {
    assert.deepEqual(await tool.run({ question: "tides", quality }), { content: wrongLookUpQuality, isError: true }, JSON.stringify(quality));
  }
  assert.deepEqual(used, []);
  for (const words of [/quality must be quick or better, or left out for quick/, /Call look_up again/]) assert.match(wrongLookUpQuality, words);
  assert.equal((await tool.run({ question: "tides", quality: "quick" })).isError, false);
  assert.deepEqual(used, ["quick: tides"]);
  for (const quality of [undefined, "better"]) {
    const one = made();
    assert.equal((await one.tool.run({ question: "tides", quality })).isError, false);
    assert.deepEqual(one.used, [`${quality ?? "quick"}: tides`]);
  }
});

test("a better look-up is made only when Phil's own message asks for one; otherwise it's refused, not made quick, and the message's look-up is still there for a quick one", async () => {
  assert.equal(askedForBetter.source, "\\b(better|careful|detailed|best|longer|thorough)\\b");
  for (const own of [null, "", "What's the weather?", "Look it up carefully.", "Do your bestest."]) {
    const { tool, used } = made();
    tool.said(own);
    assert.equal(tool.startsBetter({ question: "tides", quality: "better" }), false, String(own));
    assert.deepEqual(await tool.run({ question: "tides", quality: "better" }), { content: betterLookUpUnasked, isError: true }, String(own));
    assert.deepEqual(used, [], String(own));
    assert.equal((await tool.run({ question: "tides" })).isError, false, "a quick one still runs");
    assert.deepEqual(used, ["quick: tides"]);
  }
  for (const own of ["A better look, please.", "Be careful with it.", "A more detailed answer.", "What's the best way there?", "Take longer over it.", "Be thorough.", "How much longer is the train?"]) {
    const { tool, used } = made();
    tool.said(own);
    assert.equal(tool.startsBetter({ question: "tides", quality: "better" }), true, own);
    assert.equal((await tool.run({ question: "tides", quality: "better" })).isError, false, own);
    assert.deepEqual(used, ["better: tides"], own);
  }
  for (const words of [new RegExp(`only made when Phil's own message asks for ${betterAsked}`), /nothing was looked up and this message's look-up is still there/, /Call look_up again without quality for a quick one/]) assert.match(betterLookUpUnasked, words);
});

test("on, a quick look-up is today's: the quick helper, 45 seconds and the same words; a better one runs the better helper with 90 seconds and its own timed-out words", { timeout: 30_000 }, async () => {
  assert.deepEqual([lookUpWithinMs, betterLookUpWithinMs], [45_000, 90_000]);
  assert.equal(questionTimeoutMs, 120_000);
  assert.equal(betterLookUpSeconds, "a minute and a half");
  assert.equal(betterLookUpLate, "The better look-up took more than a minute and a half and was stopped.");
  const { tool, recorded } = made();
  await tool.run({ question: "tides" });
  tool.allow();
  await tool.run({ question: "tides", quality: "better" });
  assert.deepEqual(recorded.map((one) => one.model), [chatModel, "opus"]);
  const hanging: Helper = (_question, signal) => new Promise((resolve) => signal.addEventListener("abort", () => resolve({ ...answered(""), answer: null, error: "stopped" })));
  const late = made({ better: hanging, withinMs: 50 });
  assert.deepEqual(await late.tool.run({ question: "tides", quality: "better" }), { content: betterLookUpLate, isError: true });
  assert.equal(late.recorded[0].ended, "timed out");
  const slowQuick = made({ quick: async () => new Promise((resolve) => setTimeout(() => resolve(answered("Late.")), 200)), withinMs: 50 });
  assert.equal((await slowQuick.tool.run({ question: "tides" })).isError, false, "a quick one keeps the quick limit, not the better one's");
  assert.equal(lookUpEndings["timed out"], "The look-up took too long and was stopped.");
});

test("after outside text, a better look-up goes through the same check as a quick one: block refuses it, ask asks once with the exact question saying it's a better look-up, and a no, hidden characters, a long question or a second try get today's refusals", async () => {
  const blocked = made({ afterOutside: "block" });
  blocked.tool.saw();
  assert.deepEqual(await blocked.tool.run({ question: "tides", quality: "better" }), { content: afterOutsideRefused, isError: true, refused: true });
  assert.deepEqual([blocked.used, blocked.tool.outsideCounts()], [[], { asked: 0, yes: 0, refused: 1 }]);
  const shown: [string, boolean | undefined][] = [];
  const answers = [true, false];
  const asked = made({ afterOutside: "ask" });
  asked.tool.askWith(async (question, better) => (shown.push([question, better]), answers.shift() ?? false));
  asked.tool.saw();
  assert.equal((await asked.tool.run({ question: "x".repeat(questionCap + 1), quality: "better" })).content, tooLong(questionCap + 1));
  assert.equal((await asked.tool.run({ question: "tides", quality: "better" })).isError, false);
  assert.deepEqual(await asked.tool.run({ question: "tides again", quality: "better" }), { content: oneLookUp, isError: true, refused: true }, "one a message");
  asked.tool.allow();
  asked.tool.askWith(async (question, better) => (shown.push([question, better]), answers.shift() ?? false));
  assert.deepEqual(await asked.tool.run({ question: "tides", quality: "better" }), { content: afterOutsideNo, isError: true, refused: true });
  asked.tool.allow();
  asked.tool.askWith(async (question, better) => (shown.push([question, better]), true));
  assert.equal((await asked.tool.run({ question: "tides\u200b", quality: "better" })).isError, true, "hidden characters are refused before he's asked");
  asked.tool.allow();
  asked.tool.askWith(async (question, better) => (shown.push([question, better]), true));
  asked.tool.said("What's in my inbox?");
  assert.deepEqual(await asked.tool.run({ question: "tides", quality: "better" }), { content: betterLookUpUnasked, isError: true }, "and one his words didn't ask for is refused before he's asked");
  assert.deepEqual(shown, [["tides", true], ["tides", true]]);
  assert.deepEqual(asked.used, ["better: tides"]);
  const quickAsked: [string, boolean | undefined][] = [];
  const quick = made({ afterOutside: "ask" });
  quick.tool.askWith(async (question, better) => (quickAsked.push([question, better]), true));
  quick.tool.saw();
  await quick.tool.run({ question: "tides" });
  assert.deepEqual(quickAsked, [["tides", false]]);
  const question = actionQuestion("look_up", { question: "tides", quality: "better" });
  assert.equal(question, actionQuestion("look_up", { question: "tides" }).replace("look this up on the web,", "look this up on the web, a better look-up on Opus that can take up to a minute and a half,"));
  assert.ok(question.includes(betterLookUpSeconds));
  const chatSource = readFileSync(new URL("../src/chat.ts", import.meta.url), "utf8");
  assert.match(chatSource, /askWith\?\.\(\(question, better\) => confirm\(lookUpToolName, better === true \? \{ question, quality: "better" \} : \{ question \}\)\);/);
});

test("each look-up's line in the look-up log and its numbers in the answer log name the model, quick or better, only with the switch on", async () => {
  const { tool, recorded } = made();
  await tool.run({ question: "tides" });
  tool.allow();
  await tool.run({ question: "tides", quality: "better" });
  const at = new Date("2026-12-03T10:00:00Z");
  assert.deepEqual(recorded.map((one) => lookUpLine("auto", "claude", one, at).model), [chatModel, "opus"]);
  assert.deepEqual(recorded.map((one) => lookUpNumbers("auto", "api", one).model), [chatModel, "opus"]);
  const off = made({ on: false });
  await off.tool.run({ question: "tides" });
  assert.equal("model" in lookUpNumbers("auto", "claude", off.recorded[0]), false);
});

test("the better helpers are today's helpers with Opus: claude -p gets --model opus and nothing else different, the found-only list included, and the API gets Opus 5.5's id and its prices", async () => {
  assert.deepEqual(betterLookUpModels, { claude: "opus", api: "claude-opus-5-5" });
  assert.equal(betterLookUpModels.claude, betterModel, "the same alias as a better page");
  const dir = await mkdtemp(join(tmpdir(), "fake-claude-better-"));
  const program = join(dir, "claude");
  const seen = join(dir, "seen.jsonl");
  const init = { type: "system", subtype: "init", tools: ["WebFetch", "WebSearch"], apiKeySource: "none", claude_code_version: "2.1.327" };
  const result = { type: "result", subtype: "success", is_error: false, num_turns: 3, duration_ms: 31_000, total_cost_usd: 0.21, result: "High tide is at 6.04." };
  await writeFile(program, `#!/usr/bin/env node\nconst fs = require("node:fs");\nfs.readFileSync(0, "utf8");\nfs.appendFileSync(${JSON.stringify(seen)}, JSON.stringify({ args: process.argv.slice(2), files: fs.readdirSync(process.cwd()) }) + "\\n");\nprocess.stdout.write(${JSON.stringify(`${JSON.stringify(init)}\n${JSON.stringify(result)}\n`)});\n`);
  await chmod(program, 0o755);
  const path = `${dirname(process.execPath)}:/usr/bin:/bin`;
  const guard = join(dir, "guard.js");
  await writeFile(guard, "");
  try {
    for (const onlyResults of [false, true]) {
      await rm(seen, { force: true });
      for (const model of [chatModel, betterLookUpModels.claude]) {
        const helped = await claudeHelper({ model, credential: { CLAUDE_CODE_OAUTH_TOKEN: "plan" }, program, path, guard, ...(onlyResults ? { onlyResults: true } : {}) })("tides", new AbortController().signal);
        assert.equal(helped.answer, "High tide is at 6.04.");
      }
      const runs = (await readFile(seen, "utf8")).trim().split("\n").map((line) => JSON.parse(line) as { args: string[]; files: string[] });
      assert.equal(runs[1].args[runs[1].args.indexOf("--model") + 1], "opus");
      const settings = (args: string[]) => args[args.indexOf("--settings") + 1];
      assert.deepEqual(runs.map((run) => run.args), [helperArgs(chatModel, settings(runs[0].args)), helperArgs("opus", settings(runs[1].args))], "nothing else differs");
      assert.deepEqual(runs.map((run) => run.files), onlyResults ? [[".searched-sites"], [".searched-sites"]] : [[], []], "with JARVIS_WEB_FOUND_ONLY the better run gets its own found list too");
      if (onlyResults) for (const run of runs) assert.match(settings(run.args), /\.searched-sites' \|\| exit 2/);
      else for (const run of runs) assert.equal(settings(run.args), helperSettings(process.execPath, guard));
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  const bodies: Record<string, unknown>[] = [];
  const server = createServer((request, response) => {
    let raw = "";
    request.on("data", (piece: Buffer) => (raw += piece.toString()));
    request.on("end", () => {
      bodies.push(JSON.parse(raw) as Record<string, unknown>);
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ content: [{ type: "text", text: "High tide is at 6.04." }], usage: { input_tokens: 2_000, cache_creation_input_tokens: 100, cache_read_input_tokens: 400, output_tokens: 150, server_tool_use: { web_search_requests: 1 } }, stop_reason: "end_turn" }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/messages`;
    const helped = await apiHelper({ apiKey: "sk-ant-test-key", model: betterLookUpModels.api, now: () => 0, prices: pricesPerMTok[betterLookUpModels.api], url })("tides", new AbortController().signal);
    assert.equal(bodies[0].model, "claude-opus-5-5");
    assert.ok(Math.abs((helped.numbers.costEstimateUsd ?? 0) - ((2_000 * 4 + 100 * 5 + 400 * 0.2 + 150 * 20) / 1_000_000 + searchPriceUsd)) < 1e-12);
  } finally {
    await new Promise<void>((resolve) => (server.closeAllConnections(), server.close(() => resolve())));
  }
});

test("Opus 5.5 is priced at $4 in, $5 to write the cache, $0.20 to read it and $20 out per million tokens, the same at any length", () => {
  assert.deepEqual(pricesPerMTok["claude-opus-5-5"], { input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20, longPromptOver: 100_000, longInput: 4, longCacheWrite: 5, longCacheRead: 0.2, longOutput: 20 });
  const prices = pricesPerMTok["claude-opus-5-5"];
  const used = { input: 150_000, cacheWrite: 0, cacheRead: 0, output: 1_000 };
  assert.ok(Math.abs(answerCost(prices, used) - (150_000 * 4 + 1_000 * 20) / 1_000_000) < 1e-12);
});

test("when Jarvis starts a better look-up he says it takes a bit longer and his note says better; a quick one, or one his code will refuse, is as before", async () => {
  assert.equal(lookingUpBetter, "Looking that up carefully; this one takes a bit longer.");
  assert.equal(lookingUpNote("tides", true), "looking up (better): tides");
  assert.equal(lookingUpNote("tides"), "looking up: tides");
  const spoken: string[] = [];
  let shown = "";
  const { tool } = made();
  const session = {
    async ask(_question: string, listener: { text?: (delta: string) => void; tool?: (name: string, input: unknown) => void } = {}) {
      listener.tool?.("mcp__web__look_up", { question: "tides", quality: "better" });
      listener.tool?.("look_up", { question: "tides" });
      listener.tool?.("look_up", { question: "tides", quality: "Better" });
      listener.text?.("Done.");
      return { text: "Done.", firstWordsMs: 400, totalMs: 900 };
    },
    readyMs: () => null,
    costUsd: () => 0.01,
    stoppedReason: () => null,
    close() {},
  };
  const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
  const speech: AnswerSpeech = { text: (delta) => void spoken.push(delta), tool: () => {}, gap: () => {}, restart: () => {}, end: () => {}, stop: () => {}, finish: () => false, done: async () => {}, report: () => report };
  const typed = async function* () {
    yield "A better look at the tides, please.";
  };
  await runChat({ lines: typed(), session, write: (text) => void (shown += text), prompt: () => {}, questionTimeoutMs, philSaid: (text) => tool.said(text), speak: () => speech, web: { helper: async () => Promise.reject(new Error("unused")), now: () => 0, tool } });
  assert.deepEqual(spoken.filter((piece) => piece.includes("Looking")), [` ${lookingUpBetter} `, ` ${lookingUp} `, ` ${lookingUp} `]);
  assert.ok(shown.includes("(looking up (better): tides)"));
  assert.equal(shown.split("(looking up: tides)").length - 1, 2);
});

test("Jarvis builds the better look-up helper only with the switch on and look-ups on auto, wrapped as the quick one is, gives it only to chats that aren't a guest's, and names both models in his start-up line", () => {
  assert.match(jarvisSource, /const guarded = \(helper: Helper\) => lookingOnWall\(config\.lockdown === true \? lockedHelper\(helper, \(\) => lockdownWatch\?\.shut\(\) \?\? true\) : helper, shown\);/);
  assert.match(jarvisSource, /const webHelper = anyHelper === undefined \? undefined : guarded\(anyHelper\);/);
  assert.match(jarvisSource, /const betterHelper = !better \|\| config\.web !== "auto" \? undefined : config\.webBy === "api" \? apiHelper\(\{ apiKey: config\.apiKey, model: betterLookUpModels\.api, now, prices: pricesPerMTok\[betterLookUpModels\.api\] \}\) : config\.webToken === null \? undefined : claudeHelper\(\{ model: betterLookUpModels\.claude, credential: \{ \[planToken\]: config\.webToken \}, \.\.\.\(config\.foundOnly === true \? \{ onlyResults: true \} : \{\}\) \}\);/);
  assert.match(jarvisSource, /const betterLookUps = betterHelper === undefined \|\| webHelper === undefined \? undefined : \{ helper: guarded\(betterHelper\), models: \{ quick: chatModel, better: betterLookUpModels\[config\.webBy\] \} \};/);
  assert.match(jarvisSource, /\.\.\.\(guest \|\| betterLookUps === undefined \? \{\} : \{ better: betterLookUps \}\)/);
  assert.match(jarvisSource, /lookUpsLine\(config\.webBy, .*, betterLookUps\?\.models\)/);
  assert.equal(lookUpsLine("claude", null, { quick: chatModel, better: "opus" }), "Look-ups: on, through Claude Code on your Claude plan (claude-haiku-5-5, or opus for a better one of his own when you ask for one, which can take up to 90 seconds). Say look up and a question, or type /lookup and a question.");
  assert.equal(lookUpsLine("api", "broken", { quick: chatModel, better: "claude-opus-5-5" }), lookUpsLine("api", "broken"));
});

test("his live facts tell him when to choose a better look-up only with the switch on and look-ups on auto, never in a guest chat", async () => {
  const { factsWiring } = await import("./live-facts.js");
  const base: FactsInput = { voice: "kokoro", ears: "wake", followUp: 6, hubTools: true, hubActions: true, codeWordsReachHub: true, trainAlerts: true, brainQuestions: true, clock: false, web: "auto" };
  const on = liveFacts({ ...base, betterLookUps: true });
  assert.ok(on.includes(`Your look_up takes a quality: leave it out for a quick look-up, as usual, and set it to better only when he asks for ${betterAsked}. A better one runs on Opus and can take up to a minute and a half, and he hears that it takes a bit longer. Never choose better yourself.`), on);
  assert.equal(liveFacts(base), on.replace(/ Your look_up takes a quality: [^]*?Never choose better yourself\./, ""));
  assert.ok(!liveFacts({ ...base, web: "ask", betterLookUps: true }).includes("Your look_up takes a quality"));
  const wiringConfig = { ears: "wake", followUp: 6, hubActions: true, hubToken: "t", trainAlerts: true, web: "auto", brainQuestions: true, clock: false, modes: false, guest: false, reminders: false, morning: false, voices: false, otherVoices: "answer", musicYes: "always", phone: false, wall: false, wallBrain: false, projector: false, wallPages: "off" } as unknown as Parameters<typeof factsWiring>[0];
  assert.equal(factsWiring(wiringConfig, { voice: "kokoro", guest: false, hubOn: true, atHub: null, betterLookUps: true }).input.betterLookUps, true);
  assert.equal("betterLookUps" in factsWiring(wiringConfig, { voice: "kokoro", guest: true, hubOn: false, atHub: null, betterLookUps: true }).input, false);
  const wiring = /factsWiring\(config, \{[^\n]*\}\);/.exec(jarvisSource)?.[0] ?? "";
  assert.ok(wiring.includes(" betterLookUps: betterLookUps !== undefined,") || wiring.includes(" betterLookUps: betterLookUps !== undefined }"), wiring);
});

test("a better look-up never runs past 20 seconds before his answer's own time runs out, and with less than a quick look-up's 45 seconds of it left he's told to make a quick one", () => {
  assert.equal(answerMarginMs, 20_000);
  for (const [left, within] of [[null, 90_000], [120_000, 90_000], [110_000, 90_000], [100_000, 80_000], [65_000, 45_000], [64_999, null], [20_000, null], [0, null]] as const) assert.equal(betterLookUpMs(left), within, String(left));
  for (const [left, within] of [[null, 50], [120_000, 50], [20_050, 50], [20_049, null]] as const) assert.equal(betterLookUpMs(left, 50), within, `a shorter most: ${left}`);
  assert.match(betterLookUpNoTime, /Too little of this answer's time is left for a better look-up, so nothing was looked up and this message's look-up is still there\. Call look_up again without quality for a quick one\./);
  assert.ok(!betterLookUpNoTime.includes('"'));
});

test("with too little of the answer's time left, a better look-up is refused before anything runs or Phil is asked, his line is the quick one's, and a quick one still runs; a new message forgets the last answer's time", async () => {
  const { tool, used } = made({ afterOutside: "ask" });
  let asked = 0;
  tool.askWith(async () => (asked++, true));
  tool.saw();
  tool.timeLeftWith(() => 64_999);
  assert.equal(tool.startsBetter({ question: "tides", quality: "better" }), false);
  assert.deepEqual(await tool.run({ question: "tides", quality: "better" }), { content: betterLookUpNoTime, isError: true });
  assert.deepEqual([used, asked], [[], 0]);
  assert.equal((await tool.run({ question: "tides" })).isError, false);
  assert.deepEqual([used, asked], [["quick: tides"], 1]);
  tool.allow();
  tool.askWith(async () => true);
  assert.equal(tool.startsBetter({ question: "tides", quality: "better" }), true, "allow forgets it");
  tool.timeLeftWith(() => 10_000);
  tool.block();
  tool.allow();
  tool.askWith(async () => true);
  assert.equal((await tool.run({ question: "tides", quality: "better" })).isError, false, "and so does block");
  assert.deepEqual(used, ["quick: tides", "better: tides"]);
});

test("with some of the answer's time spent, a better look-up is stopped 20 seconds before the answer's time runs out, not at 90 seconds", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let stopped = 0;
    const hanging: Helper = (_question, signal) => new Promise((resolve) => signal.addEventListener("abort", () => ((stopped += 1), resolve({ ...answered(""), answer: null, error: "stopped" }))));
    const { tool, recorded } = made({ better: hanging });
    tool.timeLeftWith(() => 70_000);
    const running = tool.run({ question: "tides", quality: "better" });
    mock.timers.tick(49_999);
    await Promise.resolve();
    assert.equal(stopped, 0);
    mock.timers.tick(1);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(stopped, 1, "stopped at 50 seconds: 70 left, less 20");
    assert.deepEqual(await running, { content: betterLookUpLate, isError: true });
    assert.equal(recorded[0].ended, "timed out");
  } finally {
    mock.timers.reset();
  }
});

test("his chat gives the look-up tool what's left of the answer's time, so a better look-up late in a long answer is refused, and one early in it runs", async () => {
  const seen: number[] = [];
  const outcomes: string[] = [];
  const run = async (timeout: number, spentMs: number) => {
    const { tool, used } = made();
    const session = {
      async ask(_question: string, listener: { text?: (delta: string) => void; tool?: (name: string, input: unknown) => void } = {}) {
        await new Promise((resolve) => setTimeout(resolve, spentMs));
        listener.tool?.("look_up", { question: "tides", quality: "better" });
        outcomes.push((await tool.run({ question: "tides", quality: "better" })).content);
        listener.text?.("Done.");
        return { text: "Done.", firstWordsMs: 400, totalMs: 900 };
      },
      readyMs: () => null,
      costUsd: () => 0.01,
      stoppedReason: () => null,
      close() {},
    };
    const original = tool.timeLeftWith;
    tool.timeLeftWith = (left) => original((() => (seen.push(left()), left())) as () => number);
    const typed = async function* () {
      yield asking;
    };
    await runChat({ lines: typed(), session, write: () => {}, prompt: () => {}, questionTimeoutMs: timeout, philSaid: (text) => tool.said(text), web: { helper: async () => Promise.reject(new Error("unused")), now: () => 0, tool } });
    return used;
  };
  assert.deepEqual(await run(64_000, 0), []);
  assert.equal(outcomes[0], betterLookUpNoTime);
  assert.deepEqual(await run(120_000, 100), ["better: tides"]);
  assert.match(outcomes[1], /^From the web/);
  assert.ok(seen.every((left) => left > 0 && left <= 120_000), JSON.stringify(seen));
  assert.ok(seen.some((left) => left < 120_000 - 50), "the time spent before the look-up counts");
});
