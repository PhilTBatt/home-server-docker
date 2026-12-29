import { londonNow } from "../trains/alerts.js";
import { learnedFor, lessonSays, teach, unteach } from "./learn.js";
import { failedWarning } from "./opened.js";
import { isSecret, secretInsideLine, secretLine } from "./secret.js";
import { threadKey, warnOf, type Heads } from "./sift.js";
import { mostOpened, mostReminders, type EmailData, type EmailStore, type KeptMail } from "./store.js";
import { fromKey, type EmailKind, type Head } from "./types.js";
import type { Undo } from "./undo.js";

export const mostImportant = 30;
export const mostRanked = 90;
export const mostWarned = 5;
export const mostFromOne = 3;
export const pastDays = 31;
export const moneyPastDays = 120;
export const openedLongDays = 30;
export const secretDays = 14;
export const warnedDays = 90;
export const undatedTripDays = 7;
export const waitingInDays = 7;
export const warningInDays = 1;
export const freshWarningDays = 3;
export const justPastDays = 7;
export const mostLateWarnings = 5;
export const headsWaitMs = 12_000;
export const aloudWaitMs = 8_000;
export const remindAheadMostMs = 365 * 86_400_000;

export type Item = { key: string; from: string | null; address: string | null; subject: string | null; at: string; kind: EmailKind; line: string | null; doBy: string | null; waiting: boolean; secret: boolean; warn: string | null; remindAt: string | null; proved: boolean; stopped: boolean };
export type Lately = { key: string; from: string | null; address: string | null; subject: string | null; at: string; secret: boolean; proved: boolean; openedAt: string };
export type Warned = { key: string; from: string | null; address: string | null; subject: string | null; at: string; why: string };
export type AddReminder = (text: string, at: Date, key: string) => Promise<{ ok: true; id?: string } | { refused: string }>;
export type Changed = { ok: true; undo: string | null; says?: string } | "unknown" | { refused: string };
export type Important = {
  ranked(): KeptMail[];
  count(): number;
  items(): Promise<Item[]>;
  warned(): Promise<Warned[]>;
  done(key: string): Promise<Changed>;
  notImportant(key: string): Promise<Changed>;
  remind(key: string, at: Date): Promise<Changed>;
  reminded(id: string): string | null;
  opened(key: string): void;
  lately(): Promise<Lately[]>;
  aloud(): Promise<{ count: number; lines: string[] }>;
};

export class EmailNotSaved extends Error {}

const dayMs = 86_400_000;
const toCome: ReadonlySet<EmailKind> = new Set(["parcel", "booking", "ticket"]);
const money: ReadonlySet<EmailKind> = new Set(["bill", "tax", "government"]);

export const reminderKinds: Record<EmailKind, string> = {
  bill: "the bill one",
  tax: "the tax one",
  government: "the official one",
  insurance: "the insurance one",
  home: "the one about your home",
  car: "the car one",
  health: "the health one",
  parcel: "the parcel one",
  booking: "the booking one",
  ticket: "the tickets one",
  work: "the work one",
  person: "the one from a person",
  account: "the one about an account",
  other: "it's on your phone",
};

export function reminderWords(kind: EmailKind | null): string {
  return kind === null ? "An email to deal with" : `An email to deal with: ${reminderKinds[kind]}`;
}

function daysAfter(day: string, days: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + days * dayMs).toISOString().slice(0, 10);
}

export type Place = { tier: "overdue" | "dated" | "first" | "rest"; day: string };
const tiers: readonly Place["tier"][] = ["overdue", "dated", "first", "rest"];
const isWarning = (mail: Pick<KeptMail, "secret" | "line">) => mail.secret && mail.line !== secretInsideLine;

