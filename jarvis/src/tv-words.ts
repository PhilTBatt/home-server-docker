import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";
import { namesAt, nearestSay } from "./nearest.js";

export type TvWord = { kind: "power"; id: string; name: string; on: boolean } | { kind: "open"; id: string; name: string };

const namePattern = /^[a-z0-9]+(?: [a-z0-9]+){0,3}$/;
const mostNameChars = 24;

function tvName(words: string, projector: boolean): string | null {
  const name = words.replace(/^the /, "").replace(/ tv$/, "");
  if (name.length > mostNameChars || !namePattern.test(name) || name === "tv" || /^(?:it|that|this|them|there|here|other|other one)$/.test(name) || /^the |\b(?:and|or)\b/.test(name) || / tv$/.test(name)) return null;
  if (name === "projector" && !projector) return null;
  return name;
}

function powerIn(request: string): TvWord | null {
  const patterns: Array<[RegExp, (match: RegExpExecArray) => boolean]> = [
    [/^(?:turn|switch) (on|off) the (.+) tv$/, (match) => match[1] === "on"],
    [/^(?:turn|switch) the (.+) tv (on|off)$/, (match) => match[2] === "on"],
    [/^put the (.+) tv to sleep$/, () => false],
    [/^wake (?:up )?the (.+) tv$/, () => true],
    [/^the (.+) tv (on|off)$/, (match) => match[2] === "on"],
  ];
  for (const [pattern, on] of patterns) {
    const match = pattern.exec(request);
    if (match === null) continue;
    const words = match.slice(1).find((part) => part !== "on" && part !== "off") ?? "";
    const name = tvName(words, false);
    return name === null ? null : { kind: "power", id: name.replace(/ /g, "-"), name, on: on(match) };
  }
  return null;
}

function openIn(request: string): TvWord | null {
  const match = /^(?:open|put) the (?:hub|wall) (?:up )?on (.+)$/.exec(request);
  if (match === null) return null;
  const name = tvName(match[1], true);
  return name === null ? null : { kind: "open", id: name.replace(/ /g, "-"), name };
}

function wordIn(said: string): TvWord | null {
  const request = requestIn(said);
  return openIn(request) ?? powerIn(request);
}

export function tvWordIn(said: string): TvWord | null {
  if (/\?\s*$/.test(said)) return null;
  const whole = wordIn(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null || /\?\s*$/.test(last) ? null : wordIn(last);
}

export const tvsOffNote = "more TVs are off in the hub, so set PROJECTOR_TVS (and PROJECTOR_OPEN_HUB to open the hub on one) in api/.env and restart the hub";

function called(word: TvWord): string {
  return word.id === "projector" ? "the projector" : `the ${word.name} TV`;
}

function problemOf(word: TvWord): string {
  if (word.kind === "open") return `I couldn't open the hub on ${called(word)}.`;
  return `I couldn't switch ${called(word)} ${word.on ? "on" : "off"}.`;
}

function powerSay(word: Extract<TvWord, { kind: "power" }>, fields: Record<string, unknown>): string {
  const tv = called(word);
  const Tv = `The ${tv.slice(4)}`;
  const want = word.on ? "on" : "off";
  if (fields.sent === false) return `${Tv}'s already ${want}.`;
  if (fields.on === word.on) return `${Tv}'s ${want}.`;
  if (fields.on === !word.on) return `I've told ${tv} to switch ${want}, but it says it's still ${word.on ? "off" : "on"}.`;
  return `I sent ${tv} the key, but it hasn't said it's ${want}, so it may not have got it.`;
}

export async function tvAction(token: string | null, word: TvWord, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  const problem = problemOf(word);
  if (token === null) return { say: failed(problem, hubToolsOffWhy), note: "the TVs go through the hub, so put JARVIS_API_TOKEN in api/.env and start Jarvis again with bash host/jarvis.sh" };
  try {
    const path = `/projector/tvs/${encodeURIComponent(word.id)}/${word.kind}`;
    const { status, fields } = await hubAsk(path, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(word.kind === "power" ? { on: word.on } : {}) }, signal, url);
    if (status === 200 && word.kind === "open" && fields.opened === true) return { say: `I've asked ${called(word)} to open the hub.` };
    if (status === 200 && word.kind === "power") return { say: powerSay(word, fields) };
    if (status === 404 && fields.error === "There's no TV with that name in PROJECTOR_TVS") return { say: `I don't know a TV called ${word.name}.${nearestSay(await namesAt("/projector/tvs", "tvs", { Authorization: `Bearer ${token}` }, signal, url), "I've got")}`, note: "the hub only knows the TVs named in PROJECTOR_TVS in api/.env" };
    if (status === 404 && fields.error === "Opening the hub on a TV is switched off (PROJECTOR_OPEN_HUB)") return { say: failed(problem, offInHubWhy), note: "opening the hub on a TV is off, so set PROJECTOR_OPEN_HUB=on in api/.env and restart the hub" };
    if (status === 404 && (fields.error === "The projector is switched off" || typeof fields.error === "string" && fields.error.startsWith("No TVs are set up"))) return { say: failed(problem, offInHubWhy), note: tvsOffNote };
    if ((status === 409 || status === 423) && typeof fields.say === "string") return { say: failed(problem, errorOf({ error: fields.say }, status)) };
    return { say: failed(problem, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: failed(problem, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}
