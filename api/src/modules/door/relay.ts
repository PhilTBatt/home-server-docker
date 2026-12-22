import { createHash, randomBytes } from "node:crypto";
import { cappedText } from "../../capped.js";
import type { CloseReply, Opener } from "./machine.js";

export const relayTimeoutMs = 800;
export const relayReplyMost = 4 * 1024;
export const relayUser = "admin";

export type RelayDeps = { host: string; password?: string; fetcher?: typeof fetch; timeoutMs?: number; cnonce?: () => string };

function sha(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export function digestParts(header: string | null): { realm: string; nonce: string } | null {
  if (header === null || header.length > 1024 || !/^Digest /i.test(header) || !/algorithm=SHA-256/i.test(header)) return null;
  const realm = /realm="([A-Za-z0-9._-]{1,80})"/.exec(header);
  const nonce = /nonce="([A-Za-z0-9._=+/-]{1,200})"/.exec(header);
  return realm === null || nonce === null ? null : { realm: realm[1], nonce: nonce[1] };
}

export function digestHeader(parts: { realm: string; nonce: string }, password: string, uri: string, cnonce: string): string {
  const nc = "00000001";
  const ha1 = sha(`${relayUser}:${parts.realm}:${password}`);
  const ha2 = sha(`GET:${uri}`);
  const response = sha(`${ha1}:${parts.nonce}:${nc}:${cnonce}:auth:${ha2}`);
  return `Digest username="${relayUser}", realm="${parts.realm}", nonce="${parts.nonce}", uri="${uri}", algorithm=SHA-256, qop=auth, nc=${nc}, cnonce="${cnonce}", response="${response}"`;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function createHoldRelay(deps: RelayDeps): Opener {
  const fetcher = deps.fetcher ?? ((input, init) => fetch(input, init));
  const timeoutMs = deps.timeoutMs ?? relayTimeoutMs;
  const cnonce = deps.cnonce ?? (() => randomBytes(8).toString("hex"));
  let released = false;

  async function ask(uri: string): Promise<Record<string, unknown> | null> {
    const signal = AbortSignal.timeout(timeoutMs);
    const url = `http://${deps.host}${uri}`;
    try {
      let reply = await fetcher(url, { signal, redirect: "error" });
      if (reply.status === 401 && deps.password !== undefined) {
        const parts = digestParts(reply.headers.get("www-authenticate"));
        await reply.body?.cancel().catch(() => undefined);
        if (parts === null) return null;
        reply = await fetcher(url, { signal, redirect: "error", headers: { authorization: digestHeader(parts, deps.password, uri, cnonce()) } });
      }
      if (reply.status !== 200) {
        await reply.body?.cancel().catch(() => undefined);
        return null;
      }
      const body: unknown = JSON.parse(await cappedText(reply, relayReplyMost));
      return isObject(body) ? body : null;
    } catch {
      return null;
    }
  }

  async function hold(): Promise<boolean> {
    const reply = await ask("/rpc/Switch.Set?id=0&on=false");
    if (reply === null || typeof reply.was_on !== "boolean") return false;
    released = false;
    return true;
  }

  return {
    open: hold,
    stop: hold,
    async close(leaseMs): Promise<CloseReply> {
      const reply = await ask(leaseMs === null ? "/rpc/Switch.Set?id=0&on=true" : `/rpc/Switch.Set?id=0&on=true&toggle_after=${Math.max(1, Math.round(leaseMs / 1000))}`);
      if (reply === null || typeof reply.was_on !== "boolean") return "silent";
      if (!reply.was_on && released) return "reopened";
      released = true;
      return "ok";
    },
    async state() {
      const reply = await ask("/rpc/Switch.GetStatus?id=0");
      return reply === null || typeof reply.output !== "boolean" ? null : { holding: !reply.output };
    },
  };
}
