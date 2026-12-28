import { readCircuit, type Circuit } from "./model.js";
import { eventsBetween, lessonById, lessons, parseModeLine, parsePadLine, parseWandLine, stepNow, textKeep, wandKeep } from "./lessons.js";
import type { Lesson, LessonEvent, PadSignal, PicoSeen, Seen, WandSignal } from "./lessons.js";
import type { PinReport } from "./pico-protocol.js";
import type { RunFrame } from "./runner.js";

export const eventsKeep = 4000;
export const doneMost = 100;
export const wallTauMs = 70;
export const padKeys = 4;

export type AskedPlace = { sheet: "lessons" | "practice"; guide: null } | { sheet: "guide"; guide: string };

export type AskedStep = { lesson: string; reached: number };

export type LessonRun = {
  lesson: string;
  reached: number;
  events: readonly LessonEvent[];
  last: RunFrame | null;
  time: number;
  hasPico: boolean;
  picoRunning: boolean;
  text: string;
  part: string;
  wand: readonly WandSignal[];
  pins: readonly PinReport[];
  strips: readonly { gpio: number; pixels: Uint8Array }[];
  error: { line: number | null; message: string } | null;
};

export type RunInput =
  | { type: "ran" }
  | { type: "stopped" }
  | { type: "reset" }
  | { type: "pressed"; part: string }
  | { type: "released"; part: string }
  | { type: "program"; state: "started" | "ended" | "stopped" }
  | { type: "error"; error: { line: number | null; message: string } }
  | { type: "serial"; text: string }
  | { type: "pins"; pins: readonly PinReport[] }
  | { type: "strip"; gpio: number; pixels: Uint8Array }
  | { type: "wall"; mode: string }
  | { type: string };

const restingPins: readonly PinReport[] = Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: "in" as const, pull: "none" as const, level: 0 as const, duty: 0, edges: 0, use: "none" as const }));

export function askedStep(hash: string): AskedStep | null {
  const [, number, step] = /^#lesson\/(\d{1,2})\/(\d{1,2})$/.exec(hash) ?? [];
  const lesson = lessons.find((one) => one.number === Number(number));
  const reached = Number(step) - 1;
  return lesson?.steps[reached] === undefined ? null : { lesson: lesson.id, reached };
}

export function askedPlace(hash: string): AskedPlace | null {
  if (hash === "#lessons") return { sheet: "lessons", guide: null };
  if (hash === "#practice") return { sheet: "practice", guide: null };
  if (/^#lesson\/\d{1,2}\/\d{1,2}$/.test(hash) && askedStep(hash) === null) return { sheet: "lessons", guide: null };
  const id = /^#guide\/([a-z0-9-]{1,32})$/.exec(hash)?.[1];
  if (id === undefined) return null;
  return lessonById(id)?.guide === undefined ? { sheet: "lessons", guide: null } : { sheet: "guide", guide: id };
}

function withPico(circuit: Circuit): boolean {
  return circuit.parts.some((part) => part.kind === "pico");
}

export function startRun(lesson: Lesson, reached = 0): LessonRun {
  const most = lesson.steps.length;
  return {
    lesson: lesson.id,
    reached: Number.isInteger(reached) ? Math.min(most, Math.max(0, reached)) : 0,
    events: [],
    last: null,
    time: 0,
    hasPico: withPico(lesson.start),
    picoRunning: false,
    text: "",
    part: "",
    wand: [],
    pins: restingPins,
    strips: [],
    error: null,
  };
}

export function splitLines(part: string, text: string): { lines: string[]; part: string } {
  const lines = (part + text).split(/\r?\n/);
  const rest = lines.pop() ?? "";
  return { lines, part: rest.slice(-400) };
}

function noted(run: LessonRun, event: Omit<LessonEvent, "at">): LessonRun {
  return { ...run, events: [...run.events, { ...event, at: run.time }].slice(-eventsKeep) };
}

function has<K extends string>(input: object, key: K): input is Record<K, unknown> {
  return key in input;
}

export function fed(run: LessonRun, input: RunInput): LessonRun {
  if (input.type === "ran") return noted(run, { kind: "ran" });
  if (input.type === "stopped") return noted(run, { kind: "stopped" });
  if (input.type === "reset") return { ...run, last: null, time: 0, picoRunning: false, strips: [], pins: restingPins };
  if ((input.type === "pressed" || input.type === "released") && has(input, "part") && typeof input.part === "string") return noted(run, { kind: input.type, part: input.part });
  if (input.type === "wall" && has(input, "mode") && typeof input.mode === "string") return noted(run, { kind: "wall", detail: `mode ${input.mode}` });
  if (input.type === "program" && has(input, "state")) {
    if (input.state === "started") return noted({ ...run, picoRunning: true, text: "", part: "", wand: [], error: null, strips: [] }, { kind: "ran" });
    const ended = { ...run, picoRunning: false };
    return input.state === "ended" && run.error === null ? noted(ended, { kind: "stopped" }) : ended;
  }
  if (input.type === "error" && has(input, "error")) {
    const error = input.error as { line: number | null; message: string };
    return noted({ ...run, picoRunning: false, error: { line: error.line, message: error.message } }, { kind: "error", detail: error.message });
  }
  if (input.type === "serial" && has(input, "text") && typeof input.text === "string") {
    const split = splitLines(run.part, input.text);
    const signals: WandSignal[] = [];
    for (const line of split.lines) {
      const signal = parseWandLine(line);
      if (signal !== null) signals.push(signal);
    }
    return { ...run, text: (run.text + input.text).slice(-textKeep), part: split.part, wand: signals.length === 0 ? run.wand : [...run.wand, ...signals].slice(-wandKeep) };
  }
  if (input.type === "pins" && has(input, "pins")) return { ...run, pins: [...(input.pins as readonly PinReport[])] };
  if (input.type === "strip" && has(input, "gpio") && has(input, "pixels")) {
    const one = { gpio: input.gpio as number, pixels: input.pixels as Uint8Array };
    return { ...run, strips: [...run.strips.filter((strip) => strip.gpio !== one.gpio), one] };
  }
  return run;
}

export function seenOf(run: LessonRun, circuit: Circuit, frame: RunFrame | null, running: boolean): Seen {
  const pico: PicoSeen | null = run.hasPico || withPico(circuit) ? { running: run.picoRunning, pins: run.pins, text: run.text, strips: run.strips, error: run.error, wand: run.wand } : null;
  return { circuit, frame, running, events: run.events, pico };
}

export function ticked(lesson: Lesson, run: LessonRun, circuit: Circuit, frame: RunFrame, running: boolean): LessonRun {
  const fresh = eventsBetween(run.last, frame);
  const events = fresh.length === 0 ? run.events : [...run.events, ...fresh].slice(-eventsKeep);
  const next: LessonRun = { ...run, events, last: frame, time: frame.time };
  const reached = stepNow(lesson, seenOf(next, circuit, frame, running), run.reached);
  return reached === run.reached ? next : { ...next, reached, events: [] };
}

export function isFinished(lesson: Lesson, reached: number): boolean {
  return reached >= lesson.steps.length;
}

export function readDone(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const done: string[] = [];
  for (const one of value as unknown[]) if (typeof one === "string" && /^[a-z0-9-]{1,32}$/.test(one) && !done.includes(one)) done.push(one);
  return done.slice(0, doneMost);
}

export type DoneChanges = Readonly<Record<string, boolean>>;

export function doneFrom(kept: readonly string[], changes: DoneChanges): string[] {
  return [...new Set([...kept, ...Object.keys(changes)])].filter((id) => changes[id] ?? true).slice(0, doneMost);
}

export function doneLeft(changes: DoneChanges, sent: DoneChanges): DoneChanges {
  return Object.fromEntries(Object.entries(changes).filter(([id, on]) => sent[id] !== on));
}

export function sameDone(one: readonly string[], other: readonly string[]): boolean {
  return one.length === other.length && one.every((id) => other.includes(id));
}

export function readChanges(value: unknown): DoneChanges | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return Object.fromEntries(Object.entries(value).filter(([id, on]) => readDone([id]).length === 1 && typeof on === "boolean"));
}

