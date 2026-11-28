import type { Ask, Picture } from "./types.js";

export type { Ask } from "./types.js";

export const mediaCallMs = 5_000;
export const replyMostBytes = 8 * 1024 * 1024;
export const posterMostBytes = 2 * 1024 * 1024;
export const mostWhyLength = 80;
export const mostNameLength = 80;
export const mostWhoLength = 40;

export class SourceFailed extends Error {
  status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "SourceFailed";
    this.status = status;
  }
}

function wentWrong(error: unknown, who: string, ms: number): SourceFailed {
  const name = error instanceof Error ? error.name : "";
  return new SourceFailed(name === "TimeoutError" || name === "AbortError" ? `${who} didn't answer within ${ms / 1000} seconds` : `couldn't reach ${who}`);
}

async function readCapped(response: Response, who: string, ms: number, most: number): Promise<Buffer> {
  if (Number(response.headers.get("content-length") ?? "0") > most) {
    await response.body?.cancel().catch(() => undefined);
    throw new SourceFailed(`${who}'s reply was too big`);
  }
  if (response.body === null) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read().catch((error: unknown) => {
      throw wentWrong(error, who, ms);
    });
    if (done) break;
    size += value.byteLength;
    if (size > most) {
      await reader.cancel().catch(() => undefined);
      throw new SourceFailed(`${who}'s reply was too big`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

async function send(url: string, init: { method?: string; headers: Record<string, string>; body?: string }, who: string, refused: (status: number) => string, ask: Ask): Promise<{ response: Response; ms: number }> {
  const fetcher = ask.fetcher ?? fetch;
  const ms = ask.ms ?? mediaCallMs;
  let response: Response;
  try {
    response = await fetcher(url, { ...init, redirect: "error", signal: AbortSignal.timeout(ms) });
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    if (cause.includes("redirect")) throw new SourceFailed(`${who} answered with a redirect, which isn't followed`);
    throw wentWrong(error, who, ms);
  }
  if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
    await response.body?.cancel().catch(() => undefined);
    throw new SourceFailed(`${who} answered with a redirect, which isn't followed`, response.status);
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new SourceFailed(refused(response.status), response.status);
  }
  return { response, ms };
}

export async function askJson(url: string, init: { method?: string; headers: Record<string, string>; body?: string }, who: string, refused: (status: number) => string, ask: Ask): Promise<unknown> {
  const { response, ms } = await send(url, init, who, refused, ask);
  const text = (await readCapped(response, who, ms, replyMostBytes)).toString("utf8");
  try {
    return JSON.parse(text);
  } catch {
    throw new SourceFailed(`${who}'s reply wasn't JSON`);
  }
}

export async function askPicture(url: string, headers: Record<string, string>, who: string, ask: Ask): Promise<Picture> {
  const { response, ms } = await send(url, { headers }, who, (status) => `${who} had no picture (${status})`, ask);
  const type = (response.headers.get("content-type") ?? "").trim().toLowerCase();
  if (!type.startsWith("image/") || !/^image\/[a-z0-9.+-]{1,40}$/.test(type.split(";")[0].trim())) {
    await response.body?.cancel().catch(() => undefined);
    throw new SourceFailed(`${who}'s picture wasn't an image`);
  }
  const body = await readCapped(response, who, ms, posterMostBytes);
  if (body.byteLength === 0) throw new SourceFailed(`${who}'s picture was empty`);
  return { type: type.split(";")[0].trim(), body: new Uint8Array(body) };
}

export async function askReply(url: string, init: { method?: string; headers: Record<string, string>; body?: string }, who: string, ask: Ask): Promise<{ status: number; body: unknown }> {
  const fetcher = ask.fetcher ?? fetch;
  const ms = ask.ms ?? mediaCallMs;
  let response: Response;
  try {
    response = await fetcher(url, { ...init, redirect: "error", signal: AbortSignal.timeout(ms) });
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    if (cause.includes("redirect")) throw new SourceFailed(`${who} answered with a redirect, which isn't followed`);
    throw wentWrong(error, who, ms);
  }
  if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
    await response.body?.cancel().catch(() => undefined);
    throw new SourceFailed(`${who} answered with a redirect, which isn't followed`, response.status);
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    return { status: response.status, body: undefined };
  }
  let text: string;
  try {
    text = (await readCapped(response, who, ms, replyMostBytes)).toString("utf8");
  } catch (error) {
    if (error instanceof SourceFailed && error.status === null) error.status = response.status;
    throw error;
  }
  try {
    return { status: response.status, body: JSON.parse(text) };
  } catch {
    throw new SourceFailed(`${who}'s reply wasn't JSON`, response.status);
  }
}

export function fitWhy(text: string): string {
  return text.length <= mostWhyLength && !/[^\x20-\x7E]/.test(text) ? text : "couldn't check";
}

export function whyOf(error: unknown, who: string): string {
  return fitWhy(error instanceof SourceFailed ? error.message : `couldn't read ${who}`);
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function tidyText(value: unknown, most: number): string {
  if (typeof value !== "string") return "";
  const flat = value.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\u034f\u115f\u1160\u3164\uffa0\u2800\ufeff]+/gu, " ").replace(/\s+/g, " ").trim();
  let cut = "";
  for (const one of flat) {
    if (cut.length + one.length > most) break;
    cut += one;
  }
  return cut.trim();
}

export function tidyName(value: unknown): string {
  return tidyText(value, mostNameLength);
}

export function tidyWho(value: unknown): string | null {
  return tidyText(value, mostWhoLength) || null;
}

export function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}
