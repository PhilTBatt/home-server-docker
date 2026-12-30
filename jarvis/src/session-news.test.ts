import assert from "node:assert/strict";
import { test } from "node:test";
import { sessionsUnreachableNote, changesOf, sessionSay, sessionsBackNote, watchSessions, type ChangesReply } from "./session-news.js";

const change = (name: string, state: string, was: string | null = "working") => ({ name, state, was, at: "2026-11-27T10:00:00.000Z" });

test("session changes are read strictly: a plain name, a known state and what it was, and a real time", () => {
  assert.deepEqual(changesOf({ seq: 3, changes: [change("docker", "waiting"), change("brain", "stopped", null)] }), { seq: 3, changes: [{ name: "docker", state: "waiting", was: "working", at: "2026-11-27T10:00:00.000Z" }, { name: "brain", state: "stopped", was: null, at: "2026-11-27T10:00:00.000Z" }] });
  for (const fields of [{}, { seq: -1, changes: [] }, { seq: 1, changes: [change("Docker!", "waiting")] }, { seq: 1, changes: [change("docker", "asleep")] }, { seq: 1, changes: [change("docker", "waiting", "gone")] }, { seq: 1, changes: [{ ...change("docker", "waiting"), at: "soon" }] }]) assert.equal(changesOf(fields), null, JSON.stringify(fields));
});

test("watching skips what had already happened when he started, keeps waiting and stopped changes after that, and notes the hub being off and back", async () => {
  const stop = new AbortController();
  const asked: number[] = [];
  const replies: ChangesReply[] = [
    { status: 200, fields: { seq: 4, changes: [change("docker", "waiting")] } },
    { status: 200, fields: { seq: 6, changes: [change("docker", "working", "waiting"), change("brain", "waiting")] } },
    { status: 404, fields: { error: "The session manager is switched off" } },
    { status: 200, fields: { seq: 6, changes: [] } },
  ];
  const news = watchSessions({
    ask: async (after) => {
      asked.push(after);
      const next = replies.shift();
      if (next === undefined) {
        stop.abort();
        throw new Error("done");
      }
      return next;
    },
    signal: stop.signal,
    pollMs: 2,
    nudgeMs: 2,
    wait: async () => {},
  });
  const seen: string[] = [];
  let taken: string[] = [];
  for await (const event of news.events) {
    seen.push(event.kind === "sessions" ? "sessions" : event.line);
    if (event.kind === "sessions" && taken.length === 0) taken = news.take().map((one) => `${one.name} ${one.state}`);
  }
  assert.deepEqual(asked, [0, 4, 6, 0, 6]);
  assert.deepEqual(taken, ["brain waiting"]);
  assert.deepEqual(seen.filter((line) => line !== "sessions"), []);
});

test("what he says names each session once, by its latest change", () => {
  assert.equal(sessionSay([change("docker", "waiting") as never, change("brain", "stopped") as never, change("docker", "stopped") as never]), "The docker session has stopped. The brain session has stopped.");
  assert.equal(sessionSay([change("docker", "waiting") as never]), "The docker session is waiting on you.");
});

test("switched off at the hub, the hub starting again says nothing either; once it's on, a hub that can't be asked is said", async () => {
  const control = new AbortController();
  const off = { status: 404, fields: { error: "Sessions are switched off" } };
  const replies = [off, new TypeError("fetch failed"), new TypeError("fetch failed"), off, { status: 200, fields: { seq: 1, changes: [] } }, new TypeError("fetch failed")];
  const seen: string[] = [];
  const news = watchSessions({ ask: async () => { const next = replies.shift(); if (next === undefined) { control.abort(); throw new Error("done"); } if (next instanceof Error) throw next; return next; }, signal: control.signal, wait: async () => {} });
  for await (const event of news.events) seen.push(event.kind === "sessions note" ? event.line : event.kind);
  assert.deepEqual(seen, [sessionsUnreachableNote("fetch failed")]);
});

test("a session that's gone back to work before its news was taken isn't said to be waiting, in one answer or across two", async () => {
  const stop = new AbortController();
  const first = { status: 200, fields: { seq: 1, changes: [] } };
  const replies: ChangesReply[] = [
    first,
    { status: 200, fields: { seq: 3, changes: [change("docker", "waiting"), change("brain", "waiting")] } },
    { status: 200, fields: { seq: 5, changes: [change("docker", "working", "waiting"), change("lab", "waiting"), change("lab", "working", "waiting")] } },
  ];
  const news = watchSessions({
    ask: async () => {
      const next = replies.shift();
      if (next === undefined) {
        stop.abort();
        throw new Error("done");
      }
      return next;
    },
    signal: stop.signal,
    pollMs: 2,
    nudgeMs: 2,
    wait: async () => {},
  });
  for await (const _ of news.events);
  assert.deepEqual(news.take().map((one) => `${one.name} ${one.state}`), ["brain waiting"]);
});
