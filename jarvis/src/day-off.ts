import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { dayNamed, officeOffNote, officeSay, saidDay } from "./office-days.js";
import { failed, hubErrorWhy, hubSilentWhy } from "./manner.js";

export type DayOffWhen = "today" | "tomorrow";
export type DayOffWord = { when: DayOffWhen | null; off: boolean; home?: true; alarm?: true };
export type DayOffAct = (word: DayOffWord, signal: AbortSignal) => Promise<CodeWordReply>;

export const dayOffWords = ["i'm off", "im off", "i am off", "i'm having a day off", "i am having a day off", "i'm taking a day off", "i am taking a day off", "day off", "i've got a day off", "i have a day off", "i'm off sick", "im off sick", "i am off sick", "i'm ill", "i am ill", "i'm sick", "i am sick", "i'm not working", "i am not working"];
export const dayOffMoreWords = ["i'm off work", "i am off work", "i'm not at work", "i am not at work", "i'm not in work", "i am not in work", "i've got the day off", "i have the day off", "i'm taking the day off", "i am taking the day off", "i'm having the day off", "i am having the day off", "it's my day off", "it is my day off", "no work for me"];
export const notGoingWords = ["i'm not going into work", "im not going into work", "i am not going into work", "i'm not going in to work", "i am not going in to work", "i'm not going to work", "i am not going to work", "i'm not coming into work", "i am not coming into work", "i won't be going into work", "i will not be going into work", "i'm not going into work after all", "i'm not going to make it into work", "i'm not heading into work", "i am not heading into work"];
export const workAnswers = ["day off", "working from home"] as const;
export const workAskMs = 2 * 60_000;
export const alarmNothingSay = "The morning's switched off in the hub, so there's no alarm to turn off.";
export function alarmOffSay(name: string, changed: boolean): string {
  return changed ? `${name}'s morning alarm is off. Say cancel my day off to put it back.` : `${name}'s morning alarm was already off.`;
}
export const homeNothingSay = "Office days aren't on in the hub, so there's no office day to turn into a home day.";
export const dayOffUndoWords = ["cancel my day off", "cancel the day off", "i'm not off after all", "i am not off after all", "i'm working after all", "i am working after all"];

export const dayOffFailedSay = "I couldn't set your day off.";
export const dayOffNothingSay = "Neither the morning nor office days are on in the hub, so there's nothing for a day off to turn off.";
export const noDayOffSay = "You haven't got a day off set.";
export const dayOffOfficeFailedSay = "But I couldn't change your office days, so train alerts and office nudges may still come.";
export const dayOffOfficeBackFailedSay = "But I couldn't put your office day back, so it stays a home day.";

const offDay = "(?:a |an )?(?:non[- ]?work(?:ing)? day|day off|off day|day off work)";
const madeOff = new RegExp(`^(?:make|call|set|mark) (today|tomorrow) (?:as |into )?${offDay}$|^(today|tomorrow)(?:'s| is) ${offDay}$|^(?:make|call|set|mark) it ${offDay} (today|tomorrow)$`);

