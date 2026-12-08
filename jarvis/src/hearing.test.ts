import assert from "node:assert/strict";
import { test } from "node:test";
import { answerSounds, createHold, createStamper, freshDue, freshNote, hearingFact, markOnly, misheardIn, misheardLine, noiseWords, notForMeMark, onlyNoise, stampOf, withMisheard, withoutWakeTail } from "./hearing.js";

test("a lone noise or exclamation is only that: oh, ugh, yuck, a swear on its own, a few of them in a row, but never a word that could be an answer or a request", () => {
  for (const said of ["Oh", "Oh.", "Ugh!", "Yuck! Yuck!", "f**k", "Oh my god.", "Urgh, oh.", "Hmm", "Oh, for f**k's sake.", "Bloody hell"]) assert.equal(onlyNoise(said), true, said);
  for (const said of ["No.", "Yes", "Stop", "Thanks", "Oh, what time is it?", "I'm up", "Nothing.", "", "...", "Oh oh oh oh oh oh oh", "Found it", "Done"]) assert.equal(onlyNoise(said), false, said);
  for (const said of ["Uh-huh.", "Mm-hmm.", "Mm-hm", "Mmm-hmm.", "Uh-uh.", "Mm-mm.", "Huh?", "Eh?", "Uh-huh, uh-huh.", "Mm-hmm, mm-hmm.", "Um, uh-huh.", "Oh, uh-huh", "Oh, um, mm-hmm."]) {
    assert.equal(onlyNoise(said, true), false, `${said} after he's said something is an answer`);
    assert.equal(onlyNoise(said), true, `${said} after the wake word alone is a noise`);
  }
  for (const said of ["Urgh.", "Oh.", "Yuck!", "Oh my god.", "Hmm.", "Hm", "Uh.", "Mm.", "Mmm", "Um.", "Er", "Oh, uh.", "Uh, mm.", "Oh, um.", "Uh-huh, hmm.", "Uh-huh, mm-hmm."]) assert.equal(onlyNoise(said, true), true, `${said} is a noise wherever it's heard: a thinking sound isn't an answer`);
  for (const sound of answerSounds) assert.ok(sound.split(" ").every((word) => noiseWords.includes(word)), `${sound} is only in the list because it would otherwise be a noise`);
});

test("a stray this at the front, the end of Hey Jarvis heard as a word, is found marked off by punctuation or bare", () => {
  assert.deepEqual(withoutWakeTail("this. Stop finding my phone."), { marked: "Stop finding my phone.", bare: null });
  assert.deepEqual(withoutWakeTail("This! Stop."), { marked: "Stop.", bare: null });
  assert.deepEqual(withoutWakeTail("This, why do you not listen?"), { marked: null, bare: "why do you not listen?" }, "after a comma it's only a maybe: This, that and the other is ordinary English, so the chat drops it only when the rest is a code word");
  assert.deepEqual(withoutWakeTail("this: stop finding my phone"), { marked: null, bare: "stop finding my phone" });
  assert.deepEqual(withoutWakeTail("this can you find my phone please"), { marked: null, bare: "can you find my phone please" });
  assert.deepEqual(withoutWakeTail("What is this?"), { marked: null, bare: null });
  assert.deepEqual(withoutWakeTail("this"), { marked: null, bare: null });
});

