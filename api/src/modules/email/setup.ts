import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { join } from "node:path";
import type { GoogleAuth } from "../google/auth.js";
import type { Mail } from "../google/gmail.js";
import { googleAccountIds, type GoogleAccountId } from "../google/settings.js";
import type { Mode } from "../modes/modes.js";
import type { Notification } from "../notify/notifier.js";
import type { PersonalStore } from "../privacy/stores.js";
import type { Reminders } from "../reminders/reminders.js";
import { apart, wordsApart } from "./apart.js";
import { createDaily, dailyEveryMs, signedOutKeptMs, type Daily, type Late } from "./daily.js";
import { createEmailDesk, type EmailDesk } from "./desk.js";
import { emailDeskRoutes } from "./desk-routes.js";
import { createEmailBox } from "./gmail-box.js";
import { sameOrg } from "./domains.js";
import { headOf } from "./head.js";
import { createImportant, mostImportant, type AddReminder, type Important, type Item, type Warned } from "./important.js";
import { createLook, type Look, type LookLog, type LookView } from "./look.js";
import { createOpening, openRoutes, type Opening, type UndoRow } from "./open-routes.js";
import type { OutsideLookup, OutsideRequest } from "./outside.js";
import { pretendingOf } from "./pretend.js";
import { emailStore } from "./privacy.js";
import { createQuestion, type Question } from "./question.js";
import type { DraftRow } from "./reply.js";
import { emailRoutes } from "./routes.js";
import { forFull } from "./rules.js";
import { isSecret } from "./secret.js";
import type { SenderSource } from "./senders.js";
import { createHeads, createSift, threadKey } from "./sift.js";
import { aMonthOf, createEmailStore, emailFiles, emailFolder, judgedName, type EmailFile, type EmailStore } from "./store.js";
import type { AskClaude, EmailBox, Head } from "./types.js";
import { createUndo, undoShown, type Undo } from "./undo.js";

export const firstTickMs = 20_000;

export type EmailDeps = {
  box: EmailBox;
  ask: AskClaude;
  store: EmailStore;
  undo: Undo;
  remind?: AddReminder;
  reminderThere?: (id: string) => boolean;
  notify?: (notification: Notification) => Promise<void>;
  guest: () => boolean;
  locked: () => boolean;
  jarvisThere: () => boolean;
  mode?: () => Mode | null;
  now?: () => number;
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
  watchEveryMs?: number;
  stoppedFile?: string;
  lookup?: OutsideLookup;
  request?: OutsideRequest;
  log?: LookLog;
};
export type EmailView = {
  on: true;
  jarvis: boolean;
  accounts: { id: GoogleAccountId; label: string | null; ready: boolean; why: string | null }[];
  signedOut: GoogleAccountId[];
  look: LookView;
  important: Item[];
  importantOf: number;
  lately: number;
  warned: Warned[];
  drafts: DraftRow[];
  undo: UndoRow[];
  undoMore: number;
  late: (Omit<Late, "since"> & { label: string | null; since: string | null })[];
  missed: { id: GoogleAccountId; label: string | null; from: string; until: string }[];
  forClaude: number;
  unread: { id: GoogleAccountId; label: string | null; count: number; since: string }[];
  aside: { what: EmailFile; at: string }[];
};
export type Told = { say: string; key: string; at: string };
export type AloudWhy = "sign-in" | "late" | "late-one" | "look" | "counting" | "counted" | "uncounted" | "running" | "stopped" | "failed" | "part" | "sign-in-one";
export type Email = {
  ready(): Promise<void>;
  view(): Promise<EmailView>;
  look: Look;
  daily: Daily;
  important: Important;
  aloud(): Promise<{ count: number; lines: string[]; why?: AloudWhy }>;
  question: Question;
  told(): Told[];
  opening: Opening;
  start(everyMs?: number): Promise<void>;
  clear(): void;
  forget(): Promise<void>;
  kept(): Promise<{ items: number; oldest: string | null }>;
  close(): Promise<void>;
};

