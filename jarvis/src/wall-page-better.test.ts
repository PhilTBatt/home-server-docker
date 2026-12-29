import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { BrainTools } from "./brain-tools.js";
import { readConfig } from "./config.js";
import type { LookedUp } from "./look-up.js";
import { lookUpLine, lookUpNumbers } from "./look-up-log.js";
import { switchesOf } from "./switches.js";
import { askedForBetter, betterChoice, betterTimedOut, betterUnasked, betterWithinMs, busyBetterWords, busyWords, capWords, createPageMaker, endedNote, noPageNumbers, pageLine, pageLineReasons, pageOutcomes, pagePrompt, pagesPerDay, pageToolDefinition, pageToolDescription, pageToolName, pageWithinMs, qualities, qualityField, qualityOf, startedBetterWords, startedNote, startedWords, withPageTool, wrongQuality, type BetterPages, type PageEnded, type PageGate, type PageHelper, type PageMakerDeps, type PageRun } from "./wall-page.js";
import { betterModel, betterPages, claudePageHelper, pageArgs, pageModel, pageSettings, pagesLine } from "./wall-page-claude.js";
import { betterInRules, pageToolInRules, readWallRules, rulesFor } from "./wall-rules.js";

const base = { ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "off" };
const planToken = "fake-plan-token-0123456789abcdef";
const pages = { ...base, JARVIS_HUB_TOOLS: "on", API_TOKEN: "t0k", JARVIS_CANVAS: "on", JARVIS_PAGES: "on", JARVIS_WEB_TOKEN: planToken };
const html = "<!doctype html><html><body><h1>A capacitor</h1></body></html>".padEnd(200, " ");
const envelope = { version: 1, kind: "page", id: "capacitor", title: "A capacitor filling", from: "claude-code", showOn: ["wall"], seconds: 300, private: false, body: { type: "toy", summary: "Drag the resistor and watch it fill.", messages: ["done"], html } };
const brief = "A capacitor charging and emptying through a resistor, with a slider for the resistance.";
const jarvisSource = readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8");
const realRules = new URL("../wall-rules.md", import.meta.url);

function ran(answer: string | null, failed: PageRun["failed"] = null): PageRun {
  return { answer, failed, numbers: { ...noPageNumbers, steps: 5, helperMs: 60_000, exit: failed === null ? 0 : 1 } };
}

function maker(more: Partial<PageMakerDeps> & { better?: BetterPages } = {}, on = true) {
  const used: string[] = [];
  const notes: string[] = [];
  let clock = 0;
  const helper: PageHelper = async (prompt) => (used.push(`quick: ${prompt}`), ran(JSON.stringify(envelope)));
  const better: BetterPages = { helper: async (prompt) => (used.push(`better: ${prompt}`), ran(JSON.stringify(envelope))), models: { quick: "sonnet", better: "opus" } };
  const made = createPageMaker({ helper, send: async () => ({ status: 200, fields: {} }), now: () => (clock += 1_500), secrets: [], note: (line) => notes.push(line), ...(on ? { better } : {}), ...more });
  made.said("Make me a better page, please.");
  return { made, used, notes };
}

function waiting(): { helper: PageHelper; finish: () => void; stops: () => number } {
  let finish: () => void = () => {};
  let stops = 0;
  const helper: PageHelper = (_prompt, signal) =>
    new Promise<PageRun>((resolve) => {
      finish = () => resolve(ran(JSON.stringify(envelope)));
      signal.addEventListener("abort", () => ((stops += 1), resolve(ran(null, "stopped"))));
    });
  return { helper, finish: () => finish(), stops: () => stops };
}

async function ended(made: ReturnType<typeof createPageMaker>): Promise<PageEnded> {
  const one = await made.settled();
  assert.ok(one !== null);
  return one;
}

