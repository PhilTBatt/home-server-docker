import type { Fits, Loosely, Moment, Taken } from "./loose-type.js";
import type { WallPageWords } from "./code-words.js";
import { bareTabIn, requestIn, wallNames, noneOf } from "./code-words.js";
import { asking, asks, small, type Ask } from "./loose-asks.js";
import { capturedIn, mayBeItem } from "./loose-captures.js";
import { followsOn, lightIn, nudged, screenIn, wasWrong, type Before } from "./follow-on.js";
import { alreadyDone, calledOff, forLater, moreToChange, notAnOrder, notTold, saidOnCondition, takenBack, takenBackAt, toSomebody, unfinished } from "./loose-guards.js";
import { mendedWords, pageWays } from "./loose-pages.js";
import { dayNotPage, notKept } from "./loose-kept.js";
import { heldBack } from "./loose-risky.js";
import { onlyThePage, tabInPage, tabNamed, wordsIn } from "./loose-tabs.js";
import { clausesOf, coreOf, flat, isCorrection, nouns, plainVerbs, soundsOf, tidied, undoubled, withoutNames, type Clause, type Tidying } from "./loose-words.js";
import { changesOf, endSwapped, notTheOther, withoutWhy, type Changed } from "./loose-instead.js";
import { phrasesWords } from "./phrase-words.js";
import { phrases, type Phrase } from "./phrases.js";
import { wayOfId } from "./phrase-ways.js";
import { stopWords } from "./interrupt.js";
import { bareHalt, haltIn, plainHaltIn } from "./stopping.js";

export const strictPhrases: readonly string[] = ["list-remove", "list-clear", "print-remove", "print-tick", "thing-size", "thing-size-ask", "build-off", "forget-word", "reminder-cancel", "reminder-stop", "day-off", "day-off-undo", "away", "away-until", "part-new", "part-size", "design-new", "design-change", "server-explain", "look-up", "teach", "quiz", "brain-questions", "research-findings", "email-question", "email-reply", "email-send", "email-gone", "lockdown-yes", "that-phone"];

export function mayLoosen(id: string): boolean {
  return wayOfId(id) !== "never" && !strictPhrases.includes(id);
}

type Loose = { phrase: string; id: string };

type Ready = { ask: Ask; has: RegExp[]; may: ReadonlySet<string> };
type Named = { id: string; say: string };

const oneAs1 = (text: string): string => text.replace(/\bone\b/g, "1");
const wordsOf = (text: string): string[] => oneAs1(text).split(/\s+/).filter((word) => word !== "");
const smallWords = new Set(wordsOf(small));
const askWords = new Set([...wordsOf(small), ...wordsOf(asking)]);

const contrast = new Set(wordsOf("on off up down out in left right no half full warm warmer cool cooler cold white red orange yellow green mint blue purple pink black brown grey gray louder quieter faster slower brighter dimmer wake awake sleep asleep gaming coding bedtime film reading bed today tomorrow next last previous not stop start open close"));
const likeWords = (words: string): string[] => words.replace(/\((?:[^()]|\([^()]*\))*\)\??/g, "~").split("|").filter((word) => /^[a-z]+$/.test(word) && !contrast.has(word));

const ready: readonly Ready[] = asks.filter((ask) => mayLoosen(idOf(ask))).map((ask) => ({ ask, has: ask.has.map((words) => new RegExp(`(?<= )(?:${oneAs1(words)})(?= |$)`)), may: new Set([...wordsOf(ask.may ?? ""), ...ask.has.flatMap(likeWords), ...(ask.asks === true ? askWords : smallWords)]) }));

const firsts = ready.filter((one) => one.ask.first === true);
const elsewhereTrains = /\b(?:from|last|home|tonight)\b|\bto [A-Z]/;
const plainOnly = new Set(asks.filter((ask) => ask.plain === true).map((ask) => ask.id));

function idOf(ask: Ask): string {
  return ask.id === "projector" ? "projector-on" : ask.id;
}

const known = new Set([...askWords, ...asks.flatMap((ask) => [...wordsOf(ask.may ?? ""), ...ask.has.flatMap((words) => words.match(/[a-z]{3,}/g) ?? [])])]);
const bySound = new Map<string, string>();
for (const word of known) if (word.length >= 4) for (const sound of soundsOf(word)) if (!bySound.has(sound)) bySound.set(sound, word);

const interjections = new Set(wordsOf("yes no okay right oh ah so well now then hey hi hello oi look listen god christ jesus blimey crikey flip sorry wait great good lovely nice perfect brilliant excellent fine cool alright anyway anyhow boring rubbish finally ugh brr tada hurray sweet sorted done quick quickly morning evening afternoon night cheers ta enough next stop"));
const blocked = /^(?:i|we) (?:want|need) (?:the|my|a|an|you|it|that|this)\b|\bhiya\b|^(?:hi|hey|hello) [a-z]|\b(?:said|says|told|telling|asked|asking|talking to|speaking to)\b|^(?:do not|never|not|if|when|whenever|unless|until|once|after|before|while|at|in|by|from|later|tomorrow|tonight|next|every|then|and then|who|which|did|does|do|is|are|was|were|has|have|should|shall|why|how|what|where)\b|\b(?:can|could|would|will|are|do|did|have) you\b|\byou (?:can|could|should|need|have to|are|were)\b|^(?:back|move|carry|go|put|turn|get|take|bring|come|give|open|close|make|tell|ask|help|pass|grab|show|play|stop|pause|send|save|add|remove|delete|set|start|run|lock|print|cancel|clear|call|ring|skip|keep|leave|let|forget|scrap|ditch|bin|drop|wipe|empty|tick|mark|teach|quiz|explain|research|look up|design|email|reply|text|write|snooze|lose|unlock|restart|undo|revert|reverse|change|swap|dim|brighten|mute|unmute|resume|find|walk|say|repeat|read|end|finish|stick|switch|speak|talk|remind|order|buy)\b|\b(?:have not got|have got no|got no|not got|do not have|have no)\b(?! (?:a clue|all (?:day|night)|time|the time|a minute|any idea|idea|energy|the energy))|\brun out\b|\bnot going\b/;
const chatter = /^(?:i|it|we|there|god|too|so|no|yes|nobody|everyone|someone|got|just|been|bit|still|not feeling|can not|because|cold|dark|bright|loud|early|late)\b/;

const timed = /\b(?!1\b)\d+|\bo'? ?clock\b|\b(?:midnight|midday|noon|minutes?|hours?|seconds?|days?|weeks?|soon|when|whenever|if|unless|until|once|after|before|later|every|each|first thing)\b/;

const state = /^(?!(?:tell|ask|make|see|check|find|show|put|turn|get|set|have)\b|after\b|before\b|until\b|whenever\b|unless\b|soon\b|while\b|by\b|at\b|in\b|next\b|later\b|then\b|what\b|where\b|who\b|how\b|when\b|which\b|why\b|he\b|she\b|they\b|if\b|as\b|once\b|there\b|not\b)(?:[a-z]+ ){1,3}(?:is|are|was|were|has|wants|needs)\b(?!.*\b(?:said|told|asked)\b)/;
const reason = /^(?:i|we|he|she)\b/;
const dueThen = /\b(?:at|in(?! (?:a (?:minute|min|sec|second|bit|moment)|the|my)\b)|when|whenever|until|by|once|if|unless|soon|(?:every|each) (?:day|morning|night|evening|hour|minute|week|time|\d+))\b/;

