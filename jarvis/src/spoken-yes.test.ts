import assert from "node:assert/strict";
import { test } from "node:test";
import type { EarsAnswer, EarsVoice, Unscored } from "./ears-client.js";
import { typeYes } from "./hub-tools.js";
import { createYesListen, judgeYes, spokenYesAsk, spokenYesIn, yesBusyWhy, yesHeardNote, yesLateWhy, yesNoVoiceIdNote, yesNothingNote, yesOtherRecordingWhy, yesShortNote, yesStoppedWhy, yesTail, yesUncheckedNote, yesUnstartedWhy, type YesListened } from "./spoken-yes.js";
import { createFollowAsk, type WakeEvent } from "./wake.js";

const tick = () => new Promise((resolve) => setImmediate(resolve));

const phil: EarsVoice = { who: null, owner: true, score: 0.84 };
const stranger: EarsVoice = { who: null, owner: false, score: 0.31 };
const unscored: EarsVoice = { who: null, owner: false, score: null };

function earsDone(id: number, text: string | null, voice?: EarsVoice, unscored?: Unscored): EarsAnswer {
  return { status: 200, state: "idle", reason: null, error: null, seconds: null, lastId: id, last: { seconds: 2, reason: "it went quiet for 1.5 seconds after you spoke", text, textProblem: null, ...(voice === undefined ? {} : { voice }), ...(unscored === undefined ? {} : { unscored }) } };
}

const heard = (text: string | null, voice?: EarsVoice, problem: string | null = null): YesListened => ({ kind: "heard", text, problem, ...(voice === undefined ? {} : { voice }) });
const unscoredAs = (text: string, unscored: Unscored): YesListened => ({ kind: "heard", text, problem: null, unscored });

test("a yes is yes, yeah, yep or yup first, with nothing that takes it back, whatever the punctuation and the name in front", () => {
  for (const said of ["Yes.", "yes", "Yes, go ahead.", "Yeah, do it please.", "Yep!", "Yup, go on", "Jarvis, yes, go ahead.", "Yes, switch them off."]) assert.equal(spokenYesIn(said), true, said);
  for (const said of ["No.", "Not yet.", "Yes, but wait.", "Yes, no, hang on.", "Yeah, don't.", "Yes, stop.", "Cancel that, yes.", "Yesterday.", "Go ahead.", "", "Never mind, yes", "Oh, I'm not sure.", "Yes?", "Yes, hang on.", "Yeah, hold on.", "Yes, but leave the films.", "Yeah, maybe.", "Yes, unless it's late."]) assert.equal(spokenYesIn(said), false, said);
});

test("the question is said as what he wants, without the typing instruction, ending with how to answer out loud", () => {
  assert.equal(spokenYesAsk(`Jarvis wants to switch the hub's TRAIN_ALERTS off, editing api/.env and restarting the API. ${typeYes}`), `I want to switch the hub's TRAIN_ALERTS off, editing api/.env and restarting the API. ${yesTail}`);
  assert.equal(spokenYesAsk(`Jarvis wants Seerr to get Dune (2021). ${typeYes}`), `I want Seerr to get Dune (2021). ${yesTail}`);
  assert.equal(spokenYesAsk("Make a page about the weather"), `Make a page about the weather. ${yesTail}`);
  assert.equal(spokenYesAsk("Look up the opening hours?"), `Look up the opening hours? ${yesTail}`);
});

test("only yes words in your voice count: what ears marks too short or speechless is short, unchecked doesn't count, another voice doesn't count, and neither a voice nor a mark means voice ID is off", () => {
  assert.equal(judgeYes(heard("Yes, go ahead.", phil)), "yes");
  assert.equal(judgeYes(heard("Yes, go ahead.", stranger)), "not yours");
  assert.equal(judgeYes(unscoredAs("Yes.", "too short")), "short", "what ears sends for under a second of speech");
  assert.equal(judgeYes(unscoredAs("Yes.", "no speech")), "short");
  assert.equal(judgeYes(unscoredAs("Yes, go ahead.", "unchecked")), "unchecked");
  assert.equal(judgeYes(heard("Yes.", unscored)), "short", "a voice with no score, should one ever come");
  assert.equal(judgeYes(heard("Yes, go ahead.")), "no voice id");
  assert.equal(judgeYes(heard("No, leave it.", phil)), "no");
  assert.equal(judgeYes(heard("No, leave it.")), "no", "a no is a no whether or not the voice was checked");
  assert.equal(judgeYes(heard(null)), "nothing");
  assert.equal(judgeYes(heard(null, unscored)), "nothing");
  assert.equal(judgeYes(heard(null, stranger, "Not turned into text: the voice wasn't yours")), "not yours", "with voice ID required, another voice never reaches Whisper");
  assert.equal(judgeYes({ kind: "none", why: "ears isn't listening" }), "nothing");
});

