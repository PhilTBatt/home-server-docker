import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { askedTokens, createPurse, effortFor, fetchToolType, filmBody, filmClaude, filmModel, imageTokens, mostImageTokens, pageTokens, reachOf, readUsage, retryAfterMs, searchTokens, searchToolType, textTokens, tokensIn, tokensToAsk, usedCost, worstOf, type Asked, type FilmClaudeSettings, type FilmLine, type Purse } from "./film-claude.js";
import { busy, cutOff, errorHalfWay, filmStandIn, openedPages, refuses, says, saysBlocks, saysHalf, saysNonsense, saysNothing, saysTooLong, searched, slowly, standInPages, withUsage, type FilmAnswer } from "./film-stand-in.js";
import { designModel } from "./model-design.js";
import { pricesPerMTok, type Prices } from "./prices.js";
import { spentIn } from "./spend.js";

const prices = pricesPerMTok[filmModel] as Prices;
const film = { film: { title: "Example handle", moments: Array.from({ length: 20 }, (_, at) => ({ at, say: `Example words ${at}` })) } };
const plain: Asked = { step: "drawing", system: "Example guide. ".repeat(50), turns: [{ role: "user", content: "Example handle" }], maxTokens: 8_000, ms: 5_000 };
const search = { type: searchToolType, name: "web_search", max_uses: 2 };
const fetchTool = { type: fetchToolType, name: "web_fetch", max_uses: 2, max_content_tokens: 6_000 };
const never = new AbortController().signal;
const opened: { close(): Promise<void> }[] = [];

after(() => Promise.all(opened.map((api) => api.close())));

function close(a: number, b: number, why?: string) {
  assert.ok(Math.abs(a - b) < 1e-6, `${why ?? "not the same"}: ${a} and ${b}`);
}

function worstUsd(asked: Asked, maxTokens = asked.maxTokens): number {
  const tools = asked.tools ?? [];
  const reach = reachOf(tools);
  assert.ok(reach !== null);
  const worst = worstOf(askedTokens(asked), reach, prices, tools.length === 0);
  return worst.fixed + worst.perToken * maxTokens;
}

async function setUp(answers: FilmAnswer[], cap = 2, more: Partial<FilmClaudeSettings> = {}, lookUps: FilmAnswer[] = []) {
  const api = await filmStandIn(answers, lookUps);
  opened.push(api);
  const lines: FilmLine[] = [];
  const purse = more.purse ?? createPurse(cap);
  const ask = filmClaude({ apiKey: "example-key", url: api.url, purse, work: "0123456789abcdef", clock: () => new Date("2026-12-29T14:00:00Z"), record: async (line) => void lines.push(line), ...more });
  return { api, lines, purse, ask };
}

