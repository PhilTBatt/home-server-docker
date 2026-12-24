import type { GoogleAccountId } from "../google/settings.js";
import { wordsApart } from "./apart.js";
import { accountRefused, EmailBoxProblem } from "./gmail-box.js";
import { graveIn, namesHim } from "./grave.js";
import { headOf } from "./head.js";
import { learnedFor } from "./learn.js";
import { isProved, whyWarned } from "./opened.js";
import { pointOf } from "./point.js";
import { pretendingOf } from "./pretend.js";
import { forFull, forSort, judgeByRules, likelyScore, ownWords, type RuleJudged } from "./rules.js";
import { bareDigits, isSecret, secretInsideLine, secretLine, trickIn } from "./secret.js";
import { tidyLine } from "./shapes.js";
import { countSender, type EmailStore, type KeptMail, type SiftNext, type SiftOf, type WaitingMail } from "./store.js";
import { fromKey, keyOf, mostDetailBatch, mostLine, mostSortBatch, type AskClaude, type EmailBox, type EmailFailure, type EmailKind, type EmailVerdict, type Head, type MailWords, type RawMail } from "./types.js";
import { londonNow } from "../trains/alerts.js";

export const headKeptMs = 10 * 60_000;
export const mostHeads = 400;
export const mostTries = 4;
export const mostAddresses = 20;
export const pointKeptMs = 10 * 60_000;
export const refusedRestMs = 4 * 60_000;
export const troubleRestMs = 60_000;
const mostSkips = 3;
export const readBackMs = 183 * 86_400_000;
export const longOpenedScore = 60;
const deepFirst = 200;
const claudeFirst = 100;

const notReceived = ["SENT", "DRAFT", "SPAM", "TRASH", "CHAT"];
const addressPattern = /[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){1,8}/g;

export type Asked = ({ did: number } | { failed: EmailFailure }) & { asked: number; emails: number; strangers: number; usd: number };
export type HeldAccount = { account: GoogleAccountId; problem: EmailBoxProblem };
export type Sift = {
  wrote(account: GoogleAccountId, ids: readonly string[], signal: AbortSignal): Promise<void>;
  first(account: GoogleAccountId, ids: readonly string[], of: SiftOf, signal: AbortSignal): Promise<Head[]>;
  scan(account: GoogleAccountId, ids: readonly string[], of: SiftOf, signal: AbortSignal): Promise<void>;
  passedOver(account: GoogleAccountId, ids: readonly string[]): string[];
  pick(of: SiftOf, next: SiftNext, most?: number, strangers?: number): string[];
  ask(of: SiftOf, next: SiftNext, most: number, signal: AbortSignal, strangers?: number): Promise<Asked>;
  held(of: SiftOf): HeldAccount[];
  wake(): void;
  left(of: SiftOf): number;
  handOver(which: (row: WaitingMail) => boolean): number;
  settle(which: (row: WaitingMail) => boolean): number;
  listLikely(which: (row: WaitingMail) => boolean): void;
  clear(): void;
};

export function toOf(raw: RawMail): string[] {
  const found = raw.headers.filter((one) => /^(?:to|cc)$/i.test(one.name)).flatMap((one) => one.value.slice(0, 20_000).match(addressPattern) ?? []);
  return [...new Set(found.map((one) => one.toLowerCase()))].slice(0, mostAddresses);
}

export function warnOf(head: Head, words?: MailWords): string | null {
  return whyWarned(head, pretendingOf(head, words));
}

export const threadKey = (account: GoogleAccountId, threadId: string): string => `${account}-${threadId}`;

const asProblem = (error: unknown): EmailBoxProblem => (error instanceof EmailBoxProblem ? error : new EmailBoxProblem(500, "Something went wrong reading an email", true));

export type Heads = { get(key: string, signal: AbortSignal): Promise<Head | null>; put(head: Head): void; drop(key: string): void; clear(): void; held(): number };