test("each verdict has a note that says why, and a plain no leaves it to the usual note", () => {
  assert.equal(yesHeardNote("yes", heard("Yes, go ahead.", phil)), "a spoken yes in your voice, 0.84");
  assert.equal(yesHeardNote("not yours", heard("Yes, go ahead.", stranger)), "that didn't sound like your voice, 0.31, so it doesn't count");
  assert.equal(yesHeardNote("short", heard("Yes.", unscored)), yesShortNote);
  assert.equal(yesHeardNote("no voice id", heard("Yes.")), yesNoVoiceIdNote);
  assert.equal(yesHeardNote("unchecked", unscoredAs("Yes.", "unchecked")), yesUncheckedNote);
  assert.equal(yesHeardNote("no", heard("No.", phil)), null);
  assert.equal(yesHeardNote("nothing", heard(null)), yesNothingNote);
  assert.equal(yesHeardNote("nothing", heard(null, undefined, "Whisper didn't answer")), "couldn't turn the answer into words: Whisper didn't answer");
  assert.equal(yesHeardNote("nothing", { kind: "none", why: "ears isn't listening" }), "couldn't hear an answer: ears isn't listening");
});

function listening(options: { startMs?: number; capMs?: number } = {}) {
  const follow = createFollowAsk();
  const asked: number[] = [];
  const watcher = follow.onAsk(() => {
    const within = follow.take();
    if (within !== null) asked.push(within);
  });
  const lends: string[] = [];
  const cancelled: number[] = [];
  let clock = 0;
  const yes = createYesListen({
    follow,
    lend: () => {
      lends.push("lent");
      return { ready: Promise.resolve(), back: () => void lends.push("given back") };
    },
    cancel: (id) => void cancelled.push(id),
    now: () => clock,
    ...options,
  });
  return { follow, yes, asked, lends, cancelled, watcher, tick: (ms: number) => (clock += ms) };
}

test("listening asks ears for a follow-up, takes that follow-up's events out of the stream, and gives the hold back when it's heard", async () => {
  const run = listening();
  const result = run.yes.listen(10_000, new AbortController().signal);
  assert.deepEqual(run.lends, ["lent"]);
  await tick();
  assert.deepEqual(run.asked, [10_000]);
  assert.equal(run.yes.take({ kind: "status", line: "on: say Hey Jarvis" }), false);
  assert.equal(run.yes.take({ kind: "wake", id: 3 }), false, "a wake word isn't the yes");
  assert.equal(run.yes.take({ kind: "wake", id: 7, follow: true }), true);
  assert.equal(run.yes.take({ kind: "done", id: 3, answer: earsDone(3, "Hello"), textMs: 1 }), false, "another recording's words go to the chat");
  assert.equal(run.yes.take({ kind: "done", id: 7, answer: earsDone(7, "Yes, go ahead.", phil), textMs: 1 }), true);
  assert.deepEqual(await result, heard("Yes, go ahead.", phil));
  assert.deepEqual(run.lends, ["lent", "given back"]);
  assert.equal(run.yes.take({ kind: "wake", id: 9, follow: true }), false, "a later follow-up is the chat's own");
});

