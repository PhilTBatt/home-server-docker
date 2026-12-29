import { addDays, cleanText } from "../google/calendar.js";

export const deliveryStatuses = ["dispatched", "dated", "out", "delivered"] as const;
export type DeliveryStatus = (typeof deliveryStatuses)[number];
export type DeliveryNote = { status: DeliveryStatus; shop: string | null; ref: string | null; item: string | null; day: string | null; lastDay: string | null };

export const subjectMost = 200;
export const shopMost = 30;
export const itemMost = 60;
export const refShown = 4;
export const daysBackMost = 30;
export const daysAheadMost = 90;
export const rangeDaysMost = 14;

const replyPrefix = /^\s*(re|fw|fwd|aw|sv|wg)\s*(\[\d+\])?\s*:/i;
const bounce = /\b(undeliver(ed|able)|delivery status notification|delivery (has )?failed|delivery failure|not (yet )?(been )?delivered|(was|were) ?n['o]?t (yet )?delivered|(has|have|had) ?n['o]?t (yet )?been delivered|could ?n['o]?t be delivered|failure notice|returned mail|mail delivery (system|subsystem)|message (was )?not delivered|postmaster|mailer-daemon|read receipt)\b/;
const scam = /\b(confirm (your )?(address|details|delivery)|update (your )?(address|details|payment)|pay(ment|able)?|fee|fees|customs|duty|charges?|action (is )?required|verify|suspended|unable to deliver|could ?n['o]?t deliver|failed (delivery|to deliver)|delivery attempt|attempted delivery|missed (your )?(delivery|parcel)|we missed you|reschedul\w*|re-?deliver\w*|held at|on hold|awaiting payment|click|claim|urgent|final notice|expired?)\b/;
const returns = /\b(returns?|returned|refunds?|refunded)\b/;
const marketing = /\b(free (delivery|shipping|returns)|order (by|before)|last (order|posting|delivery|shipping) (dates?|days?)|\d+ ?% off|sale|discounts?|offers?|deals?|vouchers?|promo|coupons?|newsletter|unsubscribe|inbox|webinar|black friday|cyber monday|shop now|new in|back in stock|restock\w*|price drop|gift guide|subscribe\w*|next[- ]day delivery|same[- ]day delivery|delivery pass|unlimited delivery|delivered to your door|get it (delivered )?by)\b/;
const confirmation = /\b(confirmation|confirmed|receipt|invoice|thank(s| you) for (your )?(order|shopping|purchase)|order received|we('ve| have) (got|received) your order)\b/;
const context = /\b(orders?|parcels?|packages?|items?|deliver(y|ies)|shipments?|purchases?|consignments?|goods|boxes|driver|courier)\b/;
const futureDelivered = /\b(will be|to be|being|get it|get them|gets|getting|be|should be|are being)\s+delivered\b/g;
const deliveredWords = [/\b(has|have|was|were|been|is|now|successfully|just)\s+(been\s+)?delivered\b/, /^\W*delivered\b/, /\b(parcel|package|order|item|items|shipment|delivery)\s+delivered\b/, /\bdelivery (is |was |now )?complete(d)?\b/, /\b(parcel|package|order|delivery|shipment) has (now )?arrived\b/];
const outWords = [/\bout for delivery\b/, /\bwith (the |our |your )?(driver|courier)\b/, /\bon (the |its |our )?(delivery )?van\b/, /\b(arriving|arrives|coming|due|delivery|deliverlater|delivering)\s+today\b/, /\btoday'?s delivery\b/, /\bdriver is (on (the|their|his|her) way|nearby|close)\b/, /\b(\d{1,2}|few) stops? away\b/];
const dispatchedStrong = /\b(dispatched|despatched|shipped|(shipping|dispatch|despatch|shipment) confirmation)\b/;
const dispatchedWeak = /\b(on (its|their|the) way|in transit|has left (our|the) (warehouse|depot)|(has |have )?been (posted|sent)|was (posted|sent)|handed (over )?to|picked up by|collected by)\b/;
const datedWords = /\b(arriving|arrives|arrive|expected|estimated|delivery (date|day|on|due|window|slot)|deliverlater|delivering|due|scheduled|eta|coming|will arrive)\b/;

const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const monthWord = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const ordinal = "(?:st|nd|rd|th)?";

const shopName = "([\\p{Lu}\\p{N}][\\p{L}\\p{N}'.+-]*(?:[ ](?:&|[\\p{Lu}\\p{N}][\\p{L}\\p{N}'.+-]*)){0,3})";
const shopRules = [new RegExp(`\\b[Yy]our\\s+${shopName}\\s+(?:order|parcel|package|delivery|purchase|shipment|driver|courier)\\b`, "u"), new RegExp(`\\bfrom\\s+${shopName}`, "u"), new RegExp(`^${shopName}\\s*(?:[:|\\u2013\\u2014]|-\\s)`, "u"), new RegExp(`${shopName}\\s+order\\b`, "u")];
const shopStops = new Set(["your", "our", "the", "a", "an", "my", "order", "orders", "parcel", "parcels", "package", "delivery", "deliveries", "dispatched", "despatched", "shipped", "delivered", "out", "update", "updates", "good", "great", "news", "hi", "hello", "hooray", "yay", "today", "tomorrow", "christmas", "xmas", "recent", "new", "latest", "online", "gift", "next", "first", "click", "collect", "tracking", "track", "shipping", "shipment", "status", "arriving", "arrives", "expected", "estimated", "important", "reminder", "thanks", "thank", "we", "it", "its", "it's", "item", "items", "on", "in", "is", "has", "your", "us", "me", "you", "info", "notice", "alert", "ref", "no", "number", "and", "or", "for", "of", "to", ...weekdays, ...months, "january", "february", "march", "april", "june", "july", "august", "september", "sept", "october", "november", "december"]);
const refRules = [/\border\s*(?:no\.?|number|num\.?|ref(?:erence)?|id)?\s*[:#]?\s*#?\s*([A-Z0-9][A-Z0-9-]{3,39})\b/i, /#\s?([A-Z0-9][A-Z0-9-]{3,39})\b/i, /\b(?:ref(?:erence)?|tracking(?: number| no\.?)?)\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{3,39})\b/i];

function quoted(text: string): { item: string | null; rest: string } {
  const rules = [/\u201c(.{1,120}?)\u201d/u, /"(.{1,120}?)"/u, /\u2018(.{1,120}?)\u2019(?![\p{L}\p{N}])/u, /(?<![\p{L}\p{N}])'(.{1,120}?)'(?![\p{L}\p{N}])/u];
  for (const rule of rules) {
    const found = rule.exec(text);
    if (found === null) continue;
    const item = cleanText(found[1].replace(/(\.{3}|\u2026)\s*$/u, ""), itemMost);
    return { item, rest: `${text.slice(0, found.index)} \u2026 ${text.slice(found.index + found[0].length)}` };
  }
  return { item: null, rest: text };
}

export function statusOf(lower: string): DeliveryStatus | null {
  const later = lower.replace(futureDelivered, " deliverlater ");
  if (deliveredWords.some((rule) => rule.test(later))) return "delivered";
  if (outWords.some((rule) => rule.test(later))) return "out";
  if (dispatchedStrong.test(later)) return "dispatched";
  if (dispatchedWeak.test(later) && !confirmation.test(later)) return "dispatched";
  if (datedWords.test(later)) return "dated";
  return null;
}

function validDay(year: number, month: number, date: number): string | null {
  if (month < 1 || month > 12 || date < 1 || date > 31) return null;
  const at = new Date(Date.UTC(year, month - 1, date));
  if (at.getUTCMonth() !== month - 1) return null;
  return at.toISOString().slice(0, 10);
}

function yearFor(received: string, month: number, date: number, year: string | undefined): string | null {
  if (year !== undefined) return validDay(year.length === 2 ? 2000 + Number(year) : Number(year), month, date);
  const base = Number(received.slice(0, 4));
  const guess = validDay(base, month, date);
  if (guess === null) return validDay(base + 1, month, date);
  return guess < addDays(received, -60) ? validDay(base + 1, month, date) : guess;
}

function monthOf(word: string): number {
  return months.indexOf(word.slice(0, 3)) + 1;
}

export function daysIn(lower: string, received: string): { day: string | null; lastDay: string | null } {
  const found: { at: number; day: string }[] = [];
  const add = (at: number, day: string | null) => {
    if (day !== null && day >= addDays(received, -daysBackMost) && day <= addDays(received, daysAheadMost)) found.push({ at, day });
  };
  for (const match of lower.matchAll(new RegExp(`\\b(\\d{1,2})${ordinal}\\s*(?:-|\\u2013|to|and)\\s*(\\d{1,2})${ordinal}\\s+(?:of\\s+)?${monthWord}\\b`, "g"))) {
    add(match.index, yearFor(received, monthOf(match[3]), Number(match[1]), undefined));
    add(match.index + 1, yearFor(received, monthOf(match[3]), Number(match[2]), undefined));
  }
  for (const match of lower.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b/g)) add(match.index, validDay(Number(match[1]), Number(match[2]), Number(match[3])));
  for (const match of lower.matchAll(/(?<![\d/.])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d/])/g)) add(match.index, yearFor(received, Number(match[2]), Number(match[1]), match[3]));
  for (const match of lower.matchAll(/(?<![\d.])(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})(?![\d.])/g)) add(match.index, yearFor(received, Number(match[2]), Number(match[1]), match[3]));
  for (const match of lower.matchAll(new RegExp(`\\b(\\d{1,2})${ordinal}(?:\\s+of)?\\s+${monthWord}\\b\\.?(?:,?\\s+(20\\d\\d))?`, "g"))) add(match.index, yearFor(received, monthOf(match[2]), Number(match[1]), match[3]));
  for (const match of lower.matchAll(new RegExp(`\\b${monthWord}\\.?\\s+(\\d{1,2})${ordinal}\\b(?:,?\\s+(20\\d\\d))?`, "g"))) add(match.index, yearFor(received, monthOf(match[1]), Number(match[2]), match[3]));
  if (found.length === 0) {
    const word = /\b(today|tonight|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(lower);
    if (word !== null) {
      if (word[1] === "today" || word[1] === "tonight") add(word.index, received);
      else if (word[1] === "tomorrow") add(word.index, addDays(received, 1));
      else {
        const from = new Date(`${received}T12:00:00Z`).getUTCDay();
        add(word.index, addDays(received, (weekdays.indexOf(word[1]) - from + 7) % 7));
      }
    }
  }
  if (found.length === 0) return { day: null, lastDay: null };
  const sorted = [...found].sort((a, b) => a.at - b.at);
  const day = sorted[0].day;
  const last = sorted.map((one) => one.day).filter((one) => one > day && one <= addDays(day, rangeDaysMost)).pop() ?? null;
  return { day, lastDay: last };
}

export function shopIn(rest: string): string | null {
  for (const rule of shopRules) {
    const found = rule.exec(rest);
    if (found === null) continue;
    const words = found[1].split(" ");
    while (words.length > 0 && (shopStops.has(words[0].toLowerCase()) || words[0] === "&")) words.shift();
    while (words.length > 0 && (shopStops.has(words[words.length - 1].toLowerCase()) || words[words.length - 1] === "&")) words.pop();
    const name = words.join(" ").replace(/[.'-]+$/u, "");
    if (name === "" || [...name].length > shopMost || !/\p{L}.*\p{L}/u.test(name) || /^\d/.test(name)) continue;
    return name;
  }
  return null;
}

export function refIn(rest: string): string | null {
  for (const rule of refRules) {
    const found = rule.exec(rest);
    if (found === null || !/\d/.test(found[1])) continue;
    const plain = found[1].replace(/-/g, "").toUpperCase();
    if (plain.length < refShown) continue;
    return plain.slice(-refShown);
  }
  return null;
}

export function readSubject(subject: unknown, received: string): DeliveryNote | null {
  const text = cleanText(subject, subjectMost);
  if (text === null || replyPrefix.test(text)) return null;
  const { item, rest } = quoted(text);
  const lower = rest.toLowerCase().replace(/\u2019/g, "'");
  if (bounce.test(lower) || scam.test(lower) || returns.test(lower)) return null;
  const status = statusOf(lower);
  if (status === null) return null;
  const strong = status === "out" || dispatchedStrong.test(lower) || (status === "delivered" && deliveredWords[0].test(lower));
  if (!strong && marketing.test(lower)) return null;
  const ref = refIn(rest);
  if (item === null && ref === null && !context.test(lower)) return null;
  const shop = shopIn(rest);
  const days = status === "out" || status === "delivered" ? { day: received, lastDay: null } : daysIn(lower, received);
  if (status === "dated" && days.day === null && !/\barriv/.test(lower)) return null;
  return { status, shop, ref, item, day: days.day, lastDay: days.lastDay };
}
