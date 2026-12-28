import { readCircuit, type Circuit } from "../circuits/model.js";
import type { Guide, GuideStep } from "./guides.js";
import file from "./lesson-steps.json" with { type: "json" };

export type LessonStepKept = { id: string; say: string; part: string | null; board: number };
export type LessonKept = { number: number; title: string; steps: LessonStepKept[]; boards: Circuit[] };
export type LessonAsk = { lesson: number; step: number };

export const mostLesson = 99;
export const mostLessonStep = 99;
const titleMost = 40;
const lessonId = /^lesson-([1-9]\d?)$/;

function boardsOf(boards: readonly unknown[]): Circuit[] {
  return boards.map((board) => {
    const read = readCircuit(board);
    if ("problem" in read) throw new Error(`a lesson's board can't be read: ${read.problem}`);
    return read.circuit;
  });
}

export const lessonSteps: readonly LessonKept[] = file.map((lesson) => ({ ...lesson, boards: boardsOf(lesson.boards) }));

function shortOf(id: string): string {
  const words = id.replace(/-/g, " ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

function titleOf(lesson: LessonKept): string {
  const whole = `Lesson ${lesson.number}: ${lesson.title}`;
  return whole.length <= titleMost ? whole : (whole.split(",")[0] as string);
}

function guideOf(lesson: LessonKept): Guide {
  const steps = lesson.steps.map((step): GuideStep => {
    const board = lesson.boards[step.board] as Circuit;
    return { id: step.id, short: shortOf(step.id), say: step.say, done: "", kind: "words", board, ...(step.part === null ? {} : { part: step.part }) };
  });
  return { id: `lesson-${lesson.number}`, title: titleOf(lesson), names: [], starter: null, steps, circuit: lesson.boards[0] };
}

const lessonGuides: readonly Guide[] = lessonSteps.map(guideOf);

export function isLesson(id: string | null): boolean {
  return id !== null && lessonId.test(id);
}

export function lessonGuide(id: string): Guide | null {
  return lessonGuides.find((guide) => guide.id === id) ?? null;
}

export function lessonOpening(guide: Guide, step: number): string {
  return `${guide.title}. Step ${step} of ${guide.steps.length}. ${guide.steps[step - 1]?.say ?? ""}`;
}

function whole(value: unknown, most: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= most;
}

export function readLessonAsk(value: unknown): LessonAsk | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { lesson, step, ...others } = value as Record<string, unknown>;
  return Object.keys(others).length === 0 && whole(lesson, mostLesson) && whole(step, mostLessonStep) ? { lesson, step } : null;
}

export function lessonAsked({ lesson, step }: LessonAsk): { guide: Guide } | { error: string } {
  const guide = lessonGuide(`lesson-${lesson}`);
  if (guide === null) return { error: `There's no lesson ${lesson}. They go from 1 to ${lessonGuides.length}` };
  return step > guide.steps.length ? { error: `Lesson ${lesson} has ${guide.steps.length} steps, so there's no step ${step}` } : { guide };
}
