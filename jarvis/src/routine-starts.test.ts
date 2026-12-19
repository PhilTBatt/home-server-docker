import { failed, hubErrorWhy, hubSilentWhy } from "./manner.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { isHubSteps } from "./journal.js";
import { createRoutineList, routinesOf, type Routine, type RoutineTurn } from "./routines.js";
import { createStartWords, nextSay, noneStartSay, noNextSay, nothingSkippedSay, startLetGoNote, startsBackNote, startsDo, startsFailedSay, startsOffNote, startsOldHubNote, startsUnreachableNote, startTurn, startWordIn, startingSay, tooLateSay, watchStarts, type StartDue, type StartEvent, type StartReply } from "./routine-starts.js";

const now = new Date("2026-12-18T08:00:00.000Z");
const turn = (day: string, at: string, when: string): RoutineTurn => ({ day, at, when });
const today = turn("2026-12-18", "08:20", "today");
const tomorrow = turn("2026-12-19", "08:20", "tomorrow");
const heading: Routine = { id: "0a1b2c3d", name: "I'm heading out", steps: ["I'm up"], next: today, skipped: [] };
const movie: Routine = { id: "1a1b2c3d", name: "Movie night!", steps: ["gaming mode"], next: turn("2026-12-21", "19:00", "Monday"), skipped: [] };
const plain: Routine = { id: "2a1b2c3d", name: "Standby", steps: ["standby"] };
const routines = [movie, heading, plain];

test("asking what's next, skipping by name or not, and putting one back are each heard, however they're put", () => {
  for (const [said, word] of [
    ["Hey Jarvis, what's my next routine?", { kind: "next" }],
    ["What routines are due today?", { kind: "due" }],
    ["Not today.", { kind: "skip", id: null, when: "today", bare: true }],
    ["Not today, thanks Jarvis.", { kind: "skip", id: null, when: "today", bare: true }],
    ["Skip my next routine", { kind: "skip", id: null, when: null }],
    ["Skip today's routine", { kind: "skip", id: null, when: "today" }],
    ["Skip heading out today.", { kind: "skip", id: "0a1b2c3d", when: "today" }],
    ["Can you skip the heading out routine?", { kind: "skip", id: "0a1b2c3d", when: null }],
    ["Don't run movie night tomorrow", { kind: "skip", id: "1a1b2c3d", when: "tomorrow" }],
    ["Morning. Skip heading out today.", { kind: "skip", id: "0a1b2c3d", when: "today" }],
    ["Never mind, do run it.", { kind: "run", id: null, when: null, bare: true }],
    ["Run heading out after all", { kind: "run", id: "0a1b2c3d", when: null }],
    ["Don't skip heading out today", { kind: "run", id: "0a1b2c3d", when: "today" }],
    ["Put movie night back on", { kind: "run", id: "1a1b2c3d", when: null }],
  ] as const) assert.deepEqual(startWordIn(said, routines), word, said);
  for (const said of ["Not today?", "Do run it?", "Not today, I'm busy", "I told her not today", "He said no. Not today.", "Skip this song", "Skip the dentist today", "Run heading out", "I'm heading out", "Not", "Put the bins back on", "never mind", ""]) assert.equal(startWordIn(said, routines), null, said);
});

test("a skip is the soonest start that fits the name and the day, and putting back is the soonest one skipped", () => {
  const skipped: Routine = { ...heading, next: turn("2026-12-20", "08:20", "Sunday"), skipped: [today, tomorrow] };
  const skip = (id: string | null, when: "today" | "tomorrow" | null, list: Routine[] = routines) => startTurn({ kind: "skip", id, when }, list, now)?.turn ?? null;
  const run = (id: string | null, when: "today" | "tomorrow" | null) => startTurn({ kind: "run", id, when }, [movie, skipped, plain], now)?.turn ?? null;
  assert.deepEqual([skip(null, null), skip(null, "today"), skip(null, "tomorrow"), skip("1a1b2c3d", null), skip("1a1b2c3d", "today"), skip("2a1b2c3d", null)], [today, today, null, movie.next, null, null]);
  assert.deepEqual([run(null, null), run("0a1b2c3d", "tomorrow"), run("1a1b2c3d", null)], [today, tomorrow, null]);
  assert.equal(startTurn({ kind: "skip", id: null, when: "today" }, routines, new Date("2026-12-18T23:59:00.000Z"))?.routine.id, "0a1b2c3d");
  assert.equal(startTurn({ kind: "skip", id: null, when: "today" }, routines, new Date("2026-12-19T00:01:00.000Z")), null, "an old list's today isn't today");
});

