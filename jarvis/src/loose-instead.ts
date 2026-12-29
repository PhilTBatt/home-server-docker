import { clausesOf, flat, isCorrection } from "./loose-words.js";

export type Changed = { before: string; after: string; dropped: string | null; only: boolean };

const word = "(?:oh|no|nah|nope|sorry|wait|hang on|hold on|actually|i mean|i meant|make that|scrap that|scratch that|forget that|or rather|on second thoughts|you know what|er|um|well)";
const turnsAt = new RegExp(`([\\s,.!?;]+)(${word}(?:[\\s,.!?;]+${word})*)(?:[\\s,.!?;]+)(?=\\S)`, "gi");
const strong = /\b(?:no|nah|nope|sorry|actually|i mean|i meant|make that|scrap that|scratch that|forget that|or rather|on second thoughts|hang on|hold on|wait)\b/i;
const surer = /\s|^(?:nah|nope|sorry)$/i;
const notThose = /^not (?:the |my |all |that |on )?([a-z']+(?: [a-z']+){0,2}?)(?:[,.;]+\s*|\s+(?=(?:just|only)\b))(?=\S)/i;
const leaving = /(?:^|[,.;]+\s*)(?:leave|forget|not) (?:the |my )([a-z']+(?: (?!alone|one|that|on\b|off\b|be\b|as\b|how\b)[a-z']+)?)(?: (?:alone|one|that|on|be|as it is|how it is|leave that|leave it))*$/i;
const because = /^(?:i|we|he|she|it|there|that|they)\b(?! (?:want|need|fancy|would like)\b(?! to (?:see|hear|work|sleep|eat|go|get|be|find|read)\b))/;
const lastly = /[\s,]+(?:actually|instead|sorry|rather|i mean|i meant)[\s,.!]*$/i;

export function changesOf(said: string): Changed[] {
  const text = flat(said);
  const found: Changed[] = [];
  for (const match of text.matchAll(turnsAt)) {
    const before = text.slice(0, match.index).trim();
    if (before === "" || isCorrection(before.toLowerCase()) || !strong.test(match[2]) || (!/[,.!?;]/.test(match[1]) && !surer.test(match[2]) && !/^no$/i.test(match[2]))) continue;
    let after = text.slice(match.index + match[0].length).replace(/[\s,.!]+$/, "").replace(lastly, "");
    const dropped = notThose.exec(after);
    if (dropped !== null) after = after.slice(dropped[0].length);
    const only = /^(?:just|only)\b/i.test(after);
    after = after.replace(/^(?:(?:just|only)\b[\s,]*)+/i, "");
    const left = leaving.exec(after);
    if (left !== null) after = after.slice(0, left.index).trim();
    if (after !== "" || left !== null) found.push({ before, after, dropped: (dropped ?? left)?.[1].toLowerCase() ?? null, only });
  }
  return found.reverse();
}

export function withoutWhy(after: string): string {
  const { clauses } = clausesOf(after);
  const from = Math.max(0, clauses.findIndex((one) => !because.test(one.words)));
  const rest = clauses.slice(from);
  const saidIn = (one: string, other: string): boolean => one.replace(/^(?:just|only) /, "").split(" ").every((word) => other.split(" ").includes(word));
  const kept = rest.filter((one, at) => !rest.some((other, then) => then !== at && one.words !== other.words && saidIn(one.words, other.words)));
  return kept.length === clauses.length ? after : kept.map((one) => one.raw).join(", ");
}

export function notTheOther(said: string): string | null {
  const match = /^(.*\S)[\s,]+(?:and )?(?:not|instead of|rather than) (?:the |my |on )?[a-z0-9']+(?: [a-z']+)?[\s,.!]*$/i.exec(flat(said));
  return match === null || /\b(?:why|if|is|are|am|was|do|does|did|will|or|and|but)$/i.test(match[1]) ? null : match[1].replace(/,$/, "");
}

const number = "(?:\\d+|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[ -](?:one|two|three|four|five|six|seven|eight|nine))?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|half)";
const ends: readonly RegExp[] = [
  new RegExp(`(?:(?:half|quarter|five|ten|twenty) (?:past|to) )?${number}(?: ${number})?(?: (?:percent|am|pm|o'clock))?$`, "i"),
  /(?:mon|tues|wednes|thurs|fri|satur|sun)day$|(?:today|tomorrow|tonight)$/i,
];

export function endSwapped(before: string, after: string): string | null {
  for (const end of ends) if (end.exec(after)?.index === 0 && new RegExp(` ${end.source}`, "i").test(before)) return before.replace(end, after);
  return null;
}
