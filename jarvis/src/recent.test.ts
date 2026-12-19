import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { cutTo, recentAnswerMost, recentOf, recentSaidMost, recentToHub, recentWaitingMost, tellRecent, type RecentSaid } from "./recent.js";

const at = new Date("2026-12-19T14:00:00.000Z");
const signal = new AbortController().signal;
const milk: RecentSaid = { at: at.toISOString(), where: "phone", said: "add milk", answer: "Milk's on the list.", missing: null };

test("what goes to Recent is his words on one line and the answer, each cut whole characters short of the hub's limits", () => {
  assert.deepEqual(recentOf(at, "room", "  add\n milk  ", "Milk's on the list.", null), { ...milk, where: "room" });
  assert.deepEqual(recentOf(at, "phone", "add milk", "Two from the bank.", "outside"), { ...milk, answer: null, missing: "outside" }, "an answer from outside words never goes");
  assert.deepEqual(recentOf(at, "phone", "add milk", null, "failed"), { ...milk, answer: null, missing: "failed" });
  assert.equal(recentOf(at, "phone", "   ", "Hello.", null), null);
  assert.equal(recentOf(at, "phone", "add milk", "  ", null), null);
  const long = recentOf(at, "typed", "\u{1F95B}".repeat(recentSaidMost + 5), "\u{1F95B}".repeat(recentAnswerMost + 5), null);
  assert.deepEqual([[...(long?.said ?? "")].length, [...(long?.answer ?? "")].length, long?.answer?.endsWith("\u{1F95B}\u2026")], [recentSaidMost, recentAnswerMost, true], "no emoji is halved");
  assert.equal(cutTo("short", 10), "short");
});

test("Recent goes to the hub with his own token, one at a time and in order, and a hub that refuses is noted once, without his words", async () => {
  const calls: string[] = [];
  let status = 201;
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (part) => (body += part));
    request.on("end", () => {
      calls.push(`${request.method} ${request.url} ${request.headers.authorization} ${body}`);
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(status === 201 ? { id: "0a1b2c3d", dropped: 0 } : { error: "The hub's in guest mode, so nothing goes on Recent" }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    await recentToHub("his-token", url)(milk, signal);
    assert.deepEqual(calls, [`POST /recent Bearer his-token ${JSON.stringify(milk)}`]);
    status = 403;
    await assert.rejects(recentToHub("his-token", url)(milk, signal), /the hub said: The hub's in guest mode/);
  } finally {
    server.close();
  }
  const sent: string[] = [];
  const notes: string[] = [];
  let refuse = false;
  let finished = 0;
  let release: () => void = () => {};
  const teller = tellRecent({
    send: async (said) => {
      await new Promise<void>((resolve) => (release = resolve));
      finished++;
      if (refuse) throw new Error("the hub said: The hub is locked down");
      sent.push(said.said);
    },
    note: (line) => void notes.push(line),
  });
  const until = async (count: number) => {
    for (let round = 0; round < 500 && finished < count; round++) {
      release();
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(finished, count);
  };
  for (const said of ["one", "two", "three"]) teller.tell({ ...milk, said });
  await until(3);
  assert.deepEqual(sent, ["one", "two", "three"]);
  refuse = true;
  teller.tell({ ...milk, said: "add secret things" });
  teller.tell({ ...milk, said: "add more secret things" });
  await until(5);
  assert.deepEqual(notes, ["couldn't put what you said on the phone's Recent: the hub said: The hub is locked down"]);
  assert.doesNotMatch(notes.join(" "), /secret/);
  refuse = false;
  for (let one = 0; one < recentWaitingMost + 3; one++) teller.tell({ ...milk, said: `queued ${one}` });
  await until(5 + recentWaitingMost + 1);
  for (let round = 0; round < 20; round++) {
    release();
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(sent.length, 3 + recentWaitingMost + 1, "a hub that's slow keeps the newest few waiting, not all of them");
  assert.deepEqual([sent[3], sent.at(-1)], ["queued 0", `queued ${recentWaitingMost + 2}`]);
  teller.close();
  teller.tell(milk);
  release();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sent.length, 3 + recentWaitingMost + 1);
});
