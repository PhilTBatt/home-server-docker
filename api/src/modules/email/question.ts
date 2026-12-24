import type { GoogleAccountId } from "../google/settings.js";
import { wordsApart } from "./apart.js";
import { londonNow } from "../trains/alerts.js";
import { EmailBoxProblem } from "./gmail-box.js";
import { headOf } from "./head.js";
import { forFull, judgeByRules } from "./rules.js";
import { bareDigits, isSecret, numberByName, trickIn } from "./secret.js";
import { tidyLine } from "./shapes.js";
import { warnOf, type Heads } from "./sift.js";
import { fromKey, keyOf, mostAnswerMail, mostSay, type AskClaude, type EmailBox, type EmailFailure, type FullMail, type Head, type SearchWords } from "./types.js";

export const questionMs = 28_000;
export const mostFound = 12;
export const mostSearchAsks = 10;
export const enoughFound = 3;
export const mostHeadsRead = 30;
export const mostWordLetters = 30;
export const mostWords = 6;

export type Answer = { say: string; key: string | null };
export type Found = { heads: Head[]; secret: Head | null; missed: GoogleAccountId[] };
export type Question = {
  ask(question: string): Promise<Answer>;
  whose(who: string, signal: AbortSignal): Promise<{ key: string } | { say: string }>;
  find(words: SearchWords, signal: AbortSignal): Promise<Found>;
};

export const questionSays = {
  nothing: "I couldn't find anything about that in your email.",
  notSaid: "I found some email about that, but it doesn't say.",
  secret: "There's a security message about that: open it on your phone.",
  odd: "There's one that might be about that, but something in it looks wrong, so open it on your phone.",
  jarvis: "I can't read your email right now.",
  slow: "Looking through your email took too long. Try again in a minute.",
  google: "Google wouldn't let me look in your email just now. Try again in a minute.",
  nobody: "Your email isn't ready for that yet. The Email page on your phone says what it needs.",
  day: "I've asked enough of your email for one day. It carries on tomorrow.",
  shut: "I can't look in your email while that's on.",
  nobodyThere: "I couldn't find an email from them. Open it on your phone and press Write a reply there.",
} as const;

const notInTheRest = "I couldn't find that in what I could read.";

export const partSays = {
  refused: (label: string | null) => `${notInTheRest} Google wouldn't let me look in ${label === null ? "one of your accounts" : `your ${label} email`} just now, so ask me again in a minute.`,
  notReady: (label: string | null) => `${notInTheRest} ${label === null ? "One of your accounts" : `Your ${label} email`} isn't ready for me yet: the Email page on your phone says what it needs.`,
} as const;

const accountOf = (key: string): GoogleAccountId => fromKey(key)?.account ?? "a";

export function searchWord(value: string | null): string | null {
  if (value === null) return null;
  const word = (value.normalize("NFC").match(/[\p{L}\p{N}]+/gu) ?? []).join(" ").trim();
  return word === "" ? null : [...word].slice(0, mostWordLetters).join("").trim();
}

export function searchesFor(words: SearchWords): string[] {
  const clean = [...new Set(words.words.map(searchWord).filter((one): one is string => one !== null))].slice(0, mostWords);
  const from = searchWord(words.from);
  const since = words.since !== null && Number.isFinite(Date.parse(`${words.since}T00:00:00Z`)) ? ` after:${Math.floor(Date.parse(`${words.since}T00:00:00Z`) / 1000) - 86_400}` : "";
  const plain = `${since} -in:sent -in:drafts`;
  const quoted = clean.map((one) => `"${one}"`);
  const by = from === null ? null : `from:"${from}"`;
  const all = [
    ...(by === null || quoted.length === 0 ? [] : [`${by} ${quoted.join(" ")}${plain}`]),
    ...(quoted.length === 0 ? [] : [`${quoted.join(" ")}${plain}`]),
    ...(by === null ? [] : [`${by}${plain}`, `"${from}"${plain}`]),
    ...(quoted.length < 2 ? [] : quoted.map((one) => `${one}${plain}`)),
    ...(since === "" ? [] : [...(by === null ? [] : [`${by} -in:sent -in:drafts`]), ...(quoted.length === 0 ? [] : [`${quoted.join(" ")} -in:sent -in:drafts`])]),
  ];
  return [...new Set(all)].slice(0, mostSearchAsks);
}