export const lookForSenders = "Look through your email first, so the hub knows who fills it";
export const viewUndoMs = 12_000;
export const asideShownMs = 30 * 86_400_000;
export const toldKeptMs = 10 * 60_000;
export const mostTold = 5;

export function lookNotDone(look: Pick<LookView, "state" | "counted" | "total">, whole = true): AloudWhy | null {
  if (look.state === "done") return whole ? null : "part";
  if (look.state === "never") return "look";
  if (look.state === "counted") return look.counted === 0 ? null : "counted";
  return look.state === "failed" && (look.total ?? 0) === 0 ? "uncounted" : look.state;
}

export function sendersFrom(store: EmailStore, now: () => number): SenderSource {
  return {
    why: async () => ((await store.load()).senders.size === 0 ? lookForSenders : null),
    tallies: async () => [...(await store.load()).senders.values()].map((one) => ({ sender: one.sender, total: one.total, unopened: one.unopened, aMonth: aMonthOf(one, now()), sample: one.sample })),
    senderOf: (address, proved) => store.senderOf(address, proved),
    wroteTo: (sender) => store.data().wrote.has(sender),
    known: (key) => store.data().judged.get(key)?.sender ?? null,
  };
}

export function createEmail(deps: EmailDeps): Email {
  const now = deps.now ?? (() => Date.now());
  const { box, ask, store, guest, locked, jarvisThere, notify, log } = deps;
  if (log !== undefined) apart.note((facts, line) => log(facts, line));
  const listed = createHeads({ box, now, most: 200 });
  let asking = 0;
  const first = async <T>(work: () => Promise<T>): Promise<T> => {
    asking += 1;
    try {
      return await work();
    } finally {
      asking -= 1;
    }
  };
  const sift = createSift({ box, ask, store, listed, now, stopped: (head) => opening.stopped(head) });
  const important = createImportant({ store, heads: listed, undo: deps.undo, remind: deps.remind, reminderThere: deps.reminderThere, stopped: (head) => opening.stopped(head), now });
  let told: { say: string; key: string; at: number }[] = [];
  const asks = createQuestion({ box, ask, heads: listed, jarvisThere, now });
  const question: Question = {
    find: asks.find,
    async ask(words) {
      const got = await first(() => asks.ask(words));
      if (got.key !== null && !guest() && !locked()) told = [{ say: got.say, key: got.key, at: now() }, ...told].slice(0, mostTold);
      return got;
    },
    whose: (who, signal) => first(() => asks.whose(who, signal)),
  };
  const answered = (head: Head, at: number) => {
    store.data().answered.set(threadKey(head.account, head.threadId), at);
    store.changed();
  };
  const undo: Undo = { ...deps.undo, run: (id, signal) => deps.undo.run(id, signal).finally(() => listed.clear()) };
  const made = createOpening({ box, ask, answered, readers: { headOf, wordsOf: (raw, part) => wordsApart(raw, part, true), isSecret, pretendingOf, forFull, sameOrg }, source: sendersFrom(store, now), undo, guest, locked, jarvisThere, find: question.whose, stoppedFile: deps.stoppedFile, lookup: deps.lookup, request: deps.request, now, log });
  const opening: Opening = {
    ...made,
    async view(key, signal) {
      const seen = await made.view(key, signal);
      if (seen !== null) important.opened(key);
      return seen;
    },
    archive: (key, signal) => made.archive(key, signal).finally(() => listed.drop(key)),
    senders: { ...made.senders, archive: (id, signal) => made.senders.archive(id, signal).finally(() => listed.clear()) },
  };
  const look = createLook({ box, store, sift, found: () => important.ranked().length, guest, locked, jarvisThere, askedFirst: () => asking > 0, notify, now, wait: deps.wait, watchEveryMs: deps.watchEveryMs, log });
  const daily = createDaily({ box, store, sift, guest, locked, mode: deps.mode ?? (() => null), jarvisThere, notify, arrived: opening.arrived, now, log });
  const timers = new Set<NodeJS.Timeout>();

  const clear = () => {
    look.shut();
    daily.shut();
    sift.clear();
    listed.clear();
    opening.clear();
    told = [];
    apart.stop();
  };
  let checking: Promise<void> | null = null;
  const checkLists = async () => {
    const damaged = { undo: await deps.undo.damagedAt(), stopped: opening.senders.damagedAt() };
    if (damaged.undo === null && damaged.stopped === null) return;
    const { aside } = store.data();
    Object.assign(aside, { undo: damaged.undo ?? aside.undo, stopped: damaged.stopped ?? aside.stopped });
    store.changed();
  };
  const ready = async () => {
    await Promise.all([store.load(), opening.load()]);
    await (checking ??= checkLists());
  };
  const turn = () => {
    if (guest() || locked()) clear();
    else void daily.tick();
  };

  return {
    ready,
    async view() {
      await ready();
      const accounts = await box.accounts();
      const [items, warned, undone] = await first(() => Promise.all([important.items(), important.warned(), opening.undoRows(AbortSignal.timeout(viewUndoMs), undoShown)]));
      const labelOf = (id: GoogleAccountId) => accounts.find((one) => one.id === id)?.label ?? null;
      const { missed, aside } = store.data();
      const iso = (at: number) => new Date(at).toISOString();
      return {
        on: true,
        jarvis: jarvisThere(),
        accounts: accounts.map(({ id, label, ready: fine, why }) => ({ id, label, ready: fine, why })),
        signedOut: googleAccountIds.filter((id) => !accounts.some((one) => one.id === id) && (store.data().readAt[id] ?? 0) > now() - signedOutKeptMs),
        look: look.view(),
        important: items,
        importantOf: items.length < mostImportant ? items.length : Math.max(items.length, important.count()),
        lately: store.data().opened.length,
        warned,
        drafts: opening.drafts(),
        undo: undone.rows,
        undoMore: undone.more,
        late: daily.late().map((one) => ({ ...one, label: labelOf(one.id), since: one.since === null ? null : iso(one.since) })),
        missed: googleAccountIds.flatMap((id) => (missed[id] === null ? [] : [{ id, label: labelOf(id), from: iso(missed[id].from), until: iso(missed[id].until) }])),
        forClaude: daily.waiting(),
        unread: daily.unread().map(({ id, count, since }) => ({ id, label: labelOf(id), count, since: iso(since) })),
        aside: emailFiles.flatMap((what) => ((aside[what] ?? 0) > now() - asideShownMs ? [{ what, at: iso(aside[what] ?? 0) }] : [])),
      };
    },
    look,
    daily,
    important,
    async aloud() {
      await ready();
      const got = await important.aloud();
      if (got.count > 0) return got;
      const accounts = await box.accounts();
      const open = accounts.filter((one) => one.ready).map((one) => one.id);
      if (open.length === 0) return { ...got, why: "sign-in" };
      const late = daily.late().map((one) => one.id);
      if (late.length > 0) return { ...got, why: open.every((id) => late.includes(id)) ? "late" : "late-one" };
      const { through } = store.data().look;
      const why = lookNotDone(look.view(), !googleAccountIds.some((id) => through[id].lost));
      if (accounts.length > open.length && (why === null || why === "part")) return { ...got, why: "sign-in-one" };
      return why === null ? got : { ...got, why };
    },
    question,
    told: () => told.filter((one) => one.at > now() - toldKeptMs).map((one) => ({ ...one, at: new Date(one.at).toISOString() })),
    opening,
    async start(everyMs = dailyEveryMs) {
      await ready();
      look.resume();
      for (const timer of [setTimeout(turn, Math.min(firstTickMs, everyMs)), setInterval(turn, everyMs)]) {
        timer.unref();
        timers.add(timer);
      }
    },
    clear,
    async forget() {
      await ready();
      await look.stop();
      daily.shut();
      await daily.settled();
      clear();
      await opening.forget();
      await store.forget();
    },
    async kept() {
      await ready();
      const all = [...store.data().judged.values()];
      return { items: all.length, oldest: all.length === 0 ? null : new Date(Math.min(...all.map((one) => one.judgedAt))).toISOString() };
    },
    async close() {
      for (const timer of timers) clearInterval(timer);
      const closed = Promise.all([look.close(), daily.close()]);
      apart.stop();
      await closed;
      await store.close();
    },
  };
}

