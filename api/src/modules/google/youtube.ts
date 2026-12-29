import type { SourceState } from "../beszel/types.js";
import { accountName, askGoogle, GoogleProblem, type Fetcher, type GoogleAuth, type GoogleLog } from "./auth.js";
import { apiSwitchedOff } from "./gmail.js";
import { youtubeScope, type GoogleAccountId } from "./settings.js";

export const subscriptionsUrl = "https://www.googleapis.com/youtube/v3/subscriptions";
export const subscribedMost = 25;
export const subscriptionFields = "items/snippet/resourceId";
export const subscriptionsKeepMs = 60 * 60_000;
export const subscriptionsFailedKeepMs = 5 * 60_000;
export const addYoutube = "sign out on google.html, then sign in again and tick every box";
export const youtubeApiOff = "The YouTube Data API v3 isn't enabled in the Google Cloud project: enable it under APIs & Services, Library";
export const noYoutubeAccount = "No Google account is signed in with YouTube: open google.html on the hub and sign in, ticking every box";

export type SubscribedAccount = { id: GoogleAccountId; label: string | null; state: "ok" | "failed" | "no-access"; why: string | null; channels: number };
export type SubscriptionsRead = { source: SourceState; at: string | null; accounts: SubscribedAccount[]; channels: string[] };
export type Subscriptions = { read(): Promise<SubscriptionsRead>; token(): Promise<string | null>; forget?(): void };

const channelPattern = /^UC[0-9A-Za-z_-]{22}$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function subscriptionsAddress(): string {
  return `${subscriptionsUrl}?${new URLSearchParams({ part: "snippet", mine: "true", maxResults: String(subscribedMost), fields: subscriptionFields }).toString()}`;
}

export function readSubscribed(body: unknown): string[] | null {
  if (!isObject(body) || (body.items !== undefined && !Array.isArray(body.items))) return null;
  const items = Array.isArray(body.items) ? body.items : [];
  const ids = items.slice(0, subscribedMost).flatMap((one) => {
    if (!isObject(one) || !isObject(one.snippet) || !isObject(one.snippet.resourceId)) return [];
    const { kind, channelId } = one.snippet.resourceId;
    return kind === "youtube#channel" && typeof channelId === "string" && channelPattern.test(channelId) ? [channelId] : [];
  });
  return [...new Set(ids)];
}

function reasonsOf(body: unknown): string[] {
  if (!isObject(body) || !isObject(body.error)) return [];
  const error = body.error;
  return [...(Array.isArray(error.errors) ? error.errors : []), ...(Array.isArray(error.details) ? error.details : [])].map((one) => (isObject(one) && typeof one.reason === "string" ? one.reason : ""));
}

export function withYoutube(scopes: readonly string[]): boolean {
  return scopes.includes(youtubeScope);
}

export type SubscriptionsOptions = { auth: GoogleAuth; fetcher?: Fetcher; now?: () => number; log?: GoogleLog; ms?: number };

