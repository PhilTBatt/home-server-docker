import { cutWhole, lineBreaks, unseenCharacters } from "../../unseen.js";
import { emailKinds, emailVerdicts, mostAnswerMail, mostDetailBatch, mostLine, mostMailWords, mostPulled, mostQuestion, mostReplyWords, mostSay, mostSortBatch, mostWant, type Answered, type Detailed, type Drafted, type EmailAnswers, type EmailWork, type EmailWorkKind, type FullMail, type Pulled, type PulledWhat, type SearchWords, type Sorted, type SortMail } from "./types.js";

export const workIdPattern = /^[0-9a-f]{16}$/;
export const mostFrom = 80;
export const mostDomain = 100;
export const mostSubject = 200;
export const mostDate = 40;
export const mostSnippet = 500;
export const mostTitle = 80;
export const mostPlace = 120;
export const mostSearchWords = 6;
export const mostSearchWord = 40;

const knownSites = new Set(["gov.uk", "booking.com", "hotels.com", "lastminute.com", "amazon.co.uk", "amazon.com"]);
const fileName = /\.(?:pdf|docx?|xlsx?|csv|txt|png|jpe?g|js)$/i;
const site = /(?:[\p{L}\p{N}_-]+\.)+\p{L}[\p{L}\p{N}-]+(?=(\/|:\d|@|\?\S)?)/gu;
const scheme = /:\/\/|\b(?:https?|hxxps?|mailto|javascript):/i;
const mailAddress = /[^\s@]@[^\s@]/;
const numberedSite = /(?:^|[^\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.])/;
const spelledDot = /(?:\bdot\b|[[(]\s*(?:dot|\.)\s*[\])])\s*(?:com|co|uk|net|org|info|io|me|xyz|online|shop|site|link|top)\b/i;
const longNumber = /(?:\p{Nd}[\s().+\-\u2010-\u2015]*){9,}/u;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const amountPattern = /^[£€$]\d{1,3}(?:,?\d{3}){0,2}(?:\.\d{2})?$/;
const codePattern = /^[A-Za-z0-9](?:[A-Za-z0-9 -]{0,38}[A-Za-z0-9])?$/;
const searchWord = /^[\p{L}\p{N}][\p{L}\p{N} '&-]*$/u;
const blank = /\[[^\]\n]{1,40}\]/;
const pulledWhats: readonly PulledWhat[] = ["date", "booking", "bill", "code"];

export type AskedWork<K extends EmailWorkKind> = Omit<Extract<EmailWork, { kind: K }>, "work">;
export type AnyWork = { [K in EmailWorkKind]: AskedWork<K> }[EmailWorkKind];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysAre(value: unknown, keys: string): value is Record<string, unknown> {
  return isObject(value) && Object.keys(value).sort().join(",") === keys;
}

function flat(text: string): string {
  return text.replace(lineBreaks, " ").replace(unseenCharacters, "").replace(/\s+/g, " ").trim();
}

function asRead(text: string): string {
  return text.normalize("NFKC").replace(/[\u3002\uff61]/g, ".");
}

function isPlace(word: string): boolean {
  if (scheme.test(word) || mailAddress.test(word) || numberedSite.test(word)) return true;
  for (const found of word.matchAll(site)) if (found[1] !== undefined || !(knownSites.has(found[0].toLowerCase()) || fileName.test(found[0]))) return true;
  return false;
}

export function placesIn(text: string): string[] {
  const read = asRead(text);
  const words = read.split(/\s+/).filter(isPlace);
  const spelled = spelledDot.exec(read);
  return [...words, ...(spelled === null ? [] : [spelled[0]])].map((word) => word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}/]+$/gu, ""));
}

export function tidyLine(text: unknown, most: number): string | null {
  if (typeof text !== "string" || text.length > most * 4) return null;
  const line = flat(text);
  if (line === "" || [...line].length > most || placesIn(line).length > 0 || longNumber.test(asRead(line))) return null;
  return line;
}

export function tidyBlock(text: unknown, most: number): string | null {
  if (typeof text !== "string" || text.length > most * 4) return null;
  const block = text
    .replace(/\r\n?|[\u0085\u2028\u2029]/g, "\n")
    .split("\n")
    .map(flat)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return block === "" || [...block].length > most ? null : block;
}

