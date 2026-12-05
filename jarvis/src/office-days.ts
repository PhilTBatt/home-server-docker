import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";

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

export const officeFailedSay = "I couldn't change your office day.";
export const officeOffNote = "office days are off in the hub, so set OFFICE_DAYS in api/.env, like tue,thu, and restart the hub";

function dayWords(when: OfficeWord["when"]): string {
  return when === "today" ? "Today" : "Tomorrow";
}

export function officeSay(word: OfficeWord, changed: boolean, trains = false): string {
  if (!changed) return word.office ? `${dayWords(word.when)}'s already an office day.` : `${dayWords(word.when)}'s already a home day.`;
  return word.office ? `Got it, ${word.when} is an office day.${trains ? " Your trains will be watched." : ""}` : `Got it, ${word.when} is a home day. No trains.`;
}

export async function setOfficeDay(token: string | null, word: OfficeWord, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  if (token === null) return { say: officeFailedSay, note: "office days go through the hub, so set JARVIS_HUB_TOOLS=on in jarvis/.env" };
  try {
    const { status, fields } = await hubAsk("/office-days/one-off", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ when: word.when, office: word.office }) }, signal, url);
    if (status === 404 && fields.error === "Office days are switched off") return { say: officeFailedSay, note: officeOffNote };
    if (status !== 200 || typeof fields.changed !== "boolean") return { say: officeFailedSay, note: `the hub said: ${errorOf(fields, status)}` };
    return { say: officeSay(word, fields.changed, fields.trains === true) };
  } catch (error) {
    return { say: officeFailedSay, note: `couldn't reach the hub: ${reasonOf(error)}` };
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
