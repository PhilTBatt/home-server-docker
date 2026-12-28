import { loginWords, offlineWords, type Ask } from "./api.js";
import { placesOf, placeWords, readBuild, type Build, type Kind } from "./model.js";
import { lessonById, lessons, seenOf, stepNow, type Lesson, type LessonPoint } from "./lessons.js";

export const doneKey = "pc-done";
export const doneMost = 40;
export const lessonIdPattern = /^[a-z0-9-]{1,32}$/;
export const lessonsPath = "/api/pc/lessons";
export const listPath = "/api/pc";

export function advanced(lesson: Lesson, build: Build, reached: number): number {
  const count = lesson.steps.length;
  let now = Number.isInteger(reached) ? Math.min(count, Math.max(0, reached)) : 0;
  if (now >= count) return count;
  const seen = seenOf(build);
  for (;;) {
    const next = stepNow(lesson, seen, now);
    if (next === now) return now;
    now = next;
  }
}

export function isFinished(lesson: Lesson, reached: number): boolean {
  return reached >= lesson.steps.length;
}

export function readDone(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const done: string[] = [];
  for (const one of value as unknown[]) if (typeof one === "string" && lessonIdPattern.test(one) && !done.includes(one)) done.push(one);
  return done.slice(0, doneMost);
}

export function lessonsFrom(json: unknown): string[] | null {
  if (typeof json !== "object" || json === null || Array.isArray(json)) return null;
  const list = (json as Record<string, unknown>).lessons;
  return Array.isArray(list) ? readDone(list) : null;
}

export function doneWith(done: readonly string[], id: string): string[] {
  return done.includes(id) ? [...done] : [...done, id];
}

export function firstNotDone(done: readonly string[]): Lesson | null {
  return lessons.find((lesson) => !done.includes(lesson.id)) ?? null;
}

export function lessonAfter(id: string): Lesson | null {
  const index = lessons.findIndex((lesson) => lesson.id === id);
  return index < 0 ? null : (lessons[index + 1] ?? null);
}

export type LessonKept = { v: 1; lesson: string; reached: number; build: Build };

export function toLessonKept(lesson: Lesson, reached: number, build: Build): LessonKept {
  return { v: 1, lesson: lesson.id, reached, build };
}

export function fromLessonKept(value: unknown): LessonKept | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const kept = value as Record<string, unknown>;
  if (Object.keys(kept).sort().join(",") !== "build,lesson,reached,v") return null;
  const lesson = typeof kept.lesson === "string" ? lessonById(kept.lesson) : null;
  if (kept.v !== 1 || lesson === null || typeof kept.reached !== "number" || !Number.isInteger(kept.reached) || kept.reached < 0 || kept.reached > lesson.steps.length) return null;
  const read = readBuild(kept.build);
  if ("problem" in read) return null;
  return { v: 1, lesson: lesson.id, reached: kept.reached, build: read.build };
}

const placeOwner: Readonly<Record<string, Kind>> = { tray: "case", "psu-bay": "case", bay35: "case", bay25: "case", fan: "case", socket: "board", cooler: "board", dimm: "board", pcie: "board", m2: "board" };

export function showIds(build: Build, points: readonly LessonPoint[]): string[] {
  const ids: string[] = [];
  const places = new Map(placesOf(build).map((place) => [place.id, place]));
  const add = (id: string | undefined) => {
    if (id !== undefined && !ids.includes(id)) ids.push(id);
  };
  for (const point of points) {
    if (point.part !== undefined && build.parts.some((part) => part.id === point.part)) add(point.part);
    if (point.place === undefined) continue;
    const place = places.get(point.place);
    if (place === undefined) continue;
    const there = build.parts.find((part) => part.at === point.place);
    const owner = placeOwner[place.kind];
    add(there?.id ?? (owner === undefined ? undefined : build.parts.find((part) => part.kind === owner)?.id));
  }
  return ids;
}

export function pointWords(points: readonly LessonPoint[]): string {
  const words = points.map((point) => point.part ?? (point.place === undefined ? "" : placeWords(point.place))).filter((one) => one !== "");
  return words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

export type DoneReply = { ok: true; lessons: string[] } | { ok: false; words: string };

export async function loadDone(ask: Ask): Promise<string[] | null> {
  const reply = await ask("GET", listPath);
  return reply !== null && reply.status === 200 ? lessonsFrom(reply.json) : null;
}

function notDone(reply: Awaited<ReturnType<Ask>>): DoneReply {
  if (reply !== null && reply.status === 401) return { ok: false, words: `Couldn't save that you finished this. ${loginWords}` };
  const said = reply !== null && typeof reply.json === "object" && reply.json !== null && typeof (reply.json as Record<string, unknown>).error === "string" ? ((reply.json as Record<string, unknown>).error as string).slice(0, 160) : null;
  const why = reply === null || reply.status >= 500 ? offlineWords : reply.status === 200 ? "the hub's answer wasn't what this page expects" : (said ?? "the hub said no");
  return { ok: false, words: `Couldn't save that you finished this: ${why}. Still trying.` };
}

export async function saveDone(ask: Ask, done: readonly string[]): Promise<DoneReply> {
  const reply = await ask("PUT", lessonsPath, { done: readDone(done) });
  const got = reply !== null && reply.status === 200 ? lessonsFrom(reply.json) : null;
  return got === null ? notDone(reply) : { ok: true, lessons: got };
}

export async function addDone(ask: Ask, done: readonly string[]): Promise<DoneReply> {
  const reply = await ask("GET", listPath);
  const had = reply !== null && reply.status === 200 ? lessonsFrom(reply.json) : null;
  if (had === null) return notDone(reply);
  return done.every((one) => had.includes(one)) ? { ok: true, lessons: had } : saveDone(ask, [...new Set([...had, ...done])]);
}
