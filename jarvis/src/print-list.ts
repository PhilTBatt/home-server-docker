import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { matchHeld } from "./lists.js";
import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy, hubToolsOffWhy } from "./manner.js";

export type PrintWord = { kind: "add"; words: string } | { kind: "read" } | { kind: "remove"; words: string } | { kind: "tick"; words: string };
export type PrintHeld = { id: string; text: string; done: boolean };

export const printListNames = ["print", "printing", "to print", "3d print", "3d printing", "prints"];
export const printSpokenMost = 6;
export const printWordsMost = 80;
export const printFailedSay = "I couldn't get to the print list.";
export const printGuestSay = "The hub's in guest mode, so the print list stays as it is.";
export const printNotFoundSay = "I can't find that on the print list. Say what's on the print list to hear it.";
export const printEmptySay = "There's nothing on the print list.";
export const printAllMadeSay = "Everything on the print list has been made.";
export const printLongSay = "That's too long for the print list. Give me the short version.";
export const printFullSay = "The print list is full. Take something off it first.";
export const printHubOffNote = "the print list is the hub's, so put JARVIS_API_TOKEN in api/.env and start Jarvis again with bash host/jarvis.sh";

const which = `(?:the|my|our) (?:${printListNames.join("|")}) list`;
const adding = new RegExp(`^(?:add|put|stick|pop) (.+?) (?:to|on|onto) ${which}$`);
const addingAsSaid = new RegExp(`\\b(?:add|put|stick|pop)\\s+(.+?)[\\s,]+(?:to|on|onto)\\s+(?:the|my|our)\\s+(?:${printListNames.join("|").replace(/ /g, "[\\s-]+")})\\s+list\\b`, "i");
const reading = new RegExp(`^(?:(?:what's|what is|whats) (?:on|left on|next on)|read|read out|read me|tell me|give me|what have i got on) ${which}(?: so far| at the moment| today)?$`);
const removing = new RegExp(`^(?:take|remove|delete|scratch) (.+?) (?:off|off of|from) ${which}$`);
const ticking = new RegExp(`^(?:(?:tick|cross|strike) off (.+?) (?:on|from)|(?:tick|cross|strike) (.+?) (?:off|off of|from)|mark (.+?) (?:as )?(?:made|printed|done) on) ${which}$`);
const pronouns = /^(?:it|that|this|them|those|these|something|one|that one|this one|everything|all of it)$/i;

function flat(said: string): string {
  return requestIn(said).replace(/\bto-print\b/g, "to print").replace(/\b3-d\b|\bthree d\b/g, "3d");
}

function thing(words: string | undefined): string | null {
  const kept = (words ?? "").replace(/\s+/g, " ").trim();
  return kept === "" || pronouns.test(kept) ? null : kept;
}

function alone(said: string): PrintWord | null {
  const request = flat(said);
  if (reading.test(request)) return { kind: "read" };
  if (adding.test(request)) {
    const words = thing(addingAsSaid.exec(said)?.[1] ?? adding.exec(request)?.[1]);
    return words === null ? null : { kind: "add", words };
  }
  const ticked = ticking.exec(request);
  if (ticked !== null) {
    const words = thing((ticked[1] ?? ticked[2] ?? ticked[3] ?? "").replace(/^the (?=\S)/, ""));
    return words === null ? null : { kind: "tick", words };
  }
  const removed = removing.exec(request);
  if (removed !== null) {
    const words = thing(removed[1].replace(/^the (?=\S)/, ""));
    return words === null ? null : { kind: "remove", words };
  }
  return null;
}

export function printWordIn(said: string): PrintWord | null {
  const whole = alone(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null ? null : alone(last);
}

function speakable(text: string): string {
  return [...text.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800]+/gu, " ").replace(/\s+/g, " ").trim()].slice(0, printWordsMost).join("");
}

export function readPrintHeld(fields: Record<string, unknown>): PrintHeld[] | "guest" | null {
  if (fields.guest === true) return "guest";
  if (!Array.isArray(fields.items)) return null;
  const items: PrintHeld[] = [];
  for (const one of fields.items as unknown[]) {
    const { id, text, done } = (typeof one === "object" && one !== null ? one : {}) as Record<string, unknown>;
    if (typeof id !== "string" || !/^[0-9a-f]{8}$/.test(id) || typeof text !== "string" || (done !== null && typeof done !== "string")) return null;
    const words = speakable(text);
    if (words !== "") items.push({ id, text: words, done: done !== null });
  }
  return items;
}

function joined(parts: readonly string[]): string {
  return parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export function printListSaid(items: readonly PrintHeld[]): string {
  const left = items.filter((item) => !item.done);
  if (items.length === 0) return printEmptySay;
  if (left.length === 0) return printAllMadeSay;
  const first = left.slice(0, printSpokenMost).map((item) => item.text);
  const more = left.length - first.length;
  return more > 0 ? `On the print list: ${first.join(", ")}, and ${more} more.` : `On the print list: ${joined(first)}.`;
}

export async function onPrintWord(token: string | null, word: PrintWord, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  if (token === null) return { say: failed(printFailedSay, hubToolsOffWhy), note: printHubOffNote };
  const headers = { Authorization: `Bearer ${token}` };
  const sending = { ...headers, "content-type": "application/json" };
  const refusal = (status: number, fields: Record<string, unknown>): CodeWordReply => {
    if (status === 409 && typeof fields.error === "string" && fields.error.includes("guest mode")) return { say: printGuestSay };
    return { say: failed(printFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  };
  try {
    if (word.kind === "add") {
      if ([...word.words].length > printWordsMost) return { say: printLongSay };
      const { status, fields } = await hubAsk("/print-list", { method: "POST", headers: sending, body: JSON.stringify({ text: word.words }) }, signal, url);
      if (status === 200 && fields.again === true) return { say: "That's on the print list already." };
      if (status === 201) return { say: `On the print list: ${word.words}.`, note: "added 1" };
      if (status === 409 && typeof fields.error === "string" && fields.error.includes("full")) return { say: printFullSay };
      return refusal(status, fields);
    }
    const { status, fields } = await hubAsk("/print-list", { headers }, signal, url);
    if (status !== 200) return refusal(status, fields);
    const items = readPrintHeld(fields);
    if (items === "guest") return { say: printGuestSay };
    if (items === null) return { say: failed(printFailedSay, hubOddWhy), note: "the hub's reply wasn't its print list" };
    if (word.kind === "read") return { say: printListSaid(items), note: `${items.length} on it` };
    const found = matchHeld(word.kind === "tick" ? items.filter((item) => !item.done) : items, word.words);
    if (found === "none") return { say: printNotFoundSay };
    if (found === "several") return { say: "More than one thing on the print list matches that. Say a little more of it." };
    const changed = word.kind === "tick" ? await hubAsk(`/print-list/${found.id}/done`, { method: "POST", headers: sending, body: JSON.stringify({ done: true }) }, signal, url) : await hubAsk(`/print-list/${found.id}`, { method: "DELETE", headers }, signal, url);
    if (changed.status !== 200) return refusal(changed.status, changed.fields);
    return { say: word.kind === "tick" ? `Ticked as made: ${found.text}.` : `Off the print list: ${found.text}.`, note: word.kind === "tick" ? "ticked 1" : "removed 1" };
  } catch (error) {
    return { say: failed(printFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export function printDoes(word: PrintWord): string {
  if (word.kind === "add") return `put "${word.words}" on the print list`;
  if (word.kind === "read") return "read your print list";
  return word.kind === "tick" ? "tick that as made on the print list" : "take that off the print list";
}