test("a refused follow-up, a refused recording, a second listen and an aborted one all end it with why, and the hold always comes back", async () => {
  const run = listening();
  const refused = run.yes.listen(10_000, new AbortController().signal);
  assert.equal(run.yes.take({ kind: "no follow-up", why: "Jarvis is still speaking" }), true);
  assert.deepEqual(await refused, { kind: "none", why: "Jarvis is still speaking" });
  const lost = run.yes.listen(10_000, new AbortController().signal);
  assert.deepEqual(await run.yes.listen(10_000, new AbortController().signal), { kind: "none", why: yesBusyWhy });
  run.yes.take({ kind: "wake", id: 4, follow: true });
  run.yes.take({ kind: "done", id: 4, answer: { ...earsDone(4, null), status: 409, error: "ears started again, so the recording was lost" }, textMs: 0 });
  assert.deepEqual(await lost, { kind: "none", why: "ears started again, so the recording was lost" });
  const gone = new AbortController();
  gone.abort();
  assert.deepEqual(await run.yes.listen(10_000, gone.signal), { kind: "none", why: yesStoppedWhy });
  assert.deepEqual(run.lends, ["lent", "given back", "lent", "given back"], "an already-stopped listen borrows nothing");
});

test("stopped before ears started: an ask the watcher hadn't taken is taken back, so no later follow-up is touched", async () => {
  const follow = createFollowAsk();
  const yes = createYesListen({ follow, now: () => 0 });
  const stop = new AbortController();
  const result = yes.listen(10_000, stop.signal);
  await tick();
  stop.abort();
  assert.deepEqual(await result, { kind: "none", why: yesStoppedWhy });
  assert.equal(follow.take(), null, "the ask was taken back");
  assert.equal(yes.take({ kind: "wake", id: 5, follow: true }), false);
});

test("stopped after the watcher took the ask: the follow-up that comes within five seconds is dropped and cancelled, and its words too", async () => {
  const run = listening({ startMs: 6_000 });
  const stop = new AbortController();
  const result = run.yes.listen(10_000, stop.signal);
  await tick();
  assert.deepEqual(run.asked, [10_000], "the watcher took the ask");
  stop.abort();
  assert.deepEqual(await result, { kind: "none", why: yesStoppedWhy });
  run.tick(1_000);
  assert.equal(run.yes.take({ kind: "wake", id: 6, follow: true }), true);
  assert.deepEqual(run.cancelled, [6]);
  assert.equal(run.yes.take({ kind: "done", id: 6, answer: earsDone(6, "Yes."), textMs: 1 }), true);
  assert.equal(run.yes.take({ kind: "wake", id: 8, follow: true }), false, "only the one");
});

test("an orphan that never comes isn't held against a follow-up after five seconds", async () => {
  const run = listening({ startMs: 6_000 });
  const stop = new AbortController();
  const result = run.yes.listen(10_000, stop.signal);
  await tick();
  stop.abort();
  await result;
  run.tick(5_001);
  assert.equal(run.yes.take({ kind: "wake", id: 6, follow: true }), false);
  assert.equal(run.yes.take({ kind: "no follow-up", why: "Jarvis is still speaking" }), false);
});

test("stopped while recording: that recording is cancelled and its words are dropped when they come", async () => {
  const run = listening();
  const stop = new AbortController();
  const result = run.yes.listen(10_000, stop.signal);
  run.yes.take({ kind: "wake", id: 11, follow: true });
  stop.abort();
  assert.deepEqual(await result, { kind: "none", why: yesStoppedWhy });
  assert.deepEqual(run.cancelled, [11]);
  assert.equal(run.yes.take({ kind: "done", id: 11, answer: earsDone(11, "Yes."), textMs: 1 }), true);
  assert.deepEqual(run.lends, ["lent", "given back"]);
});

test("if ears never starts listening it ends at the start limit, and if it never finishes it ends at the cap", async () => {
  const unstarted = listening({ startMs: 20, capMs: 1_000 });
  assert.deepEqual(await unstarted.yes.listen(10_000, new AbortController().signal), { kind: "none", why: yesUnstartedWhy });
  const unfinished = listening({ startMs: 1_000, capMs: 30 });
  const result = unfinished.yes.listen(10_000, new AbortController().signal);
  unfinished.yes.take({ kind: "wake", id: 12, follow: true });
  assert.deepEqual(await result, { kind: "none", why: yesLateWhy(30) });
  assert.deepEqual(unfinished.cancelled, [12]);
});

