import assert from "node:assert/strict";
import { test } from "node:test";
import { heardTwiceSay, isWordUndo, likeliest, likeness, nearEnough, onSaidWord, putWordBack, roughSound, saidWordIn, whichWordIn, whichWordSay } from "./say-it.js";
import { houseWordsOf } from "./stays-home.js";
import { phrases } from "./phrases.js";
import { placeNames } from "./place-names.js";
import { createSaidWords, saidNotLettersSay, wordUnsavedSay, type SaidWord } from "./said-words.js";

const held = (own: SaidWord[] = [], failing = false) => createSaidWords({ load: async () => own, save: async () => (failing ? Promise.reject(new Error("full")) : undefined) });

test("telling him how to say a word is caught, with the word as Whisper wrote it", () => {
  for (const [heard, word, said] of [
    ["Cholmondeley is pronounced chumley.", "Cholmondeley", "chumley"],
    ["Hey Jarvis, Cholmondeley is pronounced chum-lee please.", "Cholmondeley", "chum lee"],
    ["Cholmondeley is pronounced like chumley", "Cholmondeley", "chumley"],
    ["The village Cholmondeley is actually pronounced \"chum lee\".", "Cholmondeley", "chum lee"],
    ["You say Cholmondeley as chumley.", "Cholmondeley", "chumley"],
    ["Say Cholmondeley like chumley.", "Cholmondeley", "chumley"],
    ["Can you say Barnoldswick like Barlick?", null, null],
    ["Say Barnoldswick like Barlick.", "Barnoldswick", "barlick"],
    ["Pronounce ntfy as notify.", "ntfy", "notify"],
    ["Sowerby Bridge is pronounced sorby bridge.", "Sowerby Bridge", "sorby bridge"],
    ["Claughton-on-Brock is pronounced clyton on brock.", "Claughton-on-Brock", "clyton on brock"],
    ["Wythenshawe is pronounced with en shaw.", "Wythenshawe", "with en shaw"],
    ["Up Holland is pronounced up olland.", "Up Holland", "up olland"],
    ["Cholmondeley is said like chumley.", "Cholmondeley", "chumley"],
    ["Cholmondeley is pronounced, chumley.", "Cholmondeley", "chumley"],
    ["Torpenhow is pronounced tre penna.", "Torpenhow", "tre penna"],
    ["Kokoro is pronounced like something odd.", "Kokoro", "something odd"],
  ] as const) assert.deepEqual(saidWordIn(heard), word === null ? null : { kind: "teach", word, said }, heard);
});

test("putting right the word he just said, and letting go of one", () => {
  for (const heard of ["It's pronounced chumley.", "That's pronounced chumley.", "No, it's pronounced chumley.", "No, that is actually pronounced like chumley.", "Jarvis, it\u2019s pronounced chumley.", "That's wrong. It's pronounced chumley.", "No. It's pronounced chumley.", "You said it wrong, it's pronounced chumley.", "You said that wrong. It's pronounced chumley.", "You said it wrong it's pronounced chumley."]) assert.deepEqual(saidWordIn(heard), { kind: "correct", said: "chumley" }, heard);
  for (const heard of ["Forget how to say Cholmondeley.", "Jarvis, forget how you pronounce Cholmondeley", "Forget how I said Cholmondeley.", "Forget how to say Cholmondeley, thanks."]) assert.deepEqual(saidWordIn(heard), { kind: "forget", word: "Cholmondeley" }, heard);
});

test("only the sound itself is kept, not the rest of what he says", () => {
  for (const after of [", not Cholmondeley.", " not Cholmondeley.", ", by the way.", " by the way.", ". Try again.", ", sir.", ", mate.", " mate", " - not how you said it", ", because it just is.", " rather than what you said.", "! Honestly.", ", thanks.", " from now on."]) {
    assert.deepEqual(saidWordIn(`It's pronounced chumley${after}`), { kind: "correct", said: "chumley" }, after);
    assert.deepEqual(saidWordIn(`Cholmondeley is pronounced chumley${after}`), { kind: "teach", word: "Cholmondeley", said: "chumley" }, after);
    assert.deepEqual(saidWordIn(`Say Cholmondeley like chumley${after}`), { kind: "teach", word: "Cholmondeley", said: "chumley" }, after);
  }
});

test("a question about how a word is said goes to Claude", () => {
  for (const heard of ["How is Cholmondeley pronounced?", "How is Cholmondeley pronounced", "Cholmondeley is pronounced chumley?", "Is Cholmondeley pronounced chumley", "Cholmondeley is pronounced chumley, isn't it?", "Do you know how to say Cholmondeley", "I think Cholmondeley is pronounced chumley", "Forget how to say it.", "Forget it.", "Cholmondeley is lovely.", ""]) assert.equal(saidWordIn(heard), null, heard);
});

