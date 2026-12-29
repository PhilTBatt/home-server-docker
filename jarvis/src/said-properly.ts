import { cutOf, pausedWords } from "./pauses.js";
import { asCode, cardinal, inGroups, inPairs, numberSaid, ordinal, partSaid, singly, withOh, yearSaid } from "./said-numbers.js";
import { starterWords, wordKey, type SaidWord } from "./said-words.js";
import { withoutWakePhrase, type SpeechEngine } from "./speech.js";

type Groups = (string | undefined)[];
type Rule = readonly [RegExp, string | ((groups: Groups, at: number, whole: string) => string)];

const number = String.raw`(?:\d{1,3}(?:,\d{3})+(?:\.\d{1,12})?|\d{1,18}(?:\.\d{1,12})?)`;
const alone = String.raw`(?<![\p{L}\p{N}_.,:/])`;
const wordEnd = String.raw`(?![\p{L}\p{N}])`;

function applied(text: string, rules: readonly Rule[]): string {
  return rules.reduce((said, [pattern, change]) => (typeof change === "string" ? said.replace(pattern, change) : said.replace(pattern, (...found: unknown[]) => {
    const named = typeof found.at(-1) === "object" ? 1 : 0;
    const whole = found[found.length - 1 - named] as string;
    return change(found.slice(0, -2 - named) as Groups, found[found.length - 2 - named] as number, whole);
  })), text);
}

const compiled = new WeakMap<readonly SaidWord[], { pattern: RegExp; said: ReadonlyMap<string, string> }>();