export function realDay(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const at = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value ? value : null;
}

export function nearDay(value: unknown, today: string): string | null {
  const day = realDay(value);
  const year = Number(today.slice(0, 4));
  return day !== null && day >= `${year - 2}${today.slice(4)}` && day <= `${year + 2}${today.slice(4)}` ? day : null;
}

function maybe<T>(value: unknown, read: (value: unknown) => T | null): T | null | undefined {
  return value === null ? null : (read(value) ?? undefined);
}

function matching(value: unknown, pattern: RegExp, most: number): string | null {
  return typeof value === "string" && value.length <= most && pattern.test(value) ? value : null;
}

function eachOnce<T extends { n: number }>(value: unknown, mail: readonly { n: number }[], read: (one: unknown) => T | null): T[] | null {
  if (!keysAre(value, "mail") || !Array.isArray(value.mail) || value.mail.length !== mail.length) return null;
  const found = new Map<number, T>();
  for (const one of value.mail as unknown[]) {
    const item = read(one);
    if (item === null) return null;
    found.set(item.n, item);
  }
  const all = mail.map(({ n }) => found.get(n));
  return all.every((one) => one !== undefined) ? (all as T[]) : null;
}

function sortedOf(value: Record<string, unknown>): Sorted | null {
  const verdict = emailVerdicts.find((one) => one === value.verdict);
  const kind = emailKinds.find((one) => one === value.kind);
  return typeof value.n === "number" && verdict !== undefined && kind !== undefined ? { n: value.n, verdict, kind } : null;
}

function readSorted(value: unknown): Sorted | null {
  return keysAre(value, "kind,n,verdict") ? sortedOf(value) : null;
}

function readDetailed(value: unknown, today: string): Detailed | null {
  if (!keysAre(value, "doBy,kind,line,n,verdict,waiting") || typeof value.waiting !== "boolean") return null;
  const sorted = sortedOf(value);
  const line = tidyLine(value.line, mostLine);
  const doBy = maybe(value.doBy, realDay);
  return sorted === null || line === null || doBy === undefined ? null : { ...sorted, line, doBy: nearDay(doBy, today), waiting: value.waiting };
}

function searchText(value: unknown): string | null {
  return typeof value === "string" ? matching(flat(value), searchWord, mostSearchWord) : null;
}

function senderText(value: unknown): string | null {
  return typeof value === "string" ? searchText(value.replace(/[\u2018\u2019]/g, "'").replace(/\.(?:com|co\.uk|org\.uk|org|net|io|uk)$/i, "").replace(/\./g, " ")) : null;
}

function readSearch(value: unknown, today: string): SearchWords | null {
  if (!keysAre(value, "from,since,words") || !Array.isArray(value.words) || value.words.length > mostSearchWords) return null;
  const words = (value.words as unknown[]).map(searchText);
  const from = maybe(value.from, senderText) ?? (words.length > 0 ? null : undefined);
  const since = maybe(value.since, (one) => nearDay(one, today));
  if (words.includes(null) || from === undefined || since === undefined || (words.length === 0 && from === null)) return null;
  return { words: words as string[], from, since };
}

function readAnswered(value: unknown, mail: readonly FullMail[]): Answered | null {
  if (!keysAre(value, "n,say")) return null;
  if (value.n === null && value.say === null) return { n: null, say: null };
  const say = tidyLine(value.say, mostSay);
  const from = mail.find((one) => one.n === value.n);
  return say === null || from === undefined ? null : { n: from.n, say };
}

function readDrafted(value: unknown, want: string): Drafted | null {
  if (!keysAre(value, "text")) return null;
  const text = tidyBlock(value.text, mostReplyWords);
  const his = placesIn(want);
  return text === null || blank.test(text) || placesIn(text).some((one) => !his.includes(one)) ? null : { text };
}

