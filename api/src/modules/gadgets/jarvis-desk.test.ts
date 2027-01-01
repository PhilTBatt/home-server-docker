import assert from "node:assert/strict";
import { test } from "node:test";
import { answerMs, createJarvisDesk, deskIdPattern, deskOutcomes, endAnswerMs, jarvisOutcomes, jarvisWhats, liveEveryMs, micWhats, mostHoldMs, mostWaiting, pickUpMs, pressWithinMs } from "./jarvis-desk.js";

function rig(more: { shut?: () => boolean } = {}) {
  const clock = { now: 5_000_000 };
  const timers: { at: number; work: () => void; off: boolean }[] = [];
  let made = 0;
  const desk = createJarvisDesk({
    now: () => clock.now,
    later: (ms, work) => {
      const timer = { at: clock.now + ms, work, off: false };
      timers.push(timer);
      return () => void (timer.off = true);
    },
    newId: () => (++made).toString(16).padStart(16, "0"),
    shut: more.shut,
  });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const pass = async (ms: number) => {
    const end = clock.now + ms;
    for (;;) {
      const due = timers.filter((timer) => !timer.off && timer.at <= end).sort((a, b) => a.at - b.at)[0];
      if (due === undefined) break;
      clock.now = due.at;
      due.off = true;
      due.work();
      await settle();
    }
    clock.now = end;
    await settle();
  };
  return { desk, clock, pass, settle };
}

test("the timings are the ones the record gives, and nothing on the lists can unmute", { timeout: 5_000 }, () => {
  assert.deepEqual([pickUpMs, answerMs, endAnswerMs, mostHoldMs, liveEveryMs, mostWaiting], [2_000, 3_500, 1_500, 30_000, 1_000, 4]);
  assert.deepEqual([...jarvisWhats], ["talk", "tap", "stop-talking", "mute", "louder", "quieter", "looking", "yes", "no", "say"]);
  for (const word of [...jarvisWhats, ...jarvisOutcomes, ...deskOutcomes]) assert.doesNotMatch(word, /unmute|listen again|start listening/);
});

test("with Jarvis not asking, a press is refused at once and nothing waits for him", { timeout: 5_000 }, async () => {
  const { desk, pass } = rig();
  assert.deepEqual(await desk.ask("talk"), { outcome: "not there", level: null, talk: null });
  assert.deepEqual([desk.waiting(), desk.live()], [0, null]);
  await pass(60_000);
  assert.deepEqual(await desk.next(0), { ask: null, live: null }, "nothing was saved up for when he came back");
});

test("a yes or a no is handed on with the id of the question it's for, and one with none, or a question on any other word, goes nowhere", { timeout: 5_000 }, async () => {
  const { desk } = rig();
  const question = "00000000000000aa";
  await desk.next(0, { mic: false });
  for (const [what, id] of [["yes", undefined], ["no", "not an id"], ["mute", question], ["talk", question]] as const) assert.deepEqual(await desk.ask(what, undefined, pressWithinMs, id), { outcome: "failed", level: null, talk: null }, what);
  assert.equal(desk.waiting(), 0);
  for (const [what, outcome] of [["yes", "refused"], ["no", "late"]] as const) {
    const pressed = desk.ask(what, undefined, pressWithinMs, question);
    const { ask } = await desk.next(25_000, { mic: false });
    assert.deepEqual(ask, { id: ask?.id, what, talk: null, question });
    assert.notEqual(ask?.id, question);
    assert.equal(desk.done(ask?.id as string, outcome, null), true);
    assert.equal((await pressed).outcome, outcome);
  }
});

