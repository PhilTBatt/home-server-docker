import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mock, test } from "node:test";
import { mutedFrom, mutedLine, onLine, wakeStatus } from "./wake.js";
import { captionChars, captionParts, captionTimes, activityOf, createWall, doneFlashMs, heardFlashMs, hubWall, lookingOnWall, mostSaidChars, playOnWall, slotGiver, slots, speakingLingerMs, voiceOnWall, wallBackNote, wallOffLine, wallOnLine, wallOffWhy, wallProblemLine, wallStoppedNote, wordsShownMs, wallCards, wallLookUp, lastAsked, lookUpLingerMs, mostCards, mostSiteChars, type Counts, type WallReport } from "./wall.js";
import type { LookUpProgress } from "./look-up.js";

const still: Counts = { needs: 0, playing: 0, speakingUntil: 0, looking: 0, thinking: 0, listening: false, heardUntil: 0, doneUntil: 0 };

test("what he's doing is picked in a fixed order, the one that needs you first", () => {
  assert.equal(activityOf(still, 100), "waiting");
  assert.equal(activityOf({ ...still, doneUntil: 200 }, 100), "done");
  assert.equal(activityOf({ ...still, doneUntil: 200, thinking: 1 }, 100), "thinking");
  assert.equal(activityOf({ ...still, thinking: 1, looking: 1 }, 100), "looking");
  assert.equal(activityOf({ ...still, looking: 1, listening: true }, 100), "listening");
  assert.equal(activityOf({ ...still, listening: true, heardUntil: 200 }, 100), "heard");
  assert.equal(activityOf({ ...still, heardUntil: 200, playing: 1 }, 100), "speaking");
  assert.equal(activityOf({ ...still, speakingUntil: 200 }, 100), "speaking");
  assert.equal(activityOf({ ...still, speakingUntil: 100 }, 100), "waiting");
  assert.equal(activityOf({ ...still, playing: 1, needs: 1 }, 100), "needs");
});

test("each known voice gets the next free slot and keeps it, so up to five never share, and no name leaves", () => {
  const slotFor = slotGiver();
  assert.deepEqual(["sam", "guest", "sam", "jo", "dad", "kim", "guest"].map(slotFor), [0, 1, 0, 2, 3, 4, 1]);
  assert.equal(slotFor("lee"), 0, "a sixth voice has to share");
  assert.equal(slots, 5);
  assert.deepEqual(voiceOnWall({ who: "sam", owner: false, score: 0.8 }, slotFor), { voice: "other", slot: 0 });
  assert.deepEqual(voiceOnWall({ who: "pat", owner: true, score: 0.9 }, slotFor), { voice: "owner", slot: null });
  assert.deepEqual(voiceOnWall({ who: null, owner: false, score: 0.1 }, slotFor), { voice: "unknown", slot: null });
  assert.deepEqual(voiceOnWall(undefined, slotFor), { voice: null, slot: null });
});

test("the muted line is read from ears's status exactly, and anything else is unknown", () => {
  const answer = { status: 200, state: "muted", reason: null, error: null, seconds: null, last: null, version: 1 };
  assert.equal(wakeStatus(answer), mutedLine);
  assert.equal(wakeStatus({ ...answer, state: "idle", wake: { on: true, listening: true, held: false, problem: null } }), onLine);
  assert.equal(mutedFrom(mutedLine), true);
  assert.equal(mutedFrom(onLine), false);
  assert.equal(mutedFrom(wakeStatus({ ...answer, state: "working", wake: { on: true, listening: true, held: false, problem: null, slow: "Whisper is slow" } })), false, "a slow Whisper isn't a mute");
  assert.equal(mutedFrom("off: ears answered 500"), null);
});

function recorder() {
  const sent: WallReport[] = [];
  const notes: string[] = [];
  let failWith: Error | null = null;
  const clock = { at: 1000 };
  const wall = createWall({
    send: async (report) => {
      if (failWith !== null) throw failWith;
      sent.push(report);
    },
    now: () => clock.at,
    note: (line) => void notes.push(line),
    gapMs: 0,
    heartbeatMs: 60_000,
  });
  return { wall, sent, notes, clock, fail: (error: Error | null) => (failWith = error), last: () => sent[sent.length - 1] };
}

async function settled() {
  for (let i = 0; i < 30; i++) await new Promise((resolve) => setImmediate(resolve));
}

test("thinking, his words, a yes and the end are told to the hub as they happen", async () => {
  const { wall, last } = recorder();
  const answer = wall.chat.answer();
  await settled();
  assert.deepEqual(last(), { activity: "thinking", muted: null, heard: null, said: null });
  answer.text("Bins ");
  answer.text("tonight.");
  await settled();
  assert.equal(last().said, "Bins tonight.");
  let yes: (value: string) => void = () => {};
  const asking = answer.asking(new Promise<string>((resolve) => (yes = resolve)));
  await settled();
  assert.equal(last().activity, "needs");
  yes("yes");
  assert.equal(await asking, "yes");
  await settled();
  assert.equal(last().activity, "thinking");
  answer.end(true);
  await settled();
  assert.equal(last().activity, "done");
  assert.equal(last().said, "Bins tonight.");
  wall.close();
});

