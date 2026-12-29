const list = (words: string): ReadonlySet<string> => new Set(words.split(/\s+/).filter((word) => word !== ""));

const swaps: ReadonlyMap<string, string> = new Map(
  Object.entries({
    whats: "what is", wots: "what is", whos: "who is", wheres: "where is", whens: "when is", hows: "how is", lets: "let us", im: "i am", ive: "i have", youre: "you are", thats: "that is", dont: "do not", cant: "can not", wont: "will not", didnt: "did not", isnt: "is not",
    "let's": "let us", "i'm": "i am", "can't": "can not", "won't": "will not", "ain't": "have not", "shan't": "will not", cannot: "can not", cos: "because", cuz: "because", "'cause": "because",
    gonna: "going to", gunna: "going to", wanna: "want to", gotta: "got to", gimme: "give me", lemme: "let me", "d'you": "do you", "d'ya": "do you", "how'd": "how do", dunno: "do not know", "c'mon": "come on",
    owt: "anything", nowt: "nothing", summat: "something", summit: "something", nah: "no", naw: "no", nope: "no", yeah: "yes", yep: "yes", yup: "yes", yea: "yes", aye: "yes", ya: "you", ye: "you", u: "you", em: "them", "'em": "them", til: "until", till: "until", "'til": "until", tv: "tv", telly: "tv", tele: "tv", television: "tv", tellys: "tv", fone: "phone", mobile: "phone", ok: "okay",
    thirds: "third", o: "o", aint: "have not", reckon: "think", percentage: "percent", pct: "percent", mins: "minutes", min: "minute", hrs: "hours", hr: "hour", secs: "seconds", tomorow: "tomorrow", color: "colour", goodnight: "good night", evenin: "evening", mornin: "morning",
  }),
);

const misspelt: ReadonlyMap<string, string> = new Map(
  Object.entries({
    sommat: "something", summut: "something", somethink: "something", anythink: "anything", nuffin: "nothing",
    projecter: "projector", codeing: "coding", modle: "model", modles: "models", spacestation: "space station", orf: "off", lite: "light", lites: "lights", gameing: "gaming", gamin: "gaming", codin: "coding", wevver: "weather", wether: "weather", calender: "calendar", wiv: "with", fink: "think", fing: "thing", somefing: "something", anyfing: "anything", nuffink: "nothing", favorite: "favourite", favorites: "favourites", ang: "hang", "'ang": "hang", "'ave": "have", "'ere": "here", "'ow": "how", theres: "there is", heres: "here is", hes: "he is", shes: "she is", theyre: "they are", weve: "we have", youve: "you have", theyve: "they have", youll: "you will", itll: "it will", outta: "out of", hafta: "have to", tryna: "trying to", oughta: "ought to", whatcha: "what do you", "what'd": "what did", "why'd": "why did", "where'd": "where did", canya: "can you", couldya: "could you", wouldya: "would you",
  }),
);

