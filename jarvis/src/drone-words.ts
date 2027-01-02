import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubSilentWhy, hubToolsOffWhy } from "./manner.js";
import { numberWords } from "./show-words.js";

export type DroneWord = { kind: "fly"; word: string } | { kind: "fly"; word: null; far: "hop" | "turn" };

export const droneWords = ["drone, take off", "drone, land", "drone, stop", "drone, forward 50", "drone, back 50", "drone, left 50", "drone, right 50", "drone, up 30", "drone, down 30", "drone, turn left", "drone, turn right", "drone, turn round"];
export const hopLeast = 20;
export const hopMost = 500;
export const droneAskMs = 22_000;
export const droneFailed = "I couldn't fly the drone.";
export const droneClosedSay = "The pretend drone's page isn't open. It's under Drive mode, as The pretend drone.";
export const droneHopSay = "It goes between 20 centimetres and 5 metres at a time.";
export const droneTurnSay = "It turns between 1 and 360 degrees at a time.";
export const droneLockedSay = "The hub's locked down, so I can't fly it.";
export const droneGuestSay = "I can't fly the drone in guest mode.";

const teens: Readonly<Record<string, number>> = Object.fromEntries(Object.entries(numberWords).filter(([word, size]) => word !== "a" && !word.includes(" ") && size < 20));
const tens: Readonly<Record<string, number>> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const metres = "(?:metres?|meters?|m)";
const far = new RegExp(`\\b(half a|half|(\\d)(?: point)? (\\d{1,2})|\\d{1,4})(?: (and a half))? ?(${metres}|centimetres?|centimeters?|cms?|degrees?)\\b`);
const bare = /\b(\d{1,4})\b/;
const fillers = /\b(?:please|now|just|then|um|er|uh|a|bit|little|of|for|me|mate|go|fly|move|take(?! ?off)|make|it|itself|get|send|bring|let's|tell|to|by|about|(?:can|could|would|will) you|ok|okay|hey|and|so|the|that|this|pretend|quickly|slowly|in|air|there|another|more|again|over|straight)\b/g;
const named = /\b(?:the |my |that |this )?(?:pretend |little )*drone\b/;
const ways: Readonly<Record<string, string>> = { forward: "forward", forwards: "forward", ahead: "forward", back: "back", backward: "back", backwards: "back", left: "left", right: "right", up: "up", higher: "up", down: "down", lower: "down" };
const turns: Readonly<Record<string, string>> = { left: "ccw", right: "cw", clockwise: "cw", anticlockwise: "ccw", "anti clockwise": "ccw", round: "round", around: "round" };

function figures(words: string): string {
  const out: string[] = [];
  let sum: number | null = null;
  const end = () => {
    if (sum !== null) out.push(String(sum));
    sum = null;
  };
  const list = words.split(" ");
  for (const [i, word] of list.entries()) {
    const next = list[i + 1] ?? "";
    if (word === "a" && next === "hundred") sum = 1;
    else if (word === "hundred" && sum !== null && sum < 10) sum *= 100;
    else if (word === "and" && sum !== null && sum % 100 === 0 && sum > 0 && (Object.hasOwn(teens, next) || Object.hasOwn(tens, next))) continue;
    else if (Object.hasOwn(tens, word)) {
      if (sum !== null && sum >= 10 && sum % 100 !== 0) end();
      sum = (sum === null ? 0 : sum < 10 ? sum * 100 : sum) + tens[word];
    } else if (Object.hasOwn(teens, word)) {
      if (sum !== null && !(sum % 100 === 0 || (sum % 10 === 0 && teens[word] < 10))) end();
      sum = (sum ?? 0) + teens[word];
    } else {
      end();
      out.push(word);
    }
  }
  end();
  return out.join(" ");
}

function farIn(words: string): { rest: string; much: number | null; unit: "cm" | "degrees" | null } {
  const found = far.exec(words);
  if (found !== null) {
    const [whole, number, units, tenths, half, unit] = found;
    const base = number.startsWith("half") ? 0.5 : units !== undefined ? Number(`${units}.${tenths}`) : Number(number) + (half === undefined ? 0 : 0.5);
    const degrees = unit.startsWith("deg");
    return { rest: words.replace(whole, " "), much: Math.round(new RegExp(`^${metres}$`).test(unit) ? base * 100 : base), unit: degrees ? "degrees" : "cm" };
  }
  const only = bare.exec(words);
  return only === null ? { rest: words, much: null, unit: null } : { rest: words.replace(only[0], " "), much: Number(only[1]), unit: null };
}

function wordFor(request: string): DroneWord | null {
  if (!named.test(request)) return null;
  const { rest, much, unit } = farIn(figures(request.replace(named, " ").replace(/\s+/g, " ").trim()).replace(/(?<!half )\ba (metre|meter)\b/g, "1 $1").replace(/\b(metres?|meters?) and a half\b/g, "and a half $1"));
  const comesDown = /\b(?:bring|come|put|set|get)\b.*\bdown\b/.test(rest);
  const words = rest.replace(fillers, " ").replace(/\s+/g, " ").trim();
  if (much === null) {
    if (/^(?:take ?off|lift off|launch|up off ground)$/.test(words)) return { kind: "fly", word: "takeoff" };
    if (/^(?:land|land down|touch down|set down|put down|come down|down on floor|land on floor)$/.test(words) || (comesDown && words === "down")) return { kind: "fly", word: "land" };
    if (/^(?:stop|hover|hold|stay|stay put|wait|freeze|halt|hold on|stop moving|stop flying|stop hover)$/.test(words)) return { kind: "fly", word: "stop" };
  }
  const turned = /^(?:turn|rotate|spin|face) ?(left|right|clockwise|anti ?clockwise|round|around)?(?: (?:right|left))?$/.exec(words);
  if (turned !== null) {
    if ((turned[1] === undefined && much !== 180) || unit === "cm") return null;
    const way = turns[turned[1] ?? "round"];
    const round = much ?? (way === "round" ? 180 : 90);
    return round >= 1 && round <= 360 ? { kind: "fly", word: `${way === "ccw" ? "ccw" : "cw"} ${round}` } : { kind: "fly", word: null, far: "turn" };
  }
  if (!Object.hasOwn(ways, words) || unit === "degrees") return null;
  const hop = much ?? 50;
  return hop >= hopLeast && hop <= hopMost ? { kind: "fly", word: `${ways[words]} ${hop}` } : { kind: "fly", word: null, far: "hop" };
}

export function droneWordIn(said: string): DroneWord | null {
  const last = lastSentenceOf(said) ?? said;
  if (/\?\s*$/.test(last) && !/\b(?:can|could|would|will) you\b/i.test(last)) return null;
  return wordFor(requestIn(last));
}

export function droneDoes(word: DroneWord): string {
  if (word.word === null) return "say how far the pretend drone can go at a time";
  const [what, much] = word.word.split(" ");
  const names: Readonly<Record<string, string>> = { takeoff: "take the pretend drone off", land: "land the pretend drone", stop: "stop the pretend drone where it is" };
  if (Object.hasOwn(names, what)) return names[what];
  return what === "cw" || what === "ccw" ? `turn the pretend drone ${what === "cw" ? "right" : "left"} ${much} degrees` : `fly the pretend drone ${what} ${much} centimetres`;
}

const sayFor: Readonly<Record<string, string>> = {
  "error not flying": "It isn't flying. Say drone, take off, first.",
  "error already flying": "It's already up.",
  "error low battery": "Its battery's too low to fly.",
  "error knocked down": "It's been knocked down. Tap Pick it up on its page.",
  "error no answer": "It's lost its signal, so it didn't hear that.",
  "error bumped into something": "It bumped into something, so it's stopped there.",
  "error busy": "It's still doing the last thing.",
  "error the sticks took over": "You took over with the sticks.",
  "error stopped": "It was stopped.",
  "error landing": "It's landing.",
  "error not ready": "Its page is still getting ready.",
};

export async function onDroneWord(token: string | null, word: DroneWord, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  if (word.word === null) return { say: word.far === "hop" ? droneHopSay : droneTurnSay };
  if (token === null) return { say: failed(droneFailed, hubToolsOffWhy), note: "the pretend drone is reached through the hub, so put JARVIS_API_TOKEN in api/.env and start Jarvis again with bash host/jarvis.sh" };
  try {
    const { status, fields } = await hubAsk("/drone/say", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ word: word.word }) }, signal, url, droneAskMs);
    if (status === 423) return { say: droneLockedSay };
    if (status === 409) return { say: droneGuestSay };
    if (status === 404 && fields.why === "closed") return { say: droneClosedSay };
    if (status !== 200 || typeof fields.reply !== "string") return { say: failed(droneFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
    if (fields.reply === "ok") return { say: word.word === "takeoff" ? "It's up." : word.word === "land" ? "It's down." : word.word === "stop" ? "It's stopped." : "Done." };
    return { say: sayFor[fields.reply] ?? "It didn't manage that." };
  } catch (error) {
    return { say: failed(droneFailed, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}
