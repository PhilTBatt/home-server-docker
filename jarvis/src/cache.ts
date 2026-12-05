import type { Prices } from "./prices.js";

export const cacheLifetimes = ["5m", "1h"] as const;
export type CacheLifetime = (typeof cacheLifetimes)[number];
export type LongCache = Exclude<CacheLifetime, "5m">;

export const sdkCacheVariable = "CLAUDE_CODE_PROMPT_CACHE_TTL";
export const hourWriteTimesInput = 2;
export const cacheSwitchWord = "hour";
export const cacheLine = "Cache: Claude keeps his instructions for an hour after each use (JARVIS_CACHE=1h), and writing them costs twice the input price, not 1.25 times";

export function cacheControl(lifetime?: LongCache): { type: "ephemeral"; ttl?: LongCache } {
  return lifetime === undefined ? { type: "ephemeral" } : { type: "ephemeral", ttl: lifetime };
}

export function cacheEnv(lifetime?: LongCache): Record<string, string> {
  return lifetime === undefined ? {} : { [sdkCacheVariable]: lifetime };
}

export function cachePrices(prices: Prices | undefined, lifetime?: LongCache): Prices | undefined {
  if (prices === undefined || lifetime === undefined) return prices;
  return { ...prices, cacheWrite: prices.input * hourWriteTimesInput, longCacheWrite: prices.longInput * hourWriteTimesInput };
}
