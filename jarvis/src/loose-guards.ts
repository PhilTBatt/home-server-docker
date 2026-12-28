import { clausesOf, coreOf, flat, names, nouns } from "./loose-words.js";

const endless = /(?:\.\.\.|\u2026)\s*$|\b(?:a|an|the|and|or|with|for|my|your|his|her|their|just|because|than|from|into|onto|he|she|we|they|(?<!\b(?:listening|talking|speaking|next|forward|up|down|get|over|back|need|want|going|used|got|have|like) )to)[\s,.!-]*$/i;
const conditional = /^(?:(?:and|so|but|then) )?(?:if|once|after|unless|as soon as|as long as|whenever)\b(?! (?:you\b(?! (?:hear|see|are)\b)|possible|that is (?:all right|okay|alright)|it is (?:all right|okay|alright|not too much)))|^(?:(?:and|so|but|then) )?when (?:the|it|i|that|this|my|we|he|she|they|[a-z]+ (?:gets|comes|is|goes|leaves))\b/;
const soon = /\bin (?:a|an|one|two|three|four|five|ten|fifteen|twenty|half an?|\d+|a couple of|a few)(?: (?:little|wee|quick))? (?:bit|mins?|minutes?|secs?|seconds?|moments?|mo|tick|while|hours?|jiffy)\b|\b(?:later(?: on)?(?! (?:trains?|ones?)\b)|shortly|soon|before long)\b/i;
const withdrawn = /[a-z,.] *[\s,.]+(?:(?:no|oh|wait|hang on|hold on|actually|sorry|or|but|yeah|ah|you know what|on second thoughts)[\s,.]+)*(?:don't(?: bother| do (?:that|it))?|do not|not yet|not now|maybe not|scratch that|scrap that|never mind|nevermind|forget it|forget that|leave it|cancel that|(?:only |just )?(?:joking|kidding)|(?:no|nah)|i've got it|i've got one|no (?:i|we) (?:haven't|didn't|don't|won't|can't|wasn't))(?:[\s,.]+(?:jarvis|mate|sorry|thanks|ta|actually|i'm not bothered|it's fine|it's all right|it's alright|you're all right))*[\s,.!]*$/i;
const notNames = new Set("monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december spotify christmas easter god jesus christ everyone everybody please thanks cheers sorry actually morning evening afternoon goodnight louder quieter brighter dimmer next previous back stop pause play skip lights music weather trains calendar yes yeah no nope nah okay right hey hi hello oh ooh ah wait well now then also and so but look listen seriously honestly quick quickly perfect great brilliant lovely nice good fine cool".split(" "));
const starts = /^(?:can|could|will|would|did|do|does|have|has|are|is|you|your|you're|turn|put|stick|stop|get|go|come|give|pass|chuck|grab|show|play|open|close|shut|leave|let|don't|hang|hold|wait|mind|look|listen|no|yes|it's|that's|what|where|when|how|why|bring|take|make|tell|skip|pause|switch|find|ring|say|shush|sit|move|help|keep|add|bung|pop|whack|where's|what's)\b/i;

const noTime = /\b(?:(?:gaming|coding|bedtime|normal) mode|bedtime|on|off|up) (?:at|in|until|till|by|for)[\s,.!-]*$/i;

export function unfinished(said: string): boolean {
  return endless.test(said.trim()) || noTime.test(said);
}

export const alreadyDone = /\b(?:thanks|thank you|cheers|ta) for (?!that\b|it\b|this\b|everything\b|your\b|now\b)\w+|\b(?:I|we|you|he|she|they|You)(?:'ve|'d| have| had)? (?:just |already )?(?:turned|switched|paused|stopped|dimmed|skipped|added|closed|opened|muted|resumed)\b|\b(?:I|we|he|she|they)(?:'ve|'d| have| had) (?:just |already )?(?:put|shown)\b/i;
const changing = /\b(?:make|put|add|change|move|swap|turn|remove|take|set|give|use|try|undo|but|now|too|needs|wants|should|missing|wrong|bigger|smaller)\b/;

export function moreToChange(said: string): boolean {
  const { clauses } = clausesOf(said);
  return clauses.length > 1 && clauses.some((one) => changing.test(one.words));
}

export function forLater(said: string, asks: (words: string) => boolean): boolean {
  if (!soon.test(said)) return false;
  return (flat(said).match(/[^,.!?;]+/g) ?? []).some((piece) => soon.test(piece) && (!/^\s*(?:[Ii]|we|We|he|she|they|it|It|my|My|the|there|just|Just|[A-Z][a-z]+(?='s\s| (?:is|was|will|has|had|said|says|needs|wants|gets|comes|goes|leaves)\s))(?:'[a-z]+)?\s/.test(piece) || asks(piece.replace(soon, ""))));
}

const notThat = /^(?:(?:oh|no|wait|actually|please|sorry|yes) )*(?:do not(?: bother| do (?:that|it))?|i have not|i did not|we have not)$/;

export function calledOff(said: string): boolean {
  const { clauses } = clausesOf(said);
  const asked = clauses.findIndex((one) => one.words.includes(" "));
  return asked >= 0 && clauses.slice(asked + 1).some((one) => notThat.test(one.words) || /^\W*(?:(?:oh|no|wait|actually),? )*don't\W*$/i.test(one.raw));
}

const unsure = /\b(?:maybe|perhaps|probably|possibly|might|may have|i think|i guess|i reckon|not sure|i suppose|should have)\b/i;
const wondering = /^\W*(?:(?:so|and|well|hey|jarvis|right|okay|er|um),? )*(?:can|could|shall|should|do|am|will|would|must|did|have) (?:i|we)\b/i;

export function notTold(said: string): boolean {
  return unsure.test(said) || wondering.test(flat(said)) || (/\?\s*$/.test(said) && !/\b(?:can|could|will|would) you\b/i.test(said));
}

export function takenBack(said: string): boolean {
  return withdrawn.test(flat(said)) && !/^\W*(?:no|nah|don't|forget|scrap|scratch|cancel|leave|never|not)\b/i.test(said);
}

const mid = /\b(?:provided|providing|assuming|so long as|as long as|in case|only if|(?:the )?(?:moment|minute|second) (?:i|we|he|she|they|it|the)|as (?:i|we|he|she|they) (?:leave|go|get|come|walk|head))\b/i;
export function saidOnCondition(said: string): boolean {
  if (mid.test(said) || /\bat the usual time\b/i.test(said)) return true;
  return clausesOf(said).clauses.some((one, at, all) => conditional.test(one.words) && (all.length > 1 || one.words.split(" ").length > 4));
}

export function toSomebody(said: string, isWord: (word: string) => boolean): boolean {
  if (/^\W*(?:mum|dad|nan|grandad|babe),? /i.test(said) || /^\W*you (?:turn|put|get|go|do|make|have a)\b/i.test(said)) return true;
  if ([...names].some((name) => new RegExp(`\\b${name}\\b`, "i").test(said))) return false;
  const pieces = [...flat(said).matchAll(/([^,.!?;:]+)([,.!?;:]+|$)/g)].map(([, words, mark]) => ({ words: words.trim(), mark }));
  return pieces.some(({ words, mark }, at) => {
    const word = words.toLowerCase();
    if (!/^[A-Z][a-z]+$/.test(words) || notNames.has(word) || nouns.test(word) || coreOf(word) === "" || isWord(word) || isWord(coreOf(word))) return false;
    const before = pieces[at - 1]?.mark;
    if (before !== undefined && before.startsWith(",")) return true;
    return mark.startsWith(",") && starts.test(pieces[at + 1]?.words ?? "");
  });
}
