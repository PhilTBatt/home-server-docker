import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { unseenCharacters } from "../../unseen.js";
import { londonDay } from "../google/calendar.js";
import { freeMail } from "./names.js";
import { mailboxesIn, sameBox } from "./head.js";
import { tidyLines } from "./html.js";
import { headerNamed, idsInHeader, oneAddress, replySubject, threadHeaders, writeMessage } from "./message.js";
import type { Opened, OpenedMail, Readers } from "./opened.js";
import { mostReplyWords, mostWant, type AskClaude, type EmailBox, type EmailFailure, type Head, type RawMail } from "./types.js";
import { statusIn, type EmailLog } from "./undo.js";

export const draftsMost = 5;
export const draftKeptMs = 24 * 3_600_000;
export const yesKeptMs = 10 * 60_000;
export const notesMost = 12;
export const replyAskMs = 100_000;
export const sendMs = 60_000;
export const sentWithinSeconds = 300;
export const mostSentRead = 20;
export const sentLookMs = 15_000;
export const sentLookWaits: readonly number[] = [0, 2_000, 5_000];
export const draftIdPattern = /^[0-9a-f]{16}$/;
export const yesPattern = /^[0-9a-f]{16}$/;

export const draftWhys: Record<EmailFailure, string> = {
  "claude-failed": "Claude couldn't be asked just now, so there's nothing to read yet",
  "bad-answer": "What Claude wrote wasn't a plain reply, so the hub threw it away",
  "too-slow": "Claude took too long to write it",
  guest: "The hub went into guest mode while it was being written",
  locked: "The hub was locked down while it was being written",
  "no-jarvis": "Jarvis isn't running, and he's the one who asks Claude",
  day: "That's as many as Claude writes in a day",
};
export const replyRefusals = {
  full: "Five replies are waiting already: send or drop one first",
  gone: "That email isn't in Gmail any more",
  secret: "That's a security message, so Claude never sees it: answer it in Gmail",
  nobody: "That email has no plain address to reply to",
  jarvis: "Jarvis isn't running, and he's the one who asks Claude",
} as const;

export type DraftState = "writing" | "ready" | "failed";
export type DraftView = { id: string; key: string; state: DraftState; why: string | null; to: string; toNote: string | null; subject: string; text: string | null; notes: string[] };
export type DraftRow = { id: string; to: string; subject: string; state: DraftState; why: string | null };
export type ReadyView = { yes: string; account: string; to: string; subject: string; text: string };
export type SendResult = "sent" | "none" | "not-that" | "going" | "refused" | "unsure" | "shut" | "older";
export type Went = "yes" | "no" | "unsure" | "unknown";
export type Begun = { draft: string } | { refused: string };
export type Replies = {
  begin(key: string, want: string, by: "phone" | "voice", signal: AbortSignal): Promise<Begun>;
  list(): DraftRow[];
  view(id: string): DraftView | null;
  ready(id: string, text: string): ReadyView | "none" | "writing" | "sent";
  send(id: string, yes: string): Promise<SendResult>;
  went(id: string, yes: string): Promise<Went>;
  drop(id: string): boolean;
  clear(): void;
  tidy(): void;
};

type Pending = { yes: Buffer; of: string; until: number; text: string };
type Tried = { yes: Buffer; messageId: string; at: number; text: string };
type Draft = { id: string; at: number; key: string; want: string; own: string; head: Head; thread: ReturnType<typeof threadHeaders>; state: DraftState; why: string | null; to: string; toNote: string | null; subject: string; text: string | null; notes: string[]; pending: Pending | null; sending: { yes: Buffer; result: Promise<SendResult> } | null; tried: Tried[]; gone: Buffer[] };

export function tidyWords(value: unknown, most: number): string | null {
  if (typeof value !== "string" || value.length > most * 4) return null;
  const text = value
    .replace(/\r\n?|[\u0085\u2028\u2029]/g, "\n")
    .replace(/\t/g, " ")
    .split("\n")
    .map((line) => line.replace(unseenCharacters, "").trimEnd())
    .join("\n")
    .trim();
  return text === "" || [...text].length > most ? null : text;
}

