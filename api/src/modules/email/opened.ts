import { cleanText } from "../google/calendar.js";
import { isGoogleAccountId, type GoogleAccountId } from "../google/settings.js";
import { fromKey, type EmailBox, type FullMail, type Head, type MailHeader, type MailWords, type OneClick, type Pretending, type RawMail, type SenderChecks } from "./types.js";
import type { EmailLog } from "./undo.js";

export const openedKeptMs = 10 * 60_000;
export const openedMost = 8;
export const headsMost = 300;
export const secretLine = "A security message: open it to read it";
export const failedWarning = "Its sender couldn't be proved, so it may not be from who it says";

export type Readers = {
  headOf(raw: RawMail, own: string): Head;
  wordsOf(raw: RawMail, part: (attachmentId: string) => Promise<Uint8Array | null>): Promise<MailWords>;
  isSecret(head: Head, text?: string): boolean;
  pretendingOf(head: Head, words?: MailWords): Pretending | null;
  forFull(head: Head, words: MailWords, n: number): FullMail;
  sameOrg(one: string, other: string): boolean;
};
export type Opened = { key: string; head: Head; headers: MailHeader[]; words: MailWords; secret: boolean; pretending: boolean; warn: string | null; own: string; label: string | null };
export type OpenedView = {
  key: string;
  from: string | null;
  address: string | null;
  domain: string | null;
  checked: SenderChecks["state"];
  to: GoogleAccountId;
  label: string | null;
  subject: string | null;
  at: string;
  inbox: boolean;
  secret: boolean;
  warn: string | null;
  readable: boolean;
  text: string;
  cut: boolean;
  hiddenWords: number;
  attachments: number;
  pictures: number;
  links: { words: string; host: string; address: string; hides: string | null }[];
  gmail: string | null;
  unsubscribe: "one-press" | "archive-only";
  replyTo: string | null;
  replyNote: string | null;
};
export type OpenedMail = {
  open(key: string, signal: AbortSignal): Promise<Opened | null>;
  head(key: string, signal: AbortSignal): Promise<Head | null>;
  read(one: Opened, signal: AbortSignal): Promise<void>;
  archived(key: string): void;
  returned(): void;
  clear(): void;
  tidy(): void;
  held(): { mails: number; heads: number };
};

export class EmailShut extends Error {
  constructor(message?: string) {
    super(message);
    this.name = "EmailShut";
  }
}

export function whyWarned(head: Head, pretending: Pretending | null): string | null {
  return pretending?.why ?? (head.checks.state === "failed" ? failedWarning : null);
}

export function canRead(words: Pick<MailWords, "text" | "cut" | "unreadable">): boolean {
  return words.unreadable !== true && !(words.text === "" && words.cut);
}

export function isProved(head: Pick<Head, "checks">): boolean {
  return head.checks.state === "passed";
}

export function safeOneClick(head: Head, pretending: boolean): OneClick | null {
  return head.oneClick !== null && isProved(head) && !pretending ? head.oneClick : null;
}

export function gmailLink(own: string, head: Pick<Head, "threadId" | "labels">): string | null {
  if (head.labels.includes("SPAM") || head.labels.includes("TRASH")) return null;
  return `https://mail.google.com/mail/?${new URLSearchParams({ authuser: own }).toString()}#all/${encodeURIComponent(head.threadId)}`;
}

export function openedView(one: Opened, reply: { to: string | null; note: string | null }): OpenedView {
  const { head, words } = one;
  return {
    key: one.key,
    from: head.name,
    address: head.address,
    domain: head.domain,
    checked: head.checks.state,
    to: head.account,
    label: one.label,
    subject: head.subject,
    at: new Date(head.at).toISOString(),
    inbox: head.labels.includes("INBOX"),
    secret: one.secret,
    warn: one.warn,
    readable: canRead(words),
    text: words.text,
    cut: words.cut,
    hiddenWords: words.hiddenWords,
    attachments: words.attachments,
    pictures: words.pictures.length,
    links: words.links.map((link) => ({ words: link.words, host: link.host, address: link.address, hides: link.hides })),
    gmail: gmailLink(one.own, head),
    unsubscribe: safeOneClick(head, one.pretending) === null ? "archive-only" : "one-press",
    replyTo: reply.to,
    replyNote: reply.note,
  };
}