test("you misheard me is its own words, never a question, and its line tells Claude to leave the last thing out", () => {
  for (const said of ["You misheard me.", "Jarvis, that's not what I said", "Scratch that.", "I didn't say that"]) assert.equal(misheardIn(said), true, said);
  for (const said of ["Did you mishear me?", "You misheard me about the trains", "what did I say"]) assert.equal(misheardIn(said), false, said);
  assert.equal(withMisheard("What time is it?", false), "What time is it?");
  assert.equal(withMisheard("What time is it?", true), `${misheardLine}\n\nWhat time is it?`);
  assert.match(misheardLine, /^\(Jarvis's code, not Phil: /);
});

test("the hold lets an answer through as it comes unless it is exactly the not-for-me mark, which it swallows whole", () => {
  const plain = createHold();
  assert.equal(plain.push("It's "), "It's ");
  assert.equal(plain.push("06:45."), "06:45.");
  assert.deepEqual(plain.end(), { rest: "", silent: false });
  const silent = createHold();
  assert.equal(silent.push(" [not "), "");
  assert.equal(silent.push("for me]"), "");
  assert.equal(silent.push("\n"), "");
  assert.deepEqual(silent.end(), { rest: "", silent: true });
  const bracket = createHold();
  assert.equal(bracket.push("[not"), "");
  assert.equal(bracket.push("e that the train is late]"), "[note that the train is late]");
  assert.deepEqual(bracket.end(), { rest: "", silent: false });
  const cut = createHold();
  assert.equal(cut.push("[not for"), "");
  assert.deepEqual(cut.end(), { rest: "[not for", silent: false }, "a cut-off answer is shown, not swallowed");
  const more = createHold();
  assert.equal(more.push("[not for me] but here's an answer"), "[not for me] but here's an answer");
  for (const whole of ["[not for me].", "[not for me]!", "[not for me]. ", "[not for me].\n", "[not for me]?", "[not for me]\u2026", '"[not for me]"', "*[not for me]*", "[Not for me]"]) {
    const stopped = createHold();
    assert.equal(stopped.push(whole), "", JSON.stringify(whole));
    assert.deepEqual(stopped.end(), { rest: "", silent: true }, `${JSON.stringify(whole)}: punctuation round the mark is still only the mark`);
    assert.equal(markOnly(whole), notForMeMark);
  }
  const quoted = createHold();
  assert.equal(quoted.push('"'), "");
  assert.equal(quoted.push("Not"), '"Not', "an answer that only starts with a quote mark comes out as soon as it stops looking like the mark");
  assert.equal(quoted.push(' sure," she said.'), ' sure," she said.');
  const abroad = createHold();
  assert.equal(abroad.push("\u4f60\u597d"), "\u4f60\u597d", "an answer in another script comes out as it arrives, not held to the end");
  const mixed = createHold();
  assert.equal(mixed.push("[not for me] \u4e0d\u662f"), "[not for me] \u4e0d\u662f", "and the mark with words in another script after it isn't only the mark");
  const numbered = createHold();
  assert.equal(numbered.push("[not for me] 2"), "[not for me] 2");
  const again = createHold();
  assert.equal(again.push("Sure, "), "Sure, ");
  again.reset();
  assert.equal(again.push("[not for me]"), "", "an answer that starts again is held afresh");
  assert.deepEqual(again.end(), { rest: "", silent: true });
  const half = createHold();
  assert.equal(half.push("[not"), "");
  half.reset();
  assert.equal(half.push("[not for me]"), "");
  assert.deepEqual(half.end(), { rest: "", silent: true }, "and what was held from the first try is dropped");
  assert.ok(hearingFact.includes(notForMeMark));
});

test("times go on the lines that say what was heard and said, in London time with seconds, and only at the start of a line", () => {
  const out: string[] = [];
  const write = createStamper((text) => void out.push(text), () => new Date("2026-07-01T06:45:09Z"));
  write("You said: Oh\n");
  write("Jarvis: ");
  write("Jarvis: is my name.\n");
  write("  (first words 1.0 s)\n");
  write("  (heard Hey Jarvis, so listening)\n");
  write("");
  assert.deepEqual(out, ["[07:45:09] You said: Oh\n", "[07:45:09] Jarvis: ", "Jarvis: is my name.\n", "  (first words 1.0 s)\n", "[07:45:09]   (heard Hey Jarvis, so listening)\n"]);
  assert.equal(stampOf(new Date("2026-12-08T23:59:59Z")), "23:59:59");
});

test("a fresh chat is due after the quiet gap, or at the first question after a start when the saved chat is already long", () => {
  const base = { afterMs: 3 * 3_600_000, longAt: 80_000 };
  assert.equal(freshDue({ ...base, lastTalkAt: 0, now: 3 * 3_600_000 - 1, size: 200_000 }), false);
  assert.equal(freshDue({ ...base, lastTalkAt: 0, now: 3 * 3_600_000, size: 10 }), 180);
  assert.equal(freshDue({ ...base, lastTalkAt: null, now: 5, size: 126_000 }), null);
  assert.equal(freshDue({ ...base, lastTalkAt: null, now: 5, size: 79_999 }), false);
  assert.equal(freshDue({ ...base, lastTalkAt: null, now: 5, size: null }), false);
  assert.match(freshNote(180), /your last question was 3 hours ago/);
  assert.match(freshNote(45), /was 45 minutes ago/);
  assert.match(freshNote(null), /had grown long/);
});