const linkWords = /\b(?:https?:\/\/|www\.)[^\s<>"]+|(?<![@\p{L}\p{N}.-])(?:[\p{L}\p{N}-]{1,63}\.){1,8}[a-z]{2,24}(?![\p{L}\p{N}@])(?:\/[^\s<>"]*)?/giu;
const addressWords = /[^\s<>,;:()"]{1,64}@[^\s<>,;:()"]{1,253}/g;
const longNumbers = /\+?\(?\d(?:[ ()\u2010-\u2015-]{0,3}\d){4,30}/g;
const amounts = /(?:[£$€]\s?\d[\d,]{0,15}(?:\.\d{1,2})?|\d[\d,]{0,15}(?:\.\d{1,2})?\s?(?:pounds?|quid|euros?|dollars?|gbp|eur|usd|pence)\b)/gi;
const anyNumber = /\d[\d,]{0,15}(?:\.\d{1,2})?/g;

const digits = (text: string) => text.replace(/\D+/g, "");
const worth = (text: string) => text.replace(/[^\d.]/g, "").replace(/\.0{1,2}$/, "");
const trimmed = (text: string) => text.replace(/[.,;:!?)'\]]+$/, "");

export function notesOn(text: string, want: string): string[] {
  const read = text.normalize("NFKC");
  const his = want.normalize("NFKC");
  const hisWords = his.toLowerCase();
  const hisNumbers = [...(his.match(longNumbers) ?? []), ...(his.match(/\d+/g) ?? [])].map(digits);
  const hisAmounts = new Set((his.match(anyNumber) ?? []).map(worth));
  const notes: string[] = [];
  const add = (says: string, found: string) => notes.push(`${says}: ${found.length > 80 ? `${found.slice(0, 80)}...` : found}`);
  for (const found of new Set((read.match(addressWords) ?? []).map(trimmed))) if (!hisWords.includes(found.toLowerCase())) add("It has an email address you didn't give", found);
  for (const found of new Set((read.match(linkWords) ?? []).map(trimmed))) if (!hisWords.includes(found.toLowerCase())) add("It has a link you didn't give", found);
  for (const found of new Set(read.match(amounts) ?? [])) if (!hisAmounts.has(worth(found))) add("It has an amount you didn't say", found);
  for (const found of new Set(read.match(longNumbers) ?? [])) if (!hisNumbers.includes(digits(found))) add("It has a number you didn't say", found);
  return [...new Set(notes)].slice(0, notesMost);
}

const nobodyReads = /^(?:no[._-]?reply|do[._-]?not[._-]?reply|donotreply|mailer-daemon|bounces?)(?:[+._@-]|$)/i;
const sender = (address: string) => (/@(?:gmail|googlemail)\.com$/i.test(address) ? `${address.slice(0, address.lastIndexOf("@")).split("+")[0].replace(/\./g, "")}@gmail.com` : address).toLowerCase();
const domainIn = (address: string) => address.slice(address.lastIndexOf("@") + 1).toLowerCase();

export function replyTarget(head: Head, warn: string | null, sameOrg: Readers["sameOrg"]): { to: string | null; note: string | null } {
  const to = oneAddress(head.replyTo ?? head.address);
  if (to === null) return { to: null, note: null };
  const from = head.domain ?? (head.address === null ? null : domainIn(head.address));
  const elsewhere = from !== null && !sameOrg(domainIn(to), from);
  const another = !elsewhere && from !== null && freeMail.has(from) && head.address !== null && sender(to) !== sender(head.address);
  const notes = [
    ...(warn === null ? [] : [warn]),
    ...(elsewhere ? [`It came from ${from}, but a reply goes to ${domainIn(to)}`] : []),
    ...(another ? [`It came from ${head.address}, but a reply goes to ${to}`] : []),
    ...(from === null ? ["It doesn't say plainly who it's from"] : []),
    ...(head.replyUnread === true ? ["It asks for answers somewhere else, but the hub can't use that address, so a reply goes to who sent it"] : []),
    ...(nobodyReads.test(to) ? ["That's an address nobody reads"] : []),
  ];
  return { to, note: notes.length === 0 ? null : notes.join(". ") };
}

const flat = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim();

export function isThatReply(raw: Pick<RawMail, "headers">, text: string, wanted: { messageId: string; to: string; subject: string; text: string }): boolean {
  const ids = ["message-id", "x-google-original-message-id"].flatMap((name) => idsInHeader(headerNamed(raw.headers, name)));
  if (ids.includes(wanted.messageId)) return true;
  const to = mailboxesIn(headerNamed(raw.headers, "to") ?? "") ?? [];
  return to.length === 1 && to[0].address !== null && sameBox(to[0].address, wanted.to) && replySubject(raw.headers) === wanted.subject && flat(tidyLines(text)) === flat(tidyLines(wanted.text));
}

const sameText = (one: Pick<Tried, "text">, other: Pick<Tried, "text">) => flat(one.text) === flat(other.text);

const digest = (text: string) => createHash("sha256").update(text).digest();
const hashOf = (own: string, to: string, subject: string, text: string) => digest(JSON.stringify([own, to, subject, text])).toString("hex");

export function createReplies(options: {
  box: Pick<EmailBox, "send" | "ids" | "whole" | "part">;
  ask: AskClaude;
  opened: Pick<OpenedMail, "open">;
  readers: Pick<Readers, "forFull" | "sameOrg" | "wordsOf">;
  guest: () => boolean;
  locked: () => boolean;
  jarvisThere: () => boolean;
  answered?: (head: Head, at: number) => void;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
  log?: EmailLog;
}): Replies {
  const { box, ask, opened, readers } = options;
  const now = options.now ?? (() => Date.now());
  const wait = options.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const drafts = new Map<string, Draft>();
  const receipts = new Map<string, { yes: Buffer; until: number }>();
  const otherSent = new Set<string>();
  let closing = new AbortController();

  function tidy(): void {
    if (options.locked()) return clear();
    for (const [id, one] of drafts) if (one.at + draftKeptMs <= now() && one.sending === null) drafts.delete(id);
    for (const [id, one] of receipts) if (one.until <= now()) receipts.delete(id);
  }

  function clear(): void {
    closing.abort();
    closing = new AbortController();
    drafts.clear();
    receipts.clear();
  }

  async function write(draft: Draft, mail: Opened, want: string): Promise<void> {
    const signal = AbortSignal.any([closing.signal, AbortSignal.timeout(replyAskMs)]);
    const began = now();
    const told = await ask<"reply">({ kind: "reply", today: londonDay(new Date(began)), want, mail: readers.forFull(mail.head, mail.words, 1) }, signal).catch(() => ({ failed: "claude-failed" as const }));
    if (drafts.get(draft.id) !== draft) return;
    const text = "answer" in told ? tidyWords(told.answer.text, mostReplyWords) : null;
    if (text === null) {
      draft.state = "failed";
      draft.why = draftWhys["failed" in told ? told.failed : "bad-answer"];
    } else {
      draft.state = "ready";
      draft.text = text;
      draft.notes = notesOn(text, want);
    }
    options.log?.({ email: "reply", state: draft.state, notes: draft.notes.length, ms: now() - began }, "a reply was written to be read, not sent");
  }

  async function inSent(draft: Draft, tried: readonly Tried[], signal: AbortSignal): Promise<Tried | null> {
    const { account } = draft.head;
    const read = new Set<string>();
    for (const one of tried) {
      const ours = await box.ids(account, { q: `in:sent rfc822msgid:${one.messageId.slice(1, -1)}`, most: 1 }, signal);
      if (ours.length > 0) return one;
      const from = Math.floor(one.at / 1000);
      const near = await box.ids(account, { q: `in:sent after:${from - sentWithinSeconds} before:${from + sentWithinSeconds}`, most: mostSentRead }, signal);
      for (const { id } of near) {
        if (otherSent.has(id) || read.has(`${one.messageId} ${id}`)) continue;
        read.add(`${one.messageId} ${id}`);
        const raw = await box.whole(account, id, signal);
        if (raw === null) continue;
        const { text } = await readers.wordsOf(raw, (attachmentId) => box.part(account, id, attachmentId, signal));
        if (isThatReply(raw, text, { messageId: one.messageId, to: draft.to, subject: draft.subject, text: one.text })) return one;
      }
    }
    return null;
  }

  async function lookInSent(draft: Draft, tried: readonly Tried[] = draft.tried): Promise<Tried | "not there" | "couldn't look"> {
    let last: "not there" | "couldn't look" = "couldn't look";
    for (const ms of sentLookWaits) {
      if (ms > 0) await wait(ms);
      const found = await inSent(draft, tried, AbortSignal.timeout(sentLookMs)).then((one) => one ?? ("not there" as const), () => "couldn't look" as const);
      if (typeof found !== "string") return found;
      last = found;
    }
    return last;
  }

  function olderWent(draft: Draft, older: Tried): void {
    draft.tried = draft.tried.filter((one) => one !== older);
    draft.gone.push(older.yes);
    options.answered?.(draft.head, now());
    options.log?.({ email: "reply went before", account: draft.head.account }, "an earlier version of a reply was found in Sent, so the one he pressed Send on since wasn't sent");
  }

  function finished(draft: Draft, yes: Buffer, how: string): "sent" {
    receipts.set(draft.id, { yes, until: now() + draftKeptMs });
    if (drafts.get(draft.id) === draft) drafts.delete(draft.id);
    options.answered?.(draft.head, now());
    options.log?.({ email: "reply sent", account: draft.head.account, how }, "a reply he read and pressed Send on was sent");
    return "sent";
  }

  async function sendIt(draft: Draft, pending: Pending): Promise<SendResult> {
    const finish = (how: string) => finished(draft, pending.yes, how);
    const before = draft.tried.length === 0 ? "not there" : await lookInSent(draft, [...draft.tried].sort((a, b) => Number(sameText(b, pending)) - Number(sameText(a, pending))));
    if (before === "couldn't look") {
      options.log?.({ email: "reply held", account: draft.head.account }, "Sent couldn't be read to see whether an earlier try went, so a reply wasn't sent again");
      return "unsure";
    }
    if (before !== "not there") {
      if (sameText(before, pending)) return finish("already there");
      olderWent(draft, before);
      return "older";
    }
    if (options.locked() || options.guest()) return "shut";
    const at = now();
    const messageId = `<${randomBytes(16).toString("hex")}@${domainIn(draft.own)}>`;
    const message = writeMessage({ from: draft.own, to: draft.to, subject: draft.subject, text: pending.text, at, messageId, ...draft.thread });
    try {
      const { id } = await box.send(draft.head.account, message, draft.head.threadId, AbortSignal.timeout(sendMs));
      otherSent.add(id);
      return finish("sent");
    } catch (error) {
      const status = statusIn(error);
      if (status !== null && status >= 400 && status < 500) {
        options.log?.({ email: "reply refused", account: draft.head.account, status }, "Google didn't take a reply, so nothing was sent");
        return "refused";
      }
      const tried: Tried = { yes: pending.yes, messageId, at, text: pending.text };
      draft.tried.push(tried);
      if (typeof (await lookInSent(draft, [tried])) !== "string") return finish("found in sent");
      options.log?.({ email: "reply unsure", account: draft.head.account, status: status ?? 0 }, "Google didn't say whether a reply went, and it couldn't be found in Sent");
      return "unsure";
    }
  }

  return {
    async begin(key, want, by, signal) {
      tidy();
      if (!options.jarvisThere()) return { refused: replyRefusals.jarvis };
      const mail = await opened.open(key, signal);
      if (mail === null) return { refused: replyRefusals.gone };
      if (mail.secret) return { refused: replyRefusals.secret };
      const { to, note } = replyTarget(mail.head, mail.warn, readers.sameOrg);
      if (to === null) return { refused: replyRefusals.nobody };
      for (const one of drafts.values()) if (one.state === "writing" && one.key === key && one.want === want) return { draft: one.id };
      for (const [id, one] of drafts) if (drafts.size >= draftsMost && one.state === "failed") drafts.delete(id);
      if (drafts.size >= draftsMost) return { refused: replyRefusals.full };
      const draft: Draft = { id: randomBytes(8).toString("hex"), at: now(), key, want, own: mail.own, head: mail.head, thread: threadHeaders(mail.headers), state: "writing", why: null, to, toNote: note, subject: replySubject(mail.headers), text: null, notes: [], pending: null, sending: null, tried: [], gone: [] };
      drafts.set(draft.id, draft);
      options.log?.({ email: "reply asked", by, account: mail.head.account, drafts: drafts.size }, "a reply is being written, to be read first");
      void write(draft, mail, want);
      return { draft: draft.id };
    },
    list() {
      tidy();
      return [...drafts.values()].reverse().map(({ id, to, subject, state, why }) => ({ id, to, subject, state, why }));
    },
    view(id) {
      tidy();
      const one = drafts.get(id);
      return one === undefined ? null : { id, key: one.key, state: one.state, why: one.why, to: one.to, toNote: one.toNote, subject: one.subject, text: one.text, notes: [...one.notes] };
    },
    ready(id, text) {
      tidy();
      const one = drafts.get(id);
      if (receipts.has(id)) return "sent";
      if (one === undefined || one.sending !== null) return "none";
      if (one.state === "writing") return "writing";
      const yes = randomBytes(8).toString("hex");
      one.text = text;
      one.pending = { yes: digest(yes), of: hashOf(one.own, one.to, one.subject, text), until: now() + yesKeptMs, text };
      return { yes, account: one.own, to: one.to, subject: one.subject, text };
    },
    async send(id, yes) {
      tidy();
      if (!yesPattern.test(yes)) return "not-that";
      const given = digest(yes);
      const receipt = receipts.get(id);
      if (receipt !== undefined) return timingSafeEqual(receipt.yes, given) ? "sent" : "not-that";
      const one = drafts.get(id);
      if (one === undefined) return "none";
      if (one.sending !== null) return timingSafeEqual(one.sending.yes, given) ? one.sending.result : "going";
      const pending = one.pending;
      if (pending === null || !timingSafeEqual(pending.yes, given)) return "not-that";
      one.pending = null;
      if (pending.until <= now() || pending.of !== hashOf(one.own, one.to, one.subject, pending.text)) return "not-that";
      const result = sendIt(one, pending).finally(() => {
        one.sending = null;
      });
      one.sending = { yes: given, result };
      return result;
    },
    async went(id, yes) {
      tidy();
      if (receipts.has(id)) return "yes";
      const one = drafts.get(id);
      if (one === undefined || !yesPattern.test(yes)) return "unknown";
      const given = digest(yes);
      const going = one.sending;
      if (going !== null && (await going.result) === "unsure" && timingSafeEqual(going.yes, given)) return "unsure";
      if (receipts.has(id)) return "yes";
      if (one.gone.some((sent) => timingSafeEqual(sent, given))) return "yes";
      const asked = one.tried.find((sent) => timingSafeEqual(sent.yes, given));
      if (asked === undefined) return "no";
      if (typeof (await lookInSent(one, [asked])) === "string") return "unsure";
      if (!receipts.has(id)) finished(one, given, "found in sent");
      return "yes";
    },
    drop(id) {
      const one = drafts.get(id);
      return one !== undefined && one.sending === null && drafts.delete(id);
    },
    clear,
    tidy,
  };
}

export function readWant(value: unknown): string | null {
  return tidyWords(value, mostWant);
}

export function readReplyText(value: unknown): string | null {
  return tidyWords(value, mostReplyWords);
}
