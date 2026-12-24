import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { GoogleAccountId } from "../google/settings.js";
import type { Readers } from "./opened.js";
import { pretendingOf } from "./pretend.js";
import { isSecret } from "./secret.js";
import { fromKey, keyOf, type EmailBox, type Head, type LabelChange, type MailHeader, type MailLink, type MailPicture, type RawMail } from "./types.js";

export type RigMail = {
  account?: GoogleAccountId;
  id: string;
  threadId?: string;
  labels?: string[];
  at?: number;
  name?: string | null;
  address?: string | null;
  replyTo?: string | null;
  subject?: string;
  text?: string;
  links?: MailLink[];
  pictures?: MailPicture[];
  oneClick?: string;
  checks?: "passed" | "failed" | "not-checked";
  pretending?: string;
  secret?: boolean;
  headers?: MailHeader[];
};
export type RigCall = { call: "ids" | "head" | "whole" | "label" | "send"; account: GoogleAccountId; ids: string[]; change?: LabelChange };

export const rigNow = Date.parse("2026-12-20T10:00:00Z");
export const rigOwn: Record<GoogleAccountId, string> = { a: "me@home.example", b: "me@work.example" };
export const orgOf = (domain: string) => domain.split(".").slice(-2).join(".");

export class RigProblem extends Error {
  constructor(
    readonly status: number,
    readonly retry = false,
  ) {
    super(`Gmail answered ${status}`);
    this.name = "EmailBoxProblem";
  }
}

export async function rigFolder(): Promise<string> {
  return mkdtemp(join(tmpdir(), "email-"));
}

