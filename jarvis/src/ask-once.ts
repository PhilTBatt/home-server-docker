import { askDirect, type ImageBlock, type TextBlock } from "./direct.js";
import { answerCost, type Prices } from "./prices.js";
import { pause } from "./wake.js";

export const askOnceMs = 90_000;
export const askAgainMs = 1_500;

export type AskOnceRequest = { system: string; question: string | (ImageBlock | TextBlock)[]; maxTokens: number };
export type AskedOnce = { text: string; ms: number; tries: number; inputTokens: number; outputTokens: number; costEstimateUsd: number | null; cut?: true };
export type AskOnce = (request: AskOnceRequest, signal: AbortSignal) => Promise<AskedOnce>;
export type AskOnceSettings = { apiKey: string; model: string; now: () => number; prices?: Prices; skipThinking?: boolean; url?: string; timeoutMs?: number; againMs?: number };

export const cutOffWhy = "Claude's answer was cut off";

export function worthAnotherTry(error: unknown): boolean {
  return error instanceof Error && (error.message === "Couldn't reach the API" || /^The API replied (429|5\d\d)\b/.test(error.message));
}

export function askClaudeOnce(settings: AskOnceSettings): AskOnce {
  return async (request, signal) => {
    const began = settings.now();
    const once = () => askDirect({ apiKey: settings.apiKey, ...(settings.url === undefined ? {} : { url: settings.url }), model: settings.model, system: request.system, question: request.question, maxTokens: request.maxTokens, thinkingOff: settings.skipThinking === true, now: settings.now, timeoutMs: settings.timeoutMs ?? askOnceMs, signal });
    let tries = 1;
    const answer = await once().catch(async (error: unknown) => {
      if (signal.aborted || !worthAnotherTry(error)) throw error;
      await pause(settings.againMs ?? askAgainMs, signal);
      tries = 2;
      return once();
    });
    const used = { input: answer.inputTokens, cacheWrite: answer.cacheWriteTokens, cacheRead: answer.cacheReadTokens, output: answer.outputTokens };
    return { text: answer.text, ms: Math.max(0, Math.round(settings.now() - began)), tries, inputTokens: used.input + used.cacheWrite + used.cacheRead, outputTokens: used.output, costEstimateUsd: settings.prices === undefined ? null : answerCost(settings.prices, used), ...(answer.stopReason === "max_tokens" ? { cut: true } : {}) };
  };
}