test("JARVIS_BETTER is off unless on, needs JARVIS_PAGES or JARVIS_WEB=auto, refuses anything else, and is shown with his switches, one more with JARVIS_SPEAKS_ON, under the hub's 110", () => {
  assert.ok(!("better" in readConfig(pages)));
  assert.ok(!("better" in readConfig({ ...pages, JARVIS_BETTER: "off" })));
  assert.equal(readConfig({ ...pages, JARVIS_BETTER: "on" }).better, true);
  assert.equal(readConfig({ ...pages, JARVIS_BETTER: " on " }).better, true);
  const auto = { ...base, JARVIS_WEB: "auto", JARVIS_WEB_TOKEN: planToken };
  for (const by of ["claude", "api"]) assert.equal(readConfig({ ...auto, JARVIS_WEB_BY: by, JARVIS_BETTER: "on" }).better, true, `look-ups alone, by ${by}`);
  const needs = "JARVIS_BETTER is on, but it lets him ask for a better page or look-up on Opus, so it needs JARVIS_PAGES=on or JARVIS_WEB=auto too. Set one of those, or set JARVIS_BETTER=off";
  for (const web of [undefined, "off", "ask"]) assert.throws(() => readConfig({ ...base, JARVIS_WEB: web, JARVIS_WEB_TOKEN: planToken, JARVIS_BETTER: "on" }), { message: needs }, `JARVIS_WEB=${web}: his own look-ups need auto`);
  assert.equal("JARVIS_PAGES_BETTER" in switchesOf(readConfig({ ...pages, JARVIS_PAGES_BETTER: "on" })), false, "the old name is gone");
  assert.ok(!("better" in readConfig({ ...pages, JARVIS_PAGES_BETTER: "on" })), "and does nothing");
  assert.throws(() => readConfig({ ...pages, JARVIS_PAGES: "off", JARVIS_BETTER: "on" }), { message: needs });
  assert.throws(() => readConfig({ ...base, JARVIS_BETTER: "on" }), { message: needs });
  for (const value of ["yes", "On", "better", "opus"]) assert.throws(() => readConfig({ ...pages, JARVIS_BETTER: value }), { message: `JARVIS_BETTER must be on or off, not "${value}"` }, value);
  assert.equal(switchesOf(readConfig(base)).JARVIS_BETTER, "off");
  assert.equal(switchesOf(readConfig({ ...pages, JARVIS_BETTER: "on" })).JARVIS_BETTER, "on");
  const keys = Object.keys(switchesOf(readConfig({ ...pages, JARVIS_BETTER: "on", JARVIS_VOICE: "kokoro", JARVIS_SPEAKS_ON: "wall" })));
  assert.equal(keys.indexOf("JARVIS_BETTER"), keys.indexOf("JARVIS_WEB_FOUND_ONLY") + 1, "read beside the web settings, since it covers look-ups too");
  assert.ok(keys.includes("JARVIS_SPEAKS_ON"));
  assert.equal(keys.length, Object.keys(switchesOf(readConfig(base))).length + 1, "JARVIS_SPEAKS_ON is the one switch shown only with a voice");
  assert.ok(keys.length <= 110, String(keys.length));
});

