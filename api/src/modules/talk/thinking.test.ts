import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import type { Features } from "../../config.js";
import { saveNote } from "../memory/routes.js";
import { createTalkDesk, notRunning, pickUpMs, seenMs, thinksOff, thinkWaiting, mostTalkBytes } from "./desk.js";
import { talk } from "./routes.js";
import { readSorted, thinkAlready, thinkForJarvis, thinkFromPhil, thinkGuest, thinkHeader, thinkKeyHeader, thinkKeyWanted, thinkLocked, thinkNotSaved, thinkShape, thinkUploadsOff, type Shut } from "./think-routes.js";
import { thinkingStore } from "./privacy.js";
import { createThinking, mostExtraSeconds, mostPieceTries, mostThinkSeconds, pieceBackMs, pieceLostMs, thinkKeptMs, thinkLiveMs } from "./thinking.js";

const second = Buffer.alloc(32_000, 1);
const seconds = (count: number) => Buffer.alloc(32_000 * count, 1);
const sorted = (question: string | null = null) => ({ question, headlines: "From 1 minute: 1 idea.\n\nIdeas\n- Paint the shed", title: "The shed", text: "# The shed (2026-12-18)\n\n## Ideas (Phil's)\n- Paint the shed blue" });

function rig(options: { save?: ((note: { title: string; text: string }) => Promise<string>) | null; lines?: string[] } = {}) {
  const clock = { at: Date.parse("2026-12-18T09:00:00Z") };
  let ids = 0;
  let keys = 0;
  const desk = createTalkDesk(() => `d${(++ids).toString(16).padStart(15, "0")}`);
  const thinking = createThinking(() => (++ids).toString(16).padStart(16, "0"), () => (++keys).toString(16).padStart(32, "0"));
  const app = Fastify(options.lines === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void options.lines?.push(line) } } });
  const state: { shut: Shut | null; saved: { title: string; text: string }[] } = { shut: null, saved: [] };
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "login"));
  const save = options.save === null ? undefined : (options.save ?? (async (note: { title: string; text: string }) => (state.saved.push(note), "2026-12-18-the-shed.md")));
  app.register(talk, { prefix: "/talk", features: { talk: true } as Features, desk, thinking, now: () => clock.at, waitMs: 20, shut: () => state.shut, ...(save === undefined ? {} : { saveNote: save }) });
  const call = async (method: "GET" | "POST" | "DELETE", url: string, more: { caller?: Caller; key?: string; payload?: unknown; type?: string } = {}) => {
    const reply = await app.inject({ method, url: `/talk${url}`, headers: { ...(more.caller === undefined ? {} : { "x-test-caller": more.caller }), ...(more.key === undefined ? {} : { [thinkKeyHeader]: more.key }), ...(more.type === undefined ? {} : { "content-type": more.type }) }, ...(more.payload === undefined ? {} : { payload: more.payload as Buffer }) });
    return { status: reply.statusCode, headers: reply.headers, raw: reply.rawPayload, json: () => reply.json() as Record<string, any> };
  };
  const next = (thinks = true) => call("GET", `/next${thinks ? "?taps=1&thinks=1" : "?taps=1"}`, { caller: "jarvis" });
  const start = async () => {
    await next();
    const reply = await call("POST", "/think", { payload: {} });
    assert.equal(reply.status, 201);
    return reply.json() as { id: string; key: string; next: number; seconds: number };
  };
  const piece = (one: { id: string; key: string }, n: number, audio = seconds(20)) => call("POST", `/think/${one.id}/pieces/${n}`, { key: one.key, payload: audio, type: "application/octet-stream" });
  const hear = async (text: string) => {
    const got = await next();
    assert.deepEqual([got.status, got.headers[thinkHeader]], [200, "piece"]);
    assert.equal((await call("POST", `/think/pieces/${got.headers["talk-id"]}/heard`, { caller: "jarvis", payload: { text } })).status, 200);
  };
  const look = async () => (await call("GET", "/think")).json();
  const sortIt = (one: { id: string; key: string }, body: unknown = {}) => call("POST", `/think/${one.id}/sort`, { key: one.key, payload: body });
  return { app, clock, desk, thinking, state, call, next, start, piece, hear, look, sortIt };
}

