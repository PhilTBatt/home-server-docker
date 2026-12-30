import { failed, hubErrorWhy, hubSilentWhy, hubToolsOffWhy } from "./manner.js";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { buildDoes, buildFailedSay, buildNextWords, buildWordIn, lastSaid, mostWords, nextSaid, notSeenSay, offWords, onBuildWord, readBuildList, waitingSaid, waitingWords, wentWords, whenSaid } from "./build-list.js";

const now = new Date("2026-12-18T15:00:00Z");
const patches = { seenAt: "2026-12-18T14:00:00Z", next: 519, waiting: [{ name: "heating-first", patches: 2, why: "clashes" }, { name: "lights", patches: 1, why: "ready" }], went: [{ name: "review-highs", first: 506, last: 515, at: "2026-12-17T13:30:00Z" }], trouble: null, asked: [{ on: "2026-12-18", words: "a light for the desk" }] };
const seen = (over: Record<string, unknown> = {}, next: unknown = null) => {
  const read = readBuildList({ next, patches: { ...patches, ...over } });
  assert.ok(read !== null);
  return read;
};

test("his own words for what's waiting, what went in, what's next, adding and taking off, alone or at the end of something", () => {
  for (const words of waitingWords) assert.deepEqual(buildWordIn(`Hey Jarvis, ${words}?`), { kind: "waiting" }, words);
  for (const words of wentWords) assert.deepEqual(buildWordIn(`${words}?`), { kind: "went" }, words);
  for (const words of buildNextWords) assert.deepEqual(buildWordIn(`${words}`), { kind: "next" }, words);
  for (const words of offWords) assert.deepEqual(buildWordIn(`Okay, ${words} please.`), { kind: "off" }, words);
  assert.deepEqual(buildWordIn("Jarvis, can you add HTTPS for the Deck to the build list please?"), { kind: "add", words: "HTTPS for the Deck" }, "as he said it, capitals and all");
  assert.deepEqual(buildWordIn("That was good. Put a light for the desk on my build list."), { kind: "add", words: "a light for the desk" });
  for (const not of ["add milk to the shopping list", "add to the build list", "add it to the build list", "Add that to the build list.", "what's next", "build a list", "I added a light to the build list yesterday", "the build list is long"]) assert.equal(buildWordIn(not), null, not);
});

test("what's waiting is said by name with why each is waiting, as of the last time the script ran", () => {
  assert.equal(waitingSaid(seen(), now), "2 batches are waiting: heating first, 2 patches, clashing, so it needs a chat; lights, one patch, ready.");
  assert.equal(waitingSaid(seen({ waiting: [patches.waiting[1]], trouble: { result: "tests failed", at: "2026-12-18T14:00:00Z" } }), now), "One batch is waiting: lights, one patch, ready. The last run stopped because a test failed.");
  assert.match(waitingSaid(seen({ trouble: { result: "download failed", at: "2026-12-18T14:00:00Z" } }), now), / The last run stopped because a download failed\.$/);
  assert.equal(waitingSaid(seen({ waiting: [] }), now), "Nothing was waiting when you last ran the script, today. The last in was patches 506 to 515, review highs, yesterday.");
  assert.equal(waitingSaid(seen({ seenAt: null, waiting: [] }), now), notSeenSay);
  assert.match(waitingSaid(seen({ waiting: Array.from({ length: 5 }, () => patches.waiting[1]) }), now), /^5 batches are waiting: .*; and 2 more\.$/);
  assert.match(waitingSaid(seen({ waiting: [{ name: "x", patches: 1, why: "a new reason" }] }), now), /x, one patch, waiting\.$/, "a reason he doesn't know isn't read out");
});

test("what went in last, and when, the way he'd say it", () => {
  assert.equal(lastSaid(seen({ went: [] }), now), "Nothing's gone in through the patch script yet.");
  assert.equal(lastSaid(seen({ went: [{ name: null, first: 505, last: 505, at: "2026-12-18T01:22:00Z" }] }), now), "The last in was patch 505 today.");
  assert.deepEqual([whenSaid("2026-12-18T00:30:00Z", now), whenSaid("2026-12-17T23:30:00Z", now), whenSaid("2026-12-14T12:00:00Z", now), whenSaid("2026-12-01T12:00:00Z", now), whenSaid("rubbish", now)], ["today", "yesterday", "on Monday", "on 1 December", ""]);
});

