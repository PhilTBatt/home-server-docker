import { setTimeout as sleep } from "node:timers/promises";
import { cappedText, ReplyTooBig } from "../../capped.js";
import { accountName, GoogleProblem, notSignedIn, type Fetcher, type GoogleAuth, type GoogleLog, type SavedAccount } from "../google/auth.js";
import { apiSwitchedOff, askedTooFast, gmailApiOff, gmailBase, reasonsIn } from "../google/gmail.js";
import { gmailModifyScope, gmailScope, oldGmailScope, type GoogleAccountId } from "../google/settings.js";
import { LockedOut, lockedOutWhy } from "../lockdown/gate.js";
import { gmailIdPattern, type EmailBox, type LabelChange, type MailHeader, type MailIds, type MailPart, type RawMail } from "./types.js";

export const boxUnitsAMinute = 5_000;
export const boxUnitsAtOnce = 600;
export const boxAtOnce = 5;
export const boxTries = 5;
export const boxHoldMost = 60_000;
export const boxDayHoldMs = 15 * 60_000;
export const boxMs = 10_000;
export const boxWholeMs = 30_000;
export const boxReplyMost = 1024 * 1024;
export const boxWholeMost = 6 * 1024 * 1024;
export const boxPage = 500;
export const boxBatch = 1_000;
export const boxPartsDeep = 12;
export const boxPartsMost = 200;
export const boxHeadersMost = 100;
export const boxHeaderMost = 20_000;
export const boxSnippetMost = 500;
export const boxSendMost = 1024 * 1024;
export const boxUnits = { address: 1, list: 5, head: 20, whole: 60, part: 20, modify: 5, batch: 50, history: 2, send: 100 } as const;
export const boxLabels: readonly string[] = ["INBOX", "UNREAD"];
export const keptHeaders: ReadonlySet<string> = new Set([
  "from",
  "sender",
  "reply-to",
  "to",
  "cc",
  "delivered-to",
  "subject",
  "date",
  "message-id",
  "x-google-original-message-id",
  "in-reply-to",
  "references",
  "list-id",
  "list-unsubscribe",
  "list-unsubscribe-post",
  "precedence",
  "auto-submitted",
  "authentication-results",
  "arc-authentication-results",
  "dkim-signature",
  "content-type",
  "content-disposition",
  "content-transfer-encoding",
  "content-id",
]);

export const signInWider = "on the hub's Google sign-in page press Sign out beside it, then Sign in with Google, and tick every box";
export const sentUnsure = "Gmail didn't say whether that was sent: look in Sent before trying again";
export const slowDown = "Google asked the hub to slow down, so try again in a few minutes";
export const tooBigToRead = "That email is too big for the hub to read: open it in Gmail";
export const dayDone = "The hub has used up what Google lets it ask of Gmail in a day";

export class EmailBoxProblem extends Error {
  status: number;
  retry: boolean;

  constructor(status: number, message: string, retry: boolean) {
    super(message);
    this.name = "EmailBoxProblem";
    this.status = status;
    this.retry = retry;
  }
}

export function accountRefused(error: unknown): boolean {
  return error instanceof EmailBoxProblem && !error.retry && ([401, 403, 409].includes(error.status) || error.message === gmailApiOff);
}