test("he thinks out loud in pieces, each turned into words as it lands, then it's sorted, asked about, answered, read back and sent to the brain's inbox on his tap alone", async () => {
  const { call, next, start, piece, hear, look, sortIt, state, thinking } = rig();
  const one = await start();
  assert.deepEqual([one.next, one.seconds], [1, 0]);
  assert.equal((await piece(one, 1)).status, 202);
  assert.equal(thinking.soundHeld(), 640_000);
  await hear("the shed needs  painting\nI think blue");
  assert.equal(thinking.soundHeld(), 0, "the sound goes as soon as it's words");
  assert.equal((await piece(one, 2)).status, 202);
  assert.deepEqual((await sortIt(one)).json(), { error: "Jarvis is still hearing the last of it" });
  await hear("and I need to ring about the roof");
  const heard = await look();
  assert.deepEqual(heard.thought.pieces, [{ n: 1, state: "heard", words: "the shed needs painting I think blue" }, { n: 2, state: "heard", words: "and I need to ring about the roof" }]);
  assert.equal(heard.thought.until, "2026-12-18T10:00:00.000Z");
  assert.deepEqual([heard.thought.seconds, heard.thought.waiting, heard.thought.next, heard.thought.live, heard.canSend, heard.shut], [40, 0, 3, true, true, null]);
  const asked = await sortIt(one, { pieces: 2 });
  assert.equal(asked.status, 202);
  assert.deepEqual((await sortIt(one, { pieces: 2 })).json(), { error: thinkWaiting });
  const first = await next();
  assert.deepEqual([first.status, first.headers[thinkHeader], first.headers["talk-id"]], [200, "sort", asked.json().id]);
  const version = first.json().version;
  assert.deepEqual(first.json(), { session: one.id, version, kind: "sort", seconds: 40, pieces: ["the shed needs painting I think blue", "and I need to ring about the roof"], question: null, answer: [], headlines: null, canSend: true });
  assert.equal((await call("POST", `/think/${one.id}/sorted`, { caller: "jarvis", payload: { version, ...sorted("You said you need to ring about the roof. Who, and by when?") } })).status, 200);
  assert.equal((await call("POST", `/${asked.json().id}/reply`, { caller: "jarvis", payload: { text: "Who, and by when?", voice: false } })).status, 200);
  assert.equal((await look()).thought.sorted.question, "You said you need to ring about the roof. Who, and by when?");
  assert.deepEqual((await call("POST", `/think/${one.id}/send`, { key: one.key, payload: { version } })).json(), { error: "Jarvis hasn't finished sorting it" }, "nothing goes while he's still asking");
  assert.equal((await sortIt(one)).json().error, "Jarvis didn't hear an answer: try again, or leave it out");
  assert.equal((await piece(one, 3, seconds(5))).status, 202);
  await hear("the roofer, by Friday");
  const again = await sortIt(one, { pieces: 3 });
  assert.equal(again.status, 202);
  const answered = (await next()).json();
  assert.deepEqual([answered.version > version, answered.question, answered.answer, answered.pieces.length, answered.seconds], [true, "You said you need to ring about the roof. Who, and by when?", ["the roofer, by Friday"], 2, 40]);
  assert.equal((await call("POST", `/think/${one.id}/sorted`, { caller: "jarvis", payload: { version, ...sorted() } })).status, 409, "an answer to the sorting before is dropped");
  assert.equal((await call("POST", `/think/${one.id}/sorted`, { caller: "jarvis", payload: { version: answered.version, ...sorted("And another?") } })).status, 200);
  const ready = (await look()).thought;
  assert.deepEqual([ready.sorted.question, ready.sorted.headlines], [null, sorted().headlines], "he asks about one bit only, whatever comes back");
  assert.equal((await piece(one, 4)).json().error, "That's already sorted, so nothing more can be added to it");
  assert.equal(state.saved.length, 0);
  for (const caller of ["jarvis", "wall"] as const) assert.deepEqual((await call("POST", `/think/${one.id}/send`, { caller, key: one.key, payload: { version: ready.version } })).json(), thinkFromPhil);
  assert.equal((await call("POST", `/think/${one.id}/send`, { key: one.key, payload: { version: ready.version - 1 } })).status, 409, "a yes is for what was on screen");
  assert.equal(state.saved.length, 0);
  assert.deepEqual((await call("POST", `/think/${one.id}/send`, { key: one.key, payload: { version: ready.version } })).json(), { saved: "2026-12-18-the-shed.md" });
  assert.deepEqual(state.saved, [{ title: "The shed", text: `${sorted().text}\n` }]);
  assert.deepEqual([(await look()).thought, (await look()).held], [null, false], "once it's sent the hub keeps none of it");
  assert.deepEqual((await call("POST", `/think/${one.id}/send`, { key: one.key, payload: { version: ready.version } })).json(), { saved: "2026-12-18-the-shed.md" }, "a second tap is told it went, and sends nothing twice");
  assert.equal(state.saved.length, 1);
});