test("he's quiet only when he isn't listening, thinking, looking, waiting for a yes or speaking", async () => {
  const { wall, clock } = recorder();
  assert.equal(wall.quiet(), true);
  wall.chat.listening(true);
  assert.equal(wall.quiet(), false);
  wall.chat.listening(false);
  assert.equal(wall.quiet(), true);
  const answer = wall.chat.answer();
  assert.equal(wall.quiet(), false, "thinking");
  let yes: (value: string) => void = () => {};
  const asking = answer.asking(new Promise<string>((resolve) => (yes = resolve)));
  assert.equal(wall.quiet(), false, "waiting for a yes");
  yes("yes");
  await asking;
  let done: () => void = () => {};
  const looking = wall.during("looking", () => new Promise<void>((resolve) => (done = resolve)));
  assert.equal(wall.quiet(), false, "looking something up");
  done();
  await looking;
  answer.end(true);
  assert.equal(wall.quiet(), true, "the answer's over");
  let spoken: () => void = () => {};
  const speaking = wall.during("speaking", () => new Promise<void>((resolve) => (spoken = resolve)));
  assert.equal(wall.quiet(), false, "speaking");
  spoken();
  await speaking;
  assert.equal(wall.quiet(), false, "his last words linger a moment");
  clock.at += 10_000;
  assert.equal(wall.quiet(), true);
  wall.close();
});

test("an answer that starts again drops the words from before", async () => {
  const { wall, last } = recorder();
  const answer = wall.chat.answer();
  answer.text("Bins are on Thurs");
  await settled();
  answer.restart();
  await settled();
  assert.equal(last().said, null);
  answer.text("The bins go out tonight.");
  await settled();
  assert.equal(last().said, "The bins go out tonight.");
  answer.end(true);
  answer.restart();
  await settled();
  assert.equal(last().said, "The bins go out tonight.", "once ended, a restart changes nothing");
  wall.close();
});

test("a failed answer isn't done, and ending twice counts once", async () => {
  const { wall, last } = recorder();
  const answer = wall.chat.answer();
  answer.end(false);
  answer.end(true);
  await settled();
  assert.equal(last().activity, "waiting");
  wall.close();
});

test("done waits until he has stopped speaking, then flashes for a while", async () => {
  const { wall, last, clock } = recorder();
  let spoken: () => void = () => {};
  wall.speech(new Promise<void>((resolve) => (spoken = resolve)));
  const answer = wall.chat.answer();
  answer.end(true);
  await settled();
  assert.equal(last().activity, "waiting");
  spoken();
  await settled();
  assert.equal(last().activity, "done");
  clock.at += doneFlashMs + 1;
  await new Promise((resolve) => setTimeout(resolve, 20));
  wall.chat.listening(false);
  wall.muted(true);
  await settled();
  assert.equal(last().activity, "waiting");
  wall.close();
});

test("speaking lasts while a sentence plays, and a moment after, so the gaps between sentences don't flicker", async () => {
  const { wall, last, clock } = recorder();
  let played: () => void = () => {};
  const playing = wall.during("speaking", () => new Promise<void>((resolve) => (played = resolve)));
  await settled();
  assert.equal(last().activity, "speaking");
  played();
  await playing;
  await settled();
  assert.equal(last().activity, "speaking");
  clock.at += speakingLingerMs + 1;
  wall.muted(false);
  await settled();
  assert.equal(last().activity, "waiting");
  wall.close();
});

test("a look-up shows while it runs, and gives back what it gave", async () => {
  const { wall, last } = recorder();
  let found: (value: string) => void = () => {};
  const looking = wall.during("looking", () => new Promise<string>((resolve) => (found = resolve)));
  await settled();
  assert.equal(last().activity, "looking");
  found("an answer");
  assert.equal(await looking, "an answer");
  await settled();
  assert.equal(last().activity, "waiting");
  wall.close();
});

test("a look-up or a sentence that fails still lets go", async () => {
  const { wall, last } = recorder();
  await assert.rejects(wall.during("looking", async () => Promise.reject(new Error("no"))));
  await settled();
  assert.equal(last().activity, "waiting");
  wall.close();
});

test("Hey Jarvis flashes heard, then listening shows until the recording ends", async () => {
  const { wall, last, clock } = recorder();
  wall.chat.woke();
  wall.chat.listening(true);
  await settled();
  assert.equal(last().activity, "heard");
  clock.at += heardFlashMs + 1;
  await new Promise((resolve) => setTimeout(resolve, heardFlashMs + 50));
  assert.equal(last().activity, "listening");
  wall.chat.listening(false);
  await settled();
  assert.equal(last().activity, "waiting");
  wall.close();
});

test("what was heard goes with its voice, tidied, and an empty one is ignored", async () => {
  const { wall, last } = recorder();
  wall.chat.heard({ text: "  what's   on\ntonight ", recordedMs: 1, textMs: 1, voice: { who: "sam", owner: false, score: 0.7 } });
  await settled();
  assert.deepEqual(last().heard, { text: "what's on tonight", voice: "other", slot: 0 });
  wall.chat.heard({ text: "and you", recordedMs: 1, textMs: 1, voice: { who: "guest", owner: false, score: 0.7 } });
  await settled();
  assert.deepEqual(last().heard, { text: "and you", voice: "other", slot: 1 });
  wall.chat.heard({ text: "what's on tonight", recordedMs: 1, textMs: 1, voice: { who: "sam", owner: false, score: 0.7 } });
  wall.chat.heard({ text: "   ", recordedMs: 1, textMs: 1 });
  await settled();
  assert.equal(last().heard?.text, "what's on tonight");
  wall.close();
});

