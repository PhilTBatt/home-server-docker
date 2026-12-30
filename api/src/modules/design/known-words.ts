import { knownParts, type KnownPart, type KnownSize, type SizeWay } from "./known.js";
import { designWords, mostRequest, type DesignParam } from "./scad.js";

export type AskFirst = "main" | "fit" | "all" | "never";
export const askFirst: AskFirst = "main";
export const askedForMs = 2 * 60_000;
export const stepPart = 0.15;
export const bigStepPart = 0.3;
export const leftOutSays = "You asked for something this part can't do, so I've left that out.";
export const vagueSays = "I can't go by words like big or small, so give me a size in millimetres if it isn't right.";
export const oneOnlySays = "That's one of them, so print as many as you need.";
export const oneNumberSays = "I need just one number for that.";
export const droppedSays = "OK, I've dropped that part.";

export const screwHoles: readonly { name: string; d: number; hole: number }[] = [
  { name: "M2", d: 2, hole: 2.4 },
  { name: "M2.5", d: 2.5, hole: 2.9 },
  { name: "M3", d: 3, hole: 3.4 },
  { name: "M4", d: 4, hole: 4.5 },
  { name: "M5", d: 5, hole: 5.5 },
];
export const screwsKnownSays = `I only know screw holes from ${screwHoles[0].name} to ${screwHoles[screwHoles.length - 1].name}. Say the hole's size in millimetres instead.`;

export type Draft = { part: KnownPart; values: Record<string, number>; guessed: string[]; screw: string | null; notes: string[]; noAsk: boolean };
export type Retry = { draft: Draft; size: KnownSize };
export type MakeRead = { read: "make"; draft: Draft; pointed: boolean } | { read: "failed"; says: string; retry: (Retry & { pointed: boolean }) | null } | { read: "unknown" };
export type ChangeRead = { read: "change"; values: Record<string, number>; says: string } | { read: "failed"; says: string } | { read: "unknown" };
export type AnswerRead = { read: "answer"; draft: Draft } | { read: "again"; says: string } | { read: "failed"; says: string; retry: Retry | null } | { read: "dropped" } | { read: "unknown" };

type NumUnit = "mm" | "deg" | "percent" | null;
type Num = { kind: "num"; value: number; unit: NumUnit; soft: boolean; aside?: true };
type Screw = { kind: "screw"; name: string; hole: number | null };
type Word = { kind: "word"; word: string; stem: string };
type Token = Num | Screw | Word | { kind: "stop" };
type Mention = { size: KnownSize; noun: boolean; plural: boolean; next: number };

const inMm: Readonly<Record<string, number>> = { mm: 1, mms: 1, mil: 1, mils: 1, mill: 1, mills: 1, millimetre: 1, millimetres: 1, millimeter: 1, millimeters: 1, cm: 10, cms: 10, centimetre: 10, centimetres: 10, centimeter: 10, centimeters: 10, inch: 25.4, inches: 25.4, m: 1000, metre: 1000, metres: 1000, meter: 1000, meters: 1000, foot: 304.8, feet: 304.8 };
const small: Readonly<Record<string, number>> = { zero: 0, nought: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const tens: Readonly<Record<string, number>> = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

const set = (words: string): ReadonlySet<string> => new Set(words.split(" "));
const adjectives = set("tall high long wide broad thick deep across round");
const fillers = set("please can could would will you me us i we id want need like make design model print create build get give draw up knock do the a an some my our your it its that thats this these those is be are to of at about around roughly approximately approx say maybe exactly just now ok okay so hey hi jarvis claude then also and with has have having for from by in on as which should let lets new another one 3d printed part piece thing something actually sorry um uh er well right im ive got there too size sized sizes total overall each all go goes going let's simple plain little basic");
const beforeNumber = set("of is at about around roughly approximately approx exactly maybe say to be thats its that are should as just only a an the");
const determiners = set("a an the my some another our your this that");
const edges = set("for with that which to so from on in at of because and when without shaped like but while if is called named about around saying");
const purposeEnds = set("with that and which but without called named shaped saying so");
const banned = set("where wheres what whats who when how why which turn play stop open close find buy order put show move delete remove cancel add remind search sell clean empty was did does dont not never no isnt tell read send is are start watch tidy fill wash bring fetch pause skip wheres has it");
const vagueWords = set("big bigger small smaller large larger tiny huge massive mini tall taller short shorter wide wider narrow narrower thick thicker thin thinner long longer deep deeper shallow shallower chunky chunkier");
const guessing = /^(?:i |im |just |well |oh |er |um |honestly )*(?:dont know|do not know|not sure|no idea|havent a clue|no clue|dunno|guess|you (?:choose|pick|decide|guess)|whatever|dont mind|up to you|the usual|usual|the default|default|standard|skip(?: it| that)?)(?: (?:it|that|one|please|size|sorry|then|just guess|you choose|you decide))*$/;
const guessRest = /^(?:i |im |just |well |oh |er |um |honestly |please |you )*(?:guess|choose|pick|decide|do|skip)(?: on)? (?:the rest|them all|all of them|the others|the other ones|all the rest|everything|everything else)(?: (?:of them|please|yourself|for me|then))*$/;
const guessIn = /\b(?:(?:guess|choose|pick|decide) (?:the rest|the others|everything else)|just guess|you (?:choose|pick|decide|guess)|usual sizes?|default sizes?|standard sizes?|normal sizes?)\b/;
const noneOf = /^(?:no |oh |its |it is |its just |just )*(?:round|none|no|nothing|fully round|completely round|it doesnt have one|it hasnt got one)$/;
const dropping = /^(?:oh |no |actually |just )*(?:never ?mind|cancel|forget|leave|drop|scrap|dont bother|no thanks|no thank you)(?: (?:it|that|about|about it|about that|the part|please|thanks|then))*$/;
const synonyms: readonly { words: readonly string[]; ways: readonly SizeWay[] }[] = [
  { words: ["tall", "high", "height"], ways: ["height", "thickness", "length"] },
  { words: ["wide", "broad", "width"], ways: ["width", "diameter", "length"] },
  { words: ["long", "length"], ways: ["length", "width", "height"] },
  { words: ["thick", "thickness"], ways: ["thickness", "height"] },
  { words: ["deep", "depth"], ways: ["length", "height"] },
  { words: ["across", "diameter", "round"], ways: ["diameter", "width"] },
];
const dimOrder: readonly SizeWay[] = ["width", "diameter", "length", "height", "thickness", "gap", "other"];
const overallWays: readonly SizeWay[] = ["width", "length", "height", "diameter"];
const comparatives: Readonly<Record<string, { bases: readonly string[]; sign: 1 | -1; loose?: true }>> = {
  taller: { bases: ["tall"], sign: 1 },
  higher: { bases: ["tall"], sign: 1, loose: true },
  lower: { bases: ["tall"], sign: -1, loose: true },
  shorter: { bases: ["tall", "long"], sign: -1 },
  wider: { bases: ["wide"], sign: 1 },
  narrower: { bases: ["wide"], sign: -1 },
  longer: { bases: ["long"], sign: 1 },
  thicker: { bases: ["thick"], sign: 1 },
  chunkier: { bases: ["thick"], sign: 1 },
  thinner: { bases: ["thick"], sign: -1 },
  slimmer: { bases: ["thick"], sign: -1 },
  deeper: { bases: ["deep"], sign: 1 },
  shallower: { bases: ["deep"], sign: -1 },
  bigger: { bases: [], sign: 1 },
  larger: { bases: [], sign: 1 },
  smaller: { bases: [], sign: -1 },
};
const changeFillers = set("make change set give use it its that this the to be a an please can could you will would i we want need id like of is at about around roughly just now ok okay jarvis actually so have has should as for with in on by say maybe let lets me bit little slightly touch tad lot much part design model one screw bolt fit");
const growing = set("add increase raise extend");
const shrinking = set("reduce decrease shrink cut take trim shave off");

export function stemOf(word: string): string {
  if (word === "shelves") return "shelf";
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(?:x|ch|sh|ss)es$/.test(word)) return word.slice(0, -2);
  return word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
}