test("Sort it or Leave it out tapped again while he's at it changes nothing, so what he's making is still taken, and a page opened meanwhile is told he's sorting", async () => {
  const { call, next, start, piece, hear, look, sortIt, state } = rig();
  const one = await start();
  await piece(one, 1);
  await hear("the shed");
  assert.equal((await look()).sorting, false);
  const entry = (await sortIt(one)).json().id;
  const { version } = (await next()).json();
  const before = await look();
  assert.deepEqual([before.sorting, before.thought.version], [true, version]);
  state.shut = "guest";
  assert.equal((await look()).sorting, false, "guests aren't told");
  state.shut = null;
  const claim = (await call("POST", "/think", { payload: { carryOn: one.id } })).json() as { id: string; key: string };
  for (const body of [{ pieces: 1 }, { leave: true }]) assert.deepEqual([(await sortIt(claim, body)).json(), (await look()).thought.version], [{ error: thinkWaiting }, version]);
  assert.equal((await call("POST", `/think/${one.id}/sorted`, { caller: "jarvis", payload: { version, ...sorted("Which one?") } })).status, 200, "the first sorting is the one that's kept");
  await call("POST", `/${entry}/reply`, { caller: "jarvis", payload: { text: "Which one?" } });
  assert.equal((await look()).sorting, false);
  const read = (await sortIt(claim, { leave: true })).json().id;
  await next();
  const { version: left } = (await look()).thought;
  assert.deepEqual((await sortIt(claim, { leave: true })).json(), { error: "Jarvis is already sorting that" });
  assert.deepEqual([(await look()).sorting, (await look()).thought.version], [true, left]);
  await call("POST", `/${read}/failed`, { caller: "jarvis", payload: { text: "no" } });
  assert.equal((await look()).sorting, false);
  await call("DELETE", `/think/${one.id}`);
  assert.equal((await sortIt(claim)).status, 404);
  const other = rig();
  const thrown = await other.start();
  await other.piece(thrown, 1);
  await other.hear("the loft");
  await other.sortIt(thrown);
  await other.next();
  await other.call("DELETE", `/think/${thrown.id}`);
  const late = await other.sortIt(thrown);
  assert.equal(late.status, 404);
  assert.match(late.json().error, /^That thinking has gone/, "one thrown away while he's sorting it is said as gone, not as being sorted");
});

