import assert from "node:assert/strict";
import { test } from "node:test";
import { appendFile, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readConfig } from "./config.js";
import { forgetLog, logSize, privacyOffWhy, privacyToHub, watchPrivacy, type PrivacyLog, type PrivacyReport } from "./privacy.js";

const base = { ANTHROPIC_API_KEY: "sk-ant-test", JARVIS_LOG: "off" };

async function folder() {
  return mkdtemp(join(tmpdir(), "j129-"));
}

test("JARVIS_PRIVACY is off unless on, needs the hub's tools, and anything else is refused", () => {
  assert.equal(readConfig(base).privacy, undefined);
  assert.throws(() => readConfig({ ...base, JARVIS_PRIVACY: "on" }), /JARVIS_PRIVACY is on, but .* needs JARVIS_HUB_TOOLS=on/);
  assert.throws(() => readConfig({ ...base, JARVIS_PRIVACY: "yes" }), /JARVIS_PRIVACY must be on or off/);
});

test("a log's size is its lines, bytes and the first line's time; a missing log is null; forgetting empties it and a missing one is fine", async () => {
  const dir = await folder();
  const file = join(dir, "answers.jsonl");
  assert.equal(await logSize(file), null);
  await writeFile(file, `${JSON.stringify({ at: "2026-11-01T09:00:00.000Z", ms: 1 })}\n\n${JSON.stringify({ at: "2026-11-02T09:00:00.000Z" })}\n`);
  assert.deepEqual(await logSize(file), { lines: 2, bytes: 76, oldest: "2026-11-01T09:00:00.000Z" });
  await writeFile(join(dir, "odd.jsonl"), "not json\n");
  assert.deepEqual(await logSize(join(dir, "odd.jsonl")), { lines: 1, bytes: 9, oldest: null });
  await forgetLog(file);
  assert.deepEqual(await logSize(file), { lines: 0, bytes: 0, oldest: null });
  await appendFile(file, "{}\n");
  assert.equal(await readFile(file, "utf8"), "{}\n", "a line written after is kept");
  await forgetLog(join(dir, "never.jsonl"));
});

test("he sends both sizes with his token and no words; when the hub asks he empties that log and says so at once, and only once", async () => {
  const sent: PrivacyReport[] = [];
  const forgotten: string[] = [];
  const notes: string[] = [];
  let asks: PrivacyLog[][] = [["answers"], []];
  const watch = watchPrivacy({
    files: { answers: "/made-up/answers.jsonl", "look-ups": "/made-up/look-ups.jsonl" },
    size: async (file) => (file.endsWith("answers.jsonl") ? { lines: forgotten.length > 0 ? 0 : 5, bytes: forgotten.length > 0 ? 0 : 500, oldest: null } : null),
    forget: async (file) => void forgotten.push(file),
    send: async (report) => {
      sent.push(report);
      return asks.shift() ?? [];
    },
    note: (line) => void notes.push(line),
    everyMs: 60_000,
  });
  await watch.told();
  watch.close();
  assert.deepEqual(sent, [{ answers: { lines: 5, bytes: 500, oldest: null }, lookUps: null, forgot: [] }, { answers: { lines: 0, bytes: 0, oldest: null }, lookUps: null, forgot: ["answers"] }]);
  assert.deepEqual(forgotten, ["/made-up/answers.jsonl"]);
  assert.deepEqual(notes, ["forgot his answer log, after a yes on the phone"]);
  asks = [];
});

test("a forget that fails isn't reported as done, so the hub asks again; a hub that's off is noted once", async () => {
  const sent: PrivacyReport[] = [];
  const notes: string[] = [];
  const watch = watchPrivacy({
    files: { answers: "/a", "look-ups": "/b" },
    size: async () => null,
    forget: async () => {
      throw new Error("EACCES");
    },
    send: async (report) => {
      sent.push(report);
      return ["look-ups"];
    },
    note: (line) => void notes.push(line),
    everyMs: 60_000,
  });
  await watch.told();
  watch.close();
  assert.deepEqual(sent.map((one) => one.forgot), [[]]);
  assert.deepEqual(notes, ["couldn't forget his look-up log; the hub asks again"]);
  const offNotes: string[] = [];
  const off = watchPrivacy({ files: { answers: "/a", "look-ups": "/b" }, size: async () => null, send: async () => Promise.reject(new Error(privacyOffWhy)), note: (line) => void offNotes.push(line), everyMs: 60_000 });
  await off.told();
  off.close();
  assert.deepEqual(offNotes, [`couldn't tell the hub how big his logs are: ${privacyOffWhy}; trying again every 1 minutes`]);
});

test("the hub's reply is read strictly: only the two logs, and anything else is an error", async () => {
  const realFetch = globalThis.fetch;
  const asked: { url: string; init: RequestInit | undefined }[] = [];
  let reply: Response = new Response(JSON.stringify({ forget: ["answers", "answers"] }), { status: 200 });
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    asked.push({ url, init });
    return reply;
  }) as typeof fetch;
  try {
    const send = privacyToHub("made-up-token", "http://hub.example");
    assert.deepEqual(await send({ answers: null, lookUps: null, forgot: [] }, new AbortController().signal), ["answers"]);
    assert.equal(asked[0]?.url, "http://hub.example/privacy/jarvis");
    assert.equal((asked[0]?.init?.headers as Record<string, string>).Authorization, "Bearer made-up-token");
    assert.equal(asked[0]?.init?.redirect, "error");
    reply = new Response(JSON.stringify({ forget: ["chats"] }), { status: 200 });
    await assert.rejects(send({ answers: null, lookUps: null, forgot: [] }, new AbortController().signal), /wasn't a list/);
    reply = new Response("", { status: 404 });
    await assert.rejects(send({ answers: null, lookUps: null, forgot: [] }, new AbortController().signal), new RegExp(privacyOffWhy.replace(/[()]/g, "\\$&")));
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("with the can't-do list on, its size goes with the logs and it can be forgotten the same way; without it, the report is as before", async () => {
  const sent: PrivacyReport[] = [];
  const forgotten: string[] = [];
  const notes: string[] = [];
  const asks: PrivacyLog[][] = [["cant-do"], []];
  const watch = watchPrivacy({
    files: { answers: "/made-up/answers.jsonl", "look-ups": "/made-up/look-ups.jsonl", "cant-do": "/made-up/cant-do.jsonl" },
    size: async (file) => (file.endsWith("cant-do.jsonl") ? { lines: forgotten.length > 0 ? 0 : 3, bytes: forgotten.length > 0 ? 0 : 300, oldest: "2026-12-02T07:00:00.000Z" } : null),
    forget: async (file) => void forgotten.push(file),
    send: async (report) => {
      sent.push(report);
      return asks.shift() ?? [];
    },
    note: (line) => void notes.push(line),
    everyMs: 60_000,
  });
  await watch.told();
  watch.close();
  assert.deepEqual(sent[0], { answers: null, lookUps: null, cantDo: { lines: 3, bytes: 300, oldest: "2026-12-02T07:00:00.000Z" }, forgot: [] });
  assert.deepEqual(forgotten, ["/made-up/cant-do.jsonl"]);
  assert.deepEqual(notes, ["forgot his can't-do list, after a yes on the phone"]);
  const plain: PrivacyReport[] = [];
  const without = watchPrivacy({ files: { answers: "/a", "look-ups": "/b" }, size: async () => null, forget: async () => {}, send: async (report) => (plain.push(report), ["cant-do"]), note: () => {}, everyMs: 60_000 });
  await without.told();
  without.close();
  assert.ok(!("cantDo" in plain[0]), "no new key for a hub or Jarvis without it");
});
