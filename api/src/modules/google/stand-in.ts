import { calendarScope } from "./settings.js";

export type SeenRequest = { method: string; url: URL; headers: Record<string, string>; body: string; redirect: string | undefined; signal: boolean };
export type StandInReply = { status: number; body?: unknown; text?: string; headers?: Record<string, string> };
export type StandInHandler = (request: SeenRequest) => StandInReply | Promise<StandInReply>;

export const standInClientId = "123456789012-abcdefghij0123456789klmnopqrstuv.apps.googleusercontent.com";
export const standInSecret = "GOCSPX-standInSecretNotReal0001";
export const standInSettings = { on: true as const, clientId: standInClientId, clientSecret: standInSecret, scopes: [calendarScope], calendar: true, gmail: false, youtube: false };

export function grantReply(access: string, refresh: string | null, scope = calendarScope, expiresIn = 3599): StandInReply {
  return { status: 200, body: { access_token: access, token_type: "Bearer", expires_in: expiresIn, scope, ...(refresh === null ? {} : { refresh_token: refresh }) } };
}

function orStopped<T>(work: Promise<T>, signal: AbortSignal | null): Promise<T> {
  if (signal === null) return work;
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
    void work.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

export function standInGoogle(handle: StandInHandler) {
  const seen: SeenRequest[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    init?.signal?.throwIfAborted();
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => {
      headers[key] = value;
    });
    const request: SeenRequest = { method: init?.method ?? "GET", url, headers, body: typeof init?.body === "string" ? init.body : "", redirect: init?.redirect, signal: init?.signal instanceof AbortSignal };
    seen.push(request);
    const reply = await orStopped(Promise.resolve().then(() => handle(request)), init?.signal ?? null);
    const text = reply.text ?? (reply.body === undefined ? "" : JSON.stringify(reply.body));
    return new Response(text === "" ? null : text, { status: reply.status, headers: reply.headers });
  };
  return { fetcher, seen };
}

export function formOf(request: SeenRequest): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(request.body));
}
