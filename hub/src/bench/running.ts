import type { LookFrame, Pen } from "../../wall-look-pen.js";
import { lookTheme } from "../../wall-look-pen.js";
import type { Show, ShowPicture } from "../circuits/lesson-show.js";
import { againEveryMs, retryDelay, retryUrl } from "../../wall-retry.js";
import { nothingToBuild } from "./build.js";

export type Running = { line: string; said: string; screen: string | null; going: boolean };
type Shown = { thing: string; id: string; key: number; at: number; apart: boolean };
type Starter = { startLesson: (lesson: number, step: number) => Show | null };
type Mark = { parts: string[]; joins: string[] };
type Seams = { load: (tries: number) => Promise<Starter>; every: (run: () => void, ms: number) => unknown; stopEvery: (timer: unknown) => void };

export const lessonFile = "wall-lesson-run.js";
const lookEveryMs = 250;
const paintStillEach = 2;
const lessonId = /^walk lesson-(\d{1,2})$/;
const seams: Seams = {
  load: (tries) => {
    const address = new URL(retryUrl(`/dist/${lessonFile}`, tries), location.href).href;
    return import(address) as Promise<Starter>;
  },
  every: (run, ms) => setInterval(run, ms),
  stopEvery: (timer) => clearInterval(timer as ReturnType<typeof setInterval>),
};
const now = { key: "", asked: 0, pen: null as Pen | null, show: null as Show | null, timer: null as unknown, turns: 0, tries: 0, againIn: Infinity };

export function runSeams(parts: Partial<Seams>): void {
  forgetLesson();
  Object.assign(seams, parts);
}

export function lessonGoing(): string {
  return now.key;
}

export function forgetLesson(): void {
  if (now.timer !== null) seams.stopEvery(now.timer);
  now.show?.stop();
  Object.assign(now, { key: "", asked: 0, pen: null, show: null, timer: null, turns: 0, tries: 0, againIn: Infinity });
}

function keyOf(draw: unknown): string {
  const shown = draw as Shown | null;
  if (shown === null || shown === undefined || shown.thing !== "circuit" || shown.apart || shown.at < 1 || !nothingToBuild(shown)) return "";
  const lesson = lessonId.exec(shown.id)?.[1];
  return lesson === undefined ? "" : `${lesson}/${shown.at}`;
}

function watch(): void {
  const up = now.pen?.up() ?? null;
  if (up === null || keyOf(up.draw) !== now.key) return forgetLesson();
  try {
    now.show?.pass(lookEveryMs);
  } catch {
    now.show?.stop();
    now.show = null;
  }
  now.againIn -= lookEveryMs;
  if (now.againIn <= 0) fetchShow(now.key);
  now.turns += 1;
  if (up.still && now.show !== null && !now.show.idle() && now.turns % paintStillEach === 0) now.pen?.again();
}

function fetchShow(key: string): void {
  const [lesson, step] = key.split("/").map(Number) as [number, number];
  now.againIn = Infinity;
  const mine = now.timer;
  const current = () => now.key === key && now.timer === mine && now.show === null;
  seams.load(now.tries).then(
    ({ startLesson }) => {
      if (!current()) return;
      now.show = startLesson(lesson, step);
      now.pen?.again();
    },
    () => {
      if (!current()) return;
      now.tries += 1;
      now.againIn = retryDelay(now.tries) ?? againEveryMs;
    },
  ).catch(() => undefined);
}

function start(pen: Pen, key: string, asked: number): void {
  forgetLesson();
  Object.assign(now, { key, asked, pen, timer: seams.every(watch, lookEveryMs) });
  fetchShow(key);
}

export function followLesson<T extends object>(pen: Pen, f: LookFrame, draw: T): T {
  const key = keyOf(draw);
  if (key === "") return draw;
  const asked = (draw as unknown as Shown).key;
  const again = key !== now.key || (asked !== now.asked && now.show?.idle() === true);
  if (again && keyOf(pen.up()?.draw) === key) start(pen, key, asked);
  if (key !== now.key || now.show === null) return draw;
  const picture = now.show.picture();
  return picture === null ? draw : runningDraw(draw, picture);
}

export function runningDraw<T extends object>(draw: T, picture: ShowPicture): T {
  const page = draw as unknown as { key: number; lit: Mark; names: Record<string, string> };
  const pointed = page.lit.parts.length + page.lit.joins.length > 0;
  const { circuit, frame, running, lit, names, edits, line, said, screen } = picture;
  return {
    ...draw,
    build: undefined,
    circuit: { ...circuit, code: "" },
    key: page.key + edits / 1000,
    frame: { ...frame, running },
    stale: false,
    lit: pointed ? page.lit : lit,
    names: pointed ? page.names : names,
    ...(pointed ? {} : { ends: null }),
    placed: { parts: circuit.parts.map((part) => part.id), joins: circuit.wires.map((wire) => wire.id) },
    run: { line, said, screen, going: running },
  };
}

const screenAt = { x: 736, y: 300, by: 2.8 };

export function paintRun(pen: Pen, f: LookFrame, run: Running, a: number): void {
  if (a <= 0.01) return;
  const words = pen.clip(run.line, 1000, 36, 700);
  const wide = pen.wide(words, 36, 700);
  const x = 1262 - wide / 2;
  const beat = !run.going || f.still ? 0.6 : 0.6 + 0.4 * Math.sin(f.t * 4);
  pen.lamp(x - 30, 214, 26, run.going ? "watch" : "soft", a * beat);
  pen.arc(x - 30, 214, 6, 0, 6.3, run.going ? "watch" : "soft", 6, a);
  pen.text(words, x, 214, 36, lookTheme.ink, a, "left", 700);
  if (run.said !== "") pen.text(pen.clip(`Pico: ${run.said}`, 1060, 30, 500, true), 1262, 260, 30, "watch", a, "center", 500, true);
  if (run.screen === null) return;
  const { x: left, y: top, by } = screenAt;
  pen.card(left - 12, top - 12, 128 * by + 24, 64 * by + 24, a, { r: 12, f: 0.95 });
  const k = pen.k;
  k.save();
  k.globalAlpha = a;
  k.translate(left, top);
  k.scale(by, by);
  k.fillStyle = "#9FE8FF";
  k.fill(new Path2D(run.screen));
  k.restore();
  k.globalAlpha = 1;
}
