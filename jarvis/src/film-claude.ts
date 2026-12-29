import { cacheControl, hourWriteTimesInput } from "./cache.js";
import { answerTextOf, createBlockCollector, createEventReader, messagesUrl, type AssistantBlock, type StreamEvent } from "./direct.js";
import { searchPriceUsd } from "./look-up-api.js";
import { designModel } from "./model-design.js";
import { answerCost, pricesPerMTok, type Prices } from "./prices.js";
import { pause } from "./wake.js";

export const filmModel = designModel;
export const filmLogVersion = 1;
export const searchToolType = "web_search_20250305";
export const fetchToolType = "web_fetch_20250910";
export const searchTokens = 15_000;
export const toolTokens = 2_000;
export const askTokens = 500;
export const imagePatch = 28;
export const mostImageTokens = 4_784;
export const lettersPerToken = 2.5;
export const mostAnswerTokens = 128_000;
export const leastAnswerTokens = 1_024;
export const leastAnswerShare = 0.25;
export const leastLookUpShare = 0.8;
export const mediumThink = 2_000;
export const highThink = 5_000;
export const retryWaitMs = 2_000;
export const mostRetryWaitMs = 30_000;

export type Turn = { role: "user" | "assistant"; content: unknown };
export type Asked = { step: string; system: string; turns: Turn[]; maxTokens: number; think?: number; tools?: unknown[]; ms: number; most?: number };
export type FilmClaudeFailure = "claude-failed" | "too-slow" | "spent" | "cut-off";
export type Replied = { text: string | null; stop: string | null; blocks: unknown[]; failed: null | FilmClaudeFailure; usd: number };
export type FilmClaude = (asked: Asked, signal: AbortSignal) => Promise<Replied>;
export type FilmLineEnded = "answered" | "too-long" | "paused" | "refused" | "other" | "busy" | "bad-thinking" | FilmClaudeFailure;
export type FilmLine = { v: number; kind: "film"; at: string; work: string; step: string; model: string; inputTokens: number | null; outputTokens: number | null; searches: number; costEstimateUsd: number; ms: number; ended: FilmLineEnded };
export type Purse = { left(): number; spent(): number; hold(worstUsd: number): boolean; settle(realUsd: number | null): void };
export type FilmClaudeSettings = { apiKey: string; model?: string; prices?: Prices; url?: string; purse: Purse; record(line: FilmLine): Promise<void>; work: string; clock?: () => Date; now?: () => number };

