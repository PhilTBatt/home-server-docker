import { tokensOf } from "../design/known-words.js";
import { designWords, mostRequest } from "../design/scad.js";
import { readName } from "./drawer.js";
import { cellWords, leastMm, mostMm, noSides, readMm, type Side, type Sides } from "./sizes.js";

export type SizeWord = { kind: "save"; name: string; size: Sides } | { kind: "ask"; name: string } | { kind: "unsure"; says: string };

export const whichUnitSays = "Is that in millimetres or centimetres? Say it again with the unit.";
export const whichSideSays = "Is that how long, wide or thick it is? Say it again with that.";
export const tooManySays = "I keep three sizes for a thing: how long, wide and thick. Say it again with just those.";
export const oddSizeSays = `I can keep sizes from ${leastMm} mm to ${mostMm / 1000} metres, so check that one.`;
export const oddNameSays = "I couldn't make a name out of that. Call it something short, like the battery box.";

const unitWords = "mms?|mils?|mill|millimet(?:re|er)s?|cms?|centimet(?:re|er)s?|met(?:re|er)s?|inch(?:es)?";
const unitAt = new RegExp(`(?:\\b|\\d)(${unitWords})\\b`, "gi");
const sideWords: Readonly<Record<string, Side>> = { long: "long", length: "long", tall: "long", high: "long", height: "long", wide: "wide", width: "wide", broad: "wide", across: "wide", thick: "thick", thickness: "thick", deep: "thick", depth: "thick", diameter: "across", round: "across" };
const between = new Set("by and about around roughly exactly in the a of with at just with".split(" "));
const numberWords = "zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|half";
const hasNumber = new RegExp(`\\d|\\b(?:${numberWords}|an? (?:${unitWords}))\\b`, "i");

type Read = { size: Sides } | { says: string } | null;

function timesOf(unit: string): number {
  const word = unit.toLowerCase();
  return word.startsWith("cm") || word.startsWith("centi") ? 10 : word.startsWith("inch") ? 25.4 : word.startsWith("met") ? 1000 : 1;
}

export function readSizeWords(text: string): Read {
  const plain = text.replace(/[.!?]+$/, "").replace(/(\d ?(?:mm|cm))[x×] ?(?=\d)/gi, "$1 x ");
  const tokens = tokensOf(plain);
  const units = new Set([...plain.matchAll(unitAt)].map((found) => timesOf(found[1])));
  const given: { mm: number; side: Side | null; bare: boolean }[] = [];
  const first = tokens.find((token) => token.kind === "num" || (token.kind === "word" && token.word in sideWords));
  const before = first?.kind === "word";
  let waiting: Side | null = null;
  for (const [index, token] of tokens.entries()) {
    if (token.kind === "num") {
      const last = tokens[index - 1];
      if (last?.kind === "num") return null;
      if (token.unit === "deg" || token.unit === "percent" || token.aside === true) return null;
      const bare = token.unit === null;
      given.push({ mm: bare && units.size === 1 ? token.value * [...units][0] : token.value, side: before ? waiting : null, bare: bare && units.size !== 1 });
      waiting = null;
    } else if (token.kind === "word" && Object.hasOwn(sideWords, token.word)) {
      const side = sideWords[token.word];
      const last = given.at(-1);
      if (before) waiting = side;
      else if (last === undefined || last.side !== null) return null;
      else last.side = side;
    } else if (token.kind !== "stop" && (token.kind !== "word" || !between.has(token.word))) return null;
  }
  if (given.length === 0 || waiting !== null) return null;
  if (given.length > 3) return { says: tooManySays };
  if (given.some((one) => one.bare) && (units.size > 0 || given.some((one) => !Number.isInteger(one.mm)) || Math.max(...given.map((one) => one.mm)) < 30)) return { says: whichUnitSays };
  const mm = given.map((one) => readMm(one.mm));
  if (mm.some((one) => one === null)) return { says: oddSizeSays };
  const amounts = mm as number[];
  const named = given.map((one) => one.side);
  const size: Sides = { ...noSides };
  if (named.includes("across")) {
    const other = named.findIndex((side) => side !== "across");
    if (given.length > 2 || named.filter((side) => side === "across").length > 1) return { says: whichSideSays };
    size.across = amounts[named.indexOf("across")];
    if (other !== -1) size.long = amounts[other];
    return { size };
  }
  const uprights = [...plain.matchAll(/\b(long|length|tall|high|height)\b/gi)].map((found) => /^l/i.test(found[1]));
  const stood = uprights.includes(true) && uprights.includes(false) && !named.includes("thick");
  const sides = named.map((side, at) => (side === "long" && stood && !uprights[named.slice(0, at).filter((one) => one === "long").length] ? "thick" : side));
  if (given.length > 1 && sides.every((side) => side !== null) && new Set(sides).size === sides.length) {
    sides.forEach((side, at) => (size[side as Side] = amounts[at]));
    return { size };
  }
  const sorted = [...amounts].sort((a, b) => b - a);
  if (given.length === 3) return { size: { ...size, long: sorted[0], wide: sorted[1], thick: sorted[2] } };
  if (given.length === 2) {
    if (named[0] !== null && named[0] === named[1]) return { says: whichSideSays };
    const thin = named.indexOf("thick");
    if (thin === -1) return { size: { ...size, long: sorted[0], wide: sorted[1] } };
    return { size: { ...size, thick: amounts[thin], [named[1 - thin] ?? "wide"]: amounts[1 - thin] } };
  }
  return named[0] === null ? { says: whichSideSays } : { size: { ...size, [named[0]]: amounts[0] } };
}