test("the quiet chat for the phone shows the work but never the words", async () => {
  const { wall, last } = recorder();
  const quiet = wall.chat.quiet;
  assert.equal(quiet.quiet, quiet);
  quiet.heard({ text: "a phone question", recordedMs: 1, textMs: 1 });
  const answer = quiet.answer();
  answer.text("A private answer.");
  await settled();
  assert.deepEqual(last(), { activity: "thinking", muted: null, heard: null, said: null });
  answer.end(true);
  await settled();
  assert.equal(last().said, null);
  wall.close();
});

test("a new answer clears the last one's words, and a long answer keeps its last words", async () => {
  const { wall, last } = recorder();
  const first = wall.chat.answer();
  first.text("Old words.");
  first.end(true);
  const second = wall.chat.answer();
  await settled();
  assert.equal(last().said, null);
  second.text(`${"word ".repeat(200)}the end.`);
  await settled();
  const said = last().said ?? "";
  assert.ok(said.length <= mostSaidChars);
  assert.ok(said.endsWith("the end."));
  assert.ok(said.startsWith("word"));
  second.end(true);
  wall.close();
});

test("words are forgotten after a while, so a heartbeat doesn't keep showing them", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  try {
    const sent: WallReport[] = [];
    const wall = createWall({ send: async (report) => void sent.push(report), gapMs: 0, heartbeatMs: 60_000, now: () => 0 });
    wall.chat.heard({ text: "what's on", recordedMs: 1, textMs: 1 });
    const answer = wall.chat.answer();
    answer.text("Bins tonight.");
    answer.end(true);
    await settled();
    assert.deepEqual([sent[sent.length - 1].heard?.text, sent[sent.length - 1].said], ["what's on", "Bins tonight."]);
    mock.timers.tick(wordsShownMs - 1);
    await settled();
    assert.equal(sent[sent.length - 1].said, "Bins tonight.");
    mock.timers.tick(2);
    await settled();
    assert.deepEqual([sent[sent.length - 1].heard, sent[sent.length - 1].said], [null, null]);
    wall.close();
  } finally {
    mock.timers.reset();
  }
});

test("when guests come, what he heard and said goes off the wall at once, and what he says next is shown as usual", async () => {
  const { wall, last } = recorder();
  wall.chat.heard({ text: "What's my week like?", recordedMs: 1, textMs: 1 });
  const answer = wall.chat.answer();
  answer.text("The doctor's on Tuesday.");
  await settled();
  assert.deepEqual([last().heard?.text, last().said], ["What's my week like?", "The doctor's on Tuesday."]);
  answer.end(false);
  wall.chat.forgetWords?.();
  answer.text("And the solicitor on Wednesday.");
  await settled();
  assert.deepEqual([last().heard, last().said], [null, null]);
  wall.chat.answer().text("Hello.");
  await settled();
  assert.equal(last().said, "Hello.");
  wall.close();
});

test("when guests come, the sites a look-up was reading go off the wall too and don't come back, and the next look-up's are shown", async () => {
  const { wall, last } = recorder();
  const running = wall.chat.lookUp();
  running.progress({ searches: 1, sites: [{ site: "a.example", state: "found" }] });
  await settled();
  assert.equal(last().lookUp?.cards.length, 1);
  wall.chat.forgetWords?.();
  running.progress({ searches: 2, sites: [{ site: "b.example", state: "read" }] });
  running.end("answered");
  await settled();
  assert.equal(last().lookUp, undefined);
  wall.chat.lookUp().progress({ searches: 1, sites: [{ site: "c.example", state: "found" }] });
  await settled();
  assert.deepEqual(last().lookUp?.cards, [{ site: "c.example", state: "found" }]);
  wall.close();
});

test("new words start their time again", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  try {
    const sent: WallReport[] = [];
    const wall = createWall({ send: async (report) => void sent.push(report), gapMs: 0, heartbeatMs: 60_000, now: () => 0 });
    wall.chat.heard({ text: "one", recordedMs: 1, textMs: 1 });
    mock.timers.tick(wordsShownMs - 10);
    wall.chat.heard({ text: "two", recordedMs: 1, textMs: 1 });
    mock.timers.tick(20);
    await settled();
    assert.equal(sent[sent.length - 1].heard?.text, "two");
    wall.close();
  } finally {
    mock.timers.reset();
  }
});

test("muted is told once when it changes", async () => {
  const { wall, sent } = recorder();
  wall.muted(true);
  wall.muted(true);
  await settled();
  assert.deepEqual(sent.map((report) => report.muted), [true]);
  wall.muted(null);
  await settled();
  assert.equal(sent[sent.length - 1].muted, null);
  wall.close();
});

test("when the hub stops answering it's noted once, and again once it's back", async () => {
  const { wall, notes, fail } = recorder();
  fail(new Error("fetch failed"));
  wall.muted(true);
  await settled();
  wall.muted(false);
  await settled();
  assert.deepEqual(notes, [wallStoppedNote("fetch failed")]);
  fail(null);
  wall.muted(true);
  await settled();
  wall.muted(false);
  await settled();
  assert.deepEqual(notes, [wallStoppedNote("fetch failed"), wallBackNote]);
  wall.close();
});

