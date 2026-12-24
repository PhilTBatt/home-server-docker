import type { SourceState } from "../beszel/types.js";
import { accountName, askGoogle, GoogleProblem, type Fetcher, type GoogleAuth, type GoogleLog } from "./auth.js";
import { cleanText } from "./calendar.js";
import { gmailScope, hasScope, oldGmailScope, type GoogleAccountId } from "./settings.js";

export const gmailHost = "gmail.googleapis.com";
export const gmailBase = `https://${gmailHost}/gmail/v1/users/me`;
export const inboxUrl = `${gmailBase}/labels/INBOX`;
export const listUrl = `${gmailBase}/messages`;
export const mailListed = 15;
export const mailAtOnce = 5;
export const mailKeepMs = 2 * 60_000;
export const mailFailedKeepMs = 60_000;
export const senderMost = 60;
export const subjectMost = 100;
export const unreadMost = 1_000_000;
export const inboxFields = "messagesUnread";
export const listFields = "messages(id)";
export const messageFields = "id,internalDate,payload/headers";
export const addGmail = "sign out, then sign in again and tick every box";
export const narrowGmail = "sign out, then sign in again and tick every box";

export type MailMessage = { id?: string; from: string | null; subject: string | null; at: string | null };
export type MailAccount = { id: GoogleAccountId; label: string | null; state: "ok" | "failed" | "no-access"; why: string | null; unread: number | null; messages: MailMessage[]; more: number };
export type MailRead = { source: SourceState; at: string | null; accounts: MailAccount[] };
export type SubjectsRead = { source: SourceState; at: string | null; accounts: (Omit<MailAccount, "messages"> & { messages: Omit<MailMessage, "id" | "from">[] })[] };
export type CountsRead = { source: SourceState; at: string | null; countsOnly: true; accounts: Omit<MailAccount, "messages" | "more">[] };
export type Mail = { read(): Promise<MailRead>; held?(): { messages: number; at: string | null } | null; forget?(): void };

const idPattern = /^[A-Za-z0-9_-]{1,64}$/;
const encodedWord = /=\?([A-Za-z0-9_:.-]{1,40})(?:\*[A-Za-z0-9-]{1,20})?\?([BbQq])\?([^?\s]{0,1000})\?=/g;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decoderFor(charset: string): TextDecoder | null {
  try {
    return new TextDecoder(charset);
  } catch {
    return null;
  }
}

function bytesOf(kind: string, data: string): Uint8Array {
  if (kind === "B" || kind === "b") return Buffer.from(data, "base64");
  const bytes: number[] = [];
  for (let i = 0; i < data.length; i += 1) {
    const char = data[i];
    if (char === "_") bytes.push(0x20);
    else if (char === "=" && /^[0-9A-Fa-f]{2}$/.test(data.slice(i + 1, i + 3))) {
      bytes.push(parseInt(data.slice(i + 1, i + 3), 16));
      i += 2;
    } else bytes.push(char.charCodeAt(0) & 0xff);
  }
  return Uint8Array.from(bytes);
}

export function decodeWords(text: string): string {
  let out = "";
  let at = 0;
  let held: { charset: string; bytes: Uint8Array[] } | null = null;
  const finish = () => {
    if (held !== null) out += decoderFor(held.charset)?.decode(Buffer.concat(held.bytes)) ?? "";
    held = null;
  };
  for (const found of text.matchAll(encodedWord)) {
    const between = text.slice(at, found.index);
    const [whole, name, kind, data] = found;
    const charset = name.toLowerCase();
    if (held === null || between.trim() !== "") {
      finish();
      out += between;
    }
    if (decoderFor(charset) === null) {
      finish();
      out += whole;
    } else {
      if (held !== null && held.charset !== charset) finish();
      held ??= { charset, bytes: [] };
      held.bytes.push(bytesOf(kind, data));
    }
    at = found.index + whole.length;
  }
  finish();
  return out + text.slice(at);
}

export function senderOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = decodeWords(value).trim();
  const angled = /^(.*?)(?<!\s)\s*<([^<>]*)>\s*$/.exec(text);
  if (angled !== null) {
    const name = angled[1].trim().replace(/^"(.*)"$/, "$1").replace(/\\(.)/g, "$1").trim();
    return cleanText(name !== "" ? name : angled[2], senderMost);
  }
  return cleanText(text.replace(/^"(.*)"$/, "$1"), senderMost);
}