export function thingName(text: string): string | null {
  const bare = cellWords(text.trim().replace(/[\s,:;=-]+$/, "")).replace(/^(?:(?:my|our|the|a|an|this|that) )+/i, "").replace(/\s+/g, " ").replace(/’/g, "'").trim();
  return readName(/^[a-z]/.test(bare) ? `${bare[0].toUpperCase()}${bare.slice(1)}` : bare);
}

const inName = /(?:^|\s)(?:is|are|was|were|measures?|not|isn't|aren't|between|nearly|over|under|than|to|from|or)(?:\s|$)/i;
const notAThing = /^(?:it(?:'?s)?|that(?:'?s)?|this|them|those|these|one|something|size|sizes|thing)$/i;
const remembering = /^(?:(?:please |can you |could you |will you )*(?:remember|save|note down|note|write down|keep|store|make a note)(?: that| of)? )/i;
const sizeOfFirst = /^(?:the )?(?:size|sizes|measurements|dimensions) (?:of|for) (.+)$/i;
const asking = /^(?:tell me |do you (?:know|remember) )?(?:(?:what(?:'s|’s|s| is| are)? )?(?:the )?(?:size|sizes|measurements|dimensions) (?:of |for |is |are )?|how (?:big|wide|thick|tall|deep) (?:is |are )?)(.+?)(?: is| are)?(?: again)?$/i;
const askingOf = /^(?:tell me |do you (?:know|remember) )?what(?:'s|’s|s| is| are) (.+?)['’]s? (?:size|sizes|measurements|dimensions)(?: again)?$/i;
const joins = /^(.+?)(?:\s+(?:is|are|measures|measure|as|at)\s+|\s*[:=]\s*|\s+)(.+)$/i;

export function sizeWordIn(said: string): SizeWord | null {
  const cleaned = designWords(said, mostRequest);
  if (cleaned === null) return null;
  const text = cellWords(cleaned.replace(/[.!?\s]+$/, ""));
  const named = (words: string | undefined): string | null => {
    const name = words === undefined ? null : thingName(words);
    return name === null || notAThing.test(name) || inName.test(name) ? null : name;
  };
  const split = /^(.+?)\s*[:=]\s*([^:=]+)$/.exec(text);
  const typed = split === null || !hasNumber.test(split[2]) ? null : readSizeWords(split[2]);
  if (split !== null && typed !== null) {
    const name = named(split[1].replace(remembering, "").replace(/^(?:the )?(?:size|sizes|measurements|dimensions) (?:of|for) /i, ""));
    if (name === null) return { kind: "unsure", says: oddNameSays };
    return "size" in typed ? { kind: "save", name, size: typed.size } : { kind: "unsure", says: typed.says };
  }
  const asked = askingOf.exec(text) ?? asking.exec(text);
  if (asked !== null && !/ (?:is|are|measures?) /.test(asked[1])) {
    const name = named(asked[1]);
    return name === null ? null : { kind: "ask", name };
  }
  const plain = text.replace(remembering, "");
  const rest = sizeOfFirst.exec(plain)?.[1] ?? plain;
  const gaps = [...rest.matchAll(/\s+|[:=]/g)].map((found) => found.index);
  for (const gap of gaps) {
    const tail = rest.slice(gap);
    const joined = joins.exec(`x${tail}`);
    if (joined === null || joined[1] !== "x" || !hasNumber.test(joined[2])) continue;
    const read = readSizeWords(joined[2]);
    if (read === null) continue;
    const name = named(rest.slice(0, gap).replace(/['’]s$/, ""));
    if (name === null) return thingName(rest.slice(0, gap)) === null ? { kind: "unsure", says: oddNameSays } : null;
    return "size" in read ? { kind: "save", name, size: read.size } : { kind: "unsure", says: read.says };
  }
  return null;
}