export function openRig(given: readonly RigMail[], options: { now?: () => number; ready?: Partial<Record<GoogleAccountId, boolean>>; swapsIds?: true } = {}) {
  const now = options.now ?? (() => rigNow);
  const mails = new Map<string, Required<Pick<RigMail, "account" | "id" | "threadId" | "labels" | "at">> & RigMail>();
  const calls: RigCall[] = [];
  const sent: { account: GoogleAccountId; raw: string; threadId: string | null }[] = [];
  const faults: { call: RigCall["call"]; error: () => Error; after: boolean; skip: number }[] = [];
  let hold: Promise<void> | null = null;

  function put(one: RigMail): void {
    const account = one.account ?? "a";
    mails.set(keyOf(account, one.id), { threadId: `t${one.id}`, at: now() - 3_600_000, address: "hello@shop.example", ...one, account, labels: [...(one.labels ?? ["INBOX", "UNREAD"])] });
  }
  for (const one of given) put(one);

  function trouble(call: RigCall["call"], after: boolean): void {
    const at = faults.findIndex((one) => one.call === call && one.after === after);
    if (at === -1) return;
    if (faults[at].skip > 0) {
      faults[at].skip -= 1;
      return;
    }
    throw faults.splice(at, 1)[0].error();
  }

  async function during<T>(call: RigCall, signal: AbortSignal, work: () => T): Promise<T> {
    signal.throwIfAborted();
    calls.push(call);
    if (hold !== null) await hold;
    trouble(call.call, false);
    const done = work();
    trouble(call.call, true);
    return done;
  }

  function rawOf(account: GoogleAccountId, id: string): RawMail | null {
    const one = mails.get(keyOf(account, id));
    if (one === undefined) return null;
    const usual: MailHeader[] = [{ name: "Subject", value: one.subject ?? "Hello" }, { name: "Message-ID", value: `<${id}@mail.example>` }];
    const named = new Set((one.headers ?? []).map((header) => header.name.toLowerCase()));
    return { account, id, threadId: one.threadId, labels: [...one.labels], at: one.at, snippet: "", headers: [...usual.filter((header) => !named.has(header.name.toLowerCase())), ...(one.headers ?? [])], root: null };
  }

  function bodyOf(raw: string): string {
    const [head, ...rest] = raw.split("\r\n\r\n");
    const body = rest.join("\r\n\r\n").replace(/\r\n$/, "");
    if (/^Content-Transfer-Encoding: base64/im.test(head)) return Buffer.from(body, "base64").toString("utf8").replace(/\r\n/g, "\n");
    return Buffer.from(body.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/g, (_whole, hex: string) => String.fromCharCode(Number.parseInt(hex, 16))), "latin1").toString("utf8").replace(/\r\n/g, "\n");
  }

  const found = (raw: RawMail) => mails.get(keyOf(raw.account, raw.id)) as RigMail;

  const box: EmailBox = {
    accounts: async () => (["a", "b"] as const).map((id) => ({ id, label: id === "a" ? "Home" : "Work", ready: options.ready?.[id] ?? true, why: null })),
    address: async (account) => rigOwn[account],
    ids: (account, ask, signal) =>
      during({ call: "ids", account, ids: [ask.q ?? ""] }, signal, () => {
        const q = ask.q ?? "";
        const from = /from:"([^"]+)"/.exec(q)?.[1].toLowerCase();
        const messageId = /rfc822msgid:(\S+)/.exec(q)?.[1];
        const after = Number(/after:(\d+)/.exec(q)?.[1] ?? "0") * 1000;
        const before = Number(/before:(\d+)/.exec(q)?.[1] ?? "99999999999") * 1000;
        return [...mails.values()]
          .filter((one) => one.account === account && (ask.labels ?? []).every((label) => one.labels.includes(label)) && (!q.includes("in:sent") || one.labels.includes("SENT")))
          .filter((one) => (from === undefined || `${one.name ?? ""} ${one.address ?? ""}`.toLowerCase().includes(from)) && one.at >= after && one.at < before)
          .filter((one) => messageId === undefined || (one.headers ?? []).some((header) => header.name === "Message-ID" && header.value === `<${messageId}>`))
          .sort((left, right) => right.at - left.at)
          .slice(0, ask.most)
          .map((one) => ({ id: one.id, threadId: one.threadId }));
      }),
    head: (account, id, signal) => during({ call: "head", account, ids: [id] }, signal, () => rawOf(account, id)),
    whole: (account, id, signal) => during({ call: "whole", account, ids: [id] }, signal, () => rawOf(account, id)),
    part: async () => null,
    label: (account, ids, change, signal) =>
      during({ call: "label", account, ids: [...ids], change }, signal, () => {
        for (const id of ids) {
          const one = mails.get(keyOf(account, id));
          if (one !== undefined) one.labels = [...one.labels.filter((label) => !change.remove.includes(label) && !change.add.includes(label)), ...change.add];
        }
      }),
    latest: async () => "1",
    since: async () => "too-old",
    send: (account, raw, threadId, signal) =>
      during({ call: "send", account, ids: [] }, signal, () => {
        sent.push({ account, raw, threadId });
        const messageId = /^Message-ID: (\S+)\r$/m.exec(raw)?.[1] ?? "";
        put({ account, id: `sent${sent.length}`, threadId: threadId ?? "new", labels: ["SENT"], at: now(), subject: /^Subject: (.*)\r$/m.exec(raw)?.[1] ?? "", text: bodyOf(raw), headers: [{ name: options.swapsIds === true ? "X-Google-Original-Message-ID" : "Message-ID", value: messageId }, { name: "To", value: /^To: (.*)\r$/m.exec(raw)?.[1] ?? "" }] });
        return { id: `sent${sent.length}` };
      }),
  };

  const readers: Readers = {
    headOf(raw): Head {
      const one = found(raw);
      const address = one.address ?? null;
      const domain = address === null ? null : address.slice(address.indexOf("@") + 1);
      const oneClick = one.oneClick === undefined ? null : { address: one.oneClick, host: new URL(one.oneClick).hostname };
      return { key: keyOf(raw.account, raw.id), account: raw.account, id: raw.id, threadId: raw.threadId, at: raw.at, labels: [...raw.labels], name: one.name === undefined ? "Corner Shop" : one.name, address, domain, replyTo: one.replyTo ?? null, direct: true, subject: one.subject ?? "Hello", snippet: "", messageId: `<${raw.id}@mail.example>`, references: null, list: false, automatic: false, offersUnsubscribe: oneClick !== null, oneClick, checks: { state: one.checks ?? "passed", domain } };
    },
    async wordsOf(raw) {
      const one = found(raw);
      return { text: one.text ?? "Hello there", links: one.links ?? [], pictures: one.pictures ?? [], hiddenWords: 0, cut: false, attachments: 0 };
    },
    isSecret: (head, text) => mails.get(head.key)?.secret === true || isSecret(head, text),
    pretendingOf(head, words) {
      const why = mails.get(head.key)?.pretending;
      return why === undefined ? pretendingOf(head, words) : { why };
    },
    forFull: (head, words, n) => ({ n, from: head.name ?? "", domain: head.domain, checked: true, subject: head.subject ?? "", date: "", list: false, snippet: "", text: words.text }),
    sameOrg: (one, other) => orgOf(one) === orgOf(other),
  };

  return {
    box,
    readers,
    calls,
    sent,
    mails,
    put,
    labels: (key: string) => mails.get(key)?.labels ?? [],
    remove: (key: string) => mails.delete(key) && fromKey(key) !== null,
    fail(call: RigCall["call"], error: () => Error, more: { after?: boolean; skip?: number } = {}): void {
      faults.push({ call, error, after: more.after === true, skip: more.skip ?? 0 });
    },
    pause(): () => void {
      let go: () => void = () => undefined;
      hold = new Promise((resolve) => {
        go = () => {
          hold = null;
          resolve();
        };
      });
      return go;
    },
    count: (call: RigCall["call"]) => calls.filter((one) => one.call === call).length,
  };
}

export type OpenRig = ReturnType<typeof openRig>;