test("what's next is the plan's, then what's waiting, then what he's asked for", () => {
  assert.equal(nextSaid(seen({ waiting: [patches.waiting[1]] }, { title: "The circuit kit" }), now), "Next on the plan is The circuit kit. One batch is waiting: lights, one patch, ready. You've asked for a light for the desk.");
  assert.equal(nextSaid(seen({ waiting: [], asked: [] }), now), "There's nothing on the build list.");
  assert.match(nextSaid(seen({ waiting: [], asked: Array.from({ length: 5 }, (_one, at) => ({ on: "x", words: `thing ${at}` })) }), now), /^You've asked for thing 0; thing 1; thing 2; and 2 more\.$/);
  assert.equal(readBuildList({}), null);
  assert.deepEqual(readBuildList({ patches: { waiting: "x", went: [{ first: "1" }], asked: [null], trouble: 5 } }), { seenAt: null, waiting: [], went: [], trouble: null, asked: [], next: null, planFailed: false });
  const unread = readBuildList({ state: "failed", why: "unreadable", next: null, patches });
  assert.ok(unread !== null);
  assert.equal(waitingSaid(unread, now), waitingSaid(seen(), now), "the patches are still said when the plan can't be read");
  assert.match(nextSaid(unread, now), /^I couldn't read the plan in your notes\. 2 batches are waiting/);
});

type Reply = { status: number; body: unknown };

async function withHub(replies: Record<string, Reply>, use: (url: string, calls: string[]) => Promise<void>): Promise<void> {
  const calls: string[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (part) => (body += part));
    request.on("end", () => {
      calls.push(`${request.method} ${request.url} ${request.headers.authorization} ${body}`.trim());
      const reply = replies[`${request.method} ${request.url}`] ?? { status: 500, body: { error: "not expected" } };
      response.writeHead(reply.status, { "content-type": "application/json" }).end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls);
  } finally {
    server.close();
  }
}

test("adding goes to the hub with his own token and says what went on, and that it's on already or full", async () => {
  const signal = new AbortController().signal;
  await withHub({ "POST /roadmap/asked": { status: 201, body: { added: true } }, "DELETE /roadmap/asked/last": { status: 200, body: { removed: { on: "2026-12-18", words: "a light" } } }, "GET /roadmap": { status: 200, body: { next: null, patches } } }, async (url, calls) => {
    assert.deepEqual(await onBuildWord("his-token", { kind: "add", words: "a light" }, signal, now, url), { say: "On the build list: a light." });
    assert.deepEqual(calls, ['POST /roadmap/asked Bearer his-token {"words":"a light"}']);
    assert.deepEqual(await onBuildWord("his-token", { kind: "off" }, signal, now, url), { say: "Off the build list: a light." });
    assert.match((await onBuildWord("his-token", { kind: "waiting" }, signal, now, url)).say, /^2 batches are waiting/);
    assert.match((await onBuildWord("his-token", { kind: "went" }, signal, now, url)).say, /506 to 515/);
    assert.match((await onBuildWord("his-token", { kind: "next" }, signal, now, url)).say, /asked for a light for the desk/);
    calls.length = 0;
    assert.match((await onBuildWord("his-token", { kind: "add", words: "x".repeat(mostWords + 1) }, signal, now, url)).say, /too long/);
    assert.deepEqual(calls, [], "too long is never sent");
  });
  await withHub({ "POST /roadmap/asked": { status: 200, body: { added: false } }, "DELETE /roadmap/asked/last": { status: 404, body: { error: "Nothing has been asked for, so there's nothing to take off" } }, "GET /roadmap": { status: 403, body: { error: "The build list isn't shown in guest mode" } } }, async (url) => {
    assert.equal((await onBuildWord("t", { kind: "add", words: "a light" }, signal, now, url)).say, "That's on the build list already.");
    assert.equal((await onBuildWord("t", { kind: "off" }, signal, now, url)).say, "There's nothing on it that you've asked for.");
    assert.deepEqual(await onBuildWord("t", { kind: "waiting" }, signal, now, url), { say: failed(buildFailedSay, hubErrorWhy), note: "the hub said: The build list isn't shown in guest mode" });
  });
  await withHub({ "POST /roadmap/asked": { status: 409, body: { error: "full" } } }, async (url) => assert.equal((await onBuildWord("t", { kind: "add", words: "a light" }, signal, now, url)).say, "The build list is full. Give what's on it to a chat first."));
  assert.equal((await onBuildWord("t", { kind: "waiting" }, signal, now, "http://127.0.0.1:9")).say, failed(buildFailedSay, hubSilentWhy));
  assert.equal((await onBuildWord(null, { kind: "waiting" }, signal, now)).say, failed(buildFailedSay, hubToolsOffWhy));
});

test("the phone's question says exactly what would go on the list, since a misheard one would", () => {
  assert.equal(buildDoes({ kind: "add", words: "a light for the desk" }), 'put "a light for the desk" on the build list');
  for (const kind of ["waiting", "went", "next", "off"] as const) assert.ok(buildDoes({ kind }).length > 10);
});

test("yesterday is the London day before when the clocks change", () => {
  assert.equal(whenSaid("2026-10-24T12:00:00Z", new Date("2026-10-25T23:30:00Z")), "yesterday");
  assert.equal(whenSaid("2027-03-28T12:00:00Z", new Date("2027-03-28T23:30:00Z")), "yesterday");
});
