import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, mock, test } from "node:test";
import { agentOptions } from "./agent.js";
import { startApiSession } from "./api-session.js";
import { cacheControl, cacheEnv, cachePrices, cacheSwitchWord, hourWriteTimesInput, sdkCacheVariable } from "./cache.js";
import { readConfig } from "./config.js";
import { askDirect, type DirectAnswer, type DirectRequest } from "./direct.js";
import { answerCost, pricesPerMTok } from "./prices.js";
import { switchesOf } from "./switches.js";

const key = "sk-ant-test-key";
const base = { ANTHROPIC_API_KEY: key, JARVIS_LOG: "off" };
const agent = { model: "claude-haiku-5-5", system: "s", cwd: "/brain", now: () => 0, env: { PATH: "/usr/bin" } };

afterEach(() => {
  mock.restoreAll();
});

function sentBody(cacheTtl?: "1h"): Promise<Record<string, unknown>> {
  const stream = new ReadableStream({ start: (controller) => controller.close() });
  const fetchMock = mock.method(globalThis, "fetch", async () => new Response(stream, { status: 200 }));
  return askDirect({ apiKey: key, model: "claude-haiku-5-5", system: "Be brief.", question: "Hello?", maxTokens: 300, thinkingOff: false, cache: true, ...(cacheTtl === undefined ? {} : { cacheTtl }), now: () => 0 }).catch(() => undefined).then(() => JSON.parse(String(fetchMock.mock.calls[0].arguments[1]?.body)));
}

function written(tokens: number): DirectAnswer {
  return { text: "Hi.", firstWordsMs: 1, totalMs: 2, inputTokens: 0, cacheWriteTokens: tokens, cacheReadTokens: 0, outputTokens: 0, content: [{ type: "text", text: "Hi." }], stopReason: "end_turn" };
}

test("JARVIS_CACHE is 5m unless set, takes 1h on either engine, and refuses anything else in words", () => {
  assert.equal(readConfig(base).cache, undefined);
  assert.equal(readConfig({ ...base, JARVIS_CACHE: "5m" }).cache, undefined);
  assert.equal(readConfig({ ...base, JARVIS_CACHE: "1h" }).cache, "1h");
  assert.equal(readConfig({ ...base, JARVIS_CACHE: " 1h ", JARVIS_ENGINE: "api" }).cache, "1h");
  for (const wrong of ["60m", "1H", "on", "hour"]) assert.throws(() => readConfig({ ...base, JARVIS_CACHE: wrong }), { message: `JARVIS_CACHE must be 5m or 1h, not "${wrong}"` });
});

test("with 5m nothing changes: the same cache_control, no Claude Code variable, no extra switch and today's prices", async () => {
  const config = readConfig(base);
  assert.deepEqual((await sentBody(config.cache)).cache_control, { type: "ephemeral" });
  assert.deepEqual(agentOptions({ ...agent, ...(config.cache === undefined ? {} : { cache: config.cache }) }).env, { PATH: "/usr/bin", DISABLE_TELEMETRY: "1", DISABLE_ERROR_REPORTING: "1" });
  assert.equal("JARVIS_CACHE" in switchesOf(config), false);
  assert.deepEqual(cacheEnv(), {});
  for (const prices of Object.values(pricesPerMTok)) assert.equal(cachePrices(prices), prices);
});

test("with 1h the plain API engine asks for an hour on its one cache_control, and only that changes", async () => {
  const hour = await sentBody("1h");
  const fiveMinutes = await sentBody();
  assert.deepEqual(hour.cache_control, { type: "ephemeral", ttl: "1h" });
  assert.deepEqual({ ...hour, cache_control: null }, { ...fiveMinutes, cache_control: null });
  assert.deepEqual(cacheControl("1h"), { type: "ephemeral", ttl: "1h" });
  const requests: DirectRequest[] = [];
  const session = startApiSession({ apiKey: key, model: "claude-haiku-5-5", system: "s", maxTokens: 10, timeoutMs: 1000, now: () => 0, cache: "1h" }, async (request) => {
    requests.push(request);
    return written(50_000);
  });
  await session.ask("Hello?");
  assert.equal(requests[0].cacheTtl, "1h");
  assert.ok(Math.abs((session.costUsd() ?? 0) - (pricesPerMTok["claude-haiku-5-5"].input * hourWriteTimesInput * 50_000) / 1_000_000) < 1e-12);
});

test("with 1h the Agent SDK engine sets Claude Code's documented main-conversation cache variable, and the installed Claude Code is new enough for it", () => {
  const env = agentOptions({ ...agent, cache: "1h" }).env;
  assert.equal(env?.[sdkCacheVariable], "1h");
  assert.equal(sdkCacheVariable, "CLAUDE_CODE_PROMPT_CACHE_TTL");
  const sdk = JSON.parse(readFileSync(new URL("../node_modules/@anthropic-ai/claude-agent-sdk/package.json", import.meta.url), "utf8")) as { claudeCodeVersion: string };
  const [major, minor, patch] = sdk.claudeCodeVersion.split(".").map(Number);
  assert.ok(major > 2 || (major === 2 && (minor > 1 || (minor === 1 && patch >= 242))), sdk.claudeCodeVersion);
});

test("Jarvis hands JARVIS_CACHE to both engines and says so when he starts", () => {
  const source = readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8");
  assert.equal(source.split("...(config.cache === undefined ? {} : { cache: config.cache })").length - 1, 2);
  assert.match(source, /if \(config\.cache !== undefined\) process\.stdout\.write\(`\$\{cacheLine\}\\n`\);/);
});

test("with 1h cache writes are priced at twice the input price, short and long, and reads and output are unchanged", () => {
  for (const prices of Object.values(pricesPerMTok)) {
    const hour = cachePrices(prices, "1h");
    assert.deepEqual(hour, { ...prices, cacheWrite: prices.input * 2, longCacheWrite: prices.longInput * 2 });
    assert.ok(hour !== undefined && answerCost(hour, { input: 0, cacheWrite: 1_000_000, cacheRead: 0, output: 0 }) > answerCost(prices, { input: 0, cacheWrite: 1_000_000, cacheRead: 0, output: 0 }));
  }
  assert.equal(cachePrices(undefined, "1h"), undefined);
});

test("with 1h his switches carry JARVIS_CACHE as a word the hub takes", () => {
  const switches = switchesOf(readConfig({ ...base, JARVIS_CACHE: "1h" }));
  assert.equal(switches.JARVIS_CACHE, cacheSwitchWord);
  assert.match(switches.JARVIS_CACHE, /^[a-z]{1,12}$/);
});