test("a left-out question asks Claude nothing more: Jarvis is handed the headlines he made", async () => {
  const { call, next, start, piece, hear, look, sortIt, state } = rig();
  const one = await start();
  await piece(one, 1);
  await hear("a thing");
  assert.equal((await sortIt(one, { leave: true })).json().error, "Jarvis isn't asking about anything just now");
  const entry = (await sortIt(one)).json().id;
  const { version } = (await next()).json();
  await call("POST", `/think/${one.id}/sorted`, { caller: "jarvis", payload: { version, ...sorted("Which one?") } });
  await call("POST", `/${entry}/reply`, { caller: "jarvis", payload: { text: "Which one?" } });
  assert.equal((await sortIt(one, { leave: true })).status, 202);
  assert.equal((await look()).thought.sorted.question, null);
  const read = await next();
  assert.deepEqual([read.headers[thinkHeader], read.json().kind, read.json().headlines], ["read", "read", sorted().headlines]);
  const ready = (await look()).thought;
  assert.equal(ready.sorted.question, null);
  assert.equal((await call("POST", `/think/${one.id}/sorted`, { caller: "jarvis", payload: { version: ready.version, ...sorted("Sneaky?") } })).status, 409, "he only reads it, so he can't change what will be sent");
  assert.equal((await call("POST", `/think/${one.id}/send`, { key: one.key, payload: { version: ready.version } })).status, 200);
  assert.equal(state.saved.length, 1);
});

test("a piece that never got here, or that Whisper couldn't hear, is said as lost and the rest goes on without it", async () => {
  const { call, next, start, piece, hear, look, sortIt, thinking } = rig();
  const one = await start();
  await piece(one, 1);
  await hear("first");
  await piece(one, 3);
  for (let tried = 1; tried <= mostPieceTries; tried++) {
    const got = await next();
    assert.equal(got.headers[thinkHeader], "piece", `try ${tried}`);
    assert.equal(got.raw.length, 640_000, "the same sound is handed over again");
    assert.equal((await call("POST", `/think/pieces/${got.headers["talk-id"]}/unheard`, { caller: "jarvis", payload: {} })).status, 200);
  }
  assert.equal(thinking.soundHeld(), 0, "and the sound of one given up on goes too");
  assert.equal((await next()).status, 204, "it isn't tried for ever");
  await piece(one, 4);
  await hear("fourth");
  assert.deepEqual((await look()).thought.pieces.map((each: { n: number; state: string }) => `${each.n} ${each.state}`), ["1 heard", "2 lost", "3 lost", "4 heard"]);
  await sortIt(one, { pieces: 5 });
  assert.deepEqual((await next()).json().pieces, ["first", null, null, "fourth", null], "and Claude is told where the gaps are");
});

test("only one piece is with Jarvis at a time, anything else from the phone goes before the next, and a piece sent twice counts once", async () => {
  const { call, next, start, piece, look } = rig();
  const one = await start();
  await piece(one, 1);
  await piece(one, 2);
  assert.equal((await piece(one, 2)).status, 202);
  assert.equal((await look()).thought.seconds, 40);
  const first = await next();
  assert.equal((await piece(one, 1)).status, 202);
  assert.equal((await look()).thought.pieces[0].state, "taken", "sent again while he's hearing it, it isn't queued again");
  assert.equal(first.headers[thinkHeader], "piece");
  assert.equal((await next()).status, 204, "the second waits while the first is heard, so the room's turn at Whisper comes between them");
  const asked = await call("POST", "", { payload: second, type: "application/octet-stream" });
  assert.equal(asked.status, 202);
  await call("POST", `/think/pieces/${first.headers["talk-id"]}/heard`, { caller: "jarvis", payload: { text: "one" } });
  assert.equal((await next()).headers["talk-id"], asked.json().id, "a question from the phone isn't held up by a ramble");
  assert.equal((await next()).headers[thinkHeader], "piece");
});

test("when Jarvis restarts, the piece he had is handed over again and nothing heard is lost; sound that waits ten minutes is dropped and said", async () => {
  const { next, start, piece, hear, look, clock, sortIt, call } = rig();
  const one = await start();
  await piece(one, 1);
  await hear("before the restart");
  await piece(one, 2);
  const had = await next();
  clock.at += seenMs + 1;
  assert.equal((await piece(one, 3)).status, 202, "he can keep talking while Jarvis is away");
  assert.equal((await look()).thinks, false);
  clock.at += pieceBackMs;
  const again = await next();
  assert.equal(again.headers["talk-id"], had.headers["talk-id"]);
  await call("POST", `/think/pieces/${had.headers["talk-id"]}/heard`, { caller: "jarvis", payload: { text: "after it" } });
  assert.equal((await call("POST", `/think/pieces/${had.headers["talk-id"]}/heard`, { caller: "jarvis", payload: { text: "twice" } })).status, 200);
  assert.deepEqual((await look()).thought.pieces.slice(0, 2).map((each: { words: string }) => each.words), ["before the restart", "after it"]);
  clock.at += pieceLostMs + 1;
  assert.deepEqual((await look()).thought.pieces[2], { n: 3, state: "lost", words: "" });
  assert.equal((await next()).status, 204);
  assert.equal((await sortIt(one)).status, 202, "what was heard can still be sorted");
});

