import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { changesToHub, fileJournal, putBackThrough, tellChanges } from "./changes-told.js";
import type { ChangeView, Done } from "./journal.js";

const now = new Date("2026-12-18T15:00:00Z");
const done: Done = { at: "14:59", ms: now.getTime() - 60_000, by: "code", what: "did something", undo: { kind: "none", why: "no reason" } };
const view: ChangeView = { id: "0a1b2c3d", at: "2026-12-18T14:59:00.000Z", what: "did something", way: "none", why: "no reason" };
const signal = new AbortController().signal;

async function withHub(reply: (line: string) => { status: number; body: unknown }, use: (url: string, calls: string[]) => Promise<void>): Promise<void> {
  const calls: string[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (part) => (body += part));
    request.on("end", () => {
      const line = `${request.method} ${request.url} ${body}`.trim();
      calls.push(line);
      assert.equal(request.headers.authorization, "Bearer his-token");
      const said = reply(line);
      response.writeHead(said.status, { "content-type": "application/json" }).end(JSON.stringify(said.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls);
  } finally {
    server.close();
  }
}

test("what he changed is kept in a file only he can read, written whole and in order, a broken one is an empty list, and one that can't be read is none at all", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "journal-")), "journal.json");
  const store = fileJournal(path);
  assert.equal(await store.load(now), null);
  await Promise.all([store.save([done]), store.save([done, { ...done, what: "second" }])]);
  assert.deepEqual((await store.load(now))?.map((one) => one.what), ["did something", "second"]);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  await writeFile(path, "{ broken");
  assert.deepEqual(await store.load(now), []);
  const nowhere = fileJournal("/nowhere/at/all/journal.json");
  await assert.rejects(nowhere.save([done]));
  await assert.rejects(nowhere.save([done]), "one failed save doesn't stop the next being tried");
  assert.ok((await readFile(path, "utf8")).startsWith("{ broken"));
});

test("the hub is told his changes with his own token, the newest list when two come at once, and again by itself so a restarted hub has them", async () => {
  await withHub(() => ({ status: 200, body: { done: true } }), async (url, calls) => {
    await changesToHub("his-token", url)([view], signal);
    assert.deepEqual(calls, [`PUT /changes ${JSON.stringify({ changes: [view] })}`]);
  });
  const sent: number[] = [];
  const notes: string[] = [];
  let failing = false;
  const teller = tellChanges({ send: async (changes) => (failing ? Promise.reject(new Error("the hub said: no")) : void sent.push(changes.length)), note: (line) => void notes.push(line), everyMs: 5 });
  teller.tell(() => [view]);
  teller.tell(() => []);
  const list = [view, view];
  teller.tell(() => list);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(sent.slice(0, 2), [1, 2], "the one in the middle was out of date before it could go");
  assert.ok(sent.length > 2 && sent.every((one, at) => at === 0 || one === 2), "and again every so often");
  list.pop();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(sent.at(-1), 1, "worked out afresh each time, so one that's too old to put back goes by itself");
  failing = true;
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(notes, ["couldn't tell the hub what I changed, for the phone's list: the hub said: no"], "said once");
  teller.close();
  const before = sent.length;
  failing = false;
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(sent.length, before, "nothing after he closes");
});

test("putting back runs each step through the hub in turn, stops at the first the hub refuses, counts one that has gone already as done, and goes nowhere his code doesn't put things back through", async () => {
  await withHub((line) => (line.startsWith("DELETE /lists/shopping/items/b") ? { status: 404, body: { error: "Nothing on the list with that id" } } : line.startsWith("DELETE /lists/food") ? { status: 404, body: { error: "Lists (LISTS) are switched off" } } : line.includes("other") ? { status: 409, body: { error: "no" } } : { status: 200, body: {} }), async (url, calls) => {
    const back = putBackThrough("his-token", url);
    assert.equal(await back([{ method: "DELETE", path: "/lists/shopping/items/a" }, { method: "POST", path: "/lists/shopping/items", body: { text: "milk" } }], signal), null);
    assert.deepEqual(calls, ["DELETE /lists/shopping/items/a", 'POST /lists/shopping/items {"text":"milk"}']);
    assert.equal(await back([{ method: "DELETE", path: "/lists/shopping/items/b" }, { method: "DELETE", path: "/lists/shopping/items/c" }], signal), null);
    assert.deepEqual(calls.slice(2), ["DELETE /lists/shopping/items/b", "DELETE /lists/shopping/items/c"], "a line he took off himself doesn't keep the rest from going back");
    assert.equal(await back([{ method: "DELETE", path: "/lists/food/items/a" }, { method: "DELETE", path: "/lists/shopping/items/c" }], signal), "the hub said: Lists (LISTS) are switched off");
    assert.equal(await back([{ method: "POST", path: "/wall/other" }, { method: "DELETE", path: "/lists/shopping/items/c" }], signal), "the hub said: no");
    assert.equal(calls.length, 6);
    assert.equal(await back([{ method: "DELETE", path: "/reminders/1" }], signal), "that change wasn't kept in a way I can put back");
    for (const path of ["/lists/%2e%2e/chores/run", "/lists/../chores/run", "/lists/a%2Fb", "/lists/./x", "/chores/run", "/lists/x?y=1", "//evil/lists/x"]) assert.equal(await back([{ method: "POST", path }], signal), "that change wasn't kept in a way I can put back", path);
    assert.equal(calls.length, 6);
  });
  assert.match((await putBackThrough("his-token", "http://127.0.0.1:9")([{ method: "POST", path: "/wall/page/back" }], signal)) ?? "", /^couldn't reach the hub/);
});
