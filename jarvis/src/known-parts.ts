import { hubAsk, lastSentenceOf } from "./code-words.js";
import { sizedRequest } from "./design-words.js";
import { hubApiUrl } from "./hub-tools.js";

export type PartWord = { kind: "part"; words: string };
export type KnownParts = { titles(): readonly string[]; fresh(signal: AbortSignal): Promise<boolean> };

export const partsKeptMs = 10 * 60_000;
export const partsRetryMs = 60_000;
export const partsLookMs = 1_500;
export const partsFreshMs = 15_000;
export const partsMost = 300;
export const partWordsMost = 400;
export const exampleTitles: readonly string[] = ["Spacer", "Hook", "Cable clip", "Phone stand", "Box"];

export function createKnownParts(token: string, url = hubApiUrl, now: () => number = () => performance.now()): KnownParts {
  let titles: readonly string[] = [];
  let looking: Promise<boolean> | null = null;
  let nextAt = -Infinity;
  let answeredAt = -Infinity;
  const never = new AbortController().signal;
  const look = async (): Promise<boolean> => {
    let good = false;
    try {
      const { status, fields } = await hubAsk("/design/ready", { headers: { Authorization: `Bearer ${token}` } }, never, url, partsLookMs);
      if (status === 404) titles = [];
      if (status === 200 && Array.isArray(fields.parts)) {
        titles = (fields.parts as unknown[]).slice(0, partsMost).flatMap((one) => (typeof one === "object" && one !== null && "title" in one && typeof one.title === "string" ? [one.title, ...("names" in one && Array.isArray(one.names) ? one.names.slice(0, 20).filter((name) => typeof name === "string") : [])].map((name) => name.slice(0, 80)) : []));
        good = true;
      }
    } catch {
      good = false;
    }
    nextAt = now() + (good ? partsKeptMs : partsRetryMs);
    if (good) answeredAt = now();
    return good;
  };
  const ask = (): Promise<boolean> => (looking ??= look().finally(() => (looking = null)));
  return {
    titles() {
      if (now() >= nextAt) void ask();
      return titles;
    },
    async fresh(signal) {
      return !signal.aborted && (now() - answeredAt <= partsFreshMs || (await ask()));
    },
  };
}

