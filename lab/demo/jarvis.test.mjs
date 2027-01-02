import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "../../hub/node_modules/esbuild/lib/main.js";
import { makeData } from "../measure/data.mjs";
import { startHub, tokens } from "../measure/start.mjs";
import { files, jarvisParts, leftOut, needsBuiltins } from "./jarvis-build.mjs";
import { lengthIn, london, whenIn, withoutWhen } from "./jarvis-when.mjs";
import { soundAsWords, wordsAsSound } from "./jarvis-words.mjs";

const entry = fileURLToPath(new URL("./jarvis.mjs", import.meta.url));
const folder = mkdtempSync(join(tmpdir(), "demo-jarvis-"));
const bundled = (settings) => build({ entryPoints: [entry], bundle: true, format: "esm", write: false, metafile: true, logLevel: "silent", ...settings });

after(() => rmSync(folder, { recursive: true, force: true }));

describe("typed words sent as a recording", () => {
  test("come back as they went in", () => {
    for (const words of ["show me the weather", "café, 20 °C: what’s next?", "x".repeat(200)]) assert.equal(soundAsWords(wordsAsSound(words)), words);
  });
  test("are long enough for the hub and a whole number of samples", () => {
    const sound = wordsAsSound("hi");
    assert.ok(sound.length >= 8_000);
    assert.equal(sound.length % 2, 0);
  });
  test("a real recording isn't taken for words", () => assert.equal(soundAsWords(new Uint8Array(16_000).fill(7)), null));
});

describe("the times people say", () => {
  const now = new Date("2026-12-28T12:00:00Z");
  const cases = {
    "at half six": "2026-12-28 18:30",
    "tomorrow at 9": "2026-12-29 09:00",
    "on friday at 5pm": "2027-01-01 17:00",
    "at quarter to nine tonight": "2026-12-28 20:45",
    "in an hour and a half": "2026-12-28 13:30",
    "in 20 minutes": "2026-12-28 12:20",
    "sunday evening": "2027-01-03 18:00",
    "at 7 morning": "2026-12-29 07:00",
  };
  for (const [words, wanted] of Object.entries(cases)) {
    test(words, () => {
      const read = london(whenIn(words, now));
      assert.equal(`${read.day} ${read.time}`, wanted);
      assert.equal(withoutWhen(`feed the cat ${words}`).startsWith("feed the cat"), true);
    });
  }
  test("summer time", () => assert.equal(whenIn("tomorrow at 9am", new Date("2026-03-28T12:00:00Z")).toISOString(), "2026-03-29T08:00:00.000Z"));
  test("no time at all", () => assert.equal(whenIn("feed the cat", now), null));
  test("a length", () => assert.deepEqual(lengthIn("2 and a half hours"), { ms: 9_000_000, words: "2 hours and 30 minutes" }));
});

describe("the bundle", () => {
  test("for the browser leaves only the built-ins it says, and no Agent SDK", async () => {
    const made = await bundled({ platform: "browser", external: ["node:*"], plugins: [jarvisParts()] });
    const [output] = Object.values(made.metafile.outputs);
    assert.deepEqual([...new Set(output.imports.map((one) => one.path))].sort(), [...needsBuiltins].sort());
    const inputs = Object.keys(made.metafile.inputs);
    assert.deepEqual(inputs.filter((one) => /claude-agent-sdk|modelcontextprotocol/.test(one)), []);
    for (const name of leftOut) assert.equal(inputs.some((one) => one.endsWith(`jarvis/dist/${name}.js`)), false, name);
    const text = made.outputFiles[0].text;
    for (const name of files) assert.ok(text.includes(name.replace("jarvis/", "/app/")), name);
  });
});

