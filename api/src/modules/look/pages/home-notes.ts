import type { BeszelRead } from "../../beszel/types.js";
import type { BinsCard } from "../../bins/collections.js";
import type { CountdownView } from "../../countdowns/countdowns.js";
import type { DeliveriesCard } from "../../deliveries/deliveries.js";
import type { DisruptionCard } from "../../disruptions/disruptions.js";
import { sinceWords } from "../../forecast/ahead.js";
import { capital } from "../../forecast/words.js";
import type { Reminder } from "../../reminders/reminders.js";
import type { Session } from "../../sessions/sessions.js";
import type { Problem } from "../../system/alerts.js";
import { backupMissing, type BackupState } from "../../system/backup.js";
import { londonNow } from "../../trains/alerts.js";
import type { WallTrainWatch } from "../../watchers/train-card.js";
import { appName, appsFrom } from "../apps.js";
import { clockOf, cut } from "../parts.js";
import type { LookNote } from "../types.js";

export const noteKinds = ["server", "alerts", "backup", "print", "timer", "claude", "train", "bins", "reminder", "parcels", "jarvis", "countdown", "patches"] as const;
export type NoteKind = (typeof noteKinds)[number];
export type StoppedEvent = { at: string; kind: string; facts: Readonly<Record<string, unknown>> };
export type ServerSeen = { state: "ok"; down: string[]; unwell: string[]; running: number; all: number; since: string | null; memoryPct: number | null} | { state: "failed" };
export type Unheard = "alerts" | "backup";
export type HomeNotesRead = {
  unheard?: readonly Unheard[];
  server: ServerSeen | null;
  problems: readonly Problem[] | null;
  backup: BackupState | null;
  backupDays?: number;
  print: { word: string; name: string | null; error: string | null } | null;
  sessions: readonly Session[];
  reminders: readonly Reminder[];
  bins: BinsCard | null;
  parcels: DeliveriesCard | null;
  countdowns: readonly Pick<CountdownView, "name" | "days">[];
  disruption: DisruptionCard | null;
  watched: readonly WallTrainWatch[];
  jarvis: { running: boolean } | null;
  patches?: readonly { name: string; why: string }[];
};

export const whatMost = 80;
export const sinceMost = 80;
export const wholeMost = 220;
export const headMost = 72;
export const reminderAheadMs = 60 * 60_000;
export const timerAheadMs = 24 * 60 * 60_000;
export const lastMinuteMs = 60_000;
export const countdownNear = 7;
export const notesMost = 12;

const dateWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "long" });
const weekdayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long" });

export function namesFrom(ids: readonly string[]): string[] {
  return ids.map((id, index) => (index === 0 ? appName(id) : appName(id).replace(/^The /, "the ")));
}