const single = (word: string): string => (word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word);
const making = /^(?:make|(?:3 ?d )?print|model|draw up|knock up|whip up|draw|knock|whip) (me |us )?(?:up )?(?:a couple of|a few|a|an|some|another|one of|two|three|four) (.+)$/;
const wanting = /^(?:i|we) (?:(?:really |just )?(?:need|want)|could do with|could use|would like|'d like)(?: you to (?:make|print) me)? (?:a couple of|a few|a|an|some|two|three|four) (.+)$|^(?:i'd|we'd) like (?:a couple of|a few|a|an|some|two|three|four) (.+)$/;
const fillers = /\b(?:um+|uh|erm?)\b/g;
const starters = /^(?:(?:right|so|okay|ok|well|now|hey|oh|then) )+/;
const sizes = /(?:\b(?:about|around|roughly) )?(?:\b\d+(?:\.\d+)?|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred))(?:(?: ?(?:x|by) ?\d+(?:\.\d+)?)*) ?(?:mm|mil|millimet(?:re|er)s?|cm|centimet(?:re|er)s?|inch(?:es)?|degrees?)\b(?: (?:tall|high|wide|long|thick|deep|across))?/g;
const screw = /\bm ?[2-8](?:\.\d)?\b/;
const cut = /\b(?:for|to|that|that's|which|which'll|with|so|about|of|in|on|at|from|by|around|under|between|and|but|because|please|mate|would you|will you|thanks|cheers|like)\b|\d/;
const holds = /\b(?:to|that|that'll|which) (?:hold|holds|hang|hangs|fit|fits|stand|stands|keep|keeps|take|takes|stop|stops|go|goes)\b/;
const printed = /\b(?:print|printed|printing|printable|3d|3 d|model)\b/;
const gadgety = /\b(?:that|which|to) (?:tells?|shows?|says?|lights?|glows?|beeps?|buzz(?:es)?|plays?|measures?|opens?|turns?|rings?|flash(?:es)?|counts?)\b|\bwith (?:a |an |some )?(?:screens?|buttons?|sensors?|speakers?|lights?|leds?|keypad|display|joystick)\b/;
const laterOn = /\b(?:tomorrow|tonight|later|next week|when|if|unless|never mind|don't|do not|not)\b/;
const notMade = /\b(?:songs?|tunes?|chorus|verse|riff|melody|beat|lyrics|playlists?|album|story|stories|essay|poem|speech|talk|chat|presentation|article|blog|post|tweet|email|message|letter|headline|plan|list|reminder|timer|alarm|appointment|meeting|interview|haircut|routine|page|website|app|game|video|film|show|photo|picture|tea|coffee|brew|sandwich|toast|dinner|lunch|breakfast|drink|snack|wee|nap|break|lift|hand|job|holiday|day off|excuse|argument|joke|quiz|circuit|gadget|shop|amazon|buy|order|delivery|deliver)\b/;
const onScreen = /\b(?:git|css|html|react|web|python|code|commit|spreadsheet|dashboard|layout|text|tests?|tournament|league|world cup|tax|parking|intro|penalty|formula)\b|\b(?:around|round|between) (?:that|this|it|them|those|these)\b|\bto (?:tick|click|tap|run|appear|pop up|come up)\b/;
const bought = /\b(?:from|at|bikes?|oven|baking|pizza|tv|telly|steering|alloy)\b/;
const sketched = /^draw (?!up |me up |us up )/;
const bareMake = /^make (?!me |us )/;
const everyday: ReadonlySet<string> = new Set(["box", "foot", "wheel", "tray", "enclosure", "divider", "bezel", "skid", "glide"]);
const workshop = /\b(?:robot|picos?|breadboard|circuit board|printer|sensors?|potentiometer|screws)\b/;
const plain: ReadonlySet<string> = new Set("small little big bigger large larger tiny mini simple plain basic round square flat thin thick short tall wide deep long strong sturdy chunky slim narrow plastic black white grey red blue green orange yellow pink purple clear wall desk towel headphone robot pico breadboard corner shelf".split(" ").map((word) => single(word)));
const shopping = /^(?:new|better|different|proper|decent|cheap|second hand|replacement) /;

const wordsOf = (text: string): string[] => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter((word) => word !== "").map(single);

function alone(said: string, titles: readonly string[]): PartWord | null {
  const request = sizedRequest(said).replace(fillers, " ").replace(/\s+/g, " ").trim().replace(starters, "");
  if (request.length > partWordsMost) return null;
  const made = making.exec(request);
  const wanted = made === null ? wanting.exec(request) : null;
  const thing = made?.[2] ?? wanted?.[1] ?? wanted?.[2];
  if (thing === undefined || notMade.test(thing) || laterOn.test(thing) || gadgety.test(thing) || onScreen.test(thing) || (made === null && bought.test(thing))) return null;
  const bare = thing.replace(sizes, " ").replace(screw, " ").replace(/\s+/g, " ").trim();
  const head = bare.split(cut)[0].trim();
  if (/^of\b/.test(bare.slice(head.length).trim())) return null;
  const sized = bare !== thing || printed.test(request);
  if (!sized && (sketched.test(request) || (made === null && shopping.test(head)))) return null;
  const [heads, all] = [wordsOf(head), new Set(wordsOf(bare))];
  const named = titles.map(wordsOf).filter((title) => title.length > 0);
  const ending = Math.max(0, ...named.filter((title) => title.length <= heads.length && title.every((word, at) => word === heads[heads.length - title.length + at])).map((title) => title.length));
  const whole = ending > 0;
  if (whole && !sized && (made === null || bareMake.test(request)) && !heads.slice(0, -ending).every((word) => plain.has(word))) return null;
  if (whole && !sized && made === null && ending === 1 && everyday.has(heads[heads.length - 1]) && !workshop.test(thing)) return null;
  const sure = whole || (sized && named.some((title) => title.at(-1) === heads.at(-1)));
  const mine = made?.[1] !== undefined;
  const nearly = mine && named.some((title) => title.at(-1) === heads.at(-1));
  const held = (made !== null || sized) && holds.test(bare) && named.some((title) => title.some((word) => word.length > 3 && all.has(word)));
  const pieced = made !== null && named.some((title) => title.length > 1 && title.at(-1) === heads.at(-1) && title.every((word) => all.has(word)));
  return sure || nearly || held || pieced ? { kind: "part", words: request } : null;
}

export function partWordIn(said: string, titles: readonly string[]): PartWord | null {
  if (titles.length === 0) return null;
  const whole = alone(said, titles);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null ? null : alone(last, titles);
}