export function worthOf(mail: KeptMail, now: number): Place | null {
  if (mail.verdict !== "matters" || mail.warn !== null || mail.state === "done" || mail.state === "not-important") return null;
  const today = londonNow(new Date(now)).day;
  if (isWarning(mail)) return mail.at >= now - secretDays * dayMs ? { tier: "dated", day: daysAfter(today, mail.at >= now - freshWarningDays * dayMs ? warningInDays : waitingInDays) } : null;
  const ahead = mail.doBy !== null && mail.doBy >= today;
  const dated = mail.doBy !== null && mail.doBy >= daysAfter(today, -pastDays);
  if (toCome.has(mail.kind) && !(mail.doBy === null ? mail.at >= now - undatedTripDays * dayMs : ahead)) return null;
  if (mail.read && !ahead && mail.at < now - openedLongDays * dayMs) return null;
  if (mail.doBy !== null && mail.doBy < daysAfter(today, money.has(mail.kind) ? -moneyPastDays : -pastDays)) return null;
  if (mail.doBy !== null && ahead) return { tier: "dated", day: mail.doBy };
  if (mail.doBy !== null && money.has(mail.kind)) return { tier: "overdue", day: mail.doBy };
  if (mail.doBy !== null && mail.doBy >= daysAfter(today, -justPastDays)) return { tier: "dated", day: today };
  if (mail.waiting && mail.at >= now - 90 * dayMs) return { tier: "dated", day: daysAfter(today, waitingInDays) };
  return { tier: dated || (money.has(mail.kind) && mail.at >= now - moneyPastDays * dayMs) ? "first" : "rest", day: "" };
}

function wordsIn(line: string): Set<string> {
  return new Set(line.toLowerCase().match(/[\p{L}]{3,}/gu) ?? []);
}

function amountsIn(line: string): string[] {
  return (line.match(/\u00a3\d[\d,]*(?:\.\d\d)?/g) ?? []).map((one) => one.replace(/[\u00a3,]/g, "").replace(/\.00$/, ""));
}

export function sameThing(a: KeptMail, b: KeptMail): boolean {
  if (a.sender !== b.sender || a.kind !== b.kind) return false;
  if (a.threadId === b.threadId && a.key.charAt(0) === b.key.charAt(0)) return true;
  const sameDay = a.doBy !== null && b.doBy !== null;
  if (sameDay && a.doBy !== b.doBy) return false;
  if (a.line === null || b.line === null) return sameDay;
  if (a.line === secretInsideLine || b.line === secretInsideLine) return false;
  if (a.line === b.line) return true;
  const [sum, otherSum] = [amountsIn(a.line), amountsIn(b.line)];
  if (sum.length > 0 && otherSum.length > 0) {
    if (!sum.some((one) => otherSum.includes(one))) return false;
    if (sameDay) return true;
  }
  const [one, other] = [wordsIn(a.line), wordsIn(b.line)];
  const both = [...one].filter((word) => other.has(word)).length;
  const all = one.size + other.size - both;
  return all > 0 && both / all >= (sameDay ? 0.4 : 0.6);
}

export function rank(data: Pick<EmailData, "judged" | "answered" | "lessons">, now: number, most = mostImportant): KeptMail[] {
  const rows: { mail: KeptMail; place: Place }[] = [];
  const over = [...data.judged.values()].filter((mail) => (mail.state === "done" || mail.state === "not-important") && !mail.secret);
  for (const mail of data.judged.values()) {
    const worth = worthOf(mail, now);
    if (worth === null || over.some((one) => one.at >= mail.at && sameThing(one, mail))) continue;
    const account = fromKey(mail.key)?.account ?? "a";
    if ((data.answered.get(threadKey(account, mail.threadId)) ?? 0) > mail.at) continue;
    const learned = learnedFor(data.lessons, mail);
    if (learned === "never") continue;
    rows.push({ mail, place: learned === "less" ? { tier: "rest", day: "" } : worth });
  }
  const once: typeof rows = [];
  for (const row of rows.sort((a, b) => b.mail.at - a.mail.at)) if (!once.some((other) => sameThing(other.mail, row.mail))) once.push(row);
  const fromEach = new Map<string, number>();
  const kept: KeptMail[] = [];
  for (const { mail } of once.sort((a, b) => tiers.indexOf(a.place.tier) - tiers.indexOf(b.place.tier) || a.place.day.localeCompare(b.place.day) || b.mail.at - a.mail.at)) {
    const already = fromEach.get(mail.sender) ?? 0;
    if (already >= mostFromOne) continue;
    fromEach.set(mail.sender, already + 1);
    kept.push(mail);
  }
  const late = kept.slice(mostImportant).filter(isWarning).slice(0, mostLateWarnings);
  const shown = late.length === 0 ? kept : [...kept.slice(0, mostImportant - late.length), ...late, ...kept.slice(mostImportant - late.length).filter((mail) => !late.includes(mail))];
  return shown.slice(0, most);
}

export function warnedOf(data: Pick<EmailData, "judged">, now: number, most = mostWarned): KeptMail[] {
  return [...data.judged.values()]
    .filter((mail) => mail.warn !== null && mail.warn !== failedWarning && mail.state === "open" && mail.at >= now - warnedDays * dayMs)
    .sort((a, b) => b.at - a.at)
    .slice(0, most);
}