test("the hub's wall being switched off is never a complaint, nor is it coming on again, while a real failure still is", async () => {
  const { wall, notes, fail } = recorder();
  const tell = async (why: string | null, on: boolean) => {
    fail(why === null ? null : new Error(why));
    wall.muted(on);
    await settled();
  };
  await tell(wallOffWhy, true);
  await tell(wallOffWhy, false);
  await tell(null, true);
  await tell(wallOffWhy, false);
  assert.deepEqual(notes, []);
  await tell("fetch failed", true);
  await tell("fetch failed", false);
  assert.deepEqual(notes, [wallStoppedNote("fetch failed")]);
  await tell(wallOffWhy, true);
  assert.deepEqual(notes, [wallStoppedNote("fetch failed"), wallBackNote], "an answer that it's off is still an answer");
  await tell(wallOffWhy, false);
  await tell(null, true);
  assert.equal(notes.length, 2);
  wall.close();
});

test("the first report says whether the hub is showing him", async () => {
  const ok = recorder();
  assert.equal(await ok.wall.ready(), wallOnLine);
  assert.equal(await ok.wall.ready(), wallOnLine);
  ok.wall.close();
  const off = recorder();
  off.fail(new Error(wallOffWhy));
  assert.equal(await off.wall.ready(), wallOffLine);
  off.wall.close();
  const down = recorder();
  down.fail(new Error("fetch failed"));
  assert.equal(await down.wall.ready(), wallProblemLine("fetch failed"));
  down.wall.close();
});

test("the heartbeat sends the same report again, so the hub knows he's running", async () => {
  const sent: WallReport[] = [];
  const wall = createWall({ send: async (report) => void sent.push(report), gapMs: 0, heartbeatMs: 20 });
  await new Promise((resolve) => setTimeout(resolve, 75));
  wall.close();
  const count = sent.length;
  assert.ok(count >= 2, String(count));
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(sent.length, count, "nothing is sent once closed");
});

test("reports sent close together are merged, so the hub isn't flooded", async () => {
  const sent: WallReport[] = [];
  let release: () => void = () => {};
  const wall = createWall({
    send: (report) => {
      sent.push(report);
      return sent.length === 1 ? new Promise<void>((resolve) => (release = resolve)) : Promise.resolve();
    },
    gapMs: 0,
    heartbeatMs: 60_000,
  });
  wall.muted(true);
  for (let i = 0; i < 20; i++) wall.chat.listening(i % 2 === 0);
  release();
  await settled();
  assert.equal(sent.length, 2);
  assert.equal(sent[1].activity, "waiting");
  wall.close();
});

test("playing and looking up are wrapped only when the wall is on", async () => {
  const parts = { play: async (_sound: Uint8Array, _signal: AbortSignal) => {}, make: async () => new Uint8Array(1) };
  assert.equal(playOnWall(parts, undefined), parts);
  const ask = async (question: string, _signal: AbortSignal) => question;
  assert.equal(lookingOnWall(ask, undefined), ask);
  const { wall, sent, clock } = recorder();
  await playOnWall(parts, wall).play(new Uint8Array(2), new AbortController().signal);
  await settled();
  assert.ok(sent.some((report) => report.activity === "speaking"));
  clock.at += speakingLingerMs + 1;
  let found: () => void = () => {};
  const slow = (question: string, _signal: AbortSignal) => new Promise<string>((resolve) => (found = () => resolve(question)));
  const looking = lookingOnWall(slow, wall)("why", new AbortController().signal);
  await settled();
  assert.equal(sent[sent.length - 1].activity, "looking");
  found();
  assert.equal(await looking, "why");
  assert.equal(await lookingOnWall(ask, wall)("how", new AbortController().signal), "how");
  wall.close();
});