export function subjectOf(value: unknown): string | null {
  return typeof value === "string" ? cleanText(decodeWords(value), subjectMost) : null;
}

function headerOf(headers: unknown[], name: string): unknown {
  const found = headers.find((one) => isObject(one) && typeof one.name === "string" && one.name.toLowerCase() === name);
  return isObject(found) ? found.value : undefined;
}

export function readMessage(body: unknown): MailMessage | null {
  if (!isObject(body) || typeof body.id !== "string") return null;
  const headers = isObject(body.payload) && Array.isArray(body.payload.headers) ? body.payload.headers : [];
  const ms = typeof body.internalDate === "string" && /^\d{1,16}$/.test(body.internalDate) ? Number(body.internalDate) : Number.NaN;
  return { ...(idPattern.test(body.id) ? { id: body.id } : {}), from: senderOf(headerOf(headers, "from")), subject: subjectOf(headerOf(headers, "subject")), at: Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null };
}

export function readIds(body: unknown): string[] | null {
  if (!isObject(body) || (body.messages !== undefined && !Array.isArray(body.messages))) return null;
  const list = Array.isArray(body.messages) ? body.messages : [];
  return list.map((one) => (isObject(one) && typeof one.id === "string" && idPattern.test(one.id) ? one.id : null)).filter((id): id is string => id !== null).slice(0, mailListed);
}

export function readUnread(body: unknown): number | null {
  if (!isObject(body)) return null;
  const count = body.messagesUnread ?? 0;
  return typeof count === "number" && Number.isInteger(count) && count >= 0 ? Math.min(count, unreadMost) : null;
}

export function messageUrl(id: string): string {
  const query = new URLSearchParams({ format: "metadata", fields: messageFields });
  query.append("metadataHeaders", "From");
  query.append("metadataHeaders", "Subject");
  return `${listUrl}/${encodeURIComponent(id)}?${query.toString()}`;
}

export function unreadListUrl(): string {
  return `${listUrl}?${new URLSearchParams([["labelIds", "INBOX"], ["labelIds", "UNREAD"], ["maxResults", String(mailListed)], ["includeSpamTrash", "false"], ["fields", listFields]]).toString()}`;
}

export const gmailApiOff = "The Gmail API isn't enabled in the Google Cloud project: enable it under APIs & Services, Library";

export function reasonsIn(body: unknown): string[] {
  if (!isObject(body) || !isObject(body.error)) return [];
  const listed = [...(Array.isArray(body.error.errors) ? body.error.errors : []), ...(Array.isArray(body.error.details) ? body.error.details : [])];
  return listed.map((one) => (isObject(one) && typeof one.reason === "string" ? one.reason : "")).filter((one) => /^[A-Za-z_]{1,60}$/.test(one));
}

export function apiSwitchedOff(body: unknown): boolean {
  return reasonsIn(body).some((reason) => reason === "accessNotConfigured" || reason === "SERVICE_DISABLED");
}

export function askedTooFast(body: unknown): boolean {
  return reasonsIn(body).some((reason) => reason === "userRateLimitExceeded" || reason === "rateLimitExceeded");
}

export function subjectsOnly(read: MailRead): SubjectsRead {
  return { ...read, accounts: read.accounts.map((one) => ({ ...one, messages: one.messages.map((message) => ({ subject: message.subject, at: message.at })) })) };
}

export function countsOnly(read: MailRead): CountsRead {
  return { source: read.source, at: read.at, countsOnly: true, accounts: read.accounts.map(({ id, label, state, why, unread }) => ({ id, label, state, why, unread })) };
}

export type MailOptions = { auth: GoogleAuth; fetcher?: Fetcher; now?: () => number; log?: GoogleLog; ms?: number };