function readPulled(value: unknown, today: string): Pulled | "far" | null {
  if (!keysAre(value, "amount,code,date,place,time,title,until,what")) return null;
  const what = pulledWhats.find((one) => one === value.what);
  const title = tidyLine(value.title, mostTitle);
  const date = maybe(value.date, realDay);
  const time = maybe(value.time, (one) => matching(one, timePattern, 5));
  const until = maybe(value.until, (one) => matching(one, timePattern, 5) ?? realDay(one));
  const place = maybe(value.place, (one) => tidyLine(one, mostPlace));
  const amount = maybe(value.amount, (one) => matching(one, amountPattern, 14));
  const code = maybe(value.code, (one) => matching(one, codePattern, 40));
  if (what === undefined || title === null || date === undefined || time === undefined || until === undefined || place === undefined || amount === undefined || code === undefined) return null;
  if ((what === "date" && date === null) || (what === "code" && code === null) || (date === null && (time !== null || until !== null))) return null;
  if (until !== null && (until.includes(":") ? time === null : until < (date as string))) return null;
  if ([date, until].some((day) => day !== null && !day.includes(":") && nearDay(day, today) === null)) return "far";
  return { what, title, date, time, until, place, amount, code };
}

export function readAnswer<K extends EmailWorkKind>(kind: K, value: unknown, asked: AnyWork): EmailAnswers[K] | null {
  const read = (): EmailAnswers[EmailWorkKind] | null => {
    if (asked.kind !== kind) return null;
    if (asked.kind === "sort") {
      const mail = eachOnce(value, asked.mail, readSorted);
      return mail === null ? null : { mail };
    }
    if (asked.kind === "detail") {
      const mail = eachOnce(value, asked.mail, (one) => readDetailed(one, asked.today));
      return mail === null ? null : { mail };
    }
    if (asked.kind === "search") return readSearch(value, asked.today);
    if (asked.kind === "answer") return readAnswered(value, asked.mail);
    if (asked.kind === "reply") return readDrafted(value, asked.want);
    if (!keysAre(value, "items") || !Array.isArray(value.items) || value.items.length > mostPulled) return null;
    const items = (value.items as unknown[]).map((one) => readPulled(one, asked.today));
    return items.includes(null) ? null : { items: items.filter((one): one is Pulled => one !== null && one !== "far") };
  };
  return read() as EmailAnswers[K] | null;
}

function cut(value: unknown, most: number): string {
  return typeof value === "string" ? cutWhole(flat(value.slice(0, most * 8)), most).trimEnd() : "";
}

function cutBlock(value: unknown, most: number): string {
  const text = typeof value === "string" ? value.slice(0, most * 2) : "";
  return cutWhole(tidyBlock(text, most * 2) ?? "", most).trimEnd();
}

function sortMail(mail: SortMail): SortMail {
  return { n: mail.n, from: cut(mail.from, mostFrom), domain: mail.domain === null ? null : cut(mail.domain, mostDomain), checked: mail.checked === true, subject: cut(mail.subject, mostSubject), date: cut(mail.date, mostDate), list: mail.list === true, snippet: cut(mail.snippet, mostSnippet) };
}

function fullMail(mail: FullMail): FullMail {
  return { ...sortMail(mail), text: cutBlock(mail.text, mostMailWords) };
}

function numbered(mail: readonly { n: number }[], most: number): boolean {
  return mail.length > 0 && mail.length <= most && mail.every(({ n }) => Number.isInteger(n) && n >= 0 && n <= 9999) && new Set(mail.map(({ n }) => n)).size === mail.length;
}

export function tidyWork(asked: AnyWork, today: string): AnyWork | null {
  const day = realDay(asked.today) ?? today;
  if (asked.kind === "sort") return numbered(asked.mail, mostSortBatch) ? { kind: "sort", today: day, mail: asked.mail.map(sortMail) } : null;
  if (asked.kind === "detail") return numbered(asked.mail, mostDetailBatch) ? { kind: "detail", today: day, mail: asked.mail.map(fullMail) } : null;
  if (asked.kind === "pull") return numbered([asked.mail], 1) ? { kind: "pull", today: day, mail: fullMail(asked.mail) } : null;
  if (asked.kind === "reply") {
    const want = cutBlock(asked.want, mostWant);
    return want !== "" && numbered([asked.mail], 1) ? { kind: "reply", today: day, want, mail: fullMail(asked.mail) } : null;
  }
  const question = cut(asked.question, mostQuestion);
  if (question === "") return null;
  if (asked.kind === "search") return { kind: "search", today: day, question };
  return numbered(asked.mail, mostAnswerMail) ? { kind: "answer", today: day, question, mail: asked.mail.map(fullMail) } : null;
}
