import { readFileSync } from "node:fs";
import type { GoogleAuth, SavedAccount } from "../google/auth.js";
import { GoogleProblem, notSignedIn, tokenHost } from "../google/auth.js";
import { gmailModifyScope, gmailScope, googleAccountIds, isGoogleAccountId, oldGmailScope, type GoogleAccountId } from "../google/settings.js";
import { formOf, grantReply, standInGoogle, type SeenRequest, type StandInReply } from "../google/stand-in.js";
import { gmailIdPattern, type MailHeader } from "./types.js";

export const standInUnitsAMinute = 6_000;
export const standInPage = 500;
export const standInUnits = { profile: 1, label: 1, history: 2, list: 5, modify: 5, get: 20, whole: 60, part: 20, batch: 50, send: 100, refused: 5 } as const;

export type StandInAttachment = { name: string; type: string; size: number; data: string | null };
export type StandInMail = {
  account: GoogleAccountId;
  id: string;
  threadId: string;
  labels: string[];
  at: number;
  headers: MailHeader[];
  text: string | null;
  html: string | null;
  attachments: StandInAttachment[];
  charset?: string;
  apart?: boolean;
  padded?: boolean;
};
export type StandInSent = { account: GoogleAccountId; id: string; threadId: string; raw: string; headers: MailHeader[]; text: string };
export type StandInAsk = keyof typeof standInUnits | "token";
export type StandInFault =
  | "slow-down"
  | "slow-down-words"
  | "slow-down-header"
  | "slow-down-until"
  | "user-rate"
  | "project-rate"
  | "day-limit"
  | "no-scope"
  | "api-off"
  | "signed-out"
  | "broken"
  | "unavailable"
  | "too-old"
  | "gone"
  | "not-json"
  | "bad-ask"
  | "lost"
  | "lost-after"
  | "hang"
  | "invalid-grant";
export type StandInFaultOptions = { times?: number; on?: StandInAsk; account?: GoogleAccountId; id?: string; seconds?: number };
export type StandInAccount = { address: string; label?: string | null; scopes?: string[] };
export type StandInGmailOptions = { mail?: readonly StandInMail[]; accounts?: Partial<Record<GoogleAccountId, StandInAccount>>; now?: () => number; keepsMessageIds?: boolean };

export const standInAccounts: Record<GoogleAccountId, StandInAccount> = { a: { address: "first@example.com", label: "Home" }, b: { address: "second@example.com", label: "Work" } };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function headersFrom(value: unknown): MailHeader[] | null {
  if (Array.isArray(value)) {
    const read = value.map((one): MailHeader | null => {
      if (Array.isArray(one) && one.length === 2 && typeof one[0] === "string" && typeof one[1] === "string") return { name: one[0], value: one[1] };
      return isObject(one) && typeof one.name === "string" && typeof one.value === "string" ? { name: one.name, value: one.value } : null;
    });
    return read.every((one) => one !== null) ? read : null;
  }
  if (!isObject(value)) return null;
  const read = Object.entries(value).flatMap(([name, held]) => (Array.isArray(held) ? held : [held]).map((one: unknown) => (typeof one === "string" ? { name, value: one } : null)));
  return read.every((one) => one !== null) ? read : null;
}

function attachmentFrom(value: unknown): StandInAttachment | null {
  if (typeof value === "string") return { name: value, type: "application/octet-stream", size: 1000, data: null };
  if (!isObject(value)) return null;
  const name = value.name ?? value.filename ?? "file";
  const type = value.type ?? value.mimeType ?? "application/octet-stream";
  const data = typeof value.data === "string" ? value.data : null;
  if (typeof name !== "string" || typeof type !== "string") return null;
  return { name, type, size: typeof value.size === "number" ? value.size : data === null ? 1000 : Buffer.byteLength(data), data };
}

export function readStandInMail(value: unknown): StandInMail | null {
  if (!isObject(value) || !isGoogleAccountId(value.account)) return null;
  const id = value.id;
  const threadId = value.threadId ?? id;
  if (typeof id !== "string" || !gmailIdPattern.test(id) || typeof threadId !== "string" || !gmailIdPattern.test(threadId)) return null;
  const at = typeof value.at === "string" ? Date.parse(value.at) : value.at;
  const headers = headersFrom(value.headers ?? []);
  const labels = value.labels ?? [];
  const attachments = (Array.isArray(value.attachments) ? value.attachments : []).map(attachmentFrom);
  if (typeof at !== "number" || !Number.isFinite(at) || headers === null || !Array.isArray(labels) || !labels.every((one) => typeof one === "string") || attachments.some((one) => one === null)) return null;
  const words = (held: unknown) => (typeof held === "string" ? held : null);
  return {
    account: value.account,
    id,
    threadId,
    labels: [...labels],
    at,
    headers,
    text: words(value.text),
    html: words(value.html),
    attachments: attachments as StandInAttachment[],
    ...(typeof value.charset === "string" ? { charset: value.charset } : {}),
    ...(value.apart === true ? { apart: true } : {}),
    ...(value.padded === true ? { padded: true } : {}),
  };
}

export function readMailbox(text: string): StandInMail[] {
  const trimmed = text.trim();
  if (trimmed === "") return [];
  const values: unknown[] = trimmed.startsWith("[") ? (JSON.parse(trimmed) as unknown[]) : trimmed.split(/\r?\n/).filter((line) => line.trim() !== "").map((line) => JSON.parse(line) as unknown);
  return values.map((value, index) => {
    const mail = readStandInMail(value);
    if (mail === null) throw new Error(`Email ${index + 1} in the pretend mailbox isn't one`);
    return mail;
  });
}

