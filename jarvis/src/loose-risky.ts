import { flat, names } from "./loose-words.js";

export const leftForClaude = "something half said";

const after = "(?:i|we|you|he|she|they|it|the|i'm|i've|i'd|we're|we've|you're|you've|he's|she's|they're|it's|my|mum|dad|there's|that|that's)";
const trailing = "(?:[\\s,.!?]+(?:please|mate|then|though|jarvis|do you reckon|do you think))*[\\s,.!?]*$";
const halfSaid = /\b(?:a|an|the|my|your|and|or|because|than)[\s,.!-]*$/i;
const changedMind = /[a-z\d][\s,.!?-]*[,.!?-]\s*(?:(?:oh|er|um|ah|well|but|hmm)[\s,]+)*(?:no[\s,]+(?:actually|wait|hang on|hold on|sorry|don't|do not|not|never mind|forget|scrap|scratch|leave|let's not|i\b|i'\w+|that|it's|it is|the|we\b|we'\w+)\b|actually[\s,]+(?:no|don't|leave|forget|scrap|never|i'll|i've|not)\b|nah\b|no[\s,.!]*$|wait[\s,]+(?:no|don't|not)\b|(?:hang|hold) on\b|don't\b|never ?mind\b|forget (?:it|that)\b|scrap that\b|scratch that\b|leave it\b|on second thoughts\b|not yet\b|not now\b|let's not\b)/i;
const ifEver = new RegExp(`(?<!\\bfor )(?<!\\bask(?:s|ing|ed)? (?:(?:him|her|them|it) )?)\\b(?:if|unless|once|until|till|as soon as|whenever|when) ${after}\\b`, "i");
const someTime = new RegExp(`\\b(?:one day|some ?day|some ?time|at some point|eventually|later(?: on)?|in a (?:bit|while|minute|sec|second|moment)|another time|(?:after|before) (?:tea|dinner|lunch|breakfast|work|bed)|when i (?:say|ask|tell you)(?: so)?)${trailing}`, "i");
const wondered = /\b(?:do|d') ?(?:you|ya) (?:reckon|think)\b|^\W*(?:shall|should|did|could) (?:i|we)\b(?! have)|\bi (?:might|wonder|was going to|could|may)\b|\bor (?:not|what)[\s,.!?]*$|\bor should (?:i|we)\b|\bwould you say\b|\b(?:maybe|perhaps|i think|i guess|i suppose|not sure)\b|\bdesign (?:things|stuff|anything|something)\W*$|^\W*(?:can|could|would|will|does|did|is|has) (?:the|that|a) robot\b|\bmake it a (?:double|round of|pint)\b/i;
const looksUp = /^\W*(?:[a-z']+[\s,]+){0,4}?[Ll]ook up[\s,.!]+(?:(?:[A-Z][a-z]+|mum|dad|mate|quick|everyone)[\s,.!]+)?(?:[Tt]here's|[Tt]here is|[Tt]here are|[Tt]here|[Hh]ere|[Ii]t's|[Hh]e's|[Ss]he's|[Tt]hey're|[Yy]ou're|[Yy]ou|your|[Ii]'m|at (?!what|which)|from|and|when (?:you|i|I|we)|a sec|a bit|now|to the|towards)\b|[Ll]ook up (?:mate|mum|dad|quick)\W*$/;
const looksUpTo = /\blook up to\b/i;
const googles = /\bgoogle (?:says?|said|reckons?|thinks?|knows?|tells?|told|is|was|has|had|did|does|can|can't|just|wants?|never|won't|maps?|translate|play|drive|docs|photos|home|pixel|calendar|it yourself|it if)\b/i;
const listensTo = /\bstop listening (?:to|at|in)\b(?! (?:me|us)\b)/i;
const tickedAs = /\bas (?:printed|done|bought|made|finished)\b/i;

const noteWhen = /\bnote,? (?:if|when|whenever|once) (?:you|i) (?:want|like|say|can|get|tell)\b/i;
const calling = /,\s*([A-Z][a-z]+)[\s.!?]*$/;

const written: readonly string[] = ["look-up", "email-question"];
const words: readonly string[] = ["design-new", "design-change", "drive-himself", "page-mode", "away-until", "email-reply", ...written];
const reads: readonly string[] = ["server-explain", "brain-questions", "research-findings", "email-question", "look-up", "quiz", "teach", "page-mode", "design-new", "thing-size-ask"];
const politely = /\b(?:can|could|will|would) (?:you|we)\b|\bplease\b/i;

const clock = "(?:\\d{1,2}(?:[:.]\\d\\d)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half (?:past )?\\w+|quarter (?:past|to) \\w+|noon|midday|midnight)(?: ?(?:am|pm|o'clock|ish))?";
const thenTime = new RegExp(`\\b(?:tomorrow(?: (?:morning|night|afternoon|evening))?|tonight|(?:at|over) the weekend|(?:this|on|next) (?:week|weekend|month|year|time|mon|tues|wednes|thurs|fri|satur|sun)(?:day)?|this (?:afternoon|evening)|in the (?:morning|afternoon|evening)|(?:at|by) ${clock}|after (?:this|that))(?=[\\s,.!?]*$|[,.!?])`, "i");
const waitsFor = /\bunless\b|\b(?:when|once|before|after|until|till|if|as soon as) (?:(?:the|my|your|our) )?[a-z]+(?:'s (?:in|back|here|home|up|gone|done|out|asleep|finished|got|been|had)\b| (?:gets?|comes?|goes|leaves|finishes|wakes|is|are|has|have|knows|says|arrives|turns up)\b)/i;
const waitsForUs = /\bwhen (?:i|we) (?:get|come|finish|wake|go|leave)\b|\bwhen (?:i|we)(?:'ve| have) (?:been|got|had|finished|done)\b|\bif you (?:don't|do not) know\b|\bafter (?:this|that)\W*$/i;
const saidIt = /[a-z][\s,.]+(?:(?:i|he|she|they|we|mum|dad) (?:said|says|told|goes)|i was (?:saying|telling))(?: (?:to )?\w+)?[\s.!]*$|\bnot you\b/i;
const sorted = /\b(?:found (?:it|them|one|him|her)|(?:can't|cannot|haven't|not) decided?|(?:has|'s) (?:had|got) (?:it|them))\b|,\s*oh\b|\bor (?:don't|do not)\b/i;
const calledLast = /\b(?:the|my|your|a|an) [a-z]+ [A-Z][a-z]+[\s.!]*$|\b(?:it|that|them|this) [A-Z][a-z]+[\s.!]*$/;
const dangling = /\b(?:a|an|the|my|your|with|for|of|and|or|to)[\s,.!-]*(?:(?:um|er|uh|erm)[\s,.!-]*)?$/i;
const lookedForNothing = /\b(?:for|up|google) (?:it|that|this|them|him|her)\W*$|\b(?:up|for) (?:(?:the|a|an|my)[\s,.]*(?:um|er|uh|erm)?\W*$|(?:behind|or|under|above)\b)|\b(?:how|what|who|where|why|which)\b(?:.*\b)?(?:a|an|the)[\s,.!-]*$/i;
const notAPart = /\b(?:design|model|make|draw)(?: up)? (?:(?:me|us) )?(?:a|an|the|my|our|some) (?:(?!(?:for|on|to|that|with|of|from)\b)[a-z-]+ ){0,2}(?:tattoos?|websites?|web ?pages?|pages?|cards?|logos?|posters?|flyers?|leaflets?|kitchen|bathroom|bedroom|living room|garden|house|flat|room|outfits?|dress|app|game|quiz|menu|cv|invitations?|invites?|banner|t-?shirts?|haircut|cakes?|holiday|plan)(?=[\s,.!?]*$| (?:for|about|with|to|on|of|that|please)\b)|^\W*design (?:technology|museum|engineer\w*|council|school|degree|student|jobs?|work|awards?|and technology|teacher|agency|studio|week|courses?|team|flaw|is|was)\b|\b(?:some )?part of (?:it|this|that|me|them|us)\b|\bpart (?:for|in) (?:the|a|my|his|her) (?:play|show|film|panto|musical|school)\b|\bmodel of (?:good )?(?:behaviour|citizen|student|consistency|patience)\b/i;
const notTheDesign = /\bit (?:(?:round|over|back|down|up|out) )?to (?:the (?!(?:left|right|same|side|nearest|size|width|height)\b)|my |[a-z]+'s\b)|\bnext time\b|\b(?:flat white|latte|cappuccino|americano|espresso|mocha|decaf|milk|tea|coffee|gravy|sauce|soup|curry|pizza|chips|sugars?|beer|wine|squash|toast)\b/i;
const notTheRoom = /\bto (?:(?:my|your|his|her|our) )?[a-z]+'s[\s.!]*$|\byour (?:own )?(?:bone|sister|brother|mum|dad|mate|friends?|feet|voice|way|manners|toys?|shoes|coat|pyjamas)\b|\b(?:this|that|next) (?:level|game|map|round|puzzle|maze|film|flat|shop|website|page|video)\b/i;
const told = /^\W*(?:(?:so|well|yeah|and|but|oh|er|um|then|right)[\s,]+)*(?:(?:i|we|he|she|they) (?:just |already |only |then )?(?:set|went|added|put|did|took|made|ticked|marked|moved|asked|started|opened|told|found)|i'll|we'll|he'll|she'll|i'm (?:gonna|going to)|i was|let me)\b/i;
const toldOff = /^\W*(?!(?:Um|Er|Uh|Erm|Please|Just|Now|Right|Then|And|Also|So|Oh|Hey|Okay|Yeah|Can|Could|Will|Would|Go|Mate|Quickly|Quick|Actually|Maybe)\b)([A-Z][a-z]+),? (?:add|put|stick|bung|pop|chuck)\b/;
const nothingAdded = /\b(?:add|put|stick|bung|pop|chuck|get)[\s,]+(?:(?:a|an|the|another|some|one|um|er|uh|erm|my|that|this)[\s,.]+)+(?:to|on|onto|in)\b/i;
const nothingTicked = /\b(?:take|remove|tick|cross|mark|get|scratch|knock)[\s,]+(?:the|a|an|my)[\s,.]+(?:(?:um|er|uh|erm)[\s,.]+)?(?:off|from|as)\b/i;
const holding = /\b(?:hang|hold) on to\b/i;
const lists = /^(?:print|build|list)-add$/;
const waits: readonly string[] = ["design-new", "design-change", "drive-himself", "page-mode", "walk-start"];

function notMeant(text: string, id: string): boolean {
  if (id === "bench-wait") return holding.test(text);
  if (lists.test(id)) return nothingAdded.test(text) || (id !== "list-add" && (/^\W*(?:i'll|we'll)\b/i.test(text) || !names.has(toldOff.exec(text)?.[1].toLowerCase() ?? "jarvis")));
  if (id === "print-remove" || id === "print-tick") return nothingTicked.test(text);
  if (/^(?:music-volume|walk-back|walk-next)$/.test(id)) return told.test(text) && !/[,.!?;]\s*[a-z]/i.test(text.replace(told, ""));
  if (id === "look-up") return lookedForNothing.test(text) || saidIt.test(text) || /\b(?:it|phone) [A-Z][a-z]+\W*$/.test(text) || (!/\bwhat happens\b|\bwhat to do\b/i.test(text) && (waitsForUs.test(text) || /\bunless\b/i.test(text) || (/\bhow to\b/i.test(text) && thenTime.test(text))));
  if (!waits.includes(id)) return false;
  if ((thenTime.test(text) && !(id === "page-mode" && /\bthis (?:week|weekend|month|year)\W*$/i.test(text))) || waitsFor.test(text) || saidIt.test(text)) return true;
  if (id === "walk-start") return false;
  if (sorted.test(text) || dangling.test(text)) return true;
  if (id === "design-new") return notAPart.test(text);
  if (id === "design-change") return notTheDesign.test(text);
  if (id === "drive-himself") return notTheRoom.test(text) || calledLast.test(text);
  return /\bpage of (?:the|my|his|her)\b/i.test(text);
}

export function heldBack(said: string, ids: readonly string[], strict: (id: string) => boolean): boolean {
  const text = flat(said).trim();
  const trailsOff = /\.\.\.|\u2026/.test(said);
  if (ids.includes("look-up") && (looksUp.test(text) || looksUpTo.test(text) || googles.test(text))) return true;
  if (ids.includes("stop-listening") && listensTo.test(text)) return true;
  if (ids.some((id) => id === "list-add" || id === "print-add") && tickedAs.test(text)) return true;
  if (ids.includes("note") && noteWhen.test(text)) return true;
  if (ids.some((id) => notMeant(text, id))) return true;
  const risky = ids.filter(strict);
  if (risky.length === 0) return false;
  if (halfSaid.test(text) && !/^(?:email|look)/.test(risky[0])) return true;
  if (trailsOff || changedMind.test(text) || someTime.test(text)) return true;
  const called = calling.exec(text)?.[1].toLowerCase();
  if (called !== undefined && !names.has(called) && !/^(?:please|thanks|cheers|mate|ta|sir|now)$/.test(called)) return true;
  if (/\?\s*$/.test(text) && !politely.test(text) && !risky.some((id) => reads.includes(id))) return true;
  return risky.some((id) => words.includes(id) && !written.includes(id)) && (ifEver.test(text) || wondered.test(text));
}
