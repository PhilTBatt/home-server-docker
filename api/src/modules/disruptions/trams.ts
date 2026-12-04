import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { dataDir } from "../modes/setup.js";
import type { TramsView } from "../trams/board.js";
import type { Timetable, TimetableWay } from "../trams/gtfs.js";
import { isTimetable, lastServiceDay, runs, timetableFile, timetableFolder } from "../trams/timetable.js";
import { disruptionWords, idOf, untrusted, type DisruptionItem } from "./items.js";

export const usualWeeks = [-2, -1, 1, 2];
export const leastUsual = 4;
export const fewerShare = 0.5;
export const timetableMostBytes = 20_000_000;
export const tramCredit = "Contains Transport for Greater Manchester data";

export type TramDay = { day: string; count: number; usual: number | null };

function shifted(day: string, days: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export function tramsOn(timetable: Timetable, way: TimetableWay, day: string): number {
  let count = 0;
  for (const [service] of way.trams) if (runs(timetable.services[service], day)) count += 1;
  return count;
}

export function tramDay(timetable: Timetable, way: TimetableWay, day: string): TramDay | null {
  const last = lastServiceDay(timetable);
  const built = timetable.built.slice(0, 10);
  if (last === null || day > last || day < built) return null;
  const others = usualWeeks.map((weeks) => shifted(day, weeks * 7)).filter((one) => one <= last && one >= built).map((one) => tramsOn(timetable, way, one));
  const usual = others.length === 0 ? null : Math.max(...others);
  return { day, count: tramsOn(timetable, way, day), usual };
}

export function tramDayItems(read: TramDay | null, weekday: string): DisruptionItem[] {
  if (read === null || read.usual === null || read.usual < leastUsual) return [];
  if (read.count === 0) return [{ id: `tclosed${read.day.replaceAll("-", "")}`, mode: "tram", source: "timetable", kind: "closure", summary: `No trams are timetabled between your tram stops on ${weekday}, when there are usually ${read.usual}: TfGM's timetable suggests a planned closure.`, stations: [], startsAt: null, endsAt: null, bus: false }];
  if (read.count < read.usual * fewerShare) return [{ id: `tfewer${read.day.replaceAll("-", "")}`, mode: "tram", source: "timetable", kind: "fewer", summary: `Only ${read.count} trams are timetabled between your tram stops on ${weekday}, when there are usually ${read.usual}.`, stations: [], startsAt: null, endsAt: null, bus: false }];
  return [];
}

export function tramBoardItems(view: TramsView, now: Date): DisruptionItem[] {
  if (view.scheduled === true || view.out.scheduled === true) return [];
  const words = untrusted(view.out.message ?? "");
  if (words === "" || !disruptionWords.test(words)) return [];
  return [{ id: idOf("m", words), mode: "tram", source: "tram-board", kind: "message", summary: words, stations: [], startsAt: now.toISOString(), endsAt: null, bus: /replacement bus|bus replacement|buses replace/i.test(words) }];
}

export function timetableReader(dir = dataDir): () => Promise<Timetable | null> {
  return async () => {
    let text: string;
    try {
      text = await readFile(join(dir, timetableFolder, timetableFile), "utf8");
    } catch {
      return null;
    }
    if (text.length > timetableMostBytes) return null;
    try {
      const parsed: unknown = JSON.parse(text);
      return isTimetable(parsed) ? parsed : null;
    } catch {
      return null;
    }
  };
}