export function mailboxFrom(file: string): StandInMail[] {
  return readMailbox(readFileSync(file, "utf8"));
}

export type StandInWords = {
  account?: GoogleAccountId;
  id: string;
  threadId?: string;
  from?: string;
  to?: string;
  subject?: string;
  text?: string | null;
  html?: string | null;
  at: number;
  labels?: string[];
  headers?: MailHeader[];
  checks?: "passed" | "failed" | "none";
  attachments?: StandInAttachment[];
  charset?: string;
  apart?: boolean;
  padded?: boolean;
};

function domainIn(from: string): string {
  return /@([^\s<>@]+?)>?\s*$/.exec(from)?.[1] ?? "example.org";
}

export function standInChecks(domain: string, result: "pass" | "fail" = "pass"): string {
  return `mx.google.com;\r\n       dkim=${result} header.i=@${domain} header.s=s1 header.b=AbCd1234;\r\n       spf=${result} (google.com: domain of bounce@${domain} designates 192.0.2.10 as permitted sender) smtp.mailfrom=bounce@${domain};\r\n       dmarc=${result} (p=REJECT sp=REJECT dis=NONE) header.from=${domain}`;
}

export function standInMail(words: StandInWords): StandInMail {
  const account = words.account ?? "a";
  const own = standInAccounts[account].address;
  const from = words.from ?? "Corner Shop <hello@shop.example>";
  const to = words.to ?? own;
  const checks = words.checks ?? "passed";
  const given = new Set((words.headers ?? []).map((one) => one.name.toLowerCase()));
  const usual: MailHeader[] = [
    { name: "Delivered-To", value: own },
    ...(checks === "none" ? [] : [{ name: "Authentication-Results", value: standInChecks(domainIn(from), checks === "passed" ? "pass" : "fail") }]),
    { name: "From", value: from },
    { name: "To", value: to },
    { name: "Subject", value: words.subject ?? "Hello" },
    { name: "Date", value: new Date(words.at).toUTCString().replace("GMT", "+0000") },
    { name: "Message-ID", value: `<${words.id}@${domainIn(from)}>` },
  ];
  return {
    account,
    id: words.id,
    threadId: words.threadId ?? words.id,
    labels: words.labels ?? ["INBOX", "UNREAD"],
    at: words.at,
    headers: [...usual.filter((one) => !given.has(one.name.toLowerCase())), ...(words.headers ?? [])],
    text: words.text === undefined ? (words.html === undefined ? "Hello there" : null) : words.text,
    html: words.html ?? null,
    attachments: words.attachments ?? [],
    ...(words.charset === undefined ? {} : { charset: words.charset }),
    ...(words.apart === true ? { apart: true } : {}),
    ...(words.padded === true ? { padded: true } : {}),
  };
}

const cp1252: Record<string, number> = { "\u20ac": 0x80, "\u2026": 0x85, "\u2018": 0x91, "\u2019": 0x92, "\u201c": 0x93, "\u201d": 0x94, "\u2022": 0x95, "\u2013": 0x96, "\u2014": 0x97 };

function bytesOf(text: string, charset: string): Buffer {
  const name = charset.toLowerCase();
  if (name === "utf-16le") return Buffer.from(text, "utf16le");
  if (name !== "iso-8859-1" && name !== "windows-1252" && name !== "us-ascii") return Buffer.from(text, "utf8");
  return Buffer.from([...text].map((char) => cp1252[char] ?? (char.charCodeAt(0) < 256 && char.length === 1 ? char.charCodeAt(0) : 0x3f)));
}

