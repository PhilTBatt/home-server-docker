import assert from "node:assert/strict";
import { test } from "node:test";
import { createRoutineList, routinesOf, routinesPath, type Routine } from "./routines.js";
import { createStartWords, moveWords, nextSay, noneStartSay, noNextSay, noTurnSay, watchStarts, whyStarts, type StartDue, type StartReply } from "./routine-starts.js";

const now = new Date("2026-12-18T08:00:00.000Z");
const heading: Routine = { id: "0a1b2c3d", name: "I'm heading out", steps: ["I'm up"], next: { day: "2026-12-18", at: "08:20", when: "today" }, skipped: [] };
const homeTime: Routine = { id: "1a1b2c3d", name: "Home time!", steps: ["lights on"], move: { on: "home" } };
const offWork: Routine = { id: "2a1b2c3d", name: "Off work", steps: ["gaming mode"], move: { on: "leave", name: "Example Works" } };
const atGym: Routine = { id: "3a1b2c3d", name: "Gym", steps: ["play my gym playlist"], move: { on: "arrive" } };

test("a start on a move is read from the hub's list, and one the hub says can't start, or that's odd, is left out without losing the routine", () => {
  const plain = { id: "1a1b2c3d", name: "Home time!", steps: ["lights on"] };
  assert.deepEqual(routinesOf([{ ...plain, move: { on: "home" } }, { ...offWork, move: { on: "leave", place: "work", name: "Example Works" } }]), [homeTime, offWork]);
  for (const odd of [{ on: "home", off: "no home" }, { on: "leave", off: "place gone" }, { on: "stay" }, { on: "leave", name: 5 }, "home", null]) assert.deepEqual(routinesOf([{ ...plain, move: odd }]), [plain], JSON.stringify(odd));
  assert.deepEqual([routinesPath(false), routinesPath(true), routinesPath(true, "/routines/due")], ["/routines", "/routines?places=on", "/routines/due?places=on"]);
});

test("he says when each starts on a move, naming the place only when he was given it, beside what's next by the clock", () => {
  assert.deepEqual([moveWords({ on: "home" }), moveWords({ on: "leave", name: "Example Works" }), moveWords({ on: "arrive" }), moveWords({ on: "leave" })], ["when you get home", "when you leave Example Works", "when you get to one of your places", "when you leave one of your places"]);
  assert.equal(nextSay([homeTime], now, 1), "Home time starts when you get home.");
  assert.equal(nextSay([homeTime, offWork, atGym], now, 3), "Home time starts when you get home. Off work starts when you leave Example Works. Gym starts when you get to one of your places.");
  assert.equal(nextSay([heading, homeTime], now, 1), "Next is I'm heading out, today at 08:20. Home time starts when you get home.");
  assert.equal(nextSay([{ ...heading, next: null }, homeTime], now, 1), `${noNextSay} Home time starts when you get home.`);
  assert.equal(nextSay([{ id: "4a1b2c3d", name: "Standby", steps: ["standby"] }], now, 1), noneStartSay);
  assert.equal(whyStarts({ at: "08:20" }), "that routine starts itself at 08:20, as you set on your phone");
  assert.equal(whyStarts({ at: "18:02", on: "home" }), "that routine starts itself when you get home, as you set on your phone");
  assert.equal(whyStarts({ at: "18:02", on: "leave", place: "work" }), "that routine starts itself when you leave work, as you set on your phone");
  assert.equal(whyStarts({ at: "18:02", on: "arrive" }), "that routine starts itself when you get to one of your places, as you set on your phone");
});

test("skipping one that starts on a move says there's no turn to skip and sends nothing; the list is asked for with places only when his places switch is on", async () => {
  for (const places of [false, true]) {
    const calls: string[] = [];
    const ask = async (path: string, init: RequestInit): Promise<StartReply> => {
      calls.push(`${init.method ?? "GET"} ${path}`);
      return { status: 200, fields: { routines: [heading, offWork] } };
    };
    const list = createRoutineList("token-1", { ask, places });
    await list.refresh();
    const words = createStartWords("token-1", list, { ask, now: () => now, places });
    assert.equal((await words.act({ kind: "skip", id: "2a1b2c3d", when: "today" }, new AbortController().signal)).say, noTurnSay("Off work", offWork.move ?? { on: "home" }));
    assert.equal(noTurnSay("Off work", { on: "leave", name: "Example Works" }), "Off work starts when you leave Example Works, not at a set time, so there's no turn to skip.");
    assert.deepEqual(calls, places ? ["GET /routines?places=on", "GET /routines?places=on"] : ["GET /routines", "GET /routines"]);
  }
});

test("what's due on a move comes with what started it, the place only when asked for, and an odd one isn't read", async () => {
  const due: StartDue = { id: "1a1b2c3d", name: "Home time", day: "2026-12-18", at: "18:02", held: null, on: "leave", place: "Example Works" };
  for (const [places, fields, expected] of [
    [true, { due }, due],
    [false, { due: { ...due, place: undefined } }, { ...due, place: undefined }],
    [true, { due: { ...due, on: "stay" } }, null],
    [true, { due: { ...due, place: 5 } }, null],
  ] as const) {
    const stop = new AbortController();
    const asked: string[] = [];
    const replies: StartReply[] = [{ status: 200, fields }];
    const news = watchStarts({ token: "token-1", signal: stop.signal, places, wait: async () => {}, ask: async (path) => {
      asked.push(path);
      const reply = replies.shift() ?? { status: 200, fields: { due: null } };
      if (replies.length === 0) stop.abort();
      return reply;
    } });
    let seen: StartDue | null = null;
    for await (const event of news.events) if (event.kind === "routine due") seen = news.due();
    assert.deepEqual(seen === null ? null : JSON.parse(JSON.stringify(seen)), expected === null ? null : JSON.parse(JSON.stringify(expected)), JSON.stringify(fields));
    assert.equal(asked[0], places ? "/routines/due?places=on" : "/routines/due");
  }
});