test("what's next is said with its day and time, what's skipped today is said too, and nothing set says where to set it", () => {
  assert.equal(nextSay(routines, now, 1), "Next is I'm heading out, today at 08:20.");
  assert.equal(nextSay(routines, now, 3), "Next is I'm heading out, today at 08:20, then Movie night, on Monday at 19:00.");
  assert.equal(nextSay([{ ...heading, next: tomorrow, skipped: [today] }], now, 1), "Next is I'm heading out, tomorrow at 08:20. I'm heading out is skipped today.");
  const friday = turn("2026-12-18", "07:30", "today");
  const saturday = turn("2026-12-19", "07:30", "tomorrow");
  const night = (time: string) => new Date(`2026-12-18T${time}:00.000Z`);
  assert.equal(nextSay([{ ...heading, next: saturday, skipped: [friday] }], night("00:30"), 1), "Next is I'm heading out, on Saturday at 07:30. I'm heading out is skipped today.", "tomorrow would be Friday to someone still up");
  assert.equal(nextSay([{ ...heading, next: friday }], night("03:59"), 1), "Next is I'm heading out, on Friday at 07:30.");
  assert.equal(nextSay([{ ...heading, next: friday }], night("04:00"), 1), "Next is I'm heading out, today at 07:30.");
  assert.equal(nextSay([{ ...heading, next: saturday }], night("04:00"), 1), "Next is I'm heading out, tomorrow at 07:30.");
  assert.equal(nextSay([{ ...heading, next: turn("2026-12-18", "02:00", "today") }], night("00:30"), 1), "Next is I'm heading out, today at 02:00.");
  assert.equal(nextSay([plain], now, 1), noneStartSay);
  assert.equal(nextSay([], now, 1), noneStartSay);
  assert.equal(nextSay([{ ...heading, next: null }], now, 1), noNextSay);
  assert.equal(startingSay("Movie night!"), "Starting Movie night.");
  assert.equal(startsDo({ kind: "next" }, now), "say which routine starts itself next, and when");
  assert.equal(startsDo({ kind: "skip", id: null, when: "today" }, now), "skip a routine that was due to start itself today");
  assert.equal(startsDo({ kind: "run", id: null, when: null }, now), "let the routine you skipped start itself after all");
});

test("the list keeps when each one starts, and an odd answer about it is left out without losing the routine", () => {
  assert.deepEqual(routinesOf([heading, plain]), [heading, plain]);
  for (const odd of [{ next: "today" }, { next: today }, { next: today, skipped: "none" }, { next: { day: "2026-12-18" }, skipped: [] }, { next: null, skipped: [{ at: 5 }] }]) assert.deepEqual(routinesOf([{ id: "2a1b2c3d", name: "Standby", steps: ["standby"], ...odd }]), [plain], JSON.stringify(odd));
});