export type EmailWiring = {
  prefix: string;
  on: boolean;
  auth?: GoogleAuth;
  mail?: Pick<Mail, "forget">;
  parts?: Partial<Pick<EmailDeps, "box" | "now" | "wait" | "lookup" | "request">>;
  dir?: string;
  guest: () => boolean;
  locked: () => boolean;
  whenLocked?: (listener: () => void) => void;
  mode?: () => Mode | null;
  reminders?: Pick<Reminders, "add" | "list">;
  send?: (notification: Notification) => Promise<void>;
  origins: readonly string[];
};
export type EmailSetUp = { email?: Email; desk?: EmailDesk; stores: PersonalStore[] };

export function addReminder(reminders: Pick<Reminders, "add">, now: () => number): AddReminder {
  return async (text, at, key) => {
    const own = createHash("sha256").update(`email ${key} ${at.toISOString()}`).digest("hex").slice(0, 8);
    const got = await reminders.add({ text, at, repeat: null, urgent: false, kind: "reminder", mode: null, email: true }, new Date(now()), own);
    return "refused" in got ? got : { ok: true, id: got.added.id };
  };
}

export function droppingUnread(box: EmailBox, mail: Pick<Mail, "forget"> | undefined): EmailBox {
  return { ...box, label: (...asked) => box.label(...asked).finally(() => mail?.forget?.()) };
}

