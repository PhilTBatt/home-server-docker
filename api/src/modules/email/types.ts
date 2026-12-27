import type { GoogleAccountId } from "../google/settings.js";

export const emailKinds = ["bill", "tax", "government", "insurance", "home", "car", "health", "parcel", "booking", "ticket", "work", "person", "account", "other"] as const;
export type EmailKind = (typeof emailKinds)[number];
export const emailVerdicts = ["matters", "rest", "rubbish"] as const;
export type EmailVerdict = (typeof emailVerdicts)[number];

export const gmailIdPattern = /^[A-Za-z0-9_-]{1,64}$/;
export const emailKeyPattern = /^[ab]-[A-Za-z0-9_-]{1,64}$/;

export function keyOf(account: GoogleAccountId, id: string): string {
  return `${account}-${id}`;
}

export function fromKey(key: string): { account: GoogleAccountId; id: string } | null {
  return emailKeyPattern.test(key) ? { account: key.charAt(0) as GoogleAccountId, id: key.slice(2) } : null;
}

export type MailHeader = { name: string; value: string };
export type MailPart = { partId: string; mimeType: string; filename: string; headers: MailHeader[]; size: number; data: string | null; attachmentId: string | null; parts: MailPart[] };
export type RawMail = { account: GoogleAccountId; id: string; threadId: string; labels: string[]; at: number; snippet: string; headers: MailHeader[]; root: MailPart | null };

export type MailIds = { id: string; threadId: string };
export type LabelChange = { add: readonly string[]; remove: readonly string[] };

export type EmailBox = {
  accounts(): Promise<{ id: GoogleAccountId; label: string | null; ready: boolean; why: string | null }[]>;
  address(account: GoogleAccountId, signal: AbortSignal): Promise<string>;
  ids(account: GoogleAccountId, ask: { q?: string; labels?: readonly string[]; most: number }, signal: AbortSignal): Promise<MailIds[]>;
  head(account: GoogleAccountId, id: string, signal: AbortSignal): Promise<RawMail | null>;
  whole(account: GoogleAccountId, id: string, signal: AbortSignal): Promise<RawMail | null>;
  part(account: GoogleAccountId, id: string, attachmentId: string, signal: AbortSignal): Promise<Buffer | null>;
  label(account: GoogleAccountId, ids: readonly string[], change: LabelChange, signal: AbortSignal): Promise<void>;
  latest(account: GoogleAccountId, signal: AbortSignal): Promise<string>;
  since(account: GoogleAccountId, historyId: string, signal: AbortSignal): Promise<{ added: MailIds[]; historyId: string } | "too-old">;
  send(account: GoogleAccountId, raw: string, threadId: string | null, signal: AbortSignal): Promise<{ id: string }>;
};

export type SenderChecks = { state: "passed" | "failed" | "not-checked"; domain: string | null };
export type OneClick = { address: string; host: string };

export type Head = {
  key: string;
  account: GoogleAccountId;
  id: string;
  threadId: string;
  at: number;
  labels: string[];
  name: string | null;
  address: string | null;
  domain: string | null;
  replyTo: string | null;
  replyUnread?: true;
  direct: boolean;
  subject: string | null;
  snippet: string;
  messageId: string | null;
  references: string | null;
  list: boolean;
  automatic: boolean;
  offersUnsubscribe: boolean;
  oneClick: OneClick | null;
  checks: SenderChecks;
  mine?: boolean;
};

export type MailLink = { words: string; address: string; host: string; hides: string | null };
export type MailPicture = { address: string; alt: string };
export type MailWords = { text: string; links: MailLink[]; pictures: MailPicture[]; hiddenWords: number; cut: boolean; attachments: number; unreadable?: true };

export type Pretending = { why: string };

export type SortMail = { n: number; from: string; domain: string | null; checked: boolean; subject: string; date: string; list: boolean; snippet: string };
export type FullMail = SortMail & { text: string };

export type EmailWork =
  | { work: string; kind: "sort"; today: string; mail: SortMail[] }
  | { work: string; kind: "detail"; today: string; mail: FullMail[] }
  | { work: string; kind: "search"; today: string; question: string }
  | { work: string; kind: "answer"; today: string; question: string; mail: FullMail[] }
  | { work: string; kind: "reply"; today: string; want: string; mail: FullMail }
  | { work: string; kind: "pull"; today: string; mail: FullMail };
export type EmailWorkKind = EmailWork["kind"];

export type Sorted = { n: number; verdict: EmailVerdict; kind: EmailKind };
export type Detailed = Sorted & { line: string; doBy: string | null; waiting: boolean };
export type SearchWords = { words: string[]; from: string | null; since: string | null };
export type Answered = { n: number | null; say: string | null };
export type Drafted = { text: string };
export type PulledWhat = "date" | "booking" | "bill" | "code";
export type Pulled = { what: PulledWhat; title: string; date: string | null; time: string | null; until: string | null; place: string | null; amount: string | null; code: string | null };

export type EmailAnswers = { sort: { mail: Sorted[] }; detail: { mail: Detailed[] }; search: SearchWords; answer: Answered; reply: Drafted; pull: { items: Pulled[] } };
export const emailFailures = ["claude-failed", "bad-answer", "too-slow", "guest", "locked", "no-jarvis", "day"] as const;
export type EmailFailure = (typeof emailFailures)[number];

export type AskClaude = <K extends EmailWorkKind>(work: Omit<Extract<EmailWork, { kind: K }>, "work">, signal: AbortSignal) => Promise<{ answer: EmailAnswers[K]; costEstimateUsd?: number | null } | { failed: EmailFailure; costEstimateUsd?: number | null }>;

export const mostSortBatch = 10;
export const mostDetailBatch = 4;
export const mostAnswerMail = 6;
export const mostMailWords = 4000;
export const mostLine = 140;
export const mostSay = 240;
export const mostQuestion = 200;
export const mostWant = 600;
export const mostReplyWords = 4000;
export const mostPulled = 6;

export type Judged = {
  key: string;
  threadId: string;
  at: number;
  judgedAt: number;
  by: "rules" | "claude";
  verdict: EmailVerdict;
  kind: EmailKind;
  line: string | null;
  doBy: string | null;
  waiting: boolean;
  secret: boolean;
  warn: string | null;
  sender: string;
  state: "open" | "done" | "not-important" | "reminded";
  grave: boolean;
};
