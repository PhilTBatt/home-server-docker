import { readCapped, waitUntil } from "../catchup/github.js";
import type { XboxBudget } from "./types.js";

export const xboxBases = ["https://xbl.io/api/v2", "https://api.xbl.io/v2"] as const;
export type XboxBase = (typeof xboxBases)[number];
export const defaultXboxBase: XboxBase = xboxBases[0];
export const xboxCallMs = 5_000;
export const xboxReplyMostBytes = 2 * 1024 * 1024;

export const xboxPaths = {
  account: /^\/account$/,
  presence: /^\/\d{1,20}\/presence$/,
  titleHistory: /^\/player\/titleHistory$/,
  achievements: /^\/achievements\/player\/\d{1,20}\/\d{1,12}$/,
  friends: /^\/friends$/,
} as const;

export const xboxWhys = {
  notYet: "The hub is reading Xbox for the first time",
  waiting: "OpenXBL asked the hub to wait, so it's waiting before asking again",
  budget: "The hub's hourly budget of Xbox calls is used up, so it's waiting",
  notListed: "That Xbox address isn't on the hub's read-only list, so it wasn't asked",
  keyRefused: "OpenXBL refused the key (401 or 403): check XBOX_API_KEY on xbl.io",
  tooOften: (status: number) => `OpenXBL refused the read (${status}) for asking too often`,
  notFound: "OpenXBL says there's no such thing (404)",
  replied: (status: number) => `OpenXBL replied ${status}`,
  oddAccount: "OpenXBL's answer about the account wasn't what the hub expected",
  oddReply: "OpenXBL's reply wasn't what the hub expected",
  slow: "OpenXBL didn't answer within 5 seconds",
  unreachable: "couldn't reach OpenXBL",
  tooBig: "OpenXBL's reply was too big",
  redirect: "OpenXBL answered with a redirect, which isn't followed",
  notJson: "OpenXBL's reply wasn't JSON",
  unknown: "couldn't read Xbox",
} as const;

export class XboxAskFailed extends Error {
  status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "XboxAskFailed";
    this.status = status;
  }
}

export function validXboxBase(text: unknown): text is XboxBase {
  return xboxBases.some((base) => base === text);
}

export function listedPath(path: unknown, base: XboxBase = defaultXboxBase): path is string {
  if (!validXboxBase(base)) return false;
  if (typeof path !== "string" || path.length > 120) return false;
  if (!Object.values(xboxPaths).some((pattern) => pattern.test(path))) return false;
  const root = new URL(base);
  const url = new URL(`${base}${path}`);
  return url.protocol === "https:" && url.host === root.host && url.pathname === `${root.pathname}${path}` && url.search === "" && url.hash === "";
}

export function xboxUrl(path: string, base: XboxBase = defaultXboxBase): string {
  if (!listedPath(path, base)) throw new XboxAskFailed(xboxWhys.notListed);
  return `${base}${path}`;
}

export function refusedWhy(status: number): string {
  if (status === 429) return xboxWhys.tooOften(status);
  if (status === 401 || status === 403) return xboxWhys.keyRefused;
  if (status === 404) return xboxWhys.notFound;
  return xboxWhys.replied(status);
}

export type XboxAsk = { key: string; base?: XboxBase; budget: XboxBudget; fetcher?: typeof fetch; ms?: number; now?: () => number; pausedUntil: () => number | null; pause: (until: number) => void };

export async function askXbox(path: string, ask: XboxAsk): Promise<unknown> {
  const url = xboxUrl(path, ask.base ?? defaultXboxBase);
  const now = ask.now ?? (() => Date.now());
  const paused = ask.pausedUntil();
  if (paused !== null && now() < paused) throw new XboxAskFailed(xboxWhys.waiting);
  if (!ask.budget.take()) throw new XboxAskFailed(xboxWhys.budget);
  const fetcher = ask.fetcher ?? fetch;
  const ms = ask.ms ?? xboxCallMs;
  let response: Response;
  try {
    response = await fetcher(url, { method: "GET", headers: { accept: "application/json", "accept-language": "en-GB", "x-authorization": ask.key, "user-agent": "home-hub" }, redirect: "error", signal: AbortSignal.timeout(ms) });
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    if (cause.includes("redirect")) throw new XboxAskFailed(xboxWhys.redirect);
    const name = error instanceof Error ? error.name : "";
    throw new XboxAskFailed(name === "TimeoutError" || name === "AbortError" ? xboxWhys.slow : xboxWhys.unreachable);
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    const until = waitUntil(response, now());
    if (until !== null) ask.pause(until);
    throw new XboxAskFailed(refusedWhy(response.status), response.status);
  }
  if (response.headers.get("x-ratelimit-remaining") === "0") {
    const until = waitUntil(new Response(null, { status: 429, headers: response.headers }), now());
    if (until !== null) ask.pause(until);
  }
  let text: string;
  try {
    text = await readCapped(response, ms, xboxReplyMostBytes);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    throw new XboxAskFailed(message.includes("too big") ? xboxWhys.tooBig : message.includes("didn't answer") ? xboxWhys.slow : xboxWhys.unreachable);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new XboxAskFailed(xboxWhys.notJson);
  }
}