const endings: readonly [RegExp, string][] = [
  [/^(.+)n't$/, "$1 not"],
  [/^([a-z]{2,})in'$/, "$1ing"],
  [/^(i|you|we|they|should|could|would|must|might|what|where|who|how|why)'ve$/, "$1 have"],
  [/^(i|you|we|they|he|she|it|that|who)'ll$/, "$1 will"],
  [/^(i|you|we|they|he|she)'d$/, "$1 would"],
  [/^(you|we|they)'re$/, "$1 are"],
  [/^(what|who|where|when|how|it|that|there|here|he|she|which|why)'s$/, "$1 is"],
  [/^(.+)'s$/, "$1"],
  [/^(.+s)'$/, "$1"],
];

const casual: ReadonlyMap<string, string> = new Map([
  ..."stick bung whack pop sling shove lob slap bang throw fling plonk shoot".split(" ").map((word) => [word, "put"] as const),
  ..."flick flip knock power click whip switch".split(" ").map((word) => [word, "turn"] as const),
  ..."sticking bunging whacking popping putting throwing".split(" ").map((word) => [word, "put"] as const),
  ..."flicking flipping knocking switching turning powering shutting".split(" ").map((word) => [word, "turn"] as const),
  ..."seeing:see having:have showing:show opening:open closing:close pausing:pause stopping:stop skipping:skip playing:play getting:get bringing:bring pulling:pull giving:give reading:read telling:tell saying:say setting:set making:make dimming:dim resuming:resume restarting:restart ringing:ringing starting:start ending:end keeping:keep leaving:leave taking:take checking:check speaking:speak talking:talk".split(" ").map((pair) => pair.split(":") as [string, string]),
]);
const doneForHim: ReadonlyMap<string, string> = new Map("turned:turn switched:turn paused:pause stopped:stop kept:keep closed:close opened:open dimmed:dim skipped:skip resumed:resume muted:mute popped:put stuck:put".split(" ").map((pair) => pair.split(":") as [string, string]));

const hesitation = list("um umm umms uhm erm er err uh uhh hmm hm mm mmm ah ahh eh basically literally actually honestly obviously maybe perhaps probably possibly kindly simply quickly");
const rude = list("bloody blooming bleeding damn damned sodding flipping flippin freaking frigging stupid crappy ruddy goddamn effing blummin blinking hell heck blimey crikey christ jesus gosh god oi ugh ooh cor flippinheck");
const politeWords = list("please pls plz ta cheers thanks thankyou mate pal buddy matey fella chief boss sir dude bruv");
export const names = list("jarvis jarvis's jarvises jarves jervis javis travis davis marvis charvis harvis jarvice jarvus jarvas jarviss jarv garvis gervis service services");
const misnamed = new Set(["jarvice", "jarvus", "jarvas", "jarviss", "jarv", "garvis", "gervis"]);
const politePhrases: readonly RegExp[] = [
  / (?:thank you(?: very much| so much)?|many thanks|if you (?:do not|would not) mind|if you (?:could|can|would|will|like|please|want)|if (?:that is|it is) (?:okay|alright|all right|possible)|when you (?:get|have|have got) (?:a|the) (?:sec|second|minute|moment|chance)|when you are ready|if you get a chance|if you are not(?: too| that)? busy|love(?= $)|would you be so kind as to|be so kind as to|do (?:me|us) a (?:favour|solid)(?: and)?|be a (?:love|dear|star|good lad|pal|legend|darling)(?: and)?|(?:is there )?any chance (?:that )?(?:of|you could|you can|we could|we can|i could|i can)|(?:is there )?any chance|is it possible to|are you able to|you know what|(?<!what |all )you know|sort of|kind of|as it were|right now|straight away|right away|this minute|this instant|once and for all|for crying out loud|for god sake|for goodness sake|for heaven sake|what the hell|the hell|on earth|by the way|while (?:you are|i am|we are) at it|let us say|come on|go on(?= [a-z])|hurry up|get a move on|get on with it|bless you|will you(?: please)?(?= $)|would you(?= $)|could you(?= $)|can you(?= $)|though(?= $)|innit(?= $)|(?:i (?:want|need|would like)|i wanna) to know(?= (?:what|where|which|how)\b)|do you know(?= (?:what|where|which)\b)|let me know(?= (?:what|where|which|how)\b)|i think|i suppose|i guess|i reckon) /g,
];

export const nouns = /\b(?:lists?|pages?|lights?|lamps?|strips?|music|song|tv|projector|print|printer|hub|server|reminders?|quiz|walkthrough|walk through|favourites?|model|build|lesson|tab|camera|door|alarm|phone|weather|trains?|calendar|report|forecast|volume|note|email|slideshow|timer|film|page|wall|screen|led|wire|board|lockdown|routine|conversation)\b/;

export type Clause = { words: string; alone: boolean; raw: string; later: boolean };

const dangling = /(?:^|\s)(?:the|a|an|my|your|to|for|of|and|is|are|was|with|at|in|this|that's|it's|what's|can you|could you|will you|would you|get|put|turn|(?<!\bthe |\bthis )show|me|make|set|i|i'm|you|be|or|if|more|on the|(?:i'm|i am|it's|we're|you're|is|are|was|do|does|did) not(?: really| even)?(?: like)?|n't(?: really| even)?(?: like)?|really)$/i;

const units: Readonly<Record<string, number>> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const tens: Readonly<Record<string, number>> = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

const tensAt = new RegExp(`\\b(${Object.keys(tens).join("|")})(?:[ -](${Object.keys(units).slice(1, 10).join("|")}))?\\b`, "g");
const unitsAt = new RegExp(`\\b(${Object.keys(units).slice(2).join("|")})\\b`, "g");

const numbered = /one|two|three|four|five|six|seven|eight|nine|ten|eleven|twel|thirt|fift|twenty|fo(?:u)?rty|hundred|zero|quarter|12/;

export function numbersIn(words: string): string {
  if (!numbered.test(words)) return words;
  return words
    .replace(/\b(?:a|one) hundred\b/g, "100")
    .replace(/\b(?:three|3) quarters of an hour\b/g, "45 minutes")
    .replace(/\b(?:a )?quarter of an hour\b/g, "15 minutes")
    .replace(tensAt, (_, ten: string, one: string | undefined) => String(tens[ten] + (one === undefined ? 0 : units[one])))
    .replace(unitsAt, (_, one: string) => String(units[one]))
    .replace(/\bone(?= (?:percent|hours?|minutes?|seconds?|day|week|am|pm|o'clock|in the morning)\b)/g, "1")
    .replace(/\b(at|until|for|past|by|step|lesson|volume)( like| about)? one$/g, "$1$2 1")
    .replace(/\b(?:a )?quarter past\b/g, "quarter past")
    .replace(/\bone\b/g, "1")
    .replace(/\b12 (noon|midday|midnight)\b/g, "$1");
}

export function flat(said: string): string {
  return said
    .replace(/[\u2018\u2019\u02bc`]/g, "'")
    .replace(/[\u201c\u201d"]/g, " ")
    .replace(/[\u2013\u2014]/g, ", ")
    .replace(/\u2026|\.{2,}/g, ", ")
    .replace(/\bT\.V\.?/gi, "tv ")
    .replace(/\b([a-z])\.([a-z])\.(?:([a-z])\.?)?/gi, (_, one: string, two: string, three = "") => `${one}${two}${three} `)
    .replace(/\bl[ .]?e[ .]?d(s?)\b/gi, "led$1")
    .replace(/\b((?:turn|switch|put) (?:the|my) (?:[a-z]+ )?(?:light|lamp|strip|led))'s (on|off)\b/gi, "$1s $2")
    .replace(/(\d) ?%/g, "$1 percent")
    .replace(/\bper cent\b/gi, "percent")
    .replace(/\ba (?:tad|tadge|smidge|smidgen|smidgeon|(?:tiny|teeny|wee|tiny wee|little) bit)\b/gi, "a bit")
    .replace(/(\d)(?!(?:st|nd|rd|th)\b)([a-z])/gi, "$1 $2")
    .replace(/\b(do|did|does|is|are|was|were|had|wo|ca|would|should|could|have|has)nt\b/gi, "$1n't")
    .replace(/\s+/g, " ")
    .trim();
}

const twice = [4, 3, 2, 1].map((length) => new RegExp(` ((?:[^ ]+ ){${length}})(?:\\1)+`, "g"));

export function undoubled(words: string): string {
  const each = words.split(" ");
  if (new Set(each).size === each.length) return words.trim();
  let text = ` ${words} `;
  for (const again of twice) text = text.replace(again, " $1");
  return text.trim();
}

function swapped(word: string, asHeard: boolean): string {
  const whole = swaps.get(word) ?? (asHeard ? undefined : misspelt.get(word));
  if (whole !== undefined) return whole;
  if (!word.includes("'")) return word;
  for (const [pattern, to] of endings) if (pattern.test(word)) return word.replace(pattern, to);
  return word;
}

const noises = new Set([...hesitation, ...rude, ...politeWords]);
const drawnOut = /^(?:u+m+|u+h+|e+r+m*|a+h+|h+m+|m{2,})$/;
const noise = (word: string, asHeard: boolean): boolean => noises.has(word) || (!asHeard && drawnOut.test(word));

const things = "phones?|calendar|lights?|lamps?|strips?|leds?|emails?|favourites|music|songs?|trains?|dogs|robots?|lists?|shopping list|print list|build list|circuits?|builds?|models?|patches|backups|projector|telly|tv|network|hub|server|pages?|reminders?|printer|cameras?|shows|films?|games?";
const misheardWords: readonly [RegExp, string][] = [
  [/\b(turn|switch|flick|knock) of (?=(?:the|my|all|that|them|those|our|both)\b)(?!the (?:century|month|year|screw|tide|wheel)\b)/g, "$1 off "], [/\b((?:turn|switch|put) (?:the|my|them|those) (?:[a-z]+ )?)(light|lamp|strip|led)'?s? son$/g, "$1$2s on"], [/\b((?:turn|switch|put) (?:the|my) (?:[a-z]+ )?)like (on|off)$/g, "$1light $2"], [/\b(on|off|please) (?:pet|duck|hun|babe|flower|our kid|kidda)$/g, "$1"], [/\bquite mode\b/g, "quiet mode"], [/\b((?:be|go|keep) (?:a bit )?)quite$/g, "$1quiet"], [/\bgame in mode\b/g, "gaming mode"], [/\b(?:code in|cording) mode\b/g, "coding mode"], [/\bproject (?:her|er|tor)\b/g, "projector"],
  [/^((?:can you |could you |please )*)(?:paws|pores|pours) (?=(?:the |this |my |that )?(?:music|song|track|tune|slideshow|print)\b)/g, "$1pause "], [/\b(show me (?:the|my|this)) weak\b/g, "$1 week"], [/\bgood knight\b/g, "good night"], [/\btrain root\b/g, "train route"],
  [/\b(step|lesson) (?:to|too)$/g, "$1 2"], [/\b(step|lesson) (?:for|fore)$/g, "$1 4"], [/\b(step|lesson) won$/g, "$1 1"], [/\b(step|lesson) ate$/g, "$1 8"],
  [/\broad map\b/g, "roadmap"], [/\bback ups\b/g, "backups"], [/\bbread board(?=s?\b)/g, "breadboard"], [/\bun do(?= (?:that|it|this)\b)/g, "undo"], [/\b(the|my|that|this) a larm\b/g, "$1 alarm"], [/\bhole board\b/g, "whole board"], [/\b(it|that|this|them|everything) a part$/g, "$1 apart"],
  [/\b((?:show|see|open|get|bring|put|play|up in|next in) (?:(?:me|us|up) )?the) cue\b/g, "$1 queue"], [/\b(is|are) do$/g, "$1 due"], [/\b(until|till|til|before|when) (i|we) leaf\b/g, "$1 $2 leave"],
  [/\bits (?=(?:all|a|an|the|not|too|so|really|still|just|done|been|gone|got|going|on|off|fine|ready|finished|time)\b)/g, "it is "], [/\b(that|this) ones (?=(?:all|not|too|so|really|still|just|done|been|gone|fine|ready|finished|good|bad|rubbish|fiddly|wrong|broken|better|nice)\b)/g, "$1 one is "],
  [new RegExp(`\\b(find|found|ring|lost|on|off|to|from|in|with|check|open|is|are|turn|switch|pause|stop|and) me (?=(?:${things})\\b)`, "g"), "$1 my "], [new RegExp(`\\bthem (?=(?:[a-z]+ )?(?:${things.replace(/\?/g, "")})\\b)(?!(?:to|on|off|in|at|from|with|for|the|my|as|and|up|down|a) )`, "g"), "the "],
  [/\b(show|give|tell|read|walk|talk|teach|help|quiz|test|remind|bring|get|play|take) us(?! (?:all|both|lot|out)\b)\b/g, "$1 me"], [/\b(something|summat|summut|sommat|that|this|it) (sounds|looks|feels|smells|seems)( a bit)? off\b/g, "$1 $2$3 odd"], [/\b(?:there's |there is )?(?:nowt|nothing|naff all) (?:good |decent |else |much )?on (?:the )?(?:telly|tv)$/g, "there is nothing good"],
  [/(?<!\bnot )\bat the (?:minute|moment)\b/g, "now"],
];

const isAfter = /\b([a-z]{2,})'s (?=(?:a|an|the|on|in|at|off|out|up|down|here|there|gone|got|been|done|over|not|so|too|very|dead|really|still|just|rubbish|boring|fiddly|fiddley|crap|broken|loud|dark|bright|ready|asleep|about|already|wrong|good|bad|great|brilliant|better|alright|fine|[a-z]+ing|[a-z]+ed)\b)/g;

export function coreOf(text: string, asHeard = false): string {
  const words = text
    .toLowerCase()
    .replace(isAfter, (whole, word: string) => (/^(?:what|that|it|he|she|who|where|how|when|let|here|there|which|why|lights?|cameras?|trains?|lamps?|strips?|print|today|tomorrow|now|tonight)$/.test(word) ? whole : `${word} is `))
    .replace(/\b(for|in|half) an? our\b/g, "$1 an hour")
    .replace(/\bdid you here\b/g, "did you hear")
    .replace(/^.+$/, (whole) => asHeard ? whole : misheardWords.reduce((words, [pattern, to]) => words.replace(pattern, to), whole.replace(/[.,!?;: ]+$/, "")))
    .replace(/\bchuck (?=.* (?:on|up|in|onto|over)\b)/g, "put ")
    .replace(/[^a-z0-9' ]+/g, " ")
    .split(" ")
    .filter((word) => word !== "" && !noise(word, asHeard))
    .map((word) => swapped(word, asHeard))
    .join(" ");
  let core = ` ${undoubled(numbersIn(words))} `;
  for (const pattern of politePhrases) core = core.replace(pattern, " ").replace(pattern, " ");
  core = core.replace(/ (can you|could you|can we|will you) yes(?= )/g, " $1").replace(/ (?:2 nd|2nd)(?= )/g, " second").replace(/ (?:3 rd|3rd)(?= )/g, " third").replace(/ (?:4 th|4th)(?= )/g, " fourth").replace(/ i (?:would|could|should) (?:really |quite )?(?:like|love|fancy|appreciate)(?= )/g, " i want").replace(/ we (?:would|could) (?:like|love|fancy)(?= )/g, " we want").replace(/ (?:do|would) you (?:mind|fancy|want to|like to)(?= )/g, " can you").replace(/ (can you|could you|you|me|and|so|to|the|is|it|sat|just|for) like(?= )/g, " $1");
  return core.replace(/ {2,}/g, " ").trim();
}

export function plainVerbs(core: string): string {
  const wanted = /\b(?:want|need|get|have|like)\b/.test(core);
  return core
    .replace(/^knock (.+) on the head$/, "stop $1")
    .split(" ")
    .map((word, at, all) => {
      if (word === "knock" && all[at + 1] === "it") return word;
      const base = casual.get(word) ?? (wanted ? doneForHim.get(word) : undefined);
      return base ?? word;
    })
    .join(" ")
    .replace(/^((?:(?:can|could|would|will|may) (?:i|we|you) |(?:i|we) (?:want|need|have got|got) (?:to )?|let (?:me|us) )?)(?:(?:have|take|get) (?:a )?(?:(?:quick|proper|good) )?(?:look|peek|gander|squint) (?:at|through)|see|view|look at|a (?:quick )?look at) (?=.)/, (whole: string, lead: string) => (lead === "" && !/^(?:have|take|get|see|view|look|a )/.test(whole) ? whole : "show me "))
    .replace(/\b(bedroom|spare room) 1\b/g, "$1 tv")
    .replace(/^((?:(?:now|and|then|right|so) )*)show (?:him|her|them(?: all)?|everyone|everybody|us all) (?!what (?:you|i)\b|how (?:good|clever))(?=.)/, "$1show me ")
    .replace(/\b(?:kill|cut|lose|douse) (?=(?:(?:the|my|all|that|those|this|these) )*[a-z ]*(?:light|lamp|strip|tv|projector|music|song|alarm|slideshow|camera|led))/, "turn off ")
    .replace(/\btv (on|off|up)(?: over)? in (?:the )?(bedroom|spare room|living room|lounge|kitchen|front room)\b/, "$2 tv $1")
    .replace(/\b(?:fire|power|start) up\b(?=.*\b(?:projector|tv)\b)/, "turn on")
    .replace(/\bpower (.+) down\b/, "turn $1 off")
    .replace(/\b(?:fire|power|start) (.*(?:projector|tv)) up\b/, "turn $1 on")
    .replace(/\bshut (?=.+ (?:off|down)\b|off\b|down\b)/g, "turn ");
}

export function withoutNames(core: string, asHeard = false): string {
  const his = (word: string): boolean => names.has(word) && !(asHeard && misnamed.has(word));
  const words = core.replace(/^(?:(?:and|so|yes|no) )*i said (?=[a-z]+ )/, "").split(" ");
  while (words.length > 1 && (his(words[0]) || /^(?:hey|hi|hello|oi|okay|oy)$/.test(words[0]) || (words[0] === "this" && his(words[1])))) words.shift();
  while (words.length > 1 && his(words[words.length - 1])) words.pop();
  return words.filter((word) => word !== "jarvis").join(" ");
}

const correcting = /^(?:no|sorry|wait|hang on|hold on|no wait|no sorry|sorry no|wait no|oh no|no no|i mean|no i mean|scrap that|no scrap that|forget that|or rather|make that|no make that|i meant|no i meant|sorry i meant|sorry i mean|not that|no not that|rather|actually|actually no|no actually)$/;
const correctingInside = / (no wait|wait no|no sorry|sorry no|scrap that|no scrap that|sorry i mean|sorry i meant|no i meant|no i mean|i mean|or rather|no make that|hang on|no hang on|no) (?=[a-z0-9])/;

const starts = /^(?:show|put|turn|switch|stick|open|play|stop|pause|close|get|set|can|could|let)\b/i;
const finished = /\b(?:is|are|was|it's|that's|what's|on|in|at|with|for)$/i;
const trailing = /(?:[\s,]+(?:like|um+|er+m?|uh+|you know))+$/i;

const calledHim = /(?<!\b(?:tell|ask|asked|told|with|for|to|from|and|or|is|are|was|about|call|text|email|ring|of|by|at|like|said|says|called|that|the|my|if|when|hey|hi|hello)) (?:jarvis|jervis|travis) (?=(?:i|i'm|i've|i'll|it's|its|we|we're|we've|there's|see you|you're|my|this one's|that's)\b)/gi;

export type Split = { clauses: Clause[]; question: boolean };

const splitsKept = new Map<string, Split>();
const splitsMost = 32;

export function clausesOf(said: string, asHeard = false): Split {
  const key = `${asHeard ? "1" : "0"}${said}`;
  const held = splitsKept.get(key) ?? splitOf(said, asHeard);
  if (splitsKept.size >= splitsMost) splitsKept.clear();
  splitsKept.set(key, held);
  return { question: held.question, clauses: held.clauses.map((one) => ({ ...one })) };
}

function splitOf(said: string, asHeard: boolean): Split {
  const named = flat(said).replace(/\b(show|Show) (?!Me\b)[A-Z][a-z]+ (?=(?:the|my|what(?! you\b| you're\b)|how|your|our) )/, "$1 me ");
  const text = asHeard ? named : named.replace(calledHim, ", ").replace(/\b(it|that) (?=\1(?:'s| is| was)\b)/gi, "$1, ");
  const clauses: Clause[] = [];
  for (const piece of text.split(/[.?!;:,]+(?=\s|$)|\s-\s|\s+so (?=(?:can|could|will|would) (?:you|we)\b|let's\b|let us\b|just\b|(?:turn|put|show|stick|play|pause|stop|switch|open|set|dim|get|bring|give|end|undo|skip|find|pop|bung|whack|mark)\b)/i)) {
    const raw = piece.trim();
    if (raw === "") continue;
    const core = coreOf(raw, asHeard);
    if (core === "" || (!asHeard && names.has(core) && !core.startsWith("service") && raw.length + 2 < text.length)) continue;
    const before = clauses.at(-1);
    const last = before?.words.split(" ").at(-1) ?? "";
    if (!asHeard && before !== undefined && last !== core && soundsOf(core).some((sound) => soundsOf(last).includes(sound))) {
      before.raw = before.raw.replace(/\S+$/, raw);
      before.words = coreOf(before.raw, asHeard);
      continue;
    }
    if (before !== undefined && dangling.test(before.raw.replace(trailing, "")) && !(starts.test(raw) && finished.test(before.raw))) {
      before.raw = `${before.raw} ${raw}`;
      before.words = coreOf(before.raw, asHeard);
    } else clauses.push({ words: core, raw, alone: false, later: false });
  }
  for (const one of clauses) {
    one.words = withoutNames(one.words, asHeard).replace(/ of$/, " off");
    one.alone = !/ /.test(one.raw);
    one.later = /^(?:and )?(?:then|after that|afterwards|later)\b/i.test(one.raw);
  }
  const said2 = clauses.filter((one) => one.words !== "" && !(one.alone && names.has(one.words)) && !/^(?:like|this|hey|hi|hello|oi|okay|right|so|well|anyway|look|listen|now|then|and|but|oh|yes yes|go on|god|christ|blimey|alright|just)$/.test(one.words));
  const joined: Clause[] = [];
  for (const one of said2.length === 0 ? clauses : said2) {
    const inside = correctingInside.exec(` ${one.words} `);
    if (inside !== null && inside.index > 0) {
      const head = ` ${one.words} `.slice(0, inside.index).trim();
      const tail = ` ${one.words} `.slice(inside.index + inside[0].length).trim();
      if (head !== "" && tail !== "" && !(inside[1] === "no" && / (?:so|is|are|have|has|got|there|with|say|said|at|a|the|and|or|means|of|for|but|want|need|be|see|get)$/.test(` ${head}`))) {
        joined.push({ ...one, words: head }, { words: inside[1], raw: inside[1], alone: true, later: false }, { ...one, words: tail });
        continue;
      }
    }
    const mended = /^(?:(?:no|sorry|oh) )*(i (?:mean|meant)) (.+)$/.exec(one.words);
    const swap = /^((?:oh )?(?:no|sorry|actually)) ((?:the|my|to|on|off|make|put|turn|show|\d+)\b.*)$/.exec(one.words);
    if (swap !== null && joined.length > 0) joined.push({ words: swap[1].replace(/^oh /, ""), raw: swap[1], alone: true, later: false }, { ...one, words: swap[2] });
    else if (mended !== null && joined.length > 0) joined.push({ words: mended[1], raw: mended[1], alone: true, later: false }, { ...one, words: mended[2] });
    else joined.push(one);
  }
  return { clauses: joined, question: /\?\s*$/.test(text) };
}

export function isCorrection(words: string): boolean {
  return correcting.test(words);
}

const vowels: readonly [RegExp, string][] = [
  [/eigh/g, "A"], [/igh/g, "Y"], [/ough/g, "W"], [/augh/g, "W"], [/(?:our|oor|ore|oar|or|aw|au|al(?=k))/g, "W"], [/(?:ee|ei|ie|e(?=[bcdfgklmnpstv]e$))/g, "I"], [/(?:ai|ay|ey|a(?=[bcdfgklmnpstvz]e$))/g, "A"], [/(?:y$|i(?=[bcdfgklmnpstvz]e$))/g, "Y"], [/(?:oa|ow|oe|o(?=[bcdfgklmnpstvz]e$))/g, "O"], [/(?:oo|ew|ue|ou|u(?=[bcdfgklmnpstvz]e$))/g, "U"], [/(?:er|ir|ur|re$)/g, "R"], [/ar/g, "Q"],
];

export function soundsOf(word: string): string[] {
  if (!/^[a-z']{3,}$/.test(word)) return [];
  const base = word
    .replace(/'/g, "")
    .replace(/^kn/, "n").replace(/^wr/, "r").replace(/^wh/, "w").replace(/^ps/, "s").replace(/wed$/, "wd").replace(/ed$/, "d")
    .replace(/ph/g, "f").replace(/ck/g, "k").replace(/tch/g, "C").replace(/ch/g, "C").replace(/sh/g, "S").replace(/th/g, "T").replace(/dge/g, "j").replace(/qu/g, "kw")
    .replace(/c(?=[eiy])/g, "s").replace(/c/g, "k").replace(/x/g, "ks").replace(/z/g, "s").replace(/mb$/, "m")
    .replace(/([bdfgjklmnprstvCST])\1/g, "$1");
  const keyed = (text: string) => {
    let key = text;
    for (const [pattern, to] of vowels) key = key.replace(pattern, to);
    return key.replace(/ea/g, "I").replace(/e$/, "").replace(/([IAYOU])[rh]/g, "$1R");
  };
  return [...new Set(base.includes("ea") ? [keyed(base), keyed(base.replace("ea", "e")), keyed(base.replace("ea", "A"))] : [keyed(base)])];
}

const tidyAt = new RegExp(`(?:^|(?<=[\\s,]))(?:${[...hesitation].filter((word) => /^(?:um+s?|uhm|er+m?|uh+|hm+|ah+|eh)$/.test(word)).join("|")})(?=[\\s,.!?]|$)[,.]?`, "gi");
const rudeAt = new RegExp(`(?:^|(?<=\\s))(?:${[...rude].join("|")})\\s+(?!mary\\b|of\\b)(?=[a-z])`, "gi");

const twiceSaid = [4, 3, 2, 1].map((length) => new RegExp(`(^|\\s)((?:[a-z0-9']+\\s){${length - 1}}[a-z0-9']+),?\\s+\\2(?=[\\s,.!?]|$)`, "gi"));

const stuttered = /^((?:add|put|stick|take|remove|make|jot|write|note|tick|can you|could you)(?: an?| the)?),? \1(?=\s)/i;
const counted = /\d|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten)\b/i;
const slipped = /\b(add|put|stick|pop|bung|take|tick|cross|remove) [^,.]{1,40},(?: (?:no|sorry|i mean|wait)[,.]?)+ (?:not [^,.]{1,40}, )?(?=(?!i\b|on\b|off\b|that\b|it\b|leave\b|put\b|the\b)[^,.]{1,40} (?:to|on|off|from) (?:the|my) )/gi;
const restarted = /\b(?:the|my|a|an) [a-z']+(?: [a-z']+)?,(?: (?:um+|uh+|er+m?|hmm+)[,.]?)*(?: (?:no|sorry|i mean|wait|or rather)[,.]?)+(?: (?:um+|uh+|er+m?|hmm+)[,.]?)* (?=(?:the|my|a|an) [a-z])/gi;
const begunAgain = new RegExp(`${restarted.source.replace(" (?:no|sorry", " (?:um+|uh+|er+m?|hmm+|no|sorry")}(?!.* and )`, "gi");

export type Tidying = "all" | "ums" | "twice" | "rude";

export function tidied(said: string, how: Tidying = "all"): string {
  const marks = /^\s*(?:(?:hey|hi|ok|okay)\b[\s,.!?]*)?(?:\S*vis\b[\s,.!?]*)?/i.exec(said)?.[0] ?? "";
  const written = /\b(?:list|note|jot|write)\b/i.test(said);
  let text = said
    .slice(marks.length)
    .replace(how !== "all" ? /(?!)/ : written ? restarted : begunAgain, "")
    .replace(how !== "all" ? /(?!)/ : slipped, "$1 ")
    .replace(tidyAt, " ")
    .replace(/\b(and|or),(?=\s)/gi, "$1")
    .replace(how === "ums" ? /(?!)/ : /(^|[\s,])(?:like|you know|sort of|kind of|i mean),(?=\s)/gi, "$1")
    .replace(how === "ums" || how === "twice" ? /(?!)/ : rudeAt, "")
    .replace(/\s*,(?:\s*,)+/g, ",")
    .replace(/\s+/g, " ")
    .trim();
  if (how === "ums" || how === "rude" || (written && how === "all")) text = text.replace(/\b(a|an|the|my|to|of|and|me|i),? \1(?=\s)/g, "$1").replace(how === "all" ? stuttered : /(?!)/, "$1");
  else for (const again of twiceSaid) text = text.replace(again, (whole: string, before: string, words: string, at: number) => (counted.test(words) || (at > 0 && /[A-Z]/.test(words)) ? whole : `${before}${words}`));
  const kept = text.replace(/^[\s,]+/, "").replace(/\s+([,.!?])/g, "$1");
  return how === "ums" || how === "twice" ? kept : kept.replace(/[\s,]+(?:(?:please|ta|cheers|mate|pal|thanks|would you|will you|jarvis)[\s,.!?]*)+$/i, "").trim();
}