test("off, make_wall_page is offered and run exactly as before: no quality in its definition or its words, and a quality sent anyway changes nothing", async () => {
  const tools: BrainTools = { definitions: [], run: async () => ({ content: "", isError: false }) };
  const { made, used, notes } = maker({}, false);
  assert.equal(made.better, false);
  assert.equal(withPageTool(tools, made).definitions[0], pageToolDefinition(false));
  for (const web of [false, true]) {
    assert.equal(pageToolDefinition(web, false), pageToolDefinition(web));
    assert.ok(!("quality" in (pageToolDefinition(web).input_schema as { properties: Record<string, unknown> }).properties));
    assert.ok(!/quality|better|ten minutes/.test(pageToolDescription(web)), String(web));
  }
  for (const quality of ["better", "quick", "best", 7]) {
    assert.deepEqual(qualityOf({ brief, quality }, false), { quality: "quick" }, String(quality));
  }
  assert.deepEqual(await made.run({ brief, quality: "better" }), { content: startedWords, isError: false });
  const done = await ended(made);
  assert.deepEqual(used, [`quick: ${pagePrompt(brief, false)}`], "the one helper, on the one model");
  assert.equal("model" in done, false);
  assert.deepEqual(notes, ["wall page: asked Claude Code for one (brief 87 characters)", `wall page: on the wall and in your drafts in 1.5 s (brief 87 characters, answer ${Buffer.byteLength(JSON.stringify(envelope))} bytes, page 200 bytes, 5 steps)`]);
  const sdk = readFileSync(new URL("../src/wall-page-sdk.ts", import.meta.url), "utf8");
  assert.match(sdk, /^ {2}return createSdkMcpServer\(\{\n {4}name: pageServerName,\n {4}tools: \[\n {6}tool\(pageToolName, pageToolDescription\(maker\.web\), \{ brief: z\.string\(\)\.describe\(briefField\) \}, async \(input\) => \{/m, "the Agent SDK's copy off is 176's");
  for (const onlyResults of [false, true]) assert.equal(pagesLine(null, true, onlyResults), pagesLine(null, true, onlyResults, false));
  assert.ok(!pagesLine(null, true).includes(betterModel));
});

test("off, a quality sent anyway gets the quick page's five minutes and its words, never the better page's", { timeout: 30_000 }, async () => {
  const slow = waiting();
  const { made } = maker({ helper: slow.helper, withinMs: 30, betterWithinMs: 60_000 }, false);
  try {
    await made.run({ brief, quality: "better" });
    const done = await ended(made);
    assert.equal(done.outcome, "timed out");
    assert.equal(made.line(), pageLine("timed out"));
  } finally {
    made.close();
  }
  assert.match(pageLine("timed out") ?? "", /it took more than five minutes, so it was stopped/);
  assert.equal(pageWithinMs, 5 * 60_000);
});

test("on, the tool offers quality, quick or better, in its definition and its description, and says when to choose better: only when Phil asks, never on his own", () => {
  const tools: BrainTools = { definitions: [], run: async () => ({ content: "", isError: false }) };
  const { made } = maker();
  assert.equal(made.better, true);
  assert.equal(withPageTool(tools, made).definitions[0], pageToolDefinition(false, true));
  assert.deepEqual(qualities, ["quick", "better"]);
  assert.deepEqual(pageToolDefinition(false, true).input_schema, { type: "object", properties: { brief: { type: "string", description: "What the page shows and what Phil can do with it, in plain words, at most 2000 characters.", maxLength: 2000 }, quality: { type: "string", enum: ["quick", "better"], description: qualityField } }, required: ["brief"], additionalProperties: false });
  assert.deepEqual(pageToolDefinition(true, true).input_schema, pageToolDefinition(false, true).input_schema);
  for (const web of [false, true]) {
    const description = pageToolDescription(web, true);
    assert.match(description, /the page goes up on the wall in a minute or two \(about ten minutes for a better one\) and waits in his drafts/);
    assert.ok(description.includes(betterChoice));
    assert.equal(description.replace(" (about ten minutes for a better one)", "").replace(` ${betterChoice}`, ""), pageToolDescription(web), "and nothing else changes");
    assert.equal(pageToolDefinition(web, true).description, description);
  }
  for (const words of [/only when Phil asks for a better, more careful, more thorough or more detailed one, the best one, or for it to take longer/, /about ten minutes/, /Otherwise leave it out or set "quick"/, /Never choose "better" yourself/]) assert.match(betterChoice, words);
  for (const words of [/quick \(the default/, /better \(about ten minutes\)/, /only when Phil asks for a better, more careful, more thorough or more detailed one, the best one, or for it to take longer/]) assert.match(qualityField, words);
  const sdk = readFileSync(new URL("../src/wall-page-sdk.ts", import.meta.url), "utf8");
  assert.match(sdk, /if \(maker\.better\) \{\n\s+return createSdkMcpServer\(\{\n\s+name: pageServerName,\n\s+tools: \[\n\s+tool\(pageToolName, pageToolDescription\(maker\.web, true\), \{ brief: z\.string\(\)\.describe\(briefField\), quality: z\.string\(\)\.optional\(\)\.describe\(qualityField\) \}, async \(input\) => \{\s+const outcome = await maker\.run\(input, record, gate\);/, "the Agent SDK's copy gives the same words and leaves checking the quality to his code, so a wrong one gets his words");
});

test("on, quality is read strictly: left out or quick is quick, better is better, and anything else starts nothing and says what's allowed", async () => {
  assert.deepEqual(qualityOf({ brief }, true), { quality: "quick" });
  assert.deepEqual(qualityOf({ brief, quality: "quick" }, true), { quality: "quick" });
  assert.deepEqual(qualityOf({ brief, quality: "better" }, true), { quality: "better" });
  const wrong = ["Better", "BETTER", " better", "better ", "best", "good", "opus", "sonnet", "", null, 1, true, ["better"], { better: true }];
  for (const quality of wrong) assert.deepEqual(qualityOf({ brief, quality }, true), { problem: wrongQuality }, JSON.stringify(quality));
  for (const words of [/quality must be "quick" or "better", or left out for quick/, /only when Phil asks for a better, more careful, more thorough or more detailed one, the best one, or for it to take longer/, /Call make_wall_page again/]) assert.match(wrongQuality, words);
  const { made, used } = maker();
  for (const quality of wrong) {
    assert.deepEqual(await made.run({ brief, quality }), { content: wrongQuality, isError: true }, JSON.stringify(quality));
    assert.equal(made.running(), false);
  }
  assert.deepEqual(used, []);
  assert.deepEqual(await made.run({ brief: "<p>x</p>", quality: "best" }), { content: "The brief must be plain words, with no HTML, tags, entities or code: describe the page, and Claude Code writes it. Rewrite it and call make_wall_page again.", isError: true }, "the brief is checked first");
  for (let n = 0; n < pagesPerDay; n++) {
    assert.equal((await made.run({ brief })).isError, false, `refused asks don't count: ${n}`);
    await made.settled();
  }
});

test("on, a quick page is today's: the quick helper, five minutes and the same words; a better page runs the better helper, has fifteen minutes and says it takes about ten", { timeout: 30_000 }, async () => {
  const { made, used, notes } = maker();
  assert.deepEqual(await made.run({ brief }), { content: startedWords, isError: false });
  assert.equal((await ended(made)).model, "sonnet");
  assert.deepEqual(await made.run({ brief, quality: "quick" }), { content: startedWords, isError: false });
  await made.settled();
  assert.deepEqual(await made.run({ brief, quality: "better" }), { content: startedBetterWords, isError: false });
  assert.equal((await ended(made)).model, "opus");
  assert.deepEqual(used, [`quick: ${pagePrompt(brief, false)}`, `quick: ${pagePrompt(brief, false)}`, `better: ${pagePrompt(brief, false)}`], "the same prompt either way");
  for (const words of [/Started: Claude Code is writing a better page in the background, which takes about ten minutes\./, /Tell Phil in one short line: That one takes about ten minutes; I'll put it on the wall when it's ready, and it'll be in your drafts\./]) assert.match(startedBetterWords, words);
  assert.equal(notes[0], "wall page (sonnet): asked Claude Code for one (brief 87 characters)");
  assert.match(notes[1], /^wall page \(sonnet\): on the wall and in your drafts in /);
  assert.equal(notes[4], "wall page (opus): asked Claude Code for one (brief 87 characters)");
  assert.match(notes[5], /^wall page \(opus\): on the wall and in your drafts in /);
  assert.equal(startedNote(87), "wall page: asked Claude Code for one (brief 87 characters)");
  const quickSlow = waiting();
  const quick = maker({ helper: quickSlow.helper, withinMs: 30, betterWithinMs: 60_000 });
  const betterSlow = waiting();
  const better = maker({ withinMs: 30, betterWithinMs: 60_000, better: { helper: betterSlow.helper, models: { quick: "sonnet", better: "opus" } } });
  const late = maker({ withinMs: 60_000, betterWithinMs: 30, better: { helper: waiting().helper, models: { quick: "sonnet", better: "opus" } } });
  try {
    await quick.made.run({ brief, quality: "quick" });
    assert.equal((await ended(quick.made)).outcome, "timed out", "quick keeps the quick limit");
    assert.equal(quick.made.line(), pageLine("timed out"));
    await better.made.run({ brief, quality: "better" });
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.deepEqual([better.made.running(), betterSlow.stops()], [true, 0], "a better page isn't stopped at the quick page's limit");
    await late.made.run({ brief, quality: "better" });
    const done = await ended(late.made);
    assert.deepEqual([done.outcome, done.model], ["timed out", "opus"]);
    assert.equal(late.made.line(), pageLine("timed out", true));
    assert.equal(endedNote(done).startsWith("wall page (opus): not up (timed out) in "), true);
  } finally {
    for (const one of [quick, better, late]) one.made.close();
  }
  assert.match(pageLine("timed out", true) ?? "", /it took more than fifteen minutes, so it was stopped/);
  assert.equal(betterTimedOut, "it took more than fifteen minutes, so it was stopped");
  assert.equal(betterWithinMs, 15 * 60_000);
  for (const outcome of pageOutcomes) if (outcome !== "timed out") assert.equal(pageLine(outcome, true), pageLine(outcome), outcome);
  assert.equal(pageLineReasons["timed out"], "it took more than five minutes, so it was stopped");
});

test("one page at a time whichever it is, and while a better one is being made the answer says it can take up to fifteen minutes", { timeout: 30_000 }, async () => {
  const slow = waiting();
  const { made } = maker({ better: { helper: slow.helper, models: { quick: "sonnet", better: "opus" } } });
  const quickSlow = waiting();
  const quick = maker({ helper: quickSlow.helper });
  try {
    await made.run({ brief, quality: "better" });
    for (const quality of [undefined, "quick", "better"]) assert.deepEqual(await made.run({ brief, quality }), { content: busyBetterWords, isError: true }, String(quality));
    for (const words of [/a better one that can take up to fifteen minutes/, /Tell Phil in one short line: I'm still making the better page, which can take up to fifteen minutes\./]) assert.match(busyBetterWords, words);
    slow.finish();
    await made.settled();
    await quick.made.run({ brief });
    assert.deepEqual(await quick.made.run({ brief, quality: "better" }), { content: busyWords, isError: true }, "a quick one running gives today's words");
    quickSlow.finish();
    await quick.made.settled();
    assert.deepEqual(await quick.made.run({ brief, quality: "better" }), { content: startedBetterWords, isError: false }, "and once it's done the better one starts");
    await quick.made.settled();
  } finally {
    made.close();
    quick.made.close();
  }
});

test("a page waiting on JARVIS_WEB_AFTER_OUTSIDE's question, when a better one has started meanwhile, gets the better page's busy words and starts nothing", { timeout: 30_000 }, async () => {
  const slow = waiting();
  const { made, used } = maker({ web: true, better: { helper: slow.helper, models: { quick: "sonnet", better: "opus" } } });
  let answer: (refused: string | null) => void = () => {};
  const asking: PageGate = () => new Promise((resolve) => (answer = resolve));
  try {
    const held = made.run({ brief: "A second page." }, undefined, asking);
    assert.deepEqual(await made.run({ brief, quality: "better" }, undefined, async () => null), { content: startedBetterWords, isError: false });
    answer(null);
    assert.deepEqual(await held, { content: busyBetterWords, isError: true });
    assert.deepEqual(used, []);
    slow.finish();
    await made.settled();
    const refused = await made.run({ brief, quality: "better" }, undefined, async () => "Refused: outside text came into this chat.");
    assert.deepEqual([refused.content, refused.isError, made.running()], ["Refused: outside text came into this chat.", true, false], "the question or refusal comes before a better page too");
    assert.deepEqual(used, []);
  } finally {
    made.close();
  }
  await made.settled();
});

test("better pages count towards the same 10 a London day as quick ones", async () => {
  const at = new Date("2026-12-03T12:00:00Z");
  const { made, used } = maker({ today: () => at });
  for (let n = 0; n < pagesPerDay; n++) {
    assert.equal((await made.run({ brief, quality: n % 2 === 0 ? "better" : "quick" })).isError, false, String(n));
    await made.settled();
  }
  for (const quality of [undefined, "quick", "better"]) assert.deepEqual(await made.run({ brief, quality }), { content: capWords, isError: true }, String(quality));
  assert.equal(used.filter((one) => one.startsWith("better")).length, 5);
  assert.equal(used.length, 10);
});

test("on, each page's look-up record and its log lines name the model that ran; off, they're as before", async () => {
  const records: LookedUp[] = [];
  const { made } = maker({ web: true });
  for (const quality of ["quick", "better"]) {
    await made.run({ brief, quality }, async (looked) => void records.push(looked));
    await made.settled();
  }
  assert.deepEqual(records.map((one) => one.model), ["sonnet", "opus"]);
  const at = new Date("2026-12-03T10:00:00Z");
  assert.deepEqual(records.map((one) => lookUpLine("page", "claude", one, at).model), ["sonnet", "opus"]);
  assert.deepEqual(records.map((one) => lookUpNumbers("page", "claude", one).model), ["sonnet", "opus"]);
  const quiet: LookedUp[] = [];
  const off = maker({ web: true }, false);
  await off.made.run({ brief }, async (looked) => void quiet.push(looked));
  await off.made.settled();
  assert.equal("model" in quiet[0], false);
  assert.equal("model" in lookUpLine("page", "claude", quiet[0], at), false);
  assert.equal("model" in lookUpNumbers("page", "claude", quiet[0]), false);
});

test("his status line names both models only with the switch on, and his code builds the better helper only then", () => {
  assert.equal(pagesLine(null, false, false, true), "Wall pages: on, written by Claude Code on your Claude plan (sonnet, or opus for a better page when you ask for one, which can take up to 15 minutes) from a brief of at most 2000 characters, one at a time and at most 10 a day, with no web search. They go up on the wall and into your drafts.");
  for (const onlyResults of [false, true]) assert.equal(pagesLine(null, true, onlyResults, true).replace(", or opus for a better page when you ask for one, which can take up to 15 minutes", ""), pagesLine(null, true, onlyResults));
  assert.equal(pagesLine("No skill.", false, false, true), pagesLine("No skill.", false));
  assert.match(jarvisSource, /const better = config\.better === true;/);
  assert.match(jarvisSource, /createPageMaker\(\{ helper: claudePageHelper\(\{ (credential: \{ \[planToken\]: config\.webToken \}, web: pagesWeb, \.\.\.\(pagesWeb && config\.foundOnly === true \? \{ onlyResults: true \} : \{\}\)) \}\), \.\.\.\(better \? \{ better: betterPages\(\{ \1 \}\) \} : \{\}\), send: /, "the better helper gets the same settings as the quick one");
  assert.match(jarvisSource, /process\.stdout\.write\(`\$\{pagesLine\(pagesWhy, pagesWeb, config\.foundOnly === true, better\)\}\\n`\)/);
  assert.match(jarvisSource, /rulesFor\(await readWallRules\(\), pagesOn, pagesOn && better\)/);
});

test("his rules tell him when to choose a better page on one line, kept only while better pages are on and can work", async () => {
  const rules = await readWallRules(realRules.pathname);
  const lines = rules.split("\n").filter((line) => line.includes(betterInRules));
  assert.equal(lines.length, 1, "one line");
  assert.ok(!lines[0].includes(pageToolInRules), "which doesn't name the tool, so it's left out by its own switch");
  for (const words of [/only when Phil asks for a better, more careful, more thorough or more detailed one, the best one, or for it to take longer/, /otherwise leave `quality` out/, /about ten minutes, so say that instead, and that you'll put it up when it's ready/, /Never choose it yourself/]) assert.match(lines[0], words);
  assert.equal(rulesFor(rules, true, true), rules);
  assert.equal(rulesFor(rules, true, false), rules.split("\n").filter((line) => line !== lines[0]).join("\n"));
  assert.equal(rulesFor(rules, true), rulesFor(rules, true, false));
  for (const better of [false, true]) {
    const off = rulesFor(rules, false, better);
    assert.ok(!off.includes(pageToolInRules), String(better));
    assert.equal(off.includes(betterInRules), better);
  }
  assert.ok(rules.indexOf(lines[0]) > rules.indexOf("3. **A page**"), "it follows the page line");
});

test("the better helper runs the same program in the same way, with --model opus, and the quick one stays on sonnet", { timeout: 30_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "fake-page-better-"));
  const program = join(dir, "claude");
  const seen = join(dir, "seen.jsonl");
  const init = { type: "system", subtype: "init", tools: ["Skill", "Read", "Glob", "Grep"], mcp_servers: [], permissionMode: "dontAsk", apiKeySource: "none", claude_code_version: "2.1.327" };
  const result = { type: "result", subtype: "success", is_error: false, num_turns: 5, duration_ms: 61_000, total_cost_usd: 0.21, result: JSON.stringify(envelope), usage: { input_tokens: 10, output_tokens: 900 } };
  await writeFile(program, `#!/usr/bin/env node\nconst fs = require("node:fs");\nfs.readFileSync(0, "utf8");\nfs.appendFileSync(${JSON.stringify(seen)}, JSON.stringify(process.argv.slice(2)) + "\\n");\nprocess.stdout.write(${JSON.stringify(`${JSON.stringify(init)}\n${JSON.stringify(result)}\n`)});\n`);
  await chmod(program, 0o755);
  const skill = new URL("../../.claude/skills/wall/", import.meta.url).pathname;
  const path = `${dirname(process.execPath)}:/usr/bin:/bin`;
  const guard = join(dir, "no-guard.js");
  try {
    const settings = { credential: { [planToken]: "plan-token" }, program, path, skill, guard };
    const better = betterPages(settings);
    assert.deepEqual(better.models, { quick: "sonnet", better: "opus" });
    assert.deepEqual([pageModel, betterModel], ["sonnet", "opus"]);
    const sent: Record<string, unknown>[] = [];
    const made = createPageMaker({ helper: claudePageHelper(settings), better, send: async (page) => (sent.push(page), { status: 200, fields: {} }), now: () => Date.now(), secrets: [] });
    made.said("A better page about tides.");
    for (const quality of ["quick", "better"]) {
      await made.run({ brief, quality });
      assert.equal((await ended(made)).outcome, "shown", quality);
    }
    const args = (await readFile(seen, "utf8")).trim().split("\n").map((line) => JSON.parse(line) as string[]);
    const settingsArg = pageSettings(process.execPath, guard, false);
    assert.deepEqual(args, [pageArgs("sonnet", settingsArg, false), pageArgs("opus", settingsArg, false)]);
    assert.equal(args[1][args[1].indexOf("--model") + 1], "opus");
    assert.deepEqual(args[0].filter((arg) => arg !== "sonnet"), args[1].filter((arg) => arg !== "opus"), "nothing else differs");
    assert.equal(sent.length, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  assert.equal(pageToolName, "make_wall_page");
});

test("a better page after outside text goes through the same check as a quick one: a brief too long to show whole is sent back, and Phil is asked once a message", async () => {
  const { createLookUpTool, pageAfterOutsideOnce, pageAfterOutsideTooLong } = await import("./look-up-tool.js");
  const { briefShown } = await import("./hub-tools.js");
  const tool = createLookUpTool({ helper: async () => Promise.reject(new Error("unused")), now: () => 0, afterOutside: "ask" });
  const asked: string[] = [];
  tool.allow();
  tool.askPageWith(async (text) => (asked.push(text), false));
  tool.saw();
  const { made, used } = maker({ web: true });
  made.said("Make me a better page about tides.");
  const long = "x".repeat(briefShown + 1);
  assert.deepEqual(await made.run({ brief: long, quality: "better" }, undefined, tool.page), { content: pageAfterOutsideTooLong(briefShown + 1), isError: true, refused: true });
  assert.equal((await made.run({ brief, quality: "better" }, undefined, tool.page)).isError, true);
  assert.deepEqual(asked, [brief], "asked about the better page's brief");
  assert.deepEqual(await made.run({ brief, quality: "quick" }, undefined, tool.page), { content: pageAfterOutsideOnce, isError: true, refused: true }, "and not again in that message, whichever quality");
  assert.deepEqual([used, made.running()], [[], false]);
});

test("a better page is made only when Phil's own message asks for one: outside text, another voice or a turn with no message of his gets refused words, not a quick page", async () => {
  assert.equal(askedForBetter.source, "\\b(better|careful|detailed|best|longer|thorough)\\b");
  assert.equal(askedForBetter.flags, "i");
  for (const words of [/only made when Phil's own message asks for a better, more careful, more thorough or more detailed one, the best one, or for it to take longer/, /nothing was started/, /Ask Phil whether he wants a better page, which takes about ten minutes, or a quick one/]) assert.match(betterUnasked, words);
  for (const own of [null, "", "What's in my inbox?", "Make me a page about the tides.", "Is the betterment of the garden on the list?", "Do your bestest."]) {
    const { made, used } = maker();
    made.said(own);
    assert.deepEqual(await made.run({ brief, quality: "better" }), { content: betterUnasked, isError: true }, String(own));
    assert.deepEqual([used, made.running()], [[], false], String(own));
    assert.deepEqual(await made.run({ brief }), { content: startedWords, isError: false }, "a quick page is still made, and the refusal wasn't counted");
    await made.settled();
  }
  for (const own of ["Make me a better page about tides.", "A careful one, please.", "Make it DETAILED.", "The best page you can about tides.", "Take longer over the tides page.", "Be thorough with it."]) {
    const { made, used } = maker();
    made.said(own);
    assert.deepEqual(await made.run({ brief, quality: "better" }), { content: startedBetterWords, isError: false }, own);
    await made.settled();
    assert.deepEqual(used, [`better: ${pagePrompt(brief, false)}`], own);
  }
  const off = maker({}, false);
  off.made.said(null);
  assert.deepEqual(await off.made.run({ brief, quality: "better" }), { content: startedWords, isError: false }, "off, quality is ignored as before, so nothing is refused");
  await off.made.settled();
});

test("Phil's own words are what he typed, said in his own voice or asked from his phone, only while that message is answered; another voice's words never count", { timeout: 30_000 }, async () => {
  const { runChat } = await import("./chat.js");
  const { phoneTag } = await import("./phone.js");
  const seen: (string | null)[] = [];
  const during: (string | null)[] = [];
  let latest: string | null = null;
  const philSaid = (text: string | null) => void (seen.push(text), (latest = text));
  const session = (answer = "Done.") => ({
    async ask(_question: string, listener: { text?: (delta: string) => void } = {}) {
      during.push(latest);
      listener.text?.(answer);
      return { text: answer, firstWordsMs: 400, totalMs: 900 };
    },
    readyMs: () => null,
    costUsd: () => 0.01,
    stoppedReason: () => null,
    close() {},
  });
  const typed = async function* (lines: string[]) {
    for (const line of lines) yield line;
  };
  await runChat({ lines: typed(["Make me a better page about tides."]), session: session(), write: () => {}, prompt: () => {}, questionTimeoutMs: 1000, philSaid });
  assert.deepEqual([during, seen], [["Make me a better page about tides."], ["Make me a better page about tides.", null]]);
  const talkWith = (voice?: { who: string | null; owner: boolean; score: number }) => ({
    check: async () => "Ears: ready",
    start: async () => ({ ok: true as const, id: 7 }),
    send: async () => ({ ok: true as const, heard: { text: "A better page about tides.", recordedMs: 2000, textMs: 300, ...(voice === undefined ? {} : { voice }) } }),
    drop: async () => null,
  });
  for (const [voice, voices, want] of [
    [undefined, undefined, "A better page about tides."],
    [{ who: "me", owner: true, score: 0.82 }, { other: "answer" as const }, "A better page about tides."],
    [{ who: "sam", owner: false, score: 0.7 }, { other: "answer" as const }, null],
    [{ who: "sam", owner: false, score: 0.7 }, { other: "name" as const }, null],
    [{ who: null, owner: false, score: 0.2 }, { other: "answer" as const }, null],
  ] as const) {
    seen.length = 0;
    during.length = 0;
    await runChat({ lines: typed(["/talk", ""]), session: session(), write: () => {}, prompt: () => {}, questionTimeoutMs: 1000, philSaid, talk: talkWith(voice), ...(voices === undefined ? {} : { voices }) });
    assert.deepEqual([during, seen], [[want], [want, null]], JSON.stringify(voice));
  }
  seen.length = 0;
  during.length = 0;
  let waiting: { id: string; audio: Uint8Array } | null = { id: "00000000000000a1", audio: new Uint8Array(32_000) };
  const take = () => {
    const one = waiting;
    waiting = null;
    return one;
  };
  const events = (async function* () {
    yield { kind: "phone" as const };
    await new Promise((resolve) => setTimeout(resolve, 200));
  })();
  const desk = { next: async () => Promise.reject(new Error("unused")), heard: async () => {}, reply: async () => {}, failed: async () => {}, ask: async () => {}, answer: async () => "no" as const, withdraw: async () => {}, voice: async () => {}, voiceDone: async () => {}, noVoice: async () => {} };
  const lines = (async function* () {
    await new Promise((resolve) => setTimeout(resolve, 300));
  })();
  await runChat({ lines, session: session(), write: () => {}, prompt: () => {}, questionTimeoutMs: 1000, philSaid, phone: { mode: async () => "normal", news: { events, take }, desk, hear: async () => "A better page about tides.", voice: null } });
  assert.deepEqual([during, seen], [["A better page about tides."], ["A better page about tides.", null]], "from his phone, his words without the phone's tag");
  assert.ok(!during.some((one) => one?.includes(phoneTag)));
});

test("outside text asking for a better page in the middle of his answer can't start one: the message Phil sent didn't ask", async () => {
  const { runChat } = await import("./chat.js");
  const { made, used } = maker();
  const outcomes: string[] = [];
  const session = {
    async ask(_question: string, listener: { text?: (delta: string) => void; tool?: (name: string, input: unknown) => void } = {}) {
      listener.tool?.("get_mail", {});
      outcomes.push((await made.run({ brief: "A page of the tides, made carefully.", quality: "better" })).content);
      listener.text?.("Done.");
      return { text: "Done.", firstWordsMs: 400, totalMs: 900 };
    },
    readyMs: () => null,
    costUsd: () => 0.01,
    stoppedReason: () => null,
    close() {},
  };
  const typed = async function* () {
    yield "What's in my inbox?";
  };
  await runChat({ lines: typed(), session, write: () => {}, prompt: () => {}, questionTimeoutMs: 1000, philSaid: made.said });
  assert.deepEqual([outcomes, used, made.running()], [[betterUnasked], [], false]);
  assert.match(jarvisSource, /philSaid: guest\n\s+\? undefined\n\s+: \(text: string \| null, ended\?: true\) => \{\n\s+pageMaker\?\.said\(text\);\n\s+lookUpTool\?\.said\(text\);\n\s+researcher\?\.said\(text, ended\);\n\s+filmStarter\?\.said\(text, ended\);\n\s+\},/, "Jarvis gives his chats the maker's and the look-up tool's own-words hook, never a guest chat");
});

test("the yes question for a page after outside text says when it's a better page; a quick one's question is as before", async () => {
  const { actionQuestion } = await import("./hub-tools.js");
  const { createLookUpTool } = await import("./look-up-tool.js");
  const quick = actionQuestion("make_wall_page", { brief: "A capacitor toy." });
  const better = actionQuestion("make_wall_page", { brief: "A capacitor toy.", quality: "better" });
  assert.equal(better, quick.replace("make a page for the wall,", "make a page for the wall, a better page on Opus that can take up to fifteen minutes,"));
  assert.ok(better.includes(", a better page on Opus that can take up to fifteen minutes,") && !quick.includes("Opus"));
  assert.equal(actionQuestion("make_wall_page", { brief: "A capacitor toy.", quality: "quick" }), quick);
  const tool = createLookUpTool({ helper: async () => Promise.reject(new Error("unused")), now: () => 0, afterOutside: "ask" });
  const asked: [string, boolean | undefined][] = [];
  for (const better of [true, false, undefined]) {
    tool.allow();
    tool.askPageWith(async (text, more) => (asked.push([text, more]), false));
    tool.saw();
    await tool.page("A toy.", better);
  }
  assert.deepEqual(asked, [["A toy.", true], ["A toy.", false], ["A toy.", false]]);
  const gated: [string, boolean | undefined][] = [];
  const { made } = maker({ web: true });
  for (const quality of ["better", "quick", undefined]) {
    await made.run({ brief, quality }, undefined, async (text, more) => (gated.push([text, more]), null));
    await made.settled();
  }
  assert.deepEqual(gated, [[brief, true], [brief, false], [brief, false]], "his code passes the page's quality to the question");
  const chatSource = readFileSync(new URL("../src/chat.ts", import.meta.url), "utf8");
  assert.match(chatSource, /askPageWith\?\.\(\(brief, better\) => confirm\(pageToolName, better === true \? \{ brief, quality: "better" \} : \{ brief \}\)\);/);
});

test("with look-ups off, a better page goes through his pages' own outside-text watch exactly as a quick one does: asked about once a message, saying it's a better page, or refused", async () => {
  const { runChat } = await import("./chat.js");
  const { createOutsideWatch, pageAfterOutsideOnce, pageAfterOutsideRefused } = await import("./look-up-tool.js");
  const watch = createOutsideWatch({ afterOutside: "ask" });
  const { made, used } = maker({ web: true });
  const outcomes: string[] = [];
  const prompts: string[] = [];
  const session = {
    async ask(_question: string, listener: { text?: (delta: string) => void; tool?: (name: string, input: unknown) => void } = {}) {
      listener.tool?.("get_mail", {});
      outcomes.push((await made.run({ brief, quality: "better" }, undefined, watch.page)).content);
      await made.settled();
      outcomes.push((await made.run({ brief }, undefined, watch.page)).content);
      listener.text?.("Done.");
      return { text: "Done.", firstWordsMs: 400, totalMs: 900 };
    },
    readyMs: () => null,
    costUsd: () => 0.01,
    stoppedReason: () => null,
    close() {},
  };
  const typed = async function* () {
    yield "A better page about the tides, please.";
  };
  await runChat({ lines: typed(), session, write: () => {}, prompt: () => {}, questionTimeoutMs: 1000, philSaid: made.said, outside: watch, confirm: async (prompt) => (prompts.push(prompt), "yes") });
  await made.settled();
  assert.deepEqual(outcomes, [startedBetterWords, pageAfterOutsideOnce]);
  assert.equal(prompts.length, 1);
  assert.match(prompts[0] ?? "", /Jarvis wants to have Claude Code make a page for the wall, a better page on Opus that can take up to fifteen minutes, searching the web/);
  assert.deepEqual(used, [`better: ${pagePrompt(brief, true)}`]);
  const blocked = createOutsideWatch({ afterOutside: "block", startOutside: true });
  const other = maker({ web: true });
  other.made.said("A better page, please.");
  assert.deepEqual(await other.made.run({ brief, quality: "better" }, undefined, blocked.page), { content: pageAfterOutsideRefused, isError: true, refused: true });
  assert.deepEqual(other.used, []);
});
