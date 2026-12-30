import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import type { Did } from "./undo.js";
import { failed, hubErrorWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";
import { namesAt, nearestSay } from "./nearest.js";

export type LightChange = { on: boolean } | { brightness: number } | { warmth: number } | { colour: string };
export type LightWord = { kind: "power" | "level" | "look"; target: string; change: LightChange; shade?: string };

export const lightColours = ["red", "orange", "yellow", "green", "mint", "blue", "purple", "pink"] as const;
export const dimTo = 30;
export const brightTo = 100;
export const warmTo = 100;
export const coolTo = 0;
export const whiteTo = 50;

const thing = "(?:all (?:of )?)?(?:the |my )?(?:[a-z0-9]+ ){0,3}(?:lights?|lamps?|bulbs?|led strips?|light strips?|strips?|leds?)";
const shades = `${lightColours.join("|")}|warm|warmer|warm white|cool|cooler|cold|cool white|white`;
const tens: Readonly<Record<string, number>> = { ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, "a hundred": 100, "one hundred": 100, half: 50, full: 100 };
const amount = `(\\d{1,3}|${Object.keys(tens).join("|")})(?: ?percent| ?%| brightness)?`;

const power: readonly [RegExp, number, number][] = [
  [new RegExp(`^(?:turn|switch|put) (on|off) (${thing})$`), 2, 1],
  [new RegExp(`^(?:turn|switch|put) (${thing}) (on|off)$`), 1, 2],
  [new RegExp(`^(${thing}) (on|off)$`), 1, 2],
];
const levels: readonly [RegExp, number][] = [
  [new RegExp(`^(?:dim|lower|turn down) (${thing})$`), dimTo],
  [new RegExp(`^turn (${thing}) down$`), dimTo],
  [new RegExp(`^(?:brighten|turn up) (${thing})$`), brightTo],
  [new RegExp(`^turn (${thing}) up$`), brightTo],
];
const percent = new RegExp(`^(?:set |turn |put |dim |brighten )?(${thing}) (?:down |up )?(?:to|at) ${amount}$`);
const clockTime = / at (?:[1-9]|1[0-2]|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)$/;
const looks: readonly RegExp[] = [new RegExp(`^(?:make|turn|set|put|change) (${thing}) (?:to )?(${shades})$`), new RegExp(`^(${thing}) (?:to )?(${shades})$`)];

function target(words: string): string | null {
  const tidy = words.replace(/^(?:all (?:of )?)?(?:the |my )?/, "").trim();
  return /\b(?:printer|tv|projector|traffic|party|fairy|are|is|was|were|did|do|does|why|what|which|who|when|how|can|could|should|would|will|have|has|if|not|keep|leave|left|it|them|i|you|we|and|or|the|my|never|said)\b/.test(tidy) ? null : tidy;
}

function shadeChange(shade: string): LightChange {
  if ((lightColours as readonly string[]).includes(shade)) return { colour: shade };
  if (shade === "white") return { warmth: whiteTo };
  return { warmth: /^warm/.test(shade) ? warmTo : coolTo };
}

function wordIn(said: string): LightWord | null {
  const request = requestIn(said);
  for (const [pattern, where, state] of power) {
    const match = pattern.exec(request);
    const named = match === null ? null : target(match[where]);
    if (match !== null && named !== null) return { kind: "power", target: named, change: { on: match[state] === "on" } };
  }
  for (const [pattern, to] of levels) {
    const match = pattern.exec(request);
    const named = match === null ? null : target(match[1]);
    if (named !== null) return { kind: "level", target: named, change: { brightness: to } };
  }
  const sized = percent.exec(request);
  if (sized !== null && !clockTime.test(request)) {
    const named = target(sized[1]);
    const value = Object.hasOwn(tens, sized[2]) ? tens[sized[2]] : Number(sized[2]);
    if (named === null || value > 100) return null;
    return value === 0 ? { kind: "power", target: named, change: { on: false } } : { kind: "level", target: named, change: { brightness: value } };
  }
  for (const pattern of looks) {
    const match = pattern.exec(request);
    const named = match === null ? null : target(match[1]);
    if (match !== null && named !== null) return { kind: "look", target: named, change: shadeChange(match[2]), shade: match[2].replace(/er$/, "") };
  }
  return null;
}

export function lightWordIn(said: string): LightWord | null {
  if (/\?\s*$/.test(said)) return null;
  const whole = wordIn(said);
  if (whole !== null) return /\b(?:music|projector|mode|goodnight|good night|telly|volume|up|down) .*\b(?:lights?|lamps?)\b/.test(whole.target) ? null : whole;
  const last = lastSentenceOf(said);
  return last === null || /\?\s*$/.test(last) ? null : wordIn(last);
}

function called(word: LightWord): { name: string; are: string } {
  return { name: `the ${word.target}`, are: /s$/.test(word.target) ? "are" : "is" };
}

function wanted(word: LightWord): string {
  if ("on" in word.change) return word.change.on ? "on" : "off";
  if ("brightness" in word.change) return `at ${word.change.brightness} percent`;
  return word.shade ?? "set";
}

export function lightDoes(word: LightWord): string {
  const { name } = called(word);
  if ("on" in word.change) return `switch ${name} ${word.change.on ? "on" : "off"}`;
  if ("brightness" in word.change) return `set ${name} to ${word.change.brightness} percent`;
  return `make ${name} ${word.shade ?? "that colour"}`;
}

export const lightsOffNote = "the room's lights are off in the hub, so set LIGHTS=on in api/.env and restart the hub";
export const wallSwitchAsk = "Is the wall switch on?";

function lightDid(word: LightWord): Did {
  const { name } = called(word);
  const what = "on" in word.change ? `turned ${name} ${word.change.on ? "on" : "off"}` : "brightness" in word.change ? `set ${name} to ${word.change.brightness} percent` : `made ${name} ${word.shade ?? "another colour"}`;
  if (!("on" in word.change)) return { what, undo: { kind: "none", why: "I can't see how it was before" } };
  const back = !word.change.on;
  return { what, undo: { kind: "hub", steps: [{ method: "POST", path: "/lights/set", body: { target: word.target, on: back } }], say: `${name.charAt(0).toUpperCase()}${name.slice(1)} ${called(word).are} ${back ? "on" : "off"} now.` } };
}

export async function lightAction(token: string | null, word: LightWord, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  const { name, are } = called(word);
  const problem = `I couldn't set ${name}.`;
  if (token === null) return { say: failed(problem, hubToolsOffWhy), note: "the lights go through the hub, so put JARVIS_API_TOKEN in api/.env and start Jarvis again with bash host/jarvis.sh" };
  try {
    const { status, fields } = await hubAsk("/lights/set", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ target: word.target, ...word.change }) }, signal, url);
    if (status === 200 && Array.isArray(fields.changed) && Array.isArray(fields.silent)) {
      const Name = `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
      const quiet = fields.silent.length;
      if (fields.changed.length === 0) return { say: `${Name} ${are === "are" ? "aren't" : "isn't"} answering. ${wallSwitchAsk}` };
      return { say: `${Name} ${are} ${wanted(word)}.${quiet === 0 ? "" : ` ${quiet === 1 ? "One of them isn't" : `${quiet} of them aren't`} answering. ${wallSwitchAsk}`}`, did: lightDid(word) };
    }
    if (status === 404 && fields.error === "There's no light or group of lights called that") return { say: `I don't know a light called ${word.target}.${nearestSay(await namesAt("/lights", "lights", { Authorization: `Bearer ${token}` }, signal, url), "I've got")}`, note: "the hub only knows the lights named in LIGHTS_BULBS and WLED_STRIPS in api/.env, and the wooden lamp once the room box has its Light part ticked on the phone's Gadgets page" };
    if (status === 404 && fields.error === "No lights are set up yet") return { say: "No lights are set up yet.", note: "the hub is waiting for LIGHTS_BULBS, WLED for a strip or PICO_GADGETS for the room box's lamp, in api/.env" };
    if (status === 404) return { say: failed(problem, offInHubWhy), note: lightsOffNote };
    return { say: failed(problem, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: failed(problem, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}
