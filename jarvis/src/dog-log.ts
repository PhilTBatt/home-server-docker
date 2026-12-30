import { errorOf, hubAsk, hubOffNote, reasonOf, type CodeWordReply } from "./code-words.js";
import type { DogThing } from "./dog-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";

export type DogLast = { last: string | null; by: "phone" | "voice" | null; today: number };
export type DogView = { day: string; fed: DogLast; walked: DogLast };

export const dogLogOffNote = "the hub says its dog log is off, and it's built in now, so the hub needs updating";
const hubDogLogOff = /^The dog log is switched off(?:$|:)/;
const loggedFailed: Record<DogThing, string> = { fed: "I couldn't note that the dogs were fed.", walked: "I couldn't note that the dogs were walked." };
const askFailed = "I couldn't check the dog log.";

function londonParts(at: Date): { day: string; time: string; weekday: string } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at).map((part) => [part.type, part.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, weekday: parts.weekday };
}

function lastOf(value: unknown): DogLast | null {
  if (typeof value !== "object" || value === null) return null;
  const { last, by, today } = value as Record<string, unknown>;
  if (!(last === null || (typeof last === "string" && Number.isFinite(Date.parse(last))))) return null;
  if (!(by === null || by === "phone" || by === "voice")) return null;
  if (typeof today !== "number" || !Number.isSafeInteger(today) || today < 0) return null;
  return { last, by, today };
}

export function readDogView(fields: Record<string, unknown>): DogView | null {
  const fed = lastOf(fields.fed);
  const walked = lastOf(fields.walked);
  if (typeof fields.day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(fields.day) || fed === null || walked === null) return null;
  return { day: fields.day, fed, walked };
}

const byWords = { phone: "logged from the phone", voice: "logged by voice" } as const;

export function spokenDogs(what: DogThing, view: DogView, now: Date): CodeWordReply {
  const done = view[what];
  if (done.last === null) return { say: what === "fed" ? "Nobody's logged feeding the dogs this past week." : "Nobody's logged walking the dogs this past week.", note: "the dog log only knows what's been logged" };
  const at = londonParts(new Date(done.last));
  const daysBack = Math.round((Date.parse(`${londonParts(now).day}T00:00:00Z`) - Date.parse(`${at.day}T00:00:00Z`)) / 86_400_000);
  const today = daysBack === 0;
  const times = done.today > 1 ? `, ${done.today} times today` : "";
  const note = done.by === null ? undefined : byWords[done.by];
  if (today) return { say: `Yes, the dogs were ${what} at ${at.time}${times}.`, ...(note === undefined ? {} : { note }) };
  return { say: `Not today. They were last ${what} ${daysBack === 1 ? "yesterday" : daysBack === 7 ? "a week ago" : `on ${at.weekday}`} at ${at.time}.`, ...(note === undefined ? {} : { note }) };
}

export async function logDogs(token: string | null, what: DogThing, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  if (token === null) return { say: failed(loggedFailed[what], hubToolsOffWhy), note: hubOffNote };
  try {
    const { status, fields } = await hubAsk("/dogs", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ what, by: "voice" }) }, signal, url);
    if (status === 201) return { say: what === "fed" ? "Noted, the dogs have been fed." : "Noted, the dogs have been walked." };
    if (status === 200) return { say: "I'd already noted that." };
    if (status === 404 && typeof fields.error === "string" && hubDogLogOff.test(fields.error)) return { say: failed(loggedFailed[what], offInHubWhy), note: dogLogOffNote };
    return { say: failed(loggedFailed[what], hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: failed(loggedFailed[what], hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export async function askDogs(token: string | null, what: DogThing, signal: AbortSignal, url = hubApiUrl, now = () => new Date()): Promise<CodeWordReply> {
  if (token === null) return { say: failed(askFailed, hubToolsOffWhy), note: hubOffNote };
  try {
    const { status, fields } = await hubAsk("/dogs", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
    if (status === 404 && typeof fields.error === "string" && hubDogLogOff.test(fields.error)) return { say: failed(askFailed, offInHubWhy), note: dogLogOffNote };
    if (status !== 200) return { say: failed(askFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
    const view = readDogView(fields);
    return view === null ? { say: failed(askFailed, hubOddWhy), note: "the hub's reply wasn't a dog log" } : spokenDogs(what, view, now());
  } catch (error) {
    return { say: failed(askFailed, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export function dogCodeWords(on: boolean, token: string | null, url = hubApiUrl): { dogs?: (what: DogThing, asked: boolean, signal: AbortSignal) => Promise<CodeWordReply> } {
  if (!on) return {};
  return { dogs: (what, asked, signal) => (asked ? askDogs(token, what, signal, url) : logDogs(token, what, signal, url)) };
}