test("closing the page keeps what was heard for an hour: another page carries it on with its own key, and the first phone is told", async () => {
  const { call, start, piece, hear, look, clock, sortIt, thinking } = rig();
  const one = await start();
  await piece(one, 1);
  await hear("kept");
  assert.deepEqual((await call("POST", "/think", { payload: {} })).json(), thinkAlready);
  assert.equal((await look()).thought.live, true);
  clock.at += thinkLiveMs + 1;
  assert.equal((await look()).thought.live, false);
  assert.equal((await call("GET", "/status")).json().thinking, true, "so the page can say so when it's opened again");
  const other = await call("POST", "/think", { payload: { carryOn: one.id } });
  assert.equal(other.status, 200);
  const claim = other.json() as { id: string; key: string; next: number; seconds: number };
  assert.deepEqual([claim.id, claim.next, claim.seconds, claim.key === one.key], [one.id, 2, 20, false]);
  assert.deepEqual([(await piece(one, 2)).status, (await piece(one, 2)).json().error], [409, "That was carried on from another phone, so this one has stopped"]);
  assert.equal((await sortIt(one)).status, 409);
  assert.equal((await piece(claim, 2)).status, 202);
  for (const carryOn of ["ffffffffffffffff", 7, null]) assert.equal((await call("POST", "/think", { payload: { carryOn } })).status, 404);
  clock.at += thinkKeptMs;
  assert.notEqual(thinking.now(clock.at), null);
  clock.at += 1;
  assert.deepEqual([(await look()).thought, (await call("GET", "/status")).json().thinking], [null, undefined], "an hour after the last of it, it's forgotten");
  assert.match((await piece(claim, 3)).json().error, /forgotten after an hour/);
});

test("ten minutes is the most, with two more to answer him, whatever the phone sends", async () => {
  const { call, next, start, piece, hear, sortIt } = rig();
  const one = await start();
  for (let n = 1; n <= mostThinkSeconds / 25; n++) {
    assert.equal((await piece(one, n, seconds(25))).status, 202);
    await hear(`bit ${n}`);
  }
  const over = await piece(one, 25, seconds(2));
  assert.deepEqual([over.status, over.json().error], [413, "That's as much as one go takes: 10 minutes, and 2 more to answer him"]);
  await sortIt(one, { pieces: 24 });
  const ask = (await next()).json();
  assert.deepEqual([ask.seconds, ask.pieces.length, ask.pieces[23]], [600, 24, "bit 24"]);
  await call("POST", `/think/${one.id}/sorted`, { caller: "jarvis", payload: { version: ask.version, ...sorted("Which?") } });
  for (let n = 25; n < 25 + mostExtraSeconds / 20; n++) assert.equal((await piece(one, n)).status, 202, `piece ${n}`);
  assert.equal((await piece(one, 60, seconds(2))).status, 413);
});

test("an empty ramble has nothing to sort, and can be thrown away", async () => {
  const { call, start, piece, hear, look, sortIt } = rig();
  const one = await start();
  assert.deepEqual((await sortIt(one)).json(), { error: "Jarvis didn't hear any words, so there's nothing to sort" });
  await piece(one, 1);
  await hear("   ");
  assert.equal((await sortIt(one)).status, 409);
  assert.equal((await call("DELETE", `/think/${one.id}`, { caller: "jarvis" })).status, 403);
  assert.equal((await look()).held, true);
  assert.deepEqual((await call("DELETE", `/think/${one.id}`)).json(), { done: true });
  assert.equal((await look()).held, false);
  assert.equal((await call("DELETE", `/think/${one.id}`)).status, 404);
});

