import { unaddressed } from "./code-words.js";

const lasting = "(?:(?:\\d{1,3}|twenty|thirty|forty five|sixty|ninety)[ -]sec(?:ond)?s?|(?:[1-5]|one|two|three|half a)[ -]min(?:ute)?s?|minute)(?:[ -]long)?";
const kind = `(?:(?:really |very |proper(?:ly)? )?(?:short|quick|little|new|small|simple|proper|decent|nice|good|explainer|animated|moving|detailed|3d) |${lasting} ){0,3}`;
const made = "(?:film|explainer|animation)";
const loose = "(?:movie|video)";
const making = "(?:make|do|create|build|produce|draw|generate|design|write|put together|knock up|knock together|whip up|animate)";
const wanting = "(?:i want|i'd like|i would like|i'd love|i need|we need|i could do with|can i have|could i have|can i get|could i get|can we have|could we have|let's have|give me|give us|get me|show me|show us|how about|what about|any chance of)";
const one = "(?:a|an|another|one more)";
const how = "(?:how|why|what happens|the way|the inside|inside)";
const shows = "(?:showing|explaining|(?:that|which) (?:shows|explains)|to (?:show|explain))";
const screens = "(?:tv|tvs|telly|television|projector|wall|screen|phone|laptop|jellyfin|netflix|plex|friday|saturday|sunday|tonight)";
const cameras = "(?:me|us|dogs?|cats?|print|printer|printing|party|room|garden|house|holiday|street|kids)";
const subject = `(?:about \\S|on (?!(?:the |my |a )?${screens}\\b)\\S|of (?!(?:the |my |our )?${cameras}\\b)(?:how|what|why|this|that|it|the|my|a|an)\\b|(?:for|from|out of) (?:how\\b|(?:this|that|the|my) (?:open )?design\\b|(?:this|that|it)$)|${shows} \\S)`;

const newFilm = [
  new RegExp(`^${making}(?: me| us)? ${one} ${kind}${made}(?: for me| for us)? ${subject}`),
  new RegExp(`^${making} (?:(?:me|us) ${one}|another|one more) ${kind}${made}$`),
  new RegExp(`^${making}(?: me| us)? ${one} ${kind}${loose} (?:about|on|of|for|${shows}) (?:.* )?${how}\\b`),
  new RegExp(`^${wanting} ${one} ${kind}(?:${made}|${loose}) (?:about|on|of|for|${shows}) (?:.* )?${how}\\b(?! to\\b)`),
  new RegExp(`^${wanting} ${one} ${kind}(?:explainer|animation) ${subject}`),
  new RegExp(`^(?:i(?:'d| would) (?:love|like)|any chance of) ${one} ${kind}film about (?!how to\\b)(?!.*\\b(?:tonight|this evening|later|watch)\\b)\\S`),
  new RegExp(`^a ${lasting} ${kind}${made} ${subject}`),
  new RegExp(`^(?:show|explain|tell|give|do)(?: me| us)? .*\\b(?:${how}|this|that|it)\\b.* as ${one} ${kind}(?:${made}|${loose})$`),
  new RegExp(`^(?:show|explain)(?: me| us)? .*\\b${how}\\b.* (?:in|with|using) ${one} ${kind}(?:explainer|animation)$`),
  /^animate (?:me |us )?(?:how|the way|why|what happens|this|that|it|(?:the|my) design)\b/,
  new RegExp(`^turn (?:it|(?:this|that)(?: \\S.{0,60})?|(?:the|my) \\S.{0,60}) into ${one} ${kind}${made}(?:$| ${subject})`),
];
const oneAbout = new RegExp(`^${making}(?: me| us)? (?:one|another|another one|one more|a new one|the same) (?:about|on|of|for|${shows}) \\S`);

