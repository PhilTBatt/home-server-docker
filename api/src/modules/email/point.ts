import { cutWhole } from "../../unseen.js";
import { londonDay } from "../google/calendar.js";
import { plainLetters } from "./letters.js";
import { stuckIn } from "./stuck.js";
import type { EmailBox } from "./types.js";

export type Point = { words: string; score: number; dated: boolean };

export const mostPointWords = 400;
export const enoughPoint = 35;
export const enoughUndated = 55;
const mostOnePiece = 180;
const mostTogether = 3;
const enoughBeside = 25;
export const farthestPointDays = 120;
const justPastDays = 14;
const mostRead = 20_000;
const mostPieces = 400;
const dayMs = 86_400_000;

const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const month = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const dayFirst = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of|-)? ?${month}\\b\\.?,?(?:[ -](20\\d\\d))?`, "g");
const monthFirst = new RegExp(`\\b${month}\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)(?:,? (20\\d\\d))?`, "g");
const slashed = /\b(\d{1,2})[/.](\d{1,2})[/.](20\d\d|\d\d)\b/g;
const written = /\b(20\d\d)-(\d\d)-(\d\d)\b/g;
const small = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const count = `(\\d{1,2}|${small.join("|")}|fourteen|twenty-?one|twenty-?eight|thirty)`;
const span = `${count} (?:working |calendar |full )?(hour|day|week|month|year)s?\\b`;
const within = new RegExp(`\\b(?:within|in|have|next|no later than|up to|length|lasts?|(?:valid|good|open|held?|holds?|holding|keep|keeps|kept|free|trial) (?:it |them |this |that |these )?(?:only )?for) (?:the next |only |a |just )?${span}`, "g");
const from = new RegExp(`\\b${span} (?:from|of|after) (?:the |today|this|that|when|your|you|it|we|receiv|travel|deliver|issue)`, "g");
const shortSlashed = /\b(?:by|before|until|till|on|from|(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?) (?:the )?(\d{1,2})\/(\d{1,2})\b(?![/\d])/g;
const dated = /\b(?:mon|tue(?:s)?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)? (?:the )?(\d{1,2})(?:st|nd|rd|th)?\b(?! ?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|:|\.\d|am\b|pm\b))/g;
const named = /\b(?:by|before|until|on|this|next) (?:this |next |end of )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/g;

const asDay = (year: number, monthAt: number, day: number): string | null => {
  const made = new Date(Date.UTC(year, monthAt, day, 12));
  return made.getUTCMonth() === monthAt && made.getUTCDate() === day ? made.toISOString().slice(0, 10) : null;
};

const daysOn = (day: string, days: number) => new Date(Date.parse(`${day}T12:00:00Z`) + days * dayMs).toISOString().slice(0, 10);

function numberOf(text: string): number {
  const at = small.indexOf(text);
  if (at >= 0) return at + 1;
  return text === "fourteen" ? 14 : text === "thirty" ? 30 : /^twenty/.test(text) ? (text.endsWith("one") ? 21 : 28) : Number(text);
}

function after(day: string, many: number, unit: string): string {
  if (unit === "hour") return daysOn(day, Math.ceil(many / 24));
  if (unit === "day" || unit === "week") return daysOn(day, unit === "week" ? many * 7 : many);
  const months = Number(day.slice(5, 7)) - 1 + (unit === "year" ? many * 12 : many);
  const year = Number(day.slice(0, 4)) + Math.floor(months / 12);
  const last = new Date(Date.UTC(year, (months % 12) + 1, 0, 12)).getUTCDate();
  return new Date(Date.UTC(year, months % 12, Math.min(last, Number(day.slice(8, 10))), 12)).toISOString().slice(0, 10);
}

function nextOne(sent: string, monthAt: number, day: number): string | null {
  const year = Number(sent.slice(0, 4));
  const same = asDay(year, monthAt, day);
  if (same === null) return asDay(year + 1, monthAt, day);
  return same >= daysOn(sent, -60) ? same : asDay(year + 1, monthAt, day);
}

export function daysIn(text: string, sent: string): string[] {
  const found: (string | null)[] = [];
  for (const [, day, name, year] of text.matchAll(dayFirst)) found.push(year === undefined ? nextOne(sent, months.indexOf(name.slice(0, 3)), Number(day)) : asDay(Number(year), months.indexOf(name.slice(0, 3)), Number(day)));
  for (const [, name, day, year] of text.matchAll(monthFirst)) found.push(year === undefined ? nextOne(sent, months.indexOf(name.slice(0, 3)), Number(day)) : asDay(Number(year), months.indexOf(name.slice(0, 3)), Number(day)));
  for (const [, day, monthAt, year] of text.matchAll(slashed)) found.push(asDay(Number(year.length === 2 ? `20${year}` : year), Number(monthAt) - 1, Number(day)));
  for (const [, year, monthAt, day] of text.matchAll(written)) found.push(asDay(Number(year), Number(monthAt) - 1, Number(day)));
  for (const [, day, monthAt] of text.matchAll(shortSlashed)) if (Number(monthAt) >= 1 && Number(monthAt) <= 12) found.push(nextOne(sent, Number(monthAt) - 1, Number(day)));
  for (const pattern of [within, from]) for (const [, many, unit] of text.matchAll(pattern)) found.push(after(sent, numberOf(many), unit));
  for (const [, day] of text.matchAll(dated)) {
    const [here, later] = [0, 1].map((more) => asDay(Number(sent.slice(0, 4)), Number(sent.slice(5, 7)) - 1 + more, Number(day)) ?? (Number(sent.slice(5, 7)) + more > 12 ? asDay(Number(sent.slice(0, 4)) + 1, 0, Number(day)) : null));
    found.push(here !== null && here >= sent ? here : later);
  }
  for (const [, name] of text.matchAll(named)) found.push(daysOn(sent, (weekdays.indexOf(name) - new Date(`${sent}T12:00:00Z`).getUTCDay() + 7) % 7));
  if (/\bend of (?:the |this )?month\b/.test(text)) found.push(daysOn(`${sent.slice(0, 7)}-28`, 3));
  if (/\btomorrow\b/.test(text)) found.push(daysOn(sent, 1));
  if (/\b(?:today|tonight)\b/.test(text)) found.push(sent);
  return [...new Set(found.flatMap((one) => (one === null ? [] : [one])))];
}

const loses = /\b(?:(?:will|would|may|could|must|shall|can|to|or) (?:then |also |automatically |have to |need to )?(?:be |get )?(?:cancel\w*|clos\w*|remov\w*|delet\w*|return\w*|charg\w*|lost|lose|releas\w*|suspend\w*|expir\w*|lapse\w*|end|resold|re-?let|withdraw\w*|forfeit\w*|stop\w*|double\w*|go up|increase\w*|rise|renew\w*|offered to|given to|pass(?:ed)? (?:on|to)|written off|thrown away|destroyed)|expires?|expiring|lapses?|runs? out|run out|last (?:day|date|chance) (?:to|for)|no longer (?:be )?(?:valid|available|able|hold|held)|unless (?:you|we|i|it|there)|after (?:that|this|then)(?: date| day)?\b|if (?:nobody|no ?one|nothing|no \w+ (?:is|has|was))|then (?:\u00a3|gbp)|not (?:be )?renewed|stops? (?:working|resolving)|without (?:one|it|this|that|your|a reply|an answer|hearing)|(?:we|i)(?:'ll| will) (?:have to |need to )?(?:skip|cancel|pause|remove|close|assume|treat|release|give|let|offer|charge|take|stop)|(?:goes?|sent|returns?) (?:back )?to (?:the |its )?(?:sender|depot|\w+'s)|(?:isn'?t|not|is not) automatic\w*|(?:wouldn'?t|didn'?t|won'?t) (?:take|accept|go through|work)|if (?:you|we) (?:don'?t|do not|haven'?t|have not|can'?t|cannot|hear nothing|miss)|if (?:we|i) (?:don'?t|do not|haven'?t|have not) hear|or (?:it|they|we|i|the \w+) (?:will|goes?|has to|have to|won'?t|can'?t)|otherwise|penalt\w*|late fee|(?:held|hold(?:ing)?|kept|keep(?:ing)?|reserved?|saved?|only valid|valid) (?:it |this |them |your \w+ |the \w+ )?(?:for you )?(?:until|till|for \d+ days)|deadline|overdue|outstanding|unpaid|(?:didn'?t|did not|couldn'?t|could not|failed to) (?:go through|take|collect|deliver)|declined|(?:has|have) (?:been )?(?:failed|declined|bounced|expired|moved to|changed to|been (?:postponed|cancelled|rescheduled|moved|recalled|cancelled))|is (?:now )?(?:postponed|cancelled|rescheduled)|automatic(?:ally)? renew\w*|renews? automatically|taken (?:automatically|in one)|at no cost to you|not (?:yet )?(?:been )?(?:paid|signed|returned|received|completed?|registered|claimed|collected|confirmed))\b/;
const asks = /\b(?:please (?!note|do not|don'?t|visit|click here|see|enjoy|recycle|add|consider)\w+|(?:you|you'?ll|you will|you'?d|we|i|we'?ll)(?: still| also| now| only|'?ll)? (?:need|must|have|has|need you|ask you|require you) to|need(?:s|ed)? (?:you|your|to (?:be|know|hear|reply|have))|need (?:it|this|them|these|yours?|one)(?: back)? (?:by|before)|(?:let|tell) (?:me|us) know|get back to (?:me|us)|(?:reply|respond|ring|call|email|text|write|contact|tell|answer) (?:to )?(?:me|us|by|before|with|yes|no)|(?:sign|return|complete|confirm|claim|collect|accept|book|pay|renew|submit|send|give|choose|update|check|approve|cancel|request|fill in|apply|rebook|register|log ?in|sign in)\b.{0,60}\b(?:by|before|until|no later than|within|on or before|in time|to (?:keep|avoid|stop|hold|get|receive|claim))|can you|could you|would you|are you (?:able|still|coming|around|free)|do you (?:want|still|know|need|have)|any (?:chance|news|joy|thoughts)|(?:still )?(?:waiting|not heard|haven'?t heard|no reply)|(?:by|before|until|till|no later than|on or before) (?:\d+|noon|midnight|\w+day|the end|close|\w+ \d+))(?:st|nd|rd|th|am|pm)?\b/;
const his = /\b(?:your?|yours|you'?re|you'?ve|you'?ll|you'?d|let (?:me|us) know|tell (?:me|us)|get back to (?:me|us))\b/;
const sells = /\b(?:\d{1,3} ?% (?:off|discount|extra)|% off|sale|sales|offers? (?:end|ends|expire|expires|valid|available|must)|this offer|(?:our|the|with|use|enter) (?:code|offer|promo\w*)|discount\w*|voucher code|promo code|deals?|shop|order (?:by|before)|last orders?|in time for christmas|christmas (?:delivery|orders?|cut-?off|posting)|(?:delivery|dispatch) (?:by|before|cut-?off)|free (?:delivery|shipping|returns?|gift|trial|month|entry|drink|coffee|spins?)|save (?:up to|\u00a3|\d)|half price|prize|giveaway|competition|win |tickets? (?:on sale|from)|early bird|pre-?order|while stocks last|limited (?:time|edition|stock)|book (?:now|by|before|your (?:table|place|spot|tickets?))|new customers?|terms (?:and conditions )?apply|t&cs?|18\+|subscribe|follow us|refer a friend|points? (?:expire|worth)|double points|membership from|from \u00a3\d|only \u00a3\d|now \u00a3\d)\b|\u00a3\d+(?:\.\d\d)? off\b(?! (?:what you|(?:your|the|[a-z]{1,20}'s) (?:[a-z]+ ){0,3}(?:bills?|balance|account|rent|payments?|premium|invoice|fine))\b)/;
const open = /\b(?:safety recall|outstanding recall|product recall|(?:stop|don'?t|do not) (?:using|use) (?:it|this|them|yours)\b|(?:still|not yet been) (?:un)?claimed|still (?:outstanding|unpaid|holding|waiting for)|remains (?:unpaid|outstanding|open)|final notice|have(?:n'?t| not) heard from you|has not been completed|(?:owed|owe) (?:to )?you|no (?:bank )?(?:account|details) to (?:pay|send)|(?:balance|money|refund|credit) (?:sent|paid|returned|back) to you|to have the (?:balance|money|refund))\b/;
const hours = /\b(?:(?:we|we're|we are|we'll|branch|office|shop|store|practice|reception|surgery|team|desk|phones?|lines?|library|centre|support|collections?|post) .{0,40}\b(?:open|closed?|closes|closing|shut|shuts|back|reopens?|resumes?|away)\b|opening (?:hours|times)|out of office)/;
const heavy = /(?:\u00a3|\bgbp ?)\d|\b(?:refund\w*|compensation|delay repay|(?:your|the) money|money back|overheat\w*|(?:your|the) (?:balance|booking|account|order|deposit|policy|tenancy|appointment|place|card|payment|direct debit|ticket|parcel|claim|contract|membership|subscription|mot|tax|table|item|licen[cs]e|domain|lease|rent|photos|files|data|space|referral|application|invoice|quote|job|proof|form)|direct debit|gift card|penalt\w*|matur(?:es|ity)|court|recall\w*|arrears|cancel\w* (?:your|the|and)|we(?:'ll| will) (?:charge|take|cancel|close|delete|return)|passport|engineer|contractor|electrician|landlord|meter reading|leave)\b/;

function pieces(text: string): string[] {
  const kept: string[] = [];
  for (const line of text.slice(0, mostRead).split("\n")) {
    for (const piece of line.replace(/\b(?:[ap])\.m\./gi, (one) => one.replace(/\./g, "")).split(/(?<=[.!?])\s+(?=[\p{Lu}\d"'\u00a3(])/u)) {
      const one = piece.replace(/\s+/g, " ").trim();
      if (one.length >= 12) kept.push(one);
      if (kept.length >= mostPieces) return kept;
    }
  }
  return kept;
}

type Scored = { dated: boolean; score: number };

export function scoreOf(piece: string, before: string, sent: string, today: string): Scored {
  const words = plainLetters(piece).slice(0, 600);
  const around = `${plainLetters(before).slice(-200)} ${words}`;
  const days = daysIn(words, sent);
  const dated = days.some((one) => one >= today && one <= daysOn(today, farthestPointDays));
  if (days.length > 0 && !dated && days.every((one) => one < daysOn(today, -justPastDays))) return { dated: false, score: 0 };
  const [lost, asked, selling, weighty] = [loses.test(words), asks.test(words), sells.test(words), heavy.test(around)];
  const stuck = stuckIn(words);
  const score = (dated ? 35 : 0) + (stuck !== null ? 50 : open.test(words) ? 35 : 0) + (lost ? 25 : 0) + (asked ? 15 : 0) + (his.test(around) ? 8 : 0) + (weighty ? 17 : 0) - (selling ? (weighty && lost ? 20 : 45) : 0) - (stuck === null && hours.test(words) ? 45 : 0);
  return { dated, score: Math.max(0, score) };
}

export function pointOf(text: string, sentAt: number, now: number): Point | null {
  const [sent, today] = [londonDay(new Date(sentAt)), londonDay(new Date(now))];
  const all = pieces(text);
  const scored = all.map((piece, at) => ({ at, piece, ...scoreOf(piece, all[at - 1] ?? "", sent, today) }));
  const found = scored.filter((one) => one.score >= (one.dated ? enoughPoint : enoughUndated)).sort((a, b) => b.score - a.score || a.at - b.at);
  if (found.length === 0) return null;
  const [best] = found;
  const beside = scored.filter((one) => one !== best && one.score >= enoughBeside).sort((a, b) => Number(b.dated) - Number(a.dated) || b.score - a.score || Math.abs(a.at - best.at) - Math.abs(b.at - best.at));
  const kept = [best, ...beside.slice(0, mostTogether - 1)].sort((a, b) => a.at - b.at);
  if (kept.length < mostTogether && best.piece.length < 90 && best.at > 0 && !kept.some((one) => one.at === best.at - 1)) kept.splice(kept.indexOf(best), 0, scored[best.at - 1]);
  const each = Math.min(mostOnePiece, Math.floor(mostPointWords / kept.length) - 5);
  return { words: cutWhole(kept.map((one) => cutWhole(one.piece, kept.length === 1 ? mostOnePiece : Math.max(each, one === best ? 150 : 0))).join(" ... "), mostPointWords), score: Math.min(100, best.score), dated: best.dated };
}

export const scanBackMs = 45 * dayMs;
export const mostScanned = 3_000;
export const mostOlderScanned = 600;
export const aheadDays = 63;

const openWords = ["safety recall", "not yet been claimed", "still unclaimed", "still outstanding", "remains unpaid", "final notice", "haven't heard from you", "have not heard from you", "still holding", "still waiting for your", "has not been completed", "outstanding recall", "waiting for your reply", "no longer be able to", "product recall", "stop using it", "do not use it", "don't use it", "we owe you", "owed to you", "to pay this into", "in credit", "come back to us", "came back to us", "returned to us", "right address", "correct address", "current address", "address we hold", "card expires", "card has expired", "about to expire"];
const yearWords = ["12 months", "twelve months", "for a year", "one year", "1 year"];

export function aheadQueries(from: number, now: number): string[] {
  const today = londonDay(new Date(now));
  const queries: string[] = [];
  for (let start = 0; start < aheadDays; start += 7) {
    const forms: string[] = [];
    for (let i = start; i < start + 7; i += 1) {
      const [year, monthAt, day] = daysOn(today, i).split("-").map(Number);
      const long = new Date(Date.UTC(year, monthAt - 1, day)).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
      const ending = day % 10 === 1 && day !== 11 ? "st" : day % 10 === 2 && day !== 12 ? "nd" : day % 10 === 3 && day !== 13 ? "rd" : "th";
      for (const form of new Set([`${day} ${long}`, `${day}${ending} ${long}`, `${long} ${day}`, `${day} ${long.slice(0, 3)}`, `${String(day).padStart(2, "0")}/${String(monthAt).padStart(2, "0")}/${year}`, `${String(day).padStart(2, "0")}/${String(monthAt).padStart(2, "0")}/${String(year).slice(2)}`])) forms.push(`"${form}"`);
    }
    queries.push(`{${forms.join(" ")}} after:${Math.floor(from / 1000)} before:${Math.floor((now - scanBackMs) / 1000)} -in:sent -in:drafts`);
  }
  queries.push(`{${yearWords.map((one) => `"${one}"`).join(" ")}} after:${Math.floor((now - 372 * dayMs) / 1000)} before:${Math.floor((now - 300 * dayMs) / 1000)} -in:sent -in:drafts`);
  queries.push(`{${openWords.map((one) => `"${one}"`).join(" ")}} is:unread after:${Math.floor(from / 1000)} before:${Math.floor((now - scanBackMs) / 1000)} -in:sent -in:drafts`);
  return queries;
}

export async function aheadIds(box: Pick<EmailBox, "ids">, account: "a" | "b", from: number, now: number, signal: AbortSignal): Promise<string[]> {
  const found = new Set<string>();
  for (const q of aheadQueries(from, now)) for (const { id } of await box.ids(account, { q, most: mostOlderScanned }, signal)) found.add(id);
  return [...found].slice(0, mostOlderScanned);
}
