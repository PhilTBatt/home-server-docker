import { lookup } from "node:dns/promises";
import type { IncomingMessage } from "node:http";
import { isIPv4 } from "node:net";

export const proxyFreshMs = 5_000;
export const proxyLookupMs = 1_000;
export const proxyWarnMs = 60_000;
export const proxyStuckMs = 60_000;
export const proxyMostUnanswered = 2;
export const forwardedHeaders = ["x-forwarded-for", "x-forwarded-proto", "x-forwarded-host"] as const;
export const proxyFound = "the proxy's address was looked up";
export const proxyNotFound = "TRUSTED_PROXY's name has no address, so nothing is trusted as the proxy: with LOGIN_GUARD on, logins are refused as plain http until it has one";
export const proxyIgnored = "forwarded headers from an address that isn't the proxy's were ignored";
export const proxyGivenUp = "a look-up of TRUSTED_PROXY's name still hadn't answered after a minute, so it's no longer waited on and one new look-up was started";

export type ProxyFacts = { addresses: number } | { ignored: number } | { givenUp: number };
export type ProxyLookup = (name: string) => Promise<string[]>;
export type ProxyTrust = {
  trusts(address: string | undefined): boolean;
  fresh(): Promise<void>;
  ignored(): void;
};

export function throughProxy(raw: Pick<IncomingMessage, "rawHeaders">): boolean {
  return raw.rawHeaders.some((name, at) => at % 2 === 0 && (forwardedHeaders as readonly string[]).includes(name.toLowerCase()));
}

export function plainAddress(text: string): string {
  const lower = text.toLowerCase();
  return lower.startsWith("::ffff:") && isIPv4(lower.slice(7)) ? lower.slice(7) : lower;
}

export async function systemLookup(name: string): Promise<string[]> {
  return (await lookup(name, { all: true })).map((found) => found.address);
}

export function createProxyTrust(options: { name: string; lookup?: ProxyLookup; now?: () => number; log?: (level: "info" | "warn", facts: ProxyFacts, message: string) => void; waitMs?: number }): ProxyTrust {
  const find = options.lookup ?? systemLookup;
  const now = options.now ?? (() => Date.now());
  const log = options.log ?? (() => {});
  const waitMs = options.waitMs ?? proxyLookupMs;
  let addresses = new Set<string>();
  let logged: string | null = null;
  let lookedAt: number | null = null;
  let looking: Promise<void> | undefined;
  let ignored = 0;
  let warnedAt: number | null = null;
  let unsettled: Promise<void> = Promise.resolve();
  let unsettledFrom: { at: number } | null = null;
  let unanswered = 0;
  let givenUp = 0;

  async function look(): Promise<void> {
    let found: string[] = [];
    let timer: NodeJS.Timeout | undefined;
    try {
      const late = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("too slow")), waitMs);
        timer.unref();
      });
      if (unsettledFrom !== null && now() - unsettledFrom.at >= proxyStuckMs && unanswered < proxyMostUnanswered) {
        givenUp++;
        log("warn", { givenUp }, proxyGivenUp);
      } else await Promise.race([unsettled, late]);
      const answer = find(options.name);
      unanswered++;
      const asked = { at: now() };
      unsettledFrom = asked;
      const settle = () => {
        unanswered--;
        if (unsettledFrom === asked) unsettledFrom = null;
      };
      unsettled = answer.then(settle, settle);
      found = (await Promise.race([answer, late])).map(plainAddress);
    } catch {
      found = [];
    } finally {
      clearTimeout(timer);
    }
    addresses = new Set(found);
    lookedAt = now();
    const shown = [...addresses].sort().join(" ");
    if (shown === logged) return;
    logged = shown;
    if (addresses.size === 0) log("warn", { addresses: 0 }, proxyNotFound);
    else log("info", { addresses: addresses.size }, proxyFound);
  }

  return {
    trusts(address) {
      return address !== undefined && addresses.has(plainAddress(address));
    },
    fresh() {
      if (lookedAt !== null && now() - lookedAt < proxyFreshMs) return Promise.resolve();
      looking ??= look().finally(() => {
        looking = undefined;
      });
      return looking;
    },
    ignored() {
      ignored++;
      const at = now();
      if (warnedAt !== null && at - warnedAt < proxyWarnMs) return;
      warnedAt = at;
      log("warn", { ignored }, proxyIgnored);
      ignored = 0;
    },
  };
}