function wordIn(said: string): DayOffWord | null {
  const request = requestIn(said);
  const made = madeOff.exec(request);
  if (made !== null) return { when: (made[1] ?? made[2] ?? made[3]) as DayOffWhen, off: true };
  const timed = /^(.+) (today|tomorrow)$/.exec(request);
  if (timed !== null) {
    const when = timed[2] as DayOffWhen;
    if (dayOffWords.includes(timed[1]) || dayOffMoreWords.includes(timed[1])) return { when, off: true };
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

export type NotGoing = { when: DayOffWhen | null };

function notGoingAlone(said: string): NotGoing | null {
  const request = requestIn(said);
  const timed = /^(.+) (today|tomorrow)$/.exec(request);
  if (timed !== null) return notGoingWords.includes(timed[1]) ? { when: timed[2] as DayOffWhen } : null;
  return notGoingWords.includes(request) ? { when: null } : null;
}

export function notGoingIn(said: string): NotGoing | null {
  if (/\?\s*$/.test(said)) return null;
  const whole = notGoingAlone(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null || /\?\s*$/.test(last) ? null : notGoingAlone(last);
}

export function whenUnsaid(now: Date): DayOffWhen {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" }).format(now));
  return hour < 12 ? "today" : "tomorrow";
}

export function workAskSay(name: string): string {
  return `Is ${name} a day off, or are you working from home?`;
}

export function workAnswerIn(said: string): "off" | "home" | null {
  const request = requestIn(said).replace(/^(?:it's |its |it is |i'm |im |i am |just )/, "").replace(/^(?:a |an |the )/, "");
  if (/^(?:day off|off|off work|off sick|ill|sick|not working|non[- ]?work(?:ing)? day|taking (?:a|the) day off)$/.test(request)) return "off";
  if (/^(?:working from home|work from home|from home|at home|home|wfh|staying home|home day)$/.test(request)) return "home";
  return null;
}

export function notGoingDoes(): string {
  return "ask whether you mean a day off or working from home";
}

export function dayOffDoes(word: DayOffWord, now: Date): string {
  const name = word.when === null ? null : saidDay(word.when, now).name;
  if (word.alarm === true) return `turn off ${name ?? "tomorrow"}'s morning alarm`;
  if (word.home === true) return `make ${name ?? "today"} a home day: no train alerts or office nudges, and the morning alarm stays`;
  if (word.off) return `make ${name ?? "today"} a day off: no morning alarm, train alerts or office nudges`;
  return name === null ? "call off your day off" : `call off ${name}'s day off`;
}

export function dayOffSay(name: string, off: boolean, parts: { morning: boolean; office: boolean }, changed: boolean): string {
  if (!changed) return off ? `${name}'s already a day off.` : `${name} wasn't a day off.`;
  const turned = [parts.morning ? "morning alarm" : null, parts.office ? "train alerts or office nudges" : null].filter((part) => part !== null);
  if (off) return `${name}'s a day off: no ${turned.join(" and no ")}.`;
  return `${name} isn't a day off any more.${parts.morning ? " The morning's back on." : ""}`;
}

class HubTrouble extends Error {}

type Ask = (path: string, init: RequestInit, signal: AbortSignal, url: string) => Promise<{ status: number; fields: Record<string, unknown> }>;

export type HomeDays = { load(): Promise<string[]>; save(days: readonly string[]): Promise<void> };
export const homeDaysFile = fileURLToPath(new URL("../data/day-off-home-days.json", import.meta.url));

export function fileHomeDays(path = homeDaysFile): HomeDays {
  return {
    async load() {
      const value: unknown = await readFile(path, "utf8").then(JSON.parse, () => []);
      return Array.isArray(value) ? value.filter((day): day is string => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)) : [];
    },
    async save(days) {
      const next = `${path}.new`;
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await writeFile(next, `${JSON.stringify(days)}\n`, { mode: 0o600 });
      await rename(next, path);
    },
  };
}

export function createDayOff(token: string, url = hubApiUrl, ask: Ask = hubAsk, now: () => Date = () => new Date(), kept?: HomeDays): DayOffAct {
  const madeHome = new Set<string>();
  let loading: Promise<void> | null = null;
  const loaded = () => (loading ??= (kept?.load() ?? Promise.resolve([])).then((days) => days.forEach((day) => madeHome.add(day)), () => {}));
  const keep = async () => {
    const yesterday = new Date(now().getTime() - 24 * 60 * 60_000).toISOString().slice(0, 10);
    for (const day of madeHome) if (day < yesterday) madeHome.delete(day);
    await kept?.save([...madeHome].sort()).catch(() => {});
  };
  const post = (path: string, body: unknown, signal: AbortSignal) => ask(path, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }, signal, url);
  const offNow = async (signal: AbortSignal): Promise<{ today: boolean; tomorrow: boolean } | null> => {
    const { status, fields } = await ask("/morning", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
    if (status === 404 && fields.error === "The morning is switched off") return null;
    if (status !== 200) throw new HubTrouble(`the hub's morning said: ${errorOf(fields, status)}`);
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
    await loaded();
    try {
      if (word.alarm === true) {
        const day = word.when ?? "tomorrow";
        const set = await post("/morning/off", { when: day, off: true, said: true }, signal);
        if (set.status === 404 && set.fields.error === "The morning is switched off") return { say: alarmNothingSay, note: "set MORNING=on with MORNING_AT in api/.env for there to be an alarm" };
        if (set.status !== 200 || typeof set.fields.changed !== "boolean") return { say: failed(dayOffFailedSay, hubErrorWhy), note: `the hub's morning said: ${errorOf(set.fields, set.status)}` };
        return { say: alarmOffSay(dayNamed(set.fields.day, saidDay(day, now()).name), set.fields.changed) };
      }
      if (word.home === true) {
        const day = word.when ?? "today";
        const set = await post("/office-days/one-off", { when: day, office: false, said: true }, signal);
        if (set.status === 404 && set.fields.error === "Office days are switched off") return { say: homeNothingSay, note: officeOffNote };
        if (set.status !== 200 || typeof set.fields.changed !== "boolean") return { say: failed(dayOffFailedSay, hubErrorWhy), note: `the hub's office days said: ${errorOf(set.fields, set.status)}` };
        return { say: officeSay(dayNamed((set.fields.day as { day?: unknown } | null | undefined)?.day, saidDay(day, now()).name), false, set.fields.changed) };
      }
      let when = word.when === null ? null : saidDay(word.when, now()).when;
      if (when === null) {
        const set = await offNow(signal);
        when = set?.today === true ? "today" : set?.tomorrow === true ? "tomorrow" : await madeWhen(signal);
        if (when === null) return { say: noDayOffSay, note: set === null ? "the hub's morning is off, and I made no office day a home day, so there was no day off to find" : "no day off was set for today or tomorrow" };
      }
      const his = word.when === null ? { when } : { when: word.when, said: true };
      const morning = await post("/morning/off", { ...his, off: word.off }, signal);
      const morningOn = morning.status === 200 && typeof morning.fields.changed === "boolean";
      if (!morningOn && !(morning.status === 404 && morning.fields.error === "The morning is switched off")) return { say: failed(dayOffFailedSay, hubErrorWhy), note: `the hub's morning said: ${errorOf(morning.fields, morning.status)}` };
      const name = dayNamed(morning.fields.day, saidDay(when, now()).name);
      const officeFailed = (note: string): CodeWordReply =>
        morningOn && morning.fields.changed === true ? { say: `${dayOffSay(name, word.off, { morning: true, office: false }, true)} ${word.off ? dayOffOfficeFailedSay : dayOffOfficeBackFailedSay}`, note } : { say: failed(dayOffFailedSay, hubErrorWhy), note };
      let officeOn = false;
      let officeChanged = false;
      const view = await ask("/office-days", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
      if (view.status === 200) {
        officeOn = true;
        const day = view.fields[when] as Record<string, unknown> | undefined;
        const date = typeof day?.day === "string" ? day.day : null;
        if (word.off && day?.office === true && date !== null) {
          const set = await post("/office-days/one-off", { ...his, office: false }, signal);
          if (set.status !== 200) return officeFailed(`the hub's office days said: ${errorOf(set.fields, set.status)}`);
          madeHome.add(date);
          await keep();
          officeChanged = true;
        } else if (!word.off && date !== null && madeHome.has(date)) {
          const set = await post("/office-days/one-off", { ...his, office: true }, signal);
          if (set.status !== 200) return officeFailed(`the hub's office days said: ${errorOf(set.fields, set.status)}`);
          madeHome.delete(date);
          await keep();
          officeChanged = true;
        }
      } else if (!(view.status === 404 && view.fields.error === "Office days are switched off")) return officeFailed(`the hub's office days said: ${errorOf(view.fields, view.status)}`);
      if (!morningOn && !officeOn) return { say: dayOffNothingSay, note: "set MORNING=on with MORNING_AT, or OFFICE_DAYS, in api/.env for a day off to change anything" };
      const changed = (morningOn && morning.fields.changed === true) || officeChanged;
      return { say: dayOffSay(name, word.off, { morning: morningOn, office: officeOn }, changed) };
    } catch (error) {
      if (error instanceof HubTrouble) return { say: failed(dayOffFailedSay, hubErrorWhy), note: error.message };
      return { say: failed(dayOffFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
    }
  };
}
