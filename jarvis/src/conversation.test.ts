import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "./config.js";
import { conversation, conversationCapMs, conversationEndNote, conversationEndWords, conversationSilenceMs, conversationStartNote, conversationStartWords, conversationWordIn } from "./conversation.js";
import { switchesOf } from "./switches.js";

const base = { ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "off" };
const ready = { ...base, JARVIS_EARS: "wake", EARS_TOKEN: "test-token", JARVIS_FOLLOW_UP: "5" };

test("JARVIS_CONVERSATION is off unless set to on, anything else stops Jarvis, and it needs follow-ups", () => {
  assert.equal(readConfig(base).conversation, undefined);
  assert.equal(readConfig(ready).conversation, undefined);
  assert.equal(readConfig({ ...ready, JARVIS_CONVERSATION: " on " }).conversation, true);
  assert.equal(readConfig({ ...ready, JARVIS_CONVERSATION: "off" }).conversation, undefined);
  assert.throws(() => readConfig({ ...ready, JARVIS_CONVERSATION: "yes" }), /JARVIS_CONVERSATION must be on or off, not "yes"/);
  assert.throws(() => readConfig({ ...base, JARVIS_CONVERSATION: "on" }), /JARVIS_CONVERSATION is on, but .* needs JARVIS_FOLLOW_UP set/);
  assert.equal(switchesOf(readConfig({ ...ready, JARVIS_CONVERSATION: "on" })).JARVIS_CONVERSATION, "on");
  assert.equal(switchesOf(readConfig(ready)).JARVIS_CONVERSATION, "off");
});

test("the start and end words are caught as said, with Jarvis's name or please around them, and a question isn't an end", () => {
  for (const said of conversationStartWords) assert.equal(conversationWordIn(said), "start", said);
  for (const said of conversationEndWords) assert.equal(conversationWordIn(said), "end", said);
  assert.equal(conversationWordIn("Jarvis, let's chat."), "start");
  assert.equal(conversationWordIn("That's all, Jarvis."), "end");
  assert.equal(conversationWordIn("That's all?"), null);
  assert.equal(conversationWordIn("let's chat about dinosaurs"), null);
  assert.equal(new Set([...conversationStartWords, ...conversationEndWords]).size, conversationStartWords.length + conversationEndWords.length);
});

test("conversation mode takes only the owner's voice, ends after about 20 seconds of quiet, and stops by itself after half an hour", () => {
  assert.equal(conversationSilenceMs, 20_000);
  assert.equal(conversationCapMs, 30 * 60_000);
  const talk = conversation();
  assert.deepEqual(talk.options, { silenceMs: 20_000, capMs: 1_800_000, ownerOnly: true });
  assert.equal(conversationStartNote(talk), "conversation mode: listening after each answer with no Hey Jarvis, only your voice, until 20 seconds of quiet, that's all, guest or bedtime, for up to 30 minutes");
  assert.equal(conversationEndNote("silence"), "conversation mode ended: it went quiet, so say Hey Jarvis to ask again");
  for (const why of ["silence", "words", "guest", "bedtime", "cap", "ears"] as const) assert.doesNotMatch(conversationEndNote(why), /undefined/);
});