export function setUpEmail(app: FastifyInstance, wiring: EmailWiring): EmailSetUp {
  const { guest, locked, origins, parts = {} } = wiring;
  const now = parts.now ?? (() => Date.now());
  const desk = createEmailDesk({ now, guest, locked });
  const log: LookLog = ({ email: event, ...facts }, line) => app.log.info({ email: event === undefined ? facts : { event, ...facts } }, line);
  const plain = parts.box ?? (wiring.auth === undefined ? undefined : createEmailBox({ auth: wiring.auth, now, wait: parts.wait, log: (line) => app.log.info(line) }));
  const box = plain === undefined ? undefined : droppingUnread(plain, wiring.mail);
  const on = wiring.on && box !== undefined;
  const dir = wiring.dir ?? emailFolder;
  const email = !on
    ? undefined
    : createEmail({
        ...parts,
        box,
        ask: desk.ask,
        store: createEmailStore({ file: join(dir, judgedName), now, note: log }),
        undo: createUndo({ box, file: join(dir, "undo.json"), now, log }),
        stoppedFile: join(dir, "stopped.json"),
        remind: wiring.reminders === undefined ? undefined : addReminder(wiring.reminders, now),
        reminderThere: (id) => wiring.reminders?.list().some((one) => one.id === id) === true,
        notify: wiring.send,
        guest,
        locked,
        jarvisThere: () => desk.jarvis(now()),
        mode: wiring.mode,
        now,
        log,
      });
  app.register(emailRoutes, { prefix: wiring.prefix, email, guest, locked, origins });
  app.register(openRoutes, { prefix: wiring.prefix, opening: email?.opening, guest, locked, origins });
  app.register(emailDeskRoutes, { prefix: wiring.prefix, on, desk, now });
  if (email === undefined) return { stores: [] };
  wiring.whenLocked?.(() => {
    desk.clear("locked");
    email.clear();
  });
  app.addHook("onListen", async () => {
    await email.start().catch(() => log({ event: "not started" }, "the email's files couldn't be read, so it isn't looking for new email"));
  });
  app.addHook("onClose", async () => email.close());
  return { email, desk, stores: [emailStore(email, dir)] };
}