const provedHead = (head: Head | null) => head !== null && head.checks?.state === "passed" && warnOf(head) === null;

export function itemOf(mail: KeptMail, head: Head | null, now: number, stopped = false): Item {
  return {
    key: mail.key,
    from: head?.name ?? null,
    address: head?.address ?? null,
    subject: mail.secret ? null : (head?.subject ?? null),
    at: new Date(mail.at).toISOString(),
    kind: mail.kind,
    line: mail.secret ? (mail.line === secretInsideLine ? secretInsideLine : secretLine) : mail.line,
    doBy: mail.doBy,
    waiting: mail.waiting,
    secret: mail.secret,
    warn: mail.warn,
    remindAt: mail.remindAt !== null && mail.remindAt > now ? new Date(mail.remindAt).toISOString() : null,
    proved: provedHead(head),
    stopped: stopped && head !== null && !head.labels.includes("INBOX"),
  };
}

export function createImportant(options: { store: EmailStore; heads: Pick<Heads, "get">; undo: Pick<Undo, "begin" | "run" | "when">; remind?: AddReminder; reminderThere?: (id: string) => boolean; stopped?: (head: Head) => boolean; now: () => number; waitMs?: number }): Important {
  const { store, heads, now } = options;
  const pressing = new Map<string, Promise<Changed>>();

  options.undo.when("not-important", async (entry) => {
    if (entry.key === null) return;
    await store.load();
    const data = store.data();
    const mail = data.judged.get(entry.key);
    if (entry.sender !== null && entry.kind !== null) unteach(data, { key: entry.key, sender: entry.sender, kind: entry.kind });
    if (mail?.state === "not-important") mail.state = "open";
    await store.save();
  });

  options.undo.when("done", async (entry) => {
    if (entry.key === null) return;
    await store.load();
    const mail = store.data().judged.get(entry.key);
    if (mail?.state === "done") mail.state = entry.was ?? "open";
    await store.save();
  });

  async function once(press: string, work: () => Promise<Changed>): Promise<Changed> {
    const going = pressing.get(press) ?? work().finally(() => pressing.delete(press));
    pressing.set(press, going);
    return going;
  }

  async function putAway(what: "done" | "not-important", key: string, to: (mail: KeptMail, data: EmailData) => void): Promise<Changed> {
    const held = (await store.load()).judged.get(key);
    if (held === undefined) return "unknown";
    const says = (mail: KeptMail) => (what === "not-important" ? { says: lessonSays(store.data().lessons, mail) } : {});
    if (held.state === what) return { ok: true, undo: null, ...says(held) };
    const undo = await options.undo.begin(what, { sender: held.sender, key, kind: held.kind, was: held.state === "reminded" ? "reminded" : "open" });
    try {
      const mail = await change(key, to);
      return mail === null ? "unknown" : { ok: true, undo, ...says(mail) };
    } catch (error) {
      await options.undo.run(undo, AbortSignal.timeout(options.waitMs ?? headsWaitMs)).catch(() => undefined);
      throw error;
    }
  }

  async function withHeads(mails: readonly KeptMail[], signal = AbortSignal.timeout(options.waitMs ?? headsWaitMs)): Promise<{ mail: KeptMail; head: Head | null }[]> {
    const read = await Promise.all(mails.map(async (mail) => ({ mail, head: await heads.get(mail.key, signal).catch(() => "failed" as const) })));
    const kept: { mail: KeptMail; head: Head | null }[] = [];
    for (const { mail, head } of read) {
      if (head === null || (head !== "failed" && head.labels.some((label) => label === "TRASH" || label === "SPAM"))) {
        store.data().judged.delete(mail.key);
        store.changed();
      } else if (head === "failed" || !mail.inbox || head.labels.includes("INBOX")) kept.push({ mail, head: head === "failed" ? null : head });
    }
    return kept;
  }

  async function change(key: string, to: (mail: KeptMail, data: EmailData) => void): Promise<KeptMail | null> {
    await store.load();
    const data = store.data();
    const mail = data.judged.get(key);
    if (mail === undefined) return null;
    const [before, lessons, waiting] = [{ ...mail }, data.lessons, data.waiting.get(key)];
    to(mail, data);
    data.waiting.delete(key);
    try {
      await store.save();
    } catch {
      Object.assign(mail, before);
      data.lessons = lessons;
      if (waiting !== undefined) data.waiting.set(key, waiting);
      throw new EmailNotSaved("that couldn't be saved");
    }
    return mail;
  }

  const ranked = () => rank(store.data(), now());

  const cancelled = (key: string) => {
    const last = store.data().reminders.find(([, one]) => one === key)?.[0];
    return last !== undefined && options.reminderThere?.(last) === false;
  };

  async function shown(mails: readonly KeptMail[], most: number, signal?: AbortSignal): Promise<{ mail: KeptMail; head: Head | null }[]> {
    const kept: { mail: KeptMail; head: Head | null }[] = [];
    for (let i = 0; i < mails.length && kept.length < most; i += most) kept.push(...(await withHeads(mails.slice(i, i + most), signal)));
    return kept.slice(0, most);
  }

  return {
    ranked,
    count: () => rank(store.data(), now(), Number.POSITIVE_INFINITY).length,
    async items() {
      await store.load();
      const at = now();
      const read = await shown(rank(store.data(), at, mostRanked), mostImportant);
      return read.map(({ mail, head }) => itemOf(cancelled(mail.key) ? { ...mail, remindAt: null } : mail, head, at, head !== null && options.stopped?.(head) === true));
    },
    async warned() {
      await store.load();
      const read = await withHeads(warnedOf(store.data(), now()));
      return read.map(({ mail, head }) => ({ key: mail.key, from: head?.name ?? null, address: head?.address ?? null, subject: mail.secret ? null : (head?.subject ?? null), at: new Date(mail.at).toISOString(), why: mail.warn ?? "" }));
    },
    done: (key) => once(`done ${key}`, () => putAway("done", key, (one) => Object.assign(one, { state: "done", tell: null }))),
    notImportant: (key) =>
      once(`not-important ${key}`, () =>
        putAway("not-important", key, (one, data) => {
          teach(data, one, now());
          Object.assign(one, { state: "not-important", tell: null });
        }),
      ),
    remind: (key, at) =>
      once(`remind ${key} ${at.getTime()}`, async () => {
        const data = await store.load();
        const mail = data.judged.get(key);
        if (mail === undefined && !data.opened.some(([one]) => one === key)) return "unknown";
        if (options.remind === undefined) return { refused: "Reminders are switched off on the hub, so there's nothing to remind you with" };
        if (!(at.getTime() > now()) || at.getTime() > now() + remindAheadMostMs) return { refused: "A reminder needs a time that's still to come, within a year" };
        if (mail?.remindAt === at.getTime() && !cancelled(key)) return { ok: true, undo: null };
        const added = await options.remind(reminderWords(mail?.kind ?? null), at, key);
        if ("refused" in added) return added;
        if (added.id !== undefined) {
          data.reminders = [[added.id, key] as [string, string], ...data.reminders.filter(([one]) => one !== added.id)].slice(0, mostReminders);
          store.changed();
        }
        if (mail !== undefined) await change(key, (one) => Object.assign(one, { state: "reminded", remindAt: at.getTime(), tell: null }));
        return { ok: true, undo: null };
      }),
    reminded: (id) => store.data().reminders.find(([one]) => one === id)?.[1] ?? null,
    opened(key) {
      const data = store.data();
      data.opened = [[key, now()] as [string, number], ...data.opened.filter(([one]) => one !== key)].slice(0, mostOpened);
      store.changed();
    },
    async lately() {
      const data = await store.load();
      const signal = AbortSignal.timeout(options.waitMs ?? headsWaitMs);
      const read = await Promise.all(data.opened.map(async ([key, openedAt]) => ({ key, openedAt, head: await heads.get(key, signal).catch(() => "failed" as const) })));
      const gone = new Set(read.filter((one) => one.head === null).map((one) => one.key));
      if (gone.size > 0) {
        data.opened = data.opened.filter(([key]) => !gone.has(key));
        store.changed();
      }
      return read.flatMap(({ key, openedAt, head }) => {
        if (head === null || head === "failed") return [];
        const secret = isSecret(head);
        return [{ key, from: head.name, address: head.address, subject: secret ? null : head.subject, at: new Date(head.at).toISOString(), secret, proved: provedHead(head), openedAt: new Date(openedAt).toISOString() }];
      });
    },
    async aloud() {
      const mails = (await shown(rank(store.data(), now(), mostRanked), mostImportant, AbortSignal.timeout(options.waitMs ?? aloudWaitMs))).map((one) => one.mail).filter((mail) => !mail.secret);
      return { count: mails.length, lines: mails.flatMap((mail) => (mail.line === null ? [] : [mail.line])).slice(0, 3) };
    },
  };
}