function plainOf(html: string): string {
  return html
    .replace(/<(style|script|head)\b[^<]*(?:<(?!\/\1)[^<]*)*<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function escaped(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function standInSnippet(mail: StandInMail): string {
  const words = (mail.text ?? plainOf(mail.html ?? "")).replace(/\s+/g, " ").trim();
  return escaped(words.length > 200 ? words.slice(0, 200) : words);
}

function headerIn(mail: StandInMail, name: string): string {
  return mail.headers.filter((one) => one.name.toLowerCase() === name).map((one) => one.value).join(" ");
}

function inWords(text: string): string {
  return ` ${(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(" ")} `;
}

type Searched = { mail: StandInMail; from: string; to: string; subject: string; all: string };
type Match = (one: Searched) => boolean;
const searched = new WeakMap<StandInMail, Searched>();

function searchable(mail: StandInMail): Searched {
  const known = searched.get(mail);
  if (known !== undefined) return known;
  const from = headerIn(mail, "from");
  const to = `${headerIn(mail, "to")} ${headerIn(mail, "cc")}`;
  const subject = headerIn(mail, "subject");
  const made = { mail, from: inWords(from), to: inWords(to), subject: inWords(subject), all: inWords(`${subject} ${from} ${to} ${mail.text ?? ""} ${mail.html === null ? "" : plainOf(mail.html)} ${mail.attachments.map((one) => one.name).join(" ")}`) };
  searched.set(mail, made);
  return made;
}

export class StandInSearchProblem extends Error {}

type SearchToken = { kind: "word" | "phrase" | "open" | "close" | "not"; text: string };

function searchTokens(q: string): SearchToken[] {
  const tokens: SearchToken[] = [];
  let at = 0;
  let fresh = true;
  while (at < q.length) {
    const char = q[at];
    if (/\s/.test(char)) {
      fresh = true;
      at += 1;
    } else if (char === "-" && fresh) {
      tokens.push({ kind: "not", text: "-" });
      fresh = false;
      at += 1;
    } else if (char === "(" || char === "{") {
      tokens.push({ kind: "open", text: char });
      fresh = true;
      at += 1;
    } else if (char === ")" || char === "}") {
      tokens.push({ kind: "close", text: char });
      fresh = true;
      at += 1;
    } else if (char === '"') {
      const end = q.indexOf('"', at + 1);
      tokens.push({ kind: "phrase", text: q.slice(at + 1, end === -1 ? q.length : end) });
      at = end === -1 ? q.length : end + 1;
      fresh = false;
    } else {
      const word = /^[^\s(){}"]+/.exec(q.slice(at))?.[0] ?? char;
      tokens.push({ kind: "word", text: word });
      at += word.length;
      fresh = false;
    }
  }
  return tokens;
}

const dayMs = 86_400_000;
const pacificMs = 8 * 60 * 60_000;
const categories: Record<string, string> = { primary: "CATEGORY_PERSONAL", social: "CATEGORY_SOCIAL", promotions: "CATEGORY_PROMOTIONS", updates: "CATEGORY_UPDATES", forums: "CATEGORY_FORUMS" };
const places: Record<string, string> = { inbox: "INBOX", sent: "SENT", spam: "SPAM", trash: "TRASH", draft: "DRAFT", drafts: "DRAFT" };
const states: Record<string, [string, boolean]> = { unread: ["UNREAD", true], read: ["UNREAD", false], starred: ["STARRED", true], important: ["IMPORTANT", true] };

function momentIn(text: string): number {
  if (/^\d{9,11}$/.test(text)) return Number(text) * 1000;
  const date = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(text);
  if (date === null) throw new StandInSearchProblem(`not a date: ${text}`);
  return Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3])) + pacificMs;
}

function spanIn(text: string): number {
  const span = /^(\d{1,4})([dmy])$/.exec(text);
  if (span === null) throw new StandInSearchProblem(`not a length of time: ${text}`);
  return Number(span[1]) * (span[2] === "d" ? dayMs : span[2] === "m" ? 30 * dayMs : 365 * dayMs);
}

function has(where: "from" | "to" | "subject" | "all", text: string): Match {
  const words = inWords(text);
  return words.trim() === "" ? () => true : (one) => one[where].includes(words);
}

function operator(name: string, value: string, now: number): Match {
  const known = <T>(table: Record<string, T>): T => {
    const found = table[value.toLowerCase()];
    if (found === undefined) throw new StandInSearchProblem(`${name}:${value} isn't one the pretend Gmail knows`);
    return found;
  };
  if (name === "from" || name === "to" || name === "subject") return has(name, value);
  if (name === "after" || name === "newer") {
    const from = momentIn(value);
    return (one) => one.mail.at >= from;
  }
  if (name === "before" || name === "older") {
    const until = momentIn(value);
    return (one) => one.mail.at < until;
  }
  if (name === "newer_than") {
    const span = spanIn(value);
    return (one) => one.mail.at >= now - span;
  }
  if (name === "older_than") {
    const span = spanIn(value);
    return (one) => one.mail.at < now - span;
  }
  if (name === "in" && value.toLowerCase() === "anywhere") return () => true;
  if (name === "in") {
    const label = known(places);
    return (one) => one.mail.labels.includes(label);
  }
  if (name === "is") {
    const [label, there] = known(states);
    return (one) => one.mail.labels.includes(label) === there;
  }
  if (name === "category") {
    const label = known(categories);
    return (one) => one.mail.labels.includes(label);
  }
  if (name === "label") return (one) => one.mail.labels.includes(value.toUpperCase());
  if (name === "rfc822msgid") return (one) => headerIn(one.mail, "message-id").trim().replace(/^<|>$/g, "") === value.replace(/^<|>$/g, "");
  if (name === "has" && value.toLowerCase() === "attachment") return (one) => one.mail.attachments.length > 0;
  if (name === "list") return (one) => inWords(headerIn(one.mail, "list-id")).includes(inWords(value));
  throw new StandInSearchProblem(`${name}: isn't one the pretend Gmail knows`);
}

export function standInSearch(q: string, now: number): (mail: StandInMail) => boolean {
  const tokens = searchTokens(q);
  let at = 0;
  const every = (tests: Match[]): Match => (one) => tests.every((test) => test(one));
  const some = (tests: Match[]): Match => (one) => tests.some((test) => test(one));

  function group(field: string | null, closed: string | null): Match {
    const tests: Match[] = [];
    while (at < tokens.length && !(tokens[at].kind === "close" && closed !== null)) {
      if (tokens[at].kind === "close") throw new StandInSearchProblem("a bracket too many");
      let test = one(field);
      while (at < tokens.length && tokens[at].kind === "word" && tokens[at].text === "OR") {
        at += 1;
        test = some([test, one(field)]);
      }
      tests.push(test);
    }
    if (closed !== null) {
      if (tokens[at]?.text !== closed) throw new StandInSearchProblem("a bracket is missing");
      at += 1;
    }
    return closed === "}" ? some(tests) : every(tests);
  }

  function one(field: string | null): Match {
    const token = tokens[at];
    if (token === undefined) throw new StandInSearchProblem("something is missing at the end");
    at += 1;
    if (token.kind === "not") {
      const test = one(field);
      return (mail) => !test(mail);
    }
    if (token.kind === "open") return group(field, token.text === "(" ? ")" : "}");
    if (token.kind === "phrase" || field !== null) return field === null ? has("all", token.text) : operator(field, token.text, now);
    const asked = /^([A-Za-z][A-Za-z0-9_]*):(.*)$/.exec(token.text);
    if (asked === null) return has("all", token.text);
    const name = asked[1].toLowerCase();
    return asked[2] === "" ? one(name) : operator(name, asked[2], now);
  }

  const test = group(null, null);
  return (mail) => test(searchable(mail));
}

type FieldTree = Map<string, FieldTree>;

function readFields(text: string): FieldTree {
  let at = 0;
  const list = (): FieldTree => {
    const tree: FieldTree = new Map();
    while (at < text.length && text[at] !== ")") {
      const name = /^[A-Za-z*]+/.exec(text.slice(at))?.[0] ?? "";
      if (name === "") throw new StandInSearchProblem("fields");
      at += name.length;
      let under: FieldTree = new Map();
      if (text[at] === "/") {
        at += 1;
        const from = at;
        while (at < text.length && !/[,)]/.test(text[at])) at += 1;
        under = readFields(text.slice(from, at));
      } else if (text[at] === "(") {
        at += 1;
        under = list();
        at += 1;
      }
      tree.set(name, under);
      if (text[at] === ",") at += 1;
    }
    return tree;
  };
  return list();
}