type Held<T> = { until: number; value: T };

export function createOpened(options: { box: EmailBox; readers: Readers; guest: () => boolean; locked: () => boolean; now?: () => number; log?: EmailLog }): OpenedMail {
  const { box, readers } = options;
  const now = options.now ?? (() => Date.now());
  const shut = () => options.locked() || options.guest();
  const mails = new Map<string, Held<Opened>>();
  const heads = new Map<string, Held<Head>>();
  const labels = new Map<GoogleAccountId, string | null>();
  let generation = 0;

  function clear(): void {
    generation += 1;
    mails.clear();
    heads.clear();
    labels.clear();
  }

  function tidy(): void {
    if (shut()) return clear();
    for (const held of [mails, heads]) for (const [key, one] of held) if (one.until <= now()) held.delete(key);
  }

  function keep<T>(held: Map<string, Held<T>>, key: string, value: T, most: number, began: number): T {
    if (began !== generation || shut()) throw new EmailShut("the hub was locked or given to a guest while an email was being read");
    held.delete(key);
    while (held.size >= most) held.delete(held.keys().next().value as string);
    held.set(key, { until: now() + openedKeptMs, value });
    return value;
  }

  async function labelOf(account: GoogleAccountId): Promise<string | null> {
    if (!labels.has(account)) for (const one of await box.accounts()) if (isGoogleAccountId(one.id)) labels.set(one.id, cleanText(one.label, 40));
    return labels.get(account) ?? null;
  }

  return {
    async open(key, signal) {
      tidy();
      const held = mails.get(key);
      if (held !== undefined) return held.value;
      const asked = fromKey(key);
      if (asked === null) return null;
      const began = generation;
      const own = await box.address(asked.account, signal);
      const raw = await box.whole(asked.account, asked.id, signal);
      if (raw === null) return null;
      const head = readers.headOf(raw, own);
      const words = await readers.wordsOf(raw, (attachmentId) => box.part(asked.account, asked.id, attachmentId, signal));
      const pretending = readers.pretendingOf(head, words);
      const one: Opened = { key, head, headers: raw.headers, words, secret: readers.isSecret(head) || readers.isSecret(head, words.text), pretending: pretending !== null, warn: whyWarned(head, pretending), own, label: await labelOf(asked.account).catch(() => null) };
      return keep(mails, key, one, openedMost, began);
    },
    async head(key, signal) {
      tidy();
      const held = heads.get(key);
      if (held !== undefined) return held.value;
      const asked = fromKey(key);
      if (asked === null) return null;
      const began = generation;
      const own = await box.address(asked.account, signal);
      const raw = await box.head(asked.account, asked.id, signal);
      return raw === null ? null : keep(heads, key, readers.headOf(raw, own), headsMost, began);
    },
    async read(one, signal) {
      if (!one.head.labels.includes("UNREAD")) return;
      try {
        await box.label(one.head.account, [one.head.id], { add: [], remove: ["UNREAD"] }, signal);
        one.head.labels = one.head.labels.filter((label) => label !== "UNREAD");
      } catch {
        options.log?.({ email: "not marked read", account: one.head.account }, "an email was opened but Gmail didn't mark it read");
      }
    },
    archived(key) {
      for (const head of [mails.get(key)?.value.head, heads.get(key)?.value]) if (head !== undefined) head.labels = head.labels.filter((label) => label !== "INBOX");
    },
    returned() {
      mails.clear();
      heads.clear();
    },
    clear,
    tidy,
    held: () => ({ mails: mails.size, heads: heads.size }),
  };
}
