import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubSilentWhy, hubToolsOffWhy } from "./manner.js";
import { tidyPrintName, tookSay } from "./print-news.js";

export type PrinterWord = { kind: "status" } | { kind: "what" } | { kind: "when" } | { kind: "needs" } | { kind: "light"; on: boolean };

export const statusWords = ["how's the print", "how is the print", "how's the print going", "how is the print going", "how's the print doing", "how is the print doing", "how's the printer", "how is the printer", "how's the printer doing", "how is the printer doing", "how's my print", "how is my print", "is the print done", "is the print finished", "has the print finished"];
export const whatWords = ["what's printing", "what is printing", "what am i printing", "what's on the printer", "what is on the printer", "what's the printer printing", "what is the printer printing", "what's the printer doing", "what is the printer doing"];
export const whenWords = ["when will it be done", "when will the print be done", "when will the print finish", "when will the print be finished", "when's the print done", "when is the print done", "when does the print finish", "how long is left on the print", "how long has the print got left", "how long until the print's done", "how long until the print is done"];
export const needsWords = ["what does the printer need", "what does my printer need", "does the printer need anything", "does the printer need any upkeep", "what upkeep does the printer need", "is any printer upkeep due", "what printer upkeep is due", "what maintenance does the printer need", "does the printer need any maintenance"];
export const lightOnWords = ["turn the printer light on", "turn on the printer light", "turn the printer's light on", "turn on the printer's light", "switch the printer light on", "switch on the printer light", "printer light on", "put the printer light on"];
export const lightOffWords = ["turn the printer light off", "turn off the printer light", "turn the printer's light off", "turn off the printer's light", "switch the printer light off", "switch off the printer light", "printer light off"];

export const printerFailedSay = "I couldn't get to the printer.";
export const printerOffSay = "The printer is switched off on the hub.";
export const printerLockedSay = "The hub's locked down, so the printer is left alone.";
export const printerGuestSay = "The printer isn't available in guest mode.";
export const printerModeSay = "The printer only takes that in LAN Only with Developer Mode.";
export const printerNotConnectedSay = "The hub isn't connected to the printer just now.";
export const nothingPrintingSay = "Nothing's printing.";
export const nothingNeededSay = "The printer needs nothing just now.";
export const upkeepUnknownSay = "The hub didn't say what the printer needs.";

function alone(said: string): PrinterWord | null {
  const request = requestIn(said);
  if (statusWords.includes(request)) return { kind: "status" };
  if (whatWords.includes(request)) return { kind: "what" };
  if (whenWords.includes(request)) return { kind: "when" };
  if (needsWords.includes(request)) return { kind: "needs" };
  if (lightOnWords.includes(request)) return { kind: "light", on: true };
  if (lightOffWords.includes(request)) return { kind: "light", on: false };
  return null;
}

export function printerWordIn(said: string): PrinterWord | null {
  const whole = alone(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null ? null : alone(last);
}

export type PrinterSeen = { guest: boolean; live: boolean; state: string | null; stage: string | null; percent: number | null; layer: number | null; layers: number | null; minutesLeft: number | null; doneAt: string | null; name: string | null; fault: string | null; endedClock: string | null; upkeep: { due: string[]; soon: string[] } | null };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function count(value: unknown, most: number): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= most ? value : null;
}

