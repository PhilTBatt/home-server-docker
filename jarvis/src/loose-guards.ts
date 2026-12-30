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

const turning = /^(?:(?:no|nah|nope|oh|ah|wait|hang on|hold on|actually|sorry|yeah|er|um|you know what|on second thoughts?|mate|jarvis)\b[\s,.!]*)+/i;
const saysNo = /\b(?:no|nah|nope|wait|hang on|hold on|actually|second thoughts?)\b/i;
const letBe = /^(?:(?:just|please) )?(?:(?:don't|do not)(?! (?:just|only|forget)\b)|(?:leave|keep) (?:it|them|that|this|those|these|things|the|my|on|off|how|as)\b|(?:let|carry|keep) (?:it|him|on|them|going)\b|not (?:yet|now|tonight|today|that|this|for me)\b|i'm (?:all right|alright|okay|ok|fine|good)\b|(?:it's|that's|you're|this is|this one's|we're|he's|she's) (?:all |quite |just )?(?:fine|all right|alright|right|okay|ok|good|sorted|enough)\b|(?:that'll|that will) do\b)/i;
const dropped = /^(?:(?:just|please|yeah) )*(?:(?:forget|scrap|scratch|ignore|cancel) (?:it|that|me|this|all (?:of )?(?:that|it)|the whole)\b|never ?mind\b|ignore me\b|don't (?:bother|worry)\b)/i;
const remark = /^(?:i|it|we|he|she|they|there|that|you)(?:'(?:m|s|ve|re|ll|d)|n't)?\b(?! (?:just |only |really )?(?:mean|meant|said|say|want|wanted|need it|need the|need a|prefer|rather|like it|should be|was supposed)\b)/i;

const isNot = "(?:is not|isn't|'s not|was not|wasn't)";
const undone = new RegExp(`^(?:(?:but|and|just|well|er|eh|i mean) )*(?:${[
  "not (?:yet|now|right now|just yet|today|tonight|this minute|this second)(?: (?:though|please|mate|actually|jarvis))*(?:,.*)?$",
  "(?:i've|i have|i) (?:just )?changed my mind\\b",
  "i take (?:that|it) back\\b",
  "i (?:did not|didn't) (?:mean (?:that|it|to say (?:that|it)|you|to)|say that|want that)\\b",
  `(?:that|this|it)${isNot} (?:what|the one|how) i (?:meant|wanted|asked for|said)\\b`,
  "(?:that's|that is|that was|it's|it was) (?:just |only )?(?:a joke|a lie|a slip|a mistake|an accident|by mistake|by accident)\\b",
  "(?:(?:that|this) (?:was|were|is)|that's) (?:just |only |meant )?(?:for|to|aimed at) (?!me\\b|us\\b|the (?:film|night|best)\\b)[a-z]+$",
  "(?:i was|i were|i'm|i am|we were|was|were) (?:just |only )?(?:talking|speaking|chatting|saying(?: that| it)?)(?: (?:to|with) (?!you\\b)[a-z' ]+)?$",
  "(?:i was|i were) (?:just |only )?on (?:the phone|a call|the call)\\b",
  "(?:i was|i were|i'm|i am) (?:just |only )?(?:thinking out loud|joking|kidding|messing(?: about| around)?|having you on|reading (?:that |it )?out(?: loud)?)\\b",
  "(?:that|this) (?:wasn't|was not|isn't|is not) (?:for|to|aimed at) (?:you|him|jarvis)\\b",
  "i wish$",
  "(?:it's|that's|they're) not (?:(?:that|so|too|even|really) )?(?:dark|bright|loud|quiet|late|early|cold|bad)(?: (?:actually|really|yet|though|in here))*$",
  "(?:i've|i have) (?:already )?got (?:it|that|one|them) (?:here|already|open|up|on my phone)\\b",
  "i (?:can't|cannot|can not|couldn't) be (?:bothered|arsed)\\b",
  "(?:it|that) (?:doesn't|does not|don't) matter\\b",
  "(?:or )?(?:would|is|was) (?:that|it) (?:be )?(?:daft|silly|stupid|a bad idea|too (?:early|late|soon|much|dark|bright))$",
  "or (?:should|shall|do) (?:i|we)\\b.*$",
  "or (?:not|maybe not)$",
  "maybe$",
  "(?:they're|they are|it's|it is|that's) (?:already (?:done|up)|done already)$",
  "give (?:us|me) (?:a|one|two|five) (?:minutes?|mins?|secs?|seconds?|moment|mo)$",
].join("|")})`, "i");
const other = /^(?!(?:[Ii]t|[Tt]hat|[Tt]his|[Tt]here|[Ww]hat|[Ll]et|[Hh]ere|[Hh]e|[Ss]he|[Ww]ho|[Ww]here|[Hh]ow)'s\b)(?:[A-Z][a-z]+|mum|dad|the (?:dogs?|baby|cat)|everyone|someone|somebody)(?:'s| is| has| hates?| needs?| wants?| likes?| did) (?!(?:it|them) (?:on|off|up|down)\b)[a-z]/;
const already = /^(?:[A-Z][a-z]+|mum|dad|someone|somebody|he|she)(?:'s| has) (?:just |already )?(?:done|got|sorted|seen to) (?:it|that|them)\b/;
const stillAt = /^(?:we're|we are|i'm|i am|he's|she's|they're) still (?:watching|using|reading|working|playing|up)(?: (?:it|this|that|them|on it))?$/i;
const soAlready = /^(?:they're|they are|it's|it is|that's) (?:already (on|off)|(on|off) already)$/i;
const wayOf = (order: string): string => /\b(on|off)\b(?!.*\b(?:on|off)\b)/i.exec(order)?.[1].toLowerCase() ?? "";

function needless(order: string, after: string): boolean {
  const so = soAlready.exec(after);
  return so !== null ? (so[1] ?? so[2]).toLowerCase() === wayOf(order) : stillAt.test(after) && wayOf(order) === "off";
}

const noting = /\b(?:note|remember)\b/i;

const ordered = "(?:turn|switch|put|set|dim|brighten|make|show|open|close|pause|play|skip|start|change|move|go and|go|get|text|email|send|order|buy|add|delete|clear|lock|unlock|restart|print|drive|stick)";
const oneself = new RegExp(`^(?:(?:right|okay|ok|so|well|oh|um|er|and|hey|jarvis|hang on)[\\s,]+)*(?:(?:shall|should) (?:i|we) (?:just )?(?!(?:have|see|get|take|wear|bring)\\b)(?:${ordered}|[a-z]+ (?:mode|scene))\\b|(?:let me(?! add\\b)|i'll|i will|i'd better|i had better|i'm going to|i'm gonna|i was going to|i was about to|i(?:'ve| have) (?:just )?(?:got to|gotta)|i must|i have to|i need to go and|i should|i ought to|i forgot to|i keep meaning to) (?:just |quickly |go and |remember to )*${ordered} (?!to (?:bed|sleep|work|school)\\b|bed\\b|in(?:to)?\\b|up\\b))`, "i");
const reported = /\b(?:stop|quit|keeps?|kept|started|always) (?:saying|shouting|telling|asking|yelling)\b|^\W*(?!i )(?:my |the |our )?(?:[a-z]+ )(?:just |always |only |keeps? )?(?:said|says|shouted|shouts|yelled|yells|shouting|goes|told|wrote|texted) (?!(?:it|that|this|the|he|she|they|we|i|you|me|him|her|us|them)\b)/i;
const saying = /^\W*(?:(?:right|so|well|oh|yeah|okay)[\s,]+)*(?:i'm (?:so |well |really )?up (?:for|to (?!date\b)|against|and about later)\b|i'm back (?:to|on|in|at) (?:work|square one|school|the (?:gym|office|start)|it)\b|i'm (?:leaving|keeping) (?:it|this|that)\b|(?:plenty of |no |still )?room (?:to|for) (?:breathe|improve|improvement|grow|move|manoeuvre|spare|think|swing|one more|more|another|everyone|dessert|pudding|manouevre)\b|how (?:do|can|would|should) (?:i|we|you) [a-z ]+ (?:scene|mode)\b)/i;

export function notAnOrder(said: string): boolean {
  const text = flat(said).trim();
  return oneself.test(text) || reported.test(text) || saying.test(text) || (/\b(?:eventually|one day|some ?day|one of these days|at some point)\W*$/i.test(text) && !noting.test(text));
}

export function takenBackAt(said: string): { first: string; after: string; rest: string } | null {
  const text = flat(said).replace(/ ((?:oh |actually |wait )*(?:no|nah|nope)(?: (?:don't|do not|leave|forget|scrap|never ?mind|wait|hang on|hold on|actually|i(?:'?m|'?ve|'?ll|'?d)?|it'?s|it is|that'?s|we(?:'?re|'?ve)?|he'?s|she'?s|they'?re|there'?s)\b))/gi, ", $1");
  const pieces = (text.match(/[^,.!?;:]+/g) ?? []).map((piece) => piece.trim()).filter((piece) => piece !== "");
  for (let at = 1; at < pieces.length; at++) {
    const first = pieces.slice(0, at).join(", ");
    if (!first.replace(turning, "").includes(" ") && !/\b(?:good ?night|bedtime)$/i.test(first)) continue;
    const tail = pieces.slice(at).join(", ");
    const lead = turning.exec(`${tail} `)?.[0] ?? "";
    const after = tail.slice(lead.length).trim();
    const no = saysNo.test(lead);
    if (!noting.test(first) && (undone.test(after) || needless(first, after) || already.test(after) || (no && other.test(after)) || (/\byou know what\b/i.test(lead) && letBe.test(after)) || (no && /^(?:i need (?:it|them|that)|this is)\b(?! (?:on|off|up|down|to)\b)/i.test(after) && after.split(" ").length <= 5))) return { first, after: "leave it", rest: after.split(/, /).slice(1).join(", ") };
    if (dropped.test(after) || (no && (letBe.test(after) || remark.test(after)))) return { first, after, rest: after.split(/, /).slice(1).join(", ") };
  }
  return null;
}

const mid = /\b(?:provided|providing|assuming|so long as|as long as|in case|only if|(?:the )?(?:moment|minute|second) (?:i|we|he|she|they|it|the)|as (?:i|we|he|she|they) (?:leave|go|get|come|walk|head))\b/i;
export function saidOnCondition(said: string): boolean {
  if (mid.test(said) || /\bat the usual time\b/i.test(said)) return true;
  return clausesOf(said).clauses.some((one, at, all) => conditional.test(one.words) && (all.length > 1 || one.words.split(" ").length > 4));
}

export function toSomebody(said: string, isWord: (word: string) => boolean): boolean {
  if (/\b(?:mum|dad|nan|grandad|babe)\b[\s,.!]+(?:(?:now|right|so|just|and)[\s,]+)*(?:go|get) to (?:bed|sleep)\b/i.test(said)) return true;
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