test("the hub is told with his token, as JSON, and its answers are read in plain words", async () => {
  const seen: { auth: string | undefined; type: string | undefined; body: string; url: string | undefined }[] = [];
  const statuses = [200, 404, 401, 500];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (part) => (body += part));
    request.on("end", () => {
      seen.push({ auth: request.headers.authorization, type: request.headers["content-type"], body, url: request.url });
      response.statusCode = statuses.shift() ?? 200;
      response.end("{}");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const send = hubWall("the-token", url);
  const report: WallReport = { activity: "speaking", muted: false, heard: null, said: "Hi." };
  try {
    await send(report, new AbortController().signal);
    await assert.rejects(send(report, new AbortController().signal), { message: wallOffWhy });
    await assert.rejects(send(report, new AbortController().signal), { message: "the hub refused his token" });
    await assert.rejects(send(report, new AbortController().signal), { message: "the hub answered 500" });
  } finally {
    server.close();
  }
  assert.deepEqual(seen[0], { auth: "Bearer the-token", type: "application/json", body: JSON.stringify(report), url: "/wall/jarvis" });
});

test("a caption is one piece when it fits, or whole sentences joined up to the caption's size", () => {
  assert.equal(captionChars, 70, "two lines at the top of the wall");
  assert.deepEqual(captionParts("  The bins go out tonight.  "), ["The bins go out tonight."]);
  assert.deepEqual(captionParts(""), []);
  const sentences = `${"a".repeat(30)}. ${"b".repeat(30)}. ${"c".repeat(30)}.`;
  assert.deepEqual(captionParts(sentences), [`${"a".repeat(30)}. ${"b".repeat(30)}.`, `${"c".repeat(30)}.`]);
});

test("a sentence too long for one caption is split at its commas, then between words, never mid-word unless a word is longer than a caption", () => {
  const clauses = `${"one ".repeat(13).trim()}, ${"two ".repeat(13).trim()}, three`;
  const parts = captionParts(clauses);
  assert.ok(parts.every((part) => part.length <= captionChars), JSON.stringify(parts));
  assert.equal(parts.join(" "), clauses);
  const words = "word ".repeat(80).trim();
  const split = captionParts(words);
  assert.ok(split.length >= 3 && split.every((part) => part.length <= captionChars && !part.startsWith(" ") && !part.endsWith(" ")));
  assert.equal(split.join(" "), words);
  const huge = "x".repeat(400);
  assert.deepEqual(captionParts(huge).map((part) => part.length), [70, 70, 70, 70, 70, 50]);
});

test("each part of a split caption comes in at its share of the sound's time, by length", () => {
  assert.deepEqual(captionTimes(["aaaa", "bb", "cccc"], 1000), [0, 400, 600]);
  assert.deepEqual(captionTimes(["one"], 2500), [0]);
});

test("with his voice on, his words show only as each piece starts playing, beginning first, and stay until the next", async () => {
  const { wall, last } = recorder();
  wall.voiced(true);
  const answer = wall.chat.answer();
  answer.text("The bins go out tonight. ");
  answer.text("And the recycling.");
  await settled();
  assert.equal(last().said, null, "nothing runs ahead of his voice");
  answer.caption({ text: "The bins go out tonight.", ms: 1500 });
  await settled();
  assert.equal(last().said, "The bins go out tonight.");
  answer.end(true);
  await settled();
  assert.equal(last().said, "The bins go out tonight.", "the last caption stays up after the text has all come");
  answer.caption({ text: "And the recycling.", ms: 1200 });
  await settled();
  assert.equal(last().said, "And the recycling.");
  wall.close();
});

test("a piece too long for one caption is split and timed across its speech", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  try {
    const { wall, sent, last } = recorder();
    wall.voiced(true);
    const answer = wall.chat.answer();
    const first = "a".repeat(60);
    const second = "b".repeat(60);
    answer.caption({ text: `${first}, ${second}`, ms: 60 });
    await settled();
    assert.equal(last().said, `${first},`);
    const due = Math.round((60 * `${first},`.length) / (`${first},`.length + second.length));
    mock.timers.tick(due - 1);
    await settled();
    assert.equal(last().said, `${first},`);
    mock.timers.tick(1);
    await settled();
    assert.equal(last().said, second);
    assert.ok(sent.some((report) => report.said === `${first},`));
    wall.close();
  } finally {
    mock.timers.reset();
  }
});

test("a new piece or a restart drops a split caption's later parts, so an old one can't come in late", async () => {
  const { wall, last } = recorder();
  wall.voiced(true);
  const answer = wall.chat.answer();
  answer.caption({ text: `${"a".repeat(60)}, ${"b".repeat(60)}`, ms: 40 });
  answer.caption({ text: "Next one.", ms: 500 });
  await new Promise((resolve) => setTimeout(resolve, 70));
  await settled();
  assert.equal(last().said, "Next one.");
  answer.caption({ text: `${"c".repeat(60)}, ${"d".repeat(60)}`, ms: 40 });
  answer.restart();
  await new Promise((resolve) => setTimeout(resolve, 70));
  await settled();
  assert.equal(last().said, null);
  wall.close();
});

test("a typed question's speech is never captioned, and neither is anything with his voice off", async () => {
  const { wall, last } = recorder();
  wall.voiced(true);
  const quiet = wall.chat.quiet.answer();
  quiet.caption({ text: "Your private answer.", ms: 1000 });
  quiet.text("Your private answer.");
  quiet.end(true);
  await settled();
  assert.equal(last().said, null);
  const off = recorder();
  const answer = off.wall.chat.answer();
  answer.caption({ text: "Never shown this way.", ms: 1000 });
  answer.text("Shown as it's written.");
  await settled();
  assert.equal(off.last().said, "Shown as it's written.", "voice off keeps the old way");
  wall.close();
  off.wall.close();
});

test("with his voice on but nothing spoken, the answer still shows once it's done", async () => {
  const { wall, last } = recorder();
  wall.voiced(true);
  const answer = wall.chat.answer();
  answer.text("Kokoro was down, so this was never spoken.");
  answer.end(true);
  await settled();
  assert.equal(last().said, "Kokoro was down, so this was never spoken.");
  const failed = wall.chat.answer();
  failed.text("Half an ans");
  failed.end(false);
  await settled();
  assert.equal(last().said, null, "a failed answer isn't shown");
  wall.close();
});

