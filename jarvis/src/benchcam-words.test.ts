import assert from "node:assert/strict";
import { test } from "node:test";
import { benchDoes, benchLooks, benchWordIn, boardWords, carryOnWords, doneWords, droppedWords, partWords, pieceWords, pointWords, seeWords, stepWords, waitWords, whereWords, whyDeadWords, type BenchWord } from "./benchcam-words.js";
import { walkMineWords, walkResumeWords, walkWithoutWords, walkWordIn } from "./build-walk.js";
import { matchers, phrases } from "./phrases.js";

const lists: readonly (readonly [readonly string[], BenchWord])[] = [
  [waitWords, { kind: "wait" }],
  [carryOnWords, { kind: "carry on" }],
  [pointWords, { kind: "ask", ask: "point" }],
  [stepWords, { kind: "ask", ask: "step" }],
  [seeWords, { kind: "ask", ask: "see" }],
  [boardWords, { kind: "ask", ask: "board" }],
  [partWords, { kind: "ask", ask: "part" }],
  [pieceWords, { kind: "ask", ask: "piece" }],
  [whereWords, { kind: "ask", ask: "where" }],
  [whyDeadWords, { kind: "ask", ask: "why" }],
  [doneWords, { kind: "done" }],
  [droppedWords, { kind: "dropped" }],
];

test("every listed way to say each thing on the bench is caught as that thing, with his name, a please or a question mark round it", () => {
  for (const [words, word] of lists) {
    for (const said of words) {
      assert.deepEqual(benchWordIn(said), word, said);
      assert.deepEqual(benchWordIn(`Jarvis, ${said}?`), word, said);
      assert.deepEqual(benchWordIn(`${said.charAt(0).toUpperCase()}${said.slice(1)}, please.`), word, said);
    }
  }
  assert.deepEqual(benchWordIn("Hang on a sec"), { kind: "wait" });
  const every = lists.flatMap(([words]) => [...words]);
  assert.equal(new Set(every).size, every.length, "no words are in two lists");
});

test("said the way people say it, with a right, a yep or a hang on in front, or done and next in one breath, it's still the one thing", () => {
  for (const said of ["Next.", "OK, next.", "What's next?", "Right, done.", "Yep, done.", "Yeah, that's in.", "There, done.", "Right, next step.", "Right, next one.", "Done. Next.", "Done, what's next?", "OK it's in, next step.", "Right, that's done, what's next?"]) assert.deepEqual(benchWordIn(said), { kind: "done" }, said);
  for (const said of ["Hang on, hang on.", "Wait, wait.", "Wait wait wait.", "No, wait.", "Whoa, hang on."]) assert.deepEqual(benchWordIn(said), { kind: "wait" }, said);
  for (const said of ["Hold on, I've dropped it.", "Hang on, I've dropped it.", "Oops, I've dropped it."]) assert.deepEqual(benchWordIn(said), { kind: "dropped" }, said);
  for (const said of ["It's sorted.", "Right, that's sorted.", "Got it. Carry on.", "OK, carry on.", "I've fixed it now."]) assert.deepEqual(benchWordIn(said), { kind: "carry on" }, said);
  assert.deepEqual(benchWordIn("Right, is that right?"), { kind: "ask", ask: "step" });
  for (const said of ["next step", "what's the next step"]) assert.equal(benchWordIn(said), null, `${said} is the walk-through's own`);
});

test("ordinary sentences that only start or end like one are left for Claude", () => {
  const ordinary = [
    "why do I need that one", "what does this bit do", "is that right about the trains", "is it this one that burns out", "wait for me to finish the sentence", "hang on what does the resistor do", "what is this song", "where does this road go", "where does the money go", "I'm done with work", "done any good builds lately", "that's done it for the evening then what's on tv", "check the weather", "check my email", "check the board game rules", "can you see the future", "can you see my calendar", "what's this week looking like",
    "why isn't the server working", "it's not working from home", "is it lighting up in the garden", "I've lost my keys", "I dropped it off at the shop", "I've dropped the kids off", "carry on with what you were saying about capacitors", "go on then tell me a joke", "leave that light on", "do another load of washing", "skip this song", "come back to me in ten minutes", "ready for bed", "one second is how many milliseconds", "is this the right train", "what piece of advice would you give", "how's that possible", "check it into git", "is that joint account open", "right", "yes", "no", "stop", "right then", "yeah", "what", "next door", "what's next on the build list", "next week looks busy", "right is that your final answer", "there you are", "wait what", "yeah no", "and this", "where", "why", "is it",
  ];
  for (const said of ordinary) assert.equal(benchWordIn(said), null, said);
});

test("what his own code already takes stays shared only where it's meant to be, and each shared word is listed here with who has it when the bench is shut", () => {
  const shared: Record<string, string[]> = {};
  for (const [words] of lists) {
    for (const said of words) {
      for (const [name, matcher] of Object.entries(matchers)) {
        if (name !== "bench.wordIn" && (matcher as { run(said: string): unknown }).run(said) !== null) (shared[said] ??= []).push(name);
      }
    }
  }
  assert.deepEqual(shared, {
    "hold on": ["codeWordIn"],
    "slow down": ["pins.wordIn"],
    "carry on": ["moreNewsIn", "codeWordIn"],
    "go on": ["lockYesIn", "moreNewsIn", "codeWordIn"],
    "keep going": ["moreNewsIn", "codeWordIn"],
    "it's not working": ["dayAnswerOf"],
    done: ["answerToReminder", "pageMode.endIn"],
    "that's done": ["answerToReminder"],
    "it's done": ["answerToReminder"],
    "i've done it": ["answerToReminder"],
    next: ["codeWordIn"],
    "next one": ["codeWordIn"],
  });
  const theirs = phrases.filter((phrase) => phrase.matcher !== "bench.wordIn").flatMap((phrase) => phrase.says.filter((said) => benchWordIn(said) !== null).map((said) => `${phrase.id}: ${said}`));
  assert.deepEqual(theirs, ["lockdown-yes: go on", "reminder-done: done", "reminder-done: i've done it", "reminder-done: it's done", "whats-new-more: go on", "whats-new-more: carry on", "whats-new-more: keep going", "slower: slow down", "page-mode-done: done", "show-next: next", "show-next: next one", "show-pause: hold on", "show-go-on: go on", "show-go-on: carry on", "show-go-on: keep going"]);
});

test("starting a build, picking one up, putting a step off and a missing part are the walk-through's own words, and nobody else takes a start", () => {
  for (const said of ["do another first", "that one's fiddly", ...walkWithoutWords, ...walkMineWords, ...walkResumeWords]) assert.equal(benchWordIn(said), null, said);
  for (const said of [...walkMineWords, ...walkResumeWords]) for (const [name, matcher] of Object.entries(matchers)) if (name !== "buildWalk.wordIn") assert.equal((matcher as { run(said: string): unknown }).run(said), null, `${said}: ${name}`);
  assert.equal(walkWordIn("build it for real")?.kind, "mine");
});

test("each has words for what it does, for the phone", () => {
  for (const [, word] of lists) assert.match(benchDoes(word), /^[a-z][^.]+$/);
  assert.equal(new Set([...benchLooks, "point" as const].map((ask) => benchDoes({ kind: "ask", ask }))).size, 8);
});