test("remarks that only sound like teaching teach him nothing", () => {
  for (const heard of [
    "The stringing is pronounced near the brim.", "The stringing is really pronounced on this one.", "The effect is pronounced at night.", "My name is pronounced fill.", "Say sorry like Sally.", "Say good morning like Good Morning Vietnam.",
    "It's pronounced differently in Spanish.", "Cholmondeley is pronounced differently round here.", "It's pronounced the same as the other one.", "You say that like it's a bad thing.", "Say it like you mean it.", "You say hello like a robot.", "Say something like that again.", "Say goodnight as quietly as you can.",
    "The difference is pronounced.", "The limp is pronounced today.", "The smell is pronounced when it's printing PETG.", "His accent is pronounced after a pint.", "The bend is pronounced enough to see.", "He is pronounced dead at the scene.", "Stringing is pronounced in the corners.", "The wobble is more pronounced like that.", "It's pronounced like that because it's old.", "Say hi like you mean it.", "Say nothing like that again.", "You say tomato like an American.", "Say the time like a pirate.", "You say goodbye like my mum.", "Say my name like Michael Caine.", "Pronounce it like a local.", "Say Phil like Phillip.", "Say cheers like Cheers the show.", "Ringing is pronounced at the corners.", "The word is pronounced as you'd expect.", "The colour is pronounced against the white.", "The change is pronounced since patch 640.", "The sag is pronounced over two metres.", "Stringing is pronounced so I'll dry it.", "Your accent is pronounced, sir.", "Warping is pronounced today.", "It's pronounced on the left.", "It's pronounced near the top.", "Say Merry Christmas like Mariah Carey.", "Say Batman like Christian Bale.", "Layer shift is pronounced from layer ten.", "Vibration is pronounced up there.", "Banding is pronounced everywhere.", "Stringing is pronounced lately.", "Say Arthur like an author.", "The word at the end of that very long line is pronounced chumley.",
  ]) assert.equal(saidWordIn(heard), null, heard);
});

test("asked which word, the answers a person gives all work, and anything else is left to go where it would", () => {
  for (const [heard, word, said] of [
    ["Cholmondeley, chumley.", "Cholmondeley", "chumley"],
    ["Cholmondeley.", "Cholmondeley", "chum lee"],
    ["It's Cholmondeley, sir.", "Cholmondeley", "chum lee"],
    ["The word Cholmondeley.", "Cholmondeley", "chum lee"],
    ["Cholmondeley chum lee", "Cholmondeley", "chum lee"],
    ["Cholmondeley. Chum lee.", "Cholmondeley", "chum lee"],
    ["Cholmondeley, pronounced chum lee.", "Cholmondeley", "chum lee"],
    ["Cholmondeley, it's chumley", "Cholmondeley", "chumley"],
    ["Never mind.", null, null],
    ["What's the weather?", null, null],
    ["Train times.", null, null],
    ["No.", null, null],
    ["Turn the lights off", null, null],
    ["", null, null],
  ] as const) assert.deepEqual(whichWordIn(heard, "chum lee"), word === null ? null : { kind: "teach", word, said }, heard);
  const house = houseWordsOf(phrases.flatMap((one) => [one.does, one.parts ?? "", ...one.says]));
  for (const [heard, said] of [["Leave it.", "lester"], ["Stop.", "stope"], ["Lights off.", "lester"], ["Start the timer.", "lester"], ["Next.", "nexter"], ["Never mind.", "rowan"], ["Train times.", "rowan"], ["What time is it.", "watton"], ["Turn it down.", "rowan"], ["Movie mode.", "massum"], ["Scene reading.", "redding"]]) assert.equal(whichWordIn(heard, said, house), null, heard);
  assert.deepEqual(whichWordIn("Leicester, sir.", "lester", house), { kind: "teach", word: "Leicester", said: "lester" });
  assert.deepEqual(whichWordIn("Leicester, please.", "lester", house), { kind: "teach", word: "Leicester", said: "lester" });
  assert.deepEqual(whichWordIn("Reading.", "redding", house), { kind: "teach", word: "Reading", said: "redding" });
  assert.deepEqual(whichWordIn("Sowerby Bridge, sorby bridge.", "sorby bridge"), { kind: "teach", word: "Sowerby Bridge", said: "sorby bridge" });
  assert.deepEqual(whichWordIn("Sowerby Bridge", "sorby bridge"), { kind: "teach", word: "Sowerby Bridge", said: "sorby bridge" });
});

test("two spellings of one sound come out alike", () => {
  assert.equal(roughSound("Goosnargh"), roughSound("gooznuhr"));
  assert.ok(likeness("Barnoldswick", "barlick") > 0.7);
  assert.ok(likeness("Cholmondeley", "platform") < 0.5);
  assert.equal(likeness("", ""), 0);
  assert.deepEqual(placeNames.filter(({ word, said }) => likeness(word, said) < nearEnough).map(({ word }) => word), [], "every name on his own list could be taught with a bare is pronounced");
});