test("an example is handed on with its words, only to a chat that takes them, and words on anything else go nowhere", { timeout: 5_000 }, async () => {
  const { desk, pass, settle } = rig();
  await desk.next(0);
  for (const [what, words] of [["say", undefined], ["say", ""], ["mute", "What's the time?"]] as const) assert.equal((await desk.ask(what, undefined, undefined, undefined, words)).outcome, "failed", what);
  const old = desk.next(5_000);
  await settle();
  const pressed = desk.ask("say", undefined, undefined, undefined, "What's the time?");
  await pass(pickUpMs + 1);
  assert.equal((await pressed).outcome, "not picked up", "a chat from before this never sees it");
  await pass(5_000);
  assert.deepEqual(await old, { ask: null, live: null });
  const asking = desk.next(25_000, { says: true, mic: false });
  await settle();
  const again = desk.ask("say", undefined, undefined, undefined, "What's the time?");
  const { ask } = await asking;
  assert.deepEqual(ask, { id: ask?.id, what: "say", talk: null, words: "What's the time?" });
  desk.done(ask?.id as string, "done", null);
  assert.equal((await again).outcome, "done");
});

test("a press is handed to Jarvis while he's asking, with only its id and what to do, and his answer comes back once", { timeout: 5_000 }, async () => {
  const { desk, settle } = rig();
  const asking = desk.next(25_000);
  await settle();
  const pressed = desk.ask("mute");
  const handed = await asking;
  assert.deepEqual(Object.keys(handed.ask ?? {}).sort(), ["id", "talk", "what"]);
  assert.deepEqual([handed.ask?.what, handed.ask?.talk, handed.live], ["mute", null, null]);
  assert.match(handed.ask?.id ?? "", deskIdPattern);
  assert.equal(desk.done("ffffffffffffffff", "done", null), false);
  assert.equal(desk.done(handed.ask?.id as string, "done", null), true);
  assert.deepEqual(await pressed, { outcome: "done", level: null, talk: null });
  assert.equal(desk.done(handed.ask?.id as string, "done", null), false, "an answer counts once");
  assert.equal(desk.waiting(), 0);
});

test("a press Jarvis doesn't pick up within two seconds is dropped, and never handed over later", { timeout: 5_000 }, async () => {
  const { desk, pass, clock } = rig();
  await desk.next(0);
  const pressed = desk.ask("talk");
  assert.equal(desk.waiting(), 1);
  await pass(pickUpMs - 1);
  assert.equal(desk.waiting(), 1);
  await pass(1);
  assert.deepEqual(await pressed, { outcome: "not picked up", level: null, talk: null });
  assert.deepEqual([desk.waiting(), desk.live()], [0, null]);
  assert.deepEqual(await desk.next(0), { ask: null, live: null });
  await desk.next(0);
  const second = desk.ask("tap");
  clock.now += pickUpMs + 1;
  assert.deepEqual(await desk.next(0), { ask: null, live: null }, "an old press isn't handed over even when its timer ran late");
  assert.equal((await second).outcome, "not picked up");
  await pass(pickUpMs + 1);
  assert.equal((await desk.ask("tap")).outcome, "not there", "and once he's been gone two seconds, presses are refused at once");
});

test("a press he took but didn't answer in time is dropped, a late answer counts for nothing, and a talk he may have started is ended", { timeout: 5_000 }, async () => {
  const { desk, pass, settle } = rig();
  const asking = desk.next(25_000);
  await settle();
  const pressed = desk.ask("talk");
  const handed = await asking;
  assert.equal(handed.live, handed.ask?.id, "he is told it's live as he takes it");
  await pass(answerMs);
  assert.deepEqual(await pressed, { outcome: "no answer", level: null, talk: null });
  assert.equal(desk.live(), null);
  assert.equal(desk.done(handed.ask?.id as string, "listening", null), false);
  assert.deepEqual(await desk.next(0), { ask: null, live: null }, "his next ask says nothing is live, so he ends it");
});