const tooMuch = /(?:'s| is| are) (?:a bit |far |way |much )?too\b/i;
const holdOff = /\bstill (?:reading|watching|working|using|playing|eating|up|here)\b|\bnot (?:done|finished|ready)\b|\btoo early\b|^1 (?:minute|sec|second|moment|tick)$/;
const partly = /\broom$|^no more than\b|^it is (?:just|only)\b|\b(?:is|are) fine\b|\bstay (?:on|off|up)\b|\b(?:in|by) (?:there|the (?!wall\b|way\b|dark\b|end\b|morning\b|evening\b)[a-z]+|my (?!room\b)[a-z]+)\b|\b(?:upstairs|downstairs|bathroom|kitchen|hall|hallway|lounge|living room|landing|garage|garden|loft|office|toilet|loo|dining room|spare room)\b|^not (?:that|this|those|these|them|all)\b|^(?:just|only|except|apart from|but|1 of|half|most|all but|upstairs|downstairs|or)\b|^the (?:[a-z]+ )?1\b/;

const wantsDoing = /^(?!(?:i|we|he|she|they|you|dogs?|the dogs?|[a-z]+ dogs?)\b).*\b(?:needs?|wants?|could do with|has to|have to|should|must|ought to) (?:to be |to |a |be )?[a-z]*(?:ing|ed|off|on|up|down)\b/;
const howItIs = /^\W*(?:(?:right|oh|look|so|and|but|yeah),? )*(?:the|my|that|this|our)\s+(?:[a-z']+\s+){0,2}(?:lights?|lamps?|strips?|leds?|bulbs?|projector|tv|telly|cameras?|bedtime mode|gaming mode|coding mode)(?:'s|\s+is|\s+are)\s+(?!too\b)|^\W*(?:bedtime|gaming|coding|quiet) mode's\s+(?:still\s+)?on\b/i;
const wearing = /^(?:(?:my|the) )?(?:shoes|boots|coat|hat|headphones|headset|slippers|glasses|pyjamas|gloves) (?:on|off)$/;
const levelled = new RegExp(`${nouns.source}(?: (?:is|are|was|still|way|a|bit|far|so|really|well|back|not))* (?:too|off|on(?! (?:the|my|a|it))|up|down|loud|quiet|bright|dim|dark|low|high)\\b`);

export function harmless(given: Clause): boolean {
  const clause = { ...given, words: given.words.replace(/^(?:(?:and|so|but|then) )+(?=.)/, "") };
  if (clause.words === "" || /^(?:go on )?let us (?:see|have a look)(?: (?:what|how|if|who|where)\b.*)?$/.test(clause.words)) return true;
  if (/^(?:i (?:do|did) not want|you (?:have|had) not|actually (?:i|we) (?:have got|have)|(?:i|we) (?:have already|already have|have got (?:it|1|some|enough|plenty|loads|that)$))/.test(clause.words)) return false;
  if (/^(?:i should have\b.*|you are (?:(?:so|a|bit|too|very|dead|really|way|well|still) )*(?:loud|quiet|noisy|shouting)\b.*)$/.test(clause.words)) return true;
  if (wantsDoing.test(clause.words) || /\b(?:needs?|wants?|has|have) to be\b/.test(clause.words) || (!/^shut up\b/.test(clause.words) && / (?:on|off)(?: (?:now|please|too|as well))?$| (?:up|down) now$/.test(clause.words) && !/^(?:i|we|he|she|they|you|it|there|not|come|go|time|for)\b|\b(?:is|are|was|were|am|has|have)\b/.test(clause.words) && !wearing.test(clause.words)) || /^(?:so )?no (?!idea|problem|worries|bother|rush|way|chance|point|wonder|doubt|good|use|thanks|offence|joke)[a-z]+$/.test(clause.words)) return false;
  if (state.test(clause.words) && !dueThen.test(clause.words)) return true;
  if (/^not (?:(?:those|these|them|it|this|that|off|on|back|yet|again|now|too|quite|1)\b ?){1,3}$/.test(clause.words)) return true;
  if (timed.test(clause.words) && !(reason.test(clause.words) && !dueThen.test(clause.words))) return false;
  if (wearing.test(clause.words) || howItIs.test(given.raw)) return true;
  if (clause.alone) return interjections.has(clause.words) || rudeAlone.test(clause.words) || (!known.has(clause.words) && !/^[A-Z]/.test(clause.raw) && /(?:ing|ed)$/.test(clause.words) === false);
  if (/^i(?: am| was)? (?:not )?(?:talking|speaking|telling|asking)\b/.test(clause.words)) return false;
  if (thingIs.test(given.raw) && !dueThen.test(clause.words) && !blocked.test(clause.words)) return true;
  if (/\b(?:he|she|they|i) (?:goes|go|went|was like|is like)$/.test(clause.words)) return false;
  return !blocked.test(clause.words) && (chatter.test(clause.words) || (clause.words.includes(" ") && (verbish.test(clause.words) || talk.test(clause.words))));
}
const verbish = /\b(?:is|are|was|were|am|be|been|have|has|had|got|can|could|will|would|should|do|does|did|want|wants|need|needs|like|love|hate|know|think|hope|hear|see|feel|feels|look|looks|sounds?|seems|getting|going|coming|trying|killing|hurting|doing|left|lost|came|went|found|gone|finished|forgot|missed|ran)\b/;
const thingIs = /^\W*(?:(?:the|my|our|that|this|his|her)\s+)?[a-z]+(?:\s+one)?'s\s+(?!(?:on|off|up|down)\b)[a-z]/i;
const describes = /^(?:the|with|from) (?:.* )?1s?$|^the (?:1s?|ones) /;
const talk = /^(?:(?:seen|done|missed|nodded|heard|watched|finished) .+|you (?:[a-z]+ )?(?:muppet|sod|thing|plonker|numpty|wally|idiot|donkey|pillock|melt)|for flip sake|as it goes|believe it or not|might as well|top of the morning|wrong way|what is it called|earn your keep|(?:sod|stuff|bugger|screw|seen enough|worse luck|wrong 1|time to|me and|off we) ?.*)$|^(?:(?:good|nice|lovely|well|fair|what|quick|as quick|right|oh|such|long|big|busy|rough|hard|mad|full|half|no|any|all|one|1|same|more|much|not|bit|about|only|enough|straight|sharp|nearly|almost|dead|pitch|too|poor|cheeky|silly) .*|.* (?:please|now|then|again|innit|day|night|time|job|lad|lot|soon|today|tonight))$/;
const rudeAlone = /^(?:hell|heck|crap|sod it|bugger|argh|knackered|shattered|please)$/;

function heardAs(words: string): string {
  return words
    .split(" ")
    .map((word) => (known.has(word) || nouns.test(word) || /\d/.test(word) || word.length < 4 ? word : (soundsOf(word).map((sound) => bySound.get(sound)).find((one) => one !== undefined) ?? word)))
    .join(" ");
}

function matches(one: Ready, words: string): { words: number; phrase: string } | null {
  let rest = ` ${words} `;
  const found: string[] = [];
  for (const pattern of one.has) {
    const match = pattern.exec(rest);
    if (match === null) return null;
    found.push(match[0]);
    rest = `${rest.slice(0, match.index)}|${rest.slice(match.index + match[0].length)}`;
  }
  if (one.ask.needs !== undefined && !one.ask.needs.test(words)) return null;
  if (one.ask.never?.test(words) === true || (one.ask.nots !== true && denied.test(rest))) return null;
  if (one.ask.asks !== true && (questioned.test(words) || insideOut.test(words))) return null;
  if (refused.test(words)) return null;
  if (musing.test(words)) return null;
  for (const word of rest.split(" ")) if (word !== "" && word !== "|" && !one.may.has(word)) return null;
  const phrase = typeof one.ask.to === "string" ? one.ask.to : one.ask.to(found);
  return phrase === null ? null : { words: found.reduce((count, words) => count + words.split(" ").length, 0), phrase };
}

const denied = /\b(?:not|never|without)\b|\bno (?:need|point|way|chance)\b/;
const refused = /^do not (?:tell|show|say|ask|explain)\b/;
const insideOut = /\b(?:is|are|does|did) (?:it|that|this|i|you)\b|^(?:have|has) (?:the|my) .*\b(?:been|had|eaten|got|gone)\b/;
const questioned = /^(?:(?:so|and|well|then|yes|no) )*(?:(?:is|are|am|was|were|did|does|had) |(?:do|have|has) (?:i|you|it|we|they|he|she|that|this|there|any) )/;
const musing = /^(?:i|we) (?:know|think|love|like|hate|wonder|said|told|was|were|had|used|always|never|might|hope|wish|remember|forgot|saw|heard|tried|will)\b/;

const frame = /^(?:(?:so|and|right|okay|yes|no|then|now|just|well|oh|please) )*(?:(?:can|could|would|will|may|shall) (?:you|i|we) |(?:i|we) (?:want|need|have got|got)(?: you)?(?: to)? |let us (?:have )?|you can |go and |just )*/;
const articles = /\b(?:the|a|an|my|your|our|some)\b ?/g;
const tail = /(?: (?:for (?:me|us)|for a bit|a bit|bit|now|then|again|yes|here|there))+$/;

export function keyOf(words: string): string {
  return words
    .replace(frame, "")
    .replace(tail, "")
    .replace(/^(?:give|bring|pull|get|open|display) (?:(?:up|me|us) )+(?=.)/, "show me ")
    .replace(articles, "")
    .replace(/^show (?:me |us )?/, "show ")
    .replace(/ {2,}/g, " ")
    .trim();
}

const onWall = / (?:up )?(?:on|onto|to|over on) (?:the |my )?(?:wall|screen|big screen|display)(?= |$)/;
const spanned = / for (?:the next |another |about |around |a good )?(\d{1,3}|an?|half an?|a couple of|a few) (seconds?|minutes?|hours?)( and a half)?(?= |$)/;
const seeing = /^(?:(?:go|head|take me|turn|move|swap)(?: over| back)?(?: (?:it|the wall|the screen|the calendar|the weather|the page))? (?:to|onto) |(?:show|see|give|get|bring|pull|open|put|display|view|load|fetch|have|take|check|watch|find|look|flash|read) (?:(?:up|on|out|me|us|at|a|quick|look|peek|gander|squint|of|to|see|have|through|over|let|get|into) )*)/;
const ending = /(?: (?:page|pages|tab|screen|up|open|there|here|again|now|then|thing|one|back|on|for me|for us|for a bit|for a minute|a sec|a second|a minute|a moment|please|out|bit))+$/;
const opening = /^(?:the|a|an|my|your|our|that|this|me|us|some|those|these|all|of) /;

const between = new Set("show see put get give open bring the my a an your for of in at on is are what how to from that this and i you me us".split(" "));

function thingIn(words: string): string {
  let thing = words.replace(/\ball(?: of)?(?: the| my)? /, "every ").replace(ending, "");
  while (opening.test(thing)) thing = thing.replace(opening, "");
  const kept = thing.split(" ").filter((word) => word !== "");
  if (/^(?:what|where|how|which|who)$/.test(kept[0] ?? "")) return kept.filter((word) => !/^(?:the|a|an|my|your|is|are|am)$/.test(word)).join(" ");
  const telling = kept.filter((word) => !between.has(word));
  return [...new Set(telling.length === 0 ? kept : telling)].sort().join(" ");
}

const singular = (thing: string): string => thing.replace(/s\b/g, "");

const alike: Readonly<Record<string, string>> = { forecast: "weather", whether: "weather", "2nd": "second", "3rd": "third", "4th": "fourth", forth: "fourth", nd: "", weathers: "weather", pictures: "picture", timetable: "trains", cue: "queue", different: "another", other: "another" };
const soft = new Set("whole full entire every favourite view latest current proper little big nice actual live main tab page yes just going up there today screen quick".split(" "));

function thingsLike(thing: string): string[] {
  const words = thing.split(" ");
  const sorted = (some: readonly string[]): string => [...new Set(some.filter((word) => word !== ""))].sort().join(" ");
  const same = sorted(words.map((word) => alike[word] ?? word));
  const harder = sorted(same.split(" ").filter((word) => !soft.has(word)));
  return [...new Set([thing, singular(thing), same, singular(same), harder, singular(harder)])].filter((one) => one !== "" && !vague.has(one));
}

type PageAsk = { thing: string; span: string; keep: boolean; sure: boolean; bare?: boolean };
const physical = new Set(["window", "room", "front door", "door front", "door", "key", "game", "print", "printer", "server"]);
const vague = new Set(["the", "my", "a", "me", "put", "turn", "open", "get", "show", "shows", "make", "that", "this", "it", "one", "next", "last", "what", "other", "same", "folder", "wall", "screen", "page", "tab", "thing", "back", "all", "map thing", "up next", "again", "everything", "after", "before", "now", "off", "on", "up", "down", "made", "going", "said", "phone", "time", ""]);

const saidAlone = new Set("mum music robot game train weather day month week tomorrow today tonight monday saturday email mail reminder light football film door room window key print printer server stop next back time date phone picture".split(" "));

function bareThing(text: string): string | null {
  const words = text.replace(/^(?:(?:the|my|your) )+/, "").split(" ");
  if (/ (?:is|are|was|were|has)(?: |$)|^print\b| (?:on|off|going)$|\bmusic\b.* (?:up|down)\b/.test(text) || /\bmode\b|\bdrive\b| (?:in|to|into|off|from|onto) /.test(text) || words.length > 5 || (words.length === 1 && saidAlone.has(words[0].replace(/s$/, "")))) return null;
  return /\b(?:all|every)(?: of)? (?:that|it|them|this|those|these)\b/.test(text) ? null : /^(?:what|which|who|why|how|when|where|is|are|does|did|do|turn|put|open|close|go|make|stop|play|next|last|every|another|any|some|i|it|that|this|we|you|no|not)\b/.test(text) ? null : thingIn(text);
}

function pageAskIn(words: string): PageAsk | null {
  let text = ` ${words}`;
  if (/^have an? (?:good|nice|great|lovely|safe)\b| going$|^move it to (?:[a-z]+day|tomorrow|next)\b/.test(words) || (/^turn\b.* (?:on|off)$/.test(words) && !onWall.test(text))) return null;
  if (/^print (?:this|that|the|it|a)\b/.test(words)) return null;
  if (!onWall.test(text) && (/^ ?(?:(?:put|get|turn) )?(?:the |my )?music (?:back )?(?:on|up)(?: (?:a|bit|little|touch|notch|more|again|now))*$|\bthe music (?:back )?up\b/.test(text) || /^(?:put|get|have|play|hear|give|want|fancy)\b.*\b(?:some|a bit of|a few|the) (?:music|tunes|songs?)(?: (?:on|up))?$/.test(words.replace(frame, "")))) return null;
  if (/ (?:on|to|in|into|onto|off) (?:my |the )?(?:phone|brain|favourites?|(?:[a-z]+ )?list)\b/.test(text)) return null;
  if (/^ ?put\b.* (?:star|favourite)?\b.* on (?:this|that|it)\b/.test(text) && !onWall.test(text)) return null;
  const span = spanned.exec(text);
  if (span !== null) text = text.replace(span[0], "");
  const wall = onWall.test(text);
  if (wall) text = text.replace(onWall, "");
  text = text.trim().replace(frame, "");
  const keep = (/^(?:keep|leave|hold|pin)\b/.test(text) && (wall || / (?:up|there)\b| on$/.test(text))) || / (?:to )?(?:stay|staying) (?:up|on)\b/.test(` ${text}`);
  if (keep) text = text.replace(/^(?:keep|leave|hold|pin) /, "").replace(/ (?:to )?(?:stay|staying) (?:up|on)\b/, "");
  if (keep && !wall && !/ (?:up|there)\b/.test(words)) return null;
  if (/^ ?put (?:a|the|some) (?:film|movie|show|song|record|game|programme) on$/.test(words) && !wall) return null;
  const verb = seeing.exec(text);
  const lost = /^me (?=.)/.test(text);
  const paged = / (?:page|tab)\b/.test(text);
  const upEnd = / up(?: there| here)?$/.test(text) && text.split(" ").length <= 7;
  if (verb === null && !wall && !lost && !paged && !keep && !upEnd && span === null) return null;
  const thing = thingIn(verb === null ? text : text.slice(verb[0].length));
  if (/\bmode\b/.test(thing) || (/^(?:every(?: that| of that| it| them| this)?|(?:that|it|them|this) every)$/.test(thing) && !/\bpages?\b/.test(text)) || (/^drive(?: mode)?$/.test(thing) && !paged) || vague.has(thing) || (verb !== null && /^open\b/.test(verb[0]) && !wall && !paged && physical.has(thing))) return null;
  const up = / up$/.test(text) || / up\b/.test(text);
  if (verb === null && /^(?:what|which|who|why|how|when|is|are|does|did|do)\b/.test(text)) return null;
  if (verb !== null && !wall && !paged && !up && !keep && span === null && (/^(?:check|read|find|watch|take(?! me to\b)|get(?! (?:me|us|up)\b))\b/.test(verb[0]) || (/^put\b/.test(verb[0]) && !/ on\b/.test(text)))) return null;
  const sure = wall || paged || upEnd || lost || keep || span !== null || (verb !== null && (up || !/^(?:give|get|have|put)\b/.test(verb[0])));
  return { thing, keep, sure, span: span === null ? "" : ` for ${span[1]} ${span[2]}${span[3] ?? ""}` };
}

function plain(text: string): string {
  return plainVerbs(withoutNames(coreOf(flat(text))));
}

type PageIndex = { names: Map<string, Named>; says: Map<string, string>; words: ReadonlySet<string>; sounds: ReadonlyMap<string, string> };

const indexes = new WeakMap<readonly WallPageWords[], PageIndex>();
const noPages: PageIndex = { names: new Map(), says: new Map(), words: new Set(), sounds: new Map() };

function pageIndex(pages: readonly WallPageWords[] | null): PageIndex {
  if (pages === null) return noPages;
  const held = indexes.get(pages) ?? readIndex(pages);
  indexes.set(pages, held);
  return held;
}

function readIndex(pages: readonly WallPageWords[]): PageIndex {
  const names = new Map<string, Named>();
  const spare = new Map<string, Named>();
  const says = new Map<string, string>();
  const all = wallNames(pages);
  for (const page of all) {
    for (const say of page.say) {
      const words = plain(say);
      const shows = page.say.find((one) => one.startsWith("show ")) ?? say;
      const key = keyOf(words);
      if (!says.has(key) && !/^(?:show )?(?:what|how|that|this|it)?$/.test(key)) says.set(key, say);
      const thing = pageAskIn(words)?.thing;
      if (thing !== undefined && /^(?:show|put|open|take)\b/.test(say) && !names.has(thing)) names.set(thing, { id: page.id, say: /^show/.test(say) ? say : shows });
      if (thing !== undefined && /^(?:show|put|open|take)\b/.test(say) && !spare.has(singular(thing))) spare.set(singular(thing), { id: page.id, say: /^show/.test(say) ? say : shows });
    }
  }
  const titled = new Map<string, WallPageWords | null>();
  for (const page of all) {
    const thing = thingIn(plain(page.title));
    titled.set(thing, titled.has(thing) ? null : page);
  }
  for (const [thing, named] of spare) if (!names.has(thing)) names.set(thing, named);
  for (const [thing, page] of titled) if (page !== null && thing !== "" && page.say.length > 0 && !names.has(thing)) names.set(thing, { id: page.id, say: page.say[0] });
  const words = new Set([...names.keys()].flatMap((key) => key.split(" ")).filter((word) => word.length >= 4));
  const sounds = new Map<string, string>();
  for (const word of words) for (const sound of soundsOf(word)) if (!sounds.has(sound)) sounds.set(sound, word);
  return { names, says, words, sounds };
}

function oneOff(one: string, other: string): boolean {
  if (Math.abs(one.length - other.length) > 1) return false;
  let from = 0;
  while (from < one.length && one[from] === other[from]) from++;
  let end = 0;
  while (end < Math.min(one.length, other.length) - from && one[one.length - 1 - end] === other[other.length - 1 - end]) end++;
  return Math.max(one.length, other.length) - from - end <= 1;
}

function pageHeard(thing: string, { words, sounds }: PageIndex): string {
  return thing
    .split(" ")
    .map((word) => (words.has(word) || word.length < 5 ? word : (soundsOf(word).map((sound) => sounds.get(sound)).find((one) => one !== undefined) ?? (word.length < 7 ? word : ([...words].find((one) => one.length >= 6 && oneOff(one, word)) ?? word)))))
    .sort()
    .join(" ");
}

const strictKey = (words: string): string => keyOf(words).replace(/\b(?:that|it)\b/g, "this");
const answersOnly = /^(?:reminder-|email-(?:send|gone)|lockdown-yes|that-phone)/;
const strictKeys = new Set<string>();
const himselfKeys = new Set<string>();
const phraseKeys = new Map<string, { id: string; say: string }[]>();
const exactly = new Set<string>();
for (const phrase of phrases as readonly Phrase[]) {
  for (const say of [...phrase.says, ...(phrase.id === "stop" ? stopWords : [])]) {
    exactly.add(requestIn(say));
    if (!mayLoosen(phrase.id) && !answersOnly.test(phrase.id)) (phrase.id === "drive-himself" ? himselfKeys : strictKeys).add(strictKey(plain(say)));
    if (!mayLoosen(phrase.id) || ["page", "tab-name", "two-at-once", "routine"].includes(phrase.id)) continue;
    const key = keyOf(plain(say));
    if (key === "") continue;
    const held = phraseKeys.get(key) ?? [];
    if (!held.some((one) => one.say === say && one.id === phrase.id)) held.push({ id: phrase.id, say });
    phraseKeys.set(key, held);
  }
}

const answerOnly = new Set([...phrasesWords, "not today", "yes", "yeah", "yep", "no", "back", "next", "trains", "done"]);
const elsewhere = /\b(?:shout|yell|whisper|scream|cri|murmur|mutter|repli|announc)(?:s|ed|es|ied|ing|ered)\b|\bladies and gentlemen\b|\bbrought to you\b|\bwelcome back to\b|\bone you might\b|\bgood (?:dog|boy|girl|lad)\b|\bgood ?night,? (?:everybody|everyone|and)\b|\byou lose\b|^\s*and (?:now for|finally|for our|that's (?:all we|it from))\b/i;
const idioms = /(?:^|[.!?,]\s*)(?:well done|you can say that again|see you|hiya)\b/i;
const playable = /^(?:songs?|tracks?)$/;
const devices = / ((?:(?:desk|ceiling|bedside|main|big) )?(?:lights?|lamps?)|led strips?|strips?|(?:bedroom|spare room|living room|kitchen) tv|tv in the (?:bedroom|spare room|living room|kitchen)|projector|printer light|quiet mode|music|songs?|tracks?|slideshow|alarm|phone|your voice|walkthrough|step \d+|model for the [a-z ]+?)(?= )/;
const pronoun = / ?\b(?:it|(?:that|this)(?! (?:is|are|was|were|has|had|i|we|you|goes|page|song|print|tab|screen|wall|model)\b)|them|those|these|that 1|this 1)\b ?/;
const telling = /^\s*(?:(?:i|we|he|she|they)(?:'m|'ve)? (?!want|need|wanna|would|'d)|(?:the|my|his|her|our|it|there|that|this)\b.*(?:\b(?:is|are|was|were|has|have)\b|'s\b|'re\b))/i;
const beforeThat = /,?\s+before (?:i|we|he|she|they)\b[^,.!?]*(?=[,.!?]|$)/i;
const aside = /,?\s+(?:so (?:that )?(?:i|we|he|she|they)|while (?:i|we)|cos|because|cuz|'cause)\b[^,.!?]*(?=[,.!?]|$)/i;
const leftAlone = /^leave (?:it|them|that|those|these|this)(?: (?:alone|be|now|for now|for a bit|then|as (?:it|they) (?:is|are)|how (?:it|they) (?:is|are)))*$/;
const stays = /^(?:please )?(?:leave|keep) (?:it|them|that|those|these|this)\b/;
const isPage = (found: Loose): boolean => /^(?:page|tab)/.test(found.id);
const filler = /\b(?:thing|things|one|1|page|tab|bit|you know|what is it called|is it)\b/g;
const nounsAll = new RegExp(nouns.source, "g");

export function quietly(clause: Clause): boolean {
  return clause.alone ? interjections.has(clause.words) : harmless(clause);
}

function saidAgain(clause: Clause, about: string): boolean {
  if (/^(?:not|no)\b| (?:on|off)$/.test(clause.words) || verbed.test(clause.words)) return false;
  const thing = thingIn(clause.words.replace(filler, "").trim());
  const said = new Set(singular(about).split(" "));
  return thing !== "" && !vague.has(thing) && singular(thing).split(" ").every((word) => said.has(word));
}

function sameThings(clause: Clause, about: string): boolean {
  if (clause.alone || ((chatter.test(clause.words) || state.test(clause.words)) && !levelled.test(clause.words))) return true;
  const said = about.replace(/s\b/g, "");
  return [...clause.words.matchAll(nounsAll)].every(([noun]) => said.includes(noun.replace(/s$/, "")));
}

const asked = /\b(?:can|could|would|will|may) (?:you|we|i|u)\b|\bany chance\b|\bmind\b|\bfancy\b|\bshall (?:we|i)\b|\bd'?(?:you|ya|yer) (?:want|wanna)\b|\bdo you (?:want|wanna)\b|\bplease\b|\bpossible\b|\bhow about\b|\bwhy not\b|\bhow'?s about\b/i;
const questioning = /^(?:what|when|where|which|who|why|how|is|are|do|does|did|has|have|can|any|am|got)\b|\?$/;
for (const key of ["", ...phraseKeys.keys()]) for (const keys of [strictKeys, himselfKeys]) keys.delete(strictKey(key));
const strictSaid = (words: string, himself: boolean): boolean => / /.test(words) && (strictKeys.has(strictKey(plainVerbs(words))) || (himself && himselfKeys.has(strictKey(plainVerbs(words)))));
const toldHim = /^(?:dogs-(?:fed|walked)$|office-|not-going|work-|day-off|awake|morning-up|im-back|found-phone|reminder-done)/;
const gotIt = /^\W*(?:.*\b(?:find|ring|where).*[,.!?]) *(?:(?:oh|ah|no|wait)\b[\s,]*)*(?:(?:i've )?(?:got|found) it|(?:there|here) it is|it's (?:in|on|under) (?:my|the) [a-z]+)\W*$/i;
const aBit = (said: string): boolean => clausesOf(said).clauses.some((one) => /\b(?:lights?|lamps?|strips?|leds?|up|down|brighter|lighter|dimmer|lower|higher)\b/.test(one.words) && /\b(?:bit|little|touch|notch|slightly|more)\b/i.test(one.raw));
const twoQuestions = (some: readonly Clause[]): boolean => {
  const asks = some.filter((one) => /^(?:and |so |but )?(?:what|when|where|how|who|which|why)\b/.test(one.words));
  return asks.length > 1 && !asks.slice(1).every((one) => one.words.replace(/^(?:and|so|but) /, "").split(" ").every((word) => asks[0].words.split(" ").includes(word)));
};
const itsAbout = /^(?:the|my|that|this|our) (?!lights?\b|lamps?\b)[a-z]+(?: [a-z]+)? (?:is|are|has|have)\b/;
const needsAll = /^(?:tab-name|page-for|what-can-i-say|answer)/;
const noThing = new RegExp(`^(?:(?:so|and|but|well) )?no (?!more\\b)(?:[a-z]+ )?${nouns.source.slice(2)}`);
const wideOpen = new Set(["lights-power", "lights-level", "lights-look", "room-scene", "tv-power", "tv-open", "walk-start", "pieces-named", "say-word", "list-add", "print-add", "build-add", "model-show", "bedtime-at", "note", "walk-without"]);

const joins = /,? +(?:and then|then|and also|and)[ ,]+(?=[a-z])|[,.!] +(?=(?:turn|put|show|stick|play|pause|switch|open|set|dim|gaming|coding|bedtime|quiet mode|room to|lights?|stop|resume|add|volume|music|projector|louder|quieter|what's|how's)\b|(?:the |my )?(?!leave\b|keep\b|with\b)(?:[a-z]+ ){1,3}(?:on|off)(?:$|[,.!]))/i;

const listing = /^(?:add|put|stick|pop|bung|whack|chuck|get)\b/i;
const addressed = /^(?:(?:go on then|come on then|right|okay|ok|morning|evening|good morning|good evening|hey|hi|so|well|yeah|yes|oh|service|jarvis)[\s,.!]+)+(?=[a-z])/i;

function partsOf(said: string): string[] {
  const text = tidied(flat(said)).replace(/[.!?]+$/, "").replace(addressed, "");
  const parts = text.split(joins).map((part) => part.trim()).filter((part) => part !== "");
  for (let at = parts.length - 2; at >= 0; at--) {
    if (!listing.test(parts[at]) || /\blist\b/i.test(parts[at]) || !/\blist\b/i.test(parts[at + 1]) || listing.test(parts[at + 1])) continue;
    parts.splice(at, 2, `${parts[at]} and ${parts[at + 1]}`);
  }
  return parts;
}

const device = "(?:(?:desk|ceiling|main|big|bedside|bedroom|spare room|living room|kitchen|printer|led|room) )?(?:lights?|lamps?|strips?|telly|tele|tv|projector)";
const opener = new RegExp(`(?<!\\b(?:desk|ceiling|main|big|bedside|bedroom|spare room|living room|kitchen|printer|led|room)(?:'s)?)(?<!\\bon(?= pause\\b(?! (?:the|my|it|that|this)\\b))) (?=(?:(?:turn|put|show|stick|play|pause|switch|open|close|set|dim|brighten|resume|skip|mute|make|keep|go back|find my|next (?:song|track)|quiet mode|gaming mode|coding mode|bedtime mode|music|volume|what'?s|how'?s|who'?s|where'?s|when'?s)\\b|(?:the |my )?${device}\\b))`, "i");
const cutShort = /\b(?:when|while|if|unless|until|till|once|before|after|i|you|we|he|she|they|it|not|don'?t|never|to|the|a|an|my|your|and|or|but|with|for|than|that|what|how|where|why|who|because|cos|so|no|turn|put|just|only|leave|then|do|does|did|is|are|was|can|could|will|would|should|any|which)$/i;
const wholeWord = /^(?:goodnight|bedtime|louder|quieter)$/i;
const hisText = /\b(?:notes?|remind|search|research|look up|google|design|teach|ask|say|says|said|saying|told|called|write|jot|email|message|text|explain|if|when|unless|once|every|don'?t|not|never|no|sorry|wait|actually|instead|except|(?:i|we|he|she|they) (?:like|love|hate|prefer))\b/i;
const asideAt = /(?<!\b(?:when|while|if|unless|until|till|once|before|after|that|what|how|where|why|who|which|because|cos|so|and|but|as|than|time|moment|minute|second|like|think|know|say|said|sure|hope|only|not|or|then|even|is|was|are|now|no|nah|nope|actually|sorry|wait)) (?=(?:i|we)(?:'?ve| have| can'?t| cannot|'?m| am) |(?:it'?s|they'?re|that'?s) (?!on\b|off\b|time\b))/gi;

const bareThings = /^\W*(?:every|any|all|the|my|our|that|this|those|these) [a-z]+(?: [a-z]+)?$/i;

const asideApart = (said: string): string => (said.split(/\s+/).length < 4 || /[,.;:!?]\s|^\W*why\b/i.test(said) ? said : said.replace(asideAt, (space: string, at: number, whole: string) => (whole.slice(0, at).trim().includes(" ") && !bareThings.test(whole.slice(0, at)) ? `,${space}` : space)).replace(/, its (?=[a-z])/gi, ", it's "));

const talkedOf = /^\W*(?:in|on|with|having|imagine|there'?s|there (?:is|are|was|were)|we'?ve got|maybe|perhaps|tomorrow|tonight|later|at \w+|he|she|they|it|got home|next door|power cut|everything|everyone)\b|\bmode'?s (?:lights?|music)\b|\bon at (?:\d|\w+ (?:turn|put|switch|show|set|lights?)\b)/i;
const oddLight = new RegExp(`^(?!(?:(?:can|could|will|would|you|please|and|then|also|right|okay|just|turn|switch|put|get|stick|whack|knock|flick|pop|have|all|of|both|the|my|them|those) )*${device}\\b).*\\b(?:lights?|lamps?|strips?)\\b.* (?:on|off)$`, "i");

function brokenUp(part: string, reads: (piece: string) => boolean): string[] {
  const bits = part.split(opener);
  if (bits.length < 2 || bits.length > 8) return [part];
  const best: (string[] | null)[] = [[]];
  for (let end = 1; end <= bits.length; end++) {
    best[end] = null;
    for (let from = end - 1; from >= 0; from--) {
      const before = best[from];
      const piece = bits.slice(from, end).join(" ").trim();
      if (before === null || before.length + 1 <= (best[end]?.length ?? 0) || (!piece.includes(" ") && !wholeWord.test(piece)) || (end < bits.length && cutShort.test(piece)) || !reads(piece)) continue;
      best[end] = [...before, piece];
    }
  }
  return best[bits.length] ?? [part];
}

const skipping = /^skip (?:it|this|that)(?: (?:1|song|track))?$/;

const showingOff = /\bshow (?!me\b|us\b|(?:my )?mu[mn]\b)(?:my|(?:my |the |our )?[a-z]+(?: here)?) what you can(?: bloody)? do\b/;

function likeOthers(at: number, split: readonly string[], read: readonly (string | null)[], own: (phrase: string) => boolean): string | null {
  const part = split[at];
  const thing = plainVerbs(coreOf(part)).replace(/^(?:the|my) /, "");
  if (thing === "" || thing.split(" ").length > 6 || blocked.test(thing)) return null;
  const before = read.slice(0, at).findLast((one) => one !== null) ?? null;
  const after = read.slice(at + 1).find((one) => one !== null) ?? null;
  if (before !== null && after !== null && / (?:on|off)$/.test(before) && / (?:on|off)$/.test(after) && before.slice(-2) !== after.slice(-2)) return null;
  for (const other of [before, after]) {
    if (other === null) continue;
    const way = /^(?:turn|switch|put) .+ (on|off)$/.exec(other)?.[1];
    const level = /^set .+ to (\d{1,3} percent)$/.exec(other)?.[1];
    const list = nouns.test(thing) || !mayBeItem(thing) ? undefined : /^(?:add|put) .+ (?:to|on) the (.+? )?list$/i.exec(other)?.[1];
    const named = /^(.+?) (?:to|on) the ([a-z]+) (?:list|1)$/.exec(thing);
    const tries = list !== undefined ? [named === null ? `add ${thing} to the ${list}list` : `add ${named[1]} to the ${named[2]} list`] : way !== undefined ? [`turn the ${thing} ${way}`, `turn the ${thing.replace(/ (?:on|off)$/, "")} ${/ (on|off)$/.exec(thing)?.[1] ?? way}`] : level !== undefined ? [`set the ${thing} to ${level}`] : /^show m[ey]\b/.test(other) ? [`show me the ${thing}`, `show me ${thing}`] : [];
    const found = tries.find(own);
    if (found !== undefined) return found;
  }
  return null;
}

const joined = /^\W*(?:(?:and|or|what about|how about|same for|on|at|in|by|about|back (?:one|a)|that (?:i|we|he|she|the|my|it)|the last|the first|the second)\b|what time\W*$)/i;
const bareDay = /^\W*(?:(?:and|no|or|on|actually|sorry|oh|i meant|yes|yeah)\b[\s,]*)*(?:(?:next|this) )?(?:mon|tues|wednes|thurs|fri|satur|sun)day(?:'s)?(?:[\s,.!?]+(?:please|yeah|yes|yep|thanks|ta|then))*\W*$/i;
const unsureOf = /\b(?:maybe|perhaps|probably|not sure|don't know|dunno|i think|or|got work|at work|in tomorrow|going in)\b/i;
const laterBed = /\bthen (?:i'm|i am|i'll|we're|we'll|it's)\b.*\bbed\b/i;
const elsewhereLit = /\b(?:lights?|lamps?|telly|tv)\b[^,.!?]*\bon\b[^,.!?]*\b(?:(?:in|at) (?!here\b|the morning\b|bed\b|a\b)|upstairs|downstairs|outside\b)|\b(?:bathroom|kitchen|hall|hallway|landing|loft|garage|garden|porch|lounge|living room|dining room|office|toilet|shed|car|[A-Z][a-z]+'s)\s+(?:lights?|lamps?|telly|tv)(?:'s|\s+is|\s+are)\b/;
const anothersPhone = /\b(?:her|his|their|(?:some|any)(?:body|one)'s|mum's|dad's|[A-Z][a-z]+'s) phone\b/;
const mustHear = /\b(?:tomorrow|today|(?:mon|tues|wednes|thurs|fri|satur|sun)day|week|day) off\b|\bwork from home\b|\bworking from home\b|\bnot (?:in|going in|at work) (?:today|tomorrow|on)\b|^(?:i|we) (?:could do with\b|(?:must|should) (?:remember|buy|get|ring|call|order)\b)|^(?:i|we) need (?!a\b|an\b|to\b|some\b|the\b|it\b|you\b|my\b|that\b|this\b|something\b|more\b|help\b)/;
const verbed = /\b(?:turn|put|show|play|pause|stop|open|set|dim|add|skip|find|ring|read|tell|keep|switch|stick)\b/i;
const yielding = new Set(["back", "show-back", "show-next", "tv-open"]);
const lit = "(?:the |my )?((?:[a-z]+ )?(?:lights?|lamps?|strips?|leds?|projector|tv))";
const short: readonly [RegExp, string][] = [
  [new RegExp(`^${lit} (on|off)$`, "i"), "turn the $1 $2"],
  [new RegExp(`^(?:switch|put) ${lit} (on|off)$`, "i"), "turn the $1 $2"],
  [new RegExp(`^(?:turn|switch) (on|off) ${lit}$`, "i"), "turn the $2 $1"],
  [new RegExp(`^${lit} (?:to|at) (\\d{1,3}) percent$`, "i"), "set the $1 to $2 percent"],
];

function fullLength(phrase: string): string {
  const said = phrase.replace(/[.!?]+$/, "");
  const found = short.find(([pattern]) => pattern.test(said));
  return found === undefined ? phrase : said.replace(found[0], found[1]).toLowerCase();
}

const onlyWay = new Map<string, string>([["note", "note this"], ...[...new Set(asks.map((ask) => ask.id))].flatMap((id) => {
  const ways = new Set(asks.filter((ask) => ask.id === id).map((ask) => ask.to));
  const [way] = ways;
  return ways.size === 1 && typeof way === "string" ? [[id, way] as [string, string]] : [];
})]);
const standsAnyway = /^(?:misheard|not-me|not-now|found-phone|stop-ring|alarm-off|morning-stop)/;
const stillMoves = /^drive-(?:off|cameras-off)$/;
const fillerOnly = /^\W*(?:(?:go on|can|could|you|cancel|um+|uh+|er+m?|right|okay|oh|well|yes|yeah|no)\b\W*)+$/i;
const onItsOwn = /^(?:awake|im-back|morning-|reminder-|walk-|bench-|alarm-|work-|page-mode|conversation|stop|quiz)/;
const onlyUms = /^(?:note|email-reply|email-send|list-remove|list-clear|print-remove|print-tick|build-off|forget-word|reminder-|day-off|away|lockdown|that-phone)/;
const tidyingFor = (ids: readonly string[]): Tidying => (ids.some((id) => onlyUms.test(id) || wayOfId(id) === "never") ? "ums" : ids.includes("say-word") ? "twice" : ids.every(mayLoosen) ? "all" : "rude");

export function cleaned(said: string, ids: (said: string) => readonly string[]): string | null {
  const as = ids(said);
  if (as.length === 0) return null;
  const tidy = tidied(said, tidyingFor(as));
  if (tidy === "" || tidy.replace(/[.!?]+$/, "") === said.trim().replace(/[.!?]+$/, "")) return null;
  const now = ids(tidy);
  return now.length === as.length && now.every((id) => as.includes(id)) ? (/\?\s*$/.test(said) && !tidy.endsWith("?") ? `${tidy}?` : tidy) : null;
}

function remembered(ids: (said: string) => readonly string[]): (said: string) => readonly string[] {
  const kept = new Map<string, readonly string[]>();
  return (said) => {
    const held = kept.get(said) ?? ids(said);
    if (kept.size >= 64) kept.clear();
    kept.set(said, held);
    return held;
  };
}

export const mostWords = 60;
const itemsOf = (phrase: string): string[] => (/^add (.+) to .+ list$/i.exec(phrase)?.[1] ?? "").split(/,\s*|\s+and\s+/i).filter((item) => item !== "");
const takesTime = new Set(["walk-later", "page-mode-keep", "tab-name", "reminder-snooze", "again-in", "not-now", "morning-snooze", "note", "never-mind", "stop"]);
const bareWords = (said: string): string => flat(said).toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, "").trim();

export function createLoosely(given: { pages(): readonly WallPageWords[] | null; ids(said: string): readonly string[] }): Loosely {
  const options = { pages: given.pages, ids: remembered(given.ids) };
  const himself = given.ids("robot, have a look round").includes("drive-himself");
  const tabbed = (title: string): string[] =>
    (options.pages() ?? []).flatMap((page) => {
      const id = bareTabIn(title, options.pages(), page.id);
      const say = id === null || id === page.id ? undefined : page.tabs?.find((tab) => tab.id === id)?.say[0];
      return say === undefined ? [] : [say];
    });
  const within = (words: string, whole: boolean, telling: boolean, fits: Fits): Loose | null => {
    const index = pageIndex(options.pages());
    const { names, says } = index;
    const verbs = plainVerbs(words);
    const key = keyOf(verbs);
    const page = /\bsome (?:music|tunes|songs?)\b/.test(words) ? undefined : / /.test(key) || !/^(?:show|put|open|go|get|)$/.test(key) ? says.get(key) : undefined;
    if (page !== undefined && fits(page, "page")) return { id: "page", phrase: page };
    for (const held of phraseKeys.get(key) ?? []) if ((telling || questioning.test(held.say)) && !(/ there$/.test(words) && questioning.test(held.say)) && (whole || !answerOnly.has(held.say)) && fits(held.say, held.id)) return { id: held.id, phrase: held.say };
    const tab = /^(?:.* )?([a-z]+(?: [a-z]+)?) tab(?: (?:up|there|on (?:the |my )?[a-z]+))*$/.exec(verbs)?.[1].replace(/^(?:the|my|to|me|open|show|see) /, "");
    const tabs = tab === undefined ? [] : tabbed(tab);
    const over = /^(?:can you |i want to )?(?!move it\b)(?:go|flick|turn|move|swap|skip)(?: it)?(?: over| across)? to (?:the )?([a-z]+)$/.exec(verbs.replace(frame, ""))?.[1];
    const one = whole ? /^(?:the )?([a-z]+) 1$/.exec(verbs.replace(frame, ""))?.[1] : undefined;
    if (one !== undefined && !vague.has(one) && tabbed(one).length > 0 && fits(one, "tab-name")) return { id: "tab-name", phrase: one };
    if (over !== undefined && tabbed(over).length > 0 && fits(over, "tab-name")) return { id: "tab-name", phrase: over };
    if (tab !== undefined && tabs.length > 1 && fits(tab, "tab-name")) return { id: "tab-name", phrase: tab };
    if (tabs.length === 1 && fits(tabs[0], "page")) return { id: "page", phrase: tabs[0] };
    const bare = whole && !/\b(?:i|we) have got\b|^music (?:on|up)$/.test(verbs) ? bareThing(verbs.replace(frame, "")) : null;
    const seen = pageAskIn(verbs) ?? (bare === null || bare === "" ? null : { thing: bare, span: "", keep: false, sure: false, bare: true });
    const pages = options.pages() ?? [];
    const thinged = seen === null ? undefined : [...thingsLike(seen.thing), ...thingsLike(pageHeard(seen.thing, index))].map((thing) => names.get(thing)).find((one) => one !== undefined);
    const tabSay = seen === null || seen.bare === true || thinged !== undefined ? null : tabNamed(pages, seen.thing, plain);
    const named = thinged ?? (tabSay === null ? undefined : { id: "tab", say: tabSay });
    const asked = (): Loose | null => {
      const found = ready
        .filter((one) => (whole || one.ask.alone !== true) && (telling || one.ask.asks === true))
        .flatMap((one) => {
          const match = matches(one, verbs) ?? (verbs === words ? null : matches(one, words));
          return match === null ? [] : [{ id: idOf(one.ask), live: one.ask.live === true, ...match }];
        })
        .sort((one, other) => Number(other.live) - Number(one.live) || other.words - one.words)
        .find((one) => fits(one.phrase, one.id));
      return found === undefined ? null : { id: found.id, phrase: found.phrase };
    };
    if (seen !== null && named !== undefined) {
      const told = seen.sure ? null : asked();
      if (told !== null) return told;
      const long = /^ for (?:\d{1,3}|an?|half an?) hours?|^ for (\d{1,3}) minutes?/.exec(seen.span);
      const phrase = seen.keep || (long !== null && !(Number(long[1] ?? 60) <= 10)) ? `keep the ${named.say.replace(/^show (?:me )?(?:the |my )?/, "")} up${seen.span}` : `${named.say}${seen.span}`;
      if (fits(phrase, "page")) return { id: "page", phrase };
    }
    return asked();
  };
  const tryWords = (words: string, whole: boolean, telling: boolean, fits: Fits): Loose | null => {
    for (const way of pageWays(plainVerbs(words))) {
      const shown = within(way, whole, telling, fits);
      if (shown !== null && /^(?:page|keep-up)/.test(shown.id)) return shown;
    }
    const found = within(words.replace(showingOff, "show them what you can do"), whole, telling, fits);
    if (found !== null) return found;
    const mended = mendedWords(plainVerbs(words), pageIndex(options.pages()).words);
    const mendedPage = mended === null ? null : within(mended, whole, telling, fits);
    if (mendedPage !== null && isPage(mendedPage)) return mendedPage;
    const heard = heardAs(words);
    return heard === words ? null : within(heard, whole, telling, fits);
  };
  const putIn = (words: string, before: string, telling: boolean, fits: Fits): Loose | null => {
    const { names } = pageIndex(options.pages());
    if (/ \d+$/.test(before) && /\d/.test(words)) return null;
    const place = (thing: string): string => words.replace(pronoun, ` ${thing} `).replace(/ {2,}/g, " ").trim();
    const said = before.replace(frame, "").replace(/^(?:have got|leave|left) /, "");
    const whole = tryWords(place(said), true, telling, fits);
    if (whole !== null) return whole;
    if (/^(?:show (?:me |us )?|put |open |give (?:me |us )|let (?:me |us )(?:see |have )|get )(?:it|that|this)\b/.test(plainVerbs(words))) {
      const shown = tryWords(/^(?:what|show|see)\b/.test(said) ? said.replace(/^(?:see|what is)/, "show me what is") : `show me ${said}`, true, telling, fits);
      if (shown !== null && shown.id !== "that-wall") return shown;
    }
    const thing = before.split(" ").filter((word) => !between.has(word));
    for (let length = Math.min(4, thing.length); length >= 1; length--) {
      for (let from = 0; from + length <= thing.length; from++) {
        const key = [...new Set(thing.slice(from, from + length))].sort().join(" ");
        const named = vague.has(key) ? undefined : (names.get(key) ?? names.get(singular(key)));
        if (named === undefined) continue;
        const asked = plainVerbs(words).replace(pronoun, ` ${named.say.replace(/^show (?:me )?(?:the |my )?/, "")} `).replace(/ {2,}/g, " ").trim();
        const found = pageAskIn(asked) === null ? null : tryWords(asked, true, telling, fits);
        if (found !== null) return found;
      }
    }
    const device = devices.exec(` ${before} `)?.[1];
    return device === undefined ? null : tryWords(place(/\b(?:last|previous|before)\b/.test(before) && playable.test(device) ? "last song" : device), true, telling, fits);
  };
  let alive: Fits = () => false;
  let justNow = "";
  const answering = (): boolean => alive("yes", "alarm-yes") || (/\bnew\b/.test(justNow) && alive("yes please", "whats-new-more"));
  const oneAsk = (one: Loose | null, other: Loose): boolean => one !== null && one.id === other.id && (one.phrase === other.phrase || !/^(?:page|tab|list|print|build|lights|tv|volume|music-volume|mode|note)/.test(one.id));
  const alsoAsked = (one: Clause, found: Loose | null, fits: Fits): boolean => {
    if (mustHear.test(one.words.replace(/^(?:(?:and|so|but|please) )+/, "")) && !(found !== null && /^(?:office-|not-going|work-|day-off)/.test(found.id))) return false;
    if (/^(?:and |so )?(?:i|we) (?:are|am|have run) out of [a-z]/.test(one.words) && found !== null && !isAdd(found.id)) return false;
    if (found !== null && /^(?:gaming|coding|mode)/.test(found.id) && !/\b(?:for|until)\b/.test(found.phrase) && /^(?:i|we) (?:have )?(?:only )?(?:have )?got (?:only )?(?:\d+|an?|half an) (?:hours?|minutes?)\b/.test(one.words)) return false;
    const wish = /^(?:(?:and|so) )?(?:i|we) (?:want|need|would like) to (.+)$/.exec(one.words)?.[1];
    const wished = wish === undefined ? null : tryWords(wish, true, true, fits);
    if (wished !== null && (found === null || !oneAsk(wished, found))) return false;
    if (interjections.has(one.words)) return !((/^(?:yes|no)$/.test(one.words) && answering() && !(found !== null && /^(?:alarm-|whats-new)/.test(found.id))) || options.ids(one.raw).some((id) => id.startsWith("reminder-") && fits(one.raw, id)));
    const ids = options.ids(one.raw).filter((id) => fits(one.raw, id));
    if (ids.length > 0 && !(found !== null && ids.includes(found.id)) && !ids.some((id) => /^(?:stop|never-mind)$/.test(id))) return false;
    const other = tryWords(one.words, true, true, fits);
    return other === null || /^(?:stop|never-mind)$/.test(other.id) || (isPage(other) && !/^good ?night/.test(one.words) && (found === null || !isPage(found) || state.test(one.words) || chatter.test(one.words))) || (found !== null && oneAsk(other, found));
  };
  const range = (clauses: readonly Clause[], telling: boolean, fits: Fits): Loose | null => {
    for (let length = clauses.length; length >= 1; length--) {
      for (let from = clauses.length - length; from >= 0; from--) {
        const rest = [...clauses.slice(0, from), ...clauses.slice(from + length)];
        const words = undoubled(clauses.slice(from, from + length).map((one) => one.words).join(" ").trim());
        if (words === "" || (from > 0 && clauses[from].later) || noThing.test(words)) continue;
        if (length > 1 && twoQuestions(clauses.slice(from, from + length))) continue;
        const pointing = pronoun.test(words);
        if (clauses.slice(from, from + length).some((one) => howItIs.test(one.raw) || (clauses.length > 1 && leftAlone.test(one.words)))) continue;
        if (pointing) {
          for (const other of [...clauses.slice(0, from).reverse(), ...clauses.slice(from + length)]) {
            if (clauses.indexOf(other) > from && (other.later || verbed.test(other.words) || clauses.slice(0, from).some((one) => itsAbout.test(one.words)))) continue;
            if (twoQuestions([other, ...clauses.slice(from, from + length)]) || interjections.has(other.words) || isCorrection(other.words) || /^(?:can|could|will|would) (?:you|we|i)\b/.test(other.words)) continue;
            const meant = rest.every((one) => one === other || harmless(one)) ? putIn(words, other.words, telling, fits) : null;
            if (meant !== null) return meant;
          }
        }
        if (/\b(?:it|them)\b/.test(words) && clauses.slice(0, from).some((one) => itsAbout.test(one.words))) continue;
        if (alreadyDone.test(clauses.slice(from, from + length).map((one) => one.raw).join(", "))) continue;
        const inWords = new Set(words.split(" "));
        if (rest.some((one, at) => at >= from && /^(?:(?:oh|actually|wait|yes) )*(?:no|not)$|^(?:actually|hang on|hold on|wait|leave) /.test(one.words) || (at >= from && /^\s*(?:but |oh |no )?actually\b/i.test(one.raw)))) continue;
        const odd = rest.filter((one) => !harmless(one) && !(one.words.split(" ").every((word) => inWords.has(word)) && !/ (?:on|off)$/.test(one.words)) && !saidAgain(one, words) && !(describes.test(one.words) && pageAskIn(plainVerbs(words)) !== null));
        if (odd.some((one) => !one.words.includes(" ") || !nouns.test(one.words))) continue;
        if (pointing && rest.some((one) => nouns.test(one.words))) continue;
        const itself = length === 1 && rest.length > 0 ? options.ids(clauses[from].raw).find((id) => mayLoosen(id) && fits(clauses[from].raw, id)) : undefined;
        const found = itself !== undefined && !wideOpen.has(itself) && !plainOnly.has(itself) && !needsAll.test(itself) && !answerOnly.has(bareWords(clauses[from].raw)) ? { id: itself, phrase: bareWords(clauses[from].raw) } : tryWords(words, rest.length === 0, telling, rest.every((one) => interjections.has(one.words) || (chatter.test(one.words) && !/[A-Z]/.test(one.raw.slice(1).replace(/\bI\b/g, "")))) ? fits : (phrase, id) => !plainOnly.has(id) && !/^(?:list|print|build)-add$/.test(id) && !(id === "trains" && rest.some((one) => elsewhereTrains.test(one.raw))) && fits(phrase, id));
        if (found !== null && odd.every((one) => oneAsk(tryWords(one.words, true, telling, fits), found)) && rest.every((one) => (one.words.split(" ").every((word) => inWords.has(word)) && (!/ (?:on|off)$/.test(one.words) || oneAsk(tryWords(one.words, true, telling, fits), found))) || saidAgain(one, words) || (isPage(found) && describes.test(one.words)) || alsoAsked(one, found, fits)) && !(found.id.startsWith("music-") && rest.some((one) => /^(?:just|only|except|apart from|but)\b/.test(one.words))) && !(/^(?:lights-|tv-power)/.test(found.id) && rest.some((one) => (/ off$|^pause|^stop/.test(found.phrase) && holdOff.test(one.words)) || partly.test(one.words) || (one.alone && !interjections.has(one.words) && !rudeAlone.test(one.words)))) && rest.every((one) => sameThings(one, `${words} ${found.phrase}`))) return found;
      }
    }
    return null;
  };
  const pageKnown = (said: string): boolean => {
    if (!named(requestIn(said).replace(/ for .+$/, "")) && /\bfor\b/.test(said) && /^show us\b/.test(requestIn(said))) return false;
    const thing = pageAskIn(plain(said))?.thing;
    const { names } = pageIndex(options.pages());
    return thing !== undefined && thingsLike(thing).some((one) => names.has(one));
  };
  const keptAsIs = (said: string, live: Fits, last: Before | null = null): boolean => options.ids(said).some((id) => !wideOpen.has(id) && !(id === "no-i-meant" && last !== null) && !(id === "page-for" && (!pageKnown(said) || /\bshow us\b/i.test(said))) && !(id === "design-change" && nouns.test(coreOf(said))) && live(said, id));
  const anotherPage = (words: string): boolean => {
    const thing = /^not (?:just |only |all )?(?:the |my |this )(.+?)(?: (?:1|page|tab))?$/.exec(words)?.[1];
    return thing !== undefined && !devices.test(` ${thing} `) && (thingsLike(thingIn(thing)).some((one) => pageIndex(options.pages()).names.has(one)) || tabNamed(options.pages() ?? [], thing, plain) !== null);
  };
  const firstOf = (said: string, fits: Fits): Loose | null => {
    if (options.ids(said).includes("undo")) return null;
    const { clauses, question } = clausesOf(said);
    if ((question && !asked.test(flat(said)) && !/\bagain\b/i.test(said)) || clauses.length > 4) return null;
    const words = plainVerbs(clauses.map((one) => one.words).join(" "));
    for (const one of firsts) {
      const found = matches(one, words);
      if (found !== null && !options.ids(said).includes(idOf(one.ask)) && fits(found.phrase, idOf(one.ask))) return { id: idOf(one.ask), phrase: found.phrase };
    }
    return null;
  };
  const loosely = (said: string, fits: Fits, live: Fits): Loose | null => {
    if (exactly.has(requestIn(said)) && options.ids(said).some((id) => live(said, id))) return null;
    if (idioms.test(said) || elsewhere.test(said) || keptAsIs(said, live) || bareTabIn(said, options.pages()) !== null) return null;
    const tidy = tidied(said);
    if (tidy !== said.trim() && tidy !== "" && options.ids(tidy).some((id) => !mayLoosen(id) && live(tidy, id))) return null;
    if (named(requestIn(said))) return null;
    const split = clausesOf(said);
    const { question } = split;
    const clauses = split.clauses.filter((one) => !anotherPage(one.words));
    const telling = !question || asked.test(flat(said));
    if (clauses.length === 0 || clauses.length > 8 || (!live("", "page-mode-keep") && (clauses.some((one) => strictSaid(one.words, himself)) || strictSaid(clauses.map((one) => one.words).join(" "), himself)))) return null;
    const at = clauses.findLastIndex((one) => isCorrection(one.words));
    if (at > 0 && at < clauses.length - 1 && /^(?:(?:can|could|will) you )?(?:take|remove|delete|cross|tick|clear|empty|cancel|bin|wipe|unlock|restart|lock)\b/.test(clauses[0].words)) return null;
    if (at >= 0 && at < clauses.length - 1) {
      const after = clauses.slice(at + 1);
      const first = range(clauses.slice(0, at), telling, fits);
      if (first !== null && after.every((one) => /^(?:i|we|they|it|he|she|you)\b/.test(one.words) && harmless(one))) return /\bsorry\b/.test(clauses[at].words) && !after.some((one) => holdOff.test(one.words)) ? first : null;
      if (first !== null && /^(?:wait|hang on|hold on)$/.test(clauses[at].words) && !after.every((one) => pronoun.test(one.words) || !one.words.includes(" "))) return null;
      const itself = after.length === 1 && !answerOnly.has(bareWords(after[0].raw)) ? options.ids(after[0].raw).find((id) => mayLoosen(id) && live(after[0].raw, id)) : undefined;
      if (itself !== undefined && !wideOpen.has(itself) && !needsAll.test(itself)) return { id: itself, phrase: bareWords(after[0].raw) };
      const headThing = lightIn(first?.phrase ?? "") ?? devices.exec(` ${clauses.slice(0, at).map((one) => one.words).join(" ")} `)?.[1] ?? null;
      if (headThing !== null && pronoun.test(after.map((one) => one.words).join(" "))) {
        const meant = tryWords(after.map((one) => one.words).join(" ").replace(pronoun, ` ${headThing} `).replace(/ {2,}/g, " ").trim(), true, telling, fits);
        if (meant !== null) return meant;
      }
      for (const phrase of first === null ? [] : (followsOn(`no, ${after.map((one) => one.words).join(", ")}`, { phrase: fullLength(first.phrase), undoable: false }, quietly)?.phrases ?? [])) {
        const meant = range([{ words: /'s weather/.test(phrase) ? plain(phrase) : plainVerbs(phrase), raw: phrase, alone: false, later: false }], telling, fits);
        if (meant !== null) return meant;
      }
      const found = range(after, telling, fits);
      if (found !== null && bareDay.test(after.map((one) => one.raw).join(", ")) && first?.id !== "page") return null;
      if (found !== null) return found;
      const head = at === 0 ? [] : clauses[at - 1].words.split(" ");
      const last = after.map((one) => one.words).join(" ");
      const most = at === 0 || (timed.test(head.join(" ")) && dueThen.test(head.join(" "))) ? 0 : Math.min(last.split(" ").length + 1, 4, head.length - 1);
      for (let cut = 1; cut <= most; cut++) {
        const spliced = tryWords(`${head.slice(0, -cut).join(" ")} ${last}`, true, telling, fits);
        if (spliced !== null) return spliced;
      }
      return null;
    }
    return range(at === clauses.length - 1 && at > 0 ? [] : clauses, telling, fits);
  };
  const showing = /\b(?:see|show|look|up)\b/i;
  const tabbedTo = (said: string, found: Loose, fits: Fits): string => {
    const pages = options.pages() ?? [];
    const main = found.id !== "page" ? undefined : pages.find((page) => page.tabs !== undefined && page.say.includes(found.phrase));
    if (main === undefined || !onlyThePage(main, found.phrase, plain)) return found.phrase;
    const { clauses } = clausesOf(said);
    const meant = clauses.slice(clauses.findLastIndex((one) => isCorrection(one.words)) + 1).map((one) => plainVerbs(one.words));
    const words = meant.filter((one) => pageAskIn(one) !== null || (/^(?:the|my|for|on|at|this)\b/.test(one) && one.split(" ").length <= 5) || (/^(?:what|how) (?:is|will)\b/.test(one) && wordsIn(plain(main.title)).some((word) => one.split(" ").includes(word))) || meant.length === 1).join(" ");
    const tab = tabInPage(pages, main.id, words, plain);
    return tab !== null && fits(tab, "page") ? tab : found.phrase;
  };
  const spoken = (said: string, fits: Fits, live: Fits): string | null => {
    const found = loosely(said, fits, live);
    if (found !== null) return tabbedTo(said, found, fits);
    const cut = said.replace(aside, "");
    const short = showing.test(cut) ? cut.replace(beforeThat, "") : cut;
    if (short === said || telling.test(short) || !/ /.test(short.trim())) return null;
    return own(short, live) && options.ids(short).every(mayLoosen) ? short.replace(/[\s,.!?]+$/, "") : (loosely(short, fits, live)?.phrase ?? null);
  };
  const own = (said: string, live: Fits): boolean => options.ids(said).some((id) => mayLoosen(id) && live(said, id)) || named(requestIn(said));
  const sameAsk = (one: string, other: string): boolean => /^(?:louder|quieter|speak|talk)/.test(one) && /^(?:louder|quieter|speak|talk)/.test(other) && options.ids(one).join() === options.ids(other).join();
  const pageOf = (phrase: string): string | null => {
    const request = requestIn(phrase);
    const shown = wallNames(options.pages() ?? []).find((page) => page.say.includes(request) || page.say.includes(request.replace(/ for (?:an?|\d+|half an?) .+$/, "")));
    return shown?.id ?? null;
  };
  const runTogether = (said: string, now: Moment, fits: Fits): { phrase: string; parts?: string[] } | null => {
    if (hisText.test(said) || talkedOf.test(said) || (said.match(/\bmode\b/gi)?.length ?? 0) > 1 || /\?\s*\S/.test(said) || haltIn(said)) return null;
    const parts = partsOf(said);
    const split = parts.flatMap((part) => brokenUp(part, (piece) => !clausesOf(piece).question && !oddLight.test(piece) && (own(piece, now.live) ? options.ids(piece).every(mayLoosen) : spoken(piece, fits, now.live) !== null)));
    const found = split.length < 2 || split.filter((part) => /^(?:keep|leave|hold)\b/i.test(part)).length > 1 ? null : chained(said, now, fits, split);
    return found?.parts === undefined ? null : found;
  };
  const chained = (said: string, { chains, live, last }: Moment, fits: Fits, split: string[] = partsOf(said)): { phrase: string; parts?: string[] } | null => {
    while (split.length > 1 && !clausesOf(split[0]).clauses.some((one) => own(one.raw, live) || own(plainVerbs(one.words), live)) && clausesOf(split[0]).clauses.every((one) => harmless(one) && alsoAsked(one, null, fits)) && spoken(split[0], fits, live) === null) split.shift();
    if (split.length < 2 || split.length > 4 || split.some((part) => clausesOf(part).clauses.some((one) => isCorrection(one.words)))) return null;
    const read: (string | null)[] = [];
    for (const part of split) {
      const before = read.at(-1) ?? (read.length === 0 && last !== null ? plainest(last).phrase : null);
      const thing = before === null || before === undefined ? null : /\bdogs\b/.test(before) ? "the dogs" : (lightIn(before) ?? (screenIn(before) === null ? null : `the ${screenIn(before)}`));
      if (before?.endsWith(" off") === true && /\b(?:up|down)\b/i.test(part) && pronoun.test(` ${part.toLowerCase()} `)) return null;
      const whole = thing === "the dogs" && /^they\b|^they'?ve\b/i.test(part) ? part.replace(/^they(?:'?ve)?/i, (they) => (/ve$/i.test(they) ? "the dogs have" : "the dogs")) : thing !== null && pronoun.test(` ${part.toLowerCase()} `) ? part.replace(/\b(?:it|them|that|those)\b/i, thing) : part;
      const several = clausesOf(whole).clauses.length > 1;
      if (before !== null && /\b(?:music|song)\b/.test(before) && skipping.test(clausesOf(whole).clauses[0]?.words ?? "") && clausesOf(whole).clauses.slice(1).every((one) => harmless(one) && alsoAsked(one, null, fits))) {
        read.push("next song");
        continue;
      }
      const shown = before?.startsWith("show ") === true && /^(?:the|my) [a-z]+(?: [a-z]+)?$/i.test(whole) ? likeOthers(read.length, [...split.slice(0, read.length), whole], [...read, null], (phrase) => own(phrase, live)) : null;
      if (shown !== null) {
        read.push(shown);
        continue;
      }
      read.push(named(requestIn(whole)) ? whole : own(whole, live) && !several ? plainest({ phrase: whole, undoable: false }).phrase : (hisOwnPhrase(whole, fits, live) ?? (several && own(whole, live) ? null : spoken(whole, fits, live))));
    }
    const filled = read.map((one, at) => one ?? (/^\W*(?:and\s+)?[A-Z][a-z]+\W*$/.test(split[at]) && read.some((other) => /list$/.test(other ?? "")) ? null : likeOthers(at, split, read, (phrase) => own(phrase, live))));
    if (filled.some((one) => one === null || options.ids(one).some((id) => !mayLoosen(id) || (onItsOwn.test(id) && (live(one, id) || /^(?:go on|carry on|next|stop talking)$/.test(requestIn(one))))))) return null;
    const parts = filled
      .filter((one): one is string => one !== null)
      .filter((one, at, all) => !(tooMuch.test(split[at]) && at + 1 < all.length && lightIn(one) !== null && lightIn(one) === lightIn(all[at + 1])))
      .filter((one, at, all) => at === 0 || !(requestIn(one) === requestIn(all[at - 1]) || sameAsk(one, all[at - 1]) || (pageOf(one) !== null && pageOf(one) === pageOf(all[at - 1])) || (options.ids(one).includes("back") && pageOf(all[at - 1]) !== null)));
    if (parts.length === 1) return { phrase: parts[0] };
    if (parts.length === 2 && split.length === 2 && !verbed.test(split[0]) && parts.every((one) => pageOf(one) !== null)) {
      const second = plain(split[1]).split(" ");
      if (thingIn(plain(split[0])).split(" ").every((word) => soft.has(word) || second.includes(word))) return { phrase: parts[1] };
    }
    return parts.every(chains) ? { phrase: parts.join(" then "), parts } : null;
  };
  const isAdd = (id: string): boolean => /^(?:list|print|build)-add$/.test(id);
  const hisOwnPhrase = (said: string, fits: Fits, live: Fits): string | null => {
    if (elsewhere.test(said) || options.ids(said).some((id) => live(said, id))) return null;
    const nothingElse = (before: string): boolean => clausesOf(before).clauses.every((one) => alsoAsked(one, null, fits));
    const anItem = (item: string): boolean => options.ids(item).length > 0 || /\b(?:lights?|lamps?|music|tv|projector) (?:on|off)$/i.test(item);
    const takes = (one: { id: string; phrase: string }): boolean => mayLoosen(one.id) && !(one.id === "list-add" && itemsOf(one.phrase).some(anItem)) && options.ids(one.phrase).every(mayLoosen) && fits(one.phrase, one.id);
    const found = capturedIn(said, (before) => quietBefore(before) && nothingElse(before)).find(takes);
    if (found === undefined || !isAdd(found.id)) return found?.phrase ?? null;
    return capturedIn(said, (before) => notItems(before) && nothingElse(before)).some((one) => one.phrase === found.phrase) ? found.phrase : null;
  };
  const plainest = (last: Before): Before => {
    const ids = options.ids(last.phrase);
    const only = ids.map((id) => onlyWay.get(id)).find((one) => one !== undefined);
    if (only !== undefined && !(ids.includes("trains") && /^show me /i.test(last.phrase))) return { ...last, phrase: only };
    const item = ids.some((id) => /^(?:list|print|build)-add$/.test(id)) ? capturedIn(last.phrase, () => true)[0] : undefined;
    if (item !== undefined) return { ...last, phrase: item.phrase };
    const { clauses } = clausesOf(last.phrase);
    const mine: Fits = (_, id) => ids.includes(id);
    const found = range(clauses, true, mine) ?? clauses.map((one) => range([one], true, mine)).find((one) => one !== null) ?? null;
    return { ...last, phrase: fullLength(found === null ? last.phrase : found.phrase) };
  };
  const named = (request: string): boolean => options.pages()?.some((page) => page.say.includes(request) || page.tabs?.some((tab) => tab.say.includes(request))) === true;
  const quietBefore = (before: string): boolean => clausesOf(before).clauses.every((one) => harmless(one) || /^(?:we|i) (?:are|am) out of\b/.test(one.words));
  const notItems = (before: string): boolean =>
    /^\W/.test(before) ? !/\b(?:need|want|out of|run out|as well|too|also)\b/i.test(before) : clausesOf(before).clauses.every((one) => {
      const words = one.words.replace(/^(?:right|so|well|okay|oh|and|yes|no) (?=.)/, "");
      return interjections.has(words) || /^(?:the|my|our|that|this|before|while|running|dinner|tea|lunch|we are|i am) /.test(words) || (!/^(?:(?:i|we) (?:need|want)|got)\b/.test(words) && (chatter.test(words) || state.test(words)));
    });
  const inHisOwn = (phrase: string | null) => (phrase === null ? null : { phrase });
  const meant: Loosely = (said, now) => {
    const seen = new Map<string, boolean>();
    const fits: Fits = (phrase, id) => {
      const key = `${id} ${phrase}`;
      const known = seen.get(key);
      if (known !== undefined) return known;
      const fit = !(id === "drive-cameras-off" && /\bmy cam/i.test(said)) && !(id === "find-phone" && anothersPhone.test(said)) && !(id === "tv-power" && /\bjarvis on\b/i.test(said)) && (!/^review-(?:finished|needs-work)$/.test(id) || /\bpage\b/i.test(said) || (now.last !== null && options.ids(now.last.phrase).some((one) => one.startsWith("review-")))) && now.fits(phrase, id);
      seen.set(key, fit);
      return fit;
    };
    if (named(requestIn(said)) || (bareDay.test(said) && (now.last === null ? now.talking === true : !/calendar|weather|^what's on |^show me/.test(now.last.phrase)))) return null;
    if (options.ids(said).some((id) => id === "note" && now.live(said, id)) && /^\W*(?:(?:um|er|right|okay|jarvis)\b[\s,]*)*note (?:this|that)\b/i.test(said)) return inHisOwn(cleaned(said, options.ids));
    const first = firstOf(said, fits);
    if (first !== null) return { phrase: first.phrase };
    const kept = keptAsIs(said, now.live, now.last);
    const strict = !now.live("", "page-mode-keep") && clausesOf(said).clauses.some((one) => strictSaid(one.words, himself));
    if (strict) return inHisOwn(cleaned(said, options.ids));
    const lastIds = now.last === null ? [] : options.ids(now.last.phrase.split(" then ").at(-1) ?? "");
    if (now.last === null && now.talking && joined.test(said) && said.split(/\s+/).length <= 6 && !verbed.test(said) && !nouns.test(said.toLowerCase())) return null;
    const ids = options.ids(said).filter((id) => now.live(said, id));
    const joining = /^\W*(?:and|no|nah|nope|actually|also|sorry|oh|wait|then|now|plus|too)\b/i.test(said);
    const yields = ids.length > 0 && ids.every((id) => id === "design-change" || (id === "trains" && joining && /^(?:show me|what's on) /.test(now.last?.phrase ?? "")) || (/^(?:quieter|louder)$/.test(id) && /\bmusic volume\b/.test(now.last?.phrase ?? "") && !/\b(?:you|your|shouting)\b/i.test(said)) || (yielding.has(id) && (joining || (/^show-/.test(id) && lastIds.some((one) => /^music-(?:next|previous)$/.test(one))) || !exactly.has(requestIn(said))))) && !lastIds.some((id) => id.startsWith("design"));
    const complete = !yields && !joining && (ids.some((id) => now.live(said, id)) || (nouns.test(plainVerbs(clausesOf(said).clauses.map((one) => one.words).join(" "))) && spoken(said, fits, now.live) !== null));
    const plainAsk = now.last !== null && /^\W*(?:and|also|then|now|plus|oh)\b/i.test(said) && !lastIds.some((id) => /^(?:lights-|tv-|projector)/.test(id)) && /\b(?:lights?|lamps?|strips?|leds?|tv|projector)\b/.test(coreOf(flat(said)));
    const straight = plainAsk ? spoken(said.replace(/^\W*(?:(?:and|also|then|now|plus|oh)\b[\s,]*)+/i, ""), fits, now.live) : null;
    if (straight !== null) return { phrase: straight };
    if ((!kept || yields) && !complete && now.last !== null && lastIds.every(mayLoosen)) {
      const last = plainest(now.last);
      const follows = followsOn(said, last, quietly);
      if (follows === null) return null;
      for (const phrase of follows.phrases) {
        const wrong = follows.swapped && wasWrong(said, last.phrase, phrase);
        const same = own(phrase, now.live) && options.ids(phrase).every(mayLoosen) ? phrase : spoken(phrase, fits, now.live);
        if (same !== null) return { phrase: same, ...(wrong ? { wrong: true as const } : {}) };
      }
      const told = /^(?:(?:no|sorry|oh|wait|actually|nah)[\s,]+)*i (?:meant|mean|said|wanted)(?: to say)? (.+)$/i.exec(tidied(said).replace(/[.!?]+$/, ""))?.[1];
      const whole = told !== undefined && /^(?:for |on |at |in )?(?:today|tomorrow|tonight|next \w+|this \w+|\w+day)\W*$/i.test(told) ? undefined : told;
      const wanted = whole === undefined ? null : own(whole, now.live) && options.ids(whole).every(mayLoosen) ? whole : spoken(whole, fits, now.live);
      if (wanted !== null) return { phrase: wanted, ...(wasWrong(said, last.phrase, wanted) ? { wrong: true as const } : {}) };
    }
    const hisWords = kept ? null : hisOwnPhrase(said, fits, now.live);
    if (hisWords !== null) return { phrase: hisWords };
    return (kept ? null : chained(said, now, fits)) ?? inHisOwn(spoken(said, fits, now.live) ?? cleaned(said, options.ids));
  };
  const taking = (said: string, now: Moment): string | null => {
    const words = said.replace(/[\s,.!]+$/, "");
    if (own(words, now.live)) return options.ids(words).every(mayLoosen) && !options.ids(words).some((id) => onItsOwn.test(id)) ? plainest({ phrase: words, undoable: false }).phrase : null;
    const found = meant(words, { ...now, last: null });
    return found === null || found.parts !== undefined || options.ids(found.phrase).some((id) => !mayLoosen(id) || onItsOwn.test(id)) ? null : found.phrase;
  };
  const thingsIn = (words: string): string[] => [...plain(words).matchAll(nounsAll)].map(([noun]) => noun.replace(/s$/, ""));
  const putRight = (before: string, { after, dropped }: Changed, now: Moment): string | null => {
    const placed = /^(on|to|at|until|till|for|in) /i.exec(after)?.[1];
    const from = placed === undefined ? -1 : before.toLowerCase().lastIndexOf(` ${placed.toLowerCase()} `);
    const mended = endSwapped(before, after) ?? (from <= 0 ? null : `${before.slice(0, from)} ${after}`);
    const moved = mended === null ? null : taking(mended, now);
    if (moved !== null) return moved;
    const first = taking(before, now) ?? (before.includes(",") ? taking(before.split(",")[0], now) : null);
    if (first === null) return null;
    const things = thingsIn(first);
    const said = withoutWhy(after).replace(/^((?:to|yester)?(?:day|morrow|night)|week)'s$/i, "$1");
    if (stays.test(plain(said)) || /^(?:do not|not)\b/.test(plain(said))) return null;
    const follows = followsOn(`no, ${said}`, { phrase: fullLength(first), undoable: false }, quietly);
    const swapped = said.split(" ").length <= 4 ? (follows?.phrases ?? []).map((phrase) => taking(phrase, now)).find((one) => one !== null) : undefined;
    if (options.ids(said).some((id) => !mayLoosen(id))) return null;
    const adding = options.ids(first).some(isAdd);
    const whole = / /.test(said) && !(adding && swapped !== undefined && swapped !== null) ? taking(said, now) : null;
    const next = (/\bback\b/.test(said) ? (swapped ?? whole) : (whole ?? swapped)) ?? null;
    if (next === null || dropped !== null && dropped === next.toLowerCase()) return null;
    const kinds = options.ids(next);
    if (kinds.includes("trains") && !options.ids(first).includes("trains")) return null;
    if (/^(?:i|we)\b(?! (?:want|need)\b)/.test(plain(said)) && !kinds.some((id) => options.ids(first).includes(id) || (/^(?:office|work)-/.test(id) && options.ids(first).some((one) => /^(?:office|work)-/.test(one))))) return null;
    return kinds.some((id) => isAdd(id) || id === "note") && !kinds.some((id) => options.ids(first).includes(id)) || (whole === null && things.length > 0 && next === first) ? null : next;
  };
  const staysPut = (said: string, now: Moment): boolean =>
    changesOf(said).some((change) => stays.test(plain(change.after)) && !haltIn(change.before) && ((first) => first !== null && pageOf(first) === null && !named(requestIn(first)))(taking(change.before, now)));
  const instead = (said: string, now: Moment): Taken | null => {
    const kept = notTheOther(said);
    if (kept !== null) {
      if (/^\W*(?:(?:i|we|they|you) have|(?:i|we|they|you)'ve|it'?s)\b/i.test(kept)) return null;
      const phrase = taking(kept, now);
      return phrase !== null && (pageOf(phrase) !== null || named(requestIn(phrase)) || (/ (?:on|off)$/.test(phrase) && /\bnot (?:on|off)\W*$/i.test(said))) ? { phrase } : null;
    }
    const changes = changesOf(said);
    if (changes.length > 4) return null;
    for (const change of changes) {
      if (plainHaltIn(change.before) || options.ids(change.before).some((id) => !mayLoosen(id))) continue;
      const asks = change.before.split(/[\s,]+(?:and then|and|then)\s+/i);
      if (asks.length === 1) {
        const phrase = putRight(change.before, change, now);
        if (phrase !== null) return { phrase };
        continue;
      }
      const way = / (?:on|off)$/i.exec(asks[0])?.[0] ?? "";
      const read = asks.map((one) => taking(one, now) ?? (way === "" ? null : taking(`turn ${one}${way}`, now)));
      if (asks.length > 3 || read.some((one) => one === null)) continue;
      const each = read as string[];
      const about = thingsIn(change.after);
      const gone = change.dropped === null ? [] : thingsIn(change.dropped);
      const left = each.filter((one) => (gone.length === 0 || !thingsIn(one).some((thing) => gone.includes(thing))) && (!change.only || about.length === 0 || thingsIn(one).some((thing) => about.includes(thing))));
      if (gone.length > 0 && change.after === "" && left.length === each.length - 1 && left.length === 1) return { phrase: left[0] };
      if ((change.only || gone.length > 0) && left.length === 1 && about.some((thing) => thingsIn(left[0]).includes(thing))) return { phrase: taking(withoutWhy(change.after), now) ?? left[0] };
      const last = change.dropped !== null && gone.length > 0 ? null : putRight(asks[asks.length - 1], change, now);
      if (last === null || !thingsIn(last).some((thing) => thingsIn(each[each.length - 1]).includes(thing))) continue;
      const parts = [...each.slice(0, -1), last];
      if (parts.every(now.chains) && !parts.slice(0, -1).some((one) => thingsIn(one).some((thing) => thingsIn(last).includes(thing)))) return { phrase: parts.join(" then "), parts };
    }
    return null;
  };
  const together: Loosely = (said, now) => (named(requestIn(said)) ? null : runTogether(said, now, now.fits));
  const decided: Loosely = (said, now) => {
    alive = now.live;
    justNow = now.last?.phrase ?? "";
    if (unfinished(said) || saidOnCondition(said) || toSomebody(said, (word) => known.has(word) || interjections.has(word) || rudeAlone.test(word) || phraseKeys.has(word))) return null;
    if (said.split(/\s+/).length > mostWords) return haltIn(said) ? { phrase: "stop" } : null;
    if (noneOf.test(said) && !/\bmore\b/i.test(said)) return null;
    if (now.live("", "page-mode-keep") && moreToChange(said)) return null;
    const pieces = clausesOf(said).clauses;
    if (pieces.length > 1 && bareHalt(pieces[pieces.length - 1].raw) && !/\b(?:it|that|this)\b/i.test(pieces[pieces.length - 1].raw) && !bareHalt(said)) return { phrase: "stop" };
    if (bareHalt(said)) return bareWords(said) === "stop" ? null : { phrase: "stop" };
    if (/\bmy health\b|^\W*(?:the|my)\s+\w+'s\s+(?:open|here|on|up|gone|back|in|out|off|done)\b[^,.;]*\W*$|^\W*get up\W*$/i.test(flat(said))) return null;
    if (/^\W*never ?mind\b|\bnever ?mind\W*$/i.test(said) && bareWords(said) !== "never mind" && now.live("make it stop", "stop-ring")) return { phrase: "stop ringing my phone" };
    if (/\bnever ?mind\W*$/i.test(said)) return bareWords(said) === "never mind" || unfinished(said) ? null : { phrase: "never mind" };
    if (takenBack(said) && !now.live("make it stop", "stop-ring") && !(/\bforget (?:it|that)\W*$/i.test(said) && /\bpage\b/i.test(said))) {
      const first = said.replace(/[\s,.]+[^,.]*[\s,.!]*$/, "");
      const saidMore = clausesOf(first).clauses.some((one) => one.words.includes(" "));
      const asked = saidMore && (options.ids(first).length > 0 || named(requestIn(first)) || meant(first, { ...now, last: null }) !== null);
      if (asked) return { phrase: "never mind" };
      if (saidMore && !/\b(?:not now|leave it|forget (?:it|that))\W*$/i.test(said)) return null;
    }
    if (/\bphone\b/i.test(said) && gotIt.test(said)) return { phrase: "never mind" };
    if (calledOff(said) || laterBed.test(said) || (elsewhereLit.test(flat(said)) && pronoun.test(` ${coreOf(flat(said))} `))) return null;
    if (/\bthen\W*$/i.test(said) && /\b(?:at|until|for) /.test(now.last?.phrase ?? "") && !/\?\s*$/.test(said)) return null;
    if (staysPut(said, now)) return null;
    const moment = plainHaltIn(said) ? { ...now, last: null } : now;
    const apart = asideApart(said);
    const found = (answering() || now.live("", "page-mode-keep") || plainHaltIn(said) ? null : instead(said, now)) ?? together(said, moment) ?? meant(said, moment) ?? (apart === said ? null : (together(apart, moment) ?? meant(apart, moment)));
    const asks = (words: string): boolean => options.ids(words).length > 0 || meant(words, { ...now, last: null }) !== null;
    if (found !== null && notTold(said) && (found.parts ?? [found.phrase]).some((one) => options.ids(one).length > 0 && options.ids(one).every((id) => toldHim.test(id)))) return null;
    if (found !== null && answering() && ((unsureOf.test(said) && options.ids(found.phrase).some((id) => id === "alarm-yes")) || (/^\W*(?:to|\w+)day\b|^\W*tomorrow\b/i.test(said) && /^show /.test(found.phrase)))) return null;
    if (found !== null && /^\W*(?:yes|yeah|yep|yup|aye|no|nah|nope)\b/i.test(said) && answering() && !options.ids(found.phrase).some((id) => /^(?:alarm-|whats-new|never-mind|stop$)/.test(id))) return null;
    if (found !== null && options.ids(found.phrase).includes("never-mind") && now.live("cancel it", "reminder-cancel")) return null;
    if (found !== null && !(/\?\s*$|^\W*(?:any|is|are|when)\b/i.test(said) && options.ids(found.phrase).includes("trains")) && forLater(said, asks) && !options.ids(found.phrase).some((id) => takesTime.has(id))) return null;
    if (found !== null && found.parts === undefined && aBit(said) && /^(?:dim|brighten) /.test(found.phrase)) {
      const step = now.last === null ? null : nudged(found.phrase, plainest(now.last).phrase);
      return step === null ? found : { phrase: step };
    }
    return found === null || (found.parts === undefined && bareWords(found.phrase) === bareWords(said)) ? null : found;
  };
  const loose: Loosely = (said, now) => {
    const heard = decided(said, now);
    const found = heard !== null && (dayNotPage(said, heard.phrase) || (heard.parts ?? [heard.phrase]).some((one) => notKept(said, options.ids(one)))) ? null : heard;
    if (found?.phrase !== "stop" && !haltIn(said) && !now.live("", "page-mode-keep") && notAnOrder(said)) return now.back?.(), null;
    const back = takenBackAt(said) ?? takenBackAt(asideApart(said));
    if ([said, found?.phrase ?? ""].some((words) => options.ids(words).some((id) => (stillMoves.test(id) || (standsAnyway.test(id) && !/\b(?:no|nope|nah|wait)\b/i.test(said))) && now.live(words, id)))) return found;
    if (back === null || fillerOnly.test(back.first) || haltIn(back.first) || (found !== null && options.ids(found.phrase).some((id) => id === "never-mind" || id === "stop-ring")) || found?.phrase === "stop") return found;
    if (now.live("", "page-mode-keep")) return found !== null && !/\bstop\b/i.test(said) && /^(?:cancel|(?:i'm |we're |all )?(?:done|finished))\b/i.test(found.phrase) ? null : found;
    const does = (words: string): boolean => options.ids(words).some((id) => id !== "never-mind" && now.live(words, id)) || named(requestIn(words));
    const orders = (words: string): boolean => words !== "" && !/^(?:i|it|we|he|she|they|there|that|this)\b/i.test(words) && (does(words) || does(decided(words, { ...now, last: null })?.phrase ?? ""));
    return orders(back.rest) || /^(?:(?:just|please|and) )*(?:make|turn|put|set) (?:it|them) (?!back\b|how\b|as\b)/i.test(back.rest) || (!/^(?:leave|keep|carry|let)\b(?!')/i.test(back.after) && (orders(back.after) || (found !== null && (bareWords(back.after) === bareWords(found.phrase) || decided(back.after, { ...now, last: null })?.phrase === found.phrase)))) ? found : (now.back?.(), null);
  };
  loose.held = (said, live, took = said) => {
    const ids = [...new Set([said, took].flatMap((words) => options.ids(words).filter((id) => live(words, id))))];
    return notKept(said, ids) || heldBack(said, ids, (id) => !mayLoosen(id));
  };
  return loose;
}