test("the word he got wrong is the one in what he last said that's most like it, and he never picks when it's a toss-up or nothing's near", () => {
  const last = "The 18:05 to Cholmondeley is six minutes late, sir. It leaves from platform 4, and still stops at Todmorden.";
  assert.equal(likeliest("chum lee", last), "Cholmondeley");
  assert.equal(likeliest("tod muh den", last), "Todmorden");
  assert.equal(likeliest("Cholmondeley", last), "Cholmondeley");
  assert.equal(likeliest("banana", last), null);
  assert.equal(likeliest("chum lee", ""), null);
  assert.equal(likeliest("sorby bridge", "Change at Sowerby Bridge for Testham."), "Sowerby Bridge");
  assert.equal(likeliest("bruff by sands", "The bus to Burgh by Sands is due."), "Burgh by Sands");
  assert.equal(likeliest("keethly", "Keighley's trains are fine."), "Keighley", "without its 's");
  assert.equal(likeliest("test um", "From Testham to Testum."), null, "two just as near");
  assert.equal(likeliest("trane", "The train is late."), null, "never an everyday word");
});

test("most of the starter list's own names are found from how they're said", () => {
  const missed = placeNames.filter(({ word, said }) => likeliest(said, `Your train to ${word} is on time.`) !== word).map(({ word }) => word);
  assert.ok(missed.length <= placeNames.length / 6, missed.join(", "));
});

test("teaching him keeps the word and says it back, and it can be put back as it was", async () => {
  const words = await held();
  const first = await onSaidWord(words, { kind: "teach", word: "Testham", said: "tess um" }, null);
  assert.deepEqual(first, { say: "Testham it is, sir.", did: { what: "learnt how you say Testham", undo: { kind: "said", word: "Testham", before: null } } });
  const second = await onSaidWord(words, { kind: "correct", said: "tezzum" }, "The bus to Testham is late.");
  assert.deepEqual(second.did?.undo, { kind: "said", word: "Testham", before: "tess um" });
  assert.deepEqual(words.own(), [{ word: "Testham", said: "tezzum" }]);
  assert.equal(await putWordBack(words, "Testham", "tess um"), true);
  assert.deepEqual(words.own(), [{ word: "Testham", said: "tess um" }]);
  const gone = await onSaidWord(words, { kind: "forget", word: "testham" }, null);
  assert.deepEqual(gone, { say: "Back to the usual Testham.", did: { what: "forgot your way of saying Testham", undo: { kind: "said", word: "Testham", before: "tess um" } } });
  assert.deepEqual(words.own(), []);
  assert.equal(await putWordBack(words, "Testham", null), true, "already gone is as good as put back");
});

test("when he can't, he says so plainly and nothing changes", async () => {
  const words = await held();
  assert.deepEqual(await onSaidWord(words, { kind: "correct", said: "banana" }, "The bus is late."), { say: whichWordSay, asks: "banana" });
  assert.deepEqual(await onSaidWord(words, { kind: "correct", said: "banana" }, null), { say: whichWordSay, asks: "banana" });
  assert.deepEqual(await onSaidWord(words, { kind: "teach", word: "Cholmondeley", said: "cholmondeley" }, null), { say: heardTwiceSay }, "Whisper spelt it properly");
  assert.deepEqual(await onSaidWord(words, { kind: "correct", said: "cholmondeley" }, "The bus to Cholmondeley is late."), { say: heardTwiceSay });
  assert.deepEqual(await onSaidWord(words, { kind: "forget", word: "Testham" }, null), { say: "I've nothing of yours for Testham." });
  assert.deepEqual(await onSaidWord(words, { kind: "teach", word: "Testham", said: "test 5" }, null), { say: saidNotLettersSay });
  assert.deepEqual(words.own(), []);
  const stuck = await held([{ word: "Testham", said: "tess um" }], true);
  assert.deepEqual(await onSaidWord(stuck, { kind: "forget", word: "Testham" }, null), { say: wordUnsavedSay });
  assert.deepEqual(await onSaidWord(stuck, { kind: "teach", word: "Testby", said: "tez by" }, null), { say: wordUnsavedSay });
  assert.equal(await putWordBack(stuck, "Testham", null), false);
  assert.equal(await putWordBack(stuck, "Testham", "other"), false);
});

test("only a word and a way of saying it can be put back from what's kept", () => {
  assert.equal(isWordUndo("Testham", null), true);
  assert.equal(isWordUndo("Testham", "tess um"), true);
  for (const [word, before] of [[1, null], ["", null], ["Test1", null], ["Testham", 5], ["Testham", undefined], ["Testham", "hey jarvis"], ["x".repeat(41), null]]) assert.equal(isWordUndo(word, before), false, String(word));
});