test("a hold stays live while he says it's listening, he hears each second that it is, and letting go ends it and waits a moment for what became of it", { timeout: 5_000 }, async () => {
  const { desk, pass, settle } = rig();
  const asking = desk.next(25_000);
  await settle();
  const pressed = desk.ask("talk");
  const handed = await asking;
  const talk = handed.ask?.id as string;
  assert.equal(desk.done(talk, "listening", null), true);
  assert.deepEqual(await pressed, { outcome: "listening", level: null, talk });
  assert.equal(desk.live(), talk);
  let beat: { ask: unknown; live: string | null } | null = null;
  void desk.next(25_000).then((got) => (beat = got));
  await pass(liveEveryMs - 1);
  assert.equal(beat, null);
  await pass(1);
  assert.deepEqual(beat, { ask: null, live: talk });
  const waiting = desk.next(25_000);
  await settle();
  const ending = desk.end(talk);
  assert.deepEqual(await waiting, { ask: null, live: null }, "he's told at once");
  assert.equal(desk.done(talk, "sent", null), true);
  assert.equal(await ending, "sent");
  assert.equal(await desk.end(talk), "ended");
  const again = desk.next(25_000);
  await settle();
  const second = desk.ask("talk");
  const next = (await again).ask?.id as string;
  desk.done(next, "listening", null);
  await second;
  const quiet = desk.end(next);
  await pass(endAnswerMs);
  assert.equal(await quiet, "no answer");
  assert.equal(desk.done(next, "sent", null), false);
});

test("a hold is ended by the desk after thirty seconds, when its gadget is gone, and when the hub is locked down", { timeout: 5_000 }, async () => {
  const limit = rig();
  let asking = limit.desk.next(25_000);
  await limit.settle();
  let pressed = limit.desk.ask("talk");
  let talk = (await asking).ask?.id as string;
  limit.desk.done(talk, "listening", null);
  await pressed;
  await limit.pass(mostHoldMs - 1);
  assert.equal(limit.desk.live(), talk);
  await limit.pass(1);
  assert.equal(limit.desk.live(), null);
  assert.equal(await limit.desk.end(talk), "ended");

  const gone = rig();
  let there = true;
  asking = gone.desk.next(25_000);
  await gone.settle();
  pressed = gone.desk.ask("talk", () => there);
  talk = (await asking).ask?.id as string;
  gone.desk.done(talk, "listening", null);
  await pressed;
  there = false;
  assert.deepEqual(await gone.desk.next(0), { ask: null, live: null });

  let locked = false;
  const shut = rig({ shut: () => locked });
  asking = shut.desk.next(25_000);
  await shut.settle();
  pressed = shut.desk.ask("talk");
  talk = (await asking).ask?.id as string;
  shut.desk.done(talk, "listening", null);
  await pressed;
  locked = true;
  assert.deepEqual(await shut.desk.next(0), { ask: null, live: null });
  assert.equal((await shut.desk.ask("mute")).outcome, "shut");
  assert.equal(shut.desk.waiting(), 0);
});

test("one talk at a time, and no more than four presses wait", { timeout: 5_000 }, async () => {
  const { desk, settle } = rig();
  const asking = desk.next(25_000);
  await settle();
  const pressed = desk.ask("talk");
  const talk = (await asking).ask?.id as string;
  assert.equal((await desk.ask("talk")).outcome, "already", "while the first is still being started");
  desk.done(talk, "listening", null);
  await pressed;
  assert.equal((await desk.ask("talk")).outcome, "already");
  await desk.next(0);
  const waiting = Array.from({ length: mostWaiting }, () => desk.ask("louder"));
  assert.equal((await desk.ask("louder")).outcome, "full");
  assert.equal(desk.waiting(), mostWaiting);
  const first = await desk.next(0);
  assert.deepEqual([first.ask?.what, first.live], ["louder", talk]);
  desk.done(first.ask?.id as string, "done", 70);
  assert.deepEqual(await waiting[0], { outcome: "done", level: 70, talk: null });
});