export function listWords(names: readonly string[], most = 2): string {
  if (names.length === 0) return "";
  if (names.length === 1) return names[0];
  if (names.length <= most) return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${names.slice(0, most).join(", ")} and ${names.length - most} more`;
}

export function sinceWhen(ids: readonly string[], events: readonly StoppedEvent[], now: Date | null = null): string | null {
  const latest = events.reduce<{ kind: string; at: string } | null>((found, event) => ((event.kind === "container.stopped" || event.kind === "container.started") && typeof event.facts.name === "string" && ids.includes(event.facts.name) && Number.isFinite(Date.parse(event.at)) && (found === null || Date.parse(event.at) >= Date.parse(found.at)) ? { kind: event.kind, at: event.at } : found), null);
  return latest === null || latest.kind !== "container.stopped" ? null : now === null ? clockOf(latest.at) : sinceWords(latest.at, now);
}

export function serverSeen(read: BeszelRead | null, events: readonly StoppedEvent[] = [], now: Date | null = null): ServerSeen | null {
  const apps = appsFrom(null, read);
  if (apps.sees === "failed") return { state: "failed" };
  if (apps.sees === "off") return null;
  const down = apps.down.map((app) => app.id);
  const memory = read?.host?.memoryPct ?? null;
  return { state: "ok", down, unwell: apps.unwell.map((app) => app.id), running: apps.running, all: apps.meant, since: sinceWhen(down, events, now), memoryPct: memory !== null && Number.isFinite(memory) ? memory : null };
}

export const sentence = (message: string) => message.replace(/\bWi-Fi\b/g, "Wi‑Fi").replace(/'/g, "’").replace(/\s+/g, " ").trim();

function serverNotes(server: ServerSeen | null): LookNote[] {
  if (server === null || server.state === "failed") return [];
  const notes: LookNote[] = [];
  const names = namesFrom(server.down);
  if (names.length > 0) notes.push({ tone: "bad", what: names.length === 1 ? `${names[0]}’s stopped` : `${names.length} apps have stopped`, since: server.since !== null ? `Since ${server.since}` : names.length === 1 ? "On the server" : listWords(names), tab: "server" });
  if (server.unwell.length > 0) notes.push({ tone: "bad", what: server.unwell.length === 1 ? `${appName(server.unwell[0])} isn’t well` : `${server.unwell.length} apps aren’t well`, since: server.unwell.length === 1 ? "It’s failing its own check" : listWords(namesFrom(server.unwell)), tab: "server" });
  return notes;
}

export function problemWords(message: string): [what: string, since: string] {
  const said = sentence(message).replace(/\.$/, "");
  const at = [said.indexOf(": "), said.indexOf(", so ")].filter((one) => one > 0 && one <= headMost).sort((a, b) => a - b)[0];
  return at === undefined ? [said, "Now"] : [said.slice(0, at), said.startsWith("eBay", at + 2) ? said.slice(at + 2) : capital(said.slice(at + 2))];
}

function problemNotes(problems: readonly Problem[] | null): LookNote[] {
  return (problems ?? []).filter((problem) => problem.code !== "backup-failed").map((problem) => {
    const [what, since] = problemWords(problem.message);
    return { tone: "bad" as const, what, since, tab: "alerts" };
  });
}

export function backupTrouble(backup: BackupState | null, days: number | undefined, now: Date): [what: string, since: string] | null {
  if (backup === null) return null;
  const last = backup.lastRun;
  const day = (at: string) => (londonNow(new Date(at)).day === londonNow(now).day ? `At ${clockOf(at)}` : now.getTime() - Date.parse(at) < 6 * 24 * 60 * 60_000 ? `${weekdayWords.format(new Date(at))}, ${clockOf(at)}` : dateWords.format(new Date(at)));
  if (last !== null && last.problem !== null) return ["The backup failed", Number.isFinite(Date.parse(last.time)) ? day(last.time) : "Last time it ran"];
  const missing = days === undefined ? null : backupMissing(backup, days, now);
  if (missing === null) return null;
  return missing.lastGood === null || !Number.isFinite(Date.parse(missing.lastGood)) ? ["There’s no backup yet", "It hasn’t run once"] : ["The backup’s late", `Last one: ${day(missing.lastGood)}`];
}

function backupNote(backup: BackupState | null, days: number | undefined, now: Date): LookNote[] {
  const trouble = backupTrouble(backup, days, now);
  return trouble === null ? [] : [{ tone: "bad", what: trouble[0], since: trouble[1], tab: "backup" }];
}

function timerNotes(reminders: readonly Reminder[], now: Date, guest: boolean): LookNote[] {
  return reminders
    .flatMap((one) => {
      const due = Date.parse(one.snoozedTo ?? one.at ?? "");
      return one.kind === "reminder" && Number.isFinite(due) && due - now.getTime() > (one.timer === true ? lastMinuteMs : 0) && due - now.getTime() <= (one.timer === true ? timerAheadMs : reminderAheadMs) ? [{ one, due }] : [];
    })
    .sort((a, b) => a.due - b.due)
    .flatMap(({ one, due }): LookNote[] => {
      if (one.timer === true) return [{ tone: "next", what: guest || one.text.trim() === "" || /^timer$/i.test(one.text.trim()) ? "Timer" : `Timer: ${sentence(one.text)}`, since: `Goes off at ${clockOf(due)}${londonNow(new Date(due)).day === londonNow(now).day ? "" : " tomorrow"}`, tab: "timer" }];
      return guest ? [] : [{ tone: "next", what: sentence(one.text), since: `At ${clockOf(due)}`, tab: "reminder" }];
    });
}

function claudeNotes(sessions: readonly Session[], now: Date): LookNote[] {
  const waiting = sessions.filter((one) => one.state === "waiting").sort((a, b) => Date.parse(a.since) - Date.parse(b.since));
  if (waiting.length === 0) return [];
  const since = Number.isFinite(Date.parse(waiting[0].since)) ? `since ${sinceWords(waiting[0].since, now)}` : "now";
  return [{ tone: "next", what: "Claude’s waiting for you", since: waiting.length === 1 ? `${waiting[0].name}, ${since}` : `${waiting.length} sessions, ${since}`, tab: "claude" }];
}

function trainNotes(read: HomeNotesRead): LookNote[] {
  const watched = read.watched.flatMap((train): LookNote[] => {
    if (train.state === "cancelled") return [{ tone: "bad", what: `The ${train.at} is cancelled`, since: `From ${train.from}`, tab: "train" }];
    if (train.state !== "watching" && train.state !== "due") return [];
    const late = train.late !== null && train.late > 0;
    return [{ tone: "next", what: `Your ${train.at} train`, since: [train.expected !== null && late ? `Expected ${train.expected}` : train.late === null ? "No live time yet" : "On time", train.platform === null ? "" : `platform ${train.platform}`].filter((part) => part !== "").join(", "), tab: "train" }];
  });
  const card = read.disruption;
  return [...watched, ...(card === null ? [] : [{ tone: "next" as const, what: sentence(card.title), since: sentence(card.summary) || capital(card.kind), tab: "train" }])];
}

function binsNote(card: BinsCard | null): LookNote[] {
  if (card === null) return [];
  const bins = card.bins.map(sentence);
  return [{ tone: "next", what: /tonight/i.test(card.title) ? "Bins go out tonight" : sentence(card.title), since: bins.length === 0 ? (card.note ?? "Tonight") : listWords(bins, 3), tab: "bins" }];
}

function parcelNote(card: DeliveriesCard | null): LookNote[] {
  if (card === null || card.count <= 0) return [];
  return [{ tone: "next", what: card.count === 1 ? "A parcel’s due today" : `${card.count} parcels due today`, since: card.shops.length === 0 ? "Today" : `From ${listWords([...card.shops.map(sentence), ...(card.more > 0 ? [`${card.more} more`] : [])], 3)}`, tab: "parcels" }];
}

function patchesNote(waiting: HomeNotesRead["patches"]): LookNote[] {
  const ready = (waiting ?? []).filter((one) => one.why === "ready" || one.why === "builds on").map((one) => capital(one.name.replace(/-/g, " ")));
  if (ready.length === 0) return [];
  return [{ tone: "next", what: ready.length === 1 ? "A zip’s ready to go in" : `${ready.length} zips are ready to go in`, since: listWords(ready), tab: "patches" }];
}

function countdownNote(countdowns: HomeNotesRead["countdowns"]): LookNote[] {
  const near = countdowns.filter((one) => one.days >= 0 && one.days <= countdownNear).sort((a, b) => a.days - b.days)[0];
  return near === undefined ? [] : [{ tone: "next", what: sentence(near.name), since: near.days === 0 ? "Today" : near.days === 1 ? "Tomorrow" : `In ${near.days} days`, tab: "countdown" }];
}

function whole(note: LookNote): LookNote {
  const short = { ...note, what: cut(note.what, whatMost), since: cut(note.since, sinceMost) };
  const all = { what: cut(note.what, wholeMost), since: cut(note.since, wholeMost) };
  return short.what === all.what && short.since === all.since ? short : { ...short, whole: all };
}

function each(...builders: (() => LookNote[])[]): LookNote[] {
  return builders.flatMap((build) => {
    try {
      return build();
    } catch {
      return [];
    }
  });
}

export function homeNotes(read: HomeNotesRead, now: Date, guest: boolean): LookNote[] {
  const all: LookNote[] = guest
    ? each(() => timerNotes(read.reminders, now, true))
    : each(
        () => serverNotes(read.server),
        () => problemNotes(read.problems),
        () => backupNote(read.backup, read.backupDays, now),
        () => (read.unheard ?? []).map((one) => ({ tone: "next" as const, what: `No answer from the ${one}`, since: "I’ll keep trying", tab: one })),
        () => (read.print === null ? [] : [{ tone: "bad" as const, what: `The print ${read.print.word}`, since: read.print.error ?? read.print.name ?? "Have a look at it", tab: "print" }]),
        () => timerNotes(read.reminders, now, false).filter((note) => note.tab === "timer"),
        () => claudeNotes(read.sessions, now),
        () => trainNotes(read),
        () => timerNotes(read.reminders, now, false).filter((note) => note.tab === "reminder"),
        () => binsNote(read.bins),
        () => parcelNote(read.parcels),
        () => (read.jarvis !== null && !read.jarvis.running ? [{ tone: "next" as const, what: "Jarvis isn’t running", since: "Start him on the server", tab: "jarvis" }] : []),
        () => patchesNote(read.patches),
        () => countdownNote(read.countdowns),
      );
  return [...all.filter((note) => note.tone === "bad"), ...all.filter((note) => note.tone === "next")].slice(0, notesMost).map(whole);
}
