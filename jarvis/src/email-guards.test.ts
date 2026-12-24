import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { emailModel, type EmailWork } from "./email-asks.js";
import { emailDesk, emailLook } from "./email-desk.js";
import { pricesPerMTok } from "./prices.js";

const forever = new AbortController().signal;
const search: EmailWork = { work: "0123456789abcdef", kind: "search", today: "2026-12-23", question: "When's my MOT?" };
const words = { words: ["MOT"], from: null, since: null };

const servers = new Set<() => Promise<void>>();
after(async () => {
  for (const close of servers) await close();
});

type Reply = { status: number; headers?: Record<string, string>; json?: unknown };

async function served(answer: () => Reply) {
  const seen: string[] = [];
  const server = createServer((incoming, outgoing) => {
    incoming.resume();
    incoming.on("end", () => {
      seen.push(`${incoming.method} ${incoming.url}`);
      const { status, headers = {}, json = {} } = answer();
      outgoing.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(json));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  servers.add(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  return { seen, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

const claudeSaid = (text: string, input: number, output: number): Reply => ({ status: 200, json: { content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: input, output_tokens: output } } });

test("no word of an email, his question or a token follows a redirect, from Claude or from the hub", async () => {
  for (const status of [302, 307, 308]) {
    const elsewhere = await served(() => ({ status: 200, json: { emailReader: true } }));
    const sender = await served(() => ({ status, headers: { location: `${elsewhere.url}/there` } }));
    const looked = await emailLook({ apiKey: "sk-test-key", url: `${sender.url}/v1/messages`, againMs: 1 })(search, forever);
    assert.deepEqual([looked.answer, looked.failed], [null, "claude-failed"], `${status}`);
    const desk = emailDesk("jarvis-token", sender.url);
    await assert.rejects(desk.on(forever), `${status}`);
    await assert.rejects(desk.next("quick", forever), `${status}`);
    await assert.rejects(desk.send(search.work, { answer: words, costEstimateUsd: 0 }, forever), `${status}`);
    assert.ok(sender.seen.length >= 4, `${status}`);
    assert.deepEqual(elsewhere.seen, [], `${status}`);
  }
});

test("an answer that took two tries costs both, what Claude read and what he wrote", async () => {
  const replies = [claudeSaid("not the shape", 2_000, 100), claudeSaid(JSON.stringify(words), 1_500, 40)];
  const claude = await served(() => replies.shift() ?? { status: 500 });
  const { answer, numbers } = await emailLook({ apiKey: "sk-test-key", url: claude.url, prices: pricesPerMTok[emailModel], againMs: 1 })(search, forever);
  assert.deepEqual(answer, words);
  assert.deepEqual([numbers.tries, numbers.inputTokens, numbers.outputTokens], [2, 3_500, 140]);
  const { input, output } = pricesPerMTok[emailModel];
  assert.ok(Math.abs((numbers.costEstimateUsd ?? 0) - (3_500 * input + 140 * output) / 1_000_000) < 1e-9, `${numbers.costEstimateUsd}`);
});
