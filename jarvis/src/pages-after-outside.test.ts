import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { BrainTools } from "./brain-tools.js";
import { createOutsideWatch, pageAfterOutsideNo, pageAfterOutsideOnce, pageAfterOutsideRefused, pageAfterOutsideTooLong } from "./look-up-tool.js";
import { briefShown } from "./hub-tools.js";
import { createPageMaker, noPageNumbers, pageToolName, startedWords, withPageTool, type PageHelper, type PageMaker } from "./wall-page.js";
import { pageServer } from "./wall-page-sdk.js";

const jarvisSource = readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8");
const brief = "A capacitor charging and emptying through a resistor, with a slider for the resistance.";
const html = "<!doctype html><html><body><h1>A capacitor</h1></body></html>".padEnd(200, " ");
const envelope = { version: 1, kind: "page", id: "capacitor", title: "A capacitor filling", from: "claude-code", showOn: ["wall"], seconds: 300, private: false, body: { type: "toy", summary: "Drag the resistor and watch it fill.", messages: ["done"], html } };

function maker(): { made: PageMaker; used: string[] } {
  const used: string[] = [];
  const helper: PageHelper = async (prompt) => (used.push(prompt), { answer: JSON.stringify(envelope), failed: null, numbers: { ...noPageNumbers, steps: 3, exit: 0 } });
  return { made: createPageMaker({ helper, send: async () => ({ status: 200, fields: {} }), now: () => 0, secrets: [], web: true }), used };
}

type Engine = (made: PageMaker, gate: (brief: string) => Promise<string | null>, input: unknown) => Promise<{ content: string; isError: boolean }>;

const engines: Record<string, Engine> = {
  api: async (made, gate, input) => {
    const tools: BrainTools = { definitions: [], run: async () => ({ content: "", isError: false }) };
    const outcome = await withPageTool(tools, made, undefined, gate).run(pageToolName, input);
    return { content: outcome.content, isError: outcome.isError };
  },
  sdk: async (made, gate, input) => {
    const server = pageServer(made, undefined, gate);
    const registered = (server.instance as unknown as { _registeredTools: Record<string, { handler: (input: unknown, extra: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }> }> })._registeredTools;
    const outcome = await registered[pageToolName].handler(input, {});
    return { content: outcome.content[0]?.text ?? "", isError: outcome.isError === true };
  },
};

for (const [name, run] of Object.entries(engines)) {
  test(`${name} engine, look-ups off: after outside text, ask asks Phil once a message with the whole brief and only a yes starts the page`, async () => {
    const watch = createOutsideWatch({ afterOutside: "ask" });
    const { made, used } = maker();
    const asked: string[] = [];
    const answers = [false, true];
    watch.allow();
    watch.askPageWith(async (text) => (asked.push(text), answers.shift() ?? false));
    assert.deepEqual(await run(made, watch.page, { brief }), { content: startedWords, isError: false }, "no outside text yet, so nobody is asked");
    await made.settled();
    watch.saw();
    assert.deepEqual(await run(made, watch.page, { brief: "x".repeat(briefShown + 1) }), { content: pageAfterOutsideTooLong(briefShown + 1), isError: true });
    assert.deepEqual(await run(made, watch.page, { brief }), { content: pageAfterOutsideNo, isError: true });
    assert.deepEqual(await run(made, watch.page, { brief }), { content: pageAfterOutsideOnce, isError: true }, "once a message");
    watch.block();
    watch.allow();
    watch.askPageWith(async (text) => (asked.push(text), answers.shift() ?? false));
    assert.deepEqual(await run(made, watch.page, { brief }), { content: startedWords, isError: false }, "a new message asks again, and a yes starts it");
    await made.settled();
    assert.deepEqual([asked, used.length], [[brief, brief], 2]);
    assert.deepEqual(watch.outsideCounts(), { asked: 1, yes: 1, refused: 0 });
  });

  test(`${name} engine, look-ups off: after outside text, block refuses every page with the web for the rest of the chat, and a resumed chat starts that way`, async () => {
    for (const startOutside of [false, true]) {
      const watch = createOutsideWatch({ afterOutside: "block", startOutside });
      const { made, used } = maker();
      watch.allow();
      if (!startOutside) {
        assert.equal((await run(made, watch.page, { brief })).isError, false);
        await made.settled();
        watch.saw();
      }
      for (let n = 0; n < 2; n++) {
        watch.allow();
        assert.deepEqual(await run(made, watch.page, { brief }), { content: pageAfterOutsideRefused, isError: true }, String(n));
      }
      assert.equal(used.length, startOutside ? 0 : 1);
      assert.deepEqual(watch.outsideCounts(), { asked: 0, yes: 0, refused: 1 });
    }
  });

  test(`${name} engine, look-ups off: with the setting off nothing is asked or refused, outside text or not`, async () => {
    const watch = createOutsideWatch({});
    const { made, used } = maker();
    watch.allow();
    watch.askPageWith(async () => assert.fail("nobody is asked"));
    watch.saw();
    for (let n = 0; n < 2; n++) {
      assert.deepEqual(await run(made, watch.page, { brief }), { content: startedWords, isError: false });
      await made.settled();
    }
    assert.equal(used.length, 2);
  });
}

test("Jarvis gives his pages their own outside-text watch only when look-ups are off, the setting is on, pages search the web and the chat isn't a guest's; the chat, the answer log and the page tool use it", () => {
  assert.match(jarvisSource, /const afterOutside = config\.webAfterOutside === undefined \? undefined : \{ afterOutside: config\.webAfterOutside, startOutside: setup\.chats === "resume" && \(setup\.history\.length > 0 \|\| setup\.earlierQuestions !== 0\) \};/);
  assert.match(jarvisSource, /createLookUpTool\(\{ helper: webHelper, now, record: \(looked\) => recordLookUp\("auto", looked\), closing: closing\.signal, \.\.\.afterOutside, \.\.\.\(guest \|\| betterLookUps === undefined \? \{\} : \{ better: betterLookUps \}\) \}\)/, "the look-up tool's settings are as before");
  assert.match(jarvisSource, /const pagesOutside = lookUpTool === undefined && afterOutside !== undefined && !guest && pageMaker\?\.web === true \? createOutsideWatch\(afterOutside\) : undefined;/);
  assert.match(jarvisSource, /const outsideText = lookUpTool \?\? pagesOutside;/);
  assert.match(jarvisSource, /const pageGate = afterOutside === undefined \? undefined : outsideText\?\.page;/);
  assert.match(jarvisSource, /\.\.\.\(outsideText === undefined \? \{\} : \{ outside: \(\) => outsideText\.outsideCounts\(\) \}\),/, "the answer log counts pages asked about with look-ups off too");
  assert.match(jarvisSource, /\n {6}outside: pagesOutside \?\? researchOutside,\n/, "the chat drives it, only when there's no look-up tool to, or research's own watch when pages have none");
  assert.match(jarvisSource, /tools: withPhraseTool\(withResearchTool\(withPageTool\(withLookUp\(.*\), guest \? undefined : pageMaker, recordPage, pageGate\), guest \? undefined : researcher\), phraseTool\),/);
});
