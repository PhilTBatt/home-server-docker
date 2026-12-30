import type { Done } from "./journal.js";
import { clausesOf, nouns, numbersIn, plainVerbs, tidied, type Clause } from "./loose-words.js";

export const followOnMs = 2 * 60_000;

export type LastOwn = { phrase: string; ms: number; said?: string | null; did: Done | null };
export type Before = { phrase: string; undoable: boolean };
type Follow = { phrases: string[]; swapped: boolean };

const lead = "(?:(?:no|yes|sorry|wait|actually|and|oh|also|then|okay|right|so|now|but|well|hang on|nah|plus|ooh|god|not that|not that 1|just|only|though|make that|even) )*";
const pointed = "(?:it|that|them|those|these|this|that 1|this 1)";
const again = new RegExp(`^${lead}(?:(?:can you )?do (?:that|it|the same)(?: thing)?(?: 1)? again|same again|again|1 more(?: time)?|once more|1 more of those|(?:do it )?(?:a )?(?:little )?bit more|(?:and )?more|another(?: 1)?|(?:do )?(?:that|it) (?:once|1) more(?: time)?|(?:ring|find|call|skip|turn|tip|dim|play|try) (?:it|that|them) again)$`);
const off = new RegExp(`^${lead}(?:(?:can you )?(?:cancel|scrap|undo|ignore|drop|bin|reverse) (?:it|that|that 1|this|the last 1)|(?:do not|did not) (?:do that|do it|mean that|mean it|want that)|(?:never mind|forget) (?:that|it)|i take it back|take that back|(?:turn|put|change|have) (?:it|that|them) back(?: again| to normal)?(?: (?:to )?how (?:it|they) (?:was|were))?|(?:changed my mind|i have changed my mind)(?: (?:about that|cancel (?:that|it)))?|(?:no )?leave (?:it|them) how (?:it|they) (?:was|were)|as you were)$`);
const flips = new RegExp(`^${lead}(?:can you |i want |i need )?(?:turn |put |get |have |make |bring |leave )?(?:${pointed} )?(?:right )?(?:back )?(on|off)(?: again| back| then| for me| now)*$`);
const levels = new RegExp(`^${lead}(?:can you |i want |i need )?(?:(?:that|they|it|you)(?: is| are)? )?(?:turn |put |make |go |have |take |bring )?(?:${pointed} )?(?:still )?(?:back )?(?:a )?(?:bit |little |much |way |tiny bit |touch |lot )?(?:too )?(brighter|lighter|dimmer|darker|dark|bright|dim|down|up|louder|quieter|loud|quiet|softer|lower|higher|faster|slower|fast|slow)(?: (?:a )?(?:bit|little|touch|more|then|again|now|1|notch|though))*$`);
const amount = new RegExp(`^${lead}(?:i (?:meant|mean|said|want) |can you |make (?:it|that|them) |turn ${pointed} |put ${pointed} |set ${pointed} |take ${pointed} |bring ${pointed} |have ${pointed} |dim ${pointed} |call it |say |try |go |let us say |bit more |a bit more |right |lower |higher |more |less |quieter |louder |dimmer |brighter |bit |back )*(?:(?:down |up |right )*(?:to|at|on|about) )?(\\d{1,3})(?: percent)?(?: (?:on|for) (?:that|it|them|there))?(?: then| instead)?$`);
const spans = new RegExp(`^${lead}(?:i (?:meant|mean|said|want) |make (?:it|that) |keep it |do |try |go |let us say |have |for |call it )*(?:for )?(half an hour|(?:an|a|\\d{1,3}|half an|a couple of|a few) (?:hours?|minutes?|seconds?)(?: and a half)?|\\d{1,3})(?: instead| then)?$`);
const times = new RegExp(`^${lead}(?:i (?:meant|mean|said|want) |make (?:it|that) |keep it |do |try |let us say |call it )*(?:(?:until|at|for) )?((?:half past |half |quarter past |quarter to |5 past |10 past |20 past |20 to |10 to |5 to )?\\d{1,2}(?: \\d\\d)?(?: (?:am|pm|o'?clock|o clock|in the morning))?|midnight|midday|noon)(?: instead| then)?$`);
const shades = new RegExp(`^${lead}(?:i (?:meant|mean|said|want) |can you |make (?:it|them) |turn (?:it|them) |put (?:it|them) |have (?:it|them) |go |try |what about |how about |do (?:it|them) )*(?:(?:it|them|on|to|in) )?(?!cool$|cool (?:then|instead)$)(warm white|cool white|warmer|warm|cooler|cool|cold|white|red|orange|yellow|green|mint|blue|purple|pink)(?: then| instead)?$`);
const backOne = new RegExp(`^${lead}(?:not that )?(?:too far )?(?:go |skip |put |take it )?(?:back(?: (?:a|1)(?: (?:song|track|tab|page|step))?)?|(?:the |to the )?(?:previous|last)(?: (?:1|song|track|tab|page|step))?|(?:(?:go |skip |take it )?(?:back )?to )?(?:the )?1 before(?: that)?|(?:go |skip |take it )back to (?:the )?(?:last|previous) (?:1|song|track)|(?:go |skip |take it )back to that(?: 1| song)?|put (?:the|that) last (?:1|song|track) back on)(?: i (?:really )?(?:like|liked|love|loved|was enjoying) (?:it|that|this)(?: (?:1|song|tune))?)?$`);
const onOne = new RegExp(`^${lead}(?:go to |show me |play |skip to |on to )?(?:the )?next(?: 1| step| tab| song| track| page)?$`);
const closing = new RegExp(`^${lead}(?:close|shut|clear|take down|get rid of|take|lose|hide|turn off) (?:it|that|this|the page)(?: (?:down|off|away|off the wall|off the screen))?$`);
const listAgain = new RegExp(`^${lead}(?:(?:what is|read|read out|tell me what is|what have i got|show me) (?:left )?(?:on )?(?:it|there|that|the list)(?: (?:now|out|so far|back|for me))*|what is left(?: on (?:it|that))?|read (?:it|that) (?:back|out)(?: to me)?)$`);
const swaps: readonly RegExp[] = [
  new RegExp(`^${lead}(?:i (?:meant|mean|said|wanted|was after)|what about|how about|same (?:for|with)|the same (?:for|with)|do|try|make (?:it|that)|and|(?:no )?not that(?: 1)?(?= (?:the|my) )|also|plus|now|show (?:me|her|him|them)) (?:the |my |some |a |an )?(.+?)(?: (?:too|as well|and all|an all|also|instead|now|then|1|for that|for that 1|while you are at it))*$`),
  /^(?:(?:no|sorry|not that 1|wrong 1|wait|actually|oh) )+(?:not that (?=the |my ))?(?:the |my |a )*(.+?)(?: (?:instead|then|1))*$/,
  /^(?:the |my |some )?(.+?) (?:too|as well|and all|an all|instead)$/,
];
const verbs = "turn|put|show|tell|stop|cancel|remind|add|play|set|get|go|open|make|call|take|remove|delete|leave|pause|resume|skip|clear|read|check|find|ring|run|start|walk|close|keep|dim|brighten|switch|give|scrap|bin|undo|say|bring|pick|carry|wait|come|look|listen|mark|tick|save|note|help|let|sort|try|do|fold|stir|mix|whisk|chop|pour|season|waiting|matters";
const notThings = new RegExp(`^more\\b|^(?:at|by|in|on|to|for|from|with) |\\b(?:never|never mind|forget|the rest|enough|that will do|percent)\\b|^(?:it|that|this|them|other|1|yes|no|you|me|nothing|something|what|why|how|when|there|here|again|more|please|good|great|sure|same|lot|both|all|everything|thing|sorry|nap|wee|oh|ooh|ah|um|er|them both|on|off|up|down|back|in|out|a bit|bit|sir|okay|right|next|previous)$|\\b(?:i|he|she|they|you|we|is|are|was|were|not|did|does|if|because|said|think|know|until|after|before|why|how|who|what|${verbs})\\b`);
const notItems = /^(?:\d+|(?:\d+ )?(?:pints?|litres?|bottles?|packs?|bags?|boxes|box|tins?|loaves|kilos?|grams?)|today|tomorrow|tonight|later|now|also|bye|then|done|cheers|thanks|that is it|finally|lastly|another|1 more|1)$|^(?:no|nothing|nobody|other|another|same|of|rest|relax|chill|breathe|him|her|us|tired|hungry|cold|hot|next (?:week|month|time|year))\b|\buncle\b|^the\b|\b(?:today|tomorrow|tonight|bought|got|gets|getting|ate|eaten|said|has|had|did|been|already)\b|\b(?:no|not|thing|things|those|these|them|that|1)$|\b(?:no|those|these)\b|\blist\b/;
const addVerb = /^(?:(?:no|yes|and|oh|also|actually|now|then|can you|i want|i need|we need|please) )*(?:add|put|get|stick|have)\b/;

