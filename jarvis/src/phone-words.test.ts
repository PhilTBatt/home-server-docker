import assert from "node:assert/strict";
import { test } from "node:test";
import { phoneGuestSay, phoneStopListeningSay, codeWordDoes, modeDoes, moreDoes, morningDoes, phoneAwaySay, phoneFindSay, phoneQuestionsSay, phoneWordQuestion, reminderDoes, tvDoes } from "./phone-words.js";

test("the phone's question says what Whisper heard and what it will do, short, with no double quotes inside", () => {
  assert.equal(phoneWordQuestion("  I'm   up ", "end the morning"), 'Heard "I\'m up": end the morning?');
  assert.equal(phoneWordQuestion('say "hi"', "make a note of it"), "Heard \"say 'hi'\": make a note of it?");
  const long = phoneWordQuestion("x".repeat(300), "do it");
  assert.ok(long.length < 140 && long.includes("…"), long);
});

test("each kind says what it does, and the ones that make no sense from the phone say why instead", () => {
  assert.equal(morningDoes("up"), "end the morning");
  assert.equal(morningDoes("stop"), "quieten the morning for five minutes");
  assert.equal(reminderDoes({ kind: "snooze", minutes: 20 }), "snooze the last reminder for 20 minutes");
  assert.equal(reminderDoes({ kind: "done" }), "mark the last reminder done");
  assert.deepEqual(modeDoes({ kind: "set mode", mode: "bedtime" }), { does: "switch to bedtime mode" });
  assert.deepEqual(modeDoes({ kind: "away", until: null }), { not: phoneAwaySay });
  assert.equal(tvDoes({ kind: "power", id: "a", name: "the bedroom TV", on: false }), "turn the bedroom TV off");
  assert.equal(moreDoes({ kind: "volume", percent: 40 }), "set the volume to 40");
  assert.deepEqual(codeWordDoes({ kind: "phone" }), { not: phoneFindSay });
  assert.deepEqual(codeWordDoes({ kind: "questions" }), { not: phoneQuestionsSay });
  assert.deepEqual(codeWordDoes({ kind: "projector", on: true }), { does: "turn the projector on" });
  assert.deepEqual(codeWordDoes({ kind: "time" }), { does: "tell you the time" });
});

test("guest mode and stop listening say why from the phone, since the app's buttons and the room do them better", () => {
  assert.deepEqual(modeDoes({ kind: "guest on" }), { not: phoneGuestSay });
  assert.deepEqual(modeDoes({ kind: "guest off" }), { not: phoneGuestSay });
  assert.deepEqual(codeWordDoes({ kind: "stop listening" }), { not: phoneStopListeningSay });
  assert.deepEqual(codeWordDoes({ kind: "explain" }), { does: "explain what's wrong with the server" });
});