describe("the real Jarvis against the real hub", () => {
  let hub;
  let jarvis;
  let words;
  const origin = () => `http://127.0.0.1:${hub.port}`;
  const ask = async (path, method = "GET", body = undefined, type = "application/json") => {
    const reply = await fetch(`${origin()}${path}`, { method, headers: { authorization: `Bearer ${tokens.hub}`, ...(body === undefined ? {} : { "content-type": type }) }, body: body === undefined || type !== "application/json" ? body : JSON.stringify(body) });
    return reply.json();
  };
  const ended = async (id, yes) => {
    let asks = 0;
    const questions = [];
    for (const late = Date.now() + 20_000; Date.now() < late; ) {
      const view = await ask(`/talk/${id}`);
      if (view.state === "answered" || view.state === "failed") return { ...view, questions };
      if (view.state === "asking" && view.asks !== asks) {
        asks = view.asks;
        questions.push(view.question);
        await ask(`/talk/${id}/answer`, "POST", { yes, asks });
      }
      await new Promise((done) => setTimeout(done, 30));
    }
    throw new Error("no answer in 20 seconds");
  };
  const say = async (text, yes = true) => ended((await ask("/talk", "POST", words(text), "application/octet-stream")).id, yes);
  const page = async () => (await ask("/wall/looking")).page?.id ?? null;
  const lights = async () => (await ask("/lights")).lights;

  before(async () => {
    const root = join(folder, "data");
    await makeData({ out: root, tokens });
    hub = await startHub({ root });
    await hub.ask("run");
    const { now } = await hub.ask("look");
    const outfile = join(folder, "jarvis.mjs");
    await bundled({ platform: "node", write: true, outfile, plugins: [jarvisParts({ home: join(folder, "home") })] });
    const { startJarvis, wordsAsSound: asSound } = await import(pathToFileURL(outfile).href);
    words = asSound;
    jarvis = await startJarvis({ hubUrl: origin(), token: tokens.jarvis, now, maker: "Somebody" });
    assert.equal(await jarvis.ready, true);
  });
  after(async () => {
    await jarvis?.stop();
    await hub?.stop();
  });

  test("the hub and the wall see him", async () => {
    assert.equal((await ask("/talk/status")).jarvis, true);
    assert.equal((await ask("/wall/jarvis")).running, true);
  });
  test("his own code opens a page, without asking if he heard right", async () => {
    const got = await say("show me the weather");
    assert.deepEqual([got.text, got.questions, await page()], ["It's on the wall.", [], "weather"]);
  });
  test("lights, in his words and in looser ones", async () => {
    await say("lights off");
    assert.equal((await lights()).some((one) => one.on), false);
    await say("switch the lights to green please");
    assert.equal((await lights()).every((one) => one.on && one.colour === "green"), true);
  });
  test("two things in one line", async () => {
    await say("make the lights red and then show me the sky");
    assert.equal(await page(), "sky");
    assert.equal((await lights())[0].colour, "red");
  });
  test("a list", async () => {
    await say("add milk to the shopping list");
    const { lists } = await ask("/lists");
    assert.ok(lists.find((one) => one.name === "shopping").items.some((one) => one.text === "milk"));
  });
  test("a timer through his real tool, cancelled only after a yes", async () => {
    assert.match((await say("set a timer for 5 minutes")).text, /^Done: 5 minutes/);
    const timers = async () => (await ask("/reminders")).reminders.filter((one) => one.text === "5 minute timer").length;
    assert.equal(await timers(), 1);
    const no = await say("cancel the timer", false);
    assert.equal(no.questions.length, 1);
    assert.equal(await timers(), 1);
    await say("cancel the timer");
    assert.equal(await timers(), 0);
  });
  test("words put on the wall are a real card", async () => {
    await say("put hello there on the wall");
    assert.equal(await page(), "canvas");
  });
  test("bedtime at a time, which at home Claude reads", async () => assert.match((await say("bedtime at half ten")).text, /^Bedtime today at 22:30/));
  test("he says plainly there's no AI here", async () => assert.match((await say("are you an AI?")).text, /no AI at all/));
  test("who made him is only what the demo was given", async () => assert.match((await say("who made you")).text, /^Somebody built me/));
  test("what he can't do is said plainly, with things to tap that work", async () => {
    const got = await say("write me a poem about turnips");
    assert.match(got.text, /this demo doesn't pay for that/);
    const offered = await ask("/talk/answers");
    assert.equal(offered.answers.length, 3);
    const tapped = await ask("/talk/tap", "POST", { key: offered.key, answer: offered.answers[0] });
    assert.doesNotMatch((await ended(tapped.id, true)).text, /doesn't pay for that/);
  });
  test("a quiz answer is left unmarked, not guessed at", async () => {
    await say("quiz me");
    assert.match((await say("because it's tidier")).text, /^I can't reach Claude to mark that\. The answer: /);
    await say("stop the quiz");
  });
  test("real sound is turned down, saying why", async () => {
    const { id } = await ask("/talk", "POST", new Uint8Array(16_000).fill(3), "application/octet-stream");
    const got = await ended(id, true);
    assert.equal(got.state, "failed");
    assert.match(got.text, /only to typed words/);
  });
});
