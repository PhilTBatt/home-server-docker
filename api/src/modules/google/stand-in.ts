import { calendarScope } from "./settings.js";

export type SeenRequest = { method: string; url: URL; headers: Record<string, string>; body: string; redirect: string | undefined; signal: boolean };
export type StandInReply = { status: number; body?: unknown; text?: string };
export type StandInHandler = (request: SeenRequest) => StandInReply | Promise<StandInReply>;

export const standInClientId = "123456789012-abcdefghij0123456789klmnopqrstuv.apps.googleusercontent.com";
export const standInSecret = "GOCSPX-standInSecretNotReal0001";
export const standInSettings = { on: true as const, clientId: standInClientId, clientSecret: standInSecret, scopes: [calendarScope], calendar: true, gmail: false, youtube: false };

export function grantReply(access: string, refresh: string | null, scope = calendarScope, expiresIn = 3599): StandInReply {
  return { status: 200, body: { access_token: access, token_type: "Bearer", expires_in: expiresIn, scope, ...(refresh === null ? {} : { refresh_token: refresh }) } };
}

export function standInGoogle(handle: StandInHandler) {
  const seen: SeenRequest[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => {
      headers[key] = value;
    });
    const request: SeenRequest = { method: init?.method ?? "GET", url, headers, body: typeof init?.body === "string" ? init.body : "", redirect: init?.redirect, signal: init?.signal instanceof AbortSignal };
    seen.push(request);
    const reply = await handle(request);
    const text = reply.text ?? (reply.body === undefined ? "" : JSON.stringify(reply.body));
    return new Response(text, { status: reply.status });
  };
  return { fetcher, seen };
}

export function formOf(request: SeenRequest): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(request.body));
}
