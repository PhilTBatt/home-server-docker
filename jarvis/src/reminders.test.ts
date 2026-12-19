import assert from "node:assert/strict";
import { test } from "node:test";
import { remindersUnreachableNote, answeredSay, bareReminderWords, dueOf, hubReminders, reminderAnswerIn, reminderSkippedSay, reminderStoppedSay, sentAnswer, reminderSay, remindersBackNote, remindersOldHubNote, watchReminders, type DueReply } from "./reminders.js";

const due = (id: string, text: string, extra: Record<string, unknown> = {}) => ({ id, text, at: "2026-11-27T10:00:00.000Z", late: false, urgent: false, ...extra });

test("the due list is read strictly, its text tidied and capped, and an empty one dropped", () => {
  assert.deepEqual(dueOf({ seq: 4, due: [due("a1", " Take\\nthe   bins out "), due("b2", "Call back", { late: true, urgent: true }), due("c3", "  ")] }), { seq: 4, due: [{ id: "a1", text: "Take\\nthe bins out", at: "2026-11-27T10:00:00.000Z", late: false, urgent: false }, { id: "b2", text: "Call back", at: "2026-11-27T10:00:00.000Z", late: true, urgent: true }] });
  assert.equal(dueOf({ seq: 1, due: [due("a", "x".repeat(300))] })?.due[0].text.length, 200);
  for (const fields of [{}, { seq: -1, due: [] }, { seq: 1 }, { seq: 1, due: [due("bad id!", "x")] }, { seq: 1, due: [due("a", "x", { at: "soon" })] }, { seq: 1, due: ["x"] }]) assert.equal(dueOf(fields), null, JSON.stringify(fields));
});

test("watching asks after the last seq, skips what was due long before he started, and keeps nudging while something's waiting", async () => {
  const asked: number[] = [];
  const stop = new AbortController();
  const replies: DueReply[] = [
    { status: 200, fields: { seq: 3, due: [due("old", "Old one", { at: "2026-11-27T09:00:00.000Z" }), due("new", "Fresh one", { at: "2026-11-27T09:59:30.000Z" })] } },
    { status: 200, fields: { seq: 5, due: [due("next", "Next one")] } },
  ];
  const news = watchReminders({
    ask: async (after) => {
      asked.push(after);
      const reply = replies.shift();
      if (reply === undefined) {
        stop.abort();
        throw new Error("done");
      }
      return reply;
    },
    signal: stop.signal,
    pollMs: 4,
    nudgeMs: 2,
    wait: async () => {},
    now: () => Date.parse("2026-11-27T10:00:00.000Z"),
  });
  const seen: string[] = [];
  for await (const event of news.events) {
    seen.push(event.kind);
    if (seen.length === 1) assert.deepEqual(news.take().map((one) => one.id), ["new"]);
  }
  assert.deepEqual(asked, [0, 3, 5]);
  assert.equal(seen[0], "reminders");
  assert.ok(seen.filter((kind) => kind === "reminders").length >= 3, seen.join(","));
  assert.deepEqual(news.take().map((one) => one.id), ["next"]);
});

test("the hub being old or unreachable is noted once, and its coming back is noted, but its reminders only being switched off isn't", async () => {
  const stop = new AbortController();
  const off: DueReply = { status: 404, fields: { error: "Reminders are switched off: they need NTFY_TOPIC in api/.env" } };
  const on: DueReply = { status: 200, fields: { seq: 0, due: [] } };
  const replies: Array<DueReply | Error> = [off, off, on, off, { status: 404, fields: { error: "Not Found" } }, new Error("connect refused"), on, new Error("connect refused"), off, off];
  const news = watchReminders({
    ask: async () => {
      const next = replies.shift();
      if (next === undefined) {
        stop.abort();
        throw new Error("done");
      }
      if (next instanceof Error) throw next;
      return next;
    },
    signal: stop.signal,
    pollMs: 2,
    nudgeMs: 2,
    wait: async () => {},
  });
  const lines: string[] = [];
  for await (const event of news.events) if (event.kind === "reminders note") lines.push(event.line);
  assert.deepEqual(lines, [remindersOldHubNote, "reminders: couldn't ask the hub (connect refused), so trying again every 10 seconds", remindersBackNote, "reminders: couldn't ask the hub (connect refused), so trying again every 10 seconds", remindersBackNote]);
});

test("what he says for one reminder or several ends each with a full stop, and says sorry for a late one", () => {
  assert.equal(reminderSay([{ id: "a", text: "Take the bins out", at: "", late: false, urgent: false }]), "Reminder: Take the bins out.");
  assert.equal(reminderSay([{ id: "a", text: "Stretch!", at: "", late: false, urgent: false }, { id: "b", text: "Water the plants", at: "", late: true, urgent: false }]), "Reminders: Stretch! Water the plants. This was due earlier, and I couldn't say it then.");
});