export function createMail(options: MailOptions): Mail {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => Date.now());
  const log = options.log ?? (() => undefined);
  const ms = options.ms ?? 8_000;
  let kept: { read: MailRead; until: number; who: string } | null = null;
  let going: { who: string; read: Promise<MailRead> } | null = null;
  let forgotten = 0;

  async function ask(id: GoogleAccountId, url: string): Promise<unknown> {
    for (let attempt = 0; ; attempt += 1) {
      const token = await options.auth.accessToken(id);
      const answer = await askGoogle(fetcher, url, { method: "GET", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } }, ms);
      if (answer.status === 401 && attempt === 0) {
        options.auth.forgetAccess(id);
        continue;
      }
      if (answer.status === 403 && apiSwitchedOff(answer.body)) throw new GoogleProblem(502, gmailApiOff);
      if (answer.status === 429 || (answer.status === 403 && askedTooFast(answer.body))) throw new GoogleProblem(429, "Google asked the hub to slow down");
      if (answer.status === 403) throw new GoogleProblem(403, `Google refused to share ${accountName(id)}'s email: ${addGmail}`);
      if (answer.status !== 200) throw new GoogleProblem(502, `Gmail answered ${answer.status}`);
      return answer.body;
    }
  }

  async function readOne(id: GoogleAccountId): Promise<{ unread: number; messages: MailMessage[] }> {
    const unread = readUnread(await ask(id, inboxUrl));
    if (unread === null) throw new GoogleProblem(502, "Gmail's reply wasn't an unread count");
    const ids = unread === 0 ? [] : readIds(await ask(id, unreadListUrl()));
    if (ids === null) throw new GoogleProblem(502, "Gmail's reply wasn't a list of messages");
    const messages: MailMessage[] = [];
    for (let i = 0; i < ids.length; i += mailAtOnce) {
      const bodies = await Promise.all(ids.slice(i, i + mailAtOnce).map((one) => ask(id, messageUrl(one))));
      for (const body of bodies) {
        const message = readMessage(body);
        if (message !== null) messages.push(message);
      }
    }
    return { unread, messages };
  }

  async function fetchAll(): Promise<MailRead> {
    const at = now();
    const accounts = await options.auth.accounts();
    const states: MailAccount[] = [];
    for (const account of accounts) {
      if (!hasScope(account.scopes, gmailScope)) {
        const name = accountName(account.id).replace(/^./, (first) => first.toUpperCase());
        const why = account.scopes.includes(oldGmailScope) ? `${name} was signed in with the older, wider Gmail permission: ${narrowGmail}` : `${name} was signed in without Gmail: ${addGmail}`;
        states.push({ id: account.id, label: account.label, state: "no-access", why, unread: null, messages: [], more: 0 });
        continue;
      }
      const started = now();
      try {
        const read = await readOne(account.id);
        states.push({ id: account.id, label: account.label, state: "ok", why: null, unread: read.unread, messages: read.messages, more: Math.max(0, read.unread - read.messages.length) });
        log(`google: read ${read.unread} unread and ${read.messages.length} headers for account ${account.id} in ${Math.round(now() - started)} ms`);
      } catch (error) {
        const why = error instanceof GoogleProblem ? error.message : "Something went wrong reading the email";
        states.push({ id: account.id, label: account.label, state: error instanceof GoogleProblem && error.status === 403 ? "no-access" : "failed", why, unread: null, messages: [], more: 0 });
        log(`google: reading account ${account.id}'s email failed (${error instanceof GoogleProblem ? error.status : "unknown"}) after ${Math.round(now() - started)} ms`);
      }
    }
    const okCount = states.filter((one) => one.state === "ok").length;
    const source: SourceState = accounts.length === 0 ? { state: "failed", why: "No Google account is signed in yet: open google.html on the hub" } : okCount === 0 ? { state: "failed", why: states[0]?.why ?? "The email couldn't be read" } : { state: "ok", why: null };
    return { source, at: okCount === 0 ? null : new Date(at).toISOString(), accounts: states };
  }

  return {
    async read() {
      const who = (await options.auth.accounts()).map((one) => `${one.id} ${one.signedInAt} ${hasScope(one.scopes, gmailScope)}`).join(",");
      if (kept === null || kept.until <= now() || kept.who !== who) {
        if (going === null || going.who !== who) {
          const asking = { who, read: fetchAll() };
          going = asking;
          void asking.read.finally(() => {
            if (going === asking) going = null;
          }).catch(() => undefined);
        }
        const since = forgotten;
        const read = await going.read;
        if (since !== forgotten) return read;
        const failed = read.source.state !== "ok" || read.accounts.some((one) => one.state !== "ok");
        kept = { read, until: now() + (failed ? mailFailedKeepMs : mailKeepMs), who };
      }
      return kept.read;
    },
    held() {
      if (kept === null || kept.until <= now()) return null;
      return { messages: kept.read.accounts.reduce((sum, one) => sum + one.messages.length, 0), at: kept.read.at };
    },
    forget() {
      forgotten += 1;
      kept = null;
      going = null;
    },
  };
}
