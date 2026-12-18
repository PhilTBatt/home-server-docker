import assert from "node:assert/strict";
import { test } from "node:test";
import { startAnswerSpeech } from "./answer-speech.js";
import { readConfig } from "./config.js";
import { interruptFact, phoneStopSay, quietWall, stoppedNote, stopWordIn, stopWords } from "./interrupt.js";
import { liveFacts, factsWiring } from "./live-facts.js";
import { switchesOf } from "./switches.js";
import { stopOnCutIn, type WakeEvent } from "./wake.js";
import { createWall, type WallReport } from "./wall.js";

const base = { ANTHROPIC_API_KEY: "sk-test", JARVIS_LOG: "off" };

test("JARVIS_INTERRUPT is off unless set to on, needs the wake word, shows in the switches, and anything else stops Jarvis", () => {
  assert.equal(readConfig(base).interrupt, undefined);
  assert.equal(switchesOf(readConfig(base)).JARVIS_INTERRUPT, "off");
  const on = readConfig({ ...base, JARVIS_INTERRUPT: " on ", JARVIS_EARS: "wake", EARS_TOKEN: "t0ken" });
  assert.equal(on.interrupt, true);
  assert.equal(switchesOf(on).JARVIS_INTERRUPT, "on");
  assert.throws(() => readConfig({ ...base, JARVIS_INTERRUPT: "yes" }), { message: 'JARVIS_INTERRUPT must be on or off, not "yes"' });
  for (const ears of ["off", "push"]) assert.throws(() => readConfig({ ...base, JARVIS_INTERRUPT: "on", JARVIS_EARS: ears, EARS_TOKEN: "t0ken" }), /JARVIS_INTERRUPT is on, but .* needs JARVIS_EARS=wake/, ears);
});

test("stop and its plain forms count, with Hey Jarvis and fillers around them or as the last sentence; questions about stopping and other words don't", () => {
  for (const word of stopWords) assert.equal(stopWordIn(word), true, word);
  for (const said of ["Hey Jarvis, stop.", "Jarvis stop!", "Stop, please.", "OK stop", "Okay, stop now.", "Right, that's enough.", "Hey Jarvis, be quiet.", "No, that's wrong. Stop.", "Can you stop?", "Stop talking, Jarvis.", "Hush now", "hey jarvis shut up"]) assert.equal(stopWordIn(said), true, said);
  for (const said of ["That'll do.", "Great. That'll do.", "Stop. That'll do."]) assert.equal(stopWordIn(said), true, said);
  for (const said of ["Set a timer for ten minutes. That'll do.", "Tell me about the moon. That's all.", "Stop the music.", "Where's the nearest bus stop?", "Stop. What's the weather?", "Is that enough?", "", "Never mind.", "Stop listening.", "Quiet mode on.", "Don't stop."]) assert.equal(stopWordIn(said), false, said);
  assert.ok(!/\?/.test(phoneStopSay));
  assert.match(stoppedNote, /nothing was asked/);
});

test("the live facts mention cutting in only with the switch on and the wake word, and it's off in a guest's facts the same way", () => {
  const input = { voice: "kokoro" as const, ears: "wake" as const, followUp: null, hubTools: false, hubActions: false, codeWordsReachHub: false, trainAlerts: false, brainQuestions: false, clock: false, web: "off" as const };
  assert.ok(liveFacts({ ...input, interrupt: true }).includes(interruptFact));
  assert.ok(!liveFacts(input).includes(interruptFact));
  assert.ok(!liveFacts({ ...input, ears: "push", interrupt: true }).includes(interruptFact));
  const config = readConfig({ ...base, JARVIS_INTERRUPT: "on", JARVIS_EARS: "wake", EARS_TOKEN: "t0ken" });
  assert.equal(factsWiring(config, { voice: "kokoro", guest: false, hubOn: false, atHub: null }).input.interrupt, true);
  assert.equal(factsWiring(readConfig(base), { voice: "kokoro", guest: false, hubOn: false, atHub: null }).input.interrupt, undefined);
});

function wallUnderTest() {
  const reports: WallReport[] = [];
  const clock = { at: 0 };
  const wall = createWall({ send: async (report) => void reports.push(report), gapMs: 0, heartbeatMs: 60_000, now: () => clock.at });
  return { wall, reports, clock };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

async function settled() {
  for (let round = 0; round < 10; round++) await tick();
}

test("on a cut-in the wall's answer in progress ends at once, so the wall stops thinking, the rest of the answer never reaches it, and the heard flash shows", async () => {
  const { wall, reports, clock } = wallUnderTest();
  const quiet = quietWall(wall.chat);
  const answer = quiet.chat.answer();
  answer.text("The first part.");
  await settled();
  assert.equal(reports.at(-1)?.activity, "thinking");
  quiet.cut();
  await settled();
  assert.equal(reports.at(-1)?.activity, "heard");
  clock.at = 60_000;
  answer.text(" The rest, written after the cut.");
  wall.muted(false);
  await settled();
  assert.equal(reports.at(-1)?.activity, "waiting", "idle, though the answer is still being written");
  answer.end(true);
  await settled();
  assert.ok(reports.every((report) => !JSON.stringify(report).includes("written after the cut")));
  assert.notEqual(reports.at(-1)?.activity, "done", "an abandoned answer doesn't flash done");
  const next = quiet.chat.answer();
  next.text("A fresh answer.");
  await settled();
  assert.equal(reports.at(-1)?.activity, "thinking", "a new answer after the cut is shown as usual");
  next.end(true);
  wall.close();
});

test("without a cut, the wrapped wall passes everything through as before, its quiet side included", async () => {
  const { wall, reports } = wallUnderTest();
  const quiet = quietWall(wall.chat);
  const answer = quiet.chat.quiet.answer();
  answer.text("Typed answer.");
  await settled();
  assert.equal(reports.at(-1)?.activity, "thinking");
  answer.end(true);
  await settled();
  assert.notEqual(reports.at(-1)?.activity, "thinking");
  wall.close();
});

test("a cut-in drops every sentence still waiting in the speech queue, and stopOnCutIn's extra step runs only on a cut-in or a hush", { timeout: 5_000 }, async () => {
  const made: string[] = [];
  const played: string[] = [];
  let release: () => void = () => {};
  const speech = startAnswerSpeech({
    make: async (sentence) => {
      made.push(sentence);
      return new TextEncoder().encode(sentence);
    },
    play: async (sound, signal) => {
      played.push(new TextDecoder().decode(sound));
      await new Promise<void>((resolve, reject) => {
        release = resolve;
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
    },
    now: () => 0,
    start: "sentence",
  });
  speech.text("One is playing. Two waits. Three waits. Four waits.");
  speech.end();
  await settled();
  assert.deepEqual(played, ["One is playing."]);
  let also = 0;
  const seen = stopOnCutIn(new Set([speech]), () => void also++);
  for (const event of [{ kind: "wake", id: 1 }, { kind: "wake", id: 1, follow: true }, { kind: "status", line: "on" }] as WakeEvent[]) seen(event);
  assert.equal(also, 0);
  seen({ kind: "wake", id: 2, cut: true });
  await speech.done();
  release();
  assert.equal(also, 1);
  assert.deepEqual(played, ["One is playing."], "nothing after the cut is played");
  assert.equal(speech.report().stopped, true);
  speech.text(" Five, written after the cut.");
  await settled();
  assert.deepEqual(played, ["One is playing."]);
  seen({ kind: "hush", id: 3 });
  assert.equal(also, 2);
});
