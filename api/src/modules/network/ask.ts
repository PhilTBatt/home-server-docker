export const networkCallMs = 5_000;
export const replyMostBytes = 8 * 1024 * 1024;

export class SourceFailed extends Error {
  status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "SourceFailed";
    this.status = status;
  }
}

export type Ask = { fetcher?: typeof fetch; ms?: number };

function wentWrong(error: unknown, who: string, ms: number): SourceFailed {
  const name = error instanceof Error ? error.name : "";
  return new SourceFailed(name === "TimeoutError" || name === "AbortError" ? `${who} didn't answer within ${ms / 1000} seconds` : `couldn't reach ${who}`);
}

async function readCapped(response: Response, who: string, ms: number): Promise<string> {
  if (Number(response.headers.get("content-length") ?? "0") > replyMostBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new SourceFailed(`${who}'s reply was too big`);
  }
  if (response.body === null) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read().catch((error: unknown) => {
      throw wentWrong(error, who, ms);
    });
    if (done) break;
    size += value.byteLength;
    if (size > replyMostBytes) {
      await reader.cancel().catch(() => undefined);
      throw new SourceFailed(`${who}'s reply was too big`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function askJson(url: string, init: { method?: string; headers: Record<string, string>; body?: string }, who: string, refused: (status: number) => string, ask: Ask): Promise<unknown> {
  const fetcher = ask.fetcher ?? fetch;
  const ms = ask.ms ?? networkCallMs;
  let response: Response;
  try {
    response = await fetcher(url, { ...init, redirect: "error", signal: AbortSignal.timeout(ms) });
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    if (cause.includes("redirect")) throw new SourceFailed(`${who} answered with a redirect, which isn't followed`);
    throw wentWrong(error, who, ms);
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new SourceFailed(refused(response.status), response.status);
  }
  const text = await readCapped(response, who, ms);
  try {
    return JSON.parse(text);
  } catch {
    throw new SourceFailed(`${who}'s reply wasn't JSON`);
  }
}

export function whyOf(error: unknown, who: string): string {
  return error instanceof SourceFailed ? error.message : `couldn't read ${who}`;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