export function whyNotReady(account: Pick<SavedAccount, "id" | "scopes">): string | null {
  const wide = account.scopes.includes(gmailModifyScope);
  if (wide && !account.scopes.includes(gmailScope)) return null;
  const name = accountName(account.id).replace(/^./, (first) => first.toUpperCase());
  if (account.scopes.includes(gmailScope)) return `${name} only lets the hub see who wrote and the subject: ${signInWider}`;
  if (account.scopes.includes(oldGmailScope)) return `${name} was signed in with an older Gmail permission: ${signInWider}`;
  return `${name} was signed in without Gmail: ${signInWider}`;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const headerNamePattern = /^[!-9;-~]{1,100}$/;
const labelPattern = /^[A-Za-z0-9_-]{1,100}$/;
const pageTokenPattern = /^[A-Za-z0-9_=-]{1,500}$/;
const historyIdPattern = /^\d{1,20}$/;
const attachmentIdPattern = /^[A-Za-z0-9_=-]{1,4000}$/;
const base64Pattern = /^[A-Za-z0-9+/_-]*={0,2}$/;
const mimeTypePattern = /^[a-z0-9][a-z0-9.+-]{0,80}\/[a-z0-9][a-z0-9.+-]{0,120}$/;
const addressPattern = /^[^\s<>@"',;:()[\]\\]{1,64}@[A-Za-z0-9.-]{1,253}$/;

export function readHeaders(value: unknown): MailHeader[] {
  if (!Array.isArray(value)) return [];
  const read: MailHeader[] = [];
  for (const one of value) {
    if (read.length === boxHeadersMost) break;
    if (!isObject(one) || typeof one.name !== "string" || typeof one.value !== "string" || !headerNamePattern.test(one.name) || !keptHeaders.has(one.name.toLowerCase())) continue;
    read.push({ name: one.name, value: one.value.slice(0, boxHeaderMost) });
  }
  return read;
}

export function readPart(value: unknown): MailPart | null {
  let parts = 0;
  const read = (one: unknown, deep: number): MailPart | null => {
    if (!isObject(one) || typeof one.mimeType !== "string" || deep > boxPartsDeep || parts >= boxPartsMost) return null;
    const mimeType = one.mimeType.toLowerCase();
    if (!mimeTypePattern.test(mimeType)) return null;
    parts += 1;
    const body = isObject(one.body) ? one.body : {};
    const size = typeof body.size === "number" && Number.isInteger(body.size) && body.size >= 0 ? body.size : 0;
    return {
      partId: typeof one.partId === "string" && /^[0-9.]{0,60}$/.test(one.partId) ? one.partId : "",
      mimeType,
      filename: typeof one.filename === "string" ? one.filename.slice(0, 200) : "",
      headers: readHeaders(one.headers),
      size,
      data: typeof body.data === "string" && base64Pattern.test(body.data) ? body.data : null,
      attachmentId: typeof body.attachmentId === "string" && attachmentIdPattern.test(body.attachmentId) ? body.attachmentId : null,
      parts: (Array.isArray(one.parts) ? one.parts : []).map((under) => read(under, deep + 1)).filter((under): under is MailPart => under !== null),
    };
  };
  return read(value, 1);
}

export function readIds(value: unknown): MailIds | null {
  if (!isObject(value) || typeof value.id !== "string" || !gmailIdPattern.test(value.id)) return null;
  return { id: value.id, threadId: typeof value.threadId === "string" && gmailIdPattern.test(value.threadId) ? value.threadId : value.id };
}

export function readMail(account: GoogleAccountId, value: unknown, whole: boolean): RawMail | null {
  const ids = readIds(value);
  if (ids === null || !isObject(value)) return null;
  if (typeof value.internalDate !== "string" || !/^\d{1,15}$/.test(value.internalDate)) return null;
  if (value.labelIds !== undefined && !Array.isArray(value.labelIds)) return null;
  if (!isObject(value.payload)) return null;
  return {
    account,
    ...ids,
    labels: (value.labelIds ?? []).filter((one: unknown): one is string => typeof one === "string" && labelPattern.test(one)),
    at: Number(value.internalDate),
    snippet: typeof value.snippet === "string" ? value.snippet.slice(0, boxSnippetMost) : "",
    headers: readHeaders(value.payload.headers),
    root: whole ? readPart(value.payload) : null,
  };
}

function wordsIn(part: MailPart | null): string[] {
  if (part === null) return [];
  const own = part.attachmentId !== null && part.filename === "" && (part.mimeType === "text/plain" || part.mimeType === "text/html") ? [part.attachmentId] : [];
  return [...own, ...part.parts.flatMap(wordsIn)];
}

function outlineFields(deep: number): string {
  return `partId,mimeType,filename,headers,body(size,attachmentId)${deep > 1 ? `,parts(${outlineFields(deep - 1)})` : ""}`;
}

const mailFields = "id,threadId,labelIds,snippet,internalDate";
export const headUrl = (id: string): string => `${gmailBase}/messages/${encodeURIComponent(id)}?${new URLSearchParams({ format: "metadata", fields: `${mailFields},payload(headers)` }).toString()}`;
export const wholeUrl = (id: string): string => `${gmailBase}/messages/${encodeURIComponent(id)}?${new URLSearchParams({ format: "full", fields: `${mailFields},payload` }).toString()}`;
export const outlineUrl = (id: string): string => `${gmailBase}/messages/${encodeURIComponent(id)}?${new URLSearchParams({ format: "full", fields: `${mailFields},payload(${outlineFields(6)})` }).toString()}`;

export function askedToWait(headers: Headers, text: string, now: number): number | null {
  const header = headers.get("retry-after")?.trim() ?? "";
  if (/^\d{1,6}$/.test(header)) return Number(header) * 1000;
  const until = Date.parse(header !== "" ? header : (/Retry after (\d{4}-\d\d-\d\dT[\d:.]{5,20}Z)/i.exec(text)?.[1] ?? ""));
  return Number.isNaN(until) ? null : Math.max(0, until - now);
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function orStopped<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
    void work.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

type Lane = { going: number; queue: (() => void)[]; room: number; filledAt: number; holdUntil: number; line: Promise<void> };
type Asked = { units: number; signal: AbortSignal; body?: unknown; most?: number; ms?: number; once?: boolean };
type Reply = { status: number; body: unknown } | "gone";
type Tried = { reply: Reply } | { slow: number | null } | { again: EmailBoxProblem } | { renew: true };

export type EmailBoxOptions = { auth: GoogleAuth; fetcher?: Fetcher; now?: () => number; wait?: (ms: number, signal: AbortSignal) => Promise<void>; random?: () => number; log?: GoogleLog };

export function createEmailBox(options: EmailBoxOptions): EmailBox {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => Date.now());
  const wait = options.wait ?? ((ms: number, signal: AbortSignal) => sleep(ms, undefined, { signal }));
  const random = options.random ?? Math.random;
  const log = options.log ?? (() => undefined);
  const lanes = new Map<GoogleAccountId, Lane>();
  const addresses = new Map<GoogleAccountId, { signedInAt: string; address: string }>();
  const wordParts = new Set<string>();
  const perMs = boxUnitsAMinute / 60_000;

  const say = (account: GoogleAccountId, words: string) => log(`email: account ${account}: ${words}`);

  function laneOf(account: GoogleAccountId): Lane {
    const known = lanes.get(account);
    if (known !== undefined) return known;
    const made: Lane = { going: 0, queue: [], room: boxUnitsAtOnce, filledAt: now(), holdUntil: 0, line: Promise.resolve() };
    lanes.set(account, made);
    return made;
  }

  async function seat(lane: Lane, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    if (lane.going < boxAtOnce) {
      lane.going += 1;
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const stop = () => {
        lane.queue = lane.queue.filter((one) => one !== go);
        reject(signal.reason);
      };
      const go = () => {
        signal.removeEventListener("abort", stop);
        resolve();
      };
      lane.queue.push(go);
      signal.addEventListener("abort", stop, { once: true });
    });
  }

  function leave(lane: Lane): void {
    const next = lane.queue.shift();
    if (next === undefined) lane.going -= 1;
    else next();
  }

  async function room(lane: Lane, units: number, signal: AbortSignal): Promise<void> {
    const before = lane.line;
    let done: () => void = () => undefined;
    lane.line = new Promise((resolve) => {
      done = resolve;
    });
    try {
      await orStopped(before, signal);
      for (;;) {
        signal.throwIfAborted();
        const at = now();
        lane.room = Math.min(boxUnitsAtOnce, lane.room + Math.max(0, at - lane.filledAt) * perMs);
        lane.filledAt = at;
        const holding = lane.holdUntil - at;
        if (holding > boxHoldMost) throw new EmailBoxProblem(429, slowDown, true);
        if (holding <= 0 && lane.room >= units) {
          lane.room -= units;
          return;
        }
        await orStopped(wait(Math.max(1, holding, Math.ceil((units - lane.room) / perMs)), signal), signal);
      }
    } finally {
      done();
    }
  }

  async function readyAccount(id: GoogleAccountId): Promise<SavedAccount> {
    const account = (await options.auth.accounts()).find((one) => one.id === id);
    if (account === undefined) throw new EmailBoxProblem(409, notSignedIn, false);
    const why = whyNotReady(account);
    if (why !== null) throw new EmailBoxProblem(403, why, false);
    return account;
  }

  function refusedFor(account: GoogleAccountId, body: unknown): EmailBoxProblem {
    const reasons = reasonsIn(body);
    if (apiSwitchedOff(body)) return new EmailBoxProblem(502, gmailApiOff, false);
    if (reasons.includes("dailyLimitExceeded")) {
      laneOf(account).holdUntil = now() + boxDayHoldMs;
      return new EmailBoxProblem(429, dayDone, true);
    }
    if (reasons.includes("domainPolicy")) return new EmailBoxProblem(403, `Whoever runs ${accountName(account)} doesn't allow this`, false);
    return new EmailBoxProblem(403, `Google refused to share ${accountName(account)}'s email: ${signInWider}`, false);
  }

  async function tryOnce(account: GoogleAccountId, url: string, asked: Asked, renewed: boolean): Promise<Tried> {
    let token: string;
    try {
      token = await orStopped(options.auth.accessToken(account), asked.signal);
    } catch (error) {
      if (asked.signal.aborted || !(error instanceof GoogleProblem)) throw error;
      const problem = new EmailBoxProblem(error.status, error.message, error.status >= 500);
      if (!problem.retry) throw problem;
      return { again: problem };
    }
    const ms = asked.ms ?? boxMs;
    const posting = asked.body !== undefined;
    let response: Response;
    let text: string;
    try {
      response = await fetcher(url, {
        method: posting ? "POST" : "GET",
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(posting ? { "Content-Type": "application/json" } : {}) },
        ...(posting ? { body: JSON.stringify(asked.body) } : {}),
        redirect: "error",
        signal: AbortSignal.any([asked.signal, AbortSignal.timeout(ms)]),
      });
      text = await cappedText(response, asked.most ?? boxReplyMost);
    } catch (error) {
      if (asked.signal.aborted) throw asked.signal.reason;
      if (error instanceof LockedOut) throw new EmailBoxProblem(423, `Gmail wasn't asked: ${lockedOutWhy}`, true);
      if (error instanceof ReplyTooBig && asked.once !== true) throw error;
      if (asked.once === true) throw new EmailBoxProblem(504, sentUnsure, false);
      const slow = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      return { again: slow ? new EmailBoxProblem(504, `Gmail didn't answer within ${ms / 1000} seconds`, true) : new EmailBoxProblem(502, "Couldn't reach Gmail", true) };
    }
    const body = parsed(text);
    if (response.ok) {
      if (body !== undefined || text === "") return { reply: { status: response.status, body: body ?? null } };
      if (asked.once === true) throw new EmailBoxProblem(504, sentUnsure, false);
      return { again: new EmailBoxProblem(502, "Gmail's reply couldn't be read", true) };
    }
    if (response.status === 401) {
      if (renewed) throw new EmailBoxProblem(409, `Google turned down the saved sign-in for ${accountName(account)}: ${signInWider}`, false);
      return { renew: true };
    }
    if (response.status === 404) return { reply: "gone" };
    if (response.status === 429 || (response.status === 403 && askedTooFast(body))) return { slow: askedToWait(response.headers, text, now()) };
    if (response.status === 403) throw refusedFor(account, body);
    if (response.status >= 500) {
      if (asked.once === true) throw new EmailBoxProblem(504, sentUnsure, false);
      return { again: new EmailBoxProblem(502, `Gmail is having trouble (${response.status})`, true) };
    }
    throw new EmailBoxProblem(asked.once === true && response.status >= 400 ? response.status : 502, `Gmail answered ${response.status}`, false);
  }

  async function ask(account: GoogleAccountId, url: string, asked: Asked): Promise<Reply> {
    const lane = laneOf(account);
    let renewed = false;
    for (let tries = 1; ; ) {
      await seat(lane, asked.signal);
      let tried: Tried;
      try {
        await room(lane, asked.units, asked.signal);
        tried = await tryOnce(account, url, asked, renewed);
      } finally {
        leave(lane);
      }
      if ("reply" in tried) return tried.reply;
      if ("renew" in tried) {
        renewed = true;
        options.auth.forgetAccess(account);
        say(account, "Google asked for a fresh sign-in token");
        continue;
      }
      const backOff = 1000 * 2 ** (tries - 1) + Math.floor(random() * 1000);
      if ("slow" in tried) {
        const ms = tried.slow === null ? backOff : tried.slow + Math.floor(random() * 1000);
        lane.holdUntil = Math.max(lane.holdUntil, now() + ms);
        say(account, `Google asked the hub to slow down (try ${tries}), so it waits ${ms} ms`);
        if (tries === boxTries || ms > boxHoldMost) throw new EmailBoxProblem(429, slowDown, true);
      } else {
        say(account, `Gmail didn't answer properly (${tried.again.status}, try ${tries})`);
        if (tries === boxTries) throw tried.again;
        await orStopped(wait(backOff, asked.signal), asked.signal);
      }
      tries += 1;
    }
  }

  async function askFor(account: GoogleAccountId, url: string, asked: Asked): Promise<unknown> {
    const reply = await ask(account, url, asked);
    if (reply === "gone") throw new EmailBoxProblem(502, "Gmail answered 404", false);
    return reply.body;
  }

  async function orTooBig<T>(work: Promise<T>): Promise<T> {
    return work.catch((error: unknown) => {
      throw error instanceof ReplyTooBig ? new EmailBoxProblem(502, tooBigToRead, false) : error;
    });
  }

  function unreadable(account: GoogleAccountId): null {
    say(account, "an email came in a shape the hub doesn't know, so it was left out");
    return null;
  }

  async function profile(account: GoogleAccountId, signal: AbortSignal): Promise<Record<string, unknown>> {
    const body = await askFor(account, `${gmailBase}/profile?fields=emailAddress,historyId`, { units: boxUnits.address, signal });
    if (!isObject(body)) throw new EmailBoxProblem(502, "Gmail's reply wasn't a profile", false);
    return body;
  }

  function historyIn(value: unknown): string {
    if (typeof value !== "string" || !historyIdPattern.test(value)) throw new EmailBoxProblem(502, "Gmail's reply had no place in its history", false);
    return value;
  }

  function changeOf(change: LabelChange): { add: string[]; remove: string[] } {
    const add = [...new Set(change.add)];
    const remove = [...new Set(change.remove)];
    if ([...add, ...remove].some((label) => !boxLabels.includes(label)) || add.some((label) => remove.includes(label))) throw new EmailBoxProblem(400, "The hub only ever changes whether an email is in the inbox and whether it's unread", false);
    return { add, remove };
  }

  return {
    async accounts() {
      return (await options.auth.accounts()).map((account) => {
        const why = whyNotReady(account);
        return { id: account.id, label: account.label, ready: why === null, why };
      });
    },

    async address(account, signal) {
      const { signedInAt } = await readyAccount(account);
      const known = addresses.get(account);
      if (known !== undefined && known.signedInAt === signedInAt) return known.address;
      const address = (await profile(account, signal)).emailAddress;
      if (typeof address !== "string" || !addressPattern.test(address)) throw new EmailBoxProblem(502, "Gmail's reply had no address", false);
      addresses.set(account, { signedInAt, address });
      return address;
    },

    async ids(account, asked, signal) {
      if ((asked.labels ?? []).some((label) => !labelPattern.test(label))) throw new EmailBoxProblem(400, "That isn't a Gmail label", false);
      await readyAccount(account);
      const found = new Map<string, MailIds>();
      let page: string | null = null;
      for (let pages = 0; found.size < asked.most && pages < Math.ceil(asked.most / boxPage) + 20; pages += 1) {
        const query = new URLSearchParams({ maxResults: String(Math.min(boxPage, asked.most - found.size)), includeSpamTrash: "false", fields: "messages(id,threadId),nextPageToken" });
        if (asked.q !== undefined && asked.q !== "") query.set("q", asked.q);
        for (const label of asked.labels ?? []) query.append("labelIds", label);
        if (page !== null) query.set("pageToken", page);
        const body = await askFor(account, `${gmailBase}/messages?${query.toString()}`, { units: boxUnits.list, signal });
        if (!isObject(body) || (body.messages !== undefined && !Array.isArray(body.messages))) throw new EmailBoxProblem(502, "Gmail's reply wasn't a list of emails", false);
        for (const one of body.messages ?? []) {
          const ids = readIds(one);
          if (ids !== null) found.set(ids.id, ids);
        }
        if (typeof body.nextPageToken !== "string" || !pageTokenPattern.test(body.nextPageToken)) break;
        page = body.nextPageToken;
      }
      return [...found.values()].slice(0, asked.most);
    },

    async head(account, id, signal) {
      if (!gmailIdPattern.test(id)) return null;
      await readyAccount(account);
      const reply = await orTooBig(ask(account, headUrl(id), { units: boxUnits.head, signal }));
      return reply === "gone" ? null : (readMail(account, reply.body, false) ?? unreadable(account));
    },

    async whole(account, id, signal) {
      if (!gmailIdPattern.test(id)) return null;
      await readyAccount(account);
      let reply: Reply;
      try {
        reply = await ask(account, wholeUrl(id), { units: boxUnits.whole, signal, most: boxWholeMost, ms: boxWholeMs });
      } catch (error) {
        if (!(error instanceof ReplyTooBig)) throw error;
        say(account, "an email was too big to read whole, so its outline was read");
        reply = await orTooBig(ask(account, outlineUrl(id), { units: boxUnits.whole, signal, ms: boxWholeMs }));
      }
      if (reply === "gone") return null;
      const mail = readMail(account, reply.body, true);
      if (mail === null) return unreadable(account);
      for (const attachmentId of wordsIn(mail.root)) wordParts.add(`${account} ${id} ${attachmentId}`);
      for (const oldest of [...wordParts].slice(0, Math.max(0, wordParts.size - 1000))) wordParts.delete(oldest);
      return mail;
    },

    async part(account, id, attachmentId, signal) {
      if (!wordParts.has(`${account} ${id} ${attachmentId}`)) throw new EmailBoxProblem(400, "The hub only fetches an email's words, never its attachments", false);
      await readyAccount(account);
      const url = `${gmailBase}/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}?fields=size,data`;
      let reply: Reply;
      try {
        reply = await ask(account, url, { units: boxUnits.part, signal, most: boxWholeMost, ms: boxWholeMs });
      } catch (error) {
        if (!(error instanceof ReplyTooBig)) throw error;
        say(account, "an email's words were too long to read");
        return null;
      }
      if (reply === "gone" || !isObject(reply.body) || typeof reply.body.data !== "string" || !base64Pattern.test(reply.body.data)) return null;
      return Buffer.from(reply.body.data, "base64url");
    },

    async label(account, ids, change, signal) {
      const { add, remove } = changeOf(change);
      if (ids.some((id) => !gmailIdPattern.test(id))) throw new EmailBoxProblem(400, "That isn't an email", false);
      const each = [...new Set(ids)];
      if (each.length === 0 || add.length + remove.length === 0) return;
      await readyAccount(account);
      const labels = { addLabelIds: add, removeLabelIds: remove };
      const started = now();
      if (each.length === 1) {
        await ask(account, `${gmailBase}/messages/${encodeURIComponent(each[0])}/modify?fields=id`, { units: boxUnits.modify, signal, body: labels });
      } else {
        for (let from = 0; from < each.length; from += boxBatch) await askFor(account, `${gmailBase}/messages/batchModify`, { units: boxUnits.batch, signal, body: { ids: each.slice(from, from + boxBatch), ...labels } });
      }
      say(account, `${each.length} changed (${[...add.map((one) => `+${one}`), ...remove.map((one) => `-${one}`)].join(" ")}) in ${Math.round(now() - started)} ms`);
    },

    async latest(account, signal) {
      await readyAccount(account);
      return historyIn((await profile(account, signal)).historyId);
    },

    async since(account, historyId, signal) {
      if (!historyIdPattern.test(historyId)) return "too-old";
      await readyAccount(account);
      const added = new Map<string, MailIds>();
      let page: string | null = null;
      for (let pages = 0; pages < 200; pages += 1) {
        const query = new URLSearchParams({ startHistoryId: historyId, historyTypes: "messageAdded", maxResults: String(boxPage), fields: "history(messagesAdded(message(id,threadId,labelIds))),nextPageToken,historyId" });
        if (page !== null) query.set("pageToken", page);
        const reply = await ask(account, `${gmailBase}/history?${query.toString()}`, { units: boxUnits.history, signal });
        if (reply === "gone") return "too-old";
        const body = reply.body;
        if (!isObject(body) || (body.history !== undefined && !Array.isArray(body.history))) throw new EmailBoxProblem(502, "Gmail's reply wasn't its history", false);
        for (const line of body.history ?? []) {
          for (const one of isObject(line) && Array.isArray(line.messagesAdded) ? line.messagesAdded : []) {
            const message: unknown = isObject(one) ? one.message : null;
            const ids = readIds(message);
            const labels: unknown = isObject(message) ? message.labelIds : undefined;
            const received = !Array.isArray(labels) || labels.includes("INBOX") || !labels.includes("SENT");
            if (ids !== null && received && !(Array.isArray(labels) && labels.some((label) => label === "DRAFT" || label === "SPAM" || label === "TRASH"))) added.set(ids.id, ids);
          }
        }
        if (typeof body.nextPageToken === "string" && pageTokenPattern.test(body.nextPageToken)) page = body.nextPageToken;
        else return { added: [...added.values()], historyId: historyIn(body.historyId) };
      }
      return "too-old";
    },

    async send(account, raw, threadId, signal) {
      if (!raw.includes("\r\n\r\n") || Buffer.byteLength(raw) > boxSendMost) throw new EmailBoxProblem(400, "That isn't a whole email the hub can send", false);
      if (threadId !== null && !gmailIdPattern.test(threadId)) throw new EmailBoxProblem(400, "That isn't a conversation", false);
      await readyAccount(account);
      const started = now();
      const body = { raw: Buffer.from(raw, "utf8").toString("base64url"), ...(threadId === null ? {} : { threadId }) };
      const reply = await ask(account, `${gmailBase}/messages/send?fields=id`, { units: boxUnits.send, signal, body, once: true, ms: boxWholeMs });
      if (reply === "gone") throw new EmailBoxProblem(404, "The conversation that answers isn't in Gmail any more, so nothing was sent", false);
      const ids = readIds(reply.body);
      if (ids === null) throw new EmailBoxProblem(504, sentUnsure, false);
      say(account, `one email sent in ${Math.round(now() - started)} ms`);
      return { id: ids.id };
    },
  };
}