test("the events it takes are only follow-ups, never the wake events the chat needs", () => {
  const run = listening();
  void run.yes.listen(10_000, new AbortController().signal);
  const others: WakeEvent[] = [{ kind: "wake", id: 2, cut: true }, { kind: "wake", id: 3, button: true }, { kind: "hush", id: 2 }, { kind: "late", behindMs: 120 }, { kind: "noise" }];
  for (const event of others) assert.equal(run.yes.take(event), false, event.kind);
  run.yes.take({ kind: "wake", id: 13, follow: true });
  run.yes.take({ kind: "done", id: 13, answer: earsDone(13, null), textMs: 1 });
});

test("it asks for the follow-up only once ears has been told to let go of the hold, and nothing is asked if it's stopped before then", async () => {
  const follow = createFollowAsk();
  const asked: number[] = [];
  follow.onAsk(() => {
    const within = follow.take();
    if (within !== null) asked.push(within);
  });
  let letGo: () => void = () => {};
  const backs: string[] = [];
  const yes = createYesListen({ follow, now: () => 0, lend: () => ({ ready: new Promise<void>((resolve) => (letGo = resolve)), back: () => void backs.push("back") }) });
  const result = yes.listen(10_000, new AbortController().signal);
  await tick();
  assert.deepEqual(asked, [], "not while ears may still be holding");
  letGo();
  await tick();
  assert.deepEqual(asked, [10_000]);
  yes.take({ kind: "no follow-up", why: "Jarvis is still speaking" });
  await result;
  const stop = new AbortController();
  const stopped = yes.listen(10_000, stop.signal);
  stop.abort();
  letGo();
  assert.deepEqual(await stopped, { kind: "none", why: yesStoppedWhy });
  await tick();
  assert.deepEqual(asked, [10_000], "nothing asked after it was stopped");
  assert.deepEqual(backs, ["back", "back"]);
  assert.equal(yes.take({ kind: "wake", id: 3, follow: true }), false, "and no follow-up is taken as its orphan");
});

test("what ears says it couldn't score comes through, and words for another recording number are not taken as the yes", async () => {
  const run = listening();
  const short = run.yes.listen(10_000, new AbortController().signal);
  await tick();
  run.yes.take({ kind: "wake", id: 21, follow: true });
  run.yes.take({ kind: "done", id: 21, answer: earsDone(21, "Yes.", undefined, "too short"), textMs: 1 });
  assert.deepEqual(await short, unscoredAs("Yes.", "too short"));
  const other = run.yes.listen(10_000, new AbortController().signal);
  await tick();
  run.yes.take({ kind: "wake", id: 22, follow: true });
  run.yes.take({ kind: "done", id: 22, answer: earsDone(23, "Yes, go ahead.", phil), textMs: 1 });
  assert.deepEqual(await other, { kind: "none", why: yesOtherRecordingWhy });
});

test("it knows while a wake word, talk button or cut-in recording of this chat's is under way, until its words come or 35 seconds pass", () => {
  const run = listening();
  assert.equal(run.yes.busy(), false);
  run.yes.take({ kind: "wake", id: 30 });
  assert.equal(run.yes.busy(), true);
  run.yes.take({ kind: "done", id: 30, answer: earsDone(30, "Hello"), textMs: 1 });
  assert.equal(run.yes.busy(), false);
  run.yes.take({ kind: "wake", id: 31, follow: true });
  assert.equal(run.yes.busy(), false, "a follow-up isn't you starting to talk");
  run.yes.take({ kind: "hush", id: 32 });
  assert.equal(run.yes.busy(), false, "a cut-in this chat hasn't claimed isn't counted, so one claimed elsewhere can't hold it up");
  run.yes.take({ kind: "wake", id: 32, cut: true });
  assert.equal(run.yes.busy(), true, "once claimed it is");
  run.tick(35_001);
  assert.equal(run.yes.busy(), false, "one whose words never come doesn't count for ever");
  run.yes.take({ kind: "wake", id: 33, button: true });
  assert.equal(run.yes.busy(), true);
});
