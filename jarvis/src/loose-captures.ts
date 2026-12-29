import { alreadyDone } from "./loose-guards.js";
import { flat, names, tidied } from "./loose-words.js";

type Captured = { id: string; phrase: string };
type Pattern = { id: string; has: RegExp; to(found: RegExpExecArray): string | null };

const lead = "(?:(?:can|could|will|would|do) (?:you|we|i)(?: mind| want to| wanna)?|d'you(?: wanna| mind| want to)?|any chance (?:of|you (?:can|could)|we (?:can|could))|i(?:'d like| want| need|'d love|'ll|'m gonna need| fancy)(?: you)?(?: to)?|i wanna|gonna need(?: to)?|let's|lets|let us|lemme|let me|please|just|go on(?: then)?|right|so|yeah|okay|ok|and|then|quick|come on|jarvis|service|hey jarvis|you can),? +";
const start = `^(?:${lead})*`;
const adding = "(?:add|adding|ad|put|putting|stick|sticking|pop|popping|bung|bunging|whack|chuck|get|getting|sling|shove|lob)";
const onto = "(?:to|on|onto)";
const list = "(?:the |my |our )?(?:([a-z]+|d\\.?i\\.?y\\.?) )?list";
const ending = "(?:,? (?:for me|for us|then|now|when you can|instead|as well|too))*$";
const wanted = "(?:i (?:want|need)|i'd like|i'm gonna need|gonna need|let's have|can we (?:get|have)|could we (?:get|have)|get|we need)";
const notItem = /^(?:the same|same|it|that|this|them|those|these|one|something|anything|nothing|what|which|who|everything|to|on|up|me|us|the wall|my|your|an? eye|some)$|\blists?\b|\b(?:bought|got|gets|getting|ate|eaten|said|has|had|did|been|is|are|was|were)\b|^(?:it|that|this|them|what|whatever|how|if|when)\b|^(?:in (?:a|an|half|\d+)|later|soon|now|tomorrow|tonight|today)\b|\b(?:wall|screen|he|she|they|said|told)\b/i;
const notThing = /^(?:no|should|make sure|there's|there|print|forget|maybe|perhaps|possibly|probably|remember|check|ask|find|design|come|write|writing|swap|change|move|replace|bin|ditch|erase|rub|everything|all|these|those|this|that|add|ad|at|put|stick|pop|bung|take|remove|cross|tick|strike|scratch|delete|clear|empty|wipe|read|tell|remind|set|turn|switch|play|show|open|start|stop|get|give|mark|let|lemme|want|need|know|hear|see|rid|scrap|undo|cancel|lose|leave|chuck|is|are|was|has|have|had|i|i've|i'm|i'd|i'll|we|we're|we've|you|he|she|they|so|right|can|could|would|next|last|the last|the next|what's|whats|service|jarvis|list|look|does|do|did|thing|a look|been|just|already)\b|\b(?:what's|whats|off|ticked|printed|last thing|i put|i just|i added|please add|a tick|by it|need|wants?|finished|can you|put|added|stuck|written)\b|\b(?:one|1|another)$|^(?:some )?more$|,\s*(?:and |so |then )?(?:can you |could you )?(?:put|add|bung|stick|pop|whack|get|take|tick|so|mark|chuck)\b/i;
const out = /^(?:i|we)(?:'re| are|'m| am|'ve| have)? (?:need(?: some| more)?|want|(?:nearly |almost |all )?out of|(?:nearly |almost )?run out of|got no|gonna need)\s+/i;
const otherLists = /^(?:downloads?|watch|block|queue|play|guest|wish|to|can't|do|reading|friends|contact|mailing|reminder|page|this|that|a|same|other|every|wrong|whole)$/i;
const denied = /\b(?:don't|do not|didn't|did not|never|not|isn't|wasn't|won't|shouldn't|stop)\b/i;
const asksAbout = /^(?:is|are|was|were|did|does|do i|do we|has|have|what|why|where|when|who|how|which)\b/i;

function itemIn(words: string): string | null {
  const item = words.replace(/^(?:(?:and|also|plus|oh)[\s,]+)+/i, "").replace(/[\s,]+(?:needs?|wants?) (?:adding|putting|to go)$/i, "").replace(out, "").replace(/^(?:[\s,]|(?:um+|er+m?|uh+|like|yeah|please|actually)[\s,]+)+/i, "").replace(/[\s,.!?]+$/, "").replace(/(?<!\b(?:my|the|your|his|her|a|for)) back$/i, "").trim();
  return item === "" || notItem.test(item) || notThing.test(item) || item.split(" ").length > 14 || denied.test(item) ? null : item;
}

export const mayBeItem = (thing: string): boolean => !notItem.test(thing) && !notThing.test(thing);

function listId(name: string | undefined): string {
  return name === undefined ? "list-add" : /^print/i.test(name) ? "print-add" : /^build$/i.test(name) ? "build-add" : "list-add";
}

function toList(item: string, name: string | undefined): string | null {
  const thing = name !== undefined && otherLists.test(name) ? null : itemIn(item);
  return thing === null ? null : `add ${thing} to ${name === undefined ? "my list" : `the ${name.toLowerCase().replace(/\./g, "").replace(/^printing|^prints?$/, "print")} list`}`;
}

const spokenOf = /\b(?:i|i'll|i've|i'm|we|we'll|we've|he|she|they|it|it's|was|were|is|are|that|when|after|every time|there's|there|wants?|wanted|got|had|left|no|in a (?:minute|bit|sec))\b/i;
const lists: readonly { has: RegExp; item: number; name: number; bare?: true }[] = [
  { has: new RegExp(`${start}${adding} (.+?),? ${onto} ${list}${ending}`, "i"), item: 1, name: 2 },
  { has: new RegExp(`^(?:please |right |so |and )*${wanted} (.+?),? (?:adding |added |adding it |to go |put )?${onto} ${list}${ending}`, "i"), item: 1, name: 2 },
  { has: new RegExp(`^(?:the |my |our )?([a-z]+|d\\.?i\\.?y\\.?) list,? (?:needs |add |put |stick |bung )?(.+?)(?:,? (?:adding|added|add (?:it|them|that|those)|on (?:it|there)))?${ending}`, "i"), item: 2, name: 1 },
  { has: new RegExp(`${start}(.+?),? (?:so )?(?:(?:can|could|will) you )?${adding} (?:it|them|that|those|'em|em|some) ${onto} ${list}${ending}`, "i"), item: 1, name: 2 },
  { has: new RegExp(`^(?:another one for|idea for|one for|something for) ${list},? (.+?)(?:,? add (?:it|that))?${ending}`, "i"), item: 2, name: 1 },
  { has: new RegExp(`^(?:an? |some |the |more )?(.+?),? (?:all |needs to go |need to go |should go |wants to go |can go )?${onto} ${list}(?:,? add (?:it|them|that))?${ending}`, "i"), item: 1, name: 2, bare: true },
];

const boards = "((?:room|filament box|filament|door|window|doorway)(?: sensor)? (?:board|sensor)|led strips?|door opener)";
const building = "(?:building|build|making|make)";
const saidText = (text: string): string | null => {
  const words = text.replace(/^[\s,.:]+/, "").trim();
  return words.split(" ").length < 2 || /^(?:(?:the|my) [a-z]+ list|before i forget|for (?!(?:later|tomorrow|the|when|next)\b)[a-z]+|(?:in|on) (?:my|the) (?:diary|calendar|wall|fridge|phone|door)\b.*)$/i.test(words) || /^(?:of |down )?(?:that|this|it|those|these)(?:[\s,.]+(?:cheers|ta|thanks|please|would you|will you|for me|then|now|down))*$/i.test(words) || /^(?:oh|ooh|ah|wow|that|this|it)\b/i.test(words) ? null : words.replace(/^(?:jarvis|service)[\s,]+/i, "");
};
const noteOf = (text: string): string | null => {
  const words = saidText(text);
  return words === null ? null : `Note this: ${words}`;
};
const spokenWord = "([a-z][a-z'-]*(?: [a-z][a-z'-]*)?)";
const sounds = "([a-z][a-z-]*(?: [a-z][a-z-]*){0,2})";
const pronounced = (word: string, sound: string): string | null => {
  const name = word.replace(/(?<=\w)'s name$|'s?$/i, "").replace(/^(?:the (?:name|word)|but|and|so|that) /i, "");
  return / (?:as|like|is)$|^(?:how|when|what|you|i) /i.test(name) || /^(?:it|that|this|what|yes|no|he|she|you|please|again|something|hello|hi)$/i.test(name) || / (?:now|again|please)$/i.test(sound) || /^(?:it|that|this|yes|no|please|again|so|if|when)\b/i.test(sound) ? null : `${name} is pronounced ${sound}`;
};

const patterns: readonly Pattern[] = [
  { id: "note", has: new RegExp(`${start}(?:quick note|note to self|note)(?: down| this| that)*[,:.]? +(?:that +)?(.+)$`, "i"), to: ([, text]) => noteOf(text) },
  { id: "note", has: new RegExp(`${start}(?:(?:jot|write|right|bung|get)(?: (?:this|that|it))? down|jot)(?: a note)?(?: this| that)?[,:.]? +(?:that +)?(.+)$`, "i"), to: ([, text]) => noteOf(text) },
  { id: "note", has: new RegExp(`${start}(?:make|take|leave|save|bung|stick|put) (?:me |us )?a (?:quick |little |bloody )?note(?: down)?(?: for me)?(?: in my notes)?[,:.]?(?: (?:that|saying|of this|to say))?[,:.]? +(.+)$`, "i"), to: ([, text]) => noteOf(text) },
  { id: "note", has: new RegExp(`${start}(?:stick|put|save|pop) (?:this|that) in my notes[,:.] +(.+)$`, "i"), to: ([, text]) => noteOf(text) },
  { id: "note", has: new RegExp(`^(.+?)[,.] +(?:${lead})*(?:make a note of (?:that|it|this)|note (?:that|this|it)(?: down)?|(?:jot|write) (?:that|this|it) down)$`, "i"), to: ([, text]) => noteOf(text) },
  { id: "say-word", has: new RegExp(`${start}(?:you |we )?(?:say|pronounce) ${spokenWord} (?:as|like),? ${sounds}(?: in this house)?(?: from now on| in future| please)*$`, "i"), to: ([, word, sound]) => pronounced(word, sound) },
  { id: "say-word", has: new RegExp(`^(?:from now on,? |now,? )?when(?:ever)? you (?:say|read out|read) ${spokenWord},? (?:say|pronounce|read) (?:it )?(?:as |like )?${sounds}$`, "i"), to: ([, word, sound]) => pronounced(word, sound) },
  { id: "say-word", has: new RegExp(`^(?:from now on,? |you |we )?(?:say|pronounce) ${spokenWord} ([a-z]+-[a-z-]+|[a-z]+)(?: in this house| from now on)?$`, "i"), to: ([, word, sound]) => pronounced(word, sound) },
  { id: "say-word", has: new RegExp(`^(?:the (?:name|word) )?${spokenWord}(?:'s| is)(?: like,?)? (?:said|pronounced) ${sounds}$`, "i"), to: ([, word, sound]) => pronounced(word, sound) },
  { id: "walk-start", has: new RegExp(`${start}(?:start (?:me |us )?off (?:on )?|give (?:me|us) (?:a hand|some help) |gimme a hand |crack on and |have a go at |need (?:some |a bit of )?help |some help |help (?:me |us )?|how (?:do|would) (?:i|you|we) |see how to |show me how to |a walk ?through (?:for|of) )*(?:(?:${building}|walk (?:me|us) through|take (?:me|us) through|talk (?:me|us) through|walking through|a walk ?through for) )+(?:the |my |a |this |that )?${boards}(?: tonight| today)?,?(?: (?:one )?step (?:by|at a) (?:step|time)| a step at a time)?$`, "i"), to: ([, name]) => `walk me through the ${name.toLowerCase()}` },
  { id: "walk-start", has: new RegExp(`${start}get (?:the |my |this )?${boards} built$`, "i"), to: ([, name]) => `walk me through the ${name.toLowerCase()}` },
  { id: "walk-start", has: new RegExp(`${start}(?:the )?${boards},? (?:step by step|walk me through (?:building )?it|let's (?:get it built|build it))$`, "i"), to: ([, name]) => `walk me through the ${name.toLowerCase()}` },
  { id: "pieces-named", has: new RegExp(`${start}(?:show me how to |show me how you |how (?:the hell )?(?:do|am|would|should) (?:i|you|we) (?:meant to |supposed to )?|give (?:me|us) a hand |gimme a hand |need (?:a hand|help) |a hand |help (?:me |us )?|walk (?:me|us) through |take (?:me|us) through )+(?:put|putting|get|getting) (?:the |my |this |that )?(.+?) together(?:,? (?:piece by piece|now|step by step))?$`, "i"), to: ([, name]) => (itemIn(name) === null ? null : `help me put the ${name.toLowerCase()} together`) },
  { id: "pieces-named", has: new RegExp(`${start}(?:show me )?how(?:'s| the hell does| does| do| is) (?:the |my |this )?(.+?) (?:go|goes|fit|fits) together$`, "i"), to: ([, name]) => (itemIn(name) === null || /s$/.test(name) ? null : `help me put the ${name.toLowerCase()} together`) },
  { id: "model-show", has: new RegExp(`${start}(?:(?:show|see|seeing|showing|put|stick|bung|pop|pull|bring|get|give|have|look|gimme|me|us|up|at|a)[ ,]+)+(?:the |that )(?:3d )?model (?:for|of) (?:the |my |that |this )?(.+?)(?:,? (?:up|in 3 ?d|up on the wall|on the wall|on the screen))*$`, "i"), to: ([, name]) => (itemIn(name) === null ? null : `show me the model for the ${name.toLowerCase()}`) },
  { id: "model-show", has: new RegExp(`${start}(?:(?:show|see|seeing|showing|put|stick|bung|pop|pull|bring|give|have|look|gimme|me|us|up|at|a)[ ,]+)+(?:the |my )(.+?)(?:'s)? model(?:,? (?:up|in 3 ?d|up on the wall|on the wall|on the screen))*$`, "i"), to: ([, name]) => (itemIn(name) === null || /^(?:whole|other|next|ai|3d)$/i.test(name) ? null : `show me the model for the ${name.toLowerCase()}`) },
  { id: "routine-skip", has: new RegExp(`${start}(?:skip|miss out|miss) (?:the )?(next routine|routine today|today's routine|tidy up|film night)(?: routine)?,?(?: (today|tomorrow))?$`, "i"), to: ([, name, day]) => (/next/i.test(name) ? "skip the next routine" : /routine/i.test(name) ? "skip the routine today" : `skip ${name.toLowerCase()} ${day ?? "today"}`) },
  { id: "routine-skip", has: new RegExp(`${start}give (?:the |my )?(next routine|routine|tidy up|film night)(?: routine)? a miss(?: (today|tomorrow))?$`, "i"), to: ([, name, day]) => (/next/i.test(name) ? "skip the next routine" : /routine/i.test(name) ? "skip the routine today" : `skip ${name.toLowerCase()} ${day ?? "today"}`) },
];

const nameLast = new RegExp(`(?<=\\blist),? (?:${[...names].join("|")})[\\s.!?]*$`, "i");
const mostCommas = 12;
const because = /^[,.!?;]\s+(?:(?:cos|because|since|so) )?(?:i|we|it|he|she|they|that|there|the|my|looks?|it's|i'm|we're|we've|i've|that's|they're|there's)\b/i;

export function capturedIn(said: string, quiet: (before: string) => boolean): Captured[] {
  if (/[,.;] *(?:no|sorry|wait|actually|or)?,? *i (?:mean|meant|said)\b/i.test(said) && /\blist\b/i.test(said)) return [];
  if ((said.match(/,/g) ?? []).length > mostCommas) return [];
  const text = tidied(flat(said)).replace(/^(?:before i forget|while i remember|oh|ooh)[\s,]+/i, "").replace(/\bd i y\b/gi, "diy").replace(/\blist of (?:things|stuff) to (print|build)\b/gi, "$1 list").replace(nameLast, "");
  const found: Captured[] = [];
  const breaks = [...text.matchAll(/[,.!?;]\s+/g)];
  const starts = [0, ...breaks.map((one) => one.index + one[0].length)];
  const ends = [text.length, ...breaks.map((one) => one.index).reverse()];
  const spans = starts.flatMap((from) => ends.filter((to) => to > from).map((to) => [from, to] as const));
  for (const [from, to] of spans) {
    if ((from > 0 && !quiet(text.slice(0, from))) || (to < text.length && !(because.test(text.slice(to)) && quiet(text.slice(to))))) continue;
    const rest = text.slice(from, to).replace(/[\s.!?]+$/, "");
    if (rest === "" || alreadyDone.test(rest)) continue;
    for (const { has, item, name, bare } of asksAbout.test(rest) || denied.test(rest) || !/\blist\b/i.test(rest) ? [] : lists) {
      const match = has.exec(rest);
      const phrase = match === null || (bare === true && ((from > 0 && text.slice(0, from).trim().split(" ").length > 2) || spokenOf.test(match[item]) || match[item].split(" ").length > 8)) ? null : toList(match[item], match[name]);
      if (match !== null && phrase !== null) found.push({ id: listId(match[name]), phrase });
    }
    for (const { id, has, to } of patterns) {
      const match = has.exec(rest);
      const phrase = match === null ? null : to(match);
      if (phrase !== null) found.push({ id, phrase });
    }
  }
  return found;
}