const failedSay = (failed: EmailFailure): string => (failed === "day" ? questionSays.day : failed === "guest" || failed === "locked" ? questionSays.shut : failed === "too-slow" ? questionSays.slow : questionSays.jarvis);

export function createQuestion(options: { box: EmailBox; ask: AskClaude; heads: Pick<Heads, "get">; jarvisThere: () => boolean; now: () => number; ms?: number }): Question {
  const { box, heads: known, now } = options;
  const today = () => londonNow(new Date(now())).day;

  const worth = (head: Head) => {
    const { verdict, score } = judgeByRules(head, { wroteTo: false, sameSender: 0, opened: 0, learned: null, now: now() });
    return (verdict === "rubbish" ? -1000 : verdict === "matters" ? 1000 : 0) + score;
  };

  async function notFound(plain: string, missed: readonly GoogleAccountId[]): Promise<string> {
    const accounts = await box.accounts();
    const ready = accounts.filter((one) => one.ready);
    const refused = ready.filter((one) => missed.includes(one.id));
    if (refused.length > 0) return refused.length === ready.length ? questionSays.google : partSays.refused(refused[0].label);
    const shut = accounts.find((one) => !one.ready);
    return shut === undefined ? plain : partSays.notReady(shut.label);
  }

  async function find(words: SearchWords, signal: AbortSignal): Promise<Found> {
    const accounts = (await box.accounts()).filter((one) => one.ready).map((one) => one.id);
    const found = new Map<string, { head: Head; stage: number }>();
    const asked = new Set<string>();
    let secret: Head | null = null;
    let lost: unknown = null;
    const missed = new Set<GoogleAccountId>();
    let read = 0;
    for (const [stage, q] of searchesFor(words).entries()) {
      if (found.size >= enoughFound || asked.size >= mostHeadsRead) break;
      const listed = await Promise.allSettled(accounts.map(async (id: GoogleAccountId) => (await box.ids(id, { q, most: mostFound }, signal)).map((one) => keyOf(id, one.id))));
      signal.throwIfAborted();
      for (const [i, one] of listed.entries()) {
        if (one.status === "fulfilled") read += 1;
        else {
          lost = one.reason;
          missed.add(accounts[i]);
        }
      }
      const keys = listed.flatMap((one) => (one.status === "fulfilled" ? one.value : [])).filter((key) => !asked.has(key)).slice(0, mostHeadsRead - asked.size);
      for (const key of keys) asked.add(key);
      const heads = await Promise.allSettled(keys.map((key) => known.get(key, signal)));
      signal.throwIfAborted();
      for (const [i, one] of heads.entries()) {
        if (one.status === "rejected") missed.add(accountOf(keys[i]));
        const head = one.status === "fulfilled" ? one.value : null;
        if (head === null || warnOf(head) !== null) continue;
        if (isSecret(head)) secret = secret === null || head.at > secret.at ? head : secret;
        else found.set(head.key, { head, stage });
      }
    }
    if (read === 0 && lost !== null) throw lost;
    const heads = [...found.values()].sort((a, b) => a.stage - b.stage || worth(b.head) - worth(a.head) || b.head.at - a.head.at).map((one) => one.head);
    return { heads: heads.slice(0, mostAnswerMail).sort((a, b) => b.at - a.at), secret, missed: [...missed] };
  }

  async function wholes(heads: readonly Head[], signal: AbortSignal): Promise<{ mail: { key: string; full: FullMail }[]; secret: string | null; odd: string | null; missed: GoogleAccountId[] }> {
    const read = await Promise.allSettled(
      heads.map(async ({ key }) => {
        const from = fromKey(key);
        if (from === null) return null;
        const [own, raw] = await Promise.all([box.address(from.account, signal), box.whole(from.account, from.id, signal)]);
        if (raw === null) return null;
        const words = await wordsApart(raw, (attachmentId) => box.part(from.account, from.id, attachmentId, signal), true);
        return { key, head: headOf(raw, own), words };
      }),
    );
    signal.throwIfAborted();
    const mail: { key: string; full: FullMail }[] = [];
    let [secret, odd]: (string | null)[] = [null, null];
    for (const one of read) {
      const got = one.status === "fulfilled" ? one.value : null;
      if (got === null) continue;
      if (isSecret(got.head, got.words.text)) secret ??= got.key;
      else if (warnOf(got.head, got.words) !== null || trickIn(got.head, got.words.text)) odd ??= got.key;
      else mail.push({ key: got.key, full: forFull(got.head, got.words, mail.length + 1) });
    }
    return { mail, secret, odd, missed: heads.flatMap(({ key }, i) => (read[i].status === "rejected" ? [accountOf(key)] : [])) };
  }

  async function answer(question: string, signal: AbortSignal): Promise<Answer> {
    if (!(await box.accounts()).some((one) => one.ready)) return { say: questionSays.nobody, key: null };
    if (!options.jarvisThere()) return { say: questionSays.jarvis, key: null };
    const searched = await options.ask<"search">({ kind: "search", today: today(), question }, signal);
    signal.throwIfAborted();
    if ("failed" in searched) return { say: failedSay(searched.failed), key: null };
    const found = await find(searched.answer, signal);
    if (found.heads.length === 0) return found.secret === null ? { say: await notFound(questionSays.nothing, found.missed), key: null } : { say: questionSays.secret, key: found.secret.key };
    const { mail, secret, odd, missed } = await wholes(found.heads, signal);
    const unread = [...missed, ...found.missed];
    if (mail.length === 0) {
      const hidden = secret ?? found.secret?.key ?? null;
      return hidden !== null ? { say: questionSays.secret, key: hidden } : odd !== null ? { say: questionSays.odd, key: odd } : { say: await notFound(questionSays.nothing, unread), key: null };
    }
    const got = await options.ask<"answer">({ kind: "answer", today: today(), question, mail: mail.map((one) => one.full) }, signal);
    signal.throwIfAborted();
    if ("failed" in got) return { say: failedSay(got.failed), key: null };
    const from = got.answer.n === null ? null : (mail[got.answer.n - 1] ?? null);
    const say = got.answer.say === null ? null : tidyLine(got.answer.say, mostSay);
    if (from === null || say === null) return { say: await notFound(questionSays.notSaid, unread), key: null };
    const spoken = found.heads.find((one) => one.key === from.key);
    if (spoken !== undefined && (isSecret({ ...spoken, subject: null, snippet: "" }, say) || (bareDigits(say) && !numberByName(question, say, `${spoken.subject ?? ""}\n${from.full.snippet}\n${from.full.text}`)))) return { say: questionSays.secret, key: from.key };
    return { say, key: from.key };
  }

  async function whose(who: string, signal: AbortSignal): Promise<{ key: string } | { say: string }> {
    if (!(await box.accounts()).some((one) => one.ready)) return { say: questionSays.nobody };
    if (!options.jarvisThere()) return { say: questionSays.jarvis };
    const question = `Which email is from ${who}?`;
    const searched = await options.ask<"search">({ kind: "search", today: today(), question }, signal);
    signal.throwIfAborted();
    if ("failed" in searched) return { say: failedSay(searched.failed) };
    const found = await find(searched.answer, signal);
    const { mail, missed } = await wholes(found.heads, signal);
    const nobody = async () => ({ say: await notFound(questionSays.nobodyThere, [...missed, ...found.missed]) });
    if (mail.length === 0) return nobody();
    const got = await options.ask<"answer">({ kind: "answer", today: today(), question, mail: mail.map((one) => one.full) }, signal);
    signal.throwIfAborted();
    if ("failed" in got) return { say: failedSay(got.failed) };
    const from = got.answer.n === null ? undefined : mail[got.answer.n - 1];
    return from === undefined ? nobody() : { key: from.key };
  }

  return {
    find,
    whose,
    async ask(question) {
      const signal = AbortSignal.timeout(options.ms ?? questionMs);
      try {
        return await answer(question, signal);
      } catch (error) {
        return { say: signal.aborted ? questionSays.slow : error instanceof EmailBoxProblem ? questionSays.google : questionSays.jarvis, key: null };
      }
    },
  };
}