test("a press with a window is picked up and answered inside it or dropped for real: an answer a moment late counts for nothing, so what the gadget was told is what happened", { timeout: 5_000 }, async () => {
  assert.equal(pressWithinMs, 1_500);
  const { desk, pass, settle } = rig();
  const asking = desk.next(25_000);
  await settle();
  const pressed = desk.ask("louder", undefined, pressWithinMs);
  const handed = await asking;
  await pass(pressWithinMs - 1);
  assert.equal(desk.waiting(), 1);
  await pass(1);
  assert.deepEqual(await pressed, { outcome: "no answer", level: null, talk: null });
  assert.equal(desk.done(handed.ask?.id as string, "done", 60), false, "he is told the press was dropped, so he leaves his volume alone");
  await desk.next(0);
  const slow = desk.ask("stop-talking", undefined, pressWithinMs);
  await pass(pressWithinMs);
  assert.equal((await slow).outcome, "not picked up");
  assert.deepEqual(await desk.next(0), { ask: null, live: null }, "and it is never handed over later");
  const again = desk.next(25_000);
  await settle();
  const quick = desk.ask("quieter", undefined, pressWithinMs);
  const taken = await again;
  await pass(pressWithinMs - 400);
  assert.equal(desk.done(taken.ask?.id as string, "done", 40), true);
  assert.deepEqual(await quick, { outcome: "done", level: 40, talk: null });
});

test("a chat with no wake word is never handed the microphone's presses: they wait for one that has it, or say no chat is listening, and the rest still reach it", { timeout: 5_000 }, async () => {
  assert.deepEqual([...micWhats], ["talk", "tap", "mute"]);
  const { desk, pass, settle } = rig();
  const plain = desk.next(25_000, { mic: false });
  await settle();
  for (const what of micWhats) assert.deepEqual(await desk.ask(what), { outcome: "no chat", level: null, talk: null }, what);
  assert.deepEqual([desk.waiting(), desk.live()], [0, null]);
  const pressed = desk.ask("stop-talking");
  const handed = await plain;
  assert.equal(handed.ask?.what, "stop-talking");
  desk.done(handed.ask?.id as string, "nothing", null);
  assert.equal((await pressed).outcome, "nothing");
  const withMic = desk.next(25_000);
  const without = desk.next(25_000, { mic: false });
  await settle();
  const talk = desk.ask("talk");
  const got = await withMic;
  assert.deepEqual([got.ask?.what, got.live], ["talk", got.ask?.id]);
  desk.done(got.ask?.id as string, "listening", null);
  assert.equal((await talk).outcome, "listening");
  const other = await without;
  assert.deepEqual([other.ask, other.live], [null, got.ask?.id], "the other chat only hears that something is live");
  const ending = desk.end(got.ask?.id as string);
  await pass(endAnswerMs + pickUpMs + 1);
  await ending;
  const only = desk.next(25_000, { mic: false });
  await settle();
  assert.equal((await desk.ask("tap")).outcome, "no chat", "once the chat with the wake word has been gone two seconds");
  await pass(25_000);
  await only;
});

test("a wait whose caller has hung up leaves at once and takes nothing with it, and a press handed to one that had gone is put back for the next within the same two seconds", { timeout: 5_000 }, async () => {
  const { desk, pass, settle } = rig();
  const hungUp = new AbortController();
  const dead = desk.next(25_000, { gone: hungUp.signal });
  await settle();
  hungUp.abort();
  assert.deepEqual(await dead, { ask: null, live: null });
  const pressed = desk.ask("mute");
  assert.equal(desk.waiting(), 1, "he was here a moment ago, so it waits its two seconds");
  const back = desk.next(25_000);
  const handed = await back;
  assert.equal(handed.ask?.what, "mute");
  assert.equal(desk.back("ffffffffffffffff"), false);
  await pass(pickUpMs - 500);
  assert.equal(desk.back(handed.ask?.id as string), true);
  assert.equal(desk.back(handed.ask?.id as string), false, "only what was handed over can be put back");
  const again = await desk.next(0);
  assert.equal(again.ask?.id, handed.ask?.id, "the same press goes to the next one who asks");
  assert.equal(desk.back(again.ask?.id as string), true);
  await pass(500);
  assert.deepEqual(await pressed, { outcome: "not picked up", level: null, talk: null }, "and its two seconds were never started again");
  assert.deepEqual(await desk.next(0, { gone: hungUp.signal }), { ask: null, live: null });
  await pass(pickUpMs + 1);
  assert.equal((await desk.ask("mute")).outcome, "not there");
});