type Swap = { from: RegExp; to(found: RegExpExecArray, thing: string): string[] };
const placed = /^(?:(?:spare|living|dining|front|back) room|(?:desk|ceiling|bed|bedroom|room|bedside|hall|hallway|kitchen|bathroom|lounge|landing|office|bench|workbench|shelf|corner|floor|table|window|main|big|small|little|top|bottom|side|reading|strip|led|leds|cupboard|wardrobe|mirror|tv|overhead|standing|tall|left|right))$/;
const lit = /\b(?:lights?|lamps?|strips?)$/;
const swapped: readonly Swap[] = [
  { from: /^(?:louder|quieter|set your volume to (\d+)|how loud are you|what's your volume)$/, to: ([, now], thing) => { const music = /^(?:the )?music(?: volume)?(?: (?:to |at )?(\d{1,3})(?: percent)?)?$/.exec(thing); const many = music?.[1] ?? now; return music === null || many === undefined ? [] : [`music volume ${many}`]; } },
  { from: /^(?:turn|switch|put) (?:the |my )?(bedroom|spare room) tv (on|off)$/, to: ([, , way], thing) => (/^(?:bedroom|spare room)$/.test(thing) ? [`turn the ${thing} tv ${way}`] : [`turn the ${thing} ${way}`]) },
  { from: /^(?:turn|switch|put) (?:the |my )?(.+?) (on|off)$/, to: ([, was, way], thing) => { const own = / (on|off)$/.exec(thing)?.[1]; const name = thing.replace(/ (?:on|off)$/, ""); return [`turn the ${name} ${own ?? way}`, ...(lit.test(was) && placed.test(name) ? [`turn the ${name} light ${own ?? way}`] : [])]; } },
  { from: /^(?:set the )?music volume (?:to )?(\d{1,3})(?: percent)?$/, to: ([, many], thing) => (/^your(?:s| voice| volume)?$/.test(thing) ? [`set your volume to ${many}`] : []) },
  { from: /^set (?:the |my |your )?(.+? volume) to (\d{1,3})(?: percent)?$/, to: ([, , many], thing) => [`set ${/^your/.test(thing) ? "" : "the "}${thing.replace(/ volume$/, "")} volume to ${many}`] },
  { from: /^set (?:the |my )?(.+?) to (\d{1,3}) percent$/, to: ([, , many], thing) => [`set the ${thing} to ${many} percent`] },
  { from: /^(dim|brighten) (?:the |my )?(.+)$/, to: ([, verb], thing) => [`${verb} the ${thing}`] },
  { from: /^make (?:the |my )?(.+?) (warm white|cool white|warmer|warm|cooler|cool|cold|white|red|orange|yellow|green|mint|blue|purple|pink)$/, to: ([, , shade], thing) => [`make the ${thing} ${shade}`] },
  { from: /^room to (.+)$/, to: (_, thing) => [`room to ${thing.replace(/ (?:mode|scene)$/, "")}`] },
  { from: /^(gaming|coding|bedtime|normal) mode(.*)$/, to: ([, , rest], thing) => [`${thing.replace(/ mode$/, "")} mode${rest}`] },
  { from: /^i'm (going in|working from home) (?:today|tomorrow)$/, to: ([, what], thing) => (/^(?:today|tomorrow)$/.test(thing) ? [`i'm ${what} ${thing}`] : []) },
  { from: /^show me (?:the )?(red|black|yellow|green|blue|white|orange|purple|brown|grey|pink) wire$|^(?:show me )?where (?:does )?the (?:red|black|yellow|green|blue|white|orange|purple|brown|grey|pink) wire go(?:es)?$/, to: (_, thing) => [`show me the ${thing.replace(/ wire$/, "")} wire`] },
  { from: /^(?:when were|have) the dogs (?:last |been )?(?:fed|walked)$/, to: (_, thing) => (/^(?:fed|walked)$/.test(thing) ? [`when were the dogs last ${thing}`] : []) },
  { from: /^i've (?:fed|walked) the dogs$/, to: (_, thing) => (/^(?:fed|walked)(?: them)?$/.test(thing) ? [`i've ${thing.replace(/ them$/, "")} the dogs`] : []) },
  { from: /^show me lesson (\d+)(?: step (\d+))?$/, to: ([, lesson], thing) => { const found = /^(lesson|step) (\d{1,2})$/.exec(thing); return found === null ? [] : [found[1] === "step" ? `show me lesson ${lesson} step ${found[2]}` : `show me lesson ${found[2]}`]; } },
  { from: /^(?:show me )?(?:the )?(?:(?:tomorrow|tonight|today|the week|this week)'s )?weather( for (?:\d+|a|an|half).+)?$/, to: ([, span = ""], thing) => (/^(?:tomorrow|tonight)$/.test(thing) ? [`${thing}'s weather${span}`] : /^(?:the |this )?week$/.test(thing) ? [`show me the week's weather${span}`] : pageNamed(thing, span)) },
  { from: /^(?:show (?:me )?|what's on )(?!the .*list)(?:the |my )?(.+?)( for (?:\d+|a|an|half).+)?$/, to: ([, , span = ""], thing) => pageNamed(thing, span) },
];

function pageNamed(thing: string, span: string): string[] {
  return [`show me the ${thing}${span}`, `show me ${thing}${span}`, `show me the ${thing} page${span}`];
}

const repeats = /^(?:louder|quieter|next.*|previous.*|skip.*|faster|slower|go back.*|zoom.*|turn it (?:left|right|round)|tip it (?:up|down)|train times|up a level|dim .*|brighten .*|say that again|what's .*|how's .*|when .*|find my phone|five more minutes)$/;
const corrects = /^(?:no|sorry|not|wrong|oh no|wait|actually|god no)\b|\bi (?:meant|mean|said|wanted)\b|\binstead$/;
const told = /^(?:i.m (?:going in|working from home)|i've (?:fed|walked) the dogs)/;
const takesOver = /^(?:i.m (?:going in|working from home)|show|what's|room to|gaming|coding|bedtime|normal|keep this|train|.*'s weather$|put .+ on the wall$|how|when|next|previous|go to step|change pages|every|open the)/;
const weekday = /^(?:on )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:'s)?$/;
const playing = /\b(?:music|song|track|spotify)\b/;
const paging = /^(?:show me|what's on (?!the .*list)|(?:the )?(?:tomorrow|tonight|today|week)'s weather$|put .+ on the wall$)/;
const wired = /^(?:show me )?(?:where (?:does |is |'s )?|where's )?the [a-z]+ wire(?: go(?:es)?)?$/;
const loud = /^(?:louder|quieter|set your volume to \d+|how loud are you|what's your volume)$/;
const tabbing = /\btab$/;
const showing = /\b(?:page|slideshow|pages|show)$|^(?:next|previous)$/;
const stepping = /\bstep\b|^walk me through\b/;

function targetIn(phrase: string): string | null {
  return lightIn(phrase) ?? screenIn(phrase);
}

export function wasWrong(said: string, last: string, now: string): boolean {
  const words = plainVerbs(clausesOf(said).clauses.map((one) => one.words).join(" "));
  const target = targetIn(last.toLowerCase());
  return corrects.test(words) && !/ (?:as well|too|also)$/.test(words) && !takesOver.test(last.toLowerCase()) && (target === null || target !== targetIn(now));
}

function opposite(phrase: string): string | null {
  const match = /^(?:turn|switch|put) (.+?) (on|off)$/.exec(phrase);
  if (match !== null) return `turn ${match[1]} ${match[2] === "on" ? "off" : "on"}`;
  if (/^(?:pause|stop) the music$|^pause music$/.test(phrase)) return "resume the music";
  if (/^(?:resume|unpause) the music$/.test(phrase)) return "pause the music";
  if (/^quiet mode(?: on)?$/.test(phrase)) return "quiet mode off";
  if (phrase === "quiet mode off") return "quiet mode";
  return null;
}

export function nudged(phrase: string, last: string): string | null {
  const way = /^(dim|brighten) /.exec(phrase)?.[1];
  if (way === undefined || lightIn(phrase) !== lightIn(last)) return null;
  if (/ off$/.test(last)) return way === "brighten" ? `set ${lightIn(last)} to 30 percent` : null;
  return stepped(way === "dim" ? "down" : "up", false, last);
}

export function lightIn(phrase: string): string | null {
  const match = /^(?:turn|set|dim|brighten|make|put|switch) (?:(?:on|off) )?(the (?:[a-z]+ )?(?:lights?|lamps?|strips?|leds?|bulbs?))\b/.exec(phrase);
  return match === null ? null : match[1];
}

export function screenIn(phrase: string): string | null {
  return /\b(projector|(?:bedroom|spare room) tv)\b/.exec(phrase)?.[1] ?? null;
}

const aside = /^(?:(?:that|it|they|those|these|this|there|(?:that|this) (?:1|song|film|light|lamp|page|bit|tune|track)) (?:is|are|was|were|has|looks?|sounds?)\b.*|(?:still |a |bit |way )*too (?:bright|dark|loud|quiet|much|far|low|high|fast|slow)(?: now)?|(?:a )?bit (?:loud|low|dark|bright|quiet)(?: that)?|(?:you|we|i|he|she|they) (?:are|am|have|has|liked?|can|can not|could not|want to|need to|was|did not mean|did not want|got|had|will|do not|is|should|would)\b.*|that will do|none of (?:that|those|them) either|(?:(?:no|oh) )?(?:looks?|sounds?|feels?) (?:like|too|so|well|really|a bit)\b.*|my (?:eyes|ears|head)|not (?!that$)(?:that|this|those|these|the|my)?\b.*|ow|god|good|lovely|nice|perfect|brilliant|cheers|please|god no|there is\b.*|[a-z]+ (?:is|has|will|wants|can not)\b.*)$/;

const notHis = /\b(?:my (?!eyes|ears|head|god)|mine|your|yours|his|her|he|she|having)\b|\byou (?:have|had) not\b|\bpaid\b/;
const statement = /^[a-z]+(?: [a-z]+)* (?:is|are|was|were|has|have|had|got|do|does|can|will|want|wants|need|needs|like|liked|love|hate|left|should|went|goes|looks?|sounds?|ends?|starts?)\b/;

function main(clauses: readonly Clause[], quiet: (clause: Clause) => boolean): string[] {
  const kept = clauses.filter((one, at) => !(aside.test(one.words) || (at > 0 && statement.test(one.words) && quiet(one) && !levels.test(one.words) && !/^(?:back |put |turn )/.test(one.words))));
  const join = (some: readonly Clause[]): string => plainVerbs(some.map((one) => one.words).join(" ")).replace(/ {2,}/g, " ").trim();
  const dropped = clauses.filter((one) => !kept.includes(one));
  const from = clauses.findIndex((one) => /^i (?:meant|mean|said)$/.test(one.words));
  const meantFrom = from > 0 && from < clauses.length - 1 ? [`no ${join(clauses.slice(from))}`] : [];
  if (dropped.some((one) => notHis.test(one.words))) return [];
  const words = [...meantFrom, ...(dropped.some((one) => nouns.test(one.words) && !/^not /.test(one.words)) ? [] : [join(kept)]), join(clauses)];
  return [...new Set(words)].filter((one) => one !== "" && one.split(" ").length <= 14);
}

function severalItems(said: string): string | null | undefined {
  const rest = tidied(said).replace(/[.!?\s]+$/, "").replace(/^(?:(?:and|also|plus|oh|ooh|right|add|put|get|we need|i need|can you)\b[\s,]*)+/i, "").replace(/[\s,]+(?:too|as well|also|(?:on|to) (?:it|there|that|the list))$/i, "");
  const items = rest.split(/\s*,\s*(?:and\s+)?|\s+and\s+/i).map((item) => item.replace(/^(?:some|a few) /i, "")).filter((item) => item !== "");
  if (items.length < 2 || !/,.*(?:,|\band\b)/.test(rest)) return undefined;
  return items.length <= 5 && items.every((item) => item.split(" ").length <= 4 && !notItems.test(item.toLowerCase()) && !notThings.test(item.toLowerCase())) ? items.join(", ") : null;
}

const tooMuch = /^(?:(?:no|oh|god|still|bit) )*(?:not (?:that|so|too) (?:dim|dark|bright|light|loud|quiet|low|high|fast|slow|warm|cool|cold|white|red|orange|yellow|green|mint|blue|purple|pink)|(?:(?:it|that|they) (?:is|are) )?(?:a bit |way |far )?too (?:warm|cool|cold|white|red|orange|yellow|green|mint|blue|purple|pink))$/;
const none: Follow = { phrases: [], swapped: false };
const plainly = (...phrases: string[]): Follow => ({ phrases, swapped: false });

export function followsOn(said: string, last: Before, quiet: (clause: Clause) => boolean = () => false): Follow | null {
  const { clauses, question } = clausesOf(said);
  if (clauses.length === 0 || clauses.length > 5 || (clauses[0].alone && clauses.length > 1 && /^[A-Z][a-z]+$/.test(clauses[0].raw) && !new RegExp(`^${lead}$`).test(`${clauses[0].words} `) && !aside.test(clauses[0].words))) return none;
  const phrase = numbersIn(last.phrase.toLowerCase().replace(/[?.!]+$/, "").replace(/^.* then /, "").trim());
  const note = /^note this\b/.test(phrase) ? /^(?:and )?(?:(?:another|1 more|one more|also)(?: one| note| thing)?)[,:]? +(.{4,})$/i.exec(tidied(said))?.[1] : undefined;
  if (note !== undefined) return plainly(`Note this: ${note}`);
  if (listOf(phrase)?.add === true && (/^\W*(?:[Aa]nd|[Aa]lso|[Pp]lus)\s+[A-Z][a-z]+\W*$|^\W*[A-Z][a-z]+ (?:too|as well)\W*$/.test(said) || /\b(?:and|also|plus|but)\s+no\s+[a-z]/i.test(said))) return none;
  const elsewhere = listOf(phrase)?.add === true && clauses.length === 2 && !question ? /^that is (?:for|on|going on) the ([a-z]+) (?:1|list)$/.exec(clauses[1].words)?.[1] : undefined;
  if (elsewhere !== undefined) {
    const added = /^\W*(?:(?:and|oh|also|plus|Oh|And|Also|Plus)[\s,]+)*[A-Z][a-z]+$/.test(clauses[0].raw) ? [] : (onList(clauses[0].words, phrase) ?? []);
    return added.length === 1 && added[0].startsWith("add ") ? plainly(added[0].replace(/ to the [a-z ]+ list$/, ` to the ${elsewhere} list`)) : none;
  }
  if (clauses.some((one) => tooMuch.test(one.words))) return null;
  const toHim = clauses.some((one) => /\b(?:you|your|shouting)\b/.test(one.words));
  for (const words of main(clauses, quiet)) {
    const found = meant(question && told.test(phrase) && /^(?:fed|walked)$/.test(words) ? `have they ${words}` : words, phrase, last, toHim);
    if (question && found !== null && found.phrases.some((one) => /^add .+ list$/.test(one))) return none;
    if (found !== null && clauses.length > 1 && found.phrases.some((one) => /^add .+ list$/.test(one)) && /,/.test(said) && !/\b(?:no|not|sorry|said|meant|mean)\b/i.test(said)) {
      const several = severalItems(said);
      if (several !== undefined) return several === null ? none : { ...found, phrases: found.phrases.map((one) => one.replace(/^add .+ (?=to (?:the|my) )/, `add ${several} `)) };
    }
    if (found !== null && found.phrases.some((one) => /^add .+ list$/.test(one)) && (clauses.length > 3 || clauses.some((one) => !/^(?:not|because)\b/.test(one.words) && (aside.test(one.words) || statement.test(one.words))))) return none;
    if (found === null || found.phrases.length > 0) return found;
  }
  return none;
}

function meant(words: string, phrase: string, last: Before, toHim: boolean): Follow | null {
  const other = opposite(phrase);
  const light = lightIn(phrase);
  if (/\b(?:no|not any) more\b|\bno again\b/.test(words) && !/^no (?:a )?(?:bit|little) more\b/.test(words)) return none;
  if (/\b(?:turn|switch|dim|brighten|make|set|put) (?:them|those|these)\b/.test(words) && !/^(?:(?:add|put) .* list$|.*\b(?:lights|lamps|strips|leds|trains|pages|stairs|dogs|wires|parts|photos|pictures|ones)\b)/.test(phrase)) return null;
  if (told.test(phrase) && corrects.test(words)) return null;
  if (/\btrains?\b/.test(phrase) && /^(?:(?:and|so|now) )*(?:(?:show me|put|see) )?(?:it|that|(?:the|that) 1|where is it)? ?on the map(?: where is it)?$/.test(words)) return plainly("show me where the train is");
  if (/^what's on /.test(phrase) && /\bcancel\b/.test(words)) return null;
  const nudge = levels.exec(words);
  if (!toHim && (nudge !== null || /^(?:(?:a|just|little|bit|yes|and|still) )*more$/.test(words))) {
    const next = stepped(nudge?.[1] ?? null, /\btoo\b/.test(words), phrase);
    if (next !== null) return plainly(next);
  }
  const less = /^(?:(?:and|now|just|then|oh|make|have|turn|it|them|that|a|bit|little|touch|tad) )*(less|more)(?: (?:bright|light))?$/.exec(words)?.[1];
  if (!toHim && less !== undefined && /\b(?:bit|little|touch|tad|make|have|turn) /.test(words)) {
    if (light !== null && / on$/.test(phrase)) return plainly(`${less === "less" ? "dim" : "brighten"} ${light}`);
    const lower = less === "less" && !/^(?:dim|brighten) /.test(phrase) ? stepped("lower", false, phrase) : null;
    if (lower !== null) return plainly(lower);
  }
  const turnedRound = otherWay.exec(words);
  if (turnedRound !== null) {
    if (turnedRound[1] !== undefined) return meant(turnedRound[1], phrase, last, toHim);
    const back = reversed(phrase);
    return back === null ? none : plainly(back);
  }
  if (phrase === "next song" && /^(?:and |also )(?:this|that)(?: 1)?(?: (?:too|as well))?$/.test(words)) return plainly("next song");
  if (/^i (?:haven't|have not|don't have|do not have) (?:got )?(?:an?|any) /.test(phrase)) {
    const part = /^(?:(?:and|or|also|oh) )+(?:(?:i )?have not (?:got )?|no )?(?:an? |any )?(.+?)(?: (?:either|as well|too))?$/.exec(words)?.[1];
    if (part !== undefined && part.split(" ").length <= 4 && partish.test(part) && !notThings.test(part)) return plainly(`i haven't got ${/\bwires?$/.test(part) ? "any" : "a"} ${part}`);
  }
  if (again.test(words)) return repeats.test(phrase) ? plainly(last.phrase) : none;
  if (off.test(words)) return last.undoable ? plainly("undo that") : other !== null ? plainly(other) : /\bphone\b/.test(phrase) ? plainly("stop ringing my phone") : null;
  if (backOne.test(words)) return playing.test(phrase) ? plainly("previous song") : tabbing.test(phrase) ? plainly("previous tab") : stepping.test(phrase) ? plainly("go back a step") : showing.test(phrase) ? plainly("previous") : none;
  if (onOne.test(words)) return playing.test(phrase) ? plainly("next song") : tabbing.test(phrase) ? plainly("next tab") : stepping.test(phrase) ? plainly("next step") : showing.test(phrase) ? plainly("next") : none;
  if (/^(?:(?:and|now|oh|god|please) )*skip (?:it|this|that)(?: 1)?(?: (?:too|as well))?$/.test(words)) return playing.test(phrase) ? plainly("next song") : /\broutine\b/.test(phrase) ? plainly("skip the next routine") : showing.test(phrase) ? plainly("next") : none;
  if (paging.test(phrase) && closing.test(words)) return plainly("go back");
  const dogs = /\bdogs\b/.test(phrase) ? /^(?:(?:and|right|now|then) )*(?:(have|are|were|when were|when did) (?:they|i|we|the dogs)(?: last)?(?: been| go)?|(?:(?:i|we) have )?(?:just )?) ?(fed|walked)(?: them)?(?: (?:now|yet|too|as well|today))*$/.exec(words) : null;
  if (dogs !== null) return plainly(dogs[1] !== undefined || (/\?|^when|^have/.test(phrase) && !/\b(?:i|we) have\b| them\b/.test(words)) ? `when were the dogs last ${dogs[2]}` : `i've ${dogs[2]} the dogs`);
  if (/\bprint\b/.test(phrase) && !/\blist\b/.test(phrase) && /\bwhen\b.*\b(?:done|finished|finish|ready)\b/.test(words)) return plainly("when will the print be done");
  if (/\btrains?\b/.test(phrase) && /^(?:(?:and|now|just) )*read (?:them|it|those)(?: out)?(?: (?:for|to) me)?$/.test(words)) return plainly("train times");
  if (/\btrains?\b/.test(phrase) && /^(?:and |now )*(?:keep|leave|have) (?:it|them|that|those) (?:up |there |up there )?until i (?:leave|go|am off)$/.test(words)) return plainly("keep the trains up until i leave");
  const flip = flips.exec(words);
  if (flip !== null) {
    if (playing.test(phrase)) return plainly(flip[1] === "on" ? "resume the music" : "pause the music");
    if (paging.test(phrase) && flip[1] === "off") return plainly("go back");
    if (light !== null && other === null) return plainly(`turn ${light} ${flip[1]}`);
    if (other === null) return none;
    return plainly(...[phrase, other].filter((one) => one.endsWith(` ${flip[1]}`) || (flip[1] === "on" ? /^quiet mode(?: on)?$/.test(one) : one === "quiet mode off")));
  }
  const level = levels.exec(words);
  if (level !== null) return plainly(...leveled(level[1], /\btoo\b|\bbit (?:loud|quiet|dark|bright|fast|slow)$/.test(words), phrase, light));
  const step = /^go to step (?:\d+|one)$|^step (?:\d+|one)$/.test(phrase);
  const many = amount.exec(words);
  if (many !== null && !(many[1] === "1" && !/\b1 percent\b/.test(words)) && !(Number(many[1]) <= 12 && /\b(?:at|by|in) \d+(?! percent)/.test(words)) && !/\b(?:up|down|more|less|bit) (?:by )?\d|\bby \d/.test(words)) {
    if (step) return plainly(`go to step ${many[1]}`);
    if (light !== null) return plainly(`set ${light} to ${many[1]} percent`);
    if (loud.test(phrase)) return plainly(`set your volume to ${many[1]}`);
    const set = /^(.*\bvolume(?: to)?) \d{1,3}(?: percent)?$/.exec(phrase);
    if (set !== null) return plainly(`${set[1]} ${many[1]}`);
  }
  if (/^(?:gaming|coding|bedtime) mode$/.test(phrase)) {
    const span = spans.exec(words)?.[1];
    if (span !== undefined && !/^\d+$|second/.test(span) && /\b(?:make|for|keep|do)\b/.test(words)) return plainly(`${phrase} for ${span}`);
    const time = times.exec(words)?.[1];
    if (time !== undefined && /\buntil\b/.test(words)) return plainly(`${phrase} until ${time}`);
  }
  const spoken = timed(words, phrase);
  if (spoken !== null) return plainly(...spoken);
  const shade = shades.exec(words);
  if (shade !== null && light !== null) return plainly(`make ${light} ${shade[1]}`);
  const wire = wired.test(phrase) ? /^(?:(?:and|now|then|the|what about|okay|right) )*(red|black|yellow|green|blue|white|orange|purple|brown|grey|pink)(?: (?:1|wire))?$/.exec(words)?.[1] : undefined;
  if (wire !== undefined) return plainly(`show me the ${wire} wire`);
  const day = /\bweather\b/.test(phrase) ? /^(tomorrow|tonight)$/.exec(words)?.[1] : undefined;
  if (day !== undefined) return plainly(`${day}'s weather`);
  const named = paging.test(phrase) ? /^(?:the )?((?!(?:no|sorry|oh|wait|actually|the|and|also|then|now|so|but|or|what|how|this|next|last|today|tonight|tomorrow|[a-z]+day)\b)[a-z]+ [a-z]+)$/.exec(words)?.[1] : undefined;
  if (named !== undefined && !notThings.test(named)) return plainly(`show me the ${named}`);
  const swap = paging.test(phrase) ? /^(?:(?:no|and|now|actually|can you) )*(?:swap|change) (?:it|that|this) (?:for|to) (?:the |my )?(.+)$/.exec(words)?.[1] : undefined;
  if (swap !== undefined && !notThings.test(swap) && !/\d/.test(swap)) return plainly(...pageNamed(swap, ""));
  const listed = onList(words, phrase);
  if (listed !== null) return { phrases: listed, swapped: true };
  const screen = screenIn(phrase);
  if (screen !== null) {
    if (/ on$/.test(phrase) && /^(?:(?:and|now|then) )*(?:the )?(?:hub|wall) (?:up )?on (?:it|there|that)$/.test(words)) return plainly(`open the hub on the ${screen}`);
    if (/ off$/.test(phrase) && / instead$/.test(words) && !/^(?:no|sorry|not|i)\b/.test(words)) return none;
    if (/^(?:(?:and|now|then|can you) )*(?:open|put|show|have) (?:the )?(?:hub|wall) (?:up )?on (?:it|there|that)$/.test(words)) return plainly(`open the hub on the ${screen}`);
    const room = /^(?:(?:and|now|then|the|same for|same with|do|also|what about|no|sorry|oh|wait|actually|not that 1|i (?:meant|mean)) )*(other(?: 1)?|(?:bedroom|spare room|spare)(?: 1)?)(?: (?:too|as well|now|off|on))*$/.exec(words)?.[1];
    if (room !== undefined) {
      const name = /^other/.test(room) ? (/bedroom/.test(screen) ? "spare room" : /spare/.test(screen) ? "bedroom" : null) : room.replace(/ 1$/, "").replace(/^spare$/, "spare room");
      return name === null ? none : { phrases: [phrase.replace(screen, `${name} tv`)], swapped: true };
    }
  }
  const swappedTo = swappedIn(words, phrase);
  return swappedTo === null ? null : { phrases: swappedTo, swapped: true };
}

const otherWay = /^(?:(?:no|sorry|oh|wait|actually|and) )*(?:go |do )?(?:the )?other way(?: round)?(?: (brighter|dimmer|louder|quieter|faster|slower|up|down))?$/;
const partish = /\b(?:wires?|leds?|resistors?|buttons?|buzzers?|screens?|jumpers?|breadboards?|\d{2,4})$/;

function reversed(phrase: string): string | null {
  const light = /^(dim|brighten) (.+)$/.exec(phrase);
  if (light !== null) return `${light[1] === "dim" ? "brighten" : "dim"} ${light[2]}`;
  return ({ louder: "quieter", quieter: "louder", faster: "slower", slower: "faster" } as Record<string, string | undefined>)[phrase] ?? null;
}

const levelStep = 20;

function stepped(way: string | null, much: boolean, phrase: string): string | null {
  const light = /^set (.+?) to (\d{1,3}) percent$/.exec(phrase) ?? /^(dim) (.+)$/.exec(phrase);
  const music = /^(?:set the )?music volume (?:to )?(\d{1,3})(?: percent)?$/.exec(phrase);
  if (light === null && (music === null || /^(?:bright|brighter|dim|dimmer|dark|darker|light|lighter)$/.test(way ?? ""))) return null;
  const dimmed = light?.[1] === "dim" && way === null;
  const down = dimmed || (way !== null && ((/^(?:dimmer|darker|dim|down|quieter|softer|lower)$/.test(way) && !much) || (much && /^(?:bright|loud)$/.test(way))));
  const up = way !== null && ((/^(?:brighter|lighter|up|louder|higher)$/.test(way) && !much) || (much && /^(?:dark|dim|quiet)$/.test(way)));
  if (!down && !up) return null;
  if (music !== null) return `music volume ${between(Number(music[1]) + (up ? levelStep / 2 : -levelStep / 2), 0)}`;
  if (light === null || /loud|quiet|soft/.test(way ?? "")) return null;
  const [thing, now] = light[1] === "dim" ? [light[2], 30] : [light[1], Number(light[2])];
  return `set ${thing} to ${between(up ? now + levelStep : now > levelStep ? now - levelStep : Math.ceil(now / 2), 1)} percent`;
}

const between = (level: number, least: number): number => Math.min(100, Math.max(least, level));

function leveled(way: string, much: boolean, phrase: string, light: string | null): string[] {
  const down = (/^(?:dimmer|darker|dim|down|quieter|softer|lower|slower)$/.test(way) && !much) || (much && /^(?:bright|loud|fast)$/.test(way));
  const up = (/^(?:brighter|lighter|up|louder|higher|faster)$/.test(way) && !much) || (much && /^(?:dark|dim|quiet|slow)$/.test(way));
  if (!down && !up) return [];
  if (loud.test(phrase)) return [up ? "louder" : "quieter"];
  if (/^(?:faster|slower|change pages every .*)$/.test(phrase)) return /fast|slow/.test(way) ? [up ? "faster" : "slower"] : [];
  if (light !== null && up && / off$/.test(phrase)) return [`set ${light} to 30 percent`];
  if (light !== null) return /loud|quiet|soft|fast|slow/.test(way) ? [] : [`${up ? "brighten" : "dim"} ${light}`];
  return [];
}

function timed(words: string, phrase: string): string[] | null {
  const span = spans.exec(words)?.[1];
  const time = times.exec(words)?.[1];
  const forSpan = /^((?:gaming|coding|bedtime) mode|keep .+? up|show me .+?) for (?:an?|\d{1,3}|half an|half|a couple of|a few)?(?: ?(hours?|minutes?|seconds?).*)$/.exec(phrase);
  if (forSpan !== null && span !== undefined) return [`${forSpan[1]} for ${/^\d+$/.test(span) ? `${span} ${forSpan[2].replace(/s?$/, "s")}` : span}`];
  const every = /^(?:change pages |go |change |show me .+ )?every (?:an? |\d+ )?(second|minute)s?$/.exec(phrase);
  if (every !== null && span !== undefined) return [`change pages every ${/^\d+$/.test(span) ? `${span} ${every[1]}s` : span.replace(/^an? /, "1 ")}`];
  const untilTime = /^((?:gaming|coding|bedtime) mode|keep .+? up) until .+$/.exec(phrase);
  if (untilTime !== null && time !== undefined) return [`${untilTime[1]} until ${time}`];
  return null;
}

const sharesWord = (words: string, phrase: string): boolean => {
  const item = new Set(/^(?:add|put) (.+) (?:to|on) .*list$/.exec(phrase)?.[1].split(" ").filter((word) => word.length > 2) ?? []);
  return words.split(" ").some((word) => item.has(word));
};

const listOf = (phrase: string): { list: string; add: boolean } | null => {
  const added = /^(?:add|put) .+ (?:to|on) (?:(?:the|my) )?(?:(.+?) )?list$/.exec(phrase);
  if (added !== null) return { list: added[1] ?? "shopping", add: true };
  const read = /^(?:what's (?:left )?on|read(?: me| out)?) (?:(?:the|my) )?(?:(.+?) )?list$/.exec(phrase);
  return read === null ? null : { list: read[1] ?? "shopping", add: false };
};

function onList(words: string, phrase: string): string[] | null {
  const now = listOf(phrase);
  if (now === null) return null;
  if (listAgain.test(words)) return [`what's on the ${now.list} list?`];
  if (/\b(?:take|remove|get rid|cross|tick|delete|clear|empty|wipe|bin|scrap|done|got)\b|\boff\b/.test(words)) return null;
  const other = /^(?:(?:no|and|now|sorry|actually|i meant|i mean|what about|how about|put it on|put that on|read|show me|not that 1) )*(?:the |my )?([a-z]+)(?: (?:list|1))(?: (?:instead|then|too|as well|now|for that|for that 1))*$/.exec(words)?.[1];
  if (other !== undefined && (/\blist\b/.test(words) || new RegExp(`^${lead}(?:i (?:meant|mean)|what about|how about|put (?:it|that) on|the |my )`).test(words) && !/^(?:the|my) /.test(words)) && !/^(?:that|this|other|same|wrong|last|next|first|shopping list|it)$/.test(other) && /\b(?:list|1)\b/.test(words)) {
    const item = /^(?:add|put) (.+) (?:to|on) .*list$/.exec(phrase)?.[1];
    return now.add && item !== undefined && (corrects.test(words) || /\bput (?:it|that) on\b/.test(words)) ? [`add ${item} to the ${other} list`] : [`what's on the ${other} list?`];
  }
  const joins = addVerb.test(words) || /^(?:(?:no|yes|oh|ooh|actually|now|then|right|okay|so) )*(?:and|also|plus|we need|i need(?! an? )|i (?:meant|mean|said))\b/.test(words) || / (?:too|as well|also|an all|and all)$/.test(words) || (now.add && /^(?:(?:oh|wait) )*(?:no|sorry)\b/.test(words) && sharesWord(words, phrase));
  if (!joins || /^(?:(?:and|now|then|oh|right|okay|can you) )*(?:put|get|stick|have) the .+ on$/.test(words)) return [];
  const thing = new RegExp(`^${lead}(?:(?:can you|i want|i need|we need|i (?:meant|said|mean)|add|put|get|stick|have|same for|plus|also) )*(?:some of (?:that|those|the) |some |the |more )?(.+?)(?: (?:on|to) (?:it|that|there|that 1|the list|that list))?(?: (?:too|as well|and all|an all|also|then|instead|on there|on))*$`).exec(words)?.[1];
  if (thing === undefined || notItems.test(thing) || notThings.test(thing) || nouns.test(thing) || /^(?:out|off|away|up|down|in|into|over|back|on|to|rid|lost|going|moving|round|ready|dressed|well|used)\b|^(?:oh|ooh|ah|um|er)$|\b(?:safe|night)$/.test(thing) || thing.replace(/^an? /, "").split(" ").length > 5) return [];
  return [`add ${thing} to the ${now.list} list`];
}

function swappedIn(words: string, phrase: string): string[] | null {
  const plain = words.replace(/ not (?:the |my |a )?[a-z ]+$/, "").replace(/^(.*\b(?:no|sorry|actually) )?not (?:the |my )?[a-z]+(?: [a-z]+)? (?=i (?:meant|mean|said|wanted)\b)/, "$1");
  for (const pattern of swaps) {
    const thing = pattern.exec(plain)?.[1].replace(/^(?:(?:the|my|some|just|only) )+/, "");
    if (thing === undefined || notThings.test(thing) || thing.split(" ").length > 5) continue;
    if (/\bweather\b/.test(phrase) && weekday.test(thing)) return null;
    const to = swapped.flatMap((one) => {
      const found = one.from.exec(phrase);
      return found === null ? [] : one.to(found, thing);
    });
    if (to.length > 0) return [...new Set(to)];
  }
  return [];
}