export function createSubscriptions(options: SubscriptionsOptions): Subscriptions {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => Date.now());
  const log = options.log ?? (() => undefined);
  const ms = options.ms ?? 8_000;
  let kept: { read: SubscriptionsRead; until: number; who: string } | null = null;
  let going: { who: string; read: Promise<SubscriptionsRead> } | null = null;

  async function ask(id: GoogleAccountId): Promise<string[]> {
    for (let attempt = 0; ; attempt += 1) {
      const token = await options.auth.accessToken(id);
      const answer = await askGoogle(fetcher, subscriptionsAddress(), { method: "GET", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } }, ms);
      if (answer.status === 401 && attempt === 0) {
        options.auth.forgetAccess(id);
        continue;
      }
      const reasons = reasonsOf(answer.body);
      if (answer.status === 403 && apiSwitchedOff(answer.body)) throw new GoogleProblem(502, youtubeApiOff);
      if (answer.status === 403 && reasons.some((reason) => reason === "quotaExceeded" || reason === "dailyLimitExceeded" || reason === "rateLimitExceeded")) throw new GoogleProblem(429, "YouTube's daily quota for the hub's Google Cloud project is used up");
      if (answer.status === 403 && reasons.some((reason) => reason === "accountClosed" || reason === "accountSuspended")) throw new GoogleProblem(502, `YouTube says ${accountName(id)}'s YouTube account is closed or suspended`);
      if (answer.status === 403) throw new GoogleProblem(403, `Google refused to share ${accountName(id)}'s YouTube subscriptions: ${addYoutube}`);
      if (answer.status === 404) throw new GoogleProblem(502, `${accountName(id).replace(/^./, (first) => first.toUpperCase())} has no YouTube channel, so it has no subscriptions to read`);
      if (answer.status === 429) throw new GoogleProblem(429, "Google asked the hub to slow down");
      if (answer.status !== 200) throw new GoogleProblem(502, `YouTube answered ${answer.status}`);
      const ids = readSubscribed(answer.body);
      if (ids === null) throw new GoogleProblem(502, "YouTube's reply wasn't a list of subscriptions");
      return ids;
    }
  }

  async function fetchAll(): Promise<SubscriptionsRead> {
    const at = now();
    const accounts = await options.auth.accounts();
    const states: SubscribedAccount[] = [];
    const lists: string[][] = [];
    for (const account of accounts) {
      if (!withYoutube(account.scopes)) {
        const name = accountName(account.id).replace(/^./, (first) => first.toUpperCase());
        states.push({ id: account.id, label: account.label, state: "no-access", why: `${name} was signed in without YouTube: ${addYoutube}`, channels: 0 });
        continue;
      }
      const started = now();
      try {
        const ids = await ask(account.id);
        lists.push(ids);
        states.push({ id: account.id, label: account.label, state: "ok", why: null, channels: ids.length });
        log(`google: read ${ids.length} YouTube subscriptions for account ${account.id} in ${Math.round(now() - started)} ms`);
      } catch (error) {
        const why = error instanceof GoogleProblem ? error.message : "Something went wrong reading the YouTube subscriptions";
        states.push({ id: account.id, label: account.label, state: error instanceof GoogleProblem && error.status === 403 ? "no-access" : "failed", why, channels: 0 });
        log(`google: reading account ${account.id}'s YouTube subscriptions failed (${error instanceof GoogleProblem ? error.status : "unknown"}) after ${Math.round(now() - started)} ms`);
      }
    }
    const channels = [...new Set(Array.from({ length: Math.max(0, ...lists.map((one) => one.length)) }, (_, at) => lists.flatMap((one) => one.slice(at, at + 1))).flat())];
    const okCount = states.filter((one) => one.state === "ok").length;
    const source: SourceState = accounts.length === 0 ? { state: "failed", why: noYoutubeAccount } : okCount === 0 ? { state: "failed", why: states[0]?.why ?? "The YouTube subscriptions couldn't be read" } : { state: "ok", why: null };
    return { source, at: okCount === 0 ? null : new Date(at).toISOString(), accounts: states, channels: channels.slice(0, subscribedMost) };
  }

  return {
    async read() {
      const who = (await options.auth.accounts()).map((one) => `${one.id} ${one.signedInAt} ${withYoutube(one.scopes)}`).join(",");
      if (kept === null || kept.until <= now() || kept.who !== who) {
        if (going === null || going.who !== who) {
          const asking = { who, read: fetchAll() };
          going = asking;
          void asking.read.finally(() => {
            if (going === asking) going = null;
          }).catch(() => undefined);
        }
        const read = await going.read;
        const failed = read.source.state !== "ok" || read.accounts.some((one) => one.state === "failed");
        kept = { read, until: now() + (failed ? subscriptionsFailedKeepMs : subscriptionsKeepMs), who };
      }
      return kept.read;
    },
    async token() {
      const account = (await options.auth.accounts()).find((one) => withYoutube(one.scopes));
      return account === undefined ? null : options.auth.accessToken(account.id);
    },
    forget() {
      kept = null;
    },
  };
}