export function firstNotDone(done: readonly string[]): Lesson | null {
  return lessons.find((lesson) => !done.includes(lesson.id)) ?? null;
}

export function lessonAfter(id: string): Lesson | null {
  const index = lessons.findIndex((lesson) => lesson.id === id);
  return index < 0 ? null : (lessons[index + 1] ?? null);
}

export type LessonKept = { v: 1; lesson: string; reached: number; circuit: Circuit; jumped?: true };

export function toLessonKept(lesson: Lesson, reached: number, circuit: Circuit, jumped = false): LessonKept {
  return { v: 1, lesson: lesson.id, reached, circuit, ...(jumped ? { jumped } : {}) };
}

export function fromLessonKept(value: unknown): LessonKept | null {
  if (typeof value !== "object" || value === null) return null;
  const kept = value as Record<string, unknown>;
  const lesson = typeof kept.lesson === "string" ? lessonById(kept.lesson) : null;
  if (kept.v !== 1 || lesson === null || typeof kept.reached !== "number" || !Number.isInteger(kept.reached) || kept.reached < 0 || kept.reached > lesson.steps.length) return null;
  const read = readCircuit(kept.circuit);
  if ("problem" in read || read.circuit.board !== lesson.board) return null;
  return { v: 1, lesson: lesson.id, reached: kept.reached, circuit: read.circuit, ...(kept.jumped === true ? { jumped: true } : {}) };
}

export type PadView = { down: readonly boolean[]; muted: boolean; heard: number };

export const quietPad: PadView = { down: Array.from({ length: padKeys }, () => false), muted: false, heard: 0 };

export function padAfter(view: PadView, signal: PadSignal): PadView {
  if (signal.kind === "mute") return { ...view, muted: signal.on, heard: view.heard + 1 };
  if (signal.key < 1 || signal.key > padKeys) return view;
  return { ...view, down: view.down.map((was, index) => (index === signal.key - 1 ? signal.down : was)), heard: view.heard + 1 };
}

export function padFrom(view: PadView, lines: readonly string[]): PadView {
  let next = view;
  for (const line of lines) {
    const signal = parsePadLine(line);
    if (signal !== null) next = padAfter(next, signal);
  }
  return next;
}

export function modeFrom(mode: string | null, lines: readonly string[]): string | null {
  let next = mode;
  for (const line of lines) next = parseModeLine(line) ?? next;
  return next;
}

export type WallAim = { x: number; y: number };

export function aimToward(before: WallAim | null, target: WallAim, gapMs: number, tauMs: number = wallTauMs): WallAim {
  if (before === null) return target;
  if (!(gapMs > 0)) return before;
  const share = 1 - Math.exp(-Math.min(gapMs, 1000) / tauMs);
  return { x: before.x + (target.x - before.x) * share, y: before.y + (target.y - before.y) * share };
}

export function wallPoint(aim: WallAim, width: number, height: number): { x: number; y: number } {
  const hold = (value: number) => Math.min(1, Math.max(-1, value));
  return { x: ((hold(aim.x) + 1) / 2) * width, y: ((hold(aim.y) + 1) / 2) * height };
}

export const gestureWords: Readonly<Record<string, string>> = { tap: "tap", "hold-start": "hold", "hold-end": "let go", "flick-up": "flick up", "flick-down": "flick down", twist: "twist" };
