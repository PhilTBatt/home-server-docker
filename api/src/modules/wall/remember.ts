import type { Repeat, Reminder } from "../reminders/reminders.js";
import { nextDay } from "../modes/modes.js";
import { londonNow } from "../trains/alerts.js";
import type { WallNotes } from "./picture.js";

export const rememberDays = ["today", "tomorrow", "week"] as const;
export const rememberItemsShown = 5;
export const rememberTextMost = 40;
export const rememberFliesShown = 6;
export const rememberWeekDays = 7;

export type RememberDay = (typeof rememberDays)[number];
export type RememberItem = { text: string | null; at: string; repeat: Repeat | null; snoozed: boolean; wentOff: boolean; next: boolean };
export type RememberColumn = { day: RememberDay; count: number; items: RememberItem[] };
export type RememberNotes = { state: "ok" | "off" | "failed"; count: number; days: (string | null)[] };
export type RememberPage = { kind: "remember"; guest: boolean; columns: RememberColumn[]; later: number; notes: RememberNotes };

export function cutWords(text: string, most: number): string {
  const flat = text.replace(/[\u0000-\u001f\u007f-\u009f\u00a0\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]+/g, " ").replace(/\s+/g, " ").trim();
  const points = [...flat];
  return points.length > most ? `${points.slice(0, most - 1).join("").trimEnd()}\u2026` : flat;
}

function dayAfter(day: string, days: number): string {
  let at = day;
  for (let i = 0; i < days; i++) at = nextDay(at);
  return at;
}

export function rememberNotes(notes: WallNotes | null | "failed" | undefined): RememberNotes {
  if (notes === undefined) return { state: "off", count: 0, days: [] };
  if (notes === null || notes === "failed") return { state: "failed", count: 0, days: [] };
  const count = Math.max(0, Math.min(100_000, Math.floor(notes.count)));
  const days = notes.days.slice(-rememberFliesShown).map((day) => (typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null));
  return { state: "ok", count, days: days.slice(0, count) };
}

export function rememberPage(reminders: readonly Reminder[], notes: WallNotes | null | "failed" | undefined, guest: boolean, now: Date): RememberPage {
  const today = londonNow(now).day;
  const tomorrow = nextDay(today);
  const weekEnd = dayAfter(today, rememberWeekDays - 1);
  type Placed = { day: RememberDay; due: number; item: RememberItem };
  const placed: Placed[] = [];
  let later = 0;
  for (const reminder of reminders) {
    if (reminder.kind !== "reminder") continue;
    const upcoming = reminder.snoozedTo ?? reminder.at;
    const wentOff = upcoming === null && reminder.firedAt !== null;
    const when = upcoming ?? reminder.firedAt;
    if (when === null) continue;
    const due = Date.parse(when);
    if (!Number.isFinite(due)) continue;
    const day = londonNow(new Date(due)).day;
    const column: RememberDay | null = wentOff || day <= today ? "today" : day === tomorrow ? "tomorrow" : day <= weekEnd ? "week" : null;
    if (column === null) {
      later++;
      continue;
    }
    placed.push({ day: column, due: wentOff ? Number.NEGATIVE_INFINITY : due, item: { text: guest ? null : cutWords(reminder.text, rememberTextMost), at: new Date(due).toISOString(), repeat: reminder.repeat, snoozed: reminder.snoozedTo !== null && !wentOff, wentOff, next: false } });
  }
  placed.sort((a, b) => a.due - b.due || a.item.at.localeCompare(b.item.at));
  const next = placed.find((one) => !one.item.wentOff);
  if (next !== undefined) next.item.next = true;
  const columns = rememberDays.map((day) => {
    const mine = placed.filter((one) => one.day === day);
    return { day, count: mine.length, items: mine.slice(0, rememberItemsShown).map((one) => one.item) };
  });
  return { kind: "remember", guest, columns, later, notes: rememberNotes(notes) };
}