function jobs(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 40) return null;
  return value.every((one) => typeof one === "string" && /^[A-Za-z' -]{3,60}$/.test(one)) ? (value as string[]) : null;
}

export function readUpkeep(value: unknown): PrinterSeen["upkeep"] {
  if (!isObject(value)) return null;
  const due = jobs(value.due);
  const soon = jobs(value.soon);
  return due === null || soon === null ? null : { due, soon };
}

export function readPrinter(fields: Record<string, unknown>): PrinterSeen | null {
  if (typeof fields.live !== "boolean") return null;
  const blank: PrinterSeen = { guest: fields.guest === true, live: fields.live, state: null, stage: null, percent: null, layer: null, layers: null, minutesLeft: null, doneAt: null, name: null, fault: null, endedClock: null, upkeep: readUpkeep(fields.upkeep) };
  const printer = fields.printer;
  if (!isObject(printer)) return blank;
  if (typeof printer.state !== "string" || !["idle", "preparing", "printing", "paused", "finished", "failed", "unknown"].includes(printer.state)) return null;
  const named = typeof printer.name === "string" ? printer.name : typeof printer.file === "string" ? printer.file : null;
  const name = named === null ? null : tidyPrintName(named);
  const faults = Array.isArray(printer.errors) ? printer.errors.filter((one) => isObject(one) && typeof one.text === "string" && one.level !== "info" && /^[\w .,'()-]{1,200}$/.test(one.text)) : [];
  return {
    ...blank,
    state: printer.state,
    stage: typeof printer.stage === "string" && /^[a-z ]{1,60}$/.test(printer.stage) ? printer.stage : null,
    percent: count(printer.percent, 100),
    layer: count(printer.layer, 100_000),
    layers: count(printer.layers, 100_000),
    minutesLeft: count(printer.minutesLeft, 100_000),
    doneAt: typeof printer.doneAt === "string" && Number.isFinite(Date.parse(printer.doneAt)) ? printer.doneAt : null,
    name: name === null || name === "" ? null : name,
    fault: faults.length === 0 ? null : String((faults[0] as Record<string, unknown>).text),
    endedClock: typeof fields.endedClock === "string" && /^\d{2}:\d{2}$/.test(fields.endedClock) ? fields.endedClock : null,
  };
}

const londonTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "numeric", minute: "2-digit", hourCycle: "h23" });
const londonDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" });

export function clockSaid(hour: number, minute: number): string {
  const half = hour < 12 ? "in the morning" : hour < 18 ? "in the afternoon" : "in the evening";
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  if (hour === 0 && minute === 0) return "midnight";
  if (hour === 12 && minute === 0) return "midday";
  if (hour < 5) return minute === 0 ? `${twelve} at night` : `${twelve}:${String(minute).padStart(2, "0")} at night`;
  return minute === 0 ? `${twelve} ${half}` : `${twelve}:${String(minute).padStart(2, "0")} ${half}`;
}

export function doneSaid(doneAt: string, now: Date): string {
  const done = new Date(doneAt);
  const [hour, minute] = londonTime.format(done).split(":").map(Number);
  const days = Math.round((Date.parse(`${londonDay.format(done)}T12:00:00Z`) - Date.parse(`${londonDay.format(now)}T12:00:00Z`)) / 86_400_000);
  const clock = clockSaid(hour, minute);
  return days <= 0 ? `at ${clock}` : days === 1 ? `at ${clock} tomorrow` : `at ${clock} in ${days} days`;
}

function endedSaid(clock: string | null): string {
  if (clock === null) return "";
  const [hour, minute] = clock.split(":").map(Number);
  return ` at ${clockSaid(hour, minute)}`;
}

function called(seen: PrinterSeen): string {
  return seen.name === null ? "The print" : `The print of ${seen.name}`;
}

function progress(seen: PrinterSeen): string {
  const percent = seen.percent === null ? "" : `${seen.percent} percent done`;
  const layers = seen.layer !== null && seen.layers !== null && seen.layers > 0 ? `on layer ${Math.min(seen.layer, seen.layers)} of ${seen.layers}` : "";
  return [percent, layers].filter((one) => one !== "").join(", ");
}

function finishing(seen: PrinterSeen, now: Date): string {
  if (seen.doneAt === null || seen.minutesLeft === null) return "";
  return `It should be done ${doneSaid(seen.doneAt, now)}, in ${seen.minutesLeft < 1 ? "under a minute" : `about ${tookSay(seen.minutesLeft)}`}.`;
}

function listed(titles: readonly string[]): string {
  const names = titles.map((title) => title.charAt(0).toLowerCase() + title.slice(1));
  const shown = names.slice(0, 3);
  const rest = names.length - shown.length;
  if (rest > 0) return `${shown.join(", ")}, and ${rest} more`;
  return shown.length <= 1 ? (shown[0] ?? "") : `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

export function upkeepSaid(upkeep: PrinterSeen["upkeep"]): string {
  if (upkeep === null) return upkeepUnknownSay;
  if (upkeep.due.length === 0 && upkeep.soon.length === 0) return nothingNeededSay;
  const due = upkeep.due.length === 0 ? "" : `It's time to ${listed(upkeep.due)}.`;
  const soon = upkeep.soon.length === 0 ? "" : `${due === "" ? "Nothing's due yet, but soon" : "Soon"} it'll be time to ${listed(upkeep.soon)}.`;
  return `${[due, soon].filter((one) => one !== "").join(" ")} The steps are on the Workshop page.`;
}

export function printerSaid(word: Exclude<PrinterWord, { kind: "light" }>, seen: PrinterSeen, now: Date): string {
  if (seen.guest) return printerGuestSay;
  if (word.kind === "needs") return upkeepSaid(seen.upkeep);
  if (seen.state === null || seen.state === "unknown") return seen.live ? "The printer hasn't said what it's doing yet." : printerNotConnectedSay;
  const stale = seen.live ? "" : " That's the last I saw: the hub isn't connected to it just now.";
  const fault = seen.fault === null ? "" : ` The printer says: ${seen.fault}${/[.!?]$/.test(seen.fault) ? "" : "."}`;
  if (seen.state === "idle") return `${word.kind === "status" ? "The printer's idle." : nothingPrintingSay}${stale}`;
  if (seen.state === "finished") return `${called(seen)} has finished${endedSaid(seen.endedClock)}.${stale}`;
  if (seen.state === "failed") return `${called(seen)} failed${endedSaid(seen.endedClock)}.${fault}${stale}`;
  if (word.kind === "when") {
    if (seen.state === "paused") return `It's paused, so it won't finish until it's resumed.${stale}`;
    const when = finishing(seen, now);
    return `${when === "" ? "The printer hasn't said how long is left." : when}${stale}`;
  }
  if (word.kind === "what") {
    const doing = seen.state === "paused" ? "paused" : seen.state === "preparing" ? "getting ready" : "printing";
    const about = progress(seen);
    return `${seen.name === null ? `It's ${doing}, but it hasn't given the file a name.` : `It's ${doing} ${seen.name}.`}${about === "" ? "" : ` It's ${about}.`}${stale}`;
  }
  const about = progress(seen);
  if (seen.state === "paused") return `${called(seen)} is paused${about === "" ? "" : `, ${about}`}.${fault}${stale}`;
  if (seen.state === "preparing") return `${called(seen)} is getting ready${seen.stage === null ? "" : `: ${seen.stage}`}.${fault}${stale}`;
  const when = finishing(seen, now);
  return `${called(seen)} is ${about === "" ? "printing" : about}.${when === "" ? "" : ` ${when}`}${fault}${stale}`;
}

export function refusalSaid(status: number, fields: Record<string, unknown>): string | null {
  if (status === 404 && typeof fields.error === "string" && /switched off/i.test(fields.error)) return printerOffSay;
  if (status === 423) return printerLockedSay;
  if (status === 409 && fields.why === "refused") return printerModeSay;
  if (status === 409 && typeof fields.error === "string" && /guest mode/i.test(fields.error)) return printerGuestSay;
  if (status === 503 || status === 504) return printerNotConnectedSay;
  return null;
}

export async function onPrinterWord(token: string | null, word: PrinterWord, signal: AbortSignal, now = new Date(), url = hubApiUrl): Promise<CodeWordReply> {
  if (token === null) return { say: failed(printerFailedSay, hubToolsOffWhy), note: "the printer is the hub's, so put JARVIS_API_TOKEN in api/.env and start Jarvis again with bash host/jarvis.sh" };
  const headers = { Authorization: `Bearer ${token}` };
  try {
    if (word.kind === "light") {
      const { status, fields } = await hubAsk("/printer/light", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ on: word.on }) }, signal, url);
      if (status === 200 && fields.sent === true) return { say: `The printer's light is ${word.on ? "on" : "off"}.` };
      const refused = refusalSaid(status, fields);
      return refused === null ? { say: failed(printerFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` } : { say: refused };
    }
    const { status, fields } = await hubAsk("/printer", { headers }, signal, url);
    const refused = status === 200 ? null : refusalSaid(status, fields);
    if (refused !== null) return { say: refused };
    const seen = status === 200 ? readPrinter(fields) : null;
    if (seen === null) return { say: failed(printerFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
    return { say: printerSaid(word, seen, now) };
  } catch (error) {
    return { say: failed(printerFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export function printerDoes(word: PrinterWord): string {
  if (word.kind === "light") return `switch the printer's light ${word.on ? "on" : "off"}`;
  return { status: "tell you how the print's doing", what: "tell you what's printing", when: "tell you when the print will be done", needs: "tell you what upkeep the printer needs" }[word.kind];
}