function hub(first: Routine[], answer: { status: number; fields: Record<string, unknown> } | Error = { status: 200, fields: { routine: {} } }, at = now) {
  const calls: string[] = [];
  const ask = async (path: string, init: RequestInit): Promise<StartReply> => {
    calls.push(`${init.method ?? "GET"} ${path}${typeof init.body === "string" ? ` ${init.body}` : ""} ${(init.headers as Record<string, string>).Authorization}`);
    if (init.method !== "POST") return { status: 200, fields: { routines: first } };
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const words = createStartWords("token-1", createRoutineList("token-1", { ask }), { ask, now: () => at });
  return { calls, words, act: (said: Parameters<typeof words.act>[0]) => words.act(said, new AbortController().signal) };
}

test("a skip goes to the hub for its exact day, can be undone, and the list is read again; what it can't do it says plainly", async () => {
  const done = hub(routines);
  const reply = await done.act({ kind: "skip", id: null, when: "today", bare: true });
  assert.equal(reply.say, "I'm heading out won't start today. Say do run it to put it back.");
  assert.deepEqual(done.calls, ["GET /routines Bearer token-1", 'POST /routines/0a1b2c3d/skip {"day":"2026-12-18","skip":true} Bearer token-1', "GET /routines Bearer token-1"]);
  assert.deepEqual(reply.did, { what: "skipped I'm heading out today", undo: { kind: "hub", steps: [{ method: "POST", path: "/routines/0a1b2c3d/skip", body: { day: "2026-12-18", skip: false } }], say: "I'm heading out starts today at 08:20 after all." } });
  assert.ok(reply.did?.undo.kind === "hub" && isHubSteps(reply.did.undo.steps));
  const back = hub([{ ...heading, next: tomorrow, skipped: [today] }]);
  assert.equal((await back.act({ kind: "run", id: null, when: null, bare: true })).say, "I'm heading out starts today at 08:20 after all.");
  assert.ok(back.calls[1].startsWith('POST /routines/0a1b2c3d/skip {"day":"2026-12-18","skip":false}'));
  for (const [list, word, say, posts] of [
    [routines, { kind: "run", id: null, when: null }, nothingSkippedSay, 0],
    [routines, { kind: "skip", id: "1a1b2c3d", when: "today" }, "Movie night isn't due today.", 0],
    [routines, { kind: "skip", id: "2a1b2c3d", when: null }, "Standby isn't due to start itself.", 0],
    [[plain], { kind: "skip", id: null, when: null }, noneStartSay, 0],
    [routines, { kind: "next" }, "Next is I'm heading out, today at 08:20.", 0],
    [routines, { kind: "due" }, "Next is I'm heading out, today at 08:20, then Movie night, on Monday at 19:00.", 0],
  ] as const) {
    const one = hub([...list]);
    assert.equal((await one.act(word)).say, say, JSON.stringify(word));
    assert.equal(one.calls.filter((call) => call.startsWith("POST")).length, posts);
  }
  assert.deepEqual(await hub(routines, { status: 409, fields: { error: "gone" } }).act({ kind: "skip", id: null, when: null }), { say: tooLateSay, note: "the hub said: gone" });
  assert.deepEqual(await hub(routines, { status: 500, fields: { error: "full" } }).act({ kind: "skip", id: null, when: null }), { say: failed(startsFailedSay, hubErrorWhy), note: "the hub said: full" });
  assert.deepEqual(await hub(routines, new Error("ECONNREFUSED")).act({ kind: "skip", id: null, when: null }), { say: failed(startsFailedSay, hubSilentWhy), note: "couldn't reach the hub: ECONNREFUSED" });
});

test("tomorrow said between midnight and 4am is the morning coming, and every answer about tomorrow names the day", async () => {
  const night = new Date("2026-12-18T00:30:00.000Z");
  const work: Routine = { ...heading, name: "Work morning", next: turn("2026-12-18", "07:30", "today") };
  const word = { kind: "skip", id: "0a1b2c3d", when: "tomorrow" } as const;
  const skipped = hub([work], undefined, night);
  const reply = await skipped.act(word);
  assert.equal(reply.say, "Work morning won't start on Friday. Say do run it to put it back.");
  assert.ok(skipped.calls[1].startsWith('POST /routines/0a1b2c3d/skip {"day":"2026-12-18","skip":true}'), skipped.calls[1]);
  assert.deepEqual([reply.did?.what, reply.did?.undo.kind === "hub" && reply.did.undo.say], ["skipped Work morning on Friday", "Work morning starts on Friday at 07:30 after all."]);
  assert.equal((await hub([{ ...work, next: null, skipped: [turn("2026-12-18", "07:30", "today")] }], undefined, night).act({ ...word, kind: "run" })).say, "Work morning starts on Friday at 07:30 after all.");
  assert.equal((await hub([{ ...work, next: turn("2026-12-19", "07:30", "tomorrow") }], undefined, night).act(word)).say, "Work morning isn't due on Friday.");
  const four = hub([{ ...work, next: turn("2026-12-19", "07:30", "tomorrow") }], undefined, new Date("2026-12-18T04:00:00.000Z"));
  assert.equal((await four.act(word)).say, "Work morning won't start on Saturday. Say do run it to put it back.");
  assert.equal((await hub([{ ...work, next: turn("2026-12-19", "07:30", "tomorrow") }], undefined, night).act({ ...word, when: null })).say, "Work morning won't start on Saturday. Say do run it to put it back.");
  assert.equal((await hub([work], undefined, night).act({ ...word, when: "today" })).say, "Work morning won't start today. Say do run it to put it back.");
  assert.deepEqual([startsDo(word, night), startsDo(word, now)], ["skip a routine that was due to start itself on Friday", "skip a routine that was due to start itself on Saturday"]);
});

test("tomorrow's start can be skipped before today's has run: the hub is sent that day and says whether it's one", async () => {
  const tomorrows = { kind: "skip", id: "0a1b2c3d", when: "tomorrow" } as const;
  const posts = (one: ReturnType<typeof hub>) => one.calls.filter((call) => call.startsWith("POST"));
  const skipped = hub(routines);
  const reply = await skipped.act(tomorrows);
  assert.equal(reply.say, "I'm heading out won't start on Saturday. Say do run it to put it back.");
  assert.deepEqual(posts(skipped), ['POST /routines/0a1b2c3d/skip {"day":"2026-12-19","skip":true} Bearer token-1']);
  assert.deepEqual(reply.did, { what: "skipped I'm heading out on Saturday", undo: { kind: "hub", steps: [{ method: "POST", path: "/routines/0a1b2c3d/skip", body: { day: "2026-12-19", skip: false } }], say: "I'm heading out starts on Saturday at 08:20 after all." } });
  const back = hub([{ ...heading, skipped: [tomorrow] }]);
  assert.equal((await back.act({ kind: "run", id: null, when: null, bare: true })).say, "I'm heading out starts tomorrow at 08:20 after all.");
  assert.deepEqual(posts(back), ['POST /routines/0a1b2c3d/skip {"day":"2026-12-19","skip":false} Bearer token-1']);
  const not = "It isn't due to start then, or that time has gone";
  assert.deepEqual(await hub(routines, { status: 409, fields: { error: not } }).act(tomorrows), { say: "I'm heading out isn't due on Saturday.", note: `the hub said: ${not}` });
  const full = "That's as many as can be skipped at once: set it to never instead";
  assert.deepEqual(await hub(routines, { status: 409, fields: { error: full } }).act(tomorrows), { say: tooLateSay, note: `the hub said: ${full}` });
  for (const [id, say] of [["1a1b2c3d", "Movie night isn't due on Saturday."], ["2a1b2c3d", "Standby isn't due on Saturday."]] as const) {
    const known = hub(routines);
    assert.deepEqual([(await known.act({ ...tomorrows, id })).say, posts(known)], [say, []]);
  }
  const none = hub(routines);
  assert.deepEqual([(await none.act({ ...tomorrows, kind: "run" })).say, posts(none)], [nothingSkippedSay, []]);
});

const due: StartDue = { id: "0a1b2c3d", name: "I'm heading out", day: "2026-12-18", at: "08:20", held: null };

function watched(replies: (StartReply | Error)[]) {
  const stop = new AbortController();
  const asked: string[] = [];
  const ask = async (path: string, init: RequestInit): Promise<StartReply> => {
    asked.push(`${init.method ?? "GET"} ${path}${typeof init.body === "string" ? ` ${init.body}` : ""}`);
    const reply = replies.shift() ?? { status: 200, fields: { due: null } };
    if (replies.length === 0) stop.abort();
    if (reply instanceof Error) throw reply;
    return reply;
  };
  let freshened = 0;
  const news = watchStarts({ token: "token-1", signal: stop.signal, ask, wait: async () => {}, fresh: () => void freshened++ });
  return { news, asked, freshened: () => freshened };
}

test("the hub is asked what's due, the list is kept fresh, and each trouble is said once until it answers again", async () => {
  const { news, freshened } = watched([new Error("ECONNREFUSED"), new Error("ECONNREFUSED"), { status: 200, fields: {} }, { status: 404, fields: { error: "Routines are switched off" } }, { status: 404, fields: { error: "Not Found" } }, { status: 403, fields: { error: "guest" } }, { status: 200, fields: { due } }, { status: 200, fields: { due: null } }]);
  const events: StartEvent[] = [];
  for await (const event of news.events) events.push(event);
  assert.deepEqual(events, [
    { kind: "routine note", line: startsUnreachableNote("ECONNREFUSED") },
    { kind: "routine note", line: startsUnreachableNote("its answer couldn't be read") },
    { kind: "routine note", line: startsOffNote },
    { kind: "routine note", line: startsOldHubNote },
    { kind: "routine note", line: startsBackNote },
    { kind: "routine due" },
  ]);
  assert.equal(freshened(), 8);
});

test("one that waited until its time was up is let go with why, and one that started, or never waited, says nothing", async () => {
  const waits = watched([{ status: 200, fields: { due } }, { status: 200, fields: { due } }, { status: 200, fields: { due: null } }]);
  const lines: string[] = [];
  for await (const event of waits.news.events) {
    if (event.kind === "routine note") lines.push(event.line);
    else {
      assert.deepEqual(waits.news.due(), due);
      waits.news.waits(due, "a conversation");
    }
  }
  assert.deepEqual(lines, [startLetGoNote(due, "a conversation")]);
  const guests = watched([{ status: 200, fields: { due } }, { status: 403, fields: { error: "guest" } }, new Error("ECONNREFUSED"), { status: 200, fields: { due: null } }]);
  const told: string[] = [];
  for await (const event of guests.news.events) {
    if (event.kind === "routine note") told.push(event.line);
    else guests.news.waits(due, "a conversation");
  }
  assert.deepEqual(told, [startsUnreachableNote("ECONNREFUSED"), startsBackNote, startLetGoNote(due, "a conversation")], "guest mode or a lost hub in between isn't the end of it");
  const other = watched([]).news;
  assert.deepEqual([other.waits(due, "bedtime"), other.waits(due, "bedtime"), other.waits(due, "a conversation"), other.waits({ ...due, day: "2026-12-19" }, "a conversation")], [true, false, true, true]);

  const begun = watched([{ status: 200, fields: { due } }, { status: 200, fields: { routine: heading } }, { status: 200, fields: { due } }, { status: 200, fields: { due: null } }]);
  const seen: StartEvent[] = [];
  for await (const event of begun.news.events) {
    seen.push(event);
    if (event.kind !== "routine due") continue;
    assert.equal(begun.news.waits(due, "a conversation"), true);
    const answer = await begun.news.begin(due, new AbortController().signal);
    assert.deepEqual("routine" in answer && answer.routine.steps, ["I'm up"]);
    assert.equal(begun.news.due(), null);
  }
  assert.deepEqual(seen, [{ kind: "routine due" }], "the hub's old answer never starts it again");
  assert.deepEqual(begun.asked[1], 'POST /routines/0a1b2c3d/started {"day":"2026-12-18","at":"08:20"}');
});

test("a start the hub turns down, can't save or never answers isn't a start, and can be tried again", async () => {
  const signal = new AbortController().signal;
  const { news } = watched([{ status: 409, fields: { error: "It isn't due now" } }, new Error("ECONNREFUSED"), { status: 200, fields: { routine: { id: 5 } } }, { status: 200, fields: { routine: heading } }, { status: 200, fields: {} }]);
  assert.deepEqual(await news.begin(due, signal), { refused: "It isn't due now" });
  assert.deepEqual(await news.begin(due, signal), { refused: "couldn't reach the hub: ECONNREFUSED" });
  assert.deepEqual(await news.begin(due, signal), { refused: "the hub's answer couldn't be read" });
  assert.deepEqual(await news.begin(due, signal), { routine: heading });
});