test("playing on the wall hands each piece's text and length to the caption, and the text on to the player", async () => {
  const { wall } = recorder();
  const got: Array<[number, string | undefined]> = [];
  const pieces: Array<{ text: string; ms: number }> = [];
  const parts = { play: async (sound: Uint8Array, _signal: AbortSignal, text?: string) => void got.push([sound.length, text]) };
  const played = playOnWall(parts, wall, 24_000, (piece) => void pieces.push(piece));
  await played.play(new Uint8Array(48_000), new AbortController().signal, "One second of sound.");
  await played.play(new Uint8Array(4), new AbortController().signal);
  assert.deepEqual(pieces, [{ text: "One second of sound.", ms: 1000 }]);
  assert.deepEqual(got, [[48_000, "One second of sound."], [4, undefined]]);
  wall.close();
});

test("a piece already stopped before it plays never puts its caption up", async () => {
  const { wall } = recorder();
  const pieces: Array<{ text: string; ms: number }> = [];
  const parts = { play: async (_sound: Uint8Array, _signal: AbortSignal, _text?: string) => {} };
  const stopped = new AbortController();
  stopped.abort();
  await playOnWall(parts, wall, 24_000, (piece) => void pieces.push(piece)).play(new Uint8Array(48_000), stopped.signal, "Never said.");
  assert.deepEqual(pieces, []);
  wall.close();
});

const longPiece = `${"a".repeat(60)}, ${"b".repeat(60)}, ${"c".repeat(60)}`;

test("a piece stopped part-way, by a cut-in, a new question or Ctrl+C, drops its later caption parts, so words he never said can't show", async () => {
  const { wall, last } = recorder();
  wall.voiced(true);
  const answer = wall.chat.answer();
  const parts = { play: (_sound: Uint8Array, signal: AbortSignal, _text?: string) => new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true })) };
  const played = playOnWall(parts, wall, 24_000, (piece) => answer.caption(piece));
  const stopping = new AbortController();
  const playing = played.play(new Uint8Array(24_000 * 2 * 0.3), stopping.signal, longPiece);
  await settled();
  assert.equal(last().said, `${"a".repeat(60)},`);
  await new Promise((resolve) => setTimeout(resolve, 20));
  stopping.abort();
  await playing;
  await new Promise((resolve) => setTimeout(resolve, 300));
  await settled();
  assert.equal(last().said, `${"a".repeat(60)},`, "the parts after the stop never came");
  wall.close();
});

test("a piece whose sound fails to play drops its later caption parts too", async () => {
  const { wall, last } = recorder();
  wall.voiced(true);
  const answer = wall.chat.answer();
  const parts = { play: async (_sound: Uint8Array, _signal: AbortSignal, _text?: string): Promise<void> => Promise.reject(new Error("aplay failed")) };
  const played = playOnWall(parts, wall, 24_000, (piece) => answer.caption(piece));
  await assert.rejects(played.play(new Uint8Array(24_000 * 2 * 0.06), new AbortController().signal, longPiece), /aplay failed/);
  await new Promise((resolve) => setTimeout(resolve, 100));
  await settled();
  assert.equal(last().said, `${"a".repeat(60)},`);
  wall.close();
});

test("a new question heard stops the last answer's caption parts still to come, so they can't push in front of what you said", async () => {
  const { wall, last } = recorder();
  wall.voiced(true);
  const answer = wall.chat.answer();
  answer.caption({ text: longPiece, ms: 60 });
  wall.chat.heard({ text: "What's next?", recordedMs: 1000, textMs: 200 });
  await new Promise((resolve) => setTimeout(resolve, 100));
  await settled();
  assert.equal(last().said, `${"a".repeat(60)},`);
  assert.equal(last().heard?.text, "What's next?");
  wall.close();
});

test("a new answer stops the last one's caption parts still to come", async () => {
  const { wall, last } = recorder();
  wall.voiced(true);
  const first = wall.chat.answer();
  first.caption({ text: longPiece, ms: 60 });
  wall.chat.answer();
  await new Promise((resolve) => setTimeout(resolve, 100));
  await settled();
  assert.equal(last().said, null);
  wall.close();
});

test("a look-up's cards are its first sites, up to four, but a page asked for, read or not read always gets a card over one only found", () => {
  const found = (site: string) => ({ site, state: "found" as const });
  assert.equal(mostCards, 4);
  assert.deepEqual(wallCards([found("a.example"), found("b.example")]), [found("a.example"), found("b.example")]);
  assert.deepEqual(wallCards(["a", "b", "c", "d", "e"].map((name) => found(`${name}.example`))).map((one) => one.site), ["a.example", "b.example", "c.example", "d.example"]);
  assert.deepEqual(
    wallCards([found("a.example"), found("b.example"), found("c.example"), found("d.example"), { site: "e.example", state: "reading" }, found("f.example"), { site: "g.example", state: "not read" }]),
    [found("a.example"), found("b.example"), { site: "e.example", state: "reading" }, { site: "g.example", state: "not read" }],
    "pages asked for push out the latest found, and the cards keep the order the sites came in",
  );
  const pages = ["a", "b", "c", "d", "e"].map((name) => ({ site: `${name}.example`, state: "read" as const }));
  assert.deepEqual(wallCards([found("z.example"), ...pages]).map((one) => one.site), ["a.example", "b.example", "c.example", "d.example"]);
});