function tidy(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function piecesOf(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\b(?:iphone|pixel|galaxy|smartphone)(?: ?s?\d{1,2}[a-z]?)?(?: (?:pro|max|plus|ultra|mini|xl))*\b/g, "phone")
    .replace(/\busb ?\d(?:\.\d)?\b/g, "usb")
    .replace(/\b(?:number|no\.?) ?(?=\d+ (?:wood )?(?:screw|bolt)s?\b)/g, " screwno ")
    .replace(/(^|[^\d.,])(\d{1,3}),(\d)(?= ?(?:mm|cm|mil|mill|millimet(?:re|er)s?|centimet(?:re|er)s?)\b)/g, "$1$2.$3")
    .replace(/(\d(?: ?(?:mm|cm|mil))?)\s*[-–—]\s*(?=\d)/g, "$1 to ")
    .replace(/½/g, " 1/2 ")
    .replace(/¼/g, " 1/4 ")
    .replace(/¾/g, " 3/4 ")
    .replace(/[’‘']/g, "")
    .replace(/×/g, " x ")
    .replace(/°/g, " degrees ")
    .replace(/%/g, " percent ")
    .replace(/(\d)\s*["”″]/g, "$1 inch ")
    .replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
    .replace(/(^|[^\d.])\.(\d)/g, "$10.$2")
    .replace(/(^|[^\da-z])[-−](?=\d)/g, "$1 minus ")
    .replace(/(\d)\s*x\s*(?=\d)/g, "$1 by ")
    .replace(/(\d)\s*x\s*(?=\d)/g, "$1 by ")
    .replace(/(\d(?:mm|cm|mil| mm| cm| mil)) ?x (?=\d)/g, "$1 by ")
    .replace(/(^|\s)(\d+(?:\.\d+)?)(mm|cm|mil|mill|m|inch|inches|in|deg)(?=\s|[,.;:!?]|$)/g, "$1$2 $3")
    .replace(/(^|[\s(])m\s?(\d+(?:\.\d+)?)(?=\s|[,.;:!?)]|$)/g, "$1 screwm $2")
    .replace(/[,;:!?()]|\.(?!\d)/g, " , ")
    .replace(/[^\p{L}\p{N}.,/]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter((piece) => piece !== "");
}

function wholeAt(pieces: readonly string[], at: number): { value: number; next: number; plain: boolean } | null {
  const first = pieces[at];
  if (first === undefined) return null;
  if (/^\d+(?:\.\d+)?$/.test(first)) return { value: Number(first), next: at + 1, plain: false };
  let value: number | null = null;
  let next = at;
  if (first in tens) {
    value = tens[first];
    next += 1;
    const unit = small[pieces[next] ?? ""];
    if (unit !== undefined && unit > 0 && unit < 10) {
      value += unit;
      next += 1;
    }
  } else if (first in small) {
    value = small[first];
    next += 1;
    if (value > 0 && value < 10 && (pieces[next] ?? "") in tens) {
      const rest = wholeAt(pieces, next);
      if (rest !== null) return { value: value * 100 + rest.value, next: rest.next, plain: false };
    }
  } else if ((first === "a" || first === "an") && pieces[at + 1] === "hundred") {
    value = 1;
    next += 1;
  }
  if (value === null) return null;
  if (pieces[next] === "hundred" && value > 0 && value < 10) {
    value *= 100;
    next += 1;
    const from = pieces[next] === "and" ? next + 1 : next;
    const rest = (pieces[from] ?? "") in tens || (pieces[from] ?? "") in small ? wholeAt(pieces, from) : null;
    if (rest !== null && rest.value < 100) return { value: value + rest.value, next: rest.next, plain: false };
  }
  return { value, next, plain: next === at + 1 && first === "one" };
}

function fractionAt(pieces: readonly string[], at: number): { value: number; next: number } | null {
  const slashed = /^(\d{1,2})\/(\d{1,2})$/.exec(pieces[at] ?? "");
  if (slashed !== null && Number(slashed[2]) > 0) return { value: Number(slashed[1]) / Number(slashed[2]), next: at + 1 };
  const from = pieces[at] === "a" ? at + 1 : at;
  if (pieces[from] === "half") return { value: 0.5, next: from + 1 };
  if (pieces[from] === "quarter") return { value: 0.25, next: from + 1 };
  if ((pieces[at] === "three" || pieces[at] === "3") && pieces[at + 1] === "quarters") return { value: 0.75, next: at + 2 };
  return null;
}

function unitAt(pieces: readonly string[], at: number): { unit: Exclude<NumUnit, null>; times: number; next: number } | null {
  const piece = pieces[at] ?? "";
  if (piece === "in") return pieces[at + 1] === undefined || pieces[at + 1] === "," || pieces[at + 1] === "by" || adjectives.has(pieces[at + 1]) || pieces[at + 1] in comparatives ? { unit: "mm", times: 25.4, next: at + 1 } : null;
  if (Object.hasOwn(inMm, piece)) return { unit: "mm", times: inMm[piece], next: at + 1 };
  if (["degree", "degrees", "deg"].includes(piece)) return { unit: "deg", times: 1, next: at + 1 };
  if (piece === "percent" || (piece === "per" && pieces[at + 1] === "cent")) return { unit: "percent", times: 1, next: at + (piece === "per" ? 2 : 1) };
  return null;
}

function numberAt(pieces: readonly string[], at: number): { token: Num; next: number } | null {
  const piece = pieces[at];
  if (piece === "minus") {
    const found = numberAt(pieces, at + 1);
    return found === null ? null : { token: { ...found.token, value: -found.token.value, soft: false }, next: found.next };
  }
  const loose = fractionAt(pieces, at);
  if (loose !== null) {
    let next = loose.next;
    if (pieces[next] === "of") next += 1;
    if (pieces[next] === "a" || pieces[next] === "an") next += 1;
    const unit = unitAt(pieces, next);
    if (unit !== null && unit.unit === "mm") return { token: { kind: "num", value: tidy(loose.value * unit.times), unit: "mm", soft: false }, next: unit.next };
    if (pieces[at].includes("/")) return { token: { kind: "num", value: tidy(loose.value), unit: null, soft: false }, next: loose.next };
    if (piece === "half" || piece === "quarter" || piece === "a") return null;
  }
  if (piece === "a" || piece === "an") {
    if (pieces[at + 1] === "couple" && pieces[at + 2] === "of" && unitAt(pieces, at + 3)?.unit === "mm") return { token: { kind: "num", value: 2 * (unitAt(pieces, at + 3)?.times ?? 1), unit: "mm", soft: false }, next: at + 4 };
    const unit = ["in", "m", "foot"].includes(pieces[at + 1]) ? null : unitAt(pieces, at + 1);
    if (unit !== null && unit.unit === "mm") {
      const more = pieces[unit.next] === "and" ? fractionAt(pieces, unit.next + 1) : null;
      return { token: { kind: "num", value: tidy((1 + (more?.value ?? 0)) * unit.times), unit: "mm", soft: false }, next: more?.next ?? unit.next };
    }
  }
  const whole = piece === "point" && (pieces[at + 1] ?? "") in small ? { value: 0, next: at, plain: false } : wholeAt(pieces, at);
  if (whole === null) return null;
  let { value, next } = whole;
  let soft = whole.plain;
  if (pieces[next] === "point") {
    let digits = "";
    let from = next + 1;
    while (((pieces[from] ?? "") in small && small[pieces[from]] < 10) || /^\d+$/.test(pieces[from] ?? "")) {
      digits += (pieces[from] in small ? String(small[pieces[from]]) : pieces[from]).slice(0, 3);
      from += 1;
    }
    if (digits !== "") {
      value = Number(`${value}.${digits}`);
      next = from;
      soft = false;
    }
  }
  const part = pieces[next] === "and" ? fractionAt(pieces, next + 1) : /^\d{1,2}\/\d{1,2}$/.test(pieces[next] ?? "") ? fractionAt(pieces, next) : null;
  if (part !== null) {
    value += part.value;
    next = part.next;
    soft = false;
  }
  const unit = unitAt(pieces, next);
  if (unit === null) return { token: { kind: "num", value: tidy(value), unit: null, soft }, next };
  const after = part === null && pieces[unit.next] === "and" ? fractionAt(pieces, unit.next + 1) : null;
  const joined = after !== null && unitAt(pieces, after.next) === null ? after : null;
  return { token: { kind: "num", value: tidy((value + (joined?.value ?? 0)) * unit.times), unit: unit.unit, soft: false }, next: joined?.next ?? unit.next };
}

function screwOf(d: number): Screw {
  const known = screwHoles.find((one) => one.d === d);
  return { kind: "screw", name: `M${d}`, hole: known?.hole ?? null };
}

export function tokensOf(text: string): Token[] {
  const pieces = piecesOf(text);
  const tokens: Token[] = [];
  let at = 0;
  while (at < pieces.length) {
    const piece = pieces[at];
    if (piece === "screwm" || ((piece === "m" || piece === "em" || piece === "metric") && wholeAt(pieces, at + 1) !== null)) {
      const size = numberAt(pieces, at + 1);
      if (size !== null && size.token.unit === null) {
        tokens.push(screwOf(size.token.value));
        at = size.next;
        continue;
      }
      if (piece === "screwm") {
        at += 1;
        continue;
      }
    }
    if (piece === "screwno") {
      tokens.push({ kind: "screw", name: "", hole: null });
      at += 2;
      continue;
    }
    const found = numberAt(pieces, at);
    if (found !== null) {
      if (/^inch(?:es)?$/.test(pieces[found.next - 1]) && /^(?:screen|display|phone|oled|lcd|tft|panel|monitor|tablet)s?$/.test(pieces[found.next] ?? "")) found.token.aside = true;
      const next = stemOf(pieces[found.next] ?? "");
      const machine = next === "machine" ? 1 : 0;
      const kind = stemOf(pieces[found.next + machine] ?? "");
      if (found.token.unit === "mm" && (kind === "screw" || kind === "bolt") && stemOf(pieces[found.next + machine + 1] ?? "") !== "hole") {
        tokens.push(screwOf(found.token.value));
        at = found.next + machine;
        continue;
      }
      tokens.push(found.token);
      at = found.next;
      continue;
    }
    tokens.push(piece === "," ? { kind: "stop" } : { kind: "word", word: piece === "x" && tokens.at(-1)?.kind === "num" ? "by" : piece, stem: stemOf(piece) });
    at += 1;
  }
  const counts = tokens.filter((token, index) => {
    const [before, after, one, two] = [tokens[index - 1], tokens[index + 1], tokens[index + 2], tokens[index + 3]];
    return token.kind === "num" && token.unit === null && Number.isInteger(token.value) && token.value >= 1 && token.value <= 12 && before?.kind !== "num" && (before?.kind !== "word" || before.word !== "by") && (after?.kind === "screw" || (after?.kind === "num" && after.unit === "mm")) && [one, two].some((word, at) => word?.kind === "word" && word.word !== word.stem && (at === 0 || (one.kind === "word" && one.word !== "by"))) && (two?.kind !== "num" || one?.kind !== "word" || one.word !== "by");
  });
  let later: NumUnit = null;
  for (let index = tokens.length - 1; index >= 0; index--) {
    const token = tokens[index];
    if (token.kind !== "num") {
      if (token.kind !== "word" || token.word !== "by") later = null;
      continue;
    }
    if (token.unit === null && later === "mm" && !counts.includes(token)) {
      const unit = pieces.findLast((piece) => Object.hasOwn(inMm, piece));
      token.value = tidy(token.value * (unit === undefined ? 1 : inMm[unit]));
      token.unit = "mm";
      token.soft = false;
    }
    later = token.unit;
  }
  return tokens;
}

function wordAt(tokens: readonly Token[], at: number): string {
  const token = tokens[at];
  return token?.kind === "word" ? token.word : "";
}

function phraseAt(tokens: readonly Token[], at: number, stems: readonly string[]): boolean {
  return stems.every((stem, index) => {
    const token = tokens[at + index];
    return token?.kind === "word" && token.stem === stem;
  });
}

const stemsOf = (words: string): string[] => words.toLowerCase().replace(/-/g, " ").split(/\s+/).map(stemOf);

function fitsUnit(size: KnownSize, unit: NumUnit): boolean {
  return unit === null || (unit === "mm" ? size.unit === "mm" : unit === "deg" ? size.unit === "deg" : false);
}

function mentionAt(tokens: readonly Token[], at: number, part: KnownPart, unit: NumUnit, loose: boolean): Mention | null {
  const token = tokens[at];
  if (token?.kind !== "word") return null;
  const plural = token.word !== token.stem;
  let best: { size: KnownSize; length: number } | null = null;
  for (const size of part.sizes) {
    if (!fitsUnit(size, unit)) continue;
    for (const words of [...size.words, size.label]) {
      const stems = stemsOf(words);
      const better = best === null || stems.length > best.length || (stems.length === best.length && unit === null && plural && size.unit === "" && best.size.unit !== "");
      if (better && phraseAt(tokens, at, stems)) best = { size, length: stems.length };
    }
  }
  if (best !== null) {
    const last = tokens[at + best.length - 1] as Word;
    return { size: best.size, noun: !adjectives.has(token.word) || best.length > 1, plural: last.word !== last.stem, next: at + best.length };
  }
  const group = synonyms.find((one) => one.words.includes(token.stem));
  if (group === undefined) return null;
  const fitting = part.sizes.filter((size) => fitsUnit(size, unit) && size.unit !== "");
  const size = fitting.find((one) => one.words.some((word) => group.words.includes(word))) ?? (loose ? group.ways : group.ways.slice(0, 1)).map((way) => fitting.find((one) => one.way === way)).find((one) => one !== undefined);
  return size === undefined ? null : { size, noun: !adjectives.has(token.word), plural: false, next: at + 1 };
}

function amountSays(size: DesignParam, value: number): string {
  const text = String(Math.round(value * 100) / 100);
  return size.unit === "mm" ? `${text} mm` : size.unit === "deg" ? `${text} degrees` : text;
}

const lower = (label: string): string => (/^\p{Lu}(?:\p{Ll}|\s|$)/u.test(label) ? label.replace(/^./u, (first) => first.toLowerCase()) : label).split(",")[0];

function listed(items: readonly string[]): string {
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function rangeFault(size: DesignParam, value: number): string | null {
  if (value < size.min || value > size.max) return `The ${lower(size.label)} can be from ${amountSays({ ...size, unit: "" }, size.min)} to ${amountSays(size, size.max)}, so ${amountSays(size, value)} won't work. Say another size.`;
  if (size.unit === "" && !Number.isInteger(value) && Number.isInteger(size.step)) return `The ${lower(size.label)} has to be a whole number.`;
  return null;
}

type Named = { part: KnownPart; from: number; to: number; used: Set<number>; length: number };

function namesOf(parts: readonly KnownPart[]): { part: KnownPart; stems: string[] }[] {
  return parts.flatMap((part) => [...new Set([part.title, ...part.names].map((name) => name.toLowerCase()))].flatMap((name) => {
    const stems = stemsOf(name);
    return stems.length === 2 ? [{ part, stems }, { part, stems: [stemOf(stems.join(""))] }] : [{ part, stems }];
  }));
}

const catalogueNames = namesOf(knownParts);

function endsWell(tokens: readonly Token[], at: number, part: KnownPart): boolean {
  const token = tokens[at];
  return token === undefined || token.kind !== "word" || fillers.has(token.word) || edges.has(token.word) || vagueWords.has(token.word) || mentionAt(tokens, at, part, null, true) !== null;
}

function nameIn(tokens: readonly Token[], parts: readonly KnownPart[]): Named | null {
  const names = parts === knownParts ? catalogueNames : namesOf(parts);
  let start = 0;
  while (start < tokens.length && (tokens[start].kind === "stop" || (fillers.has(wordAt(tokens, start)) && !names.some((name) => phraseAt(tokens, start, name.stems))))) start += 1;
  let end = start;
  while (end < tokens.length && tokens[end].kind !== "stop" && !edges.has(wordAt(tokens, end))) end += 1;
  let best: Named | null = null;
  for (let at = start; at < end; at++) {
    for (const { part, stems } of names) {
      if (phraseAt(tokens, at, stems) && endsWell(tokens, at + stems.length, part) && (best === null || stems.length >= best.length)) best = { part, from: at, to: at + stems.length, used: new Set(stems.map((_, index) => at + index)), length: stems.length };
      for (let split = 1; split < stems.length; split++) {
        const tail = stems.slice(split);
        const front = stems.slice(0, split);
        let after = at + tail.length;
        if (!phraseAt(tokens, at, tail) || wordAt(tokens, after) !== "for") continue;
        after += 1;
        while (determiners.has(wordAt(tokens, after))) after += 1;
        if (phraseAt(tokens, after, front) && endsWell(tokens, after + front.length, part) && (best === null || stems.length > best.length)) best = { part, from: at, to: at + tail.length, used: new Set([...tail.map((_, index) => at + index), ...front.map((_, index) => after + index)]), length: stems.length };
      }
    }
  }
  return best;
}

function anotherAt(tokens: readonly Token[], named: Named, parts: readonly KnownPart[]): number | null {
  const names = parts === knownParts ? catalogueNames : namesOf(parts);
  for (let at = Math.max(named.to, ...named.used) + 1; at < tokens.length - 1; at++) {
    if (wordAt(tokens, at) !== "and" || !determiners.has(wordAt(tokens, at + 1))) continue;
    if (names.some((name) => name.part !== named.part && phraseAt(tokens, at + 2, name.stems)) && mentionAt(tokens, at + 2, named.part, null, true) === null) return at;
  }
  return null;
}

function numSays(token: Num): string {
  return `${Math.round(token.value * 100) / 100}${token.unit === "mm" ? " mm" : token.unit === "deg" ? " degrees" : token.unit === "percent" ? " percent" : ""}`;
}

type Claims = { values: Map<KnownSize, number>; taken: { size: KnownSize; value: number }[]; unused: string[]; twice: KnownSize[]; screw: string | null; screwless: boolean; used: Set<number>; fault: string | null };

function claimsOf(tokens: readonly Token[], part: KnownPart, used: Set<number>, skip: ReadonlySet<number>, main: KnownSize | null): Claims {
  const claims: Claims = { values: new Map(), taken: [], unused: [], twice: [], screw: null, screwless: false, used: new Set(used), fault: null };
  const give = (size: KnownSize, value: number): void => {
    if (claims.values.has(size)) claims.twice.push(size);
    claims.values.set(size, value);
  };
  const content = (at: number): boolean => {
    const word = wordAt(tokens, at);
    return word !== "" && !claims.used.has(at) && !fillers.has(word) && !edges.has(word) && !vagueWords.has(word);
  };
  const loose: number[] = [];
  const runs = new Set<number>();
  for (let at = 0; at < tokens.length; at++) if (wordAt(tokens, at) === "by") for (const near of [at - 1, at - 2, at + 1]) if (tokens[near]?.kind === "num" && (near !== at - 2 || mentionAt(tokens, at - 1, part, null, true) !== null)) runs.add(near);
  tokens.forEach((token, at) => {
    if (token.kind === "screw") {
      const hole = part.sizes.find((size) => size.screw === true);
      claims.used.add(at);
      for (const next of [at + 1, at + 2]) if (["screw", "bolt", "machine"].includes(stemOf(wordAt(tokens, next)))) claims.used.add(next);
      if (hole === undefined) claims.screwless = true;
      else if (token.hole === null) claims.fault ??= screwsKnownSays;
      else {
        give(hole, token.hole);
        claims.screw = token.name;
      }
      return;
    }
    if (token.kind !== "num" || skip.has(at)) return;
    claims.used.add(at);
    if (main === null && (token.aside === true || wordAt(tokens, at - 1) === "not" || (wordAt(tokens, at + 1) === "to" && tokens[at + 2]?.kind === "num"))) {
      claims.unused.push(numSays(token));
      return;
    }
    if (tokens[at - 2]?.kind === "screw" && wordAt(tokens, at - 1) === "by") {
      const tall = part.sizes.find((size) => size.way === "height" && size.words.includes("long"));
      if (tall === undefined || ["screw", "bolt"].includes(stemOf(wordAt(tokens, at + 1)))) claims.unused.push(numSays(token));
      else give(tall, token.value);
      return;
    }
    const batch = tokens[at + 1];
    if (main === null && token.unit === null && (batch?.kind === "screw" || (batch?.kind === "num" && batch.unit === "mm")) && Number.isInteger(token.value) && token.value <= 12 && !runs.has(at + 1)) {
      const things = [at + 2, at + 3].map((near) => tokens[near]).find((near): near is Word => near?.kind === "word" && near.word !== near.stem);
      if (things !== undefined) {
        const count = part.sizes.find((size) => size.way === "count" && size.words.some((word) => stemOf(word) === things.stem));
        if (count === undefined) claims.unused.push(numSays(token));
        else give(count, token.value);
        return;
      }
    }
    let next = at + 1;
    while (["in", "of"].includes(wordAt(tokens, next))) next += 1;
    const right: Mention[] = [];
    for (let found = claims.used.has(next) ? null : mentionAt(tokens, next, part, token.unit, true); found !== null; found = claims.used.has(next) ? null : mentionAt(tokens, next, part, token.unit, true)) {
      right.push(found);
      next = found.next;
    }
    let before = at - 1;
    while (beforeNumber.has(wordAt(tokens, before))) before -= 1;
    let left: Mention | null = null;
    let leftFrom = before;
    for (let from = Math.max(0, before - 3); from <= before && left === null; from++) {
      const found = mentionAt(tokens, from, part, token.unit, true);
      const verb = wordAt(tokens, from) === "fits" || (wordAt(tokens, from) === "fit" && ["to", "that", "will", "which", "can"].includes(wordAt(tokens, from - 1)));
      if (found !== null && !verb && found.next === before + 1 && !claims.used.has(before)) {
        left = found;
        leftFrom = from;
      }
    }
    const noun = right.findLast((one) => one.noun) ?? null;
    let onward = next;
    while (beforeNumber.has(wordAt(tokens, onward))) onward += 1;
    const handsOn = right.length > 0 && tokens[onward]?.kind === "num" && left !== null;
    const useLeft = left !== null && (handsOn || right.length === 0 || (noun === null && left.noun));
    const chosen = useLeft ? left : (noun ?? right[0] ?? null);
    if (chosen === null && token.soft && main === null) return;
    const counted = !useLeft && token.unit === null && Number.isInteger(token.value) && right.length === 1 && chosen !== null && chosen.noun && chosen.plural && chosen.size.unit !== "";
    if (counted) {
      claims.unused.push(numSays(token));
      for (let index = at + 1; index < next; index++) claims.used.add(index);
      return;
    }
    const others = !useLeft && noun === null && chosen !== null && content(next) && main === null && purposeAt(tokens, at);
    const fitted = others ? part.sizes.find((size) => fitsUnit(size, token.unit) && !claims.values.has(size) && (size.fits === true || size.way === "gap")) : undefined;
    if (others && fitted === undefined) {
      claims.unused.push(numSays(token));
      for (let index = at + 1; index < next; index++) claims.used.add(index);
      return;
    }
    if (chosen !== null) {
      give(fitted ?? chosen.size, token.value);
      if (useLeft) for (let index = leftFrom; index < at; index++) claims.used.add(index);
      else for (let index = at + 1; index < next; index++) claims.used.add(index);
      return;
    }
    loose.push(at);
  });
  const run = loose.filter((at) => runs.has(at) && (tokens[at] as Num).unit !== "deg" && (tokens[at] as Num).unit !== "percent");
  const across = part.sizes.some((size) => size.way === "diameter" && size.fits !== true);
  const order = dimOrder.flatMap((way) => (way === "width" && across ? ["diameter" as const, way] : [way]));
  const dims = [...new Set(order.flatMap((way) => part.sizes.filter((size) => size.way === way && size.unit === "mm" && !claims.values.has(size) && !(way === "diameter" && size.fits === true))))].slice(0, run.length);
  const spans = run.map((at) => (tokens[at] as Num).value);
  const swapped = [dims[1], dims[0], ...dims.slice(2)];
  const fit = (sizes: readonly KnownSize[]) => sizes.every((size, index) => rangeFault(size, spans[index]) === null);
  const chosenDims = dims.length > 1 && !fit(dims) && fit(swapped) ? swapped : [...dims];
  const flat = chosenDims.slice(0, 2);
  if (flat.length === 2 && flat.every((size) => size.fits !== true) && flat.some((size) => size.way === "width") && flat.some((size) => size.way === "length")) {
    const longer = flat[0].way === "length" ? spans[0] >= spans[1] : spans[1] >= spans[0];
    const turned = [flat[1], flat[0], ...chosenDims.slice(2)];
    if (!longer && fit(turned.slice(0, 2))) chosenDims.splice(0, turned.length, ...turned);
  }
  run.forEach((_, index) => (chosenDims[index] === undefined ? claims.unused.push(`${spans[index]} mm`) : give(chosenDims[index], spans[index])));
  for (const at of loose) {
    if (run.includes(at)) continue;
    const token = tokens[at] as Num;
    const free = part.sizes.filter((size) => !claims.values.has(size) && fitsUnit(size, token.unit));
    const beside = content(at + 1) || content(at - 1);
    if (main !== null && !claims.values.has(main) && fitsUnit(main, token.unit)) {
      give(main, token.value);
      continue;
    }
    if (token.unit === null && beside) {
      const count = content(at + 1) && Number.isInteger(token.value) ? free.find((size) => size.way === "count") : undefined;
      if (count === undefined) claims.unused.push(numSays(token));
      else {
        give(count, token.value);
        claims.taken.push({ size: count, value: token.value });
      }
      continue;
    }
    if (token.unit === "percent") {
      claims.unused.push(numSays(token));
      continue;
    }
    const lengths = free.filter((size) => size.unit !== "" && (token.unit === "deg" || size.unit === "mm"));
    const ordered = [...(purposeAt(tokens, at) ? lengths.filter((size) => size.fits === true || size.way === "gap") : []), ...lengths];
    const size = ordered.find((one) => rangeFault(one, token.value) === null) ?? ordered[0];
    if (size === undefined) {
      claims.unused.push(numSays(token));
      continue;
    }
    give(size, token.value);
    claims.taken.push({ size, value: token.value });
  }
  return claims;
}

function purposeAt(tokens: readonly Token[], at: number): boolean {
  for (let index = at - 1; index >= 0; index--) {
    if (tokens[index].kind === "stop" || purposeEnds.has(wordAt(tokens, index))) return false;
    if (wordAt(tokens, index) === "for") return true;
  }
  return false;
}

function faultIn(claims: Claims): string | null {
  if (claims.fault !== null) return claims.fault;
  for (const [size, value] of claims.values) {
    const fault = rangeFault(size, value);
    if (fault !== null) return fault;
  }
  return null;
}

function notesOf(claims: Claims, part: KnownPart, left: number, vague: boolean, many: boolean): string[] {
  return [
    ...claims.taken.map(({ size, value }) => `I took ${amountSays(size, value)} as the ${lower(size.label)}.`),
    ...(claims.twice.length === 0 ? [] : [`You gave the ${lower(claims.twice[0].label)} twice, so I used the last one.`]),
    ...(claims.unused.length === 0 ? [] : [`I couldn't tell what the ${listed(claims.unused)} was for, so I've left it out.`]),
    ...(claims.screwless ? [`The ${lower(part.title)} has no screw hole to set, so I've left the screw out.`] : []),
    ...(left > 0 ? [leftOutSays] : []),
    ...(vague ? [vagueSays] : []),
    ...(many ? [oneOnlySays] : []),
  ];
}

export function readMake(request: string, parts: readonly KnownPart[] = knownParts): MakeRead {
  const cleaned = designWords(request, mostRequest);
  if (cleaned === null) return { read: "unknown" };
  const noAsk = guessIn.test(piecesOf(cleaned).join(" "));
  const text = noAsk ? piecesOf(cleaned).join(" ").replace(guessIn, " , ").replace(/screwm /g, "m") : cleaned;
  if (/^(?:i|we) have |^ive got |^weve got /.test(piecesOf(text).join(" "))) return { read: "unknown" };
  const tokens: Token[] = [];
  let many = false;
  for (const token of tokensOf(text)) {
    if (token.kind === "word" && token.word === "of" && ["set", "pair", "pack", "couple", "bunch", "handful"].includes(wordAt(tokens, tokens.length - 1))) {
      tokens.pop();
      many = true;
    } else tokens.push(token);
  }
  const named = nameIn(tokens, parts);
  if (named === null) return { read: "unknown" };
  const { part } = named;
  const another = anotherAt(tokens, named, parts);
  if (another !== null) tokens.length = another;
  let from = named.from;
  while (from > 0 && tokens[from - 1].kind !== "stop" && !determiners.has(wordAt(tokens, from - 1))) from -= 1;
  const skip = new Set<number>();
  const pointed = ["the", "this", "that"].includes(wordAt(tokens, from - 1));
  for (let at = 0; at < named.from; at++) {
    const word = wordAt(tokens, at);
    if (banned.has(word) || (at < from && word !== "" && !fillers.has(word))) return { read: "unknown" };
  }
  if (tokens.some((token, at) => token.kind === "word" && token.word in comparatives && (pointed || tokens.some((other) => other.kind === "num") || !vagueWords.has(token.word) || at > named.to))) return { read: "unknown" };
  for (let at = named.from - 1; at >= from; at--) {
    const token = tokens[at];
    if (token.kind === "num" && token.unit === null && Number.isInteger(token.value) && !["a", "an"].includes(wordAt(tokens, at - 1)) && wordAt(tokens, at - 1) !== "by" && mentionAt(tokens, at + 1, part, null, true) === null) {
      const last = tokens[named.to - 1];
      if (token.value === 1 || (last?.kind === "word" && last.word !== last.stem)) {
        skip.add(at);
        if (token.value !== 1) many = true;
      }
    }
  }
  const claims = claimsOf(tokens, part, named.used, skip, null);
  const fault = faultIn(claims);
  const itsWords = new Set(part.sizes.flatMap((size) => [size.label, ...size.words]).flatMap(stemsOf));
  let left = another === null ? 0 : 1;
  let vague = false;
  tokens.forEach((token, at) => {
    if (token.kind !== "word" || claims.used.has(at) || fillers.has(token.word)) return;
    const word = token.word;
    if (vagueWords.has(word) && tokens[at - 1]?.kind === "num") return;
    if (vagueWords.has(word)) vague = true;
    else if (word === "without" || word === "no" || word === "not") left += 1;
    else if (edges.has(word) || purposeAt(tokens, at)) return;
    else if ((itsWords.has(token.stem) || mentionAt(tokens, at, part, null, true) !== null) && !["without", "no", "not"].includes(wordAt(tokens, at - 1))) return;
    else left += 1;
  });
  if (left > named.length + claims.values.size + 1) return { read: "unknown" };
  const draft: Draft = { part, values: Object.fromEntries([...claims.values].map(([size, value]) => [size.name, value])), guessed: [], screw: claims.screw, notes: notesOf(claims, part, left, vague, many), noAsk };
  if (fault !== null) {
    const wrong = [...claims.values].filter(([size, value]) => rangeFault(size, value) !== null).map(([size]) => size);
    if (claims.fault !== null || wrong.length !== 1) return { read: "failed", says: fault, retry: null };
    const values = Object.fromEntries(Object.entries(draft.values).filter(([name]) => name !== wrong[0].name));
    const kept = { ...claims, taken: claims.taken.filter((one) => one.size !== wrong[0]), twice: claims.twice.filter((one) => one !== wrong[0]) };
    return { read: "failed", says: fault, retry: { draft: { ...draft, values, notes: notesOf(kept, part, left, vague, many) }, size: wrong[0], pointed } };
  }
  return { read: "make", pointed, draft };
}

export function toAsk(draft: Draft, first: AskFirst = askFirst): KnownSize | null {
  if (first === "never" || draft.noAsk) return null;
  return draft.part.sizes.find((size) => !Object.hasOwn(draft.values, size.name) && !draft.guessed.includes(size.name) && (first === "all" || (first === "main" ? size.ask !== null : size.fits === true))) ?? null;
}

export function questionOf(size: KnownSize): string {
  return size.ask ?? `What should the ${lower(size.label)} be?`;
}

function screwsMeant(tokens: readonly Token[], part: KnownPart): Token[] {
  const onSize = (at: number): boolean => {
    const word = wordAt(tokens, at);
    return word !== "" && !["screw", "bolt"].includes(stemOf(word)) && mentionAt(tokens, at, part, null, true) !== null;
  };
  return tokens.map((token, at) => {
    if (token.kind !== "num" || token.unit !== null || wordAt(tokens, at - 1) === "by" || onSize(at + 1)) return token;
    let before = at - 1;
    while (beforeNumber.has(wordAt(tokens, before))) before -= 1;
    return !onSize(before) && (Number.isInteger(token.value) || screwHoles.some((one) => one.d === token.value)) ? screwOf(token.value) : token;
  });
}

function severalAt(cleaned: string, draft: Draft, size: KnownSize): AnswerRead | null {
  const { part } = draft;
  const left = part.sizes.filter((one) => !Object.hasOwn(draft.values, one.name) && !draft.guessed.includes(one.name));
  let failed: AnswerRead | null = null;
  for (const sizes of left.length === part.sizes.length ? [left] : [left, part.sizes]) {
    const whole = readMake(`a ${part.names[0]} ${cleaned}`, [{ ...part, sizes }]);
    if (whole.read === "make" && Object.hasOwn(whole.draft.values, size.name) && whole.draft.notes.length === 0) return { read: "answer", draft: { ...draft, values: { ...draft.values, ...whole.draft.values }, screw: whole.draft.screw ?? draft.screw } };
    if (whole.read === "failed" && whole.retry !== null && whole.retry.draft.notes.length === 0) {
      const { values, screw } = whole.retry.draft;
      failed = { read: "failed", says: whole.says, retry: { draft: { ...draft, values: { ...draft.values, ...values }, screw: screw ?? draft.screw }, size: whole.retry.size } };
    }
  }
  return failed;
}

export function readAnswer(request: string, draft: Draft, size: KnownSize): AnswerRead {
  const cleaned = designWords(request, mostRequest);
  if (cleaned === null) return { read: "unknown" };
  const plain = piecesOf(cleaned).filter((piece) => piece !== ",").join(" ");
  if (dropping.test(plain)) return { read: "dropped" };
  if (guessRest.test(plain)) return { read: "answer", draft: { ...draft, noAsk: true } };
  if (guessing.test(plain)) return { read: "answer", draft: { ...draft, guessed: [...draft.guessed, size.name] } };
  if (size.min === 0 && noneOf.test(plain)) return { read: "answer", draft: { ...draft, values: { ...draft.values, [size.name]: 0 } } };
  const tokens = size.screw === true ? screwsMeant(tokensOf(cleaned), draft.part) : tokensOf(cleaned);
  const numbers = tokens.filter((token) => token.kind === "num" || token.kind === "screw").length;
  if (numbers === 0) return { read: "unknown" };
  if (size.way !== "hole" && tokens.some((token, at) => token.kind === "num" && wordAt(tokens, at + 1) === "by" && tokens[at + 2]?.kind === "num")) {
    const several = severalAt(cleaned, draft, size);
    if (several !== null) return several;
  }
  const claims = claimsOf(tokens, draft.part, new Set(), new Set(), size);
  const answering = set("its it is or between erm hmm about around roughly approximately approx maybe say just um uh er well i think probably like the a an be make to exactly please in and by thats one use for screw bolt ok okay with around so case");
  if (claims.screwless || tokens.some((token, at) => token.kind === "word" && !claims.used.has(at) && !answering.has(token.word))) return { read: "unknown" };
  const lone = tokens.every((token) => token.kind !== "word" || !["at", "for"].includes(token.word) || tokens.some((other) => other.kind === "screw"));
  if (!lone || (claims.taken.length + claims.unused.length > 0 && tokens.some((token) => token.kind === "num" && (token.unit === "deg" || token.unit === "percent")))) return { read: "unknown" };
  if (claims.unused.length > 0 || claims.taken.length > 0 || claims.twice.length > 0) return { read: "again", says: `${oneNumberSays} ${questionOf(size)}` };
  const fault = faultIn(claims);
  const wrong = [...claims.values.keys()].filter((one) => rangeFault(one, claims.values.get(one) ?? 0) !== null);
  const heard = { ...draft, values: { ...draft.values, ...Object.fromEntries([...claims.values].filter(([one]) => !wrong.includes(one)).map(([one, value]) => [one.name, value])) }, screw: claims.screw ?? draft.screw };
  if (fault !== null) return { read: "failed", says: fault, retry: claims.fault === null && wrong.length === 1 ? { draft: heard, size: wrong[0] } : null };
  if (claims.values.size === 0) return { read: "unknown" };
  return { read: "answer", draft: heard };
}

function withScrew(part: KnownPart, size: KnownSize, value: number, screw: string | null): string {
  const text = amountSays(size, value);
  return size.screw === true && screw !== null && screwHoles.find((one) => one.name === screw)?.hole === value && part.sizes.find((one) => one.screw === true) === size ? `${text} for an ${screw}` : text;
}

type Sizes = Readonly<Record<string, number>>;
export const realSizes: Readonly<Record<string, Readonly<Record<string, (sizes: Sizes) => number>>>> = {
  spacer: { width: ({ width, hole }) => Math.max(width, hole + 2.4) },
  knob: { width: ({ width, shaft, fit }) => Math.max(width, shaft + fit + 8), flat: ({ flat, shaft }) => (flat > 0 ? Math.min(shaft, Math.max(flat, shaft * 0.5)) : flat) },
  "cable-clip": { width: ({ width, hole }) => Math.max(width, 2 * hole + 2.4) },
  "screen-frame": { rim: ({ rim, hole }) => Math.max(rim, hole + 3.2), lip: ({ lip, width, height }) => Math.min(lip, Math.min(width, height) / 2 - 3) },
  foot: { width: ({ width, head, hole }) => Math.max(width, (Math.max(head, hole + 1.5) + 3) / 0.8), head: ({ head, hole }) => Math.max(head, hole + 1.5) },
  "wall-hook": { width: ({ width, hole }) => Math.max(width, 2 * hole + 2.4) },
  "shelf-bracket": { width: ({ width, thick, hole }) => Math.max(width, thick + 2 * hole + 2.4) },
  "ring-holder": { height: ({ height, hole }) => Math.max(height, 2 * hole + 2.4) },
  wheel: { flat: ({ flat, axle }) => (flat > 0 ? Math.min(axle, Math.max(flat, axle * 0.5)) : flat) },
  "l-bracket": { width: ({ width, hole }) => Math.max(width, 1.5 * hole + 2.4), count: ({ count, height, length, thick, hole }) => Math.max(1, Math.min(count, Math.floor((Math.min(height, length) - thick - 2) / (hole + 2.4)))) },
};

function realSays(part: KnownPart, values: Sizes, before: Sizes | null = null): string[] {
  const all = (some: Sizes): Sizes => Object.fromEntries(part.sizes.map((size) => [size.name, some[size.name] ?? size.value]));
  const now = all(values);
  return part.sizes.flatMap((size) => {
    const real = realSizes[part.id]?.[size.name];
    if (real === undefined) return [];
    const came = tidy(real(now));
    if (!Number.isFinite(came) || Math.abs(came - now[size.name]) < 0.005 || (before !== null && now[size.name] === all(before)[size.name] && came === tidy(real(all(before))))) return [];
    return [`At those sizes the ${lower(size.label)} had to come out at ${amountSays(size, came)}.`];
  });
}

export function madeSays(draft: Draft): string {
  const { part, values } = draft;
  const said = part.sizes.filter((size) => Object.hasOwn(values, size.name)).map((size) => `${lower(size.label)} ${withScrew(part, size, values[size.name], draft.screw)}`);
  const rest = part.sizes.filter((size) => !Object.hasOwn(values, size.name));
  const measure = rest.filter((size) => size.fits === true);
  const usual = rest.filter((size) => size.fits !== true);
  const title = lower(part.title);
  const few = usual.length <= 2 || (said.length === 0 && measure.length === 0 && usual.length <= 3);
  const known = (sizes: readonly KnownSize[]) => listed(sizes.map((size) => `${lower(size.label)} at ${amountSays(size, size.value)}`));
  return [
    said.length === 0 ? `I've made the ${title} at its usual sizes${usual.length === 0 ? "" : `${few ? ": " : ", like "}${listed((few ? usual : usual.slice(0, 2)).map((size) => `${lower(size.label)} ${amountSays(size, size.value)}`))}`}.` : `I've made the ${title}: ${listed(said)}.`,
    ...(measure.length === 0 ? [] : [`I guessed the ${known(measure)}, so measure ${measure.length > 1 ? "them" : "that"} before you print.`]),
    ...(usual.length === 0 || said.length === 0 ? [] : few ? [`I guessed the ${known(usual)}.`] : [`The other ${usual.length} sizes are my guesses, like the ${known(usual.slice(0, 1))}.`]),
    ...realSays(part, values),
    ...draft.notes,
  ].join(" ");
}

type Now = { part: KnownPart; values: Readonly<Record<string, number>> };
type Op = { size: KnownSize; value: number; screw?: string; edge?: "most" | "least" } | { fails: string };

function stepped(size: KnownSize, now: number, by: number): Op {
  const grid = (value: number) => tidy(size.min + Math.round((value - size.min) / size.step) * size.step);
  const move = Math.max(size.step, Math.abs(now * by));
  const wanted = grid(by > 0 ? now + move : now - move);
  const value = Math.min(size.max, Math.max(size.min, wanted));
  if (value === now) return { fails: `The ${lower(size.label)} is already as ${by > 0 ? "big" : "small"} as it goes, at ${amountSays(size, now)}.` };
  return { size, value, ...(value !== wanted || value === size.max || value === size.min ? { edge: by > 0 ? "most" as const : "least" as const } : {}) };
}

function clauseOps(clause: readonly Token[], now: Now, names: readonly (readonly string[])[]): Op[] | null {
  const { part, values } = now;
  const nums: { at: number; token: Num }[] = [];
  const mentions: { mention: Mention; at: number }[] = [];
  let screw: Screw | null = null;
  let compared: (typeof comparatives)[string] | null = null;
  let times: number | null = null;
  let whole = false;
  let sign: 1 | -1 | 0 = 0;
  let verb = false;
  let much = false;
  let homeless = false;
  const hint: NumUnit = clause.some((token) => (token.kind === "num" && token.unit === "mm") || (token.kind === "word" && Object.hasOwn(comparatives, token.word))) ? "mm" : clause.some((token) => token.kind === "num" && token.unit === "deg") ? "deg" : null;
  for (let at = 0; at < clause.length; at++) {
    const token = clause[at];
    if (token.kind === "stop") continue;
    if (token.kind === "num") {
      if (!token.soft) nums.push({ at, token });
      continue;
    }
    if (token.kind === "screw") {
      if (screw !== null) return null;
      screw = token;
      continue;
    }
    const { word } = token;
    if (Object.hasOwn(comparatives, word)) {
      if (compared !== null) return null;
      compared = comparatives[word];
      continue;
    }
    if (word === "twice" || word === "double" || word === "triple" || word === "half" || word === "times") {
      const last = nums.at(-1);
      if (times !== null || (word === "times" && (last === undefined || last.at !== at - 1 || last.token.unit !== null))) return null;
      times = word === "half" ? 0.5 : word === "triple" ? 3 : word === "times" ? (nums.pop()?.token.value ?? 1) : 2;
      continue;
    }
    if (growing.has(word) || shrinking.has(word)) {
      if (sign !== 0 && !(word === "off" && sign === -1)) return null;
      sign = growing.has(word) ? 1 : -1;
      verb = word !== "add" && word !== "take" && word !== "off";
      continue;
    }
    if (word === "more" || word === "less") {
      if (sign !== 0) return null;
      sign = word === "more" ? 1 : -1;
      verb = true;
      continue;
    }
    if (word === "lot" || word === "much") {
      much = true;
      continue;
    }
    if (word === "big" || word === "size" || word === "large") {
      whole = true;
      continue;
    }
    const phrase = names.find((stems) => phraseAt(clause, at, stems));
    if (phrase !== undefined) {
      at += phrase.length - 1;
      continue;
    }
    const mention = (hint === null ? null : mentionAt(clause, at, part, hint, false)) ?? mentionAt(clause, at, part, null, false);
    if (mention !== null && !((word === "screw" || word === "bolt") && screw !== null)) {
      mentions.push({ mention, at });
      at = mention.next - 1;
      continue;
    }
    if (synonyms.some((one) => one.words.includes(token.stem))) homeless = true;
    else if (!changeFillers.has(word)) return null;
  }
  const nouns = new Set(mentions.filter((one) => one.mention.noun).map((one) => one.mention.size));
  const others = new Set(mentions.map((one) => one.mention.size));
  if ((nouns.size > 1 && nums.length < 2) || (nouns.size === 0 && others.size > 1 && nums.length < 2)) return null;
  const none = (): Op[] => [{ fails: `The ${lower(part.title)} hasn't got that size. It has ${listed(part.sizes.map((size) => lower(size.label)))}.` }];
  const which = (size: string): Op[] => [{ fails: `Which size should be ${size}? The ${lower(part.title)} has ${listed(part.sizes.map((one) => lower(one.label)))}.` }];
  const read = (size: KnownSize): number => values[size.name] ?? size.value;
  if (screw !== null) {
    const hole = part.sizes.find((size) => size.screw === true);
    if (nums.length > 0 || compared !== null || times !== null || sign !== 0 || mentions.some((one) => one.mention.size !== hole)) return null;
    if (hole === undefined) return [{ fails: `The ${lower(part.title)} has no screw hole to change.` }];
    return screw.hole === null ? [{ fails: screwsKnownSays }] : [{ size: hole, value: screw.hole, screw: screw.name }];
  }
  if (nums.length > 1) {
    if (compared !== null || times !== null || sign !== 0) return null;
    const claims = claimsOf(clause, part, new Set(), new Set(), null);
    return claims.unused.length > 0 || claims.taken.length > 0 || claims.twice.length > 0 || claims.values.size !== nums.length ? null : [...claims.values].map(([size, value]) => ({ size, value }));
  }
  const based = compared === null ? undefined : compared.bases.map((base) => mentionAt([{ kind: "word", word: base, stem: base }], 0, part, null, false)?.size).find((size) => size !== undefined);
  const size = [...nouns][0] ?? based ?? [...others][0];
  const amount = nums[0]?.token ?? null;
  if (amount !== null && amount.unit === null && Number.isInteger(amount.value) && mentions.some((one) => one.at === nums[0].at + 1 && one.mention.plural && one.mention.size.unit !== "")) return null;
  if (compared !== null && compared.loose === true && nouns.size === 0 && amount?.unit !== "mm") return null;
  const overall = part.sizes.filter((one) => one.unit === "mm" && one.fits !== true && overallWays.includes(one.way));
  const direction = compared?.sign ?? sign;
  const less = compared !== null && sign === -1 ? null : direction;
  if (less === null) return null;
  if (times !== null) {
    if (amount !== null || compared !== null || sign !== 0) return null;
    if (size !== undefined) return [{ size, value: tidy(read(size) * times) }];
    if (homeless) return none();
    return whole && overall.length > 0 ? overall.map((one) => ({ size: one, value: tidy(read(one) * times) })) : null;
  }
  if (amount !== null && amount.unit === "percent") {
    if (less === 0) return null;
    const grown = size === undefined ? (compared?.bases.length === 0 || (compared === null && whole) ? overall : []) : [size];
    return grown.length === 0 ? null : grown.map((one) => ({ size: one, value: tidy(read(one) * (1 + (less * amount.value) / 100)) }));
  }
  if (amount !== null) {
    if (size === undefined) {
      const text = numSays(amount);
      if (homeless || (compared !== null && compared.bases.length > 0)) return amount.unit === "mm" || compared !== null ? none() : null;
      return amount.unit === "mm" ? which(less === 0 ? text : `${text} ${less > 0 ? "bigger" : "smaller"}`) : null;
    }
    if (!fitsUnit(size, amount.unit)) return null;
    const to = wordAt(clause, nums[0].at - 1) === "to" && compared === null;
    return [{ size, value: less === 0 || to ? amount.value : tidy(read(size) + less * amount.value) }];
  }
  if (less === 0 || (compared === null && !verb)) return null;
  const by = less * (much ? bigStepPart : stepPart);
  if (size !== undefined) return [stepped(size, read(size), by)];
  if (homeless || (compared !== null && compared.bases.length > 0)) return none();
  if (compared === null || overall.length === 0) return null;
  const moved = overall.map((one) => stepped(one, read(one), by));
  const able = moved.filter((one) => !("fails" in one));
  return able.length > 0 ? able : moved.slice(0, 1);
}

export function readChange(request: string, now: Now): ChangeRead {
  const cleaned = designWords(request, mostRequest);
  if (cleaned === null) return { read: "unknown" };
  const names = namesOf([now.part]).map((name) => name.stems).sort((a, b) => b.length - a.length);
  const clauses: Token[][] = [[]];
  for (const token of tokensOf(cleaned)) {
    if (token.kind === "stop" || (token.kind === "word" && ["and", "but", "then"].includes(token.word))) clauses.push([]);
    else clauses[clauses.length - 1].push(token);
  }
  const ops: Op[] = [];
  for (const clause of clauses) {
    if (clause.every((token) => token.kind === "word" && changeFillers.has(token.word))) continue;
    const found = clauseOps(clause, now, names);
    if (found === null) return { read: "unknown" };
    ops.push(...found);
  }
  if (ops.length === 0) return { read: "unknown" };
  const values: Record<string, number> = {};
  const says: string[] = [];
  for (const op of ops) {
    if ("fails" in op) return { read: "failed", says: op.fails };
    if (Object.hasOwn(values, op.size.name)) return { read: "unknown" };
    const fault = rangeFault(op.size, op.value);
    if (fault !== null) return { read: "failed", says: fault };
    values[op.size.name] = op.value;
    const amount = withScrew(now.part, op.size, op.value, op.screw ?? null);
    says.push(`the ${lower(op.size.label)} ${/^\w+s\b/.test(op.size.label) && op.size.unit === "" ? "are" : "is"} ${op.value === (now.values[op.size.name] ?? op.size.value) ? "still" : "now"} ${amount}${op.edge === undefined ? "" : `, the ${op.edge} it can be`}`);
  }
  return { read: "change", values, says: [`${listed(says).replace(/^./, (first) => first.toUpperCase())}.`, ...realSays(now.part, { ...now.values, ...values }, now.values)].join(" ") };
}

export function partOf(design: { title: string; scad: string }, parts: readonly KnownPart[] = knownParts): KnownPart | null {
  return parts.find((part) => part.scad === design.scad) ?? null;
}