test("one thrown away while it waits to be sorted isn't handed to Jarvis, and the phone's told", async () => {
  const { call, next, start, piece, hear, sortIt } = rig();
  const one = await start();
  await piece(one, 1);
  await hear("words");
  const { id } = (await sortIt(one)).json();
  await call("DELETE", `/think/${one.id}`);
  assert.equal((await next()).status, 204);
  const view = (await call("GET", `/${id}`)).json();
  assert.deepEqual([view.state, view.text], ["failed", "That was thrown away before Jarvis got to it."]);
});

for (const [why, status, refusal] of [["guest", 409, thinkGuest], ["locked", 423, thinkLocked]] as const) {
  test(`${why === "guest" ? "guest mode" : "lockdown"} coming on halfway stops it there: no piece is taken or handed over, nothing's sorted or sent, and what was heard is still there after`, async () => {
    const { call, next, start, piece, hear, look, sortIt, state, clock } = rig();
    const one = await start();
    await piece(one, 1);
    await hear("private words");
    await piece(one, 2);
    state.shut = why;
    assert.equal((await next()).status, 204, "the piece already here isn't handed over");
    const refused = await piece(one, 3);
    assert.deepEqual([refused.status, refused.json()], [status, { ...refusal, shut: why }]);
    for (const reply of [await sortIt(one), await call("POST", "/think", { payload: {} }), await call("POST", `/think/${one.id}/send`, { key: one.key, payload: { version: 1 } }), await call("POST", `/think/${one.id}/sorted`, { caller: "jarvis", payload: { version: 1, ...sorted() } })]) assert.equal(reply.status, status);
    const during = await look();
    assert.deepEqual([during.shut, during.held], [why, true]);
    if (why === "guest") {
      assert.equal(JSON.stringify(during).includes("private"), false, "no guest reads what he was thinking");
      assert.equal((await call("GET", "/status")).json().thinking, undefined);
    }
    clock.at += seenMs + 1;
    await next();
    state.shut = null;
    assert.equal((await look()).thinks, true, "he still counts as able to, so it can carry on at once");
    await hear("the second piece");
    assert.deepEqual((await look()).thought.pieces.map((each: { words: string }) => each.words), ["private words", "the second piece"]);
    assert.equal((await sortIt(one)).status, 202);
    state.shut = why;
    assert.equal((await next()).status, 204, "and a sorting waits too");
    assert.equal(state.saved.length, 0);
  });
}

test("with note uploads off it's still sorted and read back, and sending says so", async () => {
  const { call, next, start, piece, hear, look, sortIt } = rig({ save: null });
  const one = await start();
  await piece(one, 1);
  await hear("words");
  await sortIt(one);
  const ask = (await next()).json();
  assert.equal(ask.canSend, false);
  await call("POST", `/think/${one.id}/sorted`, { caller: "jarvis", payload: { version: ask.version, ...sorted() } });
  assert.equal((await look()).canSend, false);
  const reply = await call("POST", `/think/${one.id}/send`, { key: one.key, payload: { version: ask.version } });
  assert.deepEqual([reply.status, reply.json()], [404, thinkUploadsOff]);
  assert.equal((await look()).held, true, "and it isn't thrown away");
});

test("an inbox that can't be written loses nothing, and two taps at once send one note", async () => {
  let failing = true;
  let release: (name: string) => void = () => {};
  const saved: string[] = [];
  const { call, next, start, piece, hear, look, sortIt } = rig({ save: async (note) => (failing ? Promise.reject(new Error("read-only")) : new Promise((resolve) => (saved.push(note.title), (release = resolve)))) });
  const one = await start();
  await piece(one, 1);
  await hear("words");
  await sortIt(one);
  const { version } = (await next()).json();
  await call("POST", `/think/${one.id}/sorted`, { caller: "jarvis", payload: { version, ...sorted() } });
  const tap = () => call("POST", `/think/${one.id}/send`, { key: one.key, payload: { version } });
  const broken = await tap();
  assert.deepEqual([broken.status, broken.json()], [500, thinkNotSaved]);
  assert.equal((await look()).held, true);
  failing = false;
  const going = tap();
  while (saved.length === 0) await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await tap()).json().error, "It's already on its way");
  release("2026-12-18-the-shed.md");
  assert.equal((await going).status, 200);
  assert.deepEqual(saved, ["The shed"]);
});