export function createHeads(options: { box: Pick<EmailBox, "address" | "head">; now: () => number; most?: number }): Heads {
  const { box, now } = options;
  const heads = new Map<string, { head: Head; until: number }>();
  let cleared = 0;

  function put(head: Head): void {
    heads.delete(head.key);
    heads.set(head.key, { head, until: now() + headKeptMs });
    for (const [key, one] of heads) if (heads.size > (options.most ?? mostHeads) || one.until <= now()) heads.delete(key);
  }

  return {
    put,
    async get(key, signal) {
      const kept = heads.get(key);
      if (kept !== undefined && kept.until > now()) return kept.head;
      const from = fromKey(key);
      if (from === null) return null;
      const since = cleared;
      const [own, raw] = await Promise.all([box.address(from.account, signal), box.head(from.account, from.id, signal)]);
      if (raw === null) return null;
      const head = headOf(raw, own);
      if (since === cleared) put(head);
      return head;
    },
    drop(key) {
      heads.delete(key);
    },
    clear() {
      cleared += 1;
      heads.clear();
    },
    held: () => heads.size,
  };
}

export function createSift(options: { box: EmailBox; ask: AskClaude; store: EmailStore; listed: Heads; now: () => number; stopped?: (head: Head) => boolean }): Sift {
  const { box, store, listed, now } = options;
  const heads = createHeads({ box, now });
  const points = new Map<string, { words: string; until: number }>();
  const skipped = new Map<string, number>();
  const over = new Set<string>();
  const good = new Map<string, string>();
  const resting = new Map<GoogleAccountId, { until: number; problem: EmailBoxProblem }>();
  const stumbles = new Map<string, { times: number; answers: number }>();
  const sent = new Set<string>();
  let answers = 0;
  let tidying: NodeJS.Timeout | undefined;

  const senderFor = (one: Head) => store.senderOf(one.address ?? `nobody ${one.key}`, isProved(one));
  const knownSender = (one: Head) => one.checks.state === "passed" || store.data().wrote.has(senderFor(one));
  const accountOf = (key: string) => key.charAt(0) as GoogleAccountId;
  const answered = (one: Head) => (store.data().answered.get(threadKey(one.account, one.threadId)) ?? 0) > one.at;

  function judged(one: Head, more: Partial<KeptMail> & { by: "rules" | "claude"; verdict: EmailVerdict; kind: EmailKind }): KeptMail {
    const data = store.data();
    const before = data.judged.get(one.key);
    const mail: KeptMail = {
      key: one.key,
      threadId: one.threadId,
      at: one.at,
      judgedAt: now(),
      line: null,
      doBy: null,
      waiting: false,
      secret: false,
      warn: null,
      sender: senderFor(one),
      state: before?.state ?? "open",
      read: before?.read ?? !one.labels.includes("UNREAD"),
      inbox: before?.inbox ?? (one.labels.includes("INBOX") && options.stopped?.(one) !== true),
      list: one.list,
      remindAt: before?.remindAt ?? null,
      tell: before?.tell ?? null,
      grave: before?.grave ?? false,
      ...more,
    };
    data.judged.set(one.key, mail);
    if (mail.verdict === "matters" || mail.warn !== null) listed.put(one);
    return mail;
  }

  const secretOne = (one: Head, rules: RuleJudged) => judged(one, { by: "rules", verdict: rules.verdict === "matters" ? "matters" : "rest", kind: rules.kind, secret: true, line: rules.line ?? secretLine, tell: null });

  function secretInside(one: Head, words: MailWords): void {
    const before = store.data().judged.get(one.key);
    const rules = byRules(one);
    const matters = before?.verdict === "matters" || (rules.verdict === "doubtful" && rules.score >= likelyScore) || (rules.verdict !== "rubbish" && pointOf(ownWords(words.text, false), one.at, now()) !== null);
    judged(one, { by: "rules", verdict: matters ? "matters" : "rest", kind: before?.kind ?? rules.kind, secret: true, line: matters ? secretInsideLine : secretLine, tell: before?.tell ?? null });
  }

  function byRules(one: Head) {
    const data = store.data();
    const sender = senderFor(one);
    const seen = data.senders.get(sender);
    const about = { wroteTo: data.wrote.has(sender), sameSender: seen?.total ?? 0, opened: (seen?.total ?? 0) - (seen?.unopened ?? 0), now: now() };
    const first = judgeByRules(one, { ...about, learned: null });
    const grave = graveIn(`${one.subject ?? ""} . ${one.snippet}`);
    const learned = learnedFor(data.lessons, { sender, kind: first.kind, list: one.list, secret: false, grave });
    return { sender, ...(learned === null ? first : { ...judgeByRules(one, { ...about, learned }), kind: first.kind }), learned, grave };
  }

  function judgeFirst(one: Head, of: SiftOf): void {
    const data = store.data();
    if (one.labels.some((label) => notReceived.includes(label))) return;
    const before = data.judged.get(one.key);
    if (one.address !== null && (of === "look" || (before === undefined && !data.waiting.has(one.key)))) countSender(data, senderFor(one), { key: one.key, at: one.at, unopened: one.labels.includes("UNREAD") });
    if (data.waiting.has(one.key) || (before !== undefined && (before.by === "claude" || before.state !== "open"))) return;
    const rules = byRules(one);
    const tell = of === "day" ? ("buzz" as const) : null;
    const longOpened = of === "look" && !one.labels.includes("UNREAD") && one.at < now() - readBackMs;
    const warn = warnOf(one);
    if (warn !== null) {
      judged(one, { by: "rules", verdict: "rest", kind: rules.kind, warn, secret: isSecret(one) });
      return;
    }
    if (isSecret(one)) {
      secretOne(one, rules);
      return;
    }
    if (answered(one) || rules.learned === "never" || rules.verdict === "rest" || rules.verdict === "rubbish" || (longOpened && rules.score < longOpenedScore)) {
      judged(one, { by: "rules", verdict: rules.verdict === "rubbish" ? "rubbish" : "rest", kind: rules.kind });
      return;
    }
    if (rules.verdict === "matters") judged(one, { by: "rules", verdict: "matters", kind: rules.kind, line: tidyLine(rules.line ?? "", mostLine), tell, grave: rules.grave });
    else judged(one, { by: "rules", verdict: before?.verdict === "matters" ? "matters" : "rest", kind: rules.kind });
    const alone = trickIn(one);
    data.waiting.set(one.key, { key: one.key, score: Number.isFinite(rules.score) ? rules.score : 0, at: one.at, since: now(), next: rules.verdict === "matters" ? "full" : "sort", of, alone, deep: false, known: knownSender(one), grave: rules.grave, tries: 0, able: 0 });
  }

  async function wholeOf(key: string, signal: AbortSignal): Promise<{ one: Head; words: MailWords } | null> {
    const from = fromKey(key);
    if (from === null) return null;
    const [own, raw] = await Promise.all([box.address(from.account, signal), box.whole(from.account, from.id, signal)]);
    return raw === null ? null : { one: headOf(raw, own), words: await wordsApart(raw, (attachmentId) => box.part(from.account, from.id, attachmentId, signal)) };
  }

  function closed(key: string, one: Head, words: MailWords): boolean {
    const warn = warnOf(one, words);
    if (warn !== null) judged(one, { by: "rules", verdict: "rest", kind: store.data().judged.get(key)?.kind ?? "other", warn, tell: null, secret: isSecret(one, words.text) });
    else if (isSecret(one)) secretOne(one, byRules(one));
    else if (isSecret(one, words.text)) secretInside(one, words);
    else return false;
    gaveUp(key);
    return true;
  }

  function tidyPoints(): void {
    clearTimeout(tidying);
    tidying = undefined;
    for (const [key, one] of points) if (one.until <= now()) points.delete(key);
    if (points.size > 0) tidying = setTimeout(tidyPoints, pointKeptMs).unref();
  }

  function pointIn(key: string, one: Head, words: MailWords): { score: number; dated: boolean } | null {
    const found = pointOf(ownWords(words.text, /^\s*(?:fw|fwd)\s*:/i.test(one.subject ?? "")), one.at, now());
    if (found === null) return null;
    points.set(key, { words: found.words, until: now() + pointKeptMs });
    tidying ??= setTimeout(tidyPoints, pointKeptMs).unref();
    return { score: found.score, dated: found.dated };
  }

  async function scanOne(key: string, of: SiftOf, signal: AbortSignal): Promise<void> {
    const data = store.data();
    const [mail, row] = [data.judged.get(key), data.waiting.get(key)];
    if (row?.deep === true || (of === "day" && mail === undefined && row === undefined)) return;
    if (row?.next !== "full" && mail !== undefined && (mail.by === "claude" || mail.state !== "open" || mail.warn !== null || mail.secret)) return;
    const found = await wholeOf(key, signal);
    if (found === null || found.one.labels.some((label) => notReceived.includes(label)) || answered(found.one) || closed(key, found.one, found.words)) return;
    const point = pointIn(key, found.one, found.words);
    const grave = graveIn(`${found.one.subject ?? ""}\n${ownWords(found.words.text, false)}`) || (point?.dated === true && namesHim(found.words.text));
    const hushed = learnedFor(data.lessons, { sender: senderFor(found.one), kind: mail?.kind ?? "other", list: found.one.list, secret: false, grave: false }) === "never";
    if (hushed && !grave) {
      points.delete(key);
      return;
    }
    if (point === null && !hushed) return;
    const score = point?.score ?? likelyScore;
    const alone = row?.alone === true || trickIn(found.one, found.words.text);
    if (mail === undefined) judged(found.one, { by: "rules", verdict: "rest", kind: byRules(found.one).kind });
    const next = row?.next ?? (point === null ? "full" : "sort");
    data.waiting.set(key, { key, score: Math.max(score, row?.score ?? 0) + (next === "full" ? deepFirst : 0), at: found.one.at, since: row?.since ?? now(), next, of, alone, deep: true, known: row?.known ?? knownSender(found.one), grave: grave || row?.grave === true, tries: row?.tries ?? 0, able: row?.able ?? 0 });
  }

  const isResting = (account: GoogleAccountId) => (resting.get(account)?.until ?? 0) > now();
  const failsSinceAnswer = (key: string) => (stumbles.get(key)?.answers === answers ? (stumbles.get(key)?.times ?? 0) : 0);
  const best = (a: WaitingMail, b: WaitingMail) => failsSinceAnswer(a.key) - failsSinceAnswer(b.key) || b.score - a.score || b.at - a.at;

  function pick(of: SiftOf, next: SiftNext, most = next === "sort" ? mostSortBatch : mostDetailBatch, strangers = most): string[] {
    const all = [...store.data().waiting.values()].filter((row) => row.of === of && row.next === next && !isResting(accountOf(row.key))).sort(best);
    const few = new Set(all.filter((row) => !row.known).slice(0, Math.max(0, strangers)));
    const rows = next === "full" ? all : all.filter((row) => row.known || few.has(row));
    if (rows.length === 0 || most < 1) return [];
    if (rows[0].alone) return [rows[0].key];
    return rows.filter((row) => !row.alone).slice(0, Math.min(most, next === "sort" ? mostSortBatch : mostDetailBatch)).map((row) => row.key);
  }

  function gaveUp(key: string): void {
    store.data().waiting.delete(key);
    points.delete(key);
    stumbles.delete(key);
    sent.delete(key);
  }

  function listIfLikely(row: WaitingMail): boolean {
    const mail = store.data().judged.get(row.key);
    const likely = mail !== undefined && (row.next === "sort" || row.grave) && row.known && row.score >= likelyScore && mail.by === "rules" && mail.verdict === "rest" && mail.warn === null && !mail.secret && mail.state === "open";
    if (likely) Object.assign(mail, { verdict: "matters", grave: mail.grave || row.grave, judgedAt: now(), tell: row.of === "day" ? "buzz" : null });
    return likely;
  }

  function settled(row: WaitingMail): void {
    listIfLikely(row);
    gaveUp(row.key);
  }

  function stumbled(row: WaitingMail): boolean {
    const last = stumbles.get(row.key);
    const answeredSince = last !== undefined && last.answers < answers;
    stumbles.set(row.key, { answers, times: last === undefined || answeredSince ? 1 : last.times + 1 });
    return answeredSince;
  }

  function usedUp(row: WaitingMail): boolean {
    if (!stumbled(row)) return false;
    Object.assign(row, { alone: true, tries: row.tries + 1 });
    return row.tries >= mostTries;
  }

  const strangersIn = (keys: readonly string[]) => keys.filter((key) => store.data().waiting.get(key)?.known !== true).length;

  function firstSent(keys: readonly string[]): number {
    const { judged: known } = store.data();
    const fresh = keys.filter((key) => !sent.has(key) && known.get(key)?.by !== "claude").length;
    for (const key of keys) sent.add(key);
    return fresh;
  }

  function failedOn(keys: readonly string[], failed: EmailFailure, usd: number): Asked {
    const { waiting } = store.data();
    const bad = failed === "bad-answer";
    const emails = bad ? firstSent(keys) : 0;
    const strangers = bad ? strangersIn(keys) : 0;
    if (bad) answers += 1;
    if (bad || failed === "claude-failed" || failed === "too-slow") {
      for (const key of keys) {
        const row = waiting.get(key);
        if (row === undefined) continue;
        if (bad) Object.assign(row, { tries: row.tries + 1, alone: true });
        if (failed === "claude-failed" && stumbled(row)) row.alone = true;
        if (bad ? row.tries >= mostTries || keys.length === 1 : failed === "too-slow" && usedUp(row)) settled(row);
      }
      store.changed();
    }
    return { failed, asked: bad ? keys.length : 0, emails, strangers, usd };
  }

  async function eachRead<T>(keys: readonly string[], signal: AbortSignal, read: (key: string) => Promise<T>): Promise<{ key: string; got: T | "lost" | "held" }[]> {
    const all = await Promise.allSettled(keys.map(read));
    signal.throwIfAborted();
    const worked = new Set(keys.filter((_, i) => all[i].status === "fulfilled").map(accountOf));
    const { waiting } = store.data();
    const troubled = new Map<GoogleAccountId, EmailBoxProblem>();
    const got = all.map((one, i): { key: string; got: T | "lost" | "held" } => {
      const key = keys[i];
      if (one.status === "fulfilled") return { key, got: one.value };
      const reason = asProblem(one.reason);
      if (reason.status === 423) throw reason;
      const account = accountOf(key);
      if (accountRefused(reason)) resting.set(account, { until: now() + refusedRestMs, problem: reason });
      else if (!reason.retry) return { key, got: "lost" };
      else {
        const row = waiting.get(key);
        const itself = reason.status !== 429 && (worked.has(account) || keys.filter((other) => accountOf(other) === account).length === 1);
        if (row !== undefined && itself && usedUp(row)) return { key, got: "lost" };
        if (row !== undefined && !itself) stumbled(row);
        if (!worked.has(account) || reason.status === 429) troubled.set(account, reason);
      }
      return { key, got: "held" };
    });
    for (const [account, problem] of troubled) {
      if (keys.every((key) => accountOf(key) === account)) throw problem;
      resting.set(account, { until: now() + troubleRestMs, problem });
    }
    return got;
  }

  async function stillReads(part: "head" | "whole", account: GoogleAccountId, but: string, signal: AbortSignal): Promise<boolean> {
    const id = good.get(`${part} ${account}`);
    if (id === undefined || id === but) return false;
    return box[part](account, id, signal).then(() => true, () => false);
  }

  async function mostOf<T>(part: "head" | "whole", keys: readonly string[], signal: AbortSignal, read: (key: string) => Promise<T>): Promise<T[]> {
    if (keys.length === 0) return [];
    const all = await Promise.allSettled(keys.map(read));
    signal.throwIfAborted();
    const lone = keys.length === 1;
    const account = accountOf(keys[0]);
    const some = all.findIndex((one) => one.status === "fulfilled");
    if (some >= 0) good.set(`${part} ${account}`, keys[some].slice(2));
    const failsOf = (key: string) => skipped.get(`${part} ${key}`) ?? 0;
    const worked = some >= 0 || (lone && failsOf(keys[0]) >= mostSkips - 1 && (await stillReads(part, account, keys[0].slice(2), signal)));
    signal.throwIfAborted();
    const kept: T[] = [];
    let problem: EmailBoxProblem | null = null;
    for (const [i, one] of all.entries()) {
      if (one.status === "fulfilled") {
        kept.push(one.value);
        skipped.delete(`${part} ${keys[i]}`);
        over.delete(keys[i]);
        continue;
      }
      const reason = asProblem(one.reason);
      const odd = !accountRefused(reason) && ![423, 429].includes(reason.status);
      const times = odd && (worked || lone) ? failsOf(keys[i]) + 1 : 0;
      if (times > 0) skipped.set(`${part} ${keys[i]}`, times);
      if (odd && worked && (!reason.retry || times >= mostSkips)) over.add(keys[i]);
      else problem ??= reason;
    }
    if (problem !== null) throw problem;
    return kept;
  }

  const today = () => londonNow(new Date(now())).day;

  function gone(key: string): void {
    gaveUp(key);
    store.data().judged.delete(key);
  }

  function lost(key: string): void {
    const row = store.data().waiting.get(key);
    if (row !== undefined) settled(row);
  }

  async function sort(keys: readonly string[], signal: AbortSignal): Promise<Asked> {
    const data = store.data();
    const read: { key: string; head: Head }[] = [];
    for (const { key, got: head } of await eachRead(keys, signal, (one) => heads.get(one, signal))) {
      if (head === "held") continue;
      if (head === null) gone(key);
      else if (head === "lost") lost(key);
      else if (answered(head)) gaveUp(key);
      else if (isSecret(head)) {
        secretOne(head, byRules(head));
        gaveUp(key);
      } else read.push({ key, head });
    }
    tidyPoints();
    const again = read.filter(({ key }) => data.waiting.get(key)?.deep === true && !points.has(key));
    const held = new Set<string>();
    for (const { key, got: found } of await eachRead(again.map((one) => one.key), signal, (key) => wholeOf(key, signal))) {
      if (found === "held") held.add(key);
      else if (found !== null && found !== "lost") pointIn(key, found.one, found.words);
    }
    const mail = read.filter(({ key }) => !held.has(key));
    if (mail.length === 0) return { did: keys.length, asked: 0, emails: 0, strangers: 0, usd: 0 };
    const strangers = strangersIn(mail.map((one) => one.key));
    const got = await options.ask<"sort">({ kind: "sort", today: today(), mail: mail.map((one, i) => forSort(one.head, i + 1, points.get(one.key)?.words)) }, signal);
    signal.throwIfAborted();
    const usd = got.costEstimateUsd ?? 0;
    if ("failed" in got) return failedOn(mail.map((one) => one.key), got.failed, usd);
    answers += 1;
    const emails = firstSent(mail.map((one) => one.key));
    for (const [i, one] of mail.entries()) {
      const said = got.answer.mail.find((row) => row.n === i + 1);
      const row = data.waiting.get(one.key);
      if (said === undefined || row === undefined) continue;
      const kept = learnedFor(data.lessons, { sender: senderFor(one.head), kind: said.kind, list: one.head.list, secret: false, grave: row.grave }) === "never" ? "rest" : said.verdict;
      judged(one.head, { by: "claude", verdict: kept, kind: said.kind, grave: row.grave });
      if (kept === "matters") Object.assign(row, { next: "full", tries: 0, score: row.score + (row.deep ? deepFirst : claudeFirst) });
      else gaveUp(one.key);
    }
    store.changed();
    return { did: keys.length, asked: mail.length, emails, strangers, usd };
  }

  async function full(keys: readonly string[], of: SiftOf, signal: AbortSignal): Promise<Asked> {
    const data = store.data();
    const mail: { key: string; head: Head; full: ReturnType<typeof forFull>; grave: boolean; named: boolean }[] = [];
    const read = await eachRead(keys, signal, (key) => wholeOf(key, signal));
    for (const { key, got: found } of read) {
      if (found === "held") continue;
      if (found === null) {
        gone(key);
        continue;
      }
      if (found === "lost") {
        lost(key);
        continue;
      }
      const { one, words } = found;
      if (closed(key, one, words)) continue;
      if (trickIn(one, words.text) && keys.length > 1) {
        const row = data.waiting.get(key);
        if (row !== undefined) row.alone = true;
      } else mail.push({ key, head: one, full: forFull(one, words, mail.length + 1), grave: graveIn(`${one.subject ?? ""}\n${ownWords(words.text, false)}`), named: namesHim(words.text) });
    }
    store.changed();
    if (mail.length === 0) return { did: keys.length, asked: 0, emails: 0, strangers: 0, usd: 0 };
    const got = await options.ask<"detail">({ kind: "detail", today: today(), mail: mail.map((one) => one.full) }, signal);
    signal.throwIfAborted();
    const usd = got.costEstimateUsd ?? 0;
    if ("failed" in got) return failedOn(mail.map((one) => one.key), got.failed, usd);
    answers += 1;
    const emails = firstSent(mail.map((one) => one.key));
    for (const [i, one] of mail.entries()) {
      const said = got.answer.mail.find((row) => row.n === i + 1);
      if (said === undefined || !data.waiting.has(one.key)) continue;
      const line = tidyLine(said.line, mostLine);
      const grave = one.grave || (one.named && said.doBy !== null);
      const never = learnedFor(data.lessons, { sender: senderFor(one.head), kind: said.kind, list: one.head.list, secret: false, grave }) === "never";
      const matters = said.verdict === "matters" && !never;
      const before = data.judged.get(one.key);
      judged(one.head, { by: "claude", verdict: matters ? "matters" : never ? "rest" : said.verdict, kind: said.kind, line: line !== null && !isSecret({ ...one.head, subject: null, snippet: "" }, line) && !bareDigits(line) ? line : null, doBy: said.doBy, waiting: said.waiting, grave, tell: !matters ? null : before?.by === "rules" && before.verdict === "matters" ? before.tell : (before?.tell ?? (of === "day" ? "buzz" : null)) });
      gaveUp(one.key);
    }
    store.changed();
    return { did: keys.length, asked: mail.length, emails, strangers: 0, usd };
  }

  return {
    async wrote(account, ids, signal) {
      const raws = await mostOf("head", ids.map((id) => keyOf(account, id)), signal, (key) => box.head(account, key.slice(2), signal));
      const data = store.data();
      for (const raw of raws) {
        if (raw === null || !raw.labels.includes("SENT")) continue;
        for (const address of toOf(raw)) {
          const sender = store.senderOf(address);
          data.wrote.set(sender, Math.max(data.wrote.get(sender) ?? 0, raw.at));
        }
        const thread = threadKey(account, raw.threadId);
        data.answered.set(thread, Math.max(data.answered.get(thread) ?? 0, raw.at));
      }
      store.changed();
    },
    async first(account, ids, of, signal) {
      const read = await mostOf("head", ids.map((id) => keyOf(account, id)), signal, (key) => heads.get(key, signal));
      const kept: Head[] = [];
      for (const one of read) {
        if (one === null || (of === "day" && !one.labels.includes("INBOX"))) continue;
        kept.push(one);
        judgeFirst(one, of);
      }
      store.changed();
      return kept;
    },
    async scan(account, ids, of, signal) {
      await mostOf("whole", ids.map((id) => keyOf(account, id)), signal, (key) => scanOne(key, of, signal));
      store.changed();
    },
    passedOver(account, ids) {
      return ids.filter((id) => over.delete(keyOf(account, id)));
    },
    pick,
    async ask(of, next, most, signal, strangers) {
      const keys = pick(of, next, most, strangers);
      if (keys.length === 0) return { did: 0, asked: 0, emails: 0, strangers: 0, usd: 0 };
      return next === "sort" ? sort(keys, signal) : full(keys, of, signal);
    },
    held(of) {
      const accounts = new Set([...store.data().waiting.values()].filter((row) => row.of === of).map((row) => accountOf(row.key)));
      return [...resting].flatMap(([account, { problem }]) => (isResting(account) && accounts.has(account) ? [{ account, problem }] : []));
    },
    wake: () => resting.clear(),
    left: (of) => [...store.data().waiting.values()].filter((row) => row.of === of).length,
    handOver(which) {
      const rows = [...store.data().waiting.values()].filter(which);
      for (const row of rows) Object.assign(row, { of: "day", since: now(), tries: 0, able: 0 });
      if (rows.length > 0) store.changed();
      return rows.length;
    },
    settle(which) {
      const rows = [...store.data().waiting.values()].filter(which);
      for (const row of rows) settled(row);
      if (rows.length > 0) store.changed();
      return rows.filter((row) => row.next === "sort").length;
    },
    listLikely(which) {
      const rows = [...store.data().waiting.values()].filter((row) => which(row) && listIfLikely(row));
      for (const row of rows) Object.assign(row, { next: "full", score: row.score + claudeFirst });
      if (rows.length > 0) store.changed();
    },
    clear() {
      heads.clear();
      clearTimeout(tidying);
      tidying = undefined;
      points.clear();
      skipped.clear();
      over.clear();
      good.clear();
      resting.clear();
      stumbles.clear();
      sent.clear();
    },
  };
}
