import { googleAccountIds, type GoogleAccountId } from "../google/settings.js";
import type { Mode } from "../modes/modes.js";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { londonNow } from "../trains/alerts.js";
import { accountRefused, EmailBoxProblem } from "./gmail-box.js";
import { worthOf } from "./important.js";
import { headsAtOnce, type LookLog } from "./look.js";
import { threadKey, type Sift } from "./sift.js";
import { mostBehind, mostStuck, type EmailStore, type KeptMail } from "./store.js";
import { fromKey, keyOf, type EmailBox, type EmailKind, type Head } from "./types.js";

export const dailyEveryMs = 5 * 60_000;
export const mostDaySort = 200;
export const mostDayStrangers = 150;
export const mostDayFull = 40;
export const mostNewAtOnce = 300;
export const mostSentAtOnce = 50;
export const waitForClaudeMs = 3 * 86_400_000;
export const waitAtMostMs = 30 * 86_400_000;
export const waitSaidMs = 86_400_000;
export const answersKeptMs = 86_400_000;
export const stuckEveryMs = 30 * 60_000;
export const stuckSaidMs = 3 * 86_400_000;
export const stuckKeptMs = 30 * 86_400_000;
export const lookBackIfOldMs = 3 * 86_400_000;
export const longestGapMs = 60 * 86_400_000;
export const buzzEveryMs = 2 * 60 * 60_000;
export const buzzFrom = 7 * 60;
export const buzzUntil = 22 * 60;
export const morningKeptMs = 2 * 86_400_000;
export const lateAfterMs = 6 * 60 * 60_000;
export const mostGapMs = 30 * 60_000;
export const signedOutKeptMs = 30 * 86_400_000;
export const quietEmailModes: readonly Mode[] = ["bedtime", "away", "guest"];

export type Late = { id: GoogleAccountId; since: number | null; why: string | null };
export type Unread = { id: GoogleAccountId; count: number; since: number };
export type Daily = {
  tick(): Promise<void>;
  late(): Late[];
  waiting(): number;
  unread(): Unread[];
  morning(): string | null;
  morningSaid(): Promise<void>;
  shut(): void;
  settled(): Promise<void>;
  close(): Promise<void>;
};

const kindWords: Record<EmailKind, [string, string]> = {
  bill: ["one about a bill", "about bills"],
  tax: ["one about tax", "about tax"],
  government: ["one from the government or the council", "from the government or the council"],
  insurance: ["one about insurance", "about insurance"],
  home: ["one about your home", "about your home"],
  car: ["one about your car", "about your car"],
  health: ["one about your health", "about your health"],
  parcel: ["one about a parcel", "about parcels"],
  booking: ["one about a booking", "about bookings"],
  ticket: ["one about tickets", "about tickets"],
  work: ["one about work", "about work"],
  person: ["one from a person writing to you", "from people writing to you"],
  account: ["one about an account of yours", "about accounts of yours"],
  other: ["one about something else", "about other things"],
};
const waitingWords: [string, string] = ["one from someone waiting for a reply", "from people waiting for a reply"];
const counts = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const spoken = (count: number) => counts[count] ?? String(count);

export function morningWords(mails: readonly Pick<KeptMail, "kind" | "waiting">[]): string | null {
  if (mails.length === 0) return null;
  const groups = new Map<string, { words: [string, string]; count: number }>();
  for (const mail of mails) {
    const id = mail.waiting ? "waiting" : mail.kind;
    const group = groups.get(id) ?? { words: mail.waiting ? waitingWords : kindWords[mail.kind], count: 0 };
    group.count += 1;
    groups.set(id, group);
  }
  const parts = [...groups.values()].sort((a, b) => b.count - a.count).map(({ words, count }) => (count === 1 ? words[0] : `${spoken(count)} ${words[1]}`));
  const shown = parts.length > 4 ? [...parts.slice(0, 3), "and some about other things"] : parts;
  const start = `${spoken(mails.length)} ${mails.length === 1 ? "email" : "emails"} worth reading`;
  return `${start.charAt(0).toUpperCase()}${start.slice(1)}: ${shown.join(", ")}.`;
}