export function createPurse(capUsd: number): Purse {
  let spent = 0;
  let held = 0;
  return {
    left: () => Math.max(0, capUsd - spent - held),
    spent: () => spent,
    hold(worstUsd) {
      if (held !== 0 || !Number.isFinite(worstUsd) || worstUsd <= 0 || !(spent + worstUsd <= capUsd)) return false;
      held = worstUsd;
      return true;
    },
    settle(realUsd) {
      spent += realUsd === null || !Number.isFinite(realUsd) || realUsd < 0 ? held : realUsd;
      held = 0;
    },
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function whole(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

export function textTokens(text: string): number {
  const plain = text.match(/[A-Za-z\s]/g)?.length ?? 0;
  return Math.ceil(plain / lettersPerToken) + Buffer.byteLength(text) - Buffer.byteLength(text.replace(/[^A-Za-z\s]+/g, ""));
}

export function imageTokens(block: Record<string, unknown>): number {
  const source = isObject(block.source) ? block.source : {};
  if (source.media_type !== "image/png" || typeof source.data !== "string") return mostImageTokens;
  const head = Buffer.from(source.data.slice(0, 32), "base64");
  if (head.length < 24 || head.toString("latin1", 12, 16) !== "IHDR") return mostImageTokens;
  const patches = Math.ceil(head.readUInt32BE(16) / imagePatch) * Math.ceil(head.readUInt32BE(20) / imagePatch);
  return Math.min(mostImageTokens, Math.max(1, patches));
}

export function tokensIn(value: unknown): number {
  if (typeof value === "string") return textTokens(value);
  if (Array.isArray(value)) return value.reduce<number>((sum, one) => sum + tokensIn(one), 4);
  if (!isObject(value)) return 4;
  if (value.type === "image") return imageTokens(value);
  return Object.entries(value).reduce((sum, [key, one]) => sum + textTokens(key) + tokensIn(one), 4);
}

export type Reach = { pulls: number[]; searches: number };

export function pageTokens(maxContentTokens: number): number {
  return Math.ceil(maxContentTokens * 1.25) + 500;
}

export function reachOf(tools: readonly unknown[]): Reach | null {
  const reach: Reach = { pulls: [], searches: 0 };
  for (const tool of tools) {
    if (!isObject(tool) || !whole(tool.max_uses) || tool.max_uses > 9) return null;
    if (tool.type === searchToolType) {
      reach.searches += tool.max_uses;
      reach.pulls.push(...Array<number>(tool.max_uses).fill(searchTokens));
    } else if (tool.type === fetchToolType && whole(tool.max_content_tokens)) reach.pulls.push(...Array<number>(tool.max_uses).fill(pageTokens(tool.max_content_tokens)));
    else return null;
  }
  reach.pulls.sort((a, b) => b - a);
  return reach;
}

function dearest(prices: Prices, hour: boolean): { input: number; output: number } {
  const times = hour ? hourWriteTimesInput : 1;
  return {
    input: Math.max(prices.input * times, prices.cacheWrite, prices.cacheRead, prices.longInput * times, prices.longCacheWrite, prices.longCacheRead) / 1_000_000,
    output: Math.max(prices.output, prices.longOutput) / 1_000_000,
  };
}

export type Worst = { fixed: number; perToken: number; rounds: number };

export function worstOf(tokens: number, reach: Reach, prices: Prices, hour: boolean): Worst {
  const rate = dearest(prices, hour);
  const rounds = reach.pulls.length + 1;
  let pulled = 0;
  let input = tokens;
  for (const pull of reach.pulls) {
    pulled += pull;
    input += tokens + pulled;
  }
  return { fixed: input * rate.input + reach.searches * searchPriceUsd, perToken: rounds * rate.output + ((rounds * (rounds - 1)) / 2) * rate.input, rounds };
}

export function tokensToAsk(worst: Worst, left: number, wanted: number, think = 0, share = leastAnswerShare): number | null {
  if (!whole(wanted)) return null;
  const most = Math.min(wanted, mostAnswerTokens);
  const least = Math.min(most, Math.max(think + leastAnswerTokens, Math.ceil(most * share)));
  let fits = Math.min(most, Math.floor((left - worst.fixed) / worst.perToken));
  while (fits >= least && worst.fixed + worst.perToken * fits > left - 1e-9) fits--;
  return fits >= least ? fits : null;
}

export function askedTokens(asked: Pick<Asked, "system" | "turns" | "tools">): number {
  const tools = asked.tools ?? [];
  return askTokens + textTokens(asked.system) + tokensIn(asked.turns) + (tools.length === 0 ? 0 : tokensIn(tools) + tools.length * toolTokens);
}

export function effortFor(think: number): "low" | "medium" | "high" {
  return think >= highThink ? "high" : think >= mediumThink ? "medium" : "low";
}

function markedAlready(turns: readonly Turn[]): boolean {
  return turns.some((turn) => Array.isArray(turn.content) && turn.content.some((block) => isObject(block) && block.cache_control !== undefined));
}

export function filmBody(model: string, asked: Asked, maxTokens: number): string {
  const tools = asked.tools ?? [];
  const cache = tools.length === 0 ? cacheControl("1h") : cacheControl();
  return JSON.stringify({
    model,
    max_tokens: maxTokens,
    stream: true,
    ...(markedAlready(asked.turns) ? {} : { cache_control: cache }),
    ...(asked.think === undefined ? {} : { thinking: { type: "adaptive" }, output_config: { effort: effortFor(asked.think) } }),
    ...(tools.length === 0 ? {} : { tools }),
    system: [{ type: "text", text: asked.system, cache_control: cache }],
    messages: asked.turns,
  });
}

export type FilmUsed = { input: number; writeShort: number; writeHour: number; cacheRead: number; output: number; searches: number };

export function readUsage(usage: Record<string, unknown>, hour: boolean, searched: number): FilmUsed | null {
  const count = (value: unknown, missing: number | null): number | null => (value === undefined || value === null ? missing : typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null);
  const input = count(usage.input_tokens, null);
  const output = count(usage.output_tokens, null);
  const writes = count(usage.cache_creation_input_tokens, 0);
  const cacheRead = count(usage.cache_read_input_tokens, 0);
  const short = isObject(usage.cache_creation) ? count(usage.cache_creation.ephemeral_5m_input_tokens, 0) : hour ? 0 : writes;
  const searches = count(isObject(usage.server_tool_use) ? usage.server_tool_use.web_search_requests : undefined, searched);
  if (input === null || output === null || writes === null || cacheRead === null || short === null || searches === null) return null;
  if (input + writes + cacheRead === 0 || output === 0 || short > writes) return null;
  return { input, writeShort: short, writeHour: writes - short, cacheRead, output, searches };
}

export function usedCost(prices: Prices, used: FilmUsed): number {
  const cacheWrite = used.writeShort + used.writeHour;
  const share = cacheWrite === 0 ? 0 : used.writeHour / cacheWrite;
  const mixed = (short: number, input: number) => short * (1 - share) + input * hourWriteTimesInput * share;
  const rates = { ...prices, cacheWrite: mixed(prices.cacheWrite, prices.input), longCacheWrite: mixed(prices.longCacheWrite, prices.longInput) };
  return answerCost(rates, { input: used.input, cacheWrite, cacheRead: used.cacheRead, output: used.output }) + used.searches * searchPriceUsd;
}

export function retryAfterMs(header: string | null, at: number): number {
  if (header === null) return retryWaitMs;
  const wait = /^\d{1,6}(\.\d+)?$/.test(header.trim()) ? Number(header) * 1000 : Date.parse(header) - at;
  return Number.isFinite(wait) ? Math.min(mostRetryWaitMs, Math.max(0, wait)) : retryWaitMs;
}

function isResult(type: unknown): boolean {
  return typeof type === "string" && type.endsWith("_tool_result");
}

export function wordsAfterTools(blocks: readonly unknown[]): string | null {
  const last = blocks.findLastIndex((block) => isObject(block) && isResult(block.type));
  const text = blocks.slice(last + 1).map((block) => (isObject(block) && block.type === "text" && typeof block.text === "string" ? block.text : "")).join("");
  return text.trim() === "" ? null : text;
}

function createFilmCollector() {
  const collector = createBlockCollector();
  const inputs = new Map<number, string>();
  const citations = new Map<number, unknown[]>();
  const kept = new Set<number>();
  return {
    take(event: StreamEvent) {
      collector.take(event);
      const index = event.index ?? 0;
      const delta = event.delta as { type?: string; partial_json?: string; citation?: unknown } | undefined;
      if (event.type === "content_block_start" && event.content_block?.type === "server_tool_use") inputs.set(index, "");
      if (event.type === "content_block_delta" && delta?.type === "input_json_delta" && inputs.has(index)) inputs.set(index, `${inputs.get(index)}${delta.partial_json ?? ""}`);
      if (event.type === "content_block_delta" && delta?.type === "citations_delta") citations.set(index, [...(citations.get(index) ?? []), delta.citation]);
      if (event.type === "content_block_stop") kept.add(index);
    },
    blocks(): AssistantBlock[] {
      const order = [...kept].sort((a, b) => a - b);
      return collector.blocks().map((block, at) => {
        const index = order[at] as number;
        const input = inputs.get(index) ?? "";
        const cited = citations.get(index);
        return { ...block, ...(input === "" ? {} : { input: JSON.parse(input) as unknown }), ...(cited === undefined ? {} : { citations: cited }) } as AssistantBlock;
      });
    },
  };
}

const endings: Record<string, FilmLineEnded> = { end_turn: "answered", max_tokens: "too-long", model_context_window_exceeded: "too-long", pause_turn: "paused", refusal: "refused" };
const neverSent = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_CONNECT_TIMEOUT"]);

function wasNeverSent(error: unknown): boolean {
  const cause = error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
  return typeof cause?.code === "string" && neverSent.has(cause.code);
}

function pulledBy(block: Record<string, unknown>, tools: readonly unknown[]): number {
  if (block.type === "web_search_tool_result") return Array.isArray(block.content) ? searchTokens : 200;
  const content = isObject(block.content) ? block.content : {};
  if (block.type !== "web_fetch_tool_result" || content.type !== "web_fetch_result") return 200;
  const source = isObject(content.content) && isObject(content.content.source) ? content.content.source : {};
  const cap = Math.max(0, ...tools.map((tool) => (isObject(tool) && whole(tool.max_content_tokens) ? pageTokens(tool.max_content_tokens) : 0)));
  return source.type === "text" ? cap : Math.max(cap, typeof source.data === "string" ? Math.ceil(source.data.length / 4) : 0);
}

async function aboutThinking(response: Response): Promise<boolean> {
  const text = response.status === 400 ? await response.text().catch(() => "") : "";
  if (response.status !== 400) await response.body?.cancel().catch(() => {});
  return /thinking|effort|output_config|bound to a different conversation/i.test(text.slice(0, 4_000));
}

export function filmClaude(settings: FilmClaudeSettings): FilmClaude {
  const model = settings.model ?? filmModel;
  const prices = settings.prices ?? pricesPerMTok[model];
  const clock = settings.clock ?? (() => new Date());
  const now = settings.now ?? (() => performance.now());
  return async (asked, signal) => {
    const nothing = (failed: FilmClaudeFailure, usd = 0): Replied => ({ text: null, stop: null, blocks: [], failed, usd });
    if (signal.aborted) return nothing("cut-off");
    const tools = asked.tools ?? [];
    const hour = tools.length === 0;
    const reach = reachOf(tools);
    if (prices === undefined || reach === null) return nothing("spent");
    const tokens = askedTokens(asked);
    const worst = worstOf(tokens, reach, prices, hour);
    const maxTokens = tokensToAsk(worst, Math.min(settings.purse.left(), asked.most ?? Number.POSITIVE_INFINITY), asked.maxTokens, asked.think, hour ? leastAnswerShare : leastLookUpShare);
    if (maxTokens === null) return nothing("spent");
    const held = worst.fixed + worst.perToken * maxTokens;
    if (!settings.purse.hold(held)) return nothing("spent");
    const rate = dearest(prices, hour);
    const body = filmBody(model, asked, maxTokens);
    const until = now() + asked.ms;
    const limit = AbortSignal.timeout(asked.ms);
    const either = AbortSignal.any([signal, limit]);
    const line = async (began: number, ended: FilmLineEnded, usd: number, used: FilmUsed | null, searches: number) => {
      const entry: FilmLine = { v: filmLogVersion, kind: "film", at: clock().toISOString(), work: settings.work, step: asked.step, model, inputTokens: used === null ? null : used.input + used.writeShort + used.writeHour + used.cacheRead, outputTokens: used?.output ?? null, searches: used?.searches ?? searches, costEstimateUsd: Number(usd.toFixed(6)), ms: Math.max(0, Math.round(now() - began)), ended };
      await settings.record(entry).catch(() => {});
    };
    for (let go = 0; ; go++) {
      const began = now();
      const collector = createFilmCollector();
      const usage: Record<string, unknown> = {};
      let stop: string | null = null;
      let finished = false;
      let broke = false;
      let counted = false;
      let searches = 0;
      let rounds = 1;
      let pulled = 0;
      let after = false;
      let soFar = tokens * rate.input + maxTokens * rate.output;
      const atMost = () => soFar + searches * searchPriceUsd;
      const over = () => atMost() > held + 1e-9;
      const read = createEventReader((event) => {
        collector.take(event);
        if (event.type === "message_start") Object.assign(usage, event.message?.usage);
        if (event.type === "message_delta") {
          stop = event.delta?.stop_reason ?? stop;
          counted ||= event.usage !== undefined;
          for (const [key, value] of Object.entries(event.usage ?? {})) if (value !== null && value !== undefined) usage[key] = value;
        }
        if (event.type === "message_stop") finished = true;
        if (event.type === "error") broke = true;
        if (event.type !== "content_block_start" || event.content_block === undefined) return;
        if (isResult(event.content_block.type)) {
          const more = pulledBy(event.content_block, tools);
          pulled += more;
          if (event.content_block.type === "web_search_tool_result" && more === searchTokens) searches++;
          after = true;
        } else if (after) {
          soFar += (tokens + pulled + rounds * maxTokens) * rate.input + maxTokens * rate.output;
          rounds++;
          after = false;
        }
      });
      const lost = async (failed: FilmClaudeFailure): Promise<Replied> => {
        const usd = Math.max(held, atMost());
        settings.purse.settle(usd);
        await line(began, failed, usd, null, searches);
        return nothing(failed, usd);
      };
      const unbilled = async (ended: FilmLineEnded, failed: FilmClaudeFailure = "claude-failed"): Promise<Replied> => {
        settings.purse.settle(0);
        await line(began, ended, 0, null, 0);
        return nothing(failed);
      };
      const brokenOff = (): FilmClaudeFailure => (!signal.aborted && limit.aborted ? "too-slow" : "cut-off");
      try {
        const response = await fetch(settings.url ?? messagesUrl, { method: "POST", headers: { "x-api-key": settings.apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body, redirect: "error", signal: either });
        if (!response.ok) {
          const wait = retryAfterMs(response.headers.get("retry-after"), clock().getTime());
          if (await aboutThinking(response)) return await unbilled("bad-thinking");
          if (go > 0 || (response.status !== 429 && response.status < 500) || now() + wait >= until) return await unbilled("claude-failed");
          await line(began, "busy", 0, null, 0);
          await pause(wait, either);
          if (!either.aborted) continue;
          settings.purse.settle(0);
          return nothing(brokenOff());
        }
        const decoder = new TextDecoder();
        for await (const chunk of response.body ?? []) {
          read(decoder.decode(chunk, { stream: true }));
          if (over()) return await lost("spent");
        }
        read(decoder.decode());
      } catch (error) {
        if (!finished) return wasNeverSent(error) ? await unbilled("claude-failed") : await lost(error instanceof SyntaxError ? "claude-failed" : brokenOff());
      }
      if (broke) return await lost("claude-failed");
      if (!finished) return await lost(brokenOff());
      let blocks: AssistantBlock[];
      try {
        blocks = collector.blocks();
      } catch {
        return await lost("claude-failed");
      }
      const used = counted ? readUsage(usage, hour, searches) : null;
      const usd = used === null ? held : usedCost(prices, used);
      settings.purse.settle(usd);
      await line(began, endings[stop ?? ""] ?? "other", usd, used, searches);
      return { text: tools.length === 0 ? answerTextOf(blocks) : wordsAfterTools(blocks), stop, blocks, failed: null, usd };
    }
  };
}