const filmNamed = /\b(?:film|explainer|animation|video)(?:'s)?\b/;
const filmsNamed = /\b(?:films?|explainers?|animations?)\b/;
const services = /\b(?:jellyfin|netflix|plex|disney|iplayer|seerr|imax|cinema|trailer|subtitles|time ?lapse|camera|webcam)\b/;
const onService = /\bon (?:jellyfin|netflix|plex|disney|iplayer|prime)\b|\b(?:film|movie) night\b/;
const aside = /^(?:remind|note|jot|write down|email|text|message|tell (?!me\b|us\b)|ask|search|if(?! you (?:can|could|don't mind|have time|get (?:a minute|a chance|time))$)|when|whenever|what if|what happens)\b/;
const quoting = /^(?:reply|respond|send|post|translate|forward|draft|dictate|email|text|message|tell (?!me\b|us\b)|write (?:to|back)|say$|read (?:this|that|it) (?:out|aloud|back)\b)/;
const takenBack = /^(?:no|nah|nope|no,? don't|no,? leave (?:it|that)|don't|do not|don't bother|actually no|actually don't|wait no|no wait|never ?mind|scrap (?:that|it)|forget (?:that|it)|cancel (?:that|it)|leave it|on second thoughts?.*)$/;
const others = /\b(?:they|he|she|people|someone|somebody|who|we|directors?|hollywood)\b/;
const lead = /^(?:(?:please|jarvis|ok|okay|right|so|well|now|actually|oh|yes|yeah|yep|also|and|then|but|great|thanks|cheers|maybe|instead|just|quickly|hey|hi|no|hmm|um|er) )+/;
const polite = /^(?:(?:can|could|would|will) you (?:go (?:ahead )?and )?|i(?:'d| would) (?:like|love) you to |i (?:want|need) you to |go (?:ahead |on )?and |let's (?!have\b)|lets |try (?:to |and )|you can |you could )(?=\S)/;

function plain(text: string): string {
  return unaddressed(text).toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim();
}

function bare(clause: string): string {
  let words = clause.replace(/^["'\s]+|[\s]+$/g, "");
  for (let round = 0; round < 3; round++) {
    const less = words.replace(lead, "").replace(/^(?:would|do) you mind making /, "make ").replace(polite, "");
    if (less === words) break;
    words = less;
  }
  return words.replace(/(?: (?:please|thanks|thank you|jarvis|now|then|cheers|for me))+$/, "");
}

function clausesOf(text: string): string[] {
  const clauses = plain(text)
    .split(/[.,;:!?]+(?=\s|$)|\s[-\u2013\u2014]+\s/)
    .flatMap((part) => {
      const [first, ...rest] = part.split(/\b(?:and then|and|then)\b/);
      return others.test(first) ? [part] : [part, ...rest];
    })
    .map((part) => bare(part.trim()))
    .filter((part) => part !== "");
  const quoted = clauses.findIndex((clause) => quoting.test(clause));
  return quoted === -1 ? clauses : clauses.slice(0, quoted);
}

function held(clauses: readonly string[]): boolean {
  return clauses.length === 0 || aside.test(clauses[0]);
}

function sinceTakenBack(text: string): string {
  const parts = text.split(/(?<=[.;:!?,\u2014])\s+/);
  const last = parts.findLastIndex((part) => takenBack.test(plain(part).replace(/[.;:!?,\u2014]+$/, "").trim()));
  return parts.slice(last + 1).join(" ");
}

export function filmTakenBack(text: string): boolean {
  return sinceTakenBack(text) !== text.split(/(?<=[.;:!?,\u2014])\s+/).join(" ");
}

export function namesFilm(text: string): boolean {
  return filmsNamed.test(plain(text));
}

export function filmAsked(text: string, talkingFilms = false): boolean {
  const clauses = clausesOf(sinceTakenBack(text));
  if (held(clauses) || /^add\b/.test(clauses[0]) || onService.test(plain(text))) return false;
  return clauses.some((clause) => (newFilm.some((way) => way.test(clause)) || (talkingFilms && oneAbout.test(clause))) && (!services.test(clause) || /\bhow\b/.test(clause)));
}

export function namesDesign(text: string): boolean {
  return /\b(?:designs?|studio|open|i've (?:got|made|drawn|designed)|i (?:made|drew|designed)|i'm (?:making|drawing|designing))\b/.test(plain(text));
}

const readThings = /\b(?:in|from|on|of) (?:(?:that|this|the|my|his|her|their|your) (?:\w+ )?(?:e-?mails?|messages?|letter|article|list|summary|notes?)|(?:that|this) (?:page|link|post|site))\b/;
const youRead = /\byou(?:'ve| have)? (?:just )?(?:read|said|told|found|showed|shown|mentioned|looked up)\b|\bmentioned\b/;

export function pointsAtReading(text: string): boolean {
  const words = plain(text);
  return readThings.test(words) || youRead.test(words);
}

export function asksAboutDesign(text: string): boolean {
  return /\b(?:designs?|studio|this|that|it|open|my|mine|i've (?:got|made|drawn|designed)|i (?:made|drew|designed)|i'm (?:making|drawing|designing))\b/.test(plain(text));
}

const playing = /^(?:pause|resume|skip|rewind|stop|play|watch|start|put|turn) (?:it|that|this|the (?:film|video|animation|explainer))\b(?! (?:with|by|at|from|in))/;
const neverFilm = /\b(?:louder|quieter|volume|music|songs?|tracks?|albums?|playlists?|podcasts?|radio|spotify|the lights|film night|movie night|wrong film|different film|last night|we (?:saw|watched))\b/;
const otherThings = /\b(?:lights?|lamps?|heating|thermostat|fans?|bins?|alarms?|timers?|reminders?|meetings?|calendar|trains?|bus|buses|printer|print|prints|filament|robot|rover|phone|tv|telly|projector|wall|screen|slideshow|page|pages|e-?mails?|messages?|lists?|reply|replies|summary|summaries|summari[sz]\w*|notes?|drafts?|letters?|articles?|essays?|paragraphs?|documents?|reports?|circuit|breadboard|resistor|led|leds|server|containers?|backups?|deck|cards?|game|patch|patches|tests?|weather|forecast|voice|talking|speaking|the show|the game|recipe|coffee|expensive|cheap|pricey|cold|warm|hot|week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/;
const saysWrong = /^(?:that|it|this)(?:'s| is| isn't|'s not| is not) (?:wrong|not right|right|not how\b.*|how\b.*)$/;
const moving = /^(?:it|they|the \S.{0,60}?) (?:\S+ )?(?:pulls?|push(?:es)?|turns?|slides?|goes (?:up|down|in|out|round|left|right|back)|moves?|opens?|closes?|spins?|drops?|lifts?|rises?|falls?|swings?|should)\b/;
const asking = /^(?:is|are|was|were|why|what|what's|when|who|which|did|does|do you|has|have you|how|how's|isn't|wasn't|do i|should i)\b/;

const pieces = "(?:bit|part|step|moment|scene|shot|section|piece|one|half|close ?up|label|caption|arrow|camera|view)";
const which = `the (?:(?:very )?(?:first|second|third|fourth|fifth|sixth|last|next|middle|opening|final) ?${pieces}?|start|beginning|end|ending|${pieces})(?: \\w+){0,4}?`;
const wrong = "(?:(?:all |still |just |a bit |completely |plain )?wrong|not right|not how\\b|the wrong way|backwards|back to front|upside down|missing|confusing|unclear|blank|dull|boring|hard to (?:see|read|follow)|on the wrong|(?:a bit |way |far |much )?too \\w+)";
const changed = "(?:slower|faster|quicker|shorter|longer|simpler|clearer|plainer|easier|bigger|smaller|closer|more \\w+|less \\w+|half as \\w+|twice as \\w+)";
const does = "(?:start|end|begin|finish|show|say|move|turn|pull|push|stop|go|open|close|spin|slide|drop|lift|swing|wait|look)";
const softly = "(?:(?:(?:a )?(?:bit|little|lot|tad|touch)|much|even|way|slightly) )?";
const must = "(?:should(?:n't)?|needs?(?: to)?|has to|(?:is|'s) (?:meant|supposed) to|doesn't|isn't|ought to|could do with)";

const changesIt = [
  new RegExp(`^(?:make|have|get) (?:it|that|this|them|the \\S.{0,60}?|each \\S.{0,30}?|every \\S.{0,30}?|everything) (?:go |run |move )?${softly}(?:${changed}|${does})\\b`),
  /^(?:slow|speed) (?:it|that|this|the \S.{0,50}?)(?: right)? (?:down|up)\b|^(?:slow|speed) (?:down|up) the \S/,
  new RegExp(`^${softly}(?:slower|faster|quicker|shorter|longer|simpler|clearer)(?: than that)?$`),
  new RegExp(`^(?:in |on |at |for )?${which}(?:'s| is| was| looks?| goes| seems?| feels?| comes?| are) (?:\\w+ ){0,3}?${wrong}`),
  new RegExp(`^(?:in |on |at |for )?${which}(?: |(?='s ))${must}\\b`),
  new RegExp(`^(?:it|that|they|the \\S.{0,60}?)(?:'s| is| are| was| looks?| goes| turns| moves| comes| runs| points?| faces?)(?: \\w+){0,3}? (?:the wrong way|backwards|back to front|upside down|too (?:fast|slow|quick|long|short|small|big|far|close|complicated|simple)|on the wrong side|hard to (?:see|read|follow))\\b`),
  /^(?:it|the \S.{0,60}?)(?:'s| is| goes| moves| looks) (?:a bit|a little|rather|quite|very|really) (?:fast|slow|quick|long|short|small|big)$/,
  /^the \S.{0,60}?(?:'s| is| are| was| looks) (?:wrong|not right|missing|not how)\b/,
  /^the \S.{0,60}? (?:should(?:n't)?|needs to|has to|is meant to|is supposed to|doesn't|pulls|pushes) \S/,
  /^(?:zoom (?:in|out)|label|leave out|take out|cut out|swap) \S/,
  new RegExp(`^(?:add|show|put|use|start|end|give|include|remove|drop|cut|have|with) .*\\b(?:bit|part|step|moment|scene|arrow|arrows|labels?|captions?|close ?up|slow motion|at the (?:end|start|beginning))\\b`),
  new RegExp(`^(?:redo|change|fix|correct|alter|shorten|lengthen|simplify|tweak) (?:it|that|this|${which}|the \\S.{0,40}? (?:bit|part|step|scene|label|speed)) \\S`),
  new RegExp(`^(?:shorten|lengthen|simplify|redo|fix|correct) ${which}$`),
  /^(?:do|try|make|show) (?:it|that|one)?(?: once)?(?: more)? ?again (?:but|with|only)\b|^(?:the )?same (?:again|one|thing|film)? ?(?:but|with|only)\b|^(?:do |make )?(?:me )?(?:a|another) (?:version|copy|one) (?:but|that's|with|which|where)\b/,
];
const onFilm = "(?:the|this|that|my|your)(?: \\w+){0,2} (?:film|explainer|animation|video)";
const changesNamed = [
  new RegExp(`^(?:redo|change|fix|correct|mend|alter|tweak|edit|improve|remake|rework|adjust) ${onFilm}(?: about \\S.{0,80}?)? (?:so|but|with|because|where|(?:to|and) (?:be|show|start|end|have|go|make|say|slow|add|use|explain))\\b`),
  new RegExp(`^(?:shorten|lengthen|simplify|fix|redo|remake|correct) ${onFilm}\\b`),
  new RegExp(`^(?:make|have|get) ${onFilm}(?: about \\S.{0,80}?)? (?:go |run )?${softly}(?:${changed}|${does})\\b`),
  new RegExp(`^${onFilm}(?: about \\S.{0,80}?)?(?:'s| is| was| looks?| goes| needs?| should(?:n't)?| has| shows| says|(?= )) (?:\\w+ ){0,3}?(?:${wrong}|(?:${changed}|${does}|to (?:be|show|start|end|go|say))\\b)`),
  new RegExp(`^(?:add|show|put|use|include|remove|drop|cut|take out|leave out|label|explain|swap) .*\\b(?:in|to|from|on|of|into|at) (?:the (?:start|end|beginning) of )?${onFilm}$`),
  new RegExp(`^(?:slow|speed) ${onFilm} (?:down|up)\\b|^(?:slow|speed) (?:down|up) ${onFilm}\\b`),
];

export function filmChangeAsked(text: string, atHand: boolean): boolean {
  const kept = sinceTakenBack(text);
  const clauses = clausesOf(kept);
  if (held(clauses)) return false;
  const words = plain(kept);
  if (neverFilm.test(words) || services.test(words.replace(/\bcamera\b/g, ""))) return false;
  const usable = clauses.filter((clause) => !asking.test(clause) && !playing.test(clause));
  if (usable.length === 0) return false;
  if (usable.some((clause) => changesNamed.some((way) => way.test(clause)))) return true;
  const named = filmNamed.test(words) && /^(?:in|on|with|for) (?:the|this|that|my|your)(?: \w+){0,2} (?:film|explainer|animation|video)/.test(clauses[0]);
  if (!named && (!atHand || otherThings.test(words))) return false;
  return usable.some((clause) => changesIt.some((way) => way.test(clause))) || (usable.some((clause) => saysWrong.test(clause)) && usable.some((clause) => moving.test(clause)));
}