export function worthReadingNote(count: number): Notification {
  return { title: "Your email", message: count === 1 ? "Something in your email looks worth reading" : `${count} things in your email look worth reading`, tags: "envelope", click: appLinks.email, priority: 1 };
}

export const lateNote: Notification = { title: "Your email", message: "The hub hasn't been able to read your email for a few hours. Open Email on your phone to see why", tags: "envelope", click: appLinks.email, priority: 1 };

export function buzzHours(now: Date): boolean {
  const { minutes } = londonNow(now);
  return minutes >= buzzFrom && minutes < buzzUntil;
}

export function createDaily(options: {
  box: EmailBox;
  store: EmailStore;
  sift: Sift;
  guest: () => boolean;
  locked: () => boolean;
  mode: () => Mode | null;
  jarvisThere: () => boolean;
  notify?: (notification: Notification) => Promise<void>;
  arrived?: (account: GoogleAccountId, heads: readonly Head[], signal: AbortSignal) => Promise<string[]>;
  now: () => number;
  log?: LookLog;
}): Daily {
  const { box, store, sift, now } = options;
  let going: Promise<void> | null = null;
  let stopping: AbortController | null = null;
  let closed = false;
  let lastMorning: string[] = [];
  let askedAt: number | null = null;
  let heardAt: number | null = null;
  const whys = new Map<GoogleAccountId, string>();
  const stuckTried = new Map<GoogleAccountId, number>();
  const shutNow = () => options.locked() || options.guest();

  async function sentPart(id: GoogleAccountId, at: number, signal: AbortSignal): Promise<void> {
    const data = store.data();
    const sent = await box.ids(id, { q: `in:sent after:${Math.floor((data.sentSince[id] ?? at - lookBackIfOldMs) / 1000)}`, most: mostSentAtOnce }, signal);
    try {
      if (sent.length > 0) await sift.wrote(id, sent.map((one) => one.id), signal);
    } catch (error) {
      if (signal.aborted || accountRefused(error) || !(error instanceof EmailBoxProblem)) throw error;
      options.log?.({ event: "sent not read", account: id, status: error.status }, "what was sent couldn't all be read, so it's tried again next time");
      return;
    }
    data.sentSince[id] = at;
  }

  async function newPart(id: GoogleAccountId, from: string, at: number, signal: AbortSignal): Promise<void> {
    const data = store.data();
    const behind = data.behind[id];
    let got = await box.since(id, behind?.to ?? from, signal);
    let newestFirst = got === "too-old" ? [] : got.added.map((one) => one.id).reverse();
    if (got === "too-old") {
      const lastRead = data.readAt[id] ?? at;
      const wanted = Math.min(at - lookBackIfOldMs, lastRead - 3_600_000);
      const farthest = at - longestGapMs;
      const historyId = await box.latest(id, signal);
      const listed = await box.ids(id, { q: `in:inbox after:${Math.floor(Math.max(farthest, wanted) / 1000)}`, most: mostBehind }, signal);
      if (wanted < farthest) data.missed[id] = { from: Math.min(lastRead, data.missed[id]?.from ?? lastRead), until: farthest };
      got = { added: listed, historyId };
      newestFirst = listed.map((one) => one.id);
      options.log?.({ event: "caught up", account: id, emails: listed.length }, "Gmail's list of changes was too old, so everything since it was last read was gone through instead");
    }
    const known = new Set(behind?.ids ?? []);
    const stuck = new Set(data.stuck[id].map((one) => one.id));
    const fresh = [...new Set(newestFirst)].filter((one) => !known.has(one) && !stuck.has(one) && !data.judged.has(keyOf(id, one)) && !data.waiting.has(keyOf(id, one)));
    data.behind[id] = { to: got.historyId, ids: [...fresh, ...known].slice(0, mostBehind) };
    store.changed();
  }

  async function lotPart(id: GoogleAccountId, some: readonly string[], signal: AbortSignal): Promise<number> {
    const heads = await sift.first(id, some, "day", signal);
    await sift.scan(id, heads.map((one) => one.id), "day", signal);
    const again = heads.length === 0 ? [] : ((await options.arrived?.(id, heads, signal)) ?? []);
    signal.throwIfAborted();
    const data = store.data();
    const behind = data.behind[id];
    if (behind !== null) behind.ids = [...behind.ids.filter((one) => !some.includes(one)), ...again];
    const passed = sift.passedOver(id, some);
    const known = data.stuck[id].filter((one) => !some.includes(one.id) || passed.includes(one.id));
    data.stuck[id] = [...known, ...passed.filter((one) => !known.some((held) => held.id === one)).map((one) => ({ id: one, at: now() }))].slice(-mostStuck);
    if (passed.length > 0 && !stuckTried.has(id)) stuckTried.set(id, now());
    if (passed.length > 0) options.log?.({ event: "passed over", account: id, emails: passed.length }, "Google couldn't give some new email, so it's asked for again every half an hour");
    store.changed();
    return heads.length;
  }

  async function stuckPart(id: GoogleAccountId, signal: AbortSignal): Promise<number> {
    const data = store.data();
    const at = now();
    data.stuck[id] = data.stuck[id].filter((one) => one.at > at - stuckKeptMs);
    if (data.stuck[id].length === 0 || at - (stuckTried.get(id) ?? 0) < stuckEveryMs) return 0;
    stuckTried.set(id, at);
    const some = data.stuck[id].slice(0, headsAtOnce);
    data.stuck[id] = [...data.stuck[id].slice(headsAtOnce), ...some];
    const read = await Promise.allSettled(some.map((one) => lotPart(id, [one.id], signal)));
    signal.throwIfAborted();
    return read.reduce((sum, one) => sum + (one.status === "fulfilled" ? one.value : 0), 0);
  }

  async function account(id: GoogleAccountId, signal: AbortSignal): Promise<{ fresh: number }> {
    const data = store.data();
    const at = now();
    const from = data.history[id];
    if (from === null) {
      data.history[id] = await box.latest(id, signal);
      data.sentSince[id] = at;
      store.changed();
      return { fresh: 0 };
    }
    await sentPart(id, at, signal);
    await newPart(id, from, at, signal);
    let fresh = 0;
    let read = 0;
    let trouble: EmailBoxProblem | null = null;
    const lot = data.behind[id]?.ids.slice(0, mostNewAtOnce) ?? [];
    for (let i = 0; i < lot.length; i += headsAtOnce) {
      const some = lot.slice(i, i + headsAtOnce);
      try {
        fresh += await lotPart(id, some, signal);
        read += 1;
      } catch (error) {
        signal.throwIfAborted();
        if (trouble !== null || accountRefused(error) || !(error instanceof EmailBoxProblem) || [423, 429].includes(error.status)) throw error;
        trouble = error;
      }
    }
    if (trouble !== null && read === 0) throw trouble;
    fresh += await stuckPart(id, signal);
    const behind = data.behind[id];
    if (behind !== null && behind.ids.length === 0) {
      data.history[id] = behind.to;
      data.behind[id] = null;
    } else if (behind !== null) options.log?.({ event: "more to go", account: id, left: behind.ids.length }, "there's more new email than is read at once, so the rest is read at the next rounds");
    store.changed();
    return { fresh };
  }

  function wentWell(id: GoogleAccountId): void {
    const data = store.data();
    data.readAt[id] = now();
    data.failing[id] = null;
    whys.delete(id);
  }

  function wentWrong(id: GoogleAccountId, why: string | null): void {
    const data = store.data();
    const before = data.failing[id];
    const at = now();
    data.failing[id] = before === null ? { ms: 0, at, told: false } : { ...before, ms: before.ms + Math.min(mostGapMs, Math.max(0, at - before.at)), at };
    if (why === null) whys.delete(id);
    else whys.set(id, why);
  }

  function signedOut(ready: ReadonlySet<GoogleAccountId>): void {
    const data = store.data();
    for (const id of googleAccountIds) {
      if (ready.has(id) || data.readAt[id] === null) continue;
      if (now() - (data.readAt[id] ?? 0) < signedOutKeptMs) wentWrong(id, null);
      else data.failing[id] = null;
    }
  }

  const late = (): Late[] => googleAccountIds.flatMap((id) => ((store.data().failing[id]?.ms ?? 0) >= lateAfterMs ? [{ id, since: store.data().readAt[id], why: whys.get(id) ?? null }] : []));

  async function sayLate(): Promise<void> {
    const failing = late().map(({ id }) => store.data().failing[id]);
    const untold = failing.filter((one) => one !== null && !one.told);
    if (untold.length === 0) return;
    if (untold.length === failing.length) {
      if (!mayBuzz()) return;
      try {
        await options.notify?.(lateNote);
      } catch {
        options.log?.({ event: "not sent" }, "the phone couldn't be told the email isn't being read, so it's tried again");
        return;
      }
    }
    for (const one of untold) if (one !== null) one.told = true;
    store.changed();
  }

  const mayBuzz = () => buzzHours(new Date(now())) && !quietEmailModes.includes(options.mode() ?? "normal") && options.notify !== undefined;

  async function claude(signal: AbortSignal): Promise<boolean> {
    const data = store.data();
    const today = londonNow(new Date(now())).day;
    if (data.day.day !== today) data.day = { day: today, sorted: 0, strangers: 0, full: 0 };
    for (let tries = 0; tries < 60 && options.jarvisThere(); tries += 1) {
      signal.throwIfAborted();
      const left = { sort: mostDaySort - data.day.sorted, full: mostDayFull - data.day.full };
      const strangers = mostDayStrangers - data.day.strangers;
      const next = (["sort", "full"] as const).find((one) => sift.pick("day", one, left[one], strangers).length > 0);
      if (next === undefined) return true;
      const got = await sift.ask("day", next, left[next], signal, strangers);
      data.day.strangers += got.strangers;
      if (next === "sort") data.day.sorted += got.asked;
      else data.day.full += got.asked;
      if (!("failed" in got) || got.failed === "bad-answer" || got.failed === "day") heardAt = now();
      if ("failed" in got && got.failed !== "bad-answer") {
        options.log?.({ event: "waits", why: got.failed }, "new email waits for Claude");
        break;
      }
    }
    return options.jarvisThere() && heardAt !== null && now() - heardAt < answersKeptMs;
  }

  const waitsForClaude = () => {
    const held = new Set(sift.held("day").map((one) => one.account));
    return [...store.data().waiting.values()].filter((row) => row.of === "day" && !held.has(fromKey(row.key)?.account ?? "a"));
  };

  function waited(could: boolean): void {
    const at = now();
    const since = askedAt ?? at;
    askedAt = at;
    if (could) for (const row of waitsForClaude()) row.able += Math.min(mostGapMs, Math.max(0, at - Math.max(since, row.since)));
  }

  const answeredAt = (mail: KeptMail) => store.data().answered.get(threadKey(fromKey(mail.key)?.account ?? "a", mail.threadId)) ?? 0;
  const tellable = (mail: KeptMail) => mail.tell !== null && !mail.secret && mail.warn === null && (mail.state === "open" || mail.state === "reminded") && !(answeredAt(mail) > mail.at) && worthOf(mail, now()) !== null;

  async function tell(): Promise<void> {
    const data = store.data();
    const at = now();
    const allowed = mayBuzz();
    const ready: KeptMail[] = [];
    for (const mail of data.judged.values()) {
      if (mail.tell === null) continue;
      if (!tellable(mail) || mail.judgedAt < at - morningKeptMs) mail.tell = null;
      else if (mail.tell === "buzz") {
        const row = data.waiting.get(mail.key);
        if (row !== undefined && mail.by === "claude" && data.day.full < mostDayFull) continue;
        if (allowed) ready.push(mail);
        else mail.tell = "morning";
      }
    }
    store.changed();
    if (ready.length === 0 || (data.buzzedAt !== null && at - data.buzzedAt < buzzEveryMs)) return;
    try {
      await options.notify?.(worthReadingNote(ready.length));
    } catch {
      options.log?.({ event: "not sent", emails: ready.length }, "the phone couldn't be told about the email, so it's tried again");
      return;
    }
    data.buzzedAt = at;
    for (const mail of ready) mail.tell = null;
    store.changed();
    options.log?.({ event: "told", emails: ready.length }, "the phone was told there's email worth reading");
  }

  async function round(signal: AbortSignal): Promise<void> {
    await store.load();
    const accounts = (await box.accounts()).filter((one) => one.ready);
    let fresh = 0;
    const read = await Promise.allSettled(accounts.map(({ id }) => account(id, signal)));
    signal.throwIfAborted();
    for (const [i, one] of read.entries()) {
      if (one.status === "fulfilled") {
        fresh += one.value.fresh;
        wentWell(accounts[i].id);
        continue;
      }
      wentWrong(accounts[i].id, one.reason instanceof EmailBoxProblem ? one.reason.message.slice(0, 300) : null);
      options.log?.({ event: "account failed", account: accounts[i].id, status: one.reason instanceof EmailBoxProblem ? one.reason.status : 0 }, "an account's new email couldn't be read, so it's tried again");
    }
    signedOut(new Set(accounts.map((one) => one.id)));
    store.changed();
    const could = await claude(signal).catch((error: unknown) => {
      signal.throwIfAborted();
      options.log?.({ event: "claude's part failed", status: error instanceof EmailBoxProblem ? error.status : 0 }, "what waits for Claude couldn't be read, so it's tried again");
      return false;
    });
    waited(could);
    sift.listLikely((row) => row.of === "day" && row.since < now() - waitForClaudeMs);
    sift.settle((row) => row.of === "day" && (row.able > waitForClaudeMs || row.since < now() - waitAtMostMs));
    if (shutNow()) return;
    await tell();
    await sayLate();
    if (fresh > 0) options.log?.({ event: "new", emails: fresh }, "new email was gone through");
  }

  const morningMails = () => [...store.data().judged.values()].filter((mail) => mail.tell === "morning" && tellable(mail) && mail.judgedAt >= now() - morningKeptMs).sort((a, b) => b.at - a.at);

  return {
    late,
    waiting: () => waitsForClaude().filter((row) => row.since < now() - waitSaidMs && store.data().judged.get(row.key)?.verdict !== "matters").length,
    unread: () =>
      googleAccountIds.flatMap((id) => {
        const long = store.data().stuck[id].filter((one) => one.at < now() - stuckSaidMs).map((one) => one.at);
        return long.length === 0 ? [] : [{ id, count: long.length, since: Math.min(...long) }];
      }),
    tick() {
      if (going !== null) return going;
      if (closed || shutNow()) return Promise.resolve();
      const mine = new AbortController();
      stopping = mine;
      going = round(mine.signal)
        .catch((error: unknown) => {
          if (!mine.signal.aborted) options.log?.({ event: "round failed", status: error instanceof EmailBoxProblem ? error.status : 0 }, "going through the new email failed, so it's tried again");
        })
        .finally(() => {
          going = null;
          stopping = null;
        });
      return going;
    },
    morning() {
      const mails = morningMails();
      lastMorning = mails.map((mail) => mail.key);
      return morningWords(mails);
    },
    async morningSaid() {
      const { judged } = store.data();
      for (const key of lastMorning) {
        const mail = judged.get(key);
        if (mail?.tell === "morning") mail.tell = null;
      }
      lastMorning = [];
      await store.save();
    },
    shut() {
      stopping?.abort();
    },
    async settled() {
      await going;
    },
    async close() {
      closed = true;
      stopping?.abort();
      await going;
    },
  };
}
