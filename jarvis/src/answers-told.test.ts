import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { answersToHub, countAnswers, tellHubAnswers } from "./answers-told.js";

const now = new Date("2026-12-18T12:00:00Z");

test("only answers that worked in the last 30 days are counted", async () => {
  const folder = await mkdtemp(join(tmpdir(), "answers-told-"));
  const file = join(folder, "answers.jsonl");
  const line = (fields: object) => JSON.stringify({ v: 1, at: "2026-12-10T10:00:00.000Z", ok: true, ...fields });
  await writeFile(file, [line({}), line({ at: "2026-11-19T10:00:00.000Z" }), line({ at: "2026-11-17T10:00:00.000Z" }), line({ ok: false }), line({ kind: "rating" }), line({ kind: "look-up" }), "not json", "null", "", line({ at: 5 })].join("\n"));
  assert.equal(await countAnswers(file, now), 2);
  assert.equal(await countAnswers(join(folder, "missing.jsonl"), now), null);
  await rm(folder, { recursive: true });
});

test("the hub is told the number and nothing else, and again later", { timeout: 5_000 }, async () => {
  const got: string[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      got.push(`${request.method} ${request.url} ${request.headers.authorization} ${body}`);
      response.end("{}");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const send = answersToHub("fake-token", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  let count = 7;
  const teller = tellHubAnswers({ count: async () => count++, send, everyMs: 5 });
  while (got.length < 2) await new Promise((resolve) => setTimeout(resolve, 5));
  teller.close();
  assert.deepEqual(got.slice(0, 2), ['POST /wall/jarvis/answered Bearer fake-token {"answered":7}', 'POST /wall/jarvis/answered Bearer fake-token {"answered":8}']);
  server.close();
});

test("no log, or a hub that's away, is quiet and tried again", { timeout: 5_000 }, async () => {
  const sent: number[] = [];
  let tries = 0;
  const teller = tellHubAnswers({
    count: async () => (++tries === 1 ? null : tries),
    send: async (answered) => {
      sent.push(answered);
      throw new Error("the hub's away");
    },
    everyMs: 2,
  });
  while (sent.length < 2) await new Promise((resolve) => setTimeout(resolve, 2));
  teller.close();
  assert.deepEqual(sent.slice(0, 2), [2, 3]);
});