test("a Send it whose answer was lost, sent again, is answered as sent and kept once, and only for that same sorting from that same phone", async () => {
  const { call, next, start, piece, hear, look, sortIt, state } = rig();
  const one = await start();
  await piece(one, 1);
  await hear("words");
  await sortIt(one);
  const { version } = (await next()).json();
  await call("POST", `/think/${one.id}/sorted`, { caller: "jarvis", payload: { version, ...sorted() } });
  const tap = (key: string, of = version) => call("POST", `/think/${one.id}/send`, { key, payload: { version: of } });
  const first = await tap(one.key);
  assert.equal((await look()).held, false);
  const again = await tap(one.key);
  assert.deepEqual([again.status, again.json(), state.saved.length], [200, first.json(), 1]);
  assert.deepEqual([(await tap("f".repeat(32))).status, (await tap(one.key, version + 1)).status, state.saved.length], [404, 404, 1]);
});

test("the note really lands in the brain's inbox as a new file only Phil's account can read", async () => {
  const dir = await mkdtemp(join(tmpdir(), "thinking-"));
  try {
    const { call, next, start, piece, hear, sortIt } = rig({ save: (note) => saveNote(dir, note, new Date("2026-12-18T09:00:00Z")) });
    const one = await start();
    await piece(one, 1);
    await hear("words");
    await sortIt(one);
    const { version } = (await next()).json();
    await call("POST", `/think/${one.id}/sorted`, { caller: "jarvis", payload: { version, ...sorted() } });
    assert.equal((await call("POST", `/think/${one.id}/send`, { key: one.key, payload: { version } })).status, 200);
    assert.deepEqual(await readdir(dir), ["2026-12-18-the-shed.md"]);
    assert.match(await readFile(join(dir, "2026-12-18-the-shed.md"), "utf8"), /^# The shed \(2026-12-18\)\n/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("an older Jarvis never gets a piece, and the phone's told what to do; one who isn't running is said as that", async () => {
  const { call, next, start, piece, hear, look, clock, sortIt } = rig();
  assert.deepEqual([(await call("POST", "/think", { payload: {} })).status, (await call("POST", "/think", { payload: {} })).json().error], [503, notRunning]);
  await next(false);
  assert.deepEqual([(await call("POST", "/think", { payload: {} })).status, (await call("POST", "/think", { payload: {} })).json().error], [409, thinksOff]);
  assert.equal((await call("GET", "/status")).json().thinks, undefined, "so the button isn't there");
  const one = await start();
  assert.equal((await call("GET", "/status")).json().thinks, true);
  await piece(one, 1);
  assert.equal((await next(false)).status, 204);
  await hear("words");
  clock.at += seenMs + 1;
  assert.deepEqual([(await sortIt(one)).status, (await sortIt(one)).json().error], [503, notRunning]);
  await next(false);
  assert.equal((await sortIt(one)).json().error, thinksOff);
  await next();
  const { id } = (await sortIt(one)).json();
  assert.equal((await next(false)).status, 204);
  clock.at += pickUpMs + 1;
  assert.equal((await call("GET", `/${id}`)).json().state, "failed");
  await next();
  assert.equal((await sortIt(one)).status, 202, "and it can be tried again");
  assert.equal((await look()).held, true);
});

test("only Phil starts, adds, sorts, reads and throws away, and only Jarvis says what he heard or sorted", async () => {
  const { call, next, start, piece } = rig();
  const one = await start();
  for (const caller of ["jarvis", "wall", "none"] as const) {
    for (const [method, url] of [["GET", "/think"], ["POST", "/think"], ["POST", `/think/${one.id}/sort`], ["POST", `/think/${one.id}/send`], ["DELETE", `/think/${one.id}`]] as const) {
      const reply = await call(method, url, { caller, key: one.key, ...(method === "POST" ? { payload: {} } : {}) });
      assert.deepEqual([reply.status, reply.json()], [403, thinkFromPhil], `${caller} ${method} ${url}`);
    }
    const sound = await call("POST", `/think/${one.id}/pieces/1`, { caller, key: one.key, payload: second, type: "application/octet-stream" });
    assert.deepEqual([sound.status, sound.json()], [403, thinkFromPhil]);
  }
  await piece(one, 1);
  const got = await next();
  for (const caller of ["login", "wall"] as const) {
    for (const url of [`/think/pieces/${got.headers["talk-id"]}/heard`, `/think/pieces/${got.headers["talk-id"]}/unheard`, `/think/${one.id}/sorted`]) {
      const reply = await call("POST", url, { caller, payload: { version: 1, ...sorted() } });
      assert.deepEqual([reply.status, reply.json()], [403, thinkForJarvis], `${caller} ${url}`);
    }
  }
});

test("what doesn't fit is refused whole: a piece over 30 seconds, not sound or with no key, and a sorting over its sizes", async () => {
  const { call, start, piece, look } = rig();
  const one = await start();
  assert.equal((await piece(one, 1, Buffer.alloc(mostTalkBytes + 2))).status, 413);
  assert.equal((await piece(one, 1, Buffer.alloc(1000))).status, 400);
  assert.equal((await piece(one, 1, Buffer.alloc(32_001))).status, 400);
  assert.equal((await piece(one, 0)).status, 415);
  assert.equal((await piece(one, 81)).status, 413);
  assert.deepEqual((await call("POST", `/think/${one.id}/pieces/1`, { payload: second, type: "application/octet-stream" })).json(), thinkKeyWanted);
  assert.equal((await look()).thought.pieces.length, 0);
  assert.equal((await call("POST", `/think/${one.id}/sorted`, { caller: "jarvis", payload: { version: 1, ...sorted(), text: "x".repeat(20_000) } })).json().error, thinkShape.error);
  for (const bad of [{ version: 0 }, { version: 1.5 }, { question: "" }, { question: "q".repeat(401) }, { question: undefined }, { headlines: "" }, { title: "t".repeat(81) }, { title: `${"t".repeat(80)}\u{1f996}` }, { text: 7 }]) assert.equal(readSorted({ version: 1, ...sorted(), ...bad }), null, JSON.stringify(bad));
  assert.deepEqual(readSorted({ version: 2, ...sorted(), title: "A\u0007 title", text: "# A\u0000\r\nline" })?.sorted, { question: null, headlines: sorted().headlines, title: "A  title", text: "# A \nline\n" });
});

test("what he said is on the list of what the hub knows about him, and forgetting it there forgets it", async () => {
  const { start, piece, hear, look, thinking, clock } = rig();
  const store = thinkingStore(thinking);
  assert.deepEqual(await store.count(new Date(clock.at)), { items: 0, unit: "pieces", bytes: null, oldest: null });
  const one = await start();
  await piece(one, 1);
  await hear("words");
  assert.deepEqual(await store.count(new Date(clock.at)), { items: 1, unit: "pieces", bytes: null, oldest: "2026-12-18T09:00:00.000Z" });
  assert.equal(await store.forget?.(new Date(clock.at)), "forgot");
  assert.equal((await look()).held, false);
  assert.equal(await store.forget?.(new Date(clock.at)), "forgot");
});

test("the log has ids, sizes and counts, never a word he said", async () => {
  const lines: string[] = [];
  const { call, next, start, piece, hear, sortIt } = rig({ lines });
  const one = await start();
  await piece(one, 1);
  await hear("pineapple");
  await sortIt(one);
  const { version } = (await next()).json();
  await call("POST", `/think/${one.id}/sorted`, { caller: "jarvis", payload: { version, ...sorted("Pineapple when?") } });
  await call("DELETE", `/think/${one.id}`);
  assert.equal(lines.some((line) => /pineapple|shed/i.test(line)), false);
  assert.ok(lines.some((line) => line.includes("thinking out loud has started")));
});
