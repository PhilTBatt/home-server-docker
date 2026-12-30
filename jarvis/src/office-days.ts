import { errorOf, hubAsk, lastSentenceOf, londonStamp, nightEndsHour, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";

export type OfficeWord = { when: "today" | "tomorrow"; office: boolean };

export const goingIn = ["i'm going in", "im going in", "i am going in", "i'm going into the office", "im going into the office", "i am going into the office", "i'm going to the office", "i am going to the office", "i'm in the office", "i am in the office", "i'm working in the office", "i am working in the office"];
export const stayingHome = ["i'm working from home", "im working from home", "i am working from home", "i'm wfh", "i am wfh", "i'm not going in", "im not going in", "i am not going in", "i'm not going into the office", "i am not going into the office", "i'm staying home", "i am staying home", "i'm at home", "i am at home"];

function wordIn(said: string): OfficeWord | null {
  const request = requestIn(said);
  const match = /^(.+) (today|tomorrow)$/.exec(request);
  if (match === null) return null;
  const when = match[2] as OfficeWord["when"];
  if (goingIn.includes(match[1])) return { when, office: true };
  if (stayingHome.includes(match[1])) return { when, office: false };
  return null;
}

export function officeWordIn(said: string): OfficeWord | null {
  if (/\?\s*$/.test(said)) return null;
  const whole = wordIn(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null || /\?\s*$/.test(last) ? null : wordIn(last);
}

function weekdayAt(year: number, month: number, day: number): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long" }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function saidDay(when: OfficeWord["when"], now: Date): { when: OfficeWord["when"]; name: string } {
  const stamp = londonStamp(now);
  const meant = when === "tomorrow" && Number(stamp.slice(11, 13)) < nightEndsHour ? "today" : when;
  const [year, month, day] = stamp.slice(0, 10).split("-").map(Number);
  return { when: meant, name: weekdayAt(year, month, meant === "tomorrow" ? day + 1 : day) };
}

export function dayNamed(date: unknown, otherwise: string): string {
  const match = typeof date === "string" ? /^(\d{4})-(\d\d)-(\d\d)$/.exec(date) : null;
  return match === null ? otherwise : weekdayAt(Number(match[1]), Number(match[2]), Number(match[3]));
}

export function officeDoes(word: OfficeWord, now: Date): string {
  return `make ${saidDay(word.when, now).name} ${word.office ? "an office day" : "a home day"}`;
}

export const officeFailedSay = "I couldn't change your office day.";
export const officeOffNote = "office days are off in the hub, so set OFFICE_DAYS in api/.env, like tue,thu, and restart the hub";

export function officeSay(name: string, office: boolean, changed: boolean, trains = false): string {
  if (!changed) return `${name}'s already ${office ? "an office day" : "a home day"}.`;
  return office ? `${name} is an office day.${trains ? " Your trains will be watched." : ""}` : `${name} is a home day. No trains.`;
}

export async function setOfficeDay(token: string | null, word: OfficeWord, signal: AbortSignal, url = hubApiUrl, now = new Date()): Promise<CodeWordReply> {
  if (token === null) return { say: failed(officeFailedSay, hubToolsOffWhy), note: "office days go through the hub, so put JARVIS_API_TOKEN in api/.env and start Jarvis again with bash host/jarvis.sh" };
  try {
    const { status, fields } = await hubAsk("/office-days/one-off", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ when: word.when, office: word.office, said: true }) }, signal, url);
    if (status === 404 && fields.error === "Office days are switched off") return { say: failed(officeFailedSay, offInHubWhy), note: officeOffNote };
    if (status !== 200 || typeof fields.changed !== "boolean") return { say: failed(officeFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
    return { say: officeSay(dayNamed((fields.day as { day?: unknown } | null | undefined)?.day, saidDay(word.when, now).name), word.office, fields.changed, fields.trains === true) };
  } catch (error) {
    return { say: failed(officeFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export async function officeToday(token: string, signal: AbortSignal, url = hubApiUrl): Promise<boolean | null> {
  try {
    const { status, fields } = await hubAsk("/office-days", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
    if (status !== 200) return null;
    const today = fields.today;
    if (typeof today !== "object" || today === null) return null;
    const office = (today as Record<string, unknown>).office;
    return typeof office === "boolean" ? office : null;
  } catch {
    return null;
  }
}

export function onOfficeDays(token: string, train: (signal: AbortSignal) => Promise<string | null>, url = hubApiUrl): (signal: AbortSignal) => Promise<string | null> {
  return async (signal) => ((await officeToday(token, signal, url)) === false ? null : train(signal));
}