test("snooze, done and cancel are read from what he says straight after, with the minutes in digits or words", () => {
  const cases: Array<[string, unknown]> = [
    ["Snooze.", { kind: "snooze", minutes: 10 }],
    ["Snooze it for 20 minutes.", { kind: "snooze", minutes: 20 }],
    ["snooze five minutes", { kind: "snooze", minutes: 5 }],
    ["Remind me again in half an hour", { kind: "snooze", minutes: 30 }],
    ["Snooze for an hour please", { kind: "snooze", minutes: 60 }],
    ["snooze 2 hours", { kind: "snooze", minutes: 120 }],
    ["Thanks, done.", { kind: "done" }],
    ["I've done it", { kind: "done" }],
    ["Cancel that reminder.", { kind: "cancel" }],
    ["Stop reminding me", { kind: "stop" }],
    ["Stop reminding me about that.", { kind: "stop" }],
    ["Cancel it for good", { kind: "stop" }],
    ["Cancel it.", { kind: "cancel" }],
    ["Forget it", { kind: "cancel" }],
  ];
  for (const [said, expected] of cases) assert.deepEqual(reminderAnswerIn(said), expected, said);
  for (const said of ["Snooze for 5 hours", "snooze 0 minutes", "What's the weather?", "done with the dishes, what next?", "cancel my subscription"]) assert.equal(reminderAnswerIn(said), null, said);
});

test("the answer goes to the hub as snooze, done or a delete for that reminder, with the token, and a refusal is an error", async () => {
  const asked: Array<[string, string, string | null, string | null]> = [];
  const replies = [204, 200, 200, 404];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    asked.push([init.method ?? "GET", url, init.body === undefined ? null : String(init.body), new Headers(init.headers).get("authorization")]);
    const status = replies.shift() ?? 500;
    return new Response(status === 204 ? null : JSON.stringify(status === 404 ? { error: "No such reminder" } : { ok: true }), { status });
  }) as typeof fetch;
  try {
    const hub = hubReminders("a-token", "http://hub");
    const signal = new AbortController().signal;
    await hub.answer("a1", { kind: "cancel" }, signal);
    await hub.answer("a1", { kind: "snooze", minutes: 15 }, signal);
    await hub.answer("a1", { kind: "done" }, signal);
    await assert.rejects(hub.answer("a1", { kind: "done" }, signal), { message: "the hub said: No such reminder" });
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.deepEqual(asked.slice(0, 3), [["DELETE", "http://hub/reminders/a1", null, "Bearer a-token"], ["POST", "http://hub/reminders/a1/snooze", '{"minutes":15}', "Bearer a-token"], ["POST", "http://hub/reminders/a1/done", "{}", "Bearer a-token"]]);
  assert.equal(answeredSay({ kind: "snooze", minutes: 1 }), "Snoozed for 1 minute.");
  assert.equal(answeredSay({ kind: "snooze", minutes: 60 }), "Snoozed for an hour.");
  assert.equal(answeredSay({ kind: "snooze", minutes: 120 }), "Snoozed for 2 hours.");
  assert.equal(answeredSay({ kind: "done" }), "Marked as done, sir.");
});

test("the bare words are the ones that stop counting once he's said something else, and the rest keep their five minutes", () => {
  for (const said of ["Cancel.", "cancel it", "Cancel that.", "Forget it.", "Got it", "Okay, cancel that"]) assert.equal(bareReminderWords(said), true, said);
  for (const said of ["Done.", "Snooze", "Cancel that reminder.", "Cancel the reminder", "Stop reminding me", "I've done it", "cancel my subscription"]) assert.equal(bareReminderWords(said), false, said);
});

test("cancel on one that repeats is sent as done, so the hub keeps its next time, and only stop reminding me deletes it", async () => {
  assert.deepEqual(sentAnswer({ kind: "cancel" }, true), { kind: "done" });
  assert.deepEqual(sentAnswer({ kind: "cancel" }, false), { kind: "cancel" });
  assert.deepEqual(sentAnswer({ kind: "stop" }, true), { kind: "stop" });
  assert.deepEqual(sentAnswer({ kind: "snooze", minutes: 5 }, true), { kind: "snooze", minutes: 5 });
  assert.equal(answeredSay({ kind: "cancel" }, true), reminderSkippedSay);
  assert.equal(answeredSay({ kind: "stop" }, true), reminderStoppedSay);
  assert.equal(answeredSay({ kind: "cancel" }), "Cancelled.");
  assert.equal(answeredSay({ kind: "stop" }), "Cancelled.");
  assert.equal(answeredSay({ kind: "done" }, true), "Marked as done, sir.");
  assert.deepEqual(dueOf({ seq: 1, due: [{ id: "a", text: "Bins", at: "2026-12-18T08:00:00.000Z", late: false, urgent: false, repeats: true }, { id: "b", text: "Post", at: "2026-12-18T08:00:00.000Z", late: false, urgent: false, repeats: "yes" }] })?.due.map((one) => one.repeats), [true, undefined]);
});

test("switched off at the hub, the hub starting again says nothing either; once it's on, a hub that can't be asked is said", async () => {
  const control = new AbortController();
  const off = { status: 404, fields: { error: "Reminders are switched off" } };
  const replies = [off, new TypeError("fetch failed"), new TypeError("fetch failed"), off, { status: 200, fields: { seq: 1, due: [] } }, new TypeError("fetch failed")];
  const seen: string[] = [];
  const news = watchReminders({ ask: async () => { const next = replies.shift(); if (next === undefined) { control.abort(); throw new Error("done"); } if (next instanceof Error) throw next; return next; }, signal: control.signal, wait: async () => {} });
  for await (const event of news.events) seen.push(event.kind === "reminders note" ? event.line : event.kind);
  assert.deepEqual(seen, [remindersUnreachableNote("fetch failed")]);
});