test("a purse holds the worst before a request, gives back what wasn't spent, and counts the worst when nobody knows", () => {
  const purse = createPurse(1);
  for (const bad of [1.01, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(purse.hold(bad), false, String(bad));
  assert.equal(purse.hold(0.6), true);
  close(purse.left(), 0.4);
  assert.equal(purse.hold(0.1), false, "one request at a time");
  purse.settle(0.25);
  close(purse.spent(), 0.25);
  close(purse.left(), 0.75);
  assert.equal(purse.hold(0.76), false);
  assert.equal(purse.hold(0.5), true);
  purse.settle(null);
  close(purse.spent(), 0.75);
  assert.equal(purse.hold(0.25), true);
  purse.settle(Number.NaN);
  close(purse.left(), 0, "a cost that isn't a number is the worst");
});

test("the count of tokens is on the high side for words, JSON, other alphabets and pictures", () => {
  assert.ok(textTokens("The handle turns a spindle. ".repeat(100)) >= (2_800 / 4) * 1.4);
  const json = JSON.stringify(film);
  assert.ok(textTokens(json) > json.length / 2.5);
  assert.ok(textTokens("\u6f22\u5b57") >= 6);
  const png = (width: number, height: number) => {
    const head = Buffer.alloc(24);
    head.write("\x89PNG\r\n\x1a\n", 0, "latin1");
    head.writeUInt32BE(13, 8);
    head.write("IHDR", 12, "latin1");
    head.writeUInt32BE(width, 16);
    head.writeUInt32BE(height, 20);
    return { type: "image", source: { type: "base64", media_type: "image/png", data: Buffer.concat([head, Buffer.alloc(40_000)]).toString("base64") } };
  };
  assert.equal(imageTokens(png(1000, 1000)), 1_296);
  assert.equal(imageTokens(png(1920, 1080)), 2_691);
  assert.equal(imageTokens(png(3840, 2160)), mostImageTokens);
  assert.equal(imageTokens({ type: "image", source: { type: "base64", media_type: "image/png", data: "bm90IGEgcG5n" } }), mostImageTokens, "one that can't be measured is counted as the biggest");
  assert.ok(tokensIn([{ role: "user", content: [png(1000, 1000), { type: "text", text: "x" }] }]) < 1_400, "a picture's bytes aren't read as words");
});

test("the worst a request with tools could cost counts everything again for each round inside it, with room for every search and page", () => {
  const reach = reachOf([search, fetchTool]);
  const page = pageTokens(6_000);
  assert.deepEqual(reach, { pulls: [searchTokens, searchTokens, page, page], searches: 2 });
  const worst = worstOf(1_000, reach as NonNullable<typeof reach>, prices, false);
  const input = 5 * 1_000 + searchTokens + 2 * searchTokens + (2 * searchTokens + page) + (2 * searchTokens + 2 * page);
  assert.equal(worst.rounds, 5);
  close(worst.fixed, (input * 5) / 1_000_000 + 0.02);
  close(worst.perToken * 1_000, (5 * 1_000 * 20 + 10 * 1_000 * 5) / 1_000_000);
  const simple = worstOf(10_000, { pulls: [], searches: 0 }, prices, true);
  close(simple.fixed, (10_000 * 8) / 1_000_000, "kept for an hour is twice the input price");
  close(simple.perToken * 1_000, 0.02);
});

test("tools that could bring in more than can be counted are never sent", async () => {
  const odd = [{ type: searchToolType, name: "web_search" }, { type: fetchToolType, name: "web_fetch", max_uses: 2 }, { type: "web_search_20260318", name: "web_search", max_uses: 1 }, { type: "code_execution_20250825", name: "code_execution", max_uses: 1 }, { ...search, max_uses: 50 }, "web_search"];
  for (const tool of odd) assert.equal(reachOf([tool]), null, JSON.stringify(tool));
  const { api, lines, purse, ask } = await setUp([says(film)]);
  const replied = await ask({ ...plain, tools: [odd[0]] }, never);
  assert.deepEqual([replied.failed, replied.usd, api.asked.length, lines.length, purse.spent()], ["spent", 0, 0, 0, 0]);
  await api.close();
});

test("one request goes out with his key, streamed, with the guide and the conversation kept for an hour, and its answer comes back with what it cost", async () => {
  const usage = { input_tokens: 100, cache_creation_input_tokens: 5_000, cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 5_000 }, cache_read_input_tokens: 20_000, output_tokens: 3_000 };
  const { api, lines, purse, ask } = await setUp([says(film, { usage })]);
  const replied = await ask(plain, never);
  const [seen] = api.asked;
  assert.equal(seen?.headers["x-api-key"], "example-key");
  assert.deepEqual([seen?.body.model, seen?.body.stream, seen?.body.max_tokens, seen?.body.tools, seen?.body.thinking], [designModel, true, 8_000, undefined, undefined]);
  assert.deepEqual(seen?.body.system, [{ type: "text", text: plain.system, cache_control: { type: "ephemeral", ttl: "1h" } }]);
  assert.deepEqual(seen?.body.cache_control, { type: "ephemeral", ttl: "1h" });
  assert.deepEqual(seen?.body.messages, plain.turns);
  assert.deepEqual([replied.failed, replied.stop, JSON.parse(replied.text ?? "")], [null, "end_turn", film]);
  const cost = (100 * 4 + 5_000 * 8 + 20_000 * 0.2 + 3_000 * 20) / 1_000_000;
  close(replied.usd, cost);
  close(purse.spent(), cost);
  assert.deepEqual(lines, [{ v: 1, kind: "film", at: "2026-12-29T14:00:00.000Z", work: "0123456789abcdef", step: "drawing", model: designModel, inputTokens: 25_100, outputTokens: 3_000, searches: 0, costEstimateUsd: Number(cost.toFixed(6)), ms: lines[0]?.ms, ended: "answered" }]);
  close(spentIn(lines[0])?.usd ?? 0, cost, "his spend watcher counts it");
  await api.close();
});

test("a conversation that marks for itself what's worth keeping isn't marked again at its end", () => {
  const marked = { role: "user" as const, content: [{ type: "text", text: "Example report", cache_control: { type: "ephemeral", ttl: "1h" } }, { type: "image", source: { type: "base64", media_type: "image/png", data: "" } }] };
  const body = JSON.parse(filmBody(filmModel, { ...plain, turns: [...plain.turns, marked] }, 8_000)) as Record<string, unknown>;
  assert.equal("cache_control" in body, false);
  assert.deepEqual((body.system as Record<string, unknown>[])[0]?.cache_control, { type: "ephemeral", ttl: "1h" });
  assert.deepEqual((body.messages as unknown[])[1], marked);
});

test("the guide is the same bytes on every go, and thinking comes back exactly as it was given so it can be sent again", async () => {
  const { api, ask } = await setUp([says(film), says({ good: true })]);
  const first = await ask({ ...plain, think: 6_000, maxTokens: 9_000 }, never);
  assert.deepEqual(first.blocks[0], { type: "thinking", thinking: "", signature: "c3RhbmQtaW4=" });
  await ask({ ...plain, think: 6_000, maxTokens: 9_000, turns: [...plain.turns, { role: "assistant", content: first.blocks }, { role: "user", content: "Example report" }] }, never);
  assert.deepEqual(api.asked[1]?.body.system, api.asked[0]?.body.system);
  assert.deepEqual((api.asked[1]?.body.messages as unknown[])[1], { role: "assistant", content: first.blocks });
  await api.close();
});

test("thinking is asked for by effort, which is all this model takes, its room is inside the most it may write, and the first film and its mends ask the same way", () => {
  const body = JSON.parse(filmBody(filmModel, { ...plain, think: 12_000 }, 8_000)) as Record<string, unknown>;
  assert.deepEqual([body.thinking, body.output_config], [{ type: "adaptive" }, { effort: "high" }]);
  assert.deepEqual([1_000, 2_000, 4_999, 6_000, 12_000].map(effortFor), ["low", "medium", "medium", "high", "high"]);
  const worst = worstOf(1_000, { pulls: [], searches: 0 }, prices, true);
  assert.equal(tokensToAsk(worst, 0.29, 36_000, 12_000), 14_099, "less is asked for when that's all that's left");
  assert.equal(tokensToAsk(worst, 0.25, 36_000, 12_000), null, "but never too little to think and then answer");
  assert.equal(tokensToAsk(worst, 0.25, 36_000), 12_099);
});

test("a thinking block is never taken for the answer", async () => {
  const { api, ask } = await setUp([saysNothing(), saysBlocks([{ type: "text", text: "a" }, { type: "text", text: "b" }])]);
  const thought = await ask(plain, never);
  assert.deepEqual([thought.failed, thought.stop, thought.text, thought.blocks.length], [null, "max_tokens", null, 1]);
  assert.equal((await ask(plain, never)).text, null, "two texts aren't one answer");
  await api.close();
});

test("a request that could go over what's left asks for less, and one that can't fit isn't sent at all", async () => {
  const cap = worstUsd(plain) * 0.6;
  const { api, lines, ask } = await setUp([says(film, { usage: { input_tokens: 500, output_tokens: 10 } })], cap);
  assert.equal((await ask(plain, never)).failed, null);
  const asked = api.asked[0]?.body.max_tokens as number;
  assert.ok(asked < 8_000 && asked >= 2_000, String(asked));
  assert.ok(worstUsd(plain, asked) <= cap && worstUsd(plain, asked + 1) > cap - 1e-8);
  assert.equal(lines.length, 1);
  await api.close();
  const small = await setUp([says(film)], worstUsd(plain, 1_999));
  assert.deepEqual([(await small.ask(plain, never)).failed, small.api.asked.length, small.lines.length, small.purse.spent()], ["spent", 0, 0, 0]);
  await small.api.close();
});

test("a long conversation is counted before it's sent", async () => {
  const long: Asked = { ...plain, turns: [{ role: "user", content: [{ type: "text", text: JSON.stringify(film).repeat(100) }] }] };
  const { api, ask } = await setUp([says(film)], 0.3);
  assert.equal((await ask(long, never)).failed, "spent");
  assert.equal(api.asked.length, 0);
  await api.close();
});

test("a model with no known price is never asked", async () => {
  const { api, lines, ask } = await setUp([says(film)], 2, { model: "claude-example-9" });
  assert.deepEqual([(await ask(plain, never)).failed, api.asked.length, lines.length], ["spent", 0, 0]);
  await api.close();
});

test("one cut off half way, one that breaks and one that's too slow each count the worst they could have cost, once, and aren't asked again", async () => {
  const worst = worstUsd(plain);
  for (const [answer, failed, ms] of [[cutOff(says(film)), "cut-off", 5_000], [errorHalfWay(says(film)), "claude-failed", 5_000], [slowly(says(film), 5_000), "too-slow", 120], [slowly(says(film), 0, 60), "too-slow", 200], [cutOff(says(film), 0.01), "cut-off", 5_000], [{ ...says(film), events: says(film).events.slice(0, -1) }, "cut-off", 5_000]] as const) {
    const { api, lines, purse, ask } = await setUp([answer, says(film)]);
    const replied = await ask({ ...plain, ms }, never);
    assert.deepEqual([replied.failed, replied.text, api.asked.length, lines.length, lines[0]?.ended, lines[0]?.inputTokens], [failed, null, 1, 1, failed, null]);
    close(replied.usd, worst);
    close(purse.spent(), worst, failed);
    close(lines[0]?.costEstimateUsd ?? 0, worst);
    await api.close();
  }
});

test("stopping a request half way closes it, counts the worst and says it was cut off; one stopped before it starts costs nothing", async () => {
  const stopper = new AbortController();
  const { api, purse, ask, lines } = await setUp([slowly(says(film), 0, 40)]);
  const asking = ask(plain, stopper.signal);
  for (let tries = 0; tries < 500 && api.asked.length === 0; tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  setTimeout(() => stopper.abort(), 100);
  const replied = await asking;
  assert.deepEqual([replied.failed, lines[0]?.ended], ["cut-off", "cut-off"]);
  close(purse.spent(), worstUsd(plain));
  for (let tries = 0; tries < 500 && api.asked[0]?.closed !== true; tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(api.asked[0]?.closed, true);
  assert.deepEqual([(await ask(plain, stopper.signal)).failed, api.asked.length], ["cut-off", 1]);
  await api.close();
});

test("usage that can't be right counts as the worst, and an answer is still an answer", async () => {
  const worst = worstUsd(plain);
  const bad = [null, { input_tokens: -5, output_tokens: 10 }, { input_tokens: "12", output_tokens: 10 }, { input_tokens: 0, output_tokens: 10 }, { input_tokens: 10, output_tokens: 0 }, { input_tokens: 10, output_tokens: 1.5 }, { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 3, cache_creation: { ephemeral_5m_input_tokens: 9 } }];
  for (const usage of bad) {
    const { api, purse, ask, lines } = await setUp([withUsage(says(film, { usage: { input_tokens: usage === null ? 10 : 0, output_tokens: 1 } }), usage)]);
    const replied = await ask(plain, never);
    assert.deepEqual([replied.failed, replied.text === null, lines[0]?.inputTokens], [null, false, null], JSON.stringify(usage));
    close(purse.spent(), worst, JSON.stringify(usage));
    await api.close();
  }
});

test("what writing and reading the cache costs is worked out from what the API says, and when it doesn't say how long, from what was asked", () => {
  const split = readUsage({ input_tokens: 10, cache_creation_input_tokens: 3_000, cache_creation: { ephemeral_5m_input_tokens: 1_000, ephemeral_1h_input_tokens: 2_000 }, cache_read_input_tokens: 500, output_tokens: 7, server_tool_use: { web_search_requests: 3 } }, false, 1);
  assert.deepEqual(split, { input: 10, writeShort: 1_000, writeHour: 2_000, cacheRead: 500, output: 7, searches: 3 });
  close(usedCost(prices, split as NonNullable<typeof split>), (10 * 4 + 1_000 * 5 + 2_000 * 8 + 500 * 0.2 + 7 * 20) / 1_000_000 + 0.03);
  const bare = { input_tokens: 10, cache_creation_input_tokens: 3_000, output_tokens: 7 };
  assert.equal(readUsage(bare, true, 0)?.writeHour, 3_000);
  assert.equal(readUsage(bare, false, 2)?.writeShort, 3_000);
  assert.equal(readUsage(bare, false, 2)?.searches, 2);
});

test("too busy is tried once more after the wait it asks for, and nothing is counted for the try that never ran", async () => {
  for (const status of [429, 529, 500] as const) {
    const { api, lines, purse, ask } = await setUp([busy(status), says(film, { usage: { input_tokens: 1_000, output_tokens: 1_000 } })]);
    const replied = await ask(plain, never);
    assert.deepEqual([replied.failed, api.asked.length, lines.map((line) => [line.ended, line.costEstimateUsd])], [null, 2, [["busy", 0], ["answered", 0.024]]]);
    close(purse.spent(), 0.024);
    await api.close();
  }
  const twice = await setUp([busy(), busy(), says(film)]);
  assert.deepEqual([(await twice.ask(plain, never)).failed, twice.api.asked.length, twice.purse.spent(), twice.purse.left()], ["claude-failed", 2, 0, 2]);
  await twice.api.close();
  const wait = await setUp([busy(429, "20"), says(film)]);
  assert.deepEqual([(await wait.ask({ ...plain, ms: 3_000 }, never)).failed, wait.api.asked.length, wait.purse.left()], ["claude-failed", 1, 2], "it doesn't wait for longer than it has");
  await wait.api.close();
  assert.deepEqual([retryAfterMs(null, 0), retryAfterMs("3", 0), retryAfterMs("900", 0), retryAfterMs("soon", 0), retryAfterMs("Tue, 29 Dec 2026 14:00:05 GMT", Date.parse("2026-12-29T14:00:00Z"))], [2_000, 3_000, 30_000, 2_000, 5_000]);
});

test("a request turned down isn't asked again and costs nothing, and one turned down over how thinking was asked for says so in the log", async () => {
  const { api, lines, purse, ask } = await setUp([refuses(400, "output_config.effort: not supported on this model"), refuses(400, "messages.1.content.0: this block is bound to a different conversation"), refuses(400, "messages: example"), refuses(401)]);
  for (let at = 0; at < 4; at++) assert.equal((await ask({ ...plain, think: 1_000 }, never)).failed, "claude-failed");
  assert.deepEqual([lines.map((line) => line.ended), api.asked.length, purse.left()], [["bad-thinking", "bad-thinking", "claude-failed", "claude-failed"], 4, 2]);
  await api.close();
});

test("when nothing answers at that address nothing is counted", async () => {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/messages`;
  await new Promise((resolve) => server.close(resolve));
  const { api, lines, purse, ask } = await setUp([], 2, { url });
  assert.deepEqual([(await ask(plain, never)).failed, purse.spent(), lines[0]?.costEstimateUsd], ["claude-failed", 0, 0]);
  await api.close();
});

test("an answer that isn't JSON, stops half way or is too long comes back as it is, with why it stopped, for the maker to judge", async () => {
  const { api, lines, ask } = await setUp([saysNonsense(), saysHalf(film), saysTooLong(film), saysBlocks([], { stop: "refusal" })]);
  const replies = [await ask(plain, never), await ask(plain, never), await ask(plain, never), await ask(plain, never)];
  assert.deepEqual(replies.map((one) => [one.failed, one.stop]), [[null, "end_turn"], [null, "end_turn"], [null, "max_tokens"], [null, "refusal"]]);
  for (const one of replies.slice(0, 3)) assert.throws(() => JSON.parse(one.text as string));
  assert.deepEqual(lines.map((line) => line.ended), ["answered", "answered", "too-long", "refused"]);
  await api.close();
});

test("an answer whose connection drops after its last word is kept, and one with a line that isn't JSON counts the worst", async () => {
  const server = createServer((_, outgoing) => {
    outgoing.writeHead(200, { "content-type": "text/event-stream" });
    outgoing.write('event: message_start\ndata: {"type":"message_start"\n\n');
    setTimeout(() => outgoing.end(), 20);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { api, purse, ask } = await setUp([], 2, { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/messages` });
  assert.equal((await ask(plain, never)).failed, "claude-failed");
  close(purse.spent(), worstUsd(plain));
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await api.close();
  const reply = says(film);
  const dropped = await setUp([{ ...reply, events: [...reply.events, { type: "ping" }], dropAt: reply.events.length }]);
  assert.equal((await dropped.ask(plain, never)).failed, null);
  await dropped.api.close();
});

test("with tools, the answer is what comes after the last page, the tools' own blocks come back whole, and the cache is the short one", async () => {
  const { api, lines, purse, ask } = await setUp([], 2, {}, [searched()]);
  const replied = await ask({ ...plain, tools: [search], maxTokens: 2_000 }, never);
  assert.deepEqual(api.asked[0]?.body.cache_control, { type: "ephemeral" });
  assert.deepEqual(api.asked[0]?.body.tools, [search]);
  assert.match(replied.text ?? "", /^NOTES\n[\s\S]*PAGES\nhttps:\/\/www\.example\.org\/door-handles\n/);
  assert.deepEqual(replied.blocks.find((block) => (block as { type?: string }).type === "server_tool_use"), { type: "server_tool_use", id: "srvtoolu_search1", name: "web_search", input: { query: "example how it works inside" } });
  assert.equal(lines[0]?.searches, 1);
  close(purse.spent(), (300 * 4 + 9_000 * 5 + 600 * 20) / 1_000_000 + 0.01);
  await api.close();
});

test("a request that pulls in more than was held for it is stopped there and then: a PDF, or more rounds than there was room for", async () => {
  const pdf = openedPages([{ url: "https://example.com/big", pdf: "A".repeat(3_000_000) }]);
  const asked: Asked = { ...plain, tools: [{ ...fetchTool, max_uses: 1 }], maxTokens: 2_000 };
  const { api, lines, purse, ask } = await setUp([], 2, {}, [pdf]);
  const replied = await ask(asked, never);
  assert.deepEqual([replied.failed, replied.text, lines[0]?.ended], ["spent", null, "spent"]);
  assert.ok(replied.usd > worstUsd(asked) + 3, "and what it brought in is counted, not only what was held");
  assert.equal(purse.left(), 0);
  await api.close();
  const again = (at: number) => [{ type: "server_tool_use", id: `s${at}`, name: "web_search", input: { query: "example" } }, { type: "web_search_tool_result", tool_use_id: `s${at}`, content: [{ type: "web_search_result", url: standInPages[0]?.url, title: "Example", encrypted_content: "ZQ==" }] }];
  const many = await setUp([], 2, {}, [saysBlocks([...again(1), ...again(2), ...again(3), ...again(4), { type: "text", text: "Example" }])]);
  assert.equal((await many.ask({ ...plain, tools: [search], maxTokens: 2_000 }, never)).failed, "spent");
  const fine = await setUp([], 2, {}, [saysBlocks([...again(1), ...again(2), { type: "text", text: "Example" }])]);
  assert.equal((await fine.ask({ ...plain, tools: [search], maxTokens: 2_000 }, never)).text, "Example");
  await many.api.close();
  await fine.api.close();
});

test("the money for a request is down before its line is written, and a log that can't be written loses no count", async () => {
  const purse: Purse = createPurse(2);
  const spentAt: number[] = [];
  const { api, ask } = await setUp([says(film), says(film)], 2, {
    purse,
    record: async () => {
      spentAt.push(purse.spent());
      throw new Error("the disk is full");
    },
  });
  assert.equal((await ask(plain, never)).failed, null);
  assert.equal((await ask(plain, never)).failed, null);
  assert.ok((spentAt[0] ?? 0) > 0 && (spentAt[1] ?? 0) > (spentAt[0] ?? 0));
  await api.close();
});
