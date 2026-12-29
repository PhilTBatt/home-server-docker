import { requestIn, type CodeWordReply } from "./code-words.js";
import { canKeepWord, mostSaidChars, mostWordChars, refusedWord, sameWord, sameWordSay, wordKey, wordUnsavedSay, type SaidWords } from "./said-words.js";
import { wordsIn } from "./stays-home.js";

export type SaidHeard = { kind: "teach"; word: string; said: string } | { kind: "correct"; said: string } | { kind: "forget"; word: string };
export type SaidReply = CodeWordReply & { asks?: string };

export const teachWordWays = ["cholmondeley is pronounced chumley", "you say cholmondeley as chumley", "say cholmondeley like chumley"];
export const correctWordWays = ["it's pronounced chumley", "that's pronounced chumley", "no, it's pronounced chumley"];
export const forgetWordWays = ["forget how to say cholmondeley", "forget how to pronounce cholmondeley"];
export const whichWordSay = "Which word? Say it, then how it's pronounced.";
export const heardTwiceSay = "I heard the same word twice. Type it on your phone, in Settings, spelt how it sounds.";
export const wordAskMs = 60_000;
export const nearEnough = 0.4;
export const nearEnoughToSay = 0.6;

const word = `(.{2,${mostWordChars + 20}}?)`;
const sound = `(.{1,${mostSaidChars + 20}})`;
const wrongFirst = "(?:(?:that's|that is|that was|you said (?:it|that)|you got (?:it|that)) (?:wrong|not right) )?";
const correctPattern = new RegExp(`^${wrongFirst}(?:it's|that's|it is|that is|it should be|that should be|that one's|that word's|the word's) (?:actually |really )?pronounced (?:as |like |more like )?${sound}$`);
const likePatterns = [new RegExp(`^${word} (?:is|should be) (?:actually |really )?(?:pronounced|said) (?:more )?(?:as|like) ${sound}$`), new RegExp(`^(?:you )?pronounce ${word} (?:as|like) ${sound}$`)];
const barePattern = new RegExp(`^${word} (?:is|should be) (?:actually |really )?pronounced ${sound}$`);
const looserPattern = new RegExp(`^(?:you )?say ${word} (?:as|like) ${sound}$`);
const forgetPattern = new RegExp(`^forget how (?:to |you |i )?(?:say|said|pronounce|pronounced) ${word}$`);
const askingStart = /^(?:how|what|what's|why|where|who|which|when|is|are|was|does|do|did|can|could|should|would|will|tell|if|i think|i thought)\b/;
const notNames = /^(?:it|that|this|them|these|those|he|she|they|him|her|me|you|us|we|so|my|your|his|its|our|their|an?|some|any|every|things?|everything|anything|something|nothing|hello|hi|hey|hiya|yes|no|yeah|okay|sorry|thanks|thank|cheers|ta|please|good|goodbye|goodnight|bye|cheese|welcome|happy|merry|the h|the letter)\b/;
const nowhere = "in|on|at|near|after|before|up|down|today|tonight|tomorrow|yesterday|now|here|there|everywhere|under|over|around|round|behind|above|below|beside|between|against|along|across|through|during|since|until|till|when|where|while|because|and|or|but|more|less|very|quite|so|too|enough|only|just|all|every|from|to|for|of|if|off|out|both|even|mostly|mainly|especially|particularly";
const notSounds = new RegExp(`^(?:that|this|it|these|those|differently|different|wrong|wrongly|correctly|properly|badly|the|how|as if|with (?:an?|the|two)|by (?:most|the|people|some|a)|dead|guilty|man and|${nowhere})\\b`);
const notAlike = /^(?:an?|the|my|your|his|her|he|she|they|you|i|it|we)\b/;
const tailWords = /(?: (?:sir|mate|by the way|actually|i think|instead|from now on|in future|round here|jarvis))+$/;
const saysHow = /^([\s\S]{0,400}?\b(?:pronounced?|say|said)\b[\s,:;"'\u201c\u2018]*(?:(?:more )?(?:like|as)\b[\s,:;"'\u201c\u2018]*)?)([\s\S]*)$/i;
const saidWrong = /\byou said (?:it|that) (?:wrong|not right)\b[\s,.;:!\u2013\u2014-]*(?=(?:it|that)(?:'s|\u2019s| is| should| word| one)\b)/i;
const thoughtEnd = /[,.;:!?\u2026\u2013\u2014("\u201d]|\s-+\s|\s(?:not|rather than|instead of|because|by the way|thanks|please)\b/i;

function firstThought(heard: string): string {
  const found = saysHow.exec(heard.slice(0, 1000).replace(saidWrong, ""));
  if (found === null) return heard;
  const [, start, rest] = found;
  const end = thoughtEnd.exec(rest);
  return start.replace(/(?<=\w)[.!](?=\s)/g, ",") + (end === null ? rest : rest.slice(0, end.index));
}

function plainWord(found: string): string | null {
  const plain = found.replace(/^(?:the )?(?:word|name|town|village|place|city|station) /, "").trim();
  return plain === "" || plain.split(" ").length > 4 || askingStart.test(plain) || notNames.test(plain) || /^the\b/.test(plain) ? null : plain;
}

function plainSound(found: string): string | null {
  const plain = found.replace(tailWords, "").trim();
  return plain === "" || plain.split(" ").length > 6 ? null : plain;
}

function asWritten(plain: string, heard: string): string {
  const parts = plain.split(" ").map((part) => part.replace(/[^\p{L}\p{N}']/gu, "").replace(/'/g, "['\u2019]"));
  return (new RegExp(`(?<![\\p{L}\\p{N}])${parts.join("[\\s-]+")}(?![\\p{L}\\p{N}])`, "iu").exec(heard)?.[0] ?? plain).replace(/\s+/g, " ");
}

function taught(found: RegExpExecArray, heard: string, how: "like" | "bare" | "say"): SaidHeard | null {
  const [name, said] = [plainWord(found[1]), plainSound(found[2])];
  if (name === null || said === null) return null;
  const near = likeness(name, said);
  if (notSounds.test(said) && near < 0.75) return null;
  if (how === "bare" && near < nearEnough) return null;
  if (how === "say" && !sameWord(name, said) && (near < nearEnoughToSay || notAlike.test(said) || wordKey(said).replace(/ /g, "").includes(wordKey(name).replace(/ /g, "")))) return null;
  return { kind: "teach", word: asWritten(name, heard), said };
}

export function saidWordIn(heard: string): SaidHeard | null {
  if (/\?\s*$/.test(heard)) return null;
  const request = requestIn(firstThought(heard));
  const forget = forgetPattern.exec(request);
  if (forget !== null) {
    const found = plainWord(forget[1]);
    return found === null ? null : { kind: "forget", word: asWritten(found, heard) };
  }
  const correct = correctPattern.exec(request);
  if (correct !== null) {
    const said = plainSound(correct[1]);
    return said === null || notSounds.test(said) ? null : { kind: "correct", said };
  }
  for (const pattern of likePatterns) {
    const like = pattern.exec(request);
    if (like !== null) return taught(like, heard, "like");
  }
  const bare = barePattern.exec(request);
  if (bare !== null) return taught(bare, heard, "bare");
  const say = looserPattern.exec(request);
  return say === null ? null : taught(say, heard, "say");
}

const wavedAway = /^(?:never ?mind|leave (?:it|that)|forget (?:it|that|about it)|cancel|stop|skip (?:it|that)|nothing|none|no|not that|doesn't matter|next|quiet|shush|hush|thanks?|thank you|cheers|ok(?:ay)?|all right|yes|yeah)\b/;
const politeEnds = /^(?:sir|mate|please|jarvis|thanks?|thank you|cheers|i think|actually)$/;
const nearEnoughCommon = 0.75;

export function whichWordIn(heard: string, said: string, house: ReadonlySet<string> = new Set()): SaidHeard | null {
  if (/\?\s*$/.test(heard)) return null;
  const parts = heard.replace(/^\s*(?:it's|it was|the word(?: is|'s)?|i (?:mean|meant)|i said)\s+/i, "").split(/\s*[,.;:!\u2013\u2014]+\s*|\s+-+\s+|\s+(?:is|as|like)\s+(?:pronounced\s+)?/i).map((part) => requestIn(part).replace(/^(?:(?:it's|that's|pronounced|said|like|as) )+/, "")).filter((part, at) => part !== "" && part !== "pronounced" && !(at > 0 && politeEnds.test(part)));
  const first = parts.length === 0 ? null : plainWord(parts[0]);
  if (first === null || first.length < 2 || wavedAway.test(first)) return null;
  const needed = wordsIn(first).some((word) => house.has(word)) ? nearEnoughCommon : nearEnough;
  if (parts.length === 1 && needed > nearEnough && likeness(first, said) < needed) return null;
  const [second] = parts.slice(1);
  if (second !== undefined) {
    const told = plainSound(second);
    if (told !== null && !notSounds.test(told) && likeness(first, told) >= nearEnough) return { kind: "teach", word: asWritten(first, heard), said: told };
  }
  if (likeness(first, said) >= nearEnough && (second === undefined || tailWords.test(` ${second}`)) && !first.includes(" ")) return { kind: "teach", word: asWritten(first, heard), said };
  const words = first.split(" ");
  for (let at = words.length - 1; at > 0; at--) {
    const [name, rest] = [words.slice(0, at).join(" "), words.slice(at).join(" ")];
    if (likeness(rest, said) >= 0.85 && likeness(name, rest) >= nearEnough) return { kind: "teach", word: asWritten(name, heard), said: rest };
  }
  return second === undefined && likeness(first, said) >= nearEnough ? { kind: "teach", word: asWritten(first, heard), said } : null;
}

export function roughSound(text: string): string {
  const plain = text
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .replace(/^(?:kn|gn)/, "n")
    .replace(/^wr/, "r")
    .replace(/gh/g, "")
    .replace(/ph/g, "f")
    .replace(/tch|ch/g, "j")
    .replace(/th/g, "t")
    .replace(/sh/g, "s")
    .replace(/ck/g, "k")
    .replace(/qu/g, "k")
    .replace(/x/g, "ks")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/[cq]/g, "k")
    .replace(/z/g, "s")
    .replace(/dg|g(?=e)/g, "j");
  return (plain.slice(0, 1).replace(/[aeiouy]/, "a") + plain.slice(1).replace(/[aeiouwhy]/g, "")).replace(/(.)\1+/g, "$1");
}

function shared(one: string, two: string): number {
  let row = new Array<number>(two.length + 1).fill(0);
  for (const letter of one) {
    const next = [0];
    for (let at = 1; at <= two.length; at++) next.push(letter === two[at - 1] ? row[at - 1] + 1 : Math.max(row[at], next[at - 1]));
    row = next;
  }
  return row[two.length];
}

const alike = (one: string, two: string) => (one.length + two.length === 0 ? 0 : (2 * shared(one, two)) / (one.length + two.length));

export function likeness(written: string, said: string): number {
  const [one, two] = [roughSound(written), roughSound(said)];
  const spelt = alike(written.toLowerCase().replace(/[^a-z]/g, ""), said.toLowerCase().replace(/[^a-z]/g, ""));
  return Math.max(alike(one, two) * (one[0] === two[0] ? 1 : 0.8), spelt * 0.9);
}

const everyday = new Set("the and that this with from for was were are has have had not but you your his her its it's there here they them then than what when where which will would could should about after before into over under some more most much many very just only also back down time late early train trains platform today tomorrow tonight morning evening minutes minute hours hour o'clock now next last first second one two three four five six seven eight nine ten sir yes well right done good going still soon".split(" "));
const joining = new Set(["by", "on", "in", "le", "the", "upon", "of"]);

export function likeliest(said: string, last: string): string | null {
  const found = new Map<string, { word: string; score: number }>();
  const offer = (one: string, bonus: number) => {
    if (one.length > mostWordChars) return;
    const score = likeness(one, said) + bonus;
    const known = found.get(wordKey(one));
    if (known === undefined || known.score < score) found.set(wordKey(one), { word: one, score });
  };
  for (const sentence of last.slice(0, 4000).split(/(?<=[.!?:])\s+/)) {
    const words = [...sentence.matchAll(/\p{L}[\p{L}'\u2019-]*/gu)].map((one) => one[0].replace(/['\u2019]s$/, ""));
    const capital = (at: number) => at < words.length && /^\p{Lu}\p{Ll}/u.test(words[at]);
    words.forEach((one, at) => {
      if (one.length < 3 || everyday.has(one.toLowerCase())) return;
      offer(one, capital(at) ? (at === 0 ? 0.05 : 0.15) : -0.1);
      if (!capital(at)) return;
      if (capital(at + 1) && !everyday.has(words[at + 1].toLowerCase())) offer(`${one} ${words[at + 1]}`, 0.1);
      if (at + 2 < words.length && joining.has(words[at + 1].toLowerCase()) && capital(at + 2)) offer(`${one} ${words[at + 1]} ${words[at + 2]}`, 0.1);
    });
  }
  const [best, second] = [...found.values()].sort((a, b) => b.score - a.score);
  if (best === undefined || best.score < 0.7) return null;
  const unsure = second !== undefined && best.score - second.score < 0.08 && !wordKey(best.word).includes(wordKey(second.word)) && !wordKey(second.word).includes(wordKey(best.word));
  return unsure ? null : best.word;
}

export function saidWordDoes(heard: SaidHeard): string {
  return heard.kind === "forget" ? `forget your way of saying ${heard.word}` : heard.kind === "teach" ? `say ${heard.word} the way you just said it` : "change how I say a word";
}

export async function onSaidWord(words: SaidWords, heard: SaidHeard, last: string | null): Promise<SaidReply> {
  if (heard.kind === "forget") {
    const mine = words.own().find((one) => wordKey(one.word) === wordKey(heard.word));
    if (mine === undefined) return { say: `I've nothing of yours for ${heard.word}.` };
    if (!(await words.remove(mine.word))) return { say: wordUnsavedSay };
    return { say: `Back to the usual ${mine.word}.`, did: { what: `forgot your way of saying ${mine.word}`, undo: { kind: "said", word: mine.word, before: mine.said } } };
  }
  const about = heard.kind === "teach" ? heard.word : likeliest(heard.said, last ?? "");
  if (about === null) return { say: whichWordSay, asks: heard.kind === "correct" ? heard.said : "" };
  const before = words.own().find((one) => wordKey(one.word) === wordKey(about))?.said ?? null;
  const told = await words.add(about, heard.said);
  if ("refused" in told) return { say: told.refused === sameWordSay ? heardTwiceSay : told.refused };
  return { say: `${told.added.word} it is, sir.`, did: { what: `learnt how you say ${told.added.word}`, undo: { kind: "said", word: told.added.word, before } } };
}

export async function putWordBack(words: SaidWords, word: string, before: string | null): Promise<boolean> {
  if (before === null) return (await words.remove(word)) || !words.own().some((one) => wordKey(one.word) === wordKey(word));
  return "added" in (await words.add(word, before));
}

export function isWordUndo(word: unknown, before: unknown): boolean {
  return typeof word === "string" && canKeepWord(word) && (before === null || (typeof before === "string" && refusedWord(word, before) === null));
}