function onlyFields(value: unknown, tree: FieldTree): unknown {
  if (tree.size === 0) return value;
  if (Array.isArray(value)) return value.map((one) => onlyFields(one, tree));
  if (!isObject(value)) return value;
  return Object.fromEntries(Object.entries(value).filter(([name]) => tree.has(name)).map(([name, held]) => [name, onlyFields(held, tree.get(name) as FieldTree)]));
}

function problem(code: number, reason: string, message: string, domain = "global", headers?: Record<string, string>): StandInReply {
  return { status: code, body: { error: { errors: [{ domain, reason, message }], code, message } }, ...(headers === undefined ? {} : { headers }) };
}

const notFound = () => problem(404, "notFound", "Requested entity was not found.");
const badAsk = (message: string) => problem(400, "invalidArgument", message);
const noScope = () => problem(403, "insufficientPermissions", "Request had insufficient authentication scopes.");
const tooFast = () => problem(403, "userRateLimitExceeded", "User Rate Limit Exceeded", "usageLimits");

type HistoryKind = "messageAdded" | "messageDeleted" | "labelAdded" | "labelRemoved";
type HistoryLine = { id: number; kind: HistoryKind; mail: { id: string; threadId: string; labelIds: string[] }; labels: string[] };
const historyNames: Record<HistoryKind, string> = { messageAdded: "messagesAdded", messageDeleted: "messagesDeleted", labelAdded: "labelsAdded", labelRemoved: "labelsRemoved" };

type Box = { mail: Map<string, StandInMail>; order: StandInMail[] | null; hidden: Set<string>; history: HistoryLine[]; historyId: number; oldest: number; charged: { at: number; units: number }[]; tokens: number; expired: number; scopes: string[]; address: string; label: string | null; signedIn: boolean };
type Fault = { kind: StandInFault; left: number; on: StandInAsk | null; account: GoogleAccountId | null; id: string | null; seconds: number };

const changeable = new Set(["INBOX", "UNREAD", "STARRED", "IMPORTANT", "SPAM", "TRASH", ...Object.values(categories)]);

function askOf(method: string, path: string, query: URLSearchParams): { ask: keyof typeof standInUnits; id: string | null; part: string | null } {
  const at = (ask: keyof typeof standInUnits, id: string | null = null, part: string | null = null) => ({ ask, id, part });
  if (method === "GET" && path === "/profile") return at("profile");
  if (method === "GET" && path === "/history") return at("history");
  if (method === "GET" && path === "/messages") return at("list");
  if (method === "POST" && path === "/messages/batchModify") return at("batch");
  if (method === "POST" && path === "/messages/send") return at("send");
  const label = /^\/labels\/([A-Z_]+)$/.exec(path);
  if (method === "GET" && label !== null) return at("label", label[1]);
  const part = /^\/messages\/([^/]+)\/attachments\/([^/]+)$/.exec(path);
  if (method === "GET" && part !== null) return at("part", decodeURIComponent(part[1]), decodeURIComponent(part[2]));
  const one = /^\/messages\/([^/]+)(\/modify)?$/.exec(path);
  if (one !== null && one[2] !== undefined && method === "POST") return at("modify", decodeURIComponent(one[1]));
  if (one !== null && one[2] === undefined && method === "GET") {
    const format = query.get("format") ?? "full";
    return at(format === "metadata" || format === "minimal" ? "get" : "whole", decodeURIComponent(one[1]));
  }
  return at("refused");
}

function readSent(raw: string): { headers: MailHeader[]; text: string } {
  const split = raw.indexOf("\r\n\r\n");
  const top = split === -1 ? raw : raw.slice(0, split);
  const rest = split === -1 ? "" : raw.slice(split + 4);
  const headers = top
    .replace(/\r\n[ \t]+/g, " ")
    .split("\r\n")
    .map((line) => ({ name: line.slice(0, line.indexOf(":")), value: line.slice(line.indexOf(":") + 1).trim() }));
  const how = headers.find((one) => one.name.toLowerCase() === "content-transfer-encoding")?.value.toLowerCase() ?? "7bit";
  if (how === "base64") return { headers, text: Buffer.from(rest, "base64").toString("utf8") };
  if (how !== "quoted-printable") return { headers, text: rest };
  const joined = rest.replace(/=\r\n/g, "");
  return { headers, text: Buffer.from(joined.replace(/=([0-9A-F]{2})/g, (_whole, hex: string) => String.fromCharCode(parseInt(hex, 16))), "latin1").toString("utf8") };
}

export type StandInGmail = ReturnType<typeof standInGmail>;

