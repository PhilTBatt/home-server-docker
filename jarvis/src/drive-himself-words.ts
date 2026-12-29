import { lastSentenceOf, requestIn } from "./code-words.js";
import type { Goal } from "./drive-himself-think.js";
import { flat, undoubled } from "./loose-words.js";
import { besidesStop, haltIn } from "./stopping.js";

export type HimselfWord = { goal: Goal; words: string; named: boolean; thing: string | null };

export const himselfWords = ["robot, have a look round", "have a look round with the robot", "robot, go and find the door", "send the robot to look for the dog's bed", "robot, come back here", "robot, go forward a little", "have a look round", "go and find the door", "come back here", "go forward a bit and tell me what you see"];
export const himselfWordsMost = 80;
const saidMost = 200;

const robot = "(?:(?:the|that|this|your|my|our) )?(?:little )?(?:robot|rover|buggy)";
const lead = /^(?:(?:right|now|then|so|and|well|hey|ok|okay|go on(?! (?:ahead|a )\b)|come on|please|just|quick|quickly|jarvis|alright|all right|let's|help me|time to(?= come )|(?:tell|get) it to|(?:i|i'd) (?:want|need|like) you to|can you|could you|will you|would you|can we|could we|why don't you|you can|you could|do you want to) )+/;
const called = new RegExp(`^(?:(?:tell|ask|have|let|make|send|use|drive) )?${robot} (?:to (?!(?:the|my|our|your|that) )|and |out |off |over |now )*|^get ${robot} to (?!(?:the|my|our|your|that) )|^(?:can|could|will|would) ${robot} `);
const sent = new RegExp(`^(?:send|drive) ${robot} `);
const sentBack = new RegExp(`^(?:(?:take|send|get|bring|fetch|drive) ${robot} (?:back|home)(?: (?:here|over here|home|now|to me|to base))*|return ${robot}|bring ${robot} (?:over )?(?:here|to me)|(?:bring|drive) (?:it|him|yourself|the thing) (?:back|home)(?: (?:here|over here|home|now|to me))*)$`);
const aboutTheRoom = "(?:round|around|about)(?: (?:the|this|my|our) (?:room|house|flat|kitchen|lounge|living room|office|hall))?";
const outWith = new RegExp(`^(?:(?:send|drive) ${robot} (?:out|exploring|(?:by )?yourself)|(?:send|take|drive) ${robot} (?:(?:out )?for (?:a|another) (?:(?:little|quick|good|nice) )?(?:look|drive|spin|wander|trundle|run|tour|explore|mooch)(?: ${aboutTheRoom})?|${aboutTheRoom}))$`);
const outHim = /^(?:send|take) (?:him|it) (?:out )?for a (?:(?:little|quick|good|nice) )?(?:look|drive|spin|wander|trundle|explore)(?: (?:round|around|about)(?: (?:the|this|my|our) [a-z]+)?)?$/;
const movedOn = new RegExp(`^(?:move|take|nudge|edge|inch|creep|push|get) ${robot} (?=(?:a |just )?(?:bit |little |touch )*(?:forwards?|closer|nearer)\\b)`);
const calledWith = / (?:with|using) (?:the|that|this|your|my|our) (?:little )?(?:robot|rover|buggy)(?: now)?$/;
const calledAfter = /(?<! (?:for|to|of|about|on|in|from|at|by|with|the|that|this|your|my|our|a|an|another|toy|little|new|old)) (?:robot|rover|buggy)(?: now)?$/;
const hailed = /[,.;:!?-]\s*(?:robot|rover|buggy)\b\W*(?:now|please)?\W*$/i;
const tail = / (?:(?:and then |and |then )?(?:(?:tell|show|let|report|describe|say|see|come back and tell|come and tell) (?:me|us|back|what|if|whether|it|the)\b|tell [a-z]+ what (?:you|it)\b).*|(?:and then |and |then )?what(?:'s there| (?:can|do) you see\b.*)|(?:and then |and |then )(?:stop|park|wait|have a (?:look|nose)|look (?:round|around)|come (?:straight )?back)(?: (?:there|here|for me|again|round|around|home|to me))*|so (?:i|we) can see\b.*)$/;
const softly = /(?: (?:please|mate|pal|buddy|now|then|though|quickly|for (?:me|us|everyone|everybody|them|him|her|nan|mum|dad|gran|grandma|grandad)|(?:for )?a (?:sec|second|minute|mo)|if you (?:can|could|want|want to|like|fancy it|don't mind)(?: see (?:it|them))?|when(?:ever)? you(?:'re| are|'ve)? (?:ready|done|finished|can|like|want)))+$/;
const misheardAsk: readonly (readonly [RegExp, string])[] = [
  [/\b(?:um+|uh+|erm*|hmm+)\b/g, " "],
  [/\b(?:for words?|for wards?|fowards?|forwads?|fourwards?)\b/g, "forward"],
  [/\bgo ford\b|\bgo for(?= a bit (?:and )?(?:tell|say|what))/g, "go forward"],
  [/\bforward (?:of it|to bit|a bet|a big|abit|of bit)\b/g, "forward a bit"],
  [/\b(?:go|goal|gold) (?:and|an|in|end|n) (?=(?:find|look|have)\b)|\bgo and fine (?=the |my )/g, "go and "],
  [/^go and (?=(?:the|my) )/, "go and find "],
  [/^(?:comeback|cum back|come (?:black|pack|bake|buck))\b/, "come back"],
  [/\bback (?:hear|ear)$/, "back here"],
  [/^(?:have look|half a look|have a luck|have a look) (?:rounds?|brown|ground)\b/, "have a look round"],
  [/^(?:mind|fancy|do you fancy|how about|why not) (?:you )?/, ""],
  [/^an? (?=(?:[a-z]+ )?(?:look|wander|drive|nose) (?:round|around|about)\b)/, "have a "],
  [/\bsee if you can (?:see|spot) (?=(?:the|my) )/, "see if you can find "],
  [/^find your way /, "make your way "],
  [/^having (?=an? )/, "have "],
  [/^going (?=forward|to |and |for )/, "go "],
  [/^coming (?=back|here|home)/, "come "],
];
const heardAs = (request: string): string => undoubled(misheardAsk.reduce((words, [heard, meant]) => words.replace(heard, meant).replace(/ {2,}/g, " ").trim(), request));
const go = "(?:(?:go|pop|nip|set) (?:off |on |out )?(?:and |to )?)?";
const places = "(?:room|place|floor|house|flat|kitchen|hall|hallway|landing|lounge|living room|front room|bedroom|spare room|office|garage|garden|workshop|studio|corner|dining room|carpet|sofa|table|desk|door)";
const rooms = "(?:room|place|floor|house|flat|kitchen|hall|hallway|landing|lounge|living room|front room|bedroom|spare room|office|dining room|workshop|studio)";
const furniture = `(?:${places}|bed|settee|couch|armchair|chair|telly|tv|cupboard|shelf|shelves|radiator|curtains?|bin|tree|stairs|christmas tree|coffee table|tv stand)`;
const size = "(?:(?:good|old|quick|little|proper|nice|wee|bit of a|full|big|massive|cheeky|crafty|sneaky|decent|thorough) )*";
const where = `(?: (?:in |under |behind |by |on )?(?:the|this|my|our|that) (?:whole )?${places}| (?:in |down |over |round |under )?(?:here|there))?(?: (?:by yourself|for yourself|on your own|yourself|again))?`;
const looking: readonly RegExp[] = [
  new RegExp(`^${go}(?:have|take|get|do) (?:an? |another )${size}(?:look|nose|nosy|mooch|wander|drive|scout|peek|peep|poke|gander|butchers|scan|explore|roam|snoop|rummage|roll|trundle|potter|cruise|tour|stroll|spin) (?:all )?(?:round|around|about)(?: you| yourself)?${where}$`),
  new RegExp(`^${go}(?:have|take) (?:an? |another )${size}(?:mooch|wander|drive|scout|explore|roam|snoop|trundle|potter)$`),
  new RegExp(`^${go}(?:look|peek|peep|explore|scout|wander|nose|drive|roam|mooch|poke|snoop|trundle|potter|cruise)(?: yourself)? (?:round|around|about)(?: you)?${where}(?: (?:for )?a (?:bit|little))?$`),
  new RegExp(`^(?:go )?(?:and )?(?:explore|exploring)(?:${where}| a (?:bit|little))$`),
  new RegExp(`^(?:go|take yourself) for (?:a |another )(?:(?:little|quick|nice) )?(?:look|wander|drive|mooch|roam|scout|explore|spin|trundle|potter|roll)(?: (?:round|around|about))?${where}$`),
  new RegExp(`^(?:go )?(?:and )?(?:(?:go round|go around|roam|patrol|scan|survey|tour|check out|describe) (?:the|this|my|our) (?:whole )?${rooms}|check (?:the|this) ${rooms} out|(?:do|give (?:me|us)) an? ${size}(?:lap|circuit|tour|scan|sweep) (?:of|round|around) (?:the|this|my|our) (?:whole )?${rooms}|do a (?:little |quick )?(?:lap|tour))$`),
  /^(?:you drive(?: it)?|(?:you )?have a (?:drive|go at driving)|drive(?: it)? yourself)$/,
  /^turn (?:round|around) and (?:have a look|look)$/,
  new RegExp(`^${go}(?:turn (?:round|around) )?(?:and )?(?:(?:have|take) a )?look (?:behind you|(?:to )?(?:the |your )?(?:left|right)|in the corner|(?:under|behind) (?:the|my|our|that) ${furniture})$`),
  new RegExp(`^(?:go )?(?:and )?check (?:under|behind) (?:the|my|our|that) ${furniture}$`),
  new RegExp(`^(?:go )?(?:and )?(?:see |tell me |have a look (?:see )?)?what's (?:down there|in front of you|behind you|around you|round there|round the corner|on the floor|in (?:the|this) room|going on down there|(?:under|behind) (?:the|my|our|that) ${furniture})$`),
  /^tell me what you (?:can )?see (?:down there|from there|in front of you|around you)$/,
  /^what (?:can|do) you see (?:down there|from there|from down there|down on the floor|in front of you|around you)$/,
];
const lookAndTell = /^(?:go and )?(?:(?:have|take) a (?:good |quick |little )?look|turn (?:round|around)) (?:and |then )*tell (?:me|us) what (?:you (?:can )?see|you find|you've found|is there|'s there)$/;
const namedLooking = /^(?:(?:have|take) a (?:good |quick |little )?look|look|what (?:can|do) you see|(?:tell me |show me )what you (?:can )?see|(?:go )?(?:round|around|about)(?: the [a-z ]+)?)$/;
const robotSees = new RegExp(`^(?:tell me )?what (?:can|does|is) ${robot} (?:see|seeing|looking at)(?: (?:down |over )?there| now)?$`);
const things = "((?:the|my|our|that|your|his|her|their|a|an|some) [a-z0-9][a-z0-9' -]{1,58}|something (?:red|blue|green|yellow|orange|pink|purple|black|white|round|soft|shiny)|[a-z]+'s [a-z' ]{2,40})";
const headed = "(?:(?:drive|trundle|roll|head|go|move|make your way|find your way)(?: yourself)? (?:over |across |up |forwards? |straight )*(?:to|towards|into|(?<=^head )for|until you (?:see|find|get to|reach)))";
const notInRooms = /\b(?:3 ?d|print|prints|printed|printing|printables?|printers?|slicer|downloads?|downloaded|downloading|stream|parcels?|packages?|deliver(?:y|ies)|orders?|ordered|bookings?|booked|reservations?|birthdays?|anniversary|podcasts?|capitals?|appointments?|meetings?|events?|concerts?|gigs?|tickets?|invoices?|receipts?|numbers?|address(?:es)?|postcodes?|recipes?|takeaways?|plumbers?|channels?|artists?|bands?|singers?|actors?|teams?|match(?:es)?|fixtures?|league|companies|company|schools?|soundtracks?|trailers?|browser|keyboard shortcuts?|shortcuts?|semicolons?|periodic|warranty|vet|articles?|class|called|codes|sizes?|changes|box set|battery level|perfect|bbc|airport|stations?|streets?|town|city|village|country|mountains?|planets?|solutions?|causes?|source|translation|spelling|formula|temperature|speed|wifi|commands?|functions?|variables?|commits?|branch(?:es)?|(?:tall|bigg|small|fast|old|cheap|near|long|short|high|low|warm|cold|clos)est)\b/;
const title = /\b[Tt]he [A-Z][a-z]+ [A-Z][a-z]/;
const wantsMore = / and (?!(?:the|my|our|that|a|his|her) )/;
const finding: readonly RegExp[] = [
  new RegExp(`^(?:(?:have|take) a (?:good |quick )?look (?:round|around)(?: the [a-z]+)? and )?${go}(?:see if you can |try and |try to )?(?:go and )?(?:find|look for|search for|hunt for|hunt down|track down|locate|(?:have|take|do) a (?:good |quick |little )?(?:look|hunt|search|scout|nose) (?:(?:round|around) )?for|(?:look|hunt|search|scout) (?:round|around) for|seek out|(?<=^go and )find (?:me|us)) ${things}$`),
  new RegExp(`^${go}(?:check|see) if ${things} (?:is|are) (?:under|behind|down by|next to) (?:the|my|our|that) ${furniture}$`),
  new RegExp(`^${go}(?:find|see|look) where ${things} (?:is|are|has gone|went|lives)$`),
  new RegExp(`^(?!go to |go forwards? to |move to )${headed} ${things}$`),
  new RegExp(`^(?:go|move|drive|get|come|creep|edge|(?=a (?:bit|little|touch) (?:closer|nearer) ))(?: ?(?:just )?a (?:little |tiny )?(?:bit|little|touch))? (?:closer|nearer|up|forwards?) (?:to|towards) ${things}$`),
  new RegExp(`^(?:go|drive|head) (?:in |into |to |through to |over to )((?:the|my|our) (?:kitchen|hall|hallway|landing|lounge|living room|front room|bedroom|spare room|dining room))$`),
];
const namedFinding = new RegExp(`^(?:(?:go |drive |head |over )*to|where(?:'s| is| are)) ${things}$`);
const lostIt = /^(?:oh )?(?:i(?:'ve| have)? (?:just )?(?:lost|dropped|misplaced)|i can't (?:find|see)) ((?:my|the|our|his|her) [a-z' ]{2,40}?)[,.]?(?: so| and| now)? (?:(?:can|could|will|would) you |please )*(?:go and )?(?:find|look for|have a look for) (?:it|them)(?: for me| please)*[.?]?$/;
const measures = /\b(?:cups?|mugs?|glass(?:es)?|bottles?|cans?|pairs?|box|boxes|piles?|bags?|pieces?|bits?|bowls?|plates?|set|bunch) of\b/g;
const notThings = /\b(?:times?|trains?|bus(?:es)?|flights?|tickets?|deals?|offers?|bargains?|prices?|cheap\w*|best|better|good|recipes?|films?|movies?|songs?|tracks?|music|playlists?|albums?|shows?|series|episodes?|games?|videos?|pages?|tabs?|sites?|websites?|links?|web|internet|online|ebay|amazon|google|spotify|youtube|netflix|vinted|emails?|messages?|texts?|notes?|files?|folders?|records?|patch(?:es)?|brain|lists?|reminders?|calendar|dates?|days?|news|weather|forecast|scores?|results?|answers?|reasons?|ways?|words?|meaning|definition|numbers?|address|names?|phone|mobile|photos?|pictures?|documents?|docs?|manual|instructions|guide|tutorial|datasheet|data|info|information|details?|settings?|code|bugs?|errors?|problems?|issues?|faults?|logs?|report|gaps?|next|last|latest|nearest|iphone|top|bottom|beginning|place|mind|feet|voice|weekend|deadline|temper|shops?|restaurants?|pubs?|cafes?|hotels?|route|directions|map|cost|total|difference|average|ideas?|(?:presents?|gifts?) for|jobs?|versions?|updates?|apps?|passwords?|quotes?|reviews?|jokes?|facts?|story|models?|stls?|parts?|circuits?|resistors?|lesson|step|servers?|containers?|hub|near me|nearby|near here|in town|for sale|second hand|used|new|of|i|we|he|she|they|database|users?|synonyms?|postcode|capital|root|sensors?|readings?|lights?|switch(?:es)?|plumber|electrician|builder|dentist|doctor|bank|garage|hospital)\b/;
const start = "to (?:base|(?:the )?start(?:ing (?:point|place))?|your (?:spot|place|corner|start|home|bed|dock|charger|start(?:ing)? (?:point|place))|where (?:you|we|it) (?:were|was|started|began|set off|came)(?: from)?(?: before)?)";
const dear = "(?: (?:you|boy|lad|little (?:robot|guy|man|lad|fella|one|buggy)))?";
const back: readonly RegExp[] = [
  new RegExp(`^(?:turn (?:round|around) and )?(?:(?:come|drive|roll|trundle|head|get yourself|hurry|(?:make|find) your way|(?:have|get) you)(?: on| all the way| straight| right)? back|come(?: on)? home)(?: (?:here|over here|in here|up here|down here|round here|home|now|again|over|in|inside|out|slowly|carefully|gently|all the way|this way|towards me|for (?:me|us)|to me|to us|to where i am|from there|out of there|${start}|(?:out )?from under (?:there|(?:the|my) [a-z]+)|the way you came))*${dear}$`),
  new RegExp(`^come (?:here|home|to me|over here|over to me|this way|towards me|over this way|out (?:of there|from (?:under|behind) (?:there|(?:the|my) [a-z]+)))${dear}$`),
  new RegExp(`^(?:go|return|get|drive|head|trundle|roll|(?:make|find) your way)(?: back)? (?:home|${start}|the way you came)$`),
  new RegExp(`^(?:back (?:to base|to where you (?:started|began|set off|came from)|to your (?:spot|start|dock))|return (?:here|to me)|get (?:yourself |your (?:arse|bum|backside) )?back (?:over )?here|(?:have|get) you home)$`),
];
const namedBack = /^(?:(?:go|get) back|return|back|back here|home)$/;
const bit = "(?:just )?(?:a |another )?(?:(?:little|tiny|teeny|wee) bit|little(?: way)?|bit|touch|tad|smidge|fraction)";
const paces = "(?:(?:about|around|maybe|just) )?(?:an?|another|one|two|three|five|ten|twenty|thirty|\\d+|a few|a couple of|half a)(?: more)? (?:steps?|paces?|inch(?:es)?|foot|feet|met(?:re|er)s?|centimet(?:re|er)s?|cm|c m)";
const much = `(?:${bit}(?: more| further)?|${paces}|slightly|some more|again|more|further)`;
const gently = "(?:slowly|gently|carefully)";
const onward = "(?:forwards?|closer|nearer|further(?: (?:forwards?|on|in|ahead))?|straight (?:on|ahead|forwards?)|(?<=(?:bit|little|straight) )ahead)";
const setting = "(?:go|get|move|drive|creep|edge|inch|come|roll|pull|nudge|scoot|shuffle|head|crawl|trundle|step|push|keep going|carry on(?: going)?|keep moving)";
const forward: readonly RegExp[] = [
  new RegExp(`^(?:just )?${setting}(?: on| yourself| straight| ${gently})*(?: ${much})? ${onward}(?: (?:to it|in|for a bit|until you see something|${gently}|${much}))*$`),
  new RegExp(`^(?:go|move|drive|creep|edge|inch|come|roll|pull|nudge|scoot|shuffle|head|trundle)(?: on)? (?:straight )?(?:ahead |on )?${bit}(?: (?:more|further|ahead|straight on|straight ahead|on))$`),
  new RegExp(`^(?:go|move|drive|creep|edge|inch|trundle)(?: on| straight)* (?:ahead|on) ${bit}(?: more| further)?$`),
  new RegExp(`^drive ${bit}(?: more| further)?$`),
  new RegExp(`^(?:take ${paces} (?:forwards?|closer)|go up to it|(?:forwards? march|onwards?)(?: ${bit})?)$`),
  new RegExp(`^(?:forwards?|straight (?:on|ahead))(?: ${much})?$|^${bit}(?: more)? (?:forwards?|further(?: (?:forwards?|on|in))?|closer|nearer)$`),
];
const asking = /\b(?:can|could|will|would) (?:you|we|(?:the |that |your |my |our )?(?:robot|rover|buggy))\b|\bdo you (?:want to|fancy|mind)\b|\bwould you mind\b|\bfancy (?:a|having)\b|\bhow about\b|\bwhy (?:don't you|not)\b|\S\W+what (?:can|do) you see\W*$|^\W*(?:hey )?(?:jarvis\W+)?(?:(?:the )?(?:robot|rover|buggy)\W+)?(?:tell me )?what\b/i;

function thingIn(rest: string, patterns: readonly RegExp[]): string | null {
  const thing = patterns.map((pattern) => pattern.exec(rest)?.[1]).find((found) => found !== undefined);
  return thing === undefined || thing.split(" ").length > 7 || notThings.test(thing.replace(measures, "")) || notInRooms.test(rest) || wantsMore.test(thing) || /^(?:a|an|some) (?:few|lot|couple|while)\b/.test(thing) ? null : thing;
}

function soughtIn(rest: string, named: boolean, said: string): string | null {
  const thing = thingIn(rest, finding) ?? (named ? thingIn(rest, [namedFinding]) : null);
  return thing === null || (!named && (/^(?:a|an|some) /.test(thing) || title.test(said))) ? null : thing;
}

function goalOf(rest: string, named: boolean, said: string): { goal: Goal; thing: string | null } | null {
  const plain = looking.some((pattern) => pattern.test(rest)) || (named && namedLooking.test(rest)) ? "look" : back.some((pattern) => pattern.test(rest)) || (named && namedBack.test(rest)) ? "back" : forward.some((pattern) => pattern.test(rest)) ? "forward" : null;
  if (plain !== null) return { goal: plain, thing: null };
  const thing = soughtIn(rest, named, said);
  return thing === null ? null : { goal: "find", thing };
}

function alone(said: string): HimselfWord | null {
  const request = heardAs(requestIn(said).replace(/\bcome on back\b/, "come back").replace(lead, ""));
  const plain = request.replace(lead, "").replace(softly, "").replace(/ (?:would|will|could|can) (?:you|ya)(?: please)?$/, "").replace(movedOn, "robot go ");
  if (plain === "") return null;
  const words = plain.slice(0, himselfWordsMost).trim();
  if (robotSees.test(plain)) return { goal: "look", words, named: true, thing: null };
  if (outWith.test(plain)) return { goal: "look", words, named: true, thing: null };
  if (lookAndTell.test(plain) || outHim.test(plain)) return { goal: "look", words, named: false, thing: null };
  if (sentBack.test(plain)) return { goal: "back", words, named: false, thing: null };
  const sending = sent.test(plain);
  const uncalled = plain.replace(called, "").replace(lead, "");
  for (const one of [uncalled, uncalled.replace(tail, "")]) {
    const rest = one.replace(calledWith, "").replace(hailed.test(said) ? / (?:robot|rover|buggy)(?: now)?$/ : calledAfter, "");
    const after = rest !== one && (calledWith.test(one) || hailed.test(said));
    const named = uncalled !== plain || rest !== one || /\byourself\b/.test(rest);
    const found = goalOf(rest, named, said) ?? (sending ? goalOf(`go ${rest}`, named, said) : null);
    if (found !== null && (found.goal !== "find" || rest === one || after)) return { goal: found.goal, words, named, thing: found.thing };
  }
  return null;
}

const telling = /^(?:the|my|our|his|her|their|it|it's|there|there's|that|that's|this|he|he's|she|she's|they|they're|we|we've|we're|i'm|i've|i can't|i cannot|i think|i lost|you're|[a-z]+'s) /;
const wanting = /\b(?:want|need|like|love|can you|could you|will you|would you|please|should|let's)\b/;

function onlyTelling(before: string): boolean {
  return before
    .split(/(?<=[.!?\u2026])\s+/)
    .map((sentence) => ({ sentence, words: `${requestIn(sentence)} `.replace(lead, "").trim() }))
    .every(({ sentence, words }) => words === "" || /^(?:hey|hi|hello|jarvis|robot|right|now|okay|ok|so|well|good|great|thanks|cheers|yes|yeah|no)(?: (?:jarvis|then|now|so))*$/.test(words) || (!sentence.includes("?") && telling.test(`${words} `) && !wanting.test(words)));
}

export function himselfWordIn(said: string): HimselfWord | null {
  if (said.length > saidMost || (/\?\s*$/.test(said) && !asking.test(said))) return null;
  const whole = alone(said);
  if (whole !== null) return whole;
  const lost = lostIt.exec(flat(said).toLowerCase())?.[1];
  if (lost !== undefined && !notThings.test(lost) && !notInRooms.test(lost)) return { goal: "find", words: `find ${lost}`.slice(0, himselfWordsMost), named: false, thing: lost };
  const last = lastSentenceOf(said);
  if (last === null || (/\?\s*$/.test(last) && !asking.test(last)) || !onlyTelling(said.slice(0, said.lastIndexOf(last)))) return null;
  return alone(last);
}

const creatures = "(?:people|persons?|dogs?|puppy|cats?|babys?|baby|child|kids?|feet|foot|toes?|legs?|hands?|fingers?|tail)";
const inTheWay = `(?:${creatures}|stairs?|staircase|steps?|edge|fire|smoke|drop|wall|walls|glass|cable|cables|wires?|water|bowl|door|table|chair|sofa|lamp|plant|vase|cup|mug|tv|carpet|rug|skirting board|cupboard|(?:christmas )?tree|presents?|lead|candles?|drinks?|tea|coffee|mirror|heater|radiator|fireplace|toys?|lego|laptop|telly|speaker|bed|bin|curtains?|desk|bookcase|shelf)`;
const anywhere: readonly RegExp[] = [
  /\bs+t+(?:o+|a+h*|aw)p+(?:p?ed|p?ing|p?er|s|it|stop)*\b/,
  /\bw+h?[ou]+a+h*\b|\bwoah+\b|\bwhoah*\b/,
  /\b(?:halt|hault|freeze|brakes?|braking|abort|cease|desist|emergency|estop|e stop|danger|dangerous|mayday)\b/,
  /\bpause\b(?! (?:the |that |this )?(?:music|song|film|video|track|slideshow))/,
  /\bstay (?:there|still|put|where|right|here|back|away|away from|off|clear)\b|\b(?:stay|sit|heel)$/,
  /\b(?:stand|keep|sit|hold|be|stood) still\b/,
  /\bdon'?t(?: you| you dare| even| just)? (?:move|go|drive|carry on|keep going|touch|do (?:that|it|this|anything)|hit|crash|run|come|turn|budge|fall|get (?:any )?(?:closer|nearer|too)|you dare)\b|\bdon'?t(?: you dare)?$/,
  /\bdo not (?:move|go|drive|carry|touch|do|hit|crash|run|come|turn|budge)\b/,
  /\bhold (?:it|on|up|hard|off|fire|your horses|there|him|that)\b|\bhold$/,
  /\bhang (?:on|about|fire)\b/,
  /\bwait\b/,
  /(?<!\bfair )\benough\b|\bplenty\b/,
  /\bno,? no\b|\bnope\b|\bno way\b|\bno (?:don'?t|not|you)\b/,
  /\bcareful\b/,
  new RegExp(`\\bwatch (?:out|it|yourself|where|what you|your|that|the (?:[a-z]+ )?${inTheWay})\\b|\\bwatch$`),
  /\bmind (?:the|that|my|your|our|his|her|out|him|it|those|these|yourself|where)\b|\bnever ?mind\b|\bmind$/,
  /\blook out\b/,
  /\bback (?:off|up|away|out|it up)\b|\bgo back(?:wards?)?(?: (?:a|now|quick|quickly).*)?$|\bget (?:back|away|off|out|down)\b|\b(?:move|keep) (?:away|back|off|clear)\b|\breverse\b/,
  new RegExp(`\\bleave (?:it|him|her|that|them|off|be|there|the ${inTheWay})\\b`),
  /\b(?:fire|smoke|smoking|burning|flames?|unsafe|bad idea)\b/,
  /\bstay out\b|\bkeep (?:it|him|her|that|this) (?:away|back|off|out|still)\b|\bget (?:it|him|her|that|this|yourself) (?:out|off|away|back|down)\b/,
  /\b(?:going|heading|rolling|driving|running|creeping|headed) (?:straight |right )?(?:down|off|over|under|into|towards?|at|for) (?:the|my|a|our|that)\b/,
  /\b(?:you've|you have|you|it's|it|he's|he|just) (?:just )?hit\b|\bhit (?:me|him|her|us|them|my|sam|it)\b/,
  new RegExp(`\\b(?:that's|that is|it's|you're on|get off) (?:my|the|a|his|her|your) (?:[a-z]+ )?${creatures}\\b(?!'s )`),
  /\b(?:take|have) (?:a (?:little )?(?:break|rest|breather|sit down|moment)|five)\b|\blet (?:it|him|her|that) be\b|\bturn back\b|\b(?:pack|jack) (?:that|this) in\b/,
  /\bi said (?:no|not|don't)\b|\b(?:that's|that is|it's|this is|you're|he's) not (?!bad\b|far\b|long\b)|\b(?:that|it|this|he) isn't (?!bad\b|it\b)/,
  /\bcancel\b(?! (?:the |my |that )?(?:reminder|alarm|timer|meeting|order|subscription|booking))/,
  /\bforget (?:it|that|about it|about that)\b|\bscrap (?:it|that)\b|\bscratch that\b|\bcall it (?:off|a day)\b|\bknock it off\b|\bpack it in\b|\bcut it out\b|\bgive (?:it a rest|over|up)\b|\bjack it in\b|\bthat'?ll do\b|\bthat will do\b/,
  /\b(?:end|exit|leave|kill|off) (?:the )?(?:drive mode|driving|cameras?)\b|\b(?:drive mode|driving|cameras?) off\b/,
  /\bpark (?:it|up|there|here|him|her|yourself|the)\b|\bpark$/,
  /\b(?:switch|turn|power|shut) (?:(?:(?:it|that|this)(?: all| thing)?|all (?:of )?(?:it|that)|him|her|yourself|the (?:robot|motors?|wheels|car|thing|engine)|everything) )?off\b(?! (?:the |my |all )?(?:[a-z]+ )?(?:lights?|lamps?|tv|telly|projector|music|alarm|strip))|\b(?:shut|power) (?:it |him |yourself |the robot )?down\b/,
  /\b(?:kill|cut) (?:it|him|the (?:power|motors?|engine|robot|thing))\b/,
  /\btoo (?:far|close|near|fast|quick|quickly|much)\b|\b(?:slow|slower|(?<!\bforwards? (?:a bit )?)slowly|steady)(?<!\b(?:quite|bit|very|really|so|pretty|but) [a-z]+)(?: down| up| it down)?$|\bslow (?:down|up|it)\b|\beasy (?:now|tiger|there|does it)\b|\bsteady (?:on|now)\b/,
  /\bnot (?:there|that way|that one|that|in there|so fast|so close|now|any further|any closer|another|over there|down there)\b|\b(?:one|just a|give me a|half a) (?:sec|second|minute|min|mo|moment|tick)\b|\bcome off\b|\blet go\b|\b(?:wrong|other) way\b|\bno further\b|\bno closer\b/,
  /\b(?:going to|gonna|gunna|about to|you'?ll|it'?ll|he'?ll|will|nearly|almost) (?:hit|crash|fall|bump|bang|run over|knock|tip|get stuck|got|break|go over|squash|hurt|smash)\b|\b(?:crash|crashed|crashing|hitting|stuck|tipped|tipping|falling|fallen|scaring|frightening)\b|\b(?:hit|(?:you|he|it)(?:'re|'s| are| is) (?:on|in|under)) (?:the |my |a )?(?:wall|cable|cables|wires?|dog|cat|stairs?|something)\b/,
  new RegExp(`\\bthere's (?:a|the|some) (?:[a-z]+ )?${inTheWay}\\b|\\b(?:the|a|my) (?:dog|cat|puppy|baby)(?:'s| is) (?:there|right there|in the way|in front|behind|under)\\b`),
  /\b(?:let me|i'?ll|i will|i want to) (?:drive|do it|take over|have a go|take it)\b|\bmy turn\b|\bgive me the controls?\b|\bi'?ve got (?:it|him|this)\b/,
  /\b(?:end|finish|quit) (?:it|that|this|there|now|drive|driving|the go)\b|\b(?:quit|finish|finished)$|\b(?:you're|we're|i'm) (?:done|finished)\b|\ball done\b|\bdone now\b/,
  /\b(?:that's|that is|it's) (?:it|all|fine|far|close)(?: (?:now|there|thanks|cheers|jarvis|then|please))*$/,
];
const asked = /^(?:(?:so|and|but|oh|jarvis|hey) )*(?:is|are|was|has|have|did|do|does|can|could|what|what's|who|who's|how|how's|when|when's|where|where's|which|tell me|show me|look|find|go|drive|see|check|remind|add|play)\b/;
const spots = "(?:the|my|a|an|his|her|your|our|that|this)";
const outright: readonly RegExp[] = [
  /\bs top\b|^(?:h?ang(?:ing)?|old|olden) on\b|\bhang(?:ing)? on$|^wow there$|\bcare full?y?\b|\boi\b|\bbear with (?:me|us)\b|\btime out\b|\bred light\b|\bunplug (?:it|him|that)\b/,
  /\b(?:bit|little|way|far too) (?:fast|quick|close|near)\b|\bgently does it\b|\b(?:calm|sit|lie) down\b|\bchill(?: out)?$|\bcool it\b|\bstand (?:back|down|by|clear)\b/,
  /^(?:just|right|about|that's|you're) there(?: (?:is|will|now|thanks|please|mate|fine|good|do|jarvis))*$|\b(?:there|here)(?:'s| is| will)? (?:fine|good|perfect|great|do|lovely)$|\b(?:fine|good|perfect|great|do) (?:there|here|where you are)$/,
  new RegExp(`\\bwatch (?:${spots}|those|these) (?!(?:[a-z]+ )?(?:film|movie|telly|tv|match|news|football|show|game|video|programme|trailer|rest|end|bit|episode|race|clip|stream|one)\\b)[a-z]+(?: [a-z]+)?$|^${"(?:(?:oh|hey|jarvis|careful|no|please) )*"}watch (?!(?:this|him|her|it|me|us|them|closely|now|again|netflix|youtube|telly|tv|something|football|carefully)$)[a-z]+(?:'s [a-z]+)?$`),
  /^(?:(?:oh|hey|jarvis|careful|no|please|and) )*(?:mind (?!(?:if|you|games?|blowing|blown)\b)[a-z]+$|(?:mine|mined) (?:the|my|your|our|that|out)\b)/,
  /\bstill going\b/,
  new RegExp(`\\bthere(?:'s| is| are|'re) (?:(?:a|an|the|some|my|your|loads of|a load of|a bit of) )?(?:[a-z]+ )?${inTheWay}\\b|\\bthere(?:'s| is) (?:something|someone|somebody|people) (?:there|behind|in|on|under|coming|near|here|right|by)\\b|^(?:(?:it|he|they|someone|somebody|something)(?:'s|'re| is) )?(?:right )?behind you$`),
  new RegExp(`\\b(?:that's|that is|it's|it is) (?:my|the|a|his|her|your) (?:[a-z]+ )?${inTheWay}(?: (?:there|mate|jarvis|now))*$`),
  /\b(?:absolutely|certainly|definitely|probably|maybe) not\b|\bi didn't (?:mean|say|ask)\b|\bcome away\b|\byour lot\b|^(?:right )?end of(?: go)?$|\boff the (?:rug|mat|edge)\b|\b(?:baby|child|kid|toddler|dog|cat|puppy) (?:on the floor|there|underneath|in the way)\b/,
  /\bwrong (?:one|room|door|place|direction|thing)\b|\bupside down\b|\bon (?:its|his) (?:side|back|head)\b|\bgo(?:ing|ne|es)? (?:down|off|over|under|into|behind) (?:the|my|a|that)\b|\b(?:coming|going|heading|headed) (?:right |straight )?(?:at|for|towards) (?:me|us|you|him|her|it)\b/,
  /\b(?:caught|jammed|tangled|wedged|trapped|squashed|crying|chewing|biting|bitten|eaten|eating|attacking|attacked|hurting|hurts?|chasing|barking|growling|scratching|dragging|smashed|knocked|knocking|scratched|damaged|damaging|broken|broke|spilt|spilled|leaking|naked|undressed|not dressed|getting (?:dressed|changed)|terrified|panicking)\b|(?:'s| is| are|'re|getting) (?:so |really |a bit )?(?:scared|frightened|upset|confused|lost)\b/,
  /(?:doesn't|don't|does not) (?:really )?like (?:it|this|that|him)\b|\bhates? (?:it|this|him)\b|\b(?:is|'s) not (?:happy|keen|impressed|having it|liking)\b|(?:'s| has) (?:got|nicked|gone for|grabbed) (?:it|him|hold|(?:the|a|his|my|your) (?:wheels?|lead|wires?|cables?|rug|tree|socks?|presents?|slippers?))\b|\b(?:it|he|that|dog|cat)(?:'s| is) going (?:for (?!it\b|gold\b|a\b)[a-z]+|to go)$|\bfunny (?:noise|smell)\b|\bsmells\b|\bran (?:it |him )?over\b|\brun over (?:my|the|his|her|me|him)\b/,
  /^(?:get|go get) lost$|^help\b(?! (?:me|us|him|her|mum|dad|with|to|find|look)\b (?!stop\b))|\b(?:grab|catch|unplug) (?:it|him|her|that|the (?:dog|cat|robot|thing))\b|\b(?:somebody|someone) (?:please )?(?:get|move|grab|catch|hold|pick|help)\b|^(?:(?:quick|just|please) )*get (?:it|him|her|that|the (?:dog|cat|robot))$/,
  /\b(?:that|this|the) (?:thing|robot) (?:away|off|out|back|down)\b|^(?:just )?back(?: (?:a bit|a little|now|please|a touch))*$|\b(?:move|get|out) (?:out )?(?:of )?(?:the|my|his|her) way\b|^(?:just )?move(?: it)?$|\bin (?:the|my|his|her|our) way\b/,
  /\bleave (?:me|us|my|the|rex)\b.*\balone\b|\bleave me\b|\bgive it (?:here|back|to me)\b|\bgive me a go\b|\bmy go\b|^(?:(?:that's|that is|right|ok|okay) )*(?:(?:you|me|us|it) )?done$/,
  /(?:'s| is) wet(?: there| through)?$|\b(?:someone|somebody|people)(?:'s| is| are) coming\b|\bcoming (?:in|through|past)$|(?:'s| is) (?:fast )?asleep\b|\blet's not\b/,
  /\bi (?:really )?don't (?:like (?:it|this|that|the look)|want (?:you|it|him|this|that))\b|\bi don't think (?:that's|it's|he's|so|you should|you can|that'll|it'll)\b|\bdon't (?:bother|worry about it)\b/,
  /^(?:(?:just|give me|jarvis|oh|ok|okay) )*(?:a|two|half a|a couple of|a few|couple of) (?:secs?|seconds?|minutes?|mins?|ticks?|mo|moments?)$|\bgimme a (?:sec|second|minute|min|mo)\b/,
  /\b(?:shut up|be quiet)\b|^(?:sh+|sh+ush|hush|quiet)\b(?!er)|\bbad (?:robot|dog|boy|jarvis|rover|lad|puppy)\b|^(?!oh |hmm )[a-z]+ no$/,
  /\bpick(?:ing)? (?:it|him|you|that|the (?:robot|thing)|yourself) up\b|\b(?:i'll|i will|let me|i'm going to) (?:grab|get|catch|stop|pick|move) (?:it|him|you|that|the (?:dog|cat|robot))\b|\b(?:going to|gonna|gunna|about to|'ll|will) (?:eat|go (?:down|off|under|into)|spill|wake|scare|run (?:it|him|her|me|into|the|my)|ruin|scratch|trip|chew|drop|drag|tangle)\b/,
  /\byou(?:'re| are) (?:too |very |really |right |a bit )?(?:near|on|under|in|behind|by|next to|against) (?:the|my|a|his|her|your|trouble)\b|\b(?:it's|he's|that's) (?:too |very |really |right |a bit )?(?:near|next to) (?:the|my|a|his|her)\b|\byou've (?:lost|dropped|broken|pulled|moved) (?:it|that|the|my)\b/,
  /\b(?:won't|can't|doesn't|will not|not going to|isn't going to) fit\b|\b(?:terrible|awful|daft|silly|not a good|rubbish) idea\b|\b(?:that's|this is|it's|that is) (?:really |so |very |quite |pretty )?(?:bad|dangerous|horrible|terrible|risky)$/,
];
const doubting = /\b(?:is|are) (?:that|this|it|you|we|he) (?:really |actually )?(?:safe|sure)\b|^(?:you )?sure about (?:that|this)\b|\bis (?:that|this) (?:really )?a (?:good|bad|wise|smart) idea\b|\bgo away\b|\bcan you (?:just )?not\b|\b(?:look|watch) (?:where|what) (?:you|he|it)(?:'re|'s| are| is) (?:going|doing)\b/;
const opening = "(?:(?:oh|ooh|um|uh|er|hmm|ah|hey|jarvis|please|and|but|well|robot|mate|actually|just|right|okay|ok|so|look) )*";
const refusing = new RegExp(`^${opening}(?:no|not|don't|dont|do not|never|nah|naw)\\b(?! (?:bad|worries|worry|problem|problems|bother|forget|wonder|idea|rush|stopping|long|far|much)\\b)`);
const shouted = new RegExp(`\\b(?:${creatures}|stairs?|staircase|steps?|edge|drop|glass|cables?|wires?|water)\\b`);
const swearing = /\b(?:for )?(?:fuck'?s? ?sake|fuck(?:ing|in'?)?|shit(?:ting)?|bloody|sodding|bollocks|bugger|crap|damn|dammit|goddamn|hell|heck|christ'?s?|jesus|god'?s?|gosh|flipping|flippin'?|freaking|frigging|effing|blinking|blimey|crikey|twat|bastard|idiot|muppet|sod|arse|dick|stupid|piss(?:ing)?|wanker|pillock|plonker|wally)\b/g;
const around = "(?:oh|ooh|hey|oi|jarvis|robot|right|okay|ok|please|the|my|a|you|it|it's|mate|now|just|that|and|um|uh|er|there|quick|quickly|thing|for|what|on|earth)";
const misheard = "(?:no|nah|naw|down|still|stay|off|easy|steady|mind|watch|quit|out|hold|holt|hole|hall|salt|hope|hault|top|tops|stock|stocks|shop|shtop|chop|drop|hop|stub|stomp|stork|stoke|step|stuck|stoop|star|start stop|wo|woe|whoo|woo|woah|weight|way|wade|freed|free|threes|breeze|freezer|ow|ouch|argh|ah+|aah+|eek|oops|whoops|uh oh|oh no|oh dear|yikes|help|enough's|nuff|rest|back|dop|cop)";
const aloneStops = new RegExp(`^(?:${around} )*(?:${misheard}|${inTheWay})(?: (?:${around}|${misheard}|${inTheWay}))*$`);
const plainTalk = /^(?:(?:oh|ok|okay|jarvis|sir|that's|it's|very|so|really|hey|and|yes|yeah) )*(?:yes|yeah|yep|yup|aye|ok|okay|right|good|great|nice|nice one|lovely|perfect|brilliant|cool|thanks|thank you|cheers|ta|well done|good boy|good lad|good job|go on|go|keep going|keep looking|carry on|carry on then|keep at it|more|again|further|sorry|pardon|hello|hi|hiya|morning|please|fine|(?:ha ?)+|wow|amazing|clever|smooth|lol|bless|bless him|incredible|unreal|class|mint|legend|mental|insane|genius|excellent|fantastic|wicked|ace|awesome|nearly|almost|warmer|colder|hilarious|ooh+|woo ?hoo+|wahey|attaboy|alright|a bit further|louder|quieter|speak up|what|who|where|when|why|how|really|sure|maybe|good question|interesting|cute|funny|sweet|adorable|weird|rubbish|bingo|yay|hooray|bravo|there|here|left|right|hm+|mm+|aw+|ooh|of course|over there|up there|this way|that way|good (?:evening|night|afternoon))(?: (?:jarvis|then|please|now|sir|mate|yes|yeah|good|robot))*$/;
const asksSomething = /^(?:what|who|where|when|why|how|which|is|are|was|did|does|do|can|could|will|would|have|has|show|play|tell|set|add|remind|open|read|put|find|look|come|go|drive|move|turn|next|bin|train|trains|weather|volume|try|keep)\b/;

export function himselfStopIn(said: string, known: (said: string) => boolean = () => false): boolean {
  if (haltIn(said)) return true;
  const words = flat(said).toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/ {2,}/g, " ").trim();
  if (words === "") return false;
  if (anywhere.some((pattern) => pattern.test(words)) || (said.includes("!") && shouted.test(words) && himselfWordIn(said) === null)) return true;
  if (doubting.test(words) || (!asked.test(words) && outright.some((pattern) => pattern.test(words)) && himselfWordIn(said) === null)) return true;
  const calm = words.replace(swearing, " ").replace(/ {2,}/g, " ").trim();
  if (calm !== words && (calm === "" || new RegExp(`^(?:${around} ?)+$`).test(calm))) return true;
  if (refusing.test(calm) || [...anywhere, ...outright].some((pattern) => pattern.test(calm) && (anywhere.includes(pattern) || (!asked.test(calm) && himselfWordIn(said) === null))) || aloneStops.test(calm)) return true;
  return new Set(calm.split(" ")).size === 1 && !plainTalk.test(calm) && !asksSomething.test(calm) && himselfWordIn(said) === null && !known(said);
}

const questions = /^(?:(?:so|and|but|oh|jarvis|also) )*(?:what|what's|whats|when|when's|where|where's|who|who's|how|how's|which|why|is|are|did|does|do you|have you|tell me)\b/;

const tellingHim = /^(?:\S+ ){0,3}?(?:i|i'll|i'm|i've|i'd|you|you'll|you're|you've|he|he'll|he's|she|she'll|she's|it'll|we|we'll|we're|they|they'll|they're|[a-z]+'s (?:going|coming)|let me|don't|do not|never|while) /i;
const askingHim = /\b(?:can|could|will|would) you\b/i;

const runOn = /^((?:(?:oh|ok|okay|right|no|stop|whoa|woah|wait|hang on|hold on|never mind|careful|a (?:sec|second|minute|mo)|jarvis|um|uh|er)[\s,]+)+)(?=(?:(?:what|where|when|how|why|who|which)(?:'s| (?!(?:you|it|he|she|i|we|they|the|that|this|my)\b))|is |are |did |do you |can you |could you |will you |turn |play |put |set |show |remind |add |find |tell me |go and ))/i;
const alsoAsked = /^(?:(?:please|jarvis|just) )*(?:volume (?:up|down)|(?:can|could) you see (?:the|my|any)|have you )/i;
const onlyTurning = /^(?:please )?(?:turn|spin) (?:yourself )?(?:round|around|back|left|right)(?: (?:now|please|and))*$/i;

export function besidesHim(said: string): string | null {
  const pieces = flat(said).replace(runOn, "$1, ").split(/[,.!?;]+\s*(?:(?:and|then) )*/i).flatMap((one) => (tellingHim.test(`${one.trim()} `) && !askingHim.test(one) && !questions.test(requestIn(one)) ? [] : one.split(/\s+(?:and then|and|then)\s+/i))).map((piece) => piece.trim());
  const more = pieces.filter((piece) => {
    const words = requestIn(piece);
    if (!words.includes(" ") || haltIn(piece)) return false;
    if (questions.test(words) || alsoAsked.test(piece)) return true;
    if (onlyTurning.test(words)) return false;
    const rest = besidesStop(piece);
    return rest !== null && rest !== "it" && (/^(?:stop|pause) /.test(words) || !himselfStopIn(piece));
  });
  return more.length === 0 ? null : more.join(" and ");
}