test("only a plain site name of 64 characters or fewer can be a card, once each", () => {
  const found = (site: string) => ({ site, state: "found" as const });
  const long = `${"a".repeat(mostSiteChars - 8)}.example`;
  assert.equal(long.length, mostSiteChars);
  assert.deepEqual(wallCards([found(long), found(`a${long}`)]).map((one) => one.site), [long]);
  assert.deepEqual(wallCards([found("[::1]"), found("Example.org"), found("a b.example"), found(""), found("xn--bcher-kva.example"), found("192.168.1.1"), found("localhost"), found("example.123"), found("a..example"), found(".example"), found("xn--bcher-kva.example")]).map((one) => one.site), ["xn--bcher-kva.example"]);
});

test("a look-up's step is asking until a search goes out, searching until a site comes back, then reading, with at most 99 searches told", () => {
  const at = (searches: number, sites: LookUpProgress["sites"] = []) => wallLookUp({ searches, sites });
  assert.deepEqual(at(0), { step: "asking", searches: 0, cards: [] });
  assert.deepEqual(at(2), { step: "searching", searches: 2, cards: [] });
  assert.deepEqual(at(1, [{ site: "a.example", state: "found" }]), { step: "reading", searches: 1, cards: [{ site: "a.example", state: "found" }] });
  assert.equal(at(0, [{ site: "[::1]", state: "reading" }]).step, "asking", "a site that can't be a card doesn't count");
  assert.equal(at(500).searches, 99);
  assert.equal(at(-3).searches, 0);
});

test("a spoken look-up's cards go to the hub as they change, and its report carries none once it's gone, nor while there's never been one", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  try {
    const sent: WallReport[] = [];
    const wall = createWall({ send: async (report) => void sent.push(report), gapMs: 0, heartbeatMs: 60_000, now: () => 0 });
    await wall.ready();
    assert.ok(!("lookUp" in sent[0]), "with no look-up the report is just as it was before");
    const watching = wall.chat.lookUp();
    watching.progress({ searches: 0, sites: [] });
    await settled();
    assert.deepEqual(sent[sent.length - 1].lookUp, { step: "asking", searches: 0, cards: [] });
    watching.progress({ searches: 1, sites: [{ site: "a.example", state: "found" }] });
    await settled();
    assert.deepEqual(sent[sent.length - 1].lookUp, { step: "reading", searches: 1, cards: [{ site: "a.example", state: "found" }] });
    watching.end("answered");
    await settled();
    assert.equal(sent[sent.length - 1].lookUp?.step, "answering");
    mock.timers.tick(lookUpLingerMs - 1);
    await settled();
    assert.equal(sent[sent.length - 1].lookUp?.step, "answering");
    mock.timers.tick(2);
    await settled();
    assert.ok(!("lookUp" in sent[sent.length - 1]), "it goes after a while if he never speaks");
    wall.close();
  } finally {
    mock.timers.reset();
  }
});

test("an answered look-up goes as soon as he starts speaking, or his written words come with his voice off, or a new question is heard or asked, but not for speech while it's still running", async () => {
  const { wall, last } = recorder();
  const parts = { play: async (_sound: Uint8Array, _signal: AbortSignal) => {} };
  const answering = wall.chat.answer();
  const running = wall.chat.lookUp();
  running.progress({ searches: 1, sites: [] });
  await playOnWall(parts, wall).play(new Uint8Array(2), new AbortController().signal);
  await settled();
  assert.equal(last().lookUp?.step, "searching", "Looking that up, said while it runs, doesn't take the cards away");
  running.end("answered");
  await settled();
  assert.equal(last().lookUp?.step, "answering");
  await playOnWall(parts, wall).play(new Uint8Array(2), new AbortController().signal);
  await settled();
  assert.equal(last().lookUp, undefined);
  for (const next of [() => wall.chat.heard({ text: "and tomorrow?", recordedMs: 1, textMs: 1 }), () => wall.chat.answer().end(true), () => answering.text("Node 26.")]) {
    const again = wall.chat.lookUp();
    again.progress({ searches: 1, sites: [] });
    again.end("answered");
    await settled();
    assert.equal(last().lookUp?.step, "answering");
    next();
    await settled();
    assert.equal(last().lookUp, undefined);
  }
  wall.close();
});

test("a look-up that's stopped, failed, timed out or found nothing goes as it ends, a newer one takes over from an older, and the older one's late progress or ending changes nothing", async () => {
  const { wall, last } = recorder();
  for (const ended of ["stopped", "failed", "timed out", "nothing"] as const) {
    const first = wall.chat.lookUp();
    first.progress({ searches: 1, sites: [] });
    await settled();
    assert.equal(last().lookUp?.step, "searching");
    first.end(ended);
    await settled();
    assert.equal(last().lookUp, undefined, ended);
  }
  const older = wall.chat.lookUp();
  const newer = wall.chat.lookUp();
  older.progress({ searches: 1, sites: [{ site: "old.example", state: "found" }] });
  newer.progress({ searches: 1, sites: [{ site: "new.example", state: "found" }] });
  older.progress({ searches: 2, sites: [{ site: "old.example", state: "read" }] });
  older.end("answered");
  await settled();
  assert.deepEqual(last().lookUp, { step: "reading", searches: 1, cards: [{ site: "new.example", state: "found" }] });
  newer.end("answered");
  newer.end("stopped");
  await settled();
  assert.equal(last().lookUp?.step, "answering", "ending twice counts once");
  wall.close();
});

