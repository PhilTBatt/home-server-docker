import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";

export type DayOffWhen = "today" | "tomorrow";
export type DayOffWord = { when: DayOffWhen | null; off: boolean };
export type DayOffAct = (word: DayOffWord, signal: AbortSignal) => Promise<CodeWordReply>;

export const dayOffWords = ["i'm off", "im off", "i am off", "i'm having a day off", "i am having a day off", "i'm taking a day off", "i am taking a day off", "day off", "i've got a day off", "i have a day off", "i'm off sick", "im off sick", "i am off sick", "i'm ill", "i am ill", "i'm sick", "i am sick", "i'm not working", "i am not working"];
export const dayOffUndoWords = ["cancel my day off", "cancel the day off", "i'm not off after all", "i am not off after all", "i'm working after all", "i am working after all"];

export const dayOffFailedSay = "I couldn't set your day off.";
export const dayOffNothingSay = "Neither the morning nor office days are on in the hub, so there's nothing for a day off to turn off.";
export const noDayOffSay = "You haven't got a day off set.";
export const dayOffOfficeFailedSay = "But I couldn't change your office days, so train alerts and office nudges may still come.";
export const dayOffOfficeBackFailedSay = "But I couldn't put your office day back.";

function wordIn(said: string): DayOffWord | null {
  const request = requestIn(said);
  const timed = /^(.+) (today|tomorrow)$/.exec(request);
  if (timed !== null) {
    const when = timed[2] as DayOffWhen;
    if (dayOffWords.includes(timed[1])) return { when, off: true };
    if (dayOffUndoWords.includes(timed[1])) return { when, off: false };
    return null;
  }
  return dayOffUndoWords.includes(request) ? { when: null, off: false } : null;
}

export function dayOffWordIn(said: string): DayOffWord | null {
  if (/\?\s*$/.test(said)) return null;
  const whole = wordIn(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null || /\?\s*$/.test(last) ? null : wordIn(last);
}

export function dayOffDoes(word: DayOffWord): string {
  if (word.off) return `make ${word.when ?? "today"} a day off: no morning alarm, train alerts or office nudges`;
  return word.when === null ? "call off your day off" : `call off ${word.when}'s day off`;
}

export function dayOffSay(when: DayOffWhen, off: boolean, parts: { morning: boolean; office: boolean }, changed: boolean): string {
  const name = when === "today" ? "Today" : "Tomorrow";
  if (!changed) return off ? `${name}'s already a day off.` : `${name} wasn't a day off.`;
  const turned = [parts.morning ? "morning alarm" : null, parts.office ? "train alerts or office nudges" : null].filter((part) => part !== null);
  if (off) return `Got it, ${when}'s a day off: no ${turned.join(" and no ")}.`;
  return `Okay, ${when} isn't a day off any more.${parts.morning ? " The morning's back on." : ""}`;
}

type Ask = (path: string, init: RequestInit, signal: AbortSignal, url: string) => Promise<{ status: number; fields: Record<string, unknown> }>;

export function createDayOff(token: string, url = hubApiUrl, ask: Ask = hubAsk): DayOffAct {
  const madeHome = new Set<string>();
  const post = (path: string, body: unknown, signal: AbortSignal) => ask(path, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }, signal, url);
  const offNow = async (signal: AbortSignal): Promise<{ today: boolean; tomorrow: boolean } | null> => {
    const { status, fields } = await ask("/morning", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
    if (status !== 200) return null;
    return { today: fields.dayOff === true, tomorrow: fields.offTomorrow === true };
  };
  const madeWhen = async (signal: AbortSignal): Promise<DayOffWhen | null> => {
    if (madeHome.size === 0) return null;
    const view = await ask("/office-days", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
    if (view.status !== 200) return null;
    for (const when of ["today", "tomorrow"] as const) {
      const day = view.fields[when] as Record<string, unknown> | undefined;
      if (typeof day?.day === "string" && madeHome.has(day.day)) return when;
    }
    return null;
  };
  return async (word, signal) => {
    try {
      let when = word.when;
      if (when === null) {
        const now = await offNow(signal);
        when = now?.today === true ? "today" : now?.tomorrow === true ? "tomorrow" : await madeWhen(signal);
        if (when === null) return { say: noDayOffSay, note: now === null ? "the hub's morning is off, and I made no office day a home day, so there was no day off to find" : "no day off was set for today or tomorrow" };
      }
      const morning = await post("/morning/off", { when, off: word.off }, signal);
      const morningOn = morning.status === 200 && typeof morning.fields.changed === "boolean";
      if (!morningOn && !(morning.status === 404 && morning.fields.error === "The morning is switched off")) return { say: dayOffFailedSay, note: `the hub's morning said: ${errorOf(morning.fields, morning.status)}` };
      const settled = when;
      const officeFailed = (note: string): CodeWordReply =>
        morningOn && morning.fields.changed === true ? { say: `${dayOffSay(settled, word.off, { morning: true, office: false }, true)} ${word.off ? dayOffOfficeFailedSay : dayOffOfficeBackFailedSay}`, note } : { say: dayOffFailedSay, note };
      let officeOn = false;
      let officeChanged = false;
      const view = await ask("/office-days", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
      if (view.status === 200) {
        officeOn = true;
        const day = view.fields[when] as Record<string, unknown> | undefined;
        const date = typeof day?.day === "string" ? day.day : null;
        if (word.off && day?.office === true && date !== null) {
          const set = await post("/office-days/one-off", { when, office: false }, signal);
          if (set.status !== 200) return officeFailed(`the hub's office days said: ${errorOf(set.fields, set.status)}`);
          madeHome.add(date);
          officeChanged = true;
        } else if (!word.off && date !== null && madeHome.has(date)) {
          const set = await post("/office-days/one-off", { when, office: true }, signal);
          if (set.status !== 200) return officeFailed(`the hub's office days said: ${errorOf(set.fields, set.status)}`);
          madeHome.delete(date);
          officeChanged = true;
        }
      } else if (!(view.status === 404 && view.fields.error === "Office days are switched off")) return officeFailed(`the hub's office days said: ${errorOf(view.fields, view.status)}`);
      if (!morningOn && !officeOn) return { say: dayOffNothingSay, note: "set MORNING=on with MORNING_AT, or OFFICE_DAYS, in api/.env for a day off to change anything" };
      const changed = (morningOn && morning.fields.changed === true) || officeChanged;
      return { say: dayOffSay(when, word.off, { morning: morningOn, office: officeOn }, changed) };
    } catch (error) {
      return { say: dayOffFailedSay, note: `couldn't reach the hub: ${reasonOf(error)}` };
    }
  };
}
