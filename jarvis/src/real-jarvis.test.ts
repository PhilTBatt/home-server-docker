import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { test, type TestContext } from "node:test";
import { startStandInEleven, standInMadeVoice, standInSound } from "./elevenlabs-stand-in.js";
import { noOnlineVoice } from "./online-voice-book.js";
import { plainAnswer } from "./stand-in-api.js";
import { kokoroSound, realJarvis, toClaude, toKokoro, type Asked } from "./real-jarvis-stand-in.js";
import { londonDate } from "./spend.js";
import { readySentence } from "./voice.js";

const typed = "what do you make of the quimblefrax";
const used = 1_000;

async function setUp(t: TestContext) {
  const eleven = await startStandInEleven();
  t.after(() => eleven.close());
  const hub = { locked: false };
  const house = await realJarvis({
    hub: ({ path }) => (path === "/lockdown" ? { body: { locked: hub.locked } } : path === "/system/features" ? { body: { lockdown: true } } : undefined),
    swaps: [
      { file: "elevenlabs", from: '"https://api.elevenlabs.io"', to: `"${eleven.url}"` },
      { file: "elevenlabs", from: /speakLimits = \{[^}]*\}/, to: "speakLimits = { startMs: 30_000, gapMs: 30_000, wholeMs: 30_000 }" },
      { file: "spare-voice", from: /headStartMs = [\d_]+/, to: "headStartMs = 30_000" },
      { file: "spare-voice", from: /lateMs = [\d_]+/, to: "lateMs = 30_000" },
    ],
  });
  t.after(() => house.close());
  const file = house.dataFile("online-voice.json");
  await writeFile(file, JSON.stringify({ ...noOnlineVoice(), pick: { id: standInMadeVoice, name: "The house voice", steady: 50 }, month: londonDate(new Date()).slice(0, 7), characters: used }), { mode: 0o600 });
  const outputs: string[] = [];
  return {
    hub,
    house,
    eleven,
    outputs,
    counted: async () => (JSON.parse(await readFile(file, "utf8")) as { characters: number }).characters,
    sent: () => eleven.seen.splice(0).map((one) => String(one.fields.text)),
    kokoro: () => house.asked.filter(toKokoro).map((one) => String((JSON.parse(one.body) as { input: unknown }).input)),
    async chat() {
      const before = house.played().length;
      const him = await house.start({ JARVIS_VOICE: "elevenlabs", JARVIS_ELEVENLABS_KEY: eleven.key });
      await him.type(typed);
      await house.until(() => house.played().length === before + 2, "both to be played");
      const code = await him.end();
      outputs.push(him.output());
      assert.equal(code, 0, him.output());
      return him.output();
    },
  };
}

const holds = (asked: Asked, secret: string) => JSON.stringify(asked).includes(secret);
const length = (lines: string[]) => lines.reduce((sum, line) => sum + line.length, 0);

test("started for real, he answers in the online voice, takes up the month's count where a restart left it, and gives each key only to whoever it's for", async (t) => {
  const { house, eleven, outputs, counted, sent, kokoro, chat } = await setUp(t);
  const asked = [...eleven.seen];
  const first = await chat();
  asked.push(...eleven.seen);
  const words = sent();
  assert.deepEqual([words, kokoro()], [[readySentence, plainAnswer], []]);
  assert.match(first, /Voice: ElevenLabs, voice The house voice.* 1,019 of this month's /);
  words.forEach((line, at) => assert.ok(house.played()[at].includes(standInSound(line, standInMadeVoice)), `what was played for "${line}" isn't what ElevenLabs made`));
  assert.equal(await counted(), used + length(words));
  await chat();
  asked.push(...eleven.seen);
  const again = sent();
  assert.ok(again.includes(plainAnswer));
  assert.equal(await counted(), used + length(words) + length(again), "the count went on, not back to nought");

  const files = await house.kept();
  const chats = house.asked.filter(toClaude);
  const toHub = house.asked.filter((one) => !toClaude(one));
  assert.ok(chats.some((one) => holds(one, typed)) && chats.every((one) => one.headers["x-api-key"] === house.secrets.claude));
  assert.ok(toHub.some((one) => one.headers.authorization === `Bearer ${house.secrets.hub}`));
  for (const [what, secret, others] of [
    ["ElevenLabs' key", eleven.key, house.asked],
    ["Claude's key", house.secrets.claude, toHub],
    ["the hub's token", house.secrets.hub, chats],
  ] as const) {
    assert.ok(![...outputs, files].some((text) => text.includes(secret)), `${what} was shown or kept`);
    assert.ok(!others.some((one) => holds(one, secret)), `${what} went to someone else`);
  }
  assert.ok(asked.every((one) => one.key === eleven.key && !one.body.includes(house.secrets.claude) && !one.body.includes(house.secrets.hub) && !one.body.includes(typed)));
});

test("started for real in a lockdown, he sends ElevenLabs nothing at all, from his first word on, and Kokoro says it", async (t) => {
  const { hub, house, eleven, counted, kokoro, chat } = await setUp(t);
  hub.locked = true;
  assert.match(await chat(), /the hub is locked down/);
  assert.deepEqual([eleven.seen.length, eleven.lists.length], [0, 0]);
  assert.deepEqual(kokoro(), [readySentence, plainAnswer]);
  kokoro().forEach((line, at) => assert.ok(house.played()[at].includes(kokoroSound(line)), line));
  assert.equal(await counted(), used);
});

test("started for real with no login for the hub, he has the brain and chat only, says so once and asks the hub nothing; with one he reads it, whatever a leftover line says", async (t) => {
  const house = await realJarvis();
  t.after(() => house.close());
  const said = "No login for the hub: there's no API_TOKEN";
  const alone = await house.start({ API_TOKEN: "", JARVIS_HUB_TOOLS: "on" });
  await alone.type("what do you make of the weather");
  assert.equal(await alone.end(), 0, alone.output());
  assert.equal(alone.output().split(said).length, 2, alone.output());
  assert.ok(house.asked.some(toClaude) && house.asked.every(toClaude), "nothing went to the hub");
  const him = await house.start({ JARVIS_HUB_TOOLS: "off" });
  assert.equal(await him.end(), 0, him.output());
  assert.ok(!him.output().includes(said), him.output());
  assert.ok(house.asked.some((one) => one.path === "/system/features" && one.headers.authorization === `Bearer ${house.secrets.hub}`));
});