function wordsOf(words: readonly SaidWord[]): { pattern: RegExp; said: ReadonlyMap<string, string> } {
  const known = compiled.get(words);
  if (known !== undefined) return known;
  const said = new Map<string, string>();
  for (const one of words) if (!said.has(wordKey(one.word))) said.set(wordKey(one.word), one.said);
  const longest = [...said.keys()].filter((key) => key !== "").sort((a, b) => b.length - a.length);
  const written = longest.map((key) => key.replace(/[^\p{L}\p{N}' ]/gu, "").replace(/'/g, "['\u2019]").replace(/ /g, "[ -]"));
  const made = { pattern: new RegExp(`(?<![\\p{L}\\p{N}])(${written.length === 0 ? "(?!)" : written.join("|")})(['\u2019]?s)?(?![\\p{L}\\p{N}])`, "giu"), said };
  compiled.set(words, made);
  return made;
}

function withWords(text: string, words: readonly SaidWord[]): string {
  const { pattern, said } = wordsOf(words);
  return text.replace(pattern, (all, word: string, after: string | undefined) => (said.has(wordKey(word)) ? `${said.get(wordKey(word))}${(after ?? "").toLowerCase()}` : all));
}

const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const months = "(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
const days = "(Mon(?:day)?|Tue(?:s(?:day)?)?|Wed(?:s|nesday)?|Thu(?:r(?:s(?:day)?)?)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?)";
const shortDays = "(Mon|Tues?|Weds?|Thu(?:rs?)?|Fri|Sat|Sun)";
const shortMonths = "(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)";
const suffix = "(?:st|nd|rd|th)";
const goesOn = String.raw`(?=\s*(?:[,.;:!?)\u2013\u2014-]|$)|\s+(?:at|to|and|is|was|for|or|until|till|from|in|with|on|but|it's|he|she|we|I|the|there|you|when|before|after|by|will|has|then)\b)`;

const monthOf = (short: string) => monthNames.find((name) => name.startsWith(short.slice(0, 3))) ?? short;
const dayOf = (short: string) => dayNames.find((name) => name.startsWith(short.slice(0, 3))) ?? short;

function dateSaid(day: number, month: number, year: string | undefined): string | null {
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;
  return `the ${ordinal(day)} of ${monthNames[month - 1]}${year === undefined ? "" : ` ${yearSaid(year.length === 2 ? `20${year}` : year)}`}`;
}

const betting = /\b(?:odds|favourites?|bet|bets|betting|priced|backed|bookies|punt|outsiders?|to win)\b/i;

const notShare = String.raw`(?![\d/%]|\.\d| ?(?:of|full|done|day|hours?|GB|MB)\b)`;

const dates: readonly Rule[] = [
  [new RegExp(String.raw`(?<![\d-])((?:19|20)\d\d)-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::\d\d(?:\.\d{1,9})?)?(?:Z|[+-]\d\d:?\d\d)?)?(?![\d-])`, "g"), ([all, year, month, day, hour, minute]) => {
    const said = dateSaid(Number(day), Number(month), year);
    return said === null ? String(all) : `${said}${hour === undefined ? "" : ` at ${clockSaid(Number(hour), String(minute))}`}`;
  }],
  [/(?<![\d/.-])(?:the )?(\d{1,2})([/.-])(\d{1,2})\2((?:19|20)\d\d)(?![\d/-]|\.\d)/gi, ([all, day, , month, year]) => dateSaid(Number(day), Number(month), year) ?? String(all)],
  [/(?<![\d/.-])(\d{1,2})\/(\d{1,2})\/(\d\d)(?![\d/]|\.\d)/g, ([all, day, month, year]) => dateSaid(Number(day), Number(month), year) ?? String(all)],
  [new RegExp(String.raw`\b${days}\b\.? (\d{1,2})\/(\d{1,2})${notShare}`, "g"), ([all, weekday, day, month]) => {
    const said = dateSaid(Number(day), Number(month), undefined);
    return said === null ? String(all) : `${dayOf(String(weekday))} ${said}`;
  }],
  [new RegExp(String.raw`\b(on|by|until|till|since|before|after|due) (\d{1,2})\/(\d{1,2})${notShare}`, "gi"), ([all, before, day, month]) => {
    const said = dateSaid(Number(day), Number(month), undefined);
    return said === null ? String(all) : `${before} ${said}`;
  }],
  [new RegExp(String.raw`\b${months}\s?[-\u2013\u2014]\s?(?=\d{1,2}${suffix}? ${months}\b)`, "g"), ([, month]) => `${monthOf(String(month))} to `],
  [new RegExp(String.raw`\b${shortMonths}\.?\s?[-\u2013]\s?${shortMonths}\b`, "g"), ([, from, to]) => `${monthOf(String(from))} to ${monthOf(String(to))}`],
  [/\b(between) ((?:1[5-9]|20)\d\d) and ((?:1[5-9]|20)\d\d)(?![\w%]|[.,]\d)/gi, ([, before, from, to]) => `${before} ${yearSaid(String(from))} and ${yearSaid(String(to))}`],
  [/(?<![\d/.\p{L}])(\d\d)\/(\d\d)(?![\d/%\p{L}]|\.\d| ?(?:of|full|done|GB|MB)\b)/gu, ([all, day, month], at, whole) => (String(day).startsWith("0") || String(month).startsWith("0") || (Number(day) > 12 && Number(month) > 10 && !betting.test(whole)) ? (dateSaid(Number(day), Number(month), undefined) ?? String(all)) : String(all))],
  [new RegExp(String.raw`(?:\b${days}\b\.?,? (?:the )?)?(?<![\d.:/\u00a3$\u20ac#-])(?:\b[Tt]he )?(?<!\d)(\d{1,2})${suffix}?(?:\s?[-\u2013]\s?(\d{1,2})${suffix}?)?,? (?:of )?${months}\b(?:\.(?=,? \d| [a-z]))?(?:,? ((?:1[5-9]|20)\d\d)\b)?`, "g"), ([all, weekday, from, to, month, year]) => {
    if (Number(from) < 1 || Number(from) > 31 || (to !== undefined && (Number(to) < 1 || Number(to) > 31))) return String(all);
    return `${weekday === undefined ? "" : `${dayOf(weekday)} `}the ${ordinal(Number(from))}${to === undefined ? "" : ` to the ${ordinal(Number(to))}`} of ${monthOf(String(month))}${year === undefined ? "" : ` ${yearSaid(year)}`}`;
  }],
  [new RegExp(String.raw`\b${months}\.? (\d{1,2})\s?[-\u2013]\s?(\d{1,2})(?![\d:%/\p{L}]|[.,]\d)`, "gu"), ([all, month, from, to]) => (Number(from) < 1 || Number(to) > 31 || Number(from) >= Number(to) ? String(all) : `${monthOf(String(month))} the ${ordinal(Number(from))} to the ${ordinal(Number(to))}`)],
  [new RegExp(String.raw`\b${months}\.?,? ((?:1[5-9]|20)\d\d)(?!:?\d|\.\d)`, "g"), ([, month, year]) => `${monthOf(String(month))} ${yearSaid(String(year))}`],
  [new RegExp(String.raw`(?:\b${days}\b\.?,? )?\b${months}\.? (\d{1,2})(?:${suffix}\b|(?!:?\d|[%/]|\.\d|,\d|\s?[ap]\.?m\b)${goesOn})(?:,? ((?:1[5-9]|20)\d\d)\b)?`, "g"), ([all, weekday, month, day, year]) => {
    if (Number(day) < 1 || Number(day) > 31) return String(all);
    return `${weekday === undefined ? "" : `${dayOf(weekday)} `}${monthOf(String(month))} the ${ordinal(Number(day))}${year === undefined ? "" : ` ${yearSaid(year)}`}`;
  }],
  [new RegExp(String.raw`\b${days}\.? (\d{1,2})(?:${suffix}\b|(?=[,.;!?)](?!\d)|$))`, "g"), ([all, weekday, day]) => (Number(day) < 1 || Number(day) > 31 ? String(all) : `${dayOf(String(weekday))} the ${ordinal(Number(day))}`)],
  [new RegExp(String.raw`\b${shortDays}\.?\s?[-\u2013]\s?${shortDays}\b`, "g"), ([, from, to]) => `${dayOf(String(from))} to ${dayOf(String(to))}`],
  [new RegExp(String.raw`(?<![\p{L}\p{N}])(\d{1,2}${suffix})\s?[-\u2013]\s?(?=\d{1,2}${suffix}(?![\p{L}\p{N}]))`, "gu"), "$1 to "],
  [new RegExp(String.raw`\b${shortDays}\/${shortDays}\b`, "g"), ([, one, two]) => `${dayOf(String(one))} or ${dayOf(String(two))}`],
  [/\b(Q[1-4]|H[12]) ((?:19|20)\d\d)(?![\w%]|[.,]\d)/g, ([, part, year]) => `${part} ${yearSaid(String(year))}`],
  [/\b(Mon|Tues?|Weds|Thu(?:rs?)?|Fri)\b(?:\.(?= \d| [a-z]))?/g, ([, day]) => dayOf(String(day))],
  [new RegExp(String.raw`\b(on|by|until|till|from|next|last|this|every|or|and) (Wed|Sat|Sun)\b`, "gi"), ([, before, day]) => `${before} ${dayOf(String(day))}`],
  [new RegExp(String.raw`\b(Wed|Sat|Sun)(?=,? \d| (?:night|morning|afternoon|evening)\b)`, "g"), ([, day]) => dayOf(String(day))],
  [new RegExp(String.raw`\b(in|since|until|till|last|next|early|late|mid|this|end of) ${shortMonths}\b(?:\.(?= [a-z]))?`, "gi"), ([, before, month]) => `${before} ${monthOf(String(month))}`],
];

const tensSaid = (decades: string | undefined) => String(decades).replace(/([2-9]0)s/g, (_, decade: string) => `${cardinal(Number(decade)).slice(0, -1)}ies`);

const decades: readonly Rule[] = [
  [/(?<![\p{L}\p{N}])((?:1[5-9]|20)\d0['\u2019]?s)((?:(?:, and |, | and | or | to )(?:the )?[2-9]0s){1,8})(?![\p{L}\p{N}])/gu, ([, first, more]) => `${first}${tensSaid(more)}`],
  [/(?<=\b[Tt]he )([2-9]0s(?:(?:, and |, | and | or )(?:the )?[2-9]0s){1,8})(?![\p{L}\p{N}])/gu, ([, all]) => tensSaid(all)],
  [/(?<![\p{L}\p{N}.,])([2-9]0s)(?= (?:music|hits?|songs?|films?|movies?|pop|rock|disco|classics?|playlists?|party|sitcoms?|cartoons?)\b)/gu, ([, decade]) => tensSaid(decade)],
  [/(?<![\p{L}\p{N}.,])(10|100|1,?000)s(?= of (?:them|people|\p{Ll}{2,}s)\b)/gu, ([, many]) => (many === "10" ? "tens" : many === "100" ? "hundreds" : "thousands")],
  [/(?<![\p{L}\p{N}])['\u2019]([2-9]0)s(?![\p{L}\p{N}])/gu, ([, decade]) => `${cardinal(Number(decade)).slice(0, -1)}ies`],
  [/(?<![\p{L}\p{N}.,])((?:1[5-9]|20)\d)0['\u2019]?s(?![\p{L}\p{N}])/gu, ([, start]) => {
    const decade = Number(String(start).slice(2)) * 10;
    const century = cardinal(Number(String(start).slice(0, 2)));
    return decade === 0 ? `${start === "200" ? "two thousand" : `${century} hundred`}s` : `${century} ${decade === 10 ? "tens" : `${cardinal(decade).slice(0, -1)}ies`}`;
  }],
];

const clock = String.raw`(?:[01]?\d|2[0-3]):[0-5]\d`;
const half = String.raw`(?:\s?([ap])\.?m\b\.?)`;

function clockSaid(hour: number, minute: string, pm?: string): string {
  const m = Number(minute);
  if (pm !== undefined && hour >= 1 && hour <= 12) {
    if (hour === 12 && m === 0) return pm.toLowerCase() === "p" ? "midday" : "midnight";
    return `${cardinal(hour)}${m === 0 ? "" : ` ${withOh(minute)}`} ${pm.toLowerCase()}.m.`;
  }
  if (hour === 0 || hour === 24) {
    if (m === 0) return "midnight";
    if (m === 15) return "quarter past midnight";
    if (m === 30) return "half past midnight";
    if (m < 30) return `${cardinal(m)}${m % 5 === 0 ? "" : m === 1 ? " minute" : " minutes"} past midnight`;
  }
  if (hour === 12 && m === 0) return "midday";
  const twelve = cardinal(hour % 12 === 0 ? 12 : hour % 12);
  return m === 0 ? `${twelve} o'clock` : `${twelve} ${withOh(minute)}`;
}

function trainClock(time: string): string {
  const [hour, minute] = time.split(":");
  const h = Number(hour);
  if (h === 0) return clockSaid(h, minute);
  if (minute === "00") return h <= 12 ? `${cardinal(h)} o'clock` : `${cardinal(h)} hundred`;
  return `${cardinal(h)} ${withOh(minute)}`;
}

const trainTimes = (text: string) => text.replace(new RegExp(String.raw`(?<![\d:])${clock}(?!:?\d)`, "g"), trainClock);
const counted = (value: string, one: string, many: string) => `${numberSaid(value)} ${value === "1" ? one : many}`;
const halves = (value: string, one: string, many: string) => (value === "0.5" ? `half ${/^[aeiou]|^hour/.test(one) ? "an" : "a"} ${one}` : /^\d{1,3}\.5$/.test(value) ? `${cardinal(Math.floor(Number(value)))} and a half ${many}` : counted(value, one, many));

const aLength = /\b(?:gap|spools?|filament|cables?|wires?|wiring|reels?|rolls?|tape|rope|hose|pipe|long|length|distance|wide|width|tall|height|high|deep|depth|uses|used|away|along|across|apart|metres?|metre-long|km|cm|swim|climb|ceiling|fence)\b|\b(?:garden|room|wall|range|strip|shed|drive) (?:is|was|runs|goes)\b|\d ?(?:mm|cm|km)\b|\d ?m (?:by|x) \d/i;
const lengthNext = /^ ?(?:lengths?|long|wide|deep|high|tall|of|away|apart|along|across|cables?|rolls?|reels?|hose|rope|swim|drop|run of)\b/i;

const notMeasured = String.raw`(?![\d%\u00b0]|\.\d| ?(?:[VAWCmgskx]|mm|cm|km|kg|GB|MB|TB|[kMG]?Hz|dB|volts?|amps?|watts?|per ?cent|percent|degrees|metres|million|billion|times|out of|hours?|hrs?|seconds?|secs?|minutes?|mins?|litres?|kilos?|grams?|miles?|inch(?:es)?|points?|pounds|dollars|euros|quid|pence|against|an? (?:litre|head|pint|kilo|mile|metre|share))\b)`;
const weekdays = "(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day";
const hasHours = new RegExp(String.raw`(?:['\u2019](?:s|re)|\b(?:is|are|be|stays?|was|were)) (?:open|closed|shut)\b|\b(?:open|closed|shut) (?:from|between)\b|\bopening (?:hours|times)\b|\b(?:trains|(?:the|a|your|my|next|last|no) train|bus(?:es)?|trams?|flights?|ferry|meetings?|appointments?|shifts|(?:the|a|your|my|his|her|day|night|late|early) shift|class(?:es)?|lessons?|parcels?|deliver(?:y|ies|ed)|arriv(?:es?|ing|als?)|depart(?:s|ures?)?|doors|visits?|on ${weekdays}s?)\b`, "i");
const hasPrices = /[\u00a3$\u20ac%]|\b(?:pounds?|dollars?|euros?|sterling|shares?|market|prices?|fares?|costs?|scores?|averages?|rates?|versions?|ratios?|odds|percent|rose|rises|fell|falls|went|goes|gone|grew|dropped|climbed|slipped|up|down)\b/i;

function sentenceAt(whole: string, at: number): string {
  const before = whole.slice(0, at);
  const ends = whole.slice(at).search(/[.!?;](?:\s|$)/);
  return whole.slice(Math.max(...[". ", "! ", "? ", "; "].map((mark) => before.lastIndexOf(mark))) + 1, ends < 0 ? undefined : at + ends);
}

const keepsHours = (whole: string, at: number) => hasHours.test(sentenceAt(whole, at)) && !hasPrices.test(sentenceAt(whole, at));

const trainEnds = String.raw`(?=['\u2019]s\b|[,.;:!?](?!\d)|$| (?:trains?|trams?|bus|service|departure|is|was|has|isn|wasn|hasn|won|will|should|to|from|and|or|but|if|at|on|instead|then|goes|leaves|gets|stops|calls|runs|arrives)\b)`;
const dotTime = String.raw`(?:1\d|2[0-3]|[1-9])\.[0-5]\d`;
const ofTrains = new RegExp(String.raw`\b(?:trains?|trams?|bus(?:es)?|platforms?|station|departures?|timetable)\b|\b(?:[Tt]he|[Yy]our|[Mm]y) ${dotTime}(?:(?:['\u2019]s| is| was| has been) (?:cancelled|late|on time)\b| (?:to|from) (?!Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Mid)\p{Lu}\p{Ll})`, "u");
const notTrains = /[\u00a3$\u20ac%]|\b(?:pounds?|prices?|fares?|costs?|versions?|releases?|updates?|upgrades?|patch(?:es)?|firmware|builds?|kernel|average|odds|litres?|metres?|miles?)\b/i;

const times: readonly Rule[] = [
  [new RegExp(String.raw`\b([Tt]he|[Yy]our|[Mm]y) (${dotTime})${trainEnds}`, "g"), ([all, before, time], at, whole) => (ofTrains.test(sentenceAt(whole, at)) && !notTrains.test(sentenceAt(whole, at)) ? `${before} ${trainClock(String(time).replace(".", ":"))}` : String(all))],
  [/(?<=\d)-(min|hr|sec)(?![\p{L}\p{N}])/gu, ([, unit]) => `-${unit === "min" ? "minute" : unit === "hr" ? "hour" : "second"}`],
  [new RegExp(String.raw`(?<![\d:.])(\d{1,2}(?:[:.][0-5]\d)?\s?[ap]\.?m\.?|${clock})\s?[-\u2013\u2014]\s?(?=(?:\d{1,2}(?:[:.][0-5]\d)?\s?[ap]\.?m\b|${clock}))`, "gi"), "$1 to "],
  [new RegExp(String.raw`(?<![\d:.])(${clock}|(?:1[0-2]|[1-9])\s?[ap]\.?m)[-\u2013](?=(?:1[0-2]|[1-9])(?!\d|[:.]\d|[%\u00b0\p{L}]))`, "giu"), "$1 to "],
  [new RegExp(String.raw`(?<![\d:.,/\u00a3$\u20ac-])(1[0-2]|[1-9])[-\u2013](?=${clock}(?!:?\d))`, "g"), ([, from]) => `${numberSaid(String(from))} to `],
  [/(?<=(?:\d[:.][0-5]\d|\b\d{1,2})) ?-?ish\b/g, "-ish"],
  [/(?<![\d:.\u00a3$\u20ac-])(\d{1,2})[:.]([0-5]\d)\s?[-\u2013\u2014]\s?(?=\d{1,2}(?:[:.][0-5]\d)?\s?[ap]\.?m\b)/gi, ([, h, m]) => `${clockSaid(Number(h), String(m))} to `],
  [/(?<![\d:.])(\d{1,3}):([0-5]\d)(?= (?:left|remaining|to go|long|in length)\b)/g, ([, m, s]) => (Number(m) === 0 ? counted(String(Number(s)), "second", "seconds") : `${counted(String(m), "minute", "minutes")}${s === "00" ? "" : ` ${counted(String(Number(s)), "second", "seconds")}`}`)],
  [/(?<![\d:.])(?<!\b(?:at|by|from|until|till|the) )0:([0-5]\d)(?!:?\d)/g, ([, s]) => counted(String(Number(s)), "second", "seconds")],
  [/(?<![\d:.\u00a3$\u20ac-])(\d{1,2})\s?[-\u2013\u2014]\s?(?=\d{1,2}(?::[0-5]\d)?\s?[ap]\.?m\b)/gi, ([, from]) => `${numberSaid(String(from))} to `],
  [new RegExp(String.raw`\b(the|your|my|that|this) (${clock}(?:(?:, and |, or |, | and | or )(?:the )?${clock}(?!:?\d))*)(?!:?\d|\s?[ap]\.?m\b)`, "gi"), ([, before, all]) => `${before} ${trainTimes(String(all))}`],
  [new RegExp(String.raw`(?<!\b(?:from|between|at|until|till|by|to|before|after|since) )(?<![\d:])(${clock})(?= (?:trains?|service|departure)\b| (?:to|from) (?!Mon|Tue|Wed|Thu|Fri|Sat|Sun|Mid)\p{Lu}\p{Ll})`, "gu"), ([, time]) => trainClock(String(time))],
  [/(?<![\d:.])(\d):([0-5]\d):([0-5]\d)(?!:?\d)/g, ([, h, m, s]) => `${counted(String(h), "hour", "hours")}, ${counted(String(Number(m)), "minute", "minutes")} and ${counted(String(Number(s)), "second", "seconds")}`],
  [/(?<![\d:.])([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?!:?\d)/g, ([, h, m, s]) => `${clockSaid(Number(h), String(m))} and ${counted(String(Number(s)), "second", "seconds")}`],
  [new RegExp(String.raw`(?<![\d:.])([01]?\d|2[0-4])[:.]([0-5]\d)${half}`, "gi"), ([, h, m, pm]) => clockSaid(Number(h), String(m), pm)],
  [new RegExp(String.raw`(?<![\d:.,\u00a3$\u20ac])(1[0-2]|0?[1-9])${half}`, "gi"), ([, h, pm]) => clockSaid(Number(h), "00", pm)],
  [/(?<![\d:.])(2[4-9]|[3-9]\d):([0-5]\d)(?!:?\d)(?<!24:00)/g, ([, m, s]) => `${cardinal(Number(m))} ${s === "00" ? "minutes" : withOh(String(s))}`],
  [/(?<![\d:.])([01]?\d|2[0-4]):([0-5]\d)(?!:?\d)/g, ([, h, m]) => clockSaid(Number(h), String(m))],
  [new RegExp(String.raw`\b([Aa]t|[Bb]y|[Uu]ntil|[Tt]ill|(?:[Aa]round|[Aa]bout)(?= \d{1,2}\.(?:00|15|30|45))|[Kk]ick-?off(?:['\u2019]s| is)?) (0\d|1\d|2[0-3]|[1-9])\.([0-5]\d)${notMeasured}`, "g"), ([, before, h, m]) => `${before} ${clockSaid(Number(h), String(m))}`],
  [new RegExp(String.raw`(?<=[AaPp]\.?[Mm]\.? (?:to|and|or|until|till) )(1[0-2]|[1-9])\.([0-5]\d)${notMeasured}`, "g"), ([, h, m]) => clockSaid(Number(h), String(m))],
  [new RegExp(String.raw`\b((?:[Ss]tart|[Ee]nd|[Oo]pen|[Cc]lose|[Ss]hut)s) (1\d|2[0-3]|[1-9])\.(00|15|30|45)(?=[,;:!?]|\.(?!\d)|$| (?:on|today|tonight|tomorrow|sharp|every|${weekdays}s?)\b)`, "g"), ([all, before, h, m], at, whole) => (hasPrices.test(sentenceAt(whole, at)) ? String(all) : `${before} ${clockSaid(Number(h), String(m))}`)],
  [new RegExp(String.raw`\b([Bb]etween|[Ff]rom) (1[0-2]|[1-9])\.([0-5]\d)(?= (?:and|to) (?:midday|midnight|\p{Ll}{3,9}(?:[ -]\p{Ll}{2,9}){0,2} [ap]\.m\.))`, "gu"), ([, before, h, m]) => `${before} ${clockSaid(Number(h), String(m))}`],
  [new RegExp(String.raw`\b([Bb]etween|[Ff]rom) (1\d|2[0-3]|[1-9])\.([0-5][05]) (and|to) (1\d|2[0-3]|[1-9])\.([0-5][05])${notMeasured}`, "g"), ([all, before, h, m, joins, h2, m2], at, whole) => (keepsHours(whole, at) ? `${before} ${clockSaid(Number(h), String(m))} ${joins} ${clockSaid(Number(h2), String(m2))}` : String(all))],
  [/(?<![\d:.,\u00a3$\u20ac-])(1\d|2[0-3]|[1-9])\.([0-5]\d)(?=-ish\b)/g, ([, h, m]) => clockSaid(Number(h), String(m))],
  [/\b([Tt]he|[Yy]our) (0\d)\.([0-5]\d)(?=['\u2019]s\b|[,.;:!?](?!\d)|\s\p{L}|$)/gu, ([, before, h, m]) => `${before} ${trainClock(`${h}:${m}`)}`],
  [/\bat (\d{1,2}) for (\d{1,2})\.([0-5]\d)(?![\d%])/g, ([, first, h, m]) => `at ${numberSaid(String(first))} for ${clockSaid(Number(h), String(m))}`],
  [/(?<![\p{L}\p{N}.])(\d{1,4}) ?d(?:ays?)? (?=\d{1,2} ?h(?:rs?|ours?)?(?![\p{L}\p{N}]))/gu, ([, d]) => `${counted(String(d), "day", "days")} `],
  [/(?<![\p{L}\p{N}.])(\d{1,4}) ?h(?:rs?|ours?)? ?(\d{1,2}) ?m(?:ins?|inutes?)?(?: ?(\d{1,2}) ?s(?:ecs?|econds?)?)?(?![\p{L}\p{N}])/giu, ([, h, m, s]) => `${counted(String(h), "hour", "hours")} ${counted(String(Number(m)), "minute", "minutes")}${s === undefined ? "" : ` ${counted(String(Number(s)), "second", "seconds")}`}`],
  [/(?<![\p{L}\p{N}.])(\d{1,2})h(\d{2})(?![\p{L}\p{N}])/gu, ([, h, m]) => `${counted(String(h), "hour", "hours")} ${counted(String(Number(m)), "minute", "minutes")}`],
  [/(?<![\p{L}\p{N}.])(\d{1,4}) ?m(?:ins?)? ?(\d{1,2}) ?s(?:ecs?)?(?![\p{L}\p{N}])/gu, ([, m, s]) => `${counted(String(m), "minute", "minutes")} ${counted(String(Number(s)), "second", "seconds")}`],
  [/(?<![\p{L}\p{N}.,\u00a3$\u20ac/-])(\d{1,3}(?:,\d{3})*|\d{4,6}) ?m(?![\p{L}\p{N}\u00b2\u00b3/])/gu, ([all, m], at, whole) => {
    const [before, after] = [whole.slice(Math.max(0, at - 12), at), whole.slice(at + String(all).length, at + String(all).length + 12)];
    const minutes = counted(String(m), "minute", "minutes");
    if (String(m).length < 3 && !lengthNext.test(after) && (/\b(?:in|wait|another|after)\s$/i.test(before) && !/\b(?:comes?|came|sold|cut|sells?|lengths) (?:it )?in\s$/i.test(before) || /^ (?:ago|late|early)\b/.test(after))) return minutes;
    if (aLength.test(whole)) return counted(String(m), "metre", "metres");
    if (/^ (?:left|to go|remaining)\b/.test(after) && /\b(?:timers?|alarm|print|oven|clock)\b/i.test(whole)) return minutes;
    return String(m).length < 4 && /\b(?:in|for|every|wait|another|after)\s$/i.test(before) || /^ (?:ago|late|early)\b/.test(after) ? minutes : String(all);
  }],
];

const spelt = (word: string) => [...word].join(" ");
const endings: Readonly<Record<string, string>> = { uk: "U K", io: "I O", sh: "S H", ac: "A C", ai: "A I", tv: "T V", eu: "E U", nl: "N L", de: "D E", fr: "F R", co: "co", js: "J S", ts: "T S", py: "P Y", json: "jason", yaml: "yammel", yml: "yammel", html: "H T M L", css: "C S S" };
const endingSaid = (part: string) => endings[part.toLowerCase()] ?? part;
const codeEnding = new Set(["ts", "js", "py", "json", "yaml", "yml", "html", "css", "sh", "env", "toml", "conf", "scad"]);
const domains = "com|org|net|uk|io|dev|sh|home|local|lan|gov|edu|info|eu|nl|de|fr|ai|tv|example|invalid|test";

const dotted = (name: string) => name.split(".").map((part, index, all) => (index === 0 && all.length === 1 ? part : endingSaid(part))).join(" dot ");
const mailName = (name: string) => name.replace(/([._+-])/g, (mark) => ({ ".": " dot ", _: " underscore ", "+": " plus ", "-": " hyphen " })[mark] ?? " ");

const boeing = "7[0-8]7";
const tailNumber = (digits: string) => (/^[1-9]00$/.test(digits) ? cardinal(Number(digits)) : inPairs(digits));
const names: readonly Rule[] = [
  [/(?<![\p{L}\p{N}])0x([0-9a-f]{1,16})(?![\p{L}\p{N}])/giu, ([, digits]) => `hex ${letters(String(digits))}`],
  [/(?<![\w.])(ASP)?\.NET\b/g, ([, before]) => `${before === undefined ? "" : "A S P "}dot net`],
  [/(?<![\p{L}\p{N}])([A-G])#(?![\p{L}\p{N}])/gu, "$1 sharp"],
  [new RegExp(String.raw`(?<![\w-])(${boeing})-(\d{1,3})(ER|LR|F|MAX|X)?(?![\w-])`, "g"), ([, kind, digits, tail]) => `${singly(String(kind))} ${tailNumber(String(digits))}${tail === undefined ? "" : ` ${tail === "MAX" ? "max" : spelt(tail)}`}`],
  [new RegExp(String.raw`\b(Boeings?|an?|the|this|that) (${boeing})(s)?(?![\w.,-]\d| (?!is\b|was\b|has\b)\p{Ll}+s\b|\p{L})`, "giu"), ([, before, kind, many]) => `${before} ${singly(String(kind))}${many ?? ""}`],
  [/\bATR (\d\d)(?:-(\d{3}))?(?![\w-])/g, ([, kind, digits]) => `A T R ${cardinal(Number(kind))}${digits === undefined ? "" : ` ${tailNumber(digits)}`}`],
  [/\bx86-64\b/gi, "X eighty-six sixty-four"],
  [/(?<![\w-])x(86|64|32)(?![\w-])/gi, ([, bits]) => `X ${cardinal(Number(bits))}`],
  [/\s?(?:\+\/-|\u00b1) ?(?=[\d.])/g, " plus or minus "],
  [/\b802\.11(a[cxz]|be|[abgn])?(?![\p{L}\p{N}])/gu, ([, kind]) => `eight oh two dot eleven${kind === undefined ? "" : ` ${spelt(kind.toUpperCase())}`}`],
  [/\b(?:https?|ftp|ssh):\/\/\S{1,2000}?(?=[.,;:!?)\]]*(?:\s|$))/gi, "a link"],
  [/(?<![\w.+-])([\w.+-]{1,64})@([a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){1,4})(?![\w-])/gi, ([, name, domain]) => `${mailName(String(name))} at ${dotted(String(domain)).replace(/-/g, " ")}`],
  [new RegExp(String.raw`(?<![\w.@-])(?:www\.)?((?:[a-z0-9-]{1,63}\.){1,4}(?:${domains}))(?::(\d{2,5}))?(?![\w-]|\.\w)`, "gi"), ([, name, port]) => `${dotted(String(name)).replace(/-/g, " ")}${port === undefined ? "" : ` port ${inPairs(port)}`}`],
  [/(?<=\p{L}):(\d{4,5})(?![\w:.]\w)/gu, ([, port]) => ` port ${inPairs(String(port))}`],
  [/(?<![\w./-])\.env(?:\.(\w{1,20}))?(?![\w-])/g, ([, kind]) => `dot env${kind === undefined ? "" : ` dot ${kind}`}`],
  [/\b(Node|Next|Vue|Three|Express|React|D3)\.js\b/gi, "$1 J S"],
  [/(?<![\w.@-])([\w-]{1,80}(?:\.[\w-]{1,30}){0,3})\.(zip|md|txt|log|pdf|png|jpe?g|webp|csv|stl|3mf|step|gcode|mp3|wav|tar|gz|patch|diff|ts|js|py|json|ya?ml|html|css|sh|toml|conf|scad)(?![\w-]|\.\w)/g, ([, name, ending]) => {
    const plain = String(name).replace(/[._-]+/g, " ").replace(/^README$/, "read me").trim();
    const kind = String(ending);
    return codeEnding.has(kind) ? `${plain} dot ${endingSaid(kind)}` : plain;
  }],
  [/(?<![\w-])[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?![\w-])/gi, ([all]) => letters(String(all).slice(0, 4))],
  [/(?<![\w:])[0-9a-f]{2}(?::[0-9a-f]{2}){5}(?![\w:])/gi, ([all]) => String(all).split(":").map(letters).join(", ")],
  [/(?<![\w.-])(?=[0-9]{0,40}[a-f])(?=[a-f]{0,40}[0-9])[0-9a-f]{7,40}(?![\w-])/g, ([all]) => letters(String(all).slice(0, 4))],
  [/\b(commits?) (\d{7,40})\b/gi, ([, word, hash]) => `${word} ${singly(String(hash).slice(0, 4))}`],
  [/(?<![\w.])(\d{1,3}(?:\.\d{1,3}){3})(?:\/(\d{1,2}))?(?::(\d{2,5}))?(?![\w]|\.\d)/g, ([, address, bits, port]) => `${String(address).split(".").map(singly).join(" dot ")}${bits === undefined ? "" : `, mask ${cardinal(Number(bits))}`}${port === undefined ? "" : `, port ${inPairs(port)}`}`],
];

function letters(code: string): string {
  return [...code].map((one) => (/\d/.test(one) ? singly(one) : one.toUpperCase())).join(" ");
}

const romans: Readonly<Record<string, number>> = { I: 1, V: 5, X: 10, L: 50 };
const monarchs = /^(?:Henry|Edward|Richard|George|James|Charles|William|Elizabeth|Mary|Louis|Philip|Nicholas|Frederick|Napoleon|Pius|Leo|Benedict|Gregory|Clement|Urban|Innocent|Paul|Albert|Alexander|Alfonso|Carl|Catherine|Christian|Cleopatra|Constantine|David|Ferdinand|Gustav|Haakon|Harald|Ivan|John|Joseph|Leopold|Malcolm|Margrethe|Mehmed|Otto|Pedro|Peter|Ptolemy|Ramesses|Ramses|Robert|Umberto|Wilhelm)$/;
const crowned = /\b(?:King|Queen|Kaiser|Tsar|Czar|Emperor|Empress|Prince|Princess|Pope|Sultan|Pharaoh) (?:\p{Lu}[\p{L}'\u2019]{1,20} ){0,2}$/u;
const notTitled = /^(?:The|This|That|An?|My|Your|His|Her|Our|Their|It|Is|In|On|At|To|With|And|Or|Use|Run|Try|Open|Give|Take|Then|Press|Size)$/;

function romanIn(written: string): number | null {
  if (!/^(?:XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/.test(written)) return null;
  return [...written].reduce((sum, letter, at) => sum + (romans[letter] < (romans[written[at + 1]] ?? 0) ? -romans[letter] : romans[letter]), 0);
}

const roman: readonly Rule[] = [
  [/(?<=\bWorld War )(II?)(?![\p{L}\p{N}&/-])/gu, ([, war]) => (war === "I" ? "One" : "Two")],
  [/\b(Part|Act|Chapter|Volume|Book|Phase|Episode|Stage) ([IVX])(?=[.,;:!?)]|$| (?:and|to|or|of)\b)/g, ([, title, one]) => `${title} ${cardinal(romans[String(one)])}`],
  [/(?<![\p{L}\p{N}-])(\p{Lu}[\p{L}'\u2019]{1,20}|\d{1,2}(?:st|nd|rd|th)) ([IVXL]{1,7}(?:(?:, | and | or | to |-|\u2013)[IVXL]{1,7}){0,4})(?![\p{L}\p{N}&/-]| (?:fluids?|drips?|lines?|antibiotics)\b)/gu, ([all, title, written], at, whole) => {
    const listed = String(written).split(/(, | and | or | to |-|\u2013)/);
    const found = listed.filter((_, index) => index % 2 === 0);
    const numbers = found.map(romanIn);
    if (numbers.includes(null) || found.every((one) => one.length < 2) || notTitled.test(String(title)) || (found.some((one) => /^(?:X*L|X+$)/.test(one) && one !== "X") && !/^(?:Bowl|Fantasy|WrestleMania)$/.test(String(title)))) return String(all);
    const king = monarchs.test(String(title)) || crowned.test(whole.slice(Math.max(0, at - 60), at));
    return `${title} ${listed.map((part, index) => (index % 2 === 1 ? (/^[-\u2013]$/.test(part) ? " to " : part) : king ? `the ${ordinal(numbers[index / 2] ?? 0)}` : cardinal(numbers[index / 2] ?? 0))).join("")}`;
  }],
];

const perNames: Readonly<Record<string, string>> = { s: "second", sec: "second", min: "minute", h: "hour", hr: "hour", hour: "hour", d: "day", day: "day", wk: "week", week: "week", mo: "month", mth: "month", month: "month", yr: "year", year: "year", kg: "kilo", g: "gram", km: "kilometre", mile: "mile", night: "night", person: "person", kWh: "kilowatt hour", GB: "gigabyte", TB: "terabyte", MB: "megabyte", l: "litre", litre: "litre", m: "metre", each: "each" };

const shorts: readonly Rule[] = [
  [/\be\.\s?g\.?(?![\p{L}])/giu, "for example"],
  [/\bi\.\s?e\.?(?![\p{L}])/giu, "that is"],
  [/,?\s*\betc\b\.?(?=\s*(\p{Ll}|[,;:!?)]|$|\p{Lu}))/gu, ([all, next], at, whole) => {
    const ended = String(all).endsWith(".") && (next === undefined || next === "" || /\p{Lu}/u.test(next)) && !/^\s*[,;:!?)]/.test(whole.slice(at + String(all).length));
    return `${at === 0 ? "" : " "}and so on${ended ? "." : ""}`;
  }],
  [/\bvs\b\.?/gi, "versus"],
  [/(?<=\p{L}) v (?=\p{Lu})/gu, " versus "],
  [/\b(a|per) (kWh|kg|GB|TB|km)(?![\p{L}\p{N}/])/gu, ([, before, unit]) => `${before} ${perNames[String(unit)]}`],
  [/\b((?:ran|run|runs|running|a|parkrun) \d{1,2})k(?![\p{L}\p{N}])(?! \p{L}+s\b)/giu, "$1 K"],
  [/\bapprox\b\.?(?= )/gi, "about"],
  [/\bincl\.(?= )/gi, "including"],
  [/\bNo\.\s?(?=\d)/g, "number "],
  [/\bNos\.\s?(?=\d)/g, "numbers "],
  [/(?<![\w/])w\/o(?![\w/])/gi, "without"],
  [/(?<![\w/])w\/c(?= (?:the |next |last |this )?(?:\d|(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)))/gi, "week commencing"],
  [/(?<![\w/])w\/c(?![\w/])/gi, "W C"],
  [/(?<![\w/])w\/e(?= (?:the )?(?:\d|(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)))/gi, "week ending"],
  [/(?<![\w/])w\/e(?![\w/])/gi, "weekend"],
  [/(?<![\w/])c\/o(?![\w/])/gi, "care of"],
  [/(?<![\w/])w\/ ?(?=[\w\u00a3$])/gi, "with "],
  [/\bN\/A\b/g, "not applicable"],
  [/\b24\/7\b/g, "twenty-four seven"],
  [/\band\/or\b/gi, "and or"],
  [/(?<=\()no\.\s?(?=\d)/g, "number "],
  [/\b(Pico|Zero) (\d) ?W(?![\p{L}\p{N}])/gu, ([, name, n]) => `${name} ${cardinal(Number(n))} W`],
  [/\bWW(?:II|2)\b/g, "World War Two"],
  [/\bWW(?:I|1)\b/g, "World War One"],
  [/(?<![\p{L}\p{N}.,:])(\d{1,4})-?ish\b/gu, ([, n]) => `${numberSaid(String(n))}-ish`],
  [/\b(between [^\s\u2013-]{1,12})\s?[-\u2013\u2014]\s?(?=[\d\u00a3$\u20ac])/gi, "$1 and "],
  [/(?<=\d) ?(?:p\/m|pcm)\b/g, " a month"],
  [/(?<=[\u00a3$\u20ac][\d.,]{0,11}\d)(p[pmw])\b/g, ([, each]) => (each === "pp" ? " per person" : each === "pm" ? " a month" : " a week")],
  [/\b(Ctrl|Alt|Shift|Cmd|Win) ?\+ ?(?=\w)/g, ([, key]) => `${key === "Ctrl" ? "Control" : key === "Cmd" ? "Command" : key} `],
  [/(?<=\d) ?x ?(?=[\u00a3$\u20ac])/g, " times "],
  [/(?<![\p{L}\p{N}.,/])(\d)['\u2019\u2032] ?(\d{1,2})["\u201d\u2033]?(?![\p{L}\p{N}'\u2019])/gu, ([, feet, more]) => `${cardinal(Number(feet))} foot ${cardinal(Number(more))}`],
  [/(?<![\d/.,])(\d{1,2}\/\d{1,2})["\u2033](?=\s\p{L})/gu, "$1 inch"],
];

const digitRun = (from: string | undefined, how: (digits: string) => string) => String(from).replace(/\s?[-\u2013]\s?/g, " to ").replace(/ & /g, " and ").replace(/#?(\d{1,18})/g, (_, digits: string) => how(digits));

const codes: readonly Rule[] = [
  [/\bplats?\.? (?=\d)/gi, "platform "],
  [/\b(platforms?) (\d{1,2}) ?([A-D])(?![\p{L}\p{N}])/gu, ([, word, n, letter]) => `${word} ${cardinal(Number(n))} ${letter}`],
  [/\b(platforms?) (\d{1,2})([a-d])(?![\p{L}\p{N}])/gu, ([, word, n, letter]) => `${word} ${cardinal(Number(n))} ${String(letter).toUpperCase()}`],
  [/(?<![\w-])([1-9])([A-Z])(\d\d)(?![\w-])/g, ([, first, letter, rest]) => `${singly(String(first))} ${letter} ${withOh(String(rest))}`],
  [/\b(patch(?:es)?|PRs?|pull requests?|tickets?|issues?|build) (#?\d{1,6}(?:(?:, and | and |, or | or |, | to | & |\s?[-\u2013]\s?)#?\d{1,6})*)(?![\p{L}\p{N}%:]|[.,]\d)/giu, ([, word, all]) => `${/^PR/.test(String(word)) ? `P R${String(word).slice(2)}` : word} ${digitRun(all, asCode)}`],
  [/\b(record|decision) (0\d{3})\b/gi, ([, word, n]) => `${word} ${asCode(String(Number(n)))}`],
  [/\b(error|status|status code|error code|bus|flight|room|extension) (\d{3,4})(?![\p{L}\p{N}%:]|[.,]\d)/giu, ([, word, n]) => `${word} ${asCode(String(n))}`],
  [/\b(call|ring|dial|phone|rang|on|to|and|or) (999|111|112|101|105)(?!\d|[\p{L}%:.,/-]\w| (?!(?:for|if|in|now|and|or|to|when|straight|instead)\b)\p{L})/giu, ([, word, n]) => `${word} ${singly(String(n))}`],
  [/(?<![\w-])(#?)(\d{2,12}(?:-\d{2,12}){1,5})(?![\w-])/g, ([all, mark, code]) => {
    const groups = String(code).split("-");
    if (!groups.some((group) => group.length > 4) || groups.join("").length < 8) return String(all);
    return `${mark === "" ? "" : "number "}${groups.map(singly).join(", ")}`;
  }],
  [/\b(code|pin|passcode)((?:['\u2019]s)?(?: number)?(?: is|:)?) (\d{4,8})(?![\p{L}\p{N}%:]|[.,]\d)/giu, ([, word, middle, n]) => `${word}${middle} ${inGroups(String(n))}`],
  [/\b((?:ref(?:erence)?|claim|case|invoice|policy|booking|application|account|(?:order|ticket|reference) (?:number|no\.?|ref(?:erence)?))(?: (?:number|no\.?|ref(?:erence)?))?(?: is|['\u2019]s|[:.])?) (\d{2,8})\/(\d{3,8})(?![\d/\p{L}]|\.\d)/giu, ([all, words, one, two]) => (`${one}${two}`.length < 6 ? String(all) : `${words} ${asCode(String(one))}, ${asCode(String(two))}`)],
  [/\b(number|reference|ref|order|account|booking)((?: number| no\.?| reference)?(?: is|:)?) #?(\d{5,18})(?![\p{L}\p{N}%:]|[.,]\d)/giu, ([, word, middle, n]) => `${word}${middle} ${inGroups(String(n))}`],
  [/(?<![\w.,+-])(\+44 ?|0)(\d[\d ]{7,12}\d)(?![\w-]|[.,]\d)/g, ([all, start, rest]) => {
    const digits = String(rest).replace(/ /g, "");
    if (digits.length < 9 || digits.length > 10) return String(all);
    const begin = start === "0" ? "" : "plus four four, ";
    const first = start === "0" ? "0" : "";
    return begin + (String(rest).trim().includes(" ") ? `${first}${rest}`.split(/ +/).map(singly).join(", ") : inGroups(`${first}${rest}`));
  }],
  [/(?<![\w-])([A-Z]{1,2}\d[A-Z\d]?) (\d[A-Z]{2})(?![\w-])/g, ([, first, second]) => `${letters(String(first))}, ${letters(String(second))}`],
  [/(?<![\w-])(?=[A-Z0-9-]{0,40}\d{3})([A-Z0-9]{2,12}(?:-[A-Z0-9]{2,12}){2,6})(?![\w-])/g, ([, code]) => String(code).split("-").map(letters).join(", ")],
  [/\bport (\d{2,5})(?![\w:]|[.,]\d)/gi, ([, port]) => `port ${inPairs(String(port))}`],
  [/(?<![\w-])(?:v(?=\d)|V(?=\d{1,6}\.\d))(\d{1,6}(?:\.\d{1,8}){0,3})(?:-?([Aa]lpha|[Bb]eta|rc|RC)[.-]?(\d{1,3})?)?(?![\p{L}\d]|\.\d)/gu, ([, version, stage, n]) => `version ${versionSaid(String(version))}${stage === undefined ? "" : ` ${/^rc$/i.test(stage) ? "R C" : stage.toLowerCase()}`}${n === undefined ? "" : ` ${cardinal(Number(n))}`}`],
  [/(?<![\w.])(18650|21700|14500|26650|18350|16340|32700)(s)?(?![\w]|[.,]\d)/g, ([, cell, many]) => plural(chipSaid(String(cell)), many)],
  [/(?<![\w.,-])(\d{1,4}(?:\.\d{1,8}){2})(?![\w]|\.\d)/g, ([, version]) => versionSaid(String(version))],
  [/\b(Python|Node|TypeScript|Docker|Compose|Caddy|Preact|Ubuntu|Debian|Linux|kernel|firmware|version|release) (\d{1,3}\.\d{1,3})(?![\w%]|\.\d)/gi, ([, name, version]) => `${name} ${versionSaid(String(version))}`],
  [/#(\d{1,3}(?:,\d{3}){1,4})(?![\d,])/g, ([, n]) => `number ${numberSaid(String(n))}`],
  [/#(\d{1,18})\b/g, ([, n]) => `number ${asCode(String(n))}`],
  [/#(?=\p{L})/gu, ""],
];

function plural(said: string, many: string | undefined): string {
  return many === undefined ? said : said.endsWith("y") ? `${said.slice(0, -1)}ies` : `${said}${said.endsWith("x") ? "es" : "s"}`;
}

function versionSaid(version: string): string {
  return version.split(".").map((part, index) => (index === 0 && part === "0" ? "nought" : /^0+$/.test(part) ? singly(part) : withOh(part))).join(" point ");
}

const perSaid = (name: string) => `${/^hour/.test(name) ? "an" : "a"} ${name}`;
const pers: readonly Rule[] = [
  [/(?<=[\u00a3$\u20ac][\d.,]{1,12}|\dp|\d ?kcal) ?\/ ?(?=\d{1,4} ?(?:g|kg|ml|l|L|km)(?![\p{L}\p{N}]))/gu, " per "],
  [/(?<=[\u00a3$\u20ac][\d.,]{1,12}|\dp)\/[lL](?![\p{L}\p{N}])/gu, " a litre"],
  [/(?<=\p{L}|[\u00b0%])\/(sec|s|min|hour|hr|h|kWh)(?![\p{L}\p{N}])/gu, ([, name], at, whole) => (/(?:^|[^\p{L}])(?:B|b|[KMGTk]i?[Bb]|m|mm|cm|km|g|kg|l|L|ml|p|k|rev|GB|\u00b0|%|\u00b0C)$/u.test(whole.slice(Math.max(0, at - 6), at)) ? ` ${perSaid(perNames[String(name)])}` : `/${name}`)],
  [/(?<=\d ?(?:\p{L}{1,6}|%)?)\/(mo|mth|month|yr|year|day|wk|week|hr|hour|min|kg|night|person|mile|kWh|GB|TB|MB|litre)(?![\p{L}\p{N}])/gu, ([, name]) => ` ${perSaid(perNames[String(name)])}`],
];

const amountOf = (value: string | undefined) => Number(String(value).replace(/,/g, ""));

function dashSaid(from: string | undefined, to: string | undefined, dash: string | undefined, after = ""): string {
  if (/^ ?=/.test(after)) return " minus ";
  if (to === undefined || amountOf(from) <= amountOf(to) || !/^\s.\s$/.test(String(dash))) return " to ";
  return /^(?: \p{Ll}{1,12}){0,2} ?(?:=|(?:is|equals|leaves|makes|gives) ~?[\u00a3$\u20ac]?\d)/u.test(after) ? " minus " : ", ";
}

const coins: Readonly<Record<string, readonly [string, string, string, string]>> = { "\u00a3": ["pound", "pounds", "p", "p"], $: ["dollar", "dollars", "cent", "cents"], "\u20ac": ["euro", "euros", "cent", "cents"] };
const sizes: Readonly<Record<string, string>> = { k: "thousand", K: "thousand", m: "million", M: "million", mn: "million", bn: "billion", B: "billion", tn: "trillion" };
const signSaid = (sign: string | undefined) => (sign === "-" ? "minus " : sign === "+" ? "plus " : sign === "~" ? "about " : "");

function moneySaid(sign: string, amount: string, size: string | undefined, describes = false): string {
  const [one, plural, bit, bits] = coins[sign];
  const many = describes ? one : plural;
  if (size !== undefined) return `${numberSaid(amount)} ${sizes[size] ?? size} ${many}`;
  const [whole, after] = amount.replace(/,/g, "").split(".");
  const wholeSaid = counted(whole, one, many);
  if (after === undefined || Number(after) === 0) return wholeSaid;
  if (Number(whole) === 0) {
    const small = String(Number(`${(`${after}00`).slice(0, 2)}.${after.slice(2)}`));
    return `${numberSaid(small)} ${small === "1" || describes ? bit : bits}`;
  }
  return after.length > 2 ? `${numberSaid(amount)} ${many}` : `${wholeSaid} ${cardinal(Number(after.padEnd(2, "0")))}`;
}

const plain = "of|is|isn't|was|are|at|in|on|to|from|and|or|for|with|left|free|used|away|long|high|tall|deep|thick|apart|across|over|under|above|below|more|less|per|an?|the|if|when|then|but|so|now|today|each|every|remaining|total|out|up|down|off|as|than|by|it|that|this|would|will|should|can|might|has|had|have|max|maximum|min|minimum|later|early|late|ago|before|after|all|altogether|onto|into|through|around|about|because|until|till|while|instead|please|sir|plus|minus|only|too|again|already|right|ahead|behind|short|square|faster|slower|hotter|colder|cooler|warmer|lower|higher|closer|further|bigger|smaller|half|between";
const notDescribed = "you|we|he|she|they|I|who|my|your|his|her|our|their|and|back|went|came|cover|got|include|did|could|may|must|gone|missing|going|coming|owing|extra|cheaper|dearer|overdrawn|towards|worth|paid|due|sent|lent|spent|made|taken|given|found|lost|kept|brought|bought|fell|hit|ran|took|gave|felt|became|meant|still|just|also|never|always|soon|here|there|not|even|ever|once|twice";
const notNoun = String.raw`\p{L}{1,9}n['\u2019]t\b|\p{L}{0,20}[^\Wsuia]s\b(?! (?:is|are|was|were|isn['\u2019]t|aren['\u2019]t|wasn['\u2019]t|weren['\u2019]t|has|have|had|will|would)\b)`;
const beforeNoun = String.raw`(?= (?!(?:${plain}|${notDescribed})\b|\p{L}+(?:ed|ly)\b)\p{L})`;
const beforeThing = String.raw`(?= (?!(?:${plain}|${notDescribed})\b|\p{L}+(?:ed|ly)\b|${notNoun})\p{Ll})`;
const cashThing = String.raw`(?= (?:notes?|coins?|tickets?|vouchers?|gift cards?|budget|deposit)\b)`;
const amount = String.raw`([\u00a3$\u20ac])(${number})(?: ?(k|K|m|M|mn|bn|B|million|billion|thousand|trillion))?`;
const describing: Rule[1] = ([, sign, value, size]) => moneySaid(String(sign), String(value), size, true);

const money: readonly Rule[] = [
  [new RegExp(String.raw`(?<=\b(?:[Aa]n?|[Aa]nother|[Tt]he|[Yy]our|[Mm]y) )([\u00a3$\u20ac])(\d{1,3}(?:,\d{3})*|\d{1,9})( or | to |\s?[-\u2013\u2014]\s?)\1(\d{1,3}(?:,\d{3})*|\d{1,9})(?![\p{L}\p{N}.,])(?:${beforeThing}|${cashThing})`, "gu"), ([, sign, one, joins, two]) => `${numberSaid(String(one))}${/[a-z]/.test(String(joins)) ? joins : " to "}${moneySaid(String(sign), String(two), undefined, true)}`],
  [new RegExp(String.raw`([\u00a3$\u20ac])(${number})\s?(k|K|m|M|bn)(\s?[-\u2013\u2014]\s?)(?=\1(${number})\s?\3(.{0,40}))`, "gsu"), ([, sign, value, size, dash, next, after]) => `${moneySaid(String(sign), String(value), size)}${dashSaid(value, next, dash, after)}`],
  [new RegExp(String.raw`([\u00a3$\u20ac])(${number})(\s?[-\u2013\u2014]\s?)(?=\1(?:(${number})(.{0,40}))?)`, "gsu"), ([, sign, value, dash, next, after]) => `${moneySaid(String(sign), String(value), undefined)}${/^ ?(?:[kKmM]|bn|thousand|million|billion)\b/.test(after ?? "") ? " to " : dashSaid(value, next, dash, after)}`],
  [new RegExp(String.raw`(?<=\b[Aa]n? )${amount}${beforeNoun}`, "gu"), describing],
  [new RegExp(String.raw`(?<=\b(?:[Aa]nother|[Nn]ew|[Ee]ach|[Ee]very|[Oo]ne|[Aa]ny|[Nn]o|[Tt]he|[Yy]our|[Mm]y|[Tt]hat|[Tt]his|[Ii]ts|[Hh]is|[Hh]er|[Oo]ur|[Tt]heir) )${amount}${beforeThing}`, "gu"), describing],
  [new RegExp(String.raw`${amount}(?:${cashThing}|(?=-(?:an?|per)-))`, "gu"), describing],
  [new RegExp(String.raw`([\u00a3$\u20ac])(${number})\s?[-\u2013\u2014]\s?(${number})\s?(k|K|m|M|bn)(?![\p{L}\p{N}]|[.,]\d)`, "gu"), ([, sign, from, to, size]) => `${numberSaid(String(from))} to ${moneySaid(String(sign), String(to), size)}`],
  [new RegExp(String.raw`([\u00a3$\u20ac])(${number})\s?[-\u2013\u2014]\s?(${number})(?![\p{L}\p{N}]|[.,]\d)`, "gu"), ([, sign, from, to]) => `${numberSaid(String(from))} to ${moneySaid(String(sign), String(to), undefined)}`],
  [new RegExp(String.raw`(?:(?<![\p{L}\p{N}])([-+~])(?<!\S\s+-(?=\s))\s?)?(?:US)?([\u00a3$\u20ac])\s?([-+])?(${number})(?:\s?(k|K|m|M|mn|bn|B|tn|million|billion|thousand|trillion))?(?![\p{L}\p{N}]|\.\d)`, "gu"), ([, before, sign, after, amount, size]) => `${signSaid(before ?? after)}${moneySaid(String(sign), String(amount), size)}`],
  [new RegExp(String.raw`(?:(?<![\p{L}\p{N}])([-+~])(?<!\S\s+-(?=\s))\s?)?(?:US)?([\u00a3$\u20ac])\s?([-+])?(${number})(?!\.?\d)`, "gu"), ([, before, sign, after, amount]) => `${signSaid(before ?? after)}${moneySaid(String(sign), String(amount), undefined)} `],
  [new RegExp(String.raw`${alone}(${number}) ?(GBP|USD|EUR)${wordEnd}`, "gu"), ([, amount, name]) => moneySaid({ GBP: "\u00a3", USD: "$", EUR: "\u20ac" }[String(name)] ?? "\u00a3", String(amount), undefined)],
  [/(?<![\p{L}\p{N}])(240|360|480|720|1080|1440|2160|4320)([pi])(?![\p{L}\p{N}])/gu, ([, lines, kind]) => `${inPairs(String(lines))} ${String(kind).toUpperCase()}`],
  [new RegExp(String.raw`${alone}(${number})p${wordEnd}`, "gu"), ([, amount]) => `${numberSaid(String(amount))} p`],
];

type Unit = readonly [string, string, string];
const units: readonly Unit[] = [
  ["mph", "mile an hour", "miles an hour"], ["kph", "kilometre an hour", "kilometres an hour"], ["Mbps", "megabit a second", "megabits a second"], ["Gbps", "gigabit a second", "gigabits a second"], ["kbps", "kilobit a second", "kilobits a second"],
  ["GiB", "gigabyte", "gigabytes"], ["MiB", "megabyte", "megabytes"], ["KiB", "kilobyte", "kilobytes"], ["TiB", "terabyte", "terabytes"], ["GB", "gigabyte", "gigabytes"], ["MB", "megabyte", "megabytes"], ["KB", "kilobyte", "kilobytes"], ["kB", "kilobyte", "kilobytes"], ["TB", "terabyte", "terabytes"], ["Gb", "gigabit", "gigabits"], ["Mb", "megabit", "megabits"],
  ["kWh", "kilowatt hour", "kilowatt hours"], ["Wh", "watt hour", "watt hours"], ["mAh", "milliamp hour", "milliamp hours"], ["Ah", "amp hour", "amp hours"],
  ["kV", "kilovolt", "kilovolts"], ["mV", "millivolt", "millivolts"], ["V", "volt", "volts"], ["mA", "milliamp", "milliamps"], ["uA", "microamp", "microamps"], ["kW", "kilowatt", "kilowatts"], ["mW", "milliwatt", "milliwatts"], ["W", "watt", "watts"],
  ["k\u03a9", "kilohm", "kilohm"], ["K\u03a9", "kilohm", "kilohm"], ["M\u03a9", "megohm", "megohm"], ["\u03a9", "ohm", "ohms"], ["kohm", "kilohm", "kilohm"],
  ["nF", "nanofarad", "nanofarads"], ["uF", "microfarad", "microfarads"], ["pF", "picofarad", "picofarads"], ["mH", "millihenry", "millihenries"], ["uH", "microhenry", "microhenries"],
  ["GHz", "gigahertz", "gigahertz"], ["MHz", "megahertz", "megahertz"], ["kHz", "kilohertz", "kilohertz"], ["Hz", "hertz", "hertz"], ["dB", "decibel", "decibels"], ["rpm", "R P M", "R P M"], ["fps", "frame a second", "frames a second"], ["mpg", "mile to the gallon", "miles to the gallon"], ["psi", "P S I", "P S I"], ["kcal", "calorie", "calories"], ["AWG", "gauge", "gauge"], ["ppm", "part per million", "parts per million"], ["hPa", "hectopascal", "hectopascals"], ["mbar", "millibar", "millibars"], ["lx", "lux", "lux"],
  ["km\u00b2", "square kilometre", "square kilometres"], ["m\u00b2", "square metre", "square metres"], ["m\u00b3", "cubic metre", "cubic metres"], ["cm\u00b2", "square centimetre", "square centimetres"], ["cm\u00b3", "cubic centimetre", "cubic centimetres"], ["mm\u00b2", "square millimetre", "square millimetres"],
  ["km", "kilometre", "kilometres"], ["cm", "centimetre", "centimetres"], ["mm", "millimetre", "millimetres"], ["um", "micron", "microns"], ["nm", "nanometre", "nanometres"], ["ft", "foot", "feet"],
  ["mg", "milligram", "milligrams"], ["kg", "kilo", "kilos"], ["kgs", "kilo", "kilos"], ["g", "gram", "grams"], ["lbs?", "pound", "pounds"], ["oz", "ounce", "ounces"], ["ml", "millilitre", "millilitres"], ["cl", "centilitre", "centilitres"], ["[lL]", "litre", "litres"],
  ["ms", "millisecond", "milliseconds"], ["secs?\\b\\.?(?! \\p{Lu}|$)", "second", "seconds"], ["secs?", "second", "seconds"], ["mins?", "minute", "minutes"], ["hrs?", "hour", "hours"], ["h", "hour", "hours"], ["yrs?", "year", "years"], ["wks?", "week", "weeks"], ["tbsps?", "tablespoon", "tablespoons"], ["tsps?", "teaspoon", "teaspoons"], ["deg", "degree", "degrees"],
];
const unitNames = new Map<string, readonly [string, string]>(units.flatMap(([written, one, many]) => {
  const plain = written.split("\\b")[0];
  const spellings = plain === "[lL]" ? ["l", "L"] : plain.endsWith("s?") ? [plain.slice(0, -2), plain.slice(0, -1)] : [plain];
  return spellings.map((spelling) => [spelling, [one, many]] as const);
}));
const unitPattern = [...unitNames.keys()].sort((a, b) => b.length - a.length).join("|");
const describes = String.raw`(?= (?:\d[\d.]{0,6} ?(?:V|A|W|mm|GB|kg|m) )?(?:PSUs?|USB|DDR\d|radiators?|cards?|drives?|sticks?|laptops?|disks?|SSDs?|models?|versions?|spools?|reels?|rolls?|nozzles?|suppl(?:y|ies)|fans?|batter(?:y|ies)|chargers?|adapters?|plugs?|LEDs?|relays?|regulators?|resistors?|capacitors?|caps?|rails?|pins?|lines?|signals?|logic|hotend|cables?|filaments?|motors?|servos?|strips?|screws?|bolts?|holes?|tubes?|pipes?|rods?|bearings?|layers?|walls?|limit|zone|walk|drive|run|gap|bulbs?|heaters?|kettle|wait|delay|timer|break|call|video|clip|bed|screen|boards?)\b)`;
const named = String.raw`(?= (?:\d|(?!(?:${plain})\b|\p{L}+(?:ing|ed|ly)\b)\p{L}))`;
const determined = String.raw`(?<=\b(?:[Aa]n?|[Tt]he|[Yy]our|[Mm]y|[Oo]ne|[Tt]hat|[Tt]his|[Ii]ts|[Hh]is|[Aa]nother|[Nn]ew|[Ee]ach|[Ee]very) )`;
const inches = String.raw`(?=\s(?:TV|screen|monitor|display|tablet|panel|laptop|projector|pipe|wheel|LED|LCD|OLED|SSD|HDD|drive|disk|rack|bay|pizza)s?\b)`;

const timeUnit = /^(?:hour|minute|second|day|week|month|year)$/;

function measured(sign: string | undefined, from: string | undefined, value: string, one: string, many: string, describing: boolean): string {
  const name = describing ? one : many;
  if (from !== undefined) return `${signSaid(sign)}${numberSaid(from)} to ${numberSaid(value)} ${name}`;
  return `${signSaid(sign)}${timeUnit.test(one) && !describing ? halves(value, one, many) : value === "1" ? `one ${one}` : `${numberSaid(value)} ${name}`}`;
}

const lead = String.raw`(?:(?<![\p{L}\p{N}_.,:/])([-+~])(?<!\S\s+-(?=\s))\s?)?${alone}`;
const between = String.raw`(?:(${number})(?:\s?[-\u2013\u2014]\s?| to ))?`;
const placed = String.raw`(?<!\b(?i:bus|flat|coach|seat|gate|class|platform|stand|bay|room|option|part|section|junction|route|step|figure|unit|level|row|zone|grade|year|type|number) )`;
const afterDegrees = String.raw`(?= (?:turn|angle|bend|rotation|corner|elbow|heat|wash|bed|day|night|drop|rise|swing|difference)\b)`;

function degrees(sign: string | undefined, from: string | undefined, value: string, kind: string | undefined, one = false, second?: string): string {
  const scale = kind === "F" ? " Fahrenheit" : kind === "K" ? " kelvin" : "";
  const first = from === undefined ? "" : `${numberSaid(from)} to `;
  return `${signSaid(sign)}${first}${signSaid(second)}${numberSaid(value)} ${one || (value === "1" && from === undefined) ? "degree" : "degrees"}${scale}`;
}

const notStreet = String.raw`(?! (?:\p{Lu}[\p{L}'\u2019]{1,20} ){0,3}(?:(?:Street|St|Road|Rd|Lane|Ln|Avenue|Ave|Drive|Close|Court|Crescent|Terrace|Place|Way|Gardens|Grove|Row|Square|Mews)\b|\p{Lu}\p{Ll}{1,20}gate\b))`;

const kitchen = "tsps?|tbsps?|kg|g|mg|km|cm|mm|lbs?|oz|ml|cl|l|L|hrs?|mins?|secs?";
const spoken = "teaspoons?|tablespoons?|cups?|pints?|litres?|miles?|metres?|hours?|minutes?|days?|weeks?|months?|years?|pounds?|ounces?|kilos?|inch|inches";
const oneOf = (unit: string) => unitNames.get(unit)?.[0] ?? unit.replace(/ches$/, "ch").replace(/s$/, "");
const manyOf = (unit: string) => unitNames.get(unit)?.[1] ?? (unit.endsWith("s") ? unit : unit === "inch" ? "inches" : `${unit}s`);

function partOf(part: string, unit: string): string {
  const one = oneOf(unit);
  const named = `${/^(?:[aeiou]|hour)/.test(one) ? "an" : "a"} ${one}`;
  return part === "a half" ? `half ${named}` : `${part} of ${named}`;
}

const ageVerbs = "eat|go|pay|get|are|can|need|must|play|swim|travel|enter";
const hasAges = /\b(?:free|tickets?|club|discount|pass(?:es)?|jabs?|entry|kids|children|people|aged?)\b|\ds only\b/i;

function manyOfAge(age: string): string {
  return plural(cardinal(Number(age)), "s");
}

const softPlastic = "TPU|TPE|TPC|PEBA|[Ss]hore|[Hh]ardness";
const lengths = "mm|cm|km|m|ft|in";
const sizesFirst: readonly Rule[] = [
  [new RegExp(String.raw`${alone}(${number}) ?(mm|cm|km|m|ft) ?x ?(?=${number} ?\2${wordEnd})`, "gu"), "$1 x "],
  [new RegExp(String.raw`(?<=${alone}${number} ?(?:${lengths})) ?x ?(?=${number} ?(?:${lengths})${wordEnd})`, "gu"), " by "],
];

const measures: readonly Rule[] = [
  [new RegExp(String.raw`(?<=\b(?:${softPlastic})(?: (?:hardness|filament|is|of|at)){0,2} )(\d{2})([AD])${wordEnd}`, "gu"), ([, soft, scale]) => `${cardinal(Number(soft))} ${scale}`],
  [new RegExp(String.raw`(?<![\p{L}\p{N}.-])(\d{2})([AD])(?= (?:${softPlastic}|filament)\b)`, "gu"), ([, soft, scale]) => `${cardinal(Number(soft))} ${scale}`],
  [/(?<![\p{L}\p{N}])(PM|M)(\d{1,2}(?:\.\d{1,2})?)(?: ?x ?(\d{1,3}(?:\.\d{1,2})?)(?:mm)?)?(?![\p{L}\p{N}]|\.\d)/gu, ([, letter, size, long]) => `${spelt(String(letter))} ${numberSaid(String(size))}${long === undefined ? "" : ` by ${numberSaid(long)}`}`],
  [new RegExp(String.raw`(?<![\d/.,])(?:(\d{1,3}) )?(\d{1,2})\/(\d{1,2}) ?(?:of an? )?(${kitchen}|${spoken})(?![\p{L}\p{N}])(?! \p{L}{0,12}(?:pipe|bolt|nut|drill|socket|thread|screw))`, "gu"), ([all, whole, top, bottom, unit]) => {
    const part = partSaid(Number(top), Number(bottom));
    if (part === null || (whole === undefined && /^inch/.test(String(unit)))) return String(all);
    return whole === undefined ? partOf(part, String(unit)) : `${cardinal(Number(whole))} and ${part} ${manyOf(String(unit))}`;
  }],
  [/(?<![\d/.,])(\d{1,2})\/(\d{1,2}) (full|done|empty|complete|finished|gone|cooked|charged|used|left)\b/g, ([all, top, bottom, state]) => {
    const part = partSaid(Number(top), Number(bottom));
    return part === null ? String(all) : `${part.replace(/^an? (?=half)/, "")} ${state}`;
  }],
  [new RegExp(String.raw`${alone}(${number})\/(${number}) ?\u00b0 ?C?${wordEnd}`, "gu"), ([, one, two]) => `${numberSaid(String(one))} of ${numberSaid(String(two))} degrees`],
  [new RegExp(String.raw`${alone}(\d{1,2})st(?= \d{1,2} ?lbs?\b)`, "gu"), ([, stone]) => `${cardinal(Number(stone))} stone`],
  [/\b([Oo]ver|[Uu]nder)-(\d{1,2})s(?![\p{L}\p{N}])/gu, ([, before, age]) => `${before}-${manyOfAge(String(age))}`],
  [/(?<=\b[Tt]he )(over|under) (\d{1,2})s(?![\p{L}\p{N}])/gu, ([, before, age]) => `${before} ${manyOfAge(String(age))}`],
  [new RegExp(String.raw`(?<=\b(?:[Ff]or|[Aa]ll) )(over|under) (\d{1,2})s(?![\p{L}\p{N}])( (?:${ageVerbs})\b)?`, "gu"), ([all, before, age, verb], at, whole) => (verb !== undefined || hasAges.test(sentenceAt(whole, at)) ? `${before} ${manyOfAge(String(age))}${verb ?? ""}` : String(all))],
  [new RegExp(String.raw`(?<=^|[,;.] )([Oo]ver|[Uu]nder) (\d{1,2})s(?= (?:${ageVerbs}|free|only|won|win|lost)\b)`, "gu"), ([, before, age]) => `${before} ${manyOfAge(String(age))}`],
  [/(?<![\p{L}\p{N}])U(\d{2})s(?![\p{L}\p{N}])/gu, ([, age]) => `under-${manyOfAge(String(age))}`],
  [/(?<![\p{L}\p{N}.,])([2-9]|1\d|[2-9][02-9])st(?![\p{L}\p{N}])/gu, ([, stone]) => `${cardinal(Number(stone))} stone`],
  [/(?<![\p{L}\p{N}.,])(\d{1,3})\+(\d{1,2})(st|nd|rd|th)(?![\p{L}\p{N}])/gu, ([, whole, more]) => `${cardinal(Number(whole))} plus ${ordinal(Number(more))}`],
  [/(?<![\p{L}\p{N}.])(\d{1,3}(?:\.\d)?) ?GbE\b/gu, ([, speed]) => `${numberSaid(String(speed))} gigabit ethernet`],
  [/(?<=\d ?V)\/(?=\d{1,3}(?:\.\d{1,2})? ?m?A(?= \p{Ll}))/gu, " "],
  [/(?<=\d ?[mk]?V) ?\/ ?(?=\d[\d.,]{0,11} ?[kKM]?\u03a9)/gu, " over "],
  [new RegExp(String.raw`(?<=${alone}${number} ?(?:\u00b0 ?[CF]?|C|[KMGT]i?B)) ?\/ ?(?=-?${number} ?(?:\u00b0|(?:C|${unitPattern})${wordEnd}))`, "gu"), ", "],
  [new RegExp(String.raw`(?<=${alone}${number} ?(?:${unitPattern})) ?\/ ?(?=${number} ?(?:${unitPattern})${wordEnd})`, "gu"), " or "],
  [/(?<![\d/.,])1\/([248]) ?W(?![\p{L}\p{N}])/gu, ([, bottom]) => `${String(partSaid(1, Number(bottom))).replace(/^an? /, "")} watt`],
  [new RegExp(String.raw`${alone}(${number})\/(${number}) ?(${unitPattern})${wordEnd}`, "gu"), ([, one, two, unit]) => `${numberSaid(String(one))} out of ${counted(String(two), ...(unitNames.get(String(unit)) ?? (["", ""] as const)))}`],
  [new RegExp(String.raw`${lead}${between}([-+]?)(${number}) ?\u00b0 ?([CFK])?${afterDegrees}`, "gu"), ([, sign, from, second, value, kind]) => degrees(sign, from, String(value), kind, true, second)],
  [new RegExp(String.raw`${lead}${between}([-+]?)(${number}) ?\u00b0 ?([CFK])?${wordEnd}`, "gu"), ([, sign, from, second, value, kind]) => degrees(sign, from, String(value), kind, false, second)],
  [new RegExp(String.raw`${placed}${lead}${between}(\d{1,3}(?:\.\d{1,2})?)C${wordEnd}(?!-)${notStreet}`, "gu"), ([, sign, from, value]) => degrees(sign, from, String(value), undefined)],
  [new RegExp(String.raw`${lead}${between}(${number}) ?%`, "gu"), ([, sign, from, value]) => `${signSaid(sign)}${from === undefined ? "" : `${numberSaid(from)} to `}${numberSaid(String(value))} percent`],
  [new RegExp(String.raw`${alone}(\d{1,2}) ?x ?(${number}) ?([KMGT]B|m?Ah|k?W|V|k?g|m?l)${wordEnd}${describes}`, "gu"), ([, many, value, unit]) => `${cardinal(Number(many))} ${numberSaid(String(value))} ${unitNames.get(String(unit))?.[0] ?? unit}`],
  [new RegExp(String.raw`${alone}(${number}) ?x ?(${number})(?: ?x ?(${number}))?(?: ?(${unitPattern}|m))?${wordEnd}`, "gu"), ([, one, two, three, unit]) => {
    const all = [one, two, three].filter((part): part is string => part !== undefined);
    const screen = unit === undefined && three === undefined && all.every((part) => /^\d{3,4}$/.test(part)) && all.some((part) => part.length === 4);
    const name = unit === undefined ? "" : ` ${unit === "m" ? "metres" : (unitNames.get(unit)?.[1] ?? unit)}`;
    return `${all.map((part) => (screen ? inPairs(part) : numberSaid(part))).join(/^(?:m?g|kg|m?l|L|cl|[KMGT]B|m?Ah|k?Wh?)$/.test(unit ?? "") ? " times " : " by ")}${name}`;
  }],
  [new RegExp(String.raw`${lead}${between}(${number}) ?(${unitPattern})${wordEnd}${describes}`, "gu"), ([, sign, from, value, unit]) => measured(sign, from, String(value), ...(unitNames.get(String(unit)) ?? ["", ""]), true)],
  [new RegExp(String.raw`${lead}${between}(${number}) ?(${unitPattern})${wordEnd}(?= (?:RAM|memory|storage|VRAM|PSRAM|SRAM|water|milk|flour|sugar|butter|oil|rice|pasta|filament left)\b)`, "gu"), ([, sign, from, value, unit]) => `${measured(sign, from, String(value), ...(unitNames.get(String(unit)) ?? ["", ""]), false)} of`],
  [new RegExp(String.raw`${determined}(${number}) ?(${unitPattern})${wordEnd}${named}`, "gu"), ([, value, unit]) => `${numberSaid(String(value))} ${oneOf(String(unit))}`],
  [new RegExp(String.raw`(?<=\bvolt )(${number}) ?A${wordEnd}(?= \p{L})`, "gu"), ([, value]) => `${numberSaid(String(value))} amp`],
  [new RegExp(String.raw`${determined}(${number}) ?([Am])${wordEnd}${named}`, "gu"), ([, value, unit]) => `${numberSaid(String(value))} ${unit === "A" ? "amp" : "metre"}`],
  [new RegExp(String.raw`(?<=\b(?:[Tt]he|[Ee]arly|[Ll]ate|[Mm]id|[Ll]ow|[Hh]igh|[Hh]is|[Hh]er|[Mm]y|[Tt]heir|[Yy]our)[ -])([2-9]0)s${wordEnd}`, "gu"), ([, decade]) => `${cardinal(Number(decade)).slice(0, -1)}ies`],
  [new RegExp(String.raw`${lead}${between}(${number}) ?(${unitPattern}|s)${wordEnd}`, "gu"), ([, sign, from, value, unit]) => measured(sign, from, String(value), ...(unit === "s" ? (["second", "seconds"] as const) : (unitNames.get(String(unit)) ?? ["", ""])), false)],
  [new RegExp(String.raw`${placed}${lead}${between}(${number}) ?A${wordEnd}${describes}`, "gu"), ([, sign, from, value]) => measured(sign, from, String(value), "amp", "amps", true)],
  [new RegExp(String.raw`${placed}${lead}${between}(${number})A${wordEnd}(?!-)(?! \p{Lu}\p{Ll})`, "gu"), ([, sign, from, value]) => measured(sign, from, String(value), "amp", "amps", false)],
  [new RegExp(String.raw`(?<=\b(?:at|about|to|draws?|pulls?|needs?|gives?|max|of|supplies|rated) )(${number}) A${wordEnd}(?! \p{Ll})`, "gu"), ([, value]) => counted(String(value), "amp", "amps")],
  [new RegExp(String.raw`${lead}${between}(${number}) ?m${wordEnd}(?= (?:long|wide|high|tall|deep|away|apart|across|of|from|above|below|cables?|reels?|rolls?|strips?|tape|leads?|walk|down|up|run|a second)\b)`, "gu"), ([, sign, from, value], at, whole) => measured(sign, from, String(value), "metre", "metres", /^ (?:cable|reel|roll|strip|tape|lead|walk|run)/.test(whole.slice(whole.indexOf("m", at) + 1)))],
  [new RegExp(String.raw`(?<=\b(?:population|views|sales|worth|budget|audience)\b[^.;!?]{0,30} )(\d{1,4}(?:\.\d{1,3})?)m${wordEnd}`, "gu"), ([, value]) => `${numberSaid(String(value))} million`],
  [new RegExp(String.raw`${alone}(\d{1,4}(?:\.\d{1,3})?)m${wordEnd}(?= (?:people|views|users|viewers|downloads|copies|subscribers|followers|sales)\b)`, "gu"), ([, value]) => `${numberSaid(String(value))} million`],
  [new RegExp(String.raw`${lead}(\d{1,4}\.\d{1,3}) ?m${wordEnd}`, "gu"), ([, sign, value]) => measured(sign, undefined, String(value), "metre", "metres", false)],
  [new RegExp(String.raw`${alone}(\d{1,4}(?:\.\d{1,2})?) ?in${wordEnd}(?<=\din)`, "gu"), ([, value]) => counted(String(value), "inch", "inches")],
  [new RegExp(String.raw`${alone}(\d{1,3}(?:\.\d{1,2})?) ?["\u2033\u201d]${inches}`, "gu"), ([, value]) => `${numberSaid(String(value))} inch`],
  [new RegExp(String.raw`${alone}(\d{1,3}(?:\.\d{1,2})?)\u2033`, "gu"), ([, value]) => counted(String(value), "inch", "inches")],
  [/(?<![\p{L}\p{N}.])(\d{1,3})k(\d)(?![\p{L}\p{N}])/gu, ([, k, rest]) => `${cardinal(Number(k))} K ${cardinal(Number(rest))}`],
  [new RegExp(String.raw`${alone}(\d{1,3}(?:\.\d)?)[kK](?= (?:resistors?|pots?|pull-?ups?|pull-?downs?|potentiometers?|thermistors?|run|race|TV|video|screen|monitor)\b)`, "gu"), ([, value]) => `${numberSaid(String(value))} K`],
  [new RegExp(String.raw`${lead}${between}(${number})(k|M|bn|mn)${wordEnd}`, "gu"), ([, sign, from, value, size]) => `${signSaid(sign)}${from === undefined ? "" : `${numberSaid(from)} to `}${numberSaid(String(value))} ${sizes[String(size)]}`],
  [/(?<![\p{L}\p{N}.,/-])(\d{1,4}(?:\.\d)?)[-\u2013](\d{1,4}(?:\.\d)?)x(?![\p{L}\p{N}])/gu, ([, from, to]) => `${numberSaid(String(from))} to ${numberSaid(String(to))} times`],
  [/(?<![\p{L}\p{N}.-])(\d{1,4})x(?= (?!(?:faster|slower|quicker|cheaper|bigger|smaller|better|worse|more|less|as|is|was|the|speed|zoom|playback|a|an|per|real|daily|weekly|and|or|to|in|on|for|than|its|your|what)\b)\p{L})/gu, ([, value]) => numberSaid(String(value))],
  [/(?<![\p{L}\p{N}.-])(\d{1,4}(?:\.\d{1,2})?)x(?![\p{L}\p{N}])/gu, ([, value]) => `${numberSaid(String(value))} times`],
  [/(?<![\p{L}\p{N}.])x ?(\d{1,4})(?![\p{L}\p{N}])/gu, ([, value]) => `times ${numberSaid(String(value))}`],
];

const spellOut = new Set("PLA PETG ABS TPU TPE ASA PVA PTFE CNC STL FDM SSD HDD GPU CPU PSU USB HDMI NVME PCIE DDR LED RGB LCD DIY API URL HTML CSS SQL PWM GPIO SPI IMU ADC DAC NFC BLE RFID MQTT TCP UDP DNS VPN SSH FTP HTTP HTTPS DVD PCB IDE AMS MCP SDK TTS STT LLM TV BBC ITV LNER UK EU USA PC RTX GTX RX ESP ATR MOT IP IR AC DC HDR UTC NHS FAQ OS CLI UI CD GPS SMS RPM".split(" "));
const asWords = new Set(["SHH", "HMM", "HM", "PFFT", "PSST", "GRRR", "GRR", "TSK", "BRB", "MR", "MRS", "DR", "ST", "PM", "MM", "TH", "ND", "RD"]);

function acronymSaid(word: string): string {
  if (word === "AAA") return "triple A";
  if (word === "AA") return "double A";
  return spellOut.has(word) || (/^[B-DF-HJ-NP-TV-XZ]{2,5}$/.test(word) && !asWords.has(word)) ? spelt(word) : word;
}

function tokenSaid(token: string): string {
  return token
    .split("-")
    .flatMap((part) => part.match(/[A-Z]+|\d+/g) ?? [])
    .map((run) => (/\d/.test(run) ? (run.length > 4 ? inGroups(run) : inPairs(run)) : run.length === 1 || run.length > 5 ? run : /^[A-Z]*[AEIOU][A-Z]*$/.test(run) && run.length > 3 && !spellOut.has(run) ? run : spelt(run)))
    .join(" ");
}

function chipSaid(digits: string): string {
  if (digits.length !== 5) return inPairs(digits);
  const back = digits.slice(2);
  return `${cardinal(Number(digits.slice(0, 2)))} ${/^[1-9]00$/.test(back) ? cardinal(Number(back)) : inPairs(back)}`;
}

const tailSaid = (tail: string | undefined) => (tail === undefined || tail === "" ? "" : ` ${tail === "X3D" ? "X three D" : /^super$/i.test(tail) ? "super" : spelt(tail.toUpperCase())}`);
const exact: Readonly<Record<string, string>> = { NVMe: "N V M E", PCIe: "P C I E", "M.2": "M dot two", I2C: "I squared C", I2S: "I squared S", "H.264": "H two six four", "H.265": "H two six five", IMDb: "I M D B", JSON: "jason", JPEG: "jay-peg", JPG: "jay-peg", iOS: "I O S", macOS: "mac O S", "C++": "C plus plus", "R&D": "R and D", OAuth: "oh auth" };

const pinNames: Readonly<Record<string, string>> = { GND: "ground", VIN: "V I N", VBUS: "V bus", VSYS: "V sys", ADDR: "address", SDA: "S D A", XDA: "X D A", "3Vo": "three V O" };

const pins: readonly Rule[] = [
  [/(?<![\p{L}\p{N}_-])(GND|VIN|VBUS|VSYS|ADDR|SDA|XDA|3Vo)(?![\p{L}\p{N}_-]| number\b)/gu, ([, name]) => pinNames[String(name)] as string],
  [/(?<![\p{L}\p{N}_-])GP(\d{1,2})(?![\p{L}\p{N}_-]|\.\d)/gu, ([, pin]) => `G P ${cardinal(Number(pin))}`],
];

const holes: readonly Rule[] = [
  [/(?<![\p{L}\p{N}_.#/-])([a-j])([1-9]\d?) ?[-\u2013\u2014] ?([a-j])([1-9]\d?)(?![\p{L}\p{N}_/-]|\.\d)/gu, ([, row, from, last, to]) => `${String(row).toUpperCase()} ${cardinal(Number(from))} to ${String(last).toUpperCase()} ${cardinal(Number(to))}`],
  [/(?<![\p{L}\p{N}_.#/-])([a-j]|[tb][pn])([1-9]\d?)(?![\p{L}\p{N}_/-]|\.\d)/gu, ([, row, column]) => `${spelt(String(row).toUpperCase())} ${cardinal(Number(column))}`],
  [/\b([Rr]ow) ([b-hj]|[ai](?=\s*(?:[,.;:!?)]|$)|\s+(?:is|to|and|or)\b))(?![\p{L}\p{N}'\u2019]|\.\p{L})/gu, ([, word, row]) => `${word} ${String(row).toUpperCase()}`],
  [/\b([Rr]ows) ([a-j]) (to|and) ([a-j])(?![\p{L}\p{N}'\u2019]|\.\p{L})/gu, ([, word, from, join, to]) => `${word} ${String(from).toUpperCase()} ${join} ${String(to).toUpperCase()}`],
];

const models: readonly Rule[] = [
  [/(?<![\w.-])(NVMe|PCIe|M\.2|I2C|I2S|H\.26[45]|IMDb|JSON|JPE?G|iOS|macOS|C\+\+|OAuth)(?![\p{L}\p{N}])/gu, ([, name]) => exact[String(name)]],
  [/\b(RTX|GTX|RX|GT|Arc|Radeon|GeForce) ?(\d{3,4})(?: ?(Ti|SUPER|Super|XTX|XT|GRE))?(?: ?(Ti|SUPER|Super))?(?![\p{L}\p{N}])/gu, ([, name, digits, tail, more]) => `${acronymSaid(String(name))} ${inPairs(String(digits))}${tailSaid(tail)}${tailSaid(more)}`],
  [/(?<![\w.,\u00a3$\u20ac-])(\d{4})(?: ?(Ti|XTX|XT|GRE)| (Super|SUPER)(?! \p{Lu}\p{Ll}))(?: ?(Ti|SUPER|Super))?(?![\p{L}\p{N}])/gu, ([, digits, tail, wide, more]) => `${inPairs(String(digits))}${tailSaid(tail ?? wide)}${tailSaid(more)}`],
  [/(?<![\w.-])i([3579])[- ](\d{4,5})([A-Z]{0,2})(?![\p{L}\p{N}])/giu, ([, tier, digits, tail]) => `I ${cardinal(Number(tier))} ${chipSaid(String(digits))}${tailSaid(tail)}`],
  [/(?<![\w.-])i([3579])(?![\p{L}\p{N}])/gu, ([, tier]) => `I ${cardinal(Number(tier))}`],
  [/\b(Ryzen|Threadripper) ([3579]) (\d{4})(X3D|[A-Z]{0,2})(?![\p{L}\p{N}])/gu, ([, name, tier, digits, tail]) => `${name} ${cardinal(Number(tier))} ${inPairs(String(digits))}${tailSaid(tail)}`],
  [/(?<![\w-])(\d{4})(X3D|XT|X|G|K|KF)(?![\p{L}\p{N}-])/gu, ([, digits, tail]) => `${inPairs(String(digits))}${tailSaid(tail)}`],
  [/\besp(32|8266)(?:-([a-z]\d{1,2}))?(?![\p{L}\p{N}])/giu, ([, digits, kind]) => `E S P ${inPairs(String(digits))}${kind === undefined ? "" : ` ${tokenSaid(kind.toUpperCase())}`}`],
  [/(?<![\p{L}\p{N}_-]|\d\.)(?=[A-Z0-9-]{2,30}(?![\p{L}\p{N}_-]))(?=[0-9-]{0,30}[A-Z])(?=[A-Z-]{0,30}[0-9])([A-Z0-9]{1,12}(?:-[A-Z0-9]{1,12}){0,4})/gu, ([, token]) => tokenSaid(String(token))],
  [/(?<![\p{L}\p{N}_-])(?=[A-Z-]{0,30}[0-9])([A-Z][A-Z0-9]{1,11}\d)s(?![\p{L}\p{N}_-])/gu, ([, token]) => plural(tokenSaid(String(token)), "s")],
  [/(?<![\p{L}\p{N}_])([A-Z]{2,5})-([A-Z])(?![\p{L}\p{N}_-])/gu, ([, word, letter]) => `${acronymSaid(String(word))} ${letter}`],
  [/(?<![\p{L}\p{N}_&])([A-Z]{2,5})(s)?(?![\p{L}\p{N}_&])/gu, ([all, word, plural]) => {
    const said = acronymSaid(String(word));
    return said === word ? String(all) : `${said}${plural === undefined ? "" : /^(?:triple|double)/.test(said) ? "s" : "'s"}`;
  }],
];

const scoring = /\b(?:won|wins?|winning|lost|lose|losing|beat|beaten|drew|draws?|scored?|defeat|defeated|victory|lead|leads|led|leading|goals?|half[- ]time|full[- ]time|aggregate|extra time|penalties)\b/i;
const goals = (n: string) => (Number(n) === 0 ? "nil" : cardinal(Number(n)));
const scoreEnds = /^(?:\s*(?:[.,;:!?)\]"'\u201d\u2019]|$)| (?:to|at|against|in|on|by|with|after|before|and|or|but|from|away|up|down|win|wins|defeat|loss|victory|draw|lead|again|last|yesterday|today|tonight|home|so|now|then|there|this|already|overall|earlier|because|when|while|which|since|as|despite)\b| [\p{Lu}(\u2013\u2014-])/u;
const workingDay = (from: number, to: number) => from >= 7 && from <= 12 && to >= 1 && to <= 7;

const pairs: readonly Rule[] = [
  [/(?<![\p{L}\p{N}.,/-])((?:1[5-9]|20)\d\d)\s?[-\u2013/]\s?(\d\d)(?![\p{L}\p{N}/]|[.,-]\d)/gu, ([all, from, to]) => (Number(to) > Number(from) % 100 || Number(to) === (Number(from) + 1) % 100 ? `${yearSaid(String(from))} ${withOh(String(to))}` : String(all))],
  [/(?<![\p{L}\p{N}.,/-])((?:18|19|20)\d\d)\s?[-\u2013]\s?((?:18|19|20)\d\d)(?![\p{L}\p{N}/]|[.,-]\d)/gu, ([, from, to]) => `${yearSaid(String(from))} to ${yearSaid(String(to))}`],
  [/(?<![\p{L}\p{N}.,:/-])(\d{1,3})\s?[-\u2013]\s?(\d{1,3})(?![\p{N}:/%]|\p{L}|[.,]\d|[-\u2013]\d| ?=)/gu, ([all, one, two], at, whole) => {
    const [from, to] = [Number(one), Number(two)];
    const near = whole.slice(Math.max(0, at - 40), at + 40);
    const [before, after] = [whole.slice(0, at), whole.slice(at + String(all).length)];
    const nilFirst = from === 0 && (/^ down\b/.test(after) || (/\p{Lu}\p{Ll}+ $/u.test(before) && /^ (?!(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b)\p{Lu}\p{Ll}/u.test(after)));
    const scored = scoreEnds.test(after) && (scoring.test(near) || nilFirst || /^ loss\b/.test(after) || /\b(?:finish(?:ed|es)|ended) $/i.test(before));
    if (from === 1 && to === 1 && !scoring.test(near) && (/^(?:['\u2019]s\b| (?:meetings?|chat|call|session|catch-?up)\b)/.test(after) || (/^ with\b/.test(after) && /\b(?:an?|the|my|your|our|next|first|weekly) $/i.test(before)))) return "one to one";
    if (from === to) return from > 9 ? `${cardinal(from)} ${cardinal(to)}` : from === 0 ? "nil nil" : `${cardinal(from)} all`;
    if (from < to) return from < 20 && scored && !/\b(?:minutes?|hours?|days?|weeks?|times)\b/i.test(whole.slice(at, at + 20)) ? `${goals(String(one))} ${goals(String(two))}` : `${numberSaid(String(one))} to ${numberSaid(String(two))}`;
    return from < 20 && (scoring.test(near) || !workingDay(from, to)) ? `${goals(String(one))} ${goals(String(two))}` : `${numberSaid(String(one))} to ${numberSaid(String(two))}`;
  }],
  [new RegExp(String.raw`${alone}(${number})\s?[\u2013\u2014]\s?(${number})(?![\p{L}\p{N}]|[.,]\d)`, "gu"), ([, from, to]) => `${numberSaid(String(from))} to ${numberSaid(String(to))}`],
  [new RegExp(String.raw`(?<![\p{L}\p{N}.,:/-])(${number})-(${number})(?![\p{L}\p{N}-]|[.,]\d| ?=)`, "gu"), ([, from, to]) => `${numberSaid(String(from))} to ${numberSaid(String(to))}`],
  [/(?<![\d/.,:])(\d{1,4}):(\d{1,3})(?![\d:]|\.\d)/g, ([, one, two]) => `${numberSaid(String(one))} to ${numberSaid(String(two))}`],
  [new RegExp(String.raw`(?<![\d/.,])${number}(?:\/${number}){2,20}(?![\d/])`, "g"), ([all]) => String(all).split("/").map(numberSaid).join(", ")],
  [/(?<![\d/.,])(\d{1,3}) (\d{1,2})\/(\d{1,2})(?![\d/]|\.\d)/g, ([all, whole, top, bottom]) => {
    const part = partSaid(Number(top), Number(bottom));
    return part === null ? String(all) : `${cardinal(Number(whole))} and ${part}`;
  }],
  [/\b(step|page|part|question|episode|attempt|layer|plate|lesson|stage|day|slide|chapter|number) (\d{1,5})\/(\d{1,5})(?![\d/]|\.\d)/gi, ([, word, one, two]) => `${word} ${numberSaid(String(one))} of ${numberSaid(String(two))}`],
  [new RegExp(String.raw`(?<![\d/.,\p{L}])(${number})\/(${number})(?![\d/\p{L}]|\.\d)`, "gu"), ([, one, two], at, whole) => {
    const [top, bottom] = [Number(one), Number(two)];
    const odds = betting.test(whole);
    if (top !== bottom && bottom > 0 && !/[.,]/.test(`${one}${two}`) && (odds || (top > bottom && bottom < 10 && !/^ (?:stars?|on|for|marks?|rating)\b/i.test(whole.slice(at + `${one}/${two}`.length))))) return `${numberSaid(String(one))} to ${numberSaid(String(two))}`;
    const rated = /^ (?:stars?|on|for|marks?|rating)\b/i.test(whole.slice(at + String(one).length + String(two).length + 1));
    const part = rated ? null : partSaid(top, bottom);
    if (part !== null) return part;
    if (one === "9" && two === "11") return "nine eleven";
    return one === two && top >= 50 ? `${numberSaid(String(one))} ${numberSaid(String(two))}` : `${numberSaid(String(one))} out of ${numberSaid(String(two))}`;
  }],
];

const afterYear = String.raw`(?![\p{L}\p{N}%:/]|[.,]\d| ?(?:people|points|words|times|steps|metres|miles|pounds|calories|songs|files|lines|tokens|pieces|parts|things|requests|megabytes|gigabytes)\b)`;
const years: readonly Rule[] = [
  [new RegExp(String.raw`\b(in|since|until|till|by|before|after|during|year|early|mid|late|from|back in|to|spring|summer|autumn|winter|Christmas|Easter|season|circa) ((?:1[5-9]|20)\d\d)${afterYear}`, "giu"), ([, before, year]) => `${before} ${yearSaid(String(year))}`],
  [/(?<![\p{L}\p{N}.,:/\u00a3$\u20ac=+x-])((?:1[7-9]|20)\d\d)(?![\p{L}\p{N}%:/+]|[.,]\d|-\d| (?:(?!(?:is|was|has|its|this|as|plus|vs|versus|us|yes|sales|series|news|always|perhaps|across|classics?|across)\b)\p{Ll}+s|people|more|or more|of|times)\b)/gu, ([, year]) => yearSaid(String(year))],
  [/(?<![\p{L}\p{N}.,\u00a3$-])((?:19|20)\d\d)(?= (?:was|is|will|has|had|season|edition|budget|election|World Cup|Olympics)\b|['\u2019]s\b)/gu, ([, year]) => yearSaid(String(year))],
  [/(?<![\p{L}\p{N}.,])(\d{1,6})(?:st|nd|rd|th)(?![\p{L}\p{N}])/gu, ([, n]) => ordinal(Number(n))],
];

const tidyParts: readonly Rule[] = [
  [/\ban? (?=an? (?:half|third|quarter|fifth|sixth|eighth|tenth|sixteenth)\b)/gi, ""],
  [/\ba half (?=(?:an?|the|my|your|his|her|its|this|that|of)\b)/g, "half "],
];
const nextTo = String.raw`(?=[\p{L}\p{N}\u00a3$\u20ac(.-])`;
const symbols: readonly Rule[] = [
  [new RegExp(String.raw`(?<=^|[\s(])~ ?(?=[\p{L}\p{N}.])(?![^~]{0,60}[^~\s]~(?![\p{L}\p{N}]))`, "gu"), "about "],
  [new RegExp(String.raw`(?<=^|[\s(\p{N}\p{L}])\s?>= ?(?=[\p{N}\p{L}-])`, "gu"), " at least "],
  [new RegExp(String.raw`(?<=^|[\s(\p{N}\p{L}])\s?<= ?(?=[\p{N}\p{L}-])`, "gu"), " at most "],
  [/\s?(?:->|=>|-->)\s?/g, " to "],
  [/<-+/g, ", "],
  [/(?<=[\p{L}\p{N}]) > (?=\p{L})/gu, ", "],
  [/(?<=\d) - (?=[\d.]+ ?=)/g, " minus "],
  [/(?<=\d)-(?=[\d.]+ ?=)/g, " minus "],
  [/(?<=\d) ?[*\u00d7\u22c5] ?(?=\d)/g, " times "],
  [/(?<=\d) ?\u00f7 ?(?=\d)/g, " divided by "],
  [/ ?(?:!=|\u2260) ?/g, " isn't "],
  [/(?<=[\p{L}\p{N})]) ?=+ ?(?=[\p{L}\p{N}\u00a3$\u20ac(.-])/gu, " equals "],
  [/(?<=\d)\+(?= ?(?:only|rated)\b)/g, " plus"],
  [/(?<=\d)\+(?= ?\p{Ll}{3,})/gu, " or more"],
  [/(?<=\d)\+(?=\s*(?:[.,;!?)]|$))/g, " plus"],
  [new RegExp(String.raw`(?<=[\p{L}\p{N})]) ?\+ ?${nextTo}`, "gu"), " plus "],
  [/(?<=[\p{L}\p{N}])\+/gu, " plus"],
  [/ ?& ?/g, " and "],
  [/ ?@ ?(?=[\p{L}\p{N}\u00a3$\u20ac])/gu, " at "],
  [/(?<=\p{L}|\d)\^2(?!\d)/gu, " squared"],
  [/(?<=\p{L}|\d)\^3(?!\d)/gu, " cubed"],
  [/(?<=\p{Lu})\/(?=\p{Lu}(?!\p{Ll}))/gu, " "],
  [/(?<=\p{L}) ?\/ ?(?=\p{L})/gu, " or "],
  [/\b(see|visit) for (?=more\b|details\b|the\b|how\b)/gi, "$1 the link for "],
  [/\b(go|head) to (?=now\b|for\b|and (?!fro\b)|or\b|then\b)/gi, "$1 to the link "],
];

const soundsLikeVowel = String.raw`(?=(?:eight(?:h|een(?:th)?|y|ieth)?|eleven(?:th)?)(?![\p{L}])|[AEFHILMNORSX] (?:\p{Lu}(?![\p{L}])|\p{Ll}))`;
const startsWithA = /(?:^|[.!?:]\s+)["'\u201c\u2018(]*A\s/;

function withArticles(said: string, written: string): string {
  const opens = startsWithA.test(written);
  return said.replace(new RegExp(String.raw`(?<![\p{L}\p{N}])a (?=${soundsLikeVowel})`, "gu"), "an ").replace(new RegExp(String.raw`((?:^|[.!?:]\s+)["'\u201c\u2018(]*)A ${soundsLikeVowel}`, "gu"), (all, before: string) => (opens ? `${before}An ` : all));
}

const leftOver: readonly Rule[] = [
  [new RegExp(String.raw`(?<=^|[\s(,])-(?=${number}(?![\p{L}]))`, "gu"), "minus "],
  [new RegExp(String.raw`(?<=^|[\s(,])\+(?=\d)`, "gu"), "plus "],
  [new RegExp(String.raw`(?<![\p{L}\p{N}])(\d{1,6}\.\d{1,4})([A-Za-z])(?![\p{L}\p{N}])`, "gu"), ([, n, letter]) => `${numberSaid(String(n))} ${String(letter).toUpperCase()}`],
  [new RegExp(String.raw`(?<![\p{L}\p{N}]|\d\.)(${number})(?![\p{L}\p{N}]|\.\d|,\d{3}\p{L})`, "gu"), ([, n]) => numberSaid(String(n))],
  [/(?<![\p{L}\p{N}])\.(\d{1,12})(?![\p{L}\p{N}])/gu, ([, n]) => `point ${singly(String(n))}`],
  [/(?<=\p{Ll}{2})(\d{1,3})(?![\p{L}\p{N}])/gu, ([, n]) => ` ${numberSaid(String(n))}`],
  [/\u00b0/g, " degrees"],
  [/%/g, " percent"],
  [/\u00b2/g, " squared"],
  [/\u00b3/g, " cubed"],
  [/--+(?=\p{L})/gu, " "],
  [/[*_`|~^\\#=<>@\u00a7\u00b6\u00a9\u00ae\u2122\u2022\u00b7\u2191\u2193\u2713\u2714\u2717\u2718]+/g, " "],
  [/(?<![\p{L}\p{N}])(\d{1,4})([a-f])(?![\p{L}\p{N}])/gu, ([, n, letter]) => `${numberSaid(String(n))} ${String(letter).toUpperCase()}`],
  [/ ?\/ ?/g, ", "],
];

const fractionMarks: Readonly<Record<string, string>> = { "\u00bd": "1/2", "\u00bc": "1/4", "\u00be": "3/4", "\u2153": "1/3", "\u2154": "2/3", "\u215b": "1/8", "\u215c": "3/8", "\u215d": "5/8", "\u215e": "7/8" };

function plainMarks(text: string): string {
  return text
    .replace(/[\u00a0\u2007\u2009\u200a\u202f]/g, " ")
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, "")
    .replace(/[\u2010\u2011\u2212]/g, "-")
    .replace(/(?<![\p{L}\p{N}])x(?=[\u2080-\u2089])/gu, "X")
    .replace(/[\u2080-\u2089]/g, (mark) => String(mark.charCodeAt(0) - 0x2080))
    .replace(/(?<![\p{L}\p{N}_.,/\\)\]])\.(?=\d{1,2}(?:(?:mm|cm|kg|g|ml|V|A|W|s)(?![\p{L}\p{N}])|(?![\p{L}\p{N}]|\.\d)))/gu, "0.")
    .replace(/(\d)?([\u00bd\u00bc\u00be\u2153\u2154\u215b-\u215e])/g, (_, before: string | undefined, mark: string) => `${before === undefined ? "" : `${before} `}${fractionMarks[mark] ?? ""}`)
    .replace(/(?<=\d ?(?:mm|cm|km|m|ft|in)? ?)\u00d7(?= ?\d)|(?<=\d)\u00d7(?= \p{Lu})/gu, "x")
    .replace(/(?<=\d) [x\u00d7] (?=\p{Lu}\d)/gu, " ")
    .replace(/(?<=\d)\u00d7(?=[\s,.;:!?)]|$)/g, " times")
    .replace(/[\u00b5\u03bc](?=[AFHms])/g, "u")
    .replace(/\u2126/g, "\u03a9")
    .replace(/\u2248/g, "~")
    .replace(/\u2265/g, ">=")
    .replace(/\u2264/g, "<=")
    .replace(/[\u2192\u21d2]/g, "->")
    .replace(/\u2190/g, "<-");
}

const menuPath = /\b(?:settings|menu|options|preferences|tap|press|click|select|choose|go (?:in)?to|open)\b|\p{L} > \p{L}/iu;
const condition = /\b(?:if|when|while|until|unless)\b/i;

const compared: readonly Rule[] = [
  [/(?<![\d/.,:-])(\d{1,3} \d\/\d|\d{1,3}(?=\s?[-\u2013]\s?\d{1,3} \d\/\d))\s?[-\u2013]\s?(?=\d{1,3}(?! ?=))/g, "$1 to "],
  [/(?<=[\p{L}\p{N}]) > (?=(?:[2-6]G|[23]D|2FA|\d{1,2}(?:st|nd|rd|th))(?![\p{L}\p{N}]))/gu, ", "],
  [/(?<=(?<![\p{L}\p{N}])\p{Lu}[\p{L}\p{N}-]{1,30}) > (?=\d)/gu, ([all], at, whole) => (menuPath.test(sentenceAt(whole, at)) && !condition.test(sentenceAt(whole, at)) ? ", " : String(all))],
  [/(?<=^|[\s(])> ?(?=-?(?:\.?\d|[\u00a3$\u20ac]))/g, "more than "],
  [/(?<=^|[\s(])< ?(?=-?(?:\.?\d|[\u00a3$\u20ac]))/g, "less than "],
  [/(?<=[\p{L}\p{N}%\u00b0)]) ?> ?(?=-?(?:\.?\d|[\u00a3$\u20ac]))/gu, " more than "],
  [/(?<=[\p{L}\p{N}%\u00b0)]) ?< ?(?=-?(?:\.?\d|[\u00a3$\u20ac]))/gu, " less than "],
  [new RegExp(String.raw`(?<![\p{L}\p{N}.,/-])(${number})( ?\u00b0(?: ?[CFK])?)(\s?[-\u2013\u2014]\s?)(?=(${number}) ?\u00b0(?: ?[CFK])?(.{0,40}))`, "gsu"), ([, value, unit, dash, next, after]) => `${value}${unit}${dashSaid(value, next, dash, after)}`],
  [new RegExp(String.raw`(?<![\p{L}\p{N}.,/-])(${number})( ?)(%|k|K|M|bn|mm|cm|km|kg|g|ml|GB|MB|TB|V|mA|W|p)(\s?[-\u2013\u2014]\s?)(?=(${number}) ?\3(?![\p{L}\p{N}])(.{0,40}))`, "gsu"), ([, value, gap, unit, dash, next, after]) => `${value}${gap}${unit}${dashSaid(value, next, dash, after)}`],
];

const inOrder: readonly Rule[] = [...compared, ...sizesFirst, ...roman, ...names, ...shorts, ...dates, ...decades, ...times, ...codes, ...pers, ...money, ...measures, ...pins, ...models, ...holes, ...pairs, ...tidyParts, ...years, ...symbols, ...leftOver];

export function saidProperly(text: string, words: readonly SaidWord[] = starterWords): string {
  if (text.trim() === "") return text;
  return pausedWords(withArticles(applied(withWords(plainMarks(text), words), inOrder), text), cutOf(text));
}

export type Said = (text: string) => string;

export function saidWith(words: () => readonly SaidWord[]): Said {
  return (text) => withoutWakePhrase(saidProperly(text, words()));
}

async function* eachSaid(text: AsyncIterable<string>, said: Said): AsyncGenerator<string> {
  for await (const piece of text) yield said(piece);
}

export function sayingProperly(engine: SpeechEngine, words: () => readonly SaidWord[]): SpeechEngine {
  const said = saidWith(words);
  return {
    name: engine.name,
    sampleRate: engine.sampleRate,
    splitsSentences: engine.splitsSentences,
    speak: (text, signal) => engine.speak(eachSaid(text, said), signal),
    check: (signal) => engine.check(signal),
  };
}

export const warmLines: readonly string[] = ["It's 6.30, sir, and the \u00a35 ticket for 3 Jan at 14:20 is 10% off. Platform 4, about 21\u00b0C.", "It\u2019s 6.30, sir \u2014 and the \u00a35 ticket for 3 Jan at 14:20 is 10% off. Platform 4, about 21\u00b0C."];

export function warmSaid(words: readonly SaidWord[]): void {
  for (const line of warmLines) saidProperly(line, words);
}