export function standInGmail(options: StandInGmailOptions = {}) {
  const now = options.now ?? (() => Date.now());
  const accounts = options.accounts ?? standInAccounts;
  const boxes = new Map<GoogleAccountId, Box>();
  const outbox: StandInSent[] = [];
  const refused: string[] = [];
  const forgot: GoogleAccountId[] = [];
  const faults: Fault[] = [];
  let fetches = 0;
  let going = 0;
  let mostGoing = 0;
  let sends = 0;

  for (const id of googleAccountIds) {
    const account = accounts[id];
    if (account === undefined) continue;
    boxes.set(id, { mail: new Map(), order: null, hidden: new Set(), history: [], historyId: 8_000_000, oldest: 8_000_000, charged: [], tokens: 1, expired: 0, scopes: account.scopes ?? [gmailModifyScope], address: account.address, label: account.label ?? null, signedIn: true });
  }

  function boxOf(id: GoogleAccountId): Box {
    const box = boxes.get(id);
    if (box === undefined) throw new Error(`The pretend Gmail has no account ${id}`);
    return box;
  }

  function put(mail: StandInMail): void {
    const box = boxOf(mail.account);
    box.mail.set(mail.id, { ...mail, labels: [...mail.labels] });
    box.order = null;
  }

  function note(box: Box, kind: HistoryKind, mail: StandInMail, labels: string[]): void {
    box.historyId += 5;
    box.history.push({ id: box.historyId, kind, mail: { id: mail.id, threadId: mail.threadId, labelIds: [...mail.labels] }, labels });
  }

  for (const mail of options.mail ?? []) put(mail);

  function newestFirst(box: Box): StandInMail[] {
    box.order ??= [...box.mail.values()].sort((left, right) => right.at - left.at);
    return box.order;
  }

  function change(box: Box, mail: StandInMail, add: string[], remove: string[]): void {
    const added = add.filter((label) => !mail.labels.includes(label));
    const removed = remove.filter((label) => mail.labels.includes(label));
    mail.labels = [...mail.labels.filter((label) => !removed.includes(label)), ...added];
    if (added.length > 0) note(box, "labelAdded", mail, added);
    if (removed.length > 0) note(box, "labelRemoved", mail, removed);
  }

  function changeIn(value: unknown): { add: string[]; remove: string[] } | null {
    if (!isObject(value)) return null;
    const add = value.addLabelIds ?? [];
    const remove = value.removeLabelIds ?? [];
    const fine = (labels: unknown): labels is string[] => Array.isArray(labels) && labels.length <= 100 && labels.every((one) => typeof one === "string" && changeable.has(one));
    return fine(add) && fine(remove) && add.length + remove.length > 0 ? { add, remove } : null;
  }

  function encoded(bytes: Buffer, mail: StandInMail): string {
    const text = bytes.toString("base64url");
    return mail.padded === true ? text.padEnd(Math.ceil(text.length / 4) * 4, "=") : text;
  }

  function partsOf(mail: StandInMail): { root: Record<string, unknown>; held: Map<string, Buffer> } {
    const charset = mail.charset ?? "UTF-8";
    const held = new Map<string, Buffer>();
    fetches += 1;
    const behind = (partId: string) => `ANGj${fetches}_${partId.replaceAll(".", "-") || "root"}`;
    const words = (partId: string, type: string, text: string, top: boolean): Record<string, unknown> => {
      const bytes = bytesOf(text, charset);
      held.set(partId.replaceAll(".", "-") || "root", bytes);
      const kind = { name: "Content-Type", value: `${type}; charset="${charset}"` };
      const body = mail.apart === true ? { attachmentId: behind(partId), size: bytes.length } : { size: bytes.length, ...(bytes.length === 0 ? {} : { data: encoded(bytes, mail) }) };
      return { partId, mimeType: type, filename: "", headers: top ? topHeaders(kind.value) : [kind], body };
    };
    const topHeaders = (type: string): MailHeader[] => (headerIn(mail, "content-type") === "" ? [...mail.headers, { name: "Content-Type", value: type }] : mail.headers);
    const spoken = (partId: string, top: boolean): Record<string, unknown> => {
      const under = partId === "" ? "" : `${partId}.`;
      if (mail.text !== null && mail.html !== null) {
        const type = 'multipart/alternative; boundary="b1"';
        return { partId, mimeType: "multipart/alternative", filename: "", headers: top ? topHeaders(type) : [{ name: "Content-Type", value: type }], body: { size: 0 }, parts: [words(`${under}0`, "text/plain", mail.text, false), words(`${under}1`, "text/html", mail.html, false)] };
      }
      return mail.html !== null ? words(partId, "text/html", mail.html, top) : words(partId, "text/plain", mail.text ?? "", top);
    };
    if (mail.attachments.length === 0) return { root: spoken("", true), held };
    const files = mail.attachments.map((one, index) => {
      const partId = String(index + 1);
      if (one.data !== null) held.set(partId, Buffer.from(one.data, "base64"));
      return { partId, mimeType: one.type, filename: one.name, headers: [{ name: "Content-Type", value: one.type }, { name: "Content-Disposition", value: `attachment; filename="${one.name}"` }], body: { attachmentId: behind(partId), size: one.size } };
    });
    return { root: { partId: "", mimeType: "multipart/mixed", filename: "", headers: topHeaders('multipart/mixed; boundary="b0"'), body: { size: 0 }, parts: [spoken("0", false), ...files] }, held };
  }

  function shown(box: Box, mail: StandInMail, query: URLSearchParams): StandInReply {
    const format = query.get("format") ?? "full";
    const { root } = partsOf(mail);
    const outer = { id: mail.id, threadId: mail.threadId, ...(mail.labels.length === 0 ? {} : { labelIds: [...mail.labels] }), snippet: standInSnippet(mail), sizeEstimate: (mail.text ?? "").length + (mail.html ?? "").length + 2000, historyId: String(box.historyId), internalDate: String(mail.at) };
    if (format === "minimal") return { status: 200, body: outer };
    if (format === "full") return { status: 200, body: { ...outer, payload: root } };
    if (format !== "metadata") return badAsk("Invalid format");
    const wanted = query.getAll("metadataHeaders").map((one) => one.toLowerCase());
    return { status: 200, body: { ...outer, payload: { mimeType: root.mimeType, headers: mail.headers.filter((one) => wanted.length === 0 || wanted.includes(one.name.toLowerCase())) } } };
  }

  function listed(box: Box, query: URLSearchParams): StandInReply {
    const q = query.get("q") ?? "";
    const most = Number(query.get("maxResults") ?? "100");
    if (!Number.isInteger(most) || most < 1 || most > standInPage) return badAsk("Invalid maxResults");
    const from = Number(query.get("pageToken") ?? "0");
    if (!Number.isInteger(from) || from < 0) return badAsk("Invalid pageToken");
    const labels = query.getAll("labelIds");
    const matches = standInSearch(q, now());
    const everywhere = query.get("includeSpamTrash") === "true" || /\bin:(anywhere|spam|trash)\b/i.test(q) || labels.includes("SPAM") || labels.includes("TRASH");
    const found = newestFirst(box).filter((mail) => (everywhere || (!mail.labels.includes("SPAM") && !mail.labels.includes("TRASH"))) && labels.every((label) => mail.labels.includes(label)) && matches(mail));
    const page = found.slice(from, from + most);
    return { status: 200, body: { ...(page.length === 0 ? {} : { messages: page.map((mail) => ({ id: mail.id, threadId: mail.threadId })) }), ...(from + most < found.length ? { nextPageToken: String(from + most) } : {}), resultSizeEstimate: Math.min(found.length, 500) } };
  }

  function changesSince(box: Box, query: URLSearchParams): StandInReply {
    const start = query.get("startHistoryId") ?? "";
    if (!/^\d{1,20}$/.test(start)) return badAsk("Invalid startHistoryId");
    if (Number(start) < box.oldest || Number(start) > box.historyId) return notFound();
    const kinds = query.getAll("historyTypes");
    const label = query.get("labelId");
    const most = Number(query.get("maxResults") ?? "100");
    if (!Number.isInteger(most) || most < 1 || most > standInPage) return badAsk("Invalid maxResults");
    const from = Number(query.get("pageToken") ?? "0");
    const found = box.history.filter((line) => line.id > Number(start) && (kinds.length === 0 || kinds.includes(line.kind)) && (label === null || line.mail.labelIds.includes(label) || line.labels.includes(label)));
    const history = found.slice(from, from + most).map((line) => {
      const { labelIds, ...plain } = line.mail;
      const added = line.kind === "messageAdded" || line.kind === "messageDeleted";
      return { id: String(line.id), messages: [plain], [historyNames[line.kind]]: [added ? { message: { ...plain, labelIds } } : { message: plain, labelIds: line.labels }] };
    });
    return { status: 200, body: { ...(history.length === 0 ? {} : { history }), ...(from + most < found.length ? { nextPageToken: String(from + most) } : {}), historyId: String(box.historyId) } };
  }

  function sent(account: GoogleAccountId, box: Box, value: unknown): StandInReply {
    if (!isObject(value) || typeof value.raw !== "string" || !/^[A-Za-z0-9_-]+=*$/.test(value.raw)) return badAsk("Invalid raw");
    const threadId = value.threadId;
    if (threadId !== undefined && (typeof threadId !== "string" || ![...box.mail.values()].some((mail) => mail.threadId === threadId))) return notFound();
    const raw = Buffer.from(value.raw, "base64url").toString("utf8");
    const { headers, text } = readSent(raw);
    if (!headers.some((one) => one.name.toLowerCase() === "to" && one.value !== "")) return badAsk("Recipient address required");
    sends += 1;
    const id = `5e${account}${String(sends).padStart(13, "0")}`;
    const kept = options.keepsMessageIds === true ? headers : headers.map((one) => (one.name.toLowerCase() === "message-id" ? { name: one.name, value: `<CA${id}@mail.gmail.com>` } : one));
    const mail: StandInMail = { account, id, threadId: typeof threadId === "string" ? threadId : id, labels: ["SENT"], at: now(), headers: kept, text, html: null, attachments: [] };
    put(mail);
    note(box, "messageAdded", mail, []);
    outbox.push({ account, id, threadId: mail.threadId, raw, headers, text });
    return { status: 200, body: { id, threadId: mail.threadId, labelIds: ["SENT"] } };
  }

  function did(account: GoogleAccountId, box: Box, request: SeenRequest, asked: ReturnType<typeof askOf>): StandInReply {
    const query = request.url.searchParams;
    const wide = box.scopes.includes(gmailModifyScope) && !box.scopes.includes(gmailScope);
    const reads = wide || (box.scopes.includes(oldGmailScope) && !box.scopes.includes(gmailScope));
    if (!box.scopes.some((scope) => scope === gmailModifyScope || scope === gmailScope || scope === oldGmailScope)) return noScope();
    let body: unknown = null;
    if (request.method === "POST") {
      try {
        body = JSON.parse(request.body);
      } catch {
        return badAsk("Invalid JSON");
      }
    }
    if (asked.ask === "refused") {
      refused.push(`${request.method} ${request.url.pathname.replace("/gmail/v1/users/me", "")}`);
      return noScope();
    }
    if (asked.ask === "profile") return { status: 200, body: { emailAddress: box.address, messagesTotal: box.mail.size, threadsTotal: new Set([...box.mail.values()].map((mail) => mail.threadId)).size, historyId: String(box.historyId) } };
    if (asked.ask === "history") return changesSince(box, query);
    if (asked.ask === "label") {
      const under = [...box.mail.values()].filter((mail) => mail.labels.includes(asked.id as string));
      const unread = under.filter((mail) => mail.labels.includes("UNREAD")).length;
      return { status: 200, body: { id: asked.id, name: asked.id, type: "system", messagesTotal: under.length, ...(unread === 0 ? {} : { messagesUnread: unread }) } };
    }
    if (asked.ask === "list") return query.get("q") !== null && !reads ? problem(403, "forbidden", "Metadata scope does not support 'q' parameter") : listed(box, query);
    if (asked.ask === "whole" && !reads) return problem(403, "forbidden", "Metadata scope doesn't allow format FULL");
    if ((asked.ask === "part" && !reads) || ((asked.ask === "modify" || asked.ask === "batch" || asked.ask === "send") && !wide)) return noScope();
    if (asked.ask === "send") return sent(account, box, body);
    if (asked.ask === "batch") {
      const labels = changeIn(body);
      const ids = isObject(body) ? body.ids : null;
      if (labels === null || !Array.isArray(ids) || ids.length === 0 || ids.length > 1000 || !ids.every((one) => typeof one === "string")) return badAsk("Invalid batchModify");
      for (const id of ids as string[]) {
        const mail = box.hidden.has(id) ? undefined : box.mail.get(id);
        if (mail !== undefined) change(box, mail, labels.add, labels.remove);
      }
      return { status: 204 };
    }
    const mail = box.hidden.has(asked.id as string) ? undefined : box.mail.get(asked.id as string);
    if (mail === undefined) return notFound();
    if (asked.ask === "modify") {
      const labels = changeIn(body);
      if (labels === null) return badAsk("Invalid label");
      change(box, mail, labels.add, labels.remove);
      return { status: 200, body: { id: mail.id, threadId: mail.threadId, labelIds: [...mail.labels] } };
    }
    if (asked.ask === "part") {
      const bytes = partsOf(mail).held.get(/^ANGj\d+_(.+)$/.exec(asked.part as string)?.[1] ?? "");
      return bytes === undefined ? notFound() : { status: 200, body: { size: bytes.length, data: encoded(bytes, mail) } };
    }
    return shown(box, mail, query);
  }

  function broken(fault: Fault): StandInReply | null {
    if (fault.kind === "slow-down") return problem(429, "rateLimitExceeded", "Too many concurrent requests for user");
    if (fault.kind === "slow-down-words") return { status: 429, text: "Too many requests: User-rate limit exceeded" };
    if (fault.kind === "slow-down-header") return problem(429, "rateLimitExceeded", "User-rate limit exceeded.", "global", { "retry-after": String(fault.seconds) });
    if (fault.kind === "slow-down-until") return problem(429, "rateLimitExceeded", `User-rate limit exceeded.  Retry after ${new Date(now() + fault.seconds * 1000).toISOString()}`);
    if (fault.kind === "user-rate") return tooFast();
    if (fault.kind === "project-rate") return problem(403, "rateLimitExceeded", "Rate Limit Exceeded", "usageLimits");
    if (fault.kind === "day-limit") return problem(403, "dailyLimitExceeded", "Daily Limit Exceeded", "usageLimits");
    if (fault.kind === "no-scope") return noScope();
    if (fault.kind === "api-off") return problem(403, "accessNotConfigured", "Gmail API has not been used in this project before or it is disabled.", "usageLimits");
    if (fault.kind === "signed-out") return problem(401, "authError", "Invalid Credentials");
    if (fault.kind === "broken") return { status: 500, text: "<!DOCTYPE html><title>Error 500 (Server Error)!!1</title>", headers: { "content-type": "text/html" } };
    if (fault.kind === "unavailable") return problem(503, "backendError", "The service is currently unavailable.");
    if (fault.kind === "too-old" || fault.kind === "gone") return notFound();
    if (fault.kind === "not-json") return { status: 200, text: "<html>Sign in to the network</html>" };
    if (fault.kind === "bad-ask") return badAsk("Invalid To header");
    if (fault.kind === "invalid-grant") return { status: 400, body: { error: "invalid_grant" } };
    return null;
  }

  function faultFor(ask: StandInAsk, account: GoogleAccountId | null, id: string | null = null): Fault | null {
    const found = faults.find((fault) => fault.left > 0 && (fault.on === null ? ask !== "token" : fault.on === ask) && (fault.account === null || fault.account === account) && (fault.id === null || fault.id === id));
    if (found !== undefined) found.left -= 1;
    return found ?? null;
  }

  function access(id: GoogleAccountId, box: Box): string {
    return `ya29.stand-in-${id}-${box.tokens}`;
  }

  function tokenReply(request: SeenRequest): StandInReply {
    const form = formOf(request);
    const id = googleAccountIds.find((one) => [form.refresh_token, form.code, form.token].some((held) => held === `1//stand-in-${one}` || held === `stand-in-code-${one}`));
    const fault = faultFor("token", id ?? null);
    const answer = fault === null ? null : broken(fault);
    if (answer !== null) return answer;
    const box = id === undefined ? undefined : boxes.get(id);
    if (id === undefined || box === undefined) return { status: 400, body: { error: "invalid_grant" } };
    if (request.url.pathname === "/revoke") {
      box.signedIn = false;
      return { status: 200, body: {} };
    }
    if (form.grant_type === "refresh_token" && !box.signedIn) return { status: 400, body: { error: "invalid_grant" } };
    box.signedIn = true;
    box.tokens += 1;
    return grantReply(access(id, box), form.grant_type === "refresh_token" ? null : `1//stand-in-${id}`, box.scopes.join(" "));
  }

  function whose(request: SeenRequest): GoogleAccountId | null {
    const token = /^Bearer ya29\.stand-in-([ab])-(\d+)$/.exec(request.headers.authorization ?? "");
    const box = token === null ? undefined : boxes.get(token[1] as GoogleAccountId);
    return token === null || box === undefined || !box.signedIn || Number(token[2]) <= box.expired ? null : (token[1] as GoogleAccountId);
  }

  async function answer(request: SeenRequest): Promise<StandInReply> {
    await new Promise((resolve) => setImmediate(resolve));
    if (request.url.hostname === tokenHost) return tokenReply(request);
    if (request.url.hostname !== "gmail.googleapis.com" || !request.url.pathname.startsWith("/gmail/v1/users/me/")) throw new TypeError("fetch failed");
    const account = whose(request);
    if (account === null) return problem(401, "authError", "Invalid Credentials");
    const box = boxOf(account);
    const asked = askOf(request.method, request.url.pathname.slice("/gmail/v1/users/me".length), request.url.searchParams);
    box.charged = box.charged.filter((one) => one.at > now() - 60_000);
    const units = standInUnits[asked.ask];
    if (box.charged.reduce((sum, one) => sum + one.units, 0) + units > standInUnitsAMinute) return tooFast();
    box.charged.push({ at: now(), units });
    const fault = faultFor(asked.ask, account, asked.id);
    if (fault?.kind === "lost") throw new TypeError("fetch failed");
    if (fault?.kind === "hang") return new Promise<StandInReply>(() => undefined);
    const wrong = fault === null ? null : broken(fault);
    if (wrong !== null) return wrong;
    let reply: StandInReply;
    try {
      reply = did(account, box, request, asked);
    } catch (error) {
      if (!(error instanceof StandInSearchProblem)) throw error;
      return badAsk(error.message);
    }
    if (fault?.kind === "lost-after") throw new TypeError("fetch failed");
    const fields = request.url.searchParams.get("fields");
    return fields === null || reply.status !== 200 ? reply : { ...reply, body: onlyFields(reply.body, readFields(fields)) };
  }

  const { fetcher, seen } = standInGoogle(async (request) => {
    going += 1;
    mostGoing = Math.max(mostGoing, going);
    try {
      return await answer(request);
    } finally {
      going -= 1;
    }
  });

  const saved = (): SavedAccount[] =>
    [...boxes].filter(([, box]) => box.signedIn).map(([id, box]) => ({ id, label: box.label, refreshToken: `1//stand-in-${id}`, scopes: [...box.scopes], signedInAt: "2026-12-01T09:00:00.000Z", refreshedAt: null }));

  const auth: GoogleAuth = {
    startSignIn: () => ({ url: "", expiresAt: "" }),
    finishSignIn: async () => Promise.reject(new Error("The pretend sign-in isn't here: use createGoogleAuth with this fetcher")),
    signOut: async (id) => {
      boxOf(id).signedIn = false;
      return { signedIn: false, revoked: true };
    },
    status: async () => ({ accounts: [], signingIn: null, redirectUri: "" }),
    accounts: async () => saved(),
    accessToken: async (id) => {
      const fault = faultFor("token", id);
      if (fault?.kind === "invalid-grant") boxOf(id).signedIn = false;
      else if (fault !== null) throw new GoogleProblem(502, "Google refused to renew the sign-in (500)");
      if (!boxOf(id).signedIn) throw new GoogleProblem(409, notSignedIn);
      return access(id, boxOf(id));
    },
    forgetAccess: (id) => {
      forgot.push(id);
      boxOf(id).tokens += 1;
    },
  };

  return {
    fetcher,
    auth,
    seen,
    outbox,
    refused,
    forgot,
    fault(kind: StandInFault, more: StandInFaultOptions = {}): void {
      faults.push({ kind, left: more.times ?? 1, on: more.on ?? null, account: more.account ?? null, id: more.id ?? null, seconds: more.seconds ?? 5 });
    },
    mend(): void {
      faults.length = 0;
    },
    deliver(...mail: StandInMail[]): void {
      for (const one of mail) {
        put(one);
        note(boxOf(one.account), "messageAdded", one, []);
      }
    },
    vanish(account: GoogleAccountId, id: string): void {
      boxOf(account).hidden.add(id);
    },
    expire(account: GoogleAccountId): void {
      const box = boxOf(account);
      box.expired = box.tokens;
    },
    forgetHistory(account: GoogleAccountId): void {
      const box = boxOf(account);
      box.historyId += 5;
      box.oldest = box.historyId;
      box.history = [];
    },
    scopes(account: GoogleAccountId, scopes: string[]): void {
      boxOf(account).scopes = [...scopes];
    },
    mail(account: GoogleAccountId, id: string): StandInMail | null {
      return boxes.get(account)?.mail.get(id) ?? null;
    },
    labels(account: GoogleAccountId, id: string): string[] {
      return [...(boxes.get(account)?.mail.get(id)?.labels ?? [])];
    },
    units(account: GoogleAccountId): number {
      return boxOf(account).charged.filter((one) => one.at > now() - 60_000).reduce((sum, one) => sum + one.units, 0);
    },
    mostAtOnce(): number {
      return mostGoing;
    },
  };
}