test("the quiet chat, for typed and phone questions, never shows a look-up's sites", async () => {
  const { wall, sent } = recorder();
  const quiet = wall.chat.quiet.lookUp();
  quiet.progress({ searches: 1, sites: [{ site: "a.example", state: "read" }] });
  quiet.end("answered");
  await settled();
  assert.ok(sent.every((report) => !("lookUp" in report)));
  wall.close();
});

test("looking up on the wall hands the helper's progress through", async () => {
  const { wall } = recorder();
  const told: LookUpProgress[] = [];
  const ask = async (_question: string, _signal: AbortSignal, progress?: (got: LookUpProgress) => void) => progress?.({ searches: 3, sites: [] });
  await lookingOnWall(ask, wall)("q", new AbortController().signal, (got) => void told.push(got));
  assert.deepEqual(told, [{ searches: 3, sites: [] }]);
  wall.close();
});

test("the answers he's offering go to the hub with his report for the wall's say hints, and a report without any has no answers at all", async () => {
  const sent: WallReport[] = [];
  const wall = createWall({ send: async (report) => void sent.push(report), gapMs: 0, heartbeatMs: 60_000, now: () => 0 });
  await wall.ready();
  assert.equal("answers" in sent[sent.length - 1], false);
  wall.answers(["I'm up", "5 more minutes"]);
  await settled();
  assert.deepEqual(sent[sent.length - 1].answers, ["I'm up", "5 more minutes"]);
  wall.answers(null);
  await settled();
  assert.equal("answers" in sent[sent.length - 1], false);
  wall.close();
});

test("the question he asks out loud is on the wall whole for as long as he waits for its answer, and gone the moment he has one", async () => {
  const { wall, last } = recorder();
  wall.voiced(true);
  const answer = wall.chat.answer();
  answer.caption({ text: "Sure, one moment.", ms: 10 });
  const long = "I want to set a reminder “ring the dentist about the appointment on Thursday” for half past nine tomorrow morning.";
  answer.asks?.(long);
  await settled();
  assert.equal(last().said, "Sure, one moment.", "nothing's asked yet");
  let yes: (value: string) => void = () => {};
  const asking = answer.asking(new Promise<string>((resolve) => (yes = resolve)));
  answer.asks?.(long);
  await settled();
  assert.deepEqual([last().activity, last().said], ["needs", long]);
  yes("yes");
  await asking;
  await settled();
  assert.deepEqual([last().activity, last().said], ["thinking", null]);
  const huge = answer.asking(new Promise<string>((resolve) => (yes = resolve)));
  answer.asks?.(`${"word ".repeat(200)}?`);
  await settled();
  assert.ok((last().said ?? "").length <= mostSaidChars && last().said?.startsWith("word") && last().said?.endsWith("…"));
  yes("no");
  await huge;
  answer.end(true);
  wall.close();
});

test("a yes asked by typing or on the phone never shows its words, nor something he said out loud before it as if it were the question", async () => {
  const { wall, last } = recorder();
  const spoken = wall.chat.answer();
  spoken.text("It's dry until six.");
  spoken.end(true);
  await settled();
  assert.equal(last().said, "It's dry until six.");
  const typed = wall.chat.quiet.answer();
  let yes: (value: string) => void = () => {};
  const asking = typed.asking(new Promise<string>((resolve) => (yes = resolve)));
  typed.asks?.("I want to stop the print for good.");
  wall.chat.quiet.asked?.("Shall I stop it?");
  await settled();
  assert.deepEqual([last().activity, last().said], ["needs", null]);
  yes("no");
  await asking;
  wall.close();
});

test("a question at the end of what he said is on the wall while he listens for the answer and no longer, or while its answers are still offered", async () => {
  const { wall, last } = recorder();
  const { chat } = wall;
  const said = async (words: string) => {
    chat.asked?.(words);
    chat.listening(true);
    await settled();
    return last().said;
  };
  assert.equal(await said("The 08:33's cancelled. Do you want the 08:48 instead?"), "The 08:33's cancelled. Do you want the 08:48 instead?");
  chat.listening(false);
  await settled();
  assert.equal(last().said, null, "nobody answered, and he's stopped listening");
  assert.equal(await said("The bins go out tonight."), null, "that asks nothing");
  chat.listening(false);
  wall.answers(["done", "snooze 10 minutes"]);
  assert.equal(await said("Reminder: ring the dentist."), "Reminder: ring the dentist.");
  chat.listening(false);
  await settled();
  assert.equal(last().said, "Reminder: ring the dentist.");
  wall.answers(null);
  await settled();
  assert.equal(last().said, null);
  assert.equal(lastAsked(`${"This is a long story. ".repeat(30)}Shall I go on?`), `${"This is a long story. ".repeat(8)}Shall I go on?`);
  assert.equal(lastAsked("Yes?"), "Yes?");
  wall.close();
});

test("Hey Jarvis takes what was heard last time off the wall, so it's never shown as what he's hearing now", async () => {
  const { wall, last } = recorder();
  wall.chat.heard({ text: "lights off", recordedMs: 1, textMs: 1 });
  await settled();
  assert.equal(last().heard?.text, "lights off");
  wall.chat.woke();
  wall.chat.listening(true);
  await settled();
  assert.equal(last().heard, null);
  wall.close();
});
