import type { LookFrame, Pen } from "../../wall-look-pen.js";
import { ease, lookTheme, mix } from "../../wall-look-pen.js";
import { flatMargin } from "../benchcam/flat.js";
import type { Circuit } from "../circuits/model.js";
import { buildOf, type Build, type Live } from "./build.js";
import { bareText } from "./need.js";
import { boardTall, edgeCut, flatWhole, lineWide, marksFor, pillTall, probeLong, spotsOf, tagSize, targetOf, viewOf, wideOf, wordSize, type At, type Box, type Marks, type Pill, type Probe, type Ring, type View } from "./marks.js";

export type Shot = { src: string; naturalWidth: number; naturalHeight: number; decode: () => Promise<void> };
type Up = NonNullable<ReturnType<Pen["up"]>>;
type Timer = unknown;
type Seams = { shot: () => Shot; now: () => number; later: (run: () => void, ms: number) => Timer; unlater: (timer: Timer) => void };
type Shown = { thing: string; id: string; key: number; at: number; apart: boolean; lit: { parts: string[]; joins: string[] }; ends: [string, string] | null; circuit?: unknown; build?: unknown };

export const frameAddress = "/api/benchcam/frame";
export const frameEveryMs = 250;
export const frameStillMs = 500;
export const frameWaitsMs: readonly number[] = [500, 1_000, 2_000, 4_000];
export const frameGoneMs = 3_000;
export const frameLimitMs = 4_000;
export const waitingMs = 1_500;
export const fadeSeconds = 0.7;
export const settleSeconds = 1.3;
const nextLeastMs = 20;
const oddShape = 0.03;
const corner = 16;
const leaveBy = 0.2;
const enterFrom = 0.4;
const keptHere = "live marks";
const usbHere = "USB this end";
const area: Box = [708, 184, 1816, 896];
const layerAt = { x: 700, y: 180, wide: 1124, tall: 720 };
const wireInk: Readonly<Record<string, string>> = { red: "#E0483C", black: "#262A30", blue: "#3F7FF0", green: "#35AE58", yellow: "#EBC727", orange: "#F0862A", white: "#EEF1F4", purple: "#9A63DE" };
const edgeInk = "#0B0E12";
const tones: Readonly<Record<Ring["tone"], string>> = { step: "#FFC857", want: "#5CE8A4", faint: "#FFC857", cross: "#FF6A55" };

const seams: Seams = {
  shot: () => new Image() as unknown as Shot,
  now: () => performance.now(),
  later: (run, ms) => setTimeout(run, ms),
  unlater: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
};
const eye = { on: false, pen: null as Pen | null, every: frameEveryMs, shot: null as Shot | null, stale: false, since: -Infinity, n: 0, failed: 0, asking: null as Shot | null, next: null as Timer, gone: null as Timer };
const state = { share: 0, shareAt: 0, key: "", made: "", layered: "", changedAt: -Infinity, view: null as View | null, was: null as View | null, seen: null as View | null, marks: null as Marks | null, before: null as Marks | null, layer: null as HTMLCanvasElement | null, live: null as Live | null, painted: null as unknown, settled: false };

export function liveSeams(parts: Partial<Seams>): void {
  Object.assign(seams, parts);
  forgetLive();
}

export function forgetLive(): void {
  stop();
  drop();
  Object.assign(state, { share: 0, key: "", made: "", layered: "", changedAt: -Infinity, view: null, was: null, seen: null, marks: null, before: null, layer: null, live: null, painted: null, settled: false });
}

export function liveKept(): { on: boolean; shot: boolean; asking: boolean; share: number; settled: boolean } {
  return { on: eye.on, shot: eye.shot !== null, asking: eye.asking !== null, share: state.share, settled: state.settled };
}

export function liveOf(draw: unknown, guest: boolean): Live | null {
  const shown = draw as Shown | null;
  if (guest || shown === null || shown === undefined || shown.thing !== "circuit" || shown.apart === true) return null;
  return buildOf(shown)?.live ?? null;
}

function drop(): void {
  if (eye.gone !== null) seams.unlater(eye.gone);
  Object.assign(eye, { gone: null, shot: null, stale: false });
}

function stop(): void {
  if (eye.next !== null) seams.unlater(eye.next);
  if (eye.asking !== null) eye.asking.src = "";
  Object.assign(eye, { on: false, next: null, asking: null, failed: 0 });
}

function upNow(): Up | null {
  const up = eye.pen?.up() ?? null;
  return up !== null && liveOf(up.draw, up.guest) !== null ? up : null;
}

function wait(ms: number): void {
  if (eye.next !== null) seams.unlater(eye.next);
  eye.next = seams.later(turn, ms);
}

function missed(): void {
  if (eye.asking !== null) eye.asking.src = "";
  eye.asking = null;
  eye.failed += 1;
  if (state.share === 0) eye.pen?.again();
  wait(frameWaitsMs[Math.min(eye.failed, frameWaitsMs.length) - 1] as number);
}

function gone(): void {
  eye.gone = null;
  eye.stale = true;
  if (upNow() === null) return drop();
  eye.pen?.again();
}

function turn(): void {
  eye.next = null;
  if (upNow() === null) return stop();
  if (eye.asking !== null) return missed();
  const shot = seams.shot();
  const began = seams.now();
  eye.asking = shot;
  eye.n += 1;
  shot.src = `${frameAddress}?t=${eye.n}`;
  wait(frameLimitMs);
  shot.decode().then(
    () => {
      if (eye.asking !== shot) return;
      eye.asking = null;
      const up = upNow();
      if (up === null) return stop();
      drop();
      Object.assign(eye, { failed: 0, shot, gone: seams.later(gone, frameGoneMs - fadeSeconds * 1_000) });
      wait(Math.max(nextLeastMs, eye.every - (seams.now() - began)));
      if (!touchedUp(up)) eye.pen?.again();
    },
    () => {
      if (eye.asking === shot) missed();
    },
  );
}

function follow(pen: Pen, f: LookFrame): void {
  eye.every = f.still ? frameStillMs : frameEveryMs;
  if (eye.on || pen.up()?.draw !== f.draw) return;
  Object.assign(eye, { on: true, pen, since: seams.now(), failed: 0 });
  wait(0);
}

function usable(shot: Shot | null, live: Live): boolean {
  return shot !== null && shot.naturalHeight > 0 && Math.abs(shot.naturalWidth / shot.naturalHeight / (wideOf(live.board) / flatWhole) - 1) < oddShape;
}

export function liveShare(pen: Pen, f: LookFrame): number {
  const live = liveOf(f.draw, f.page.guest);
  if (f.page.guest) forgetLive();
  if (live !== null) follow(pen, f);
  const want = live !== null && !eye.stale && usable(eye.shot, live) ? 1 : 0;
  const by = Math.max(0, Math.min(0.1, f.t - state.shareAt)) / fadeSeconds;
  state.shareAt = f.t;
  state.share = f.still || eye.shot === null ? want : want > state.share ? Math.min(1, state.share + by) : Math.max(want, state.share - by);
  if (state.share < 1) state.settled = false;
  if (state.share === 0 && eye.stale) drop();
  return state.share;
}

export function stillWaiting(f: LookFrame): boolean {
  return liveOf(f.draw, f.page.guest) !== null && eye.on && state.share === 0 && seams.now() - eye.since > waitingMs;
}

export function liveRests(f: LookFrame): boolean {
  return state.settled && state.share === 1 && f.draw === state.painted;
}

function between(was: View, to: View, e: number): View {
  return { ...to, x: mix(was.x, to.x, e), wide: mix(was.wide, to.wide, e), unit: mix(was.unit, to.unit, e), box: [0, 1, 2, 3].map((i) => mix(was.box[i] as number, to.box[i] as number, e)) as unknown as Box };
}

function touchedUp(up: Up): boolean {
  const { pen } = eye;
  if (pen === null || !up.still || up.draw !== state.painted || !state.settled || state.seen === null) return false;
  photo(pen, state.seen, 1);
  return true;
}

function photo(pen: Pen, view: View, a: number): void {
  const { shot } = eye;
  if (shot === null) return;
  const [x, y, X, Y] = view.box;
  const whole = wideOf(view.board);
  const k = pen.k;
  k.save();
  pen.round(x, y, X - x, Y - y, corner);
  k.clip();
  k.globalAlpha = a;
  k.drawImage(shot as unknown as HTMLImageElement, ((view.x + flatMargin) / whole) * shot.naturalWidth, (edgeCut / flatWhole) * shot.naturalHeight, (view.wide / whole) * shot.naturalWidth, (boardTall / flatWhole) * shot.naturalHeight, x, y, X - x, Y - y);
  if (state.layer !== null) k.drawImage(state.layer, x - layerAt.x, y - layerAt.y, X - x, Y - y, x, y, X - x, Y - y);
  k.restore();
  k.globalAlpha = 1;
}

export function paintLive(pen: Pen, f: LookFrame, circuit: Circuit | null, build: Build, room: Box, a: number): void {
  const live = build.live ?? state.live;
  if (live === null) return;
  const draw = f.draw as unknown as Shown;
  const spots = spotsOf(targetOf(circuit, draw, build.mark).holes, live);
  const wrong = build.saw?.kind === "wrong" ? build.saw : null;
  const seenAs = spotsOf([wrong?.hole, wrong?.want].filter((hole): hole is string => typeof hole === "string"), live);
  const key = JSON.stringify([draw.at, draw.lit, build.kind, build.mark, wrong, live.board, room.map(Math.round)]);
  if (key !== state.key) {
    const appearing = state.seen === null || state.share === 0 || f.still || state.seen.board !== live.board;
    Object.assign(state, { key, was: appearing ? null : state.seen, before: appearing ? null : state.marks, changedAt: appearing ? -Infinity : f.t });
  }
  const p = f.still || f.t < state.changedAt ? 1 : Math.min(1, (f.t - state.changedAt) / settleSeconds);
  const made = JSON.stringify([key, draw.id, draw.key, draw.ends, live.rails]);
  if (state.marks === null || state.view === null || state.made !== made || !pen.kept.has(keptHere)) {
    pen.kept.set(keptHere, true);
    state.view = viewOf(live.board, [...spots, ...seenAs], room, state.view);
    state.marks = marksFor(circuit, draw, build, live, state.view, [area[0], Math.max(area[1], room[1] - 40), area[2], room[3] + 8], (words, size) => pen.wide(words, size, size === tagSize ? 700 : 600));
    Object.assign(state, { made, layered: "" });
  }
  const { view, marks } = state;
  const seen = state.was === null ? view : between(state.was, view, ease((p - 0.1) / 0.5));
  const old = state.before !== null && p < leaveBy ? state.before : null;
  Object.assign(state, { seen, live, painted: f.draw });
  if (p < 1 || state.layered !== made) layered(pen, old ?? marks, seen, old === null ? p : mix(1, enterFrom, p / leaveBy), mix(dimmed(state.before ?? marks), dimmed(marks), ease(p)));
  state.layered = p < 1 ? "" : made;
  photo(pen, seen, a);
  outside(pen, seen, a);
  state.settled = p >= 1 && a >= 0.999 && f.a >= 0.999 && pen.scatter === 0;
}

function outside(pen: Pen, view: View, a: number): void {
  if (state.layer === null || a <= 0) return;
  const [x, y, X, Y] = view.box;
  const k = pen.k;
  k.save();
  k.beginPath();
  k.rect(layerAt.x, layerAt.y, layerAt.wide, layerAt.tall);
  k.rect(x, y, X - x, Y - y);
  k.clip("evenodd");
  k.globalAlpha = a;
  k.drawImage(state.layer, layerAt.x, layerAt.y);
  k.restore();
  k.globalAlpha = 1;
}

function dimmed(marks: Marks): number {
  return marks.rings.length > 0 || marks.body !== null ? 0.3 : 0.08;
}

function layered(pen: Pen, marks: Marks, view: View, p: number, dim: number): void {
  state.layer ??= pen.makeCanvas(layerAt.wide, layerAt.tall);
  const context = state.layer.getContext("2d");
  if (context === null) return;
  const k = pen.k;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalAlpha = 1;
  context.globalCompositeOperation = "source-over";
  context.clearRect(0, 0, layerAt.wide, layerAt.tall);
  context.setTransform(1, 0, 0, 1, -layerAt.x, -layerAt.y);
  pen.k = context;
  try {
    wash(pen, marks, view, ease((p - enterFrom) / 0.5), dim);
    edges(pen, view);
    marked(pen, marks, view, p);
  } finally {
    pen.k = k;
  }
}

function wash(pen: Pen, marks: Marks, view: View, e: number, dim: number): void {
  const [x, y, X, Y] = view.box;
  const k = pen.k;
  k.fillStyle = "#07090F";
  k.globalAlpha = dim;
  k.fillRect(x, y, X - x, Y - y);
  if (marks.rings.length > 0 || marks.body !== null) {
    k.globalCompositeOperation = "destination-out";
    const clear = (at: At, r: number, by = 1) => {
      const g = k.createRadialGradient(at.x, at.y, r * 0.2, at.x, at.y, r);
      g.addColorStop(0, "rgba(0,0,0,1)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      k.globalAlpha = e * by;
      k.fillStyle = g;
      k.fillRect(at.x - r, at.y - r, r * 2, r * 2);
    };
    for (const ring of marks.rings) clear(ring, view.unit * 4.6);
    const path = marks.line?.path ?? [];
    const long = path.length < 2 ? 0 : Math.hypot((path[path.length - 1] as At).x - (path[0] as At).x, (path[path.length - 1] as At).y - (path[0] as At).y);
    const spots = Math.ceil(long / (view.unit * 1.6));
    for (let i = 0; i <= spots && spots > 0; i += 1) clear(path[Math.round((i / spots) * (path.length - 1))] as At, view.unit * 4, 0.5);
    if (marks.body !== null) {
      const [a, b, A, B] = marks.body.box;
      k.globalAlpha = e;
      k.fillStyle = "#000000";
      k.fillRect(a, b, A - a, B - b);
    }
    k.globalCompositeOperation = "source-over";
  }
  k.globalAlpha = 1;
}

function edges(pen: Pen, view: View): void {
  const [x, y, X, Y] = view.box;
  const k = pen.k;
  for (const [cut, from, to] of [[view.x > -1.9, x, x + 76], [view.x + view.wide < wideOf(view.board) - 2.1, X, X - 76]] as [boolean, number, number][]) {
    if (!cut) continue;
    const g = k.createLinearGradient(from, 0, to, 0);
    g.addColorStop(0, "rgba(9,10,18,0.96)");
    g.addColorStop(1, "rgba(9,10,18,0)");
    k.fillStyle = g;
    k.fillRect(Math.min(from, to), y, 76, Y - y);
  }
  pen.round(x + 1, y + 1, X - x - 2, Y - y - 2, corner);
  k.strokeStyle = "#C9D3E6";
  k.lineWidth = 2;
  k.globalAlpha = 0.4;
  k.stroke();
  k.globalAlpha = 1;
}

function circle(k: CanvasRenderingContext2D, at: At, r: number, c: string, w: number): void {
  k.beginPath();
  k.arc(at.x, at.y, r, 0, 7);
  k.strokeStyle = c;
  k.lineWidth = w;
  k.stroke();
}

function stroke(pen: Pen, path: readonly At[], c: string, w: number, a: number): void {
  pen.line(path.map((at) => [at.x, at.y]), c, w, a, { flat: 1 });
}

function marked(pen: Pen, marks: Marks, view: View, p: number): void {
  const k = pen.k;
  const close = ease((p - enterFrom) / 0.4);
  const drawn = ease((p - 0.55) / 0.45);
  const told = ease((p - 0.6) / 0.35);
  const thick = Math.max(4, view.unit * 0.15);
  if (marks.body !== null) body(pen, marks.body, view.unit, thick, close);
  if (marks.line !== null && marks.line.path.length > 1 && drawn > 0) {
    const path = marks.line.path.slice(0, Math.max(2, Math.round(drawn * marks.line.path.length)));
    const wide = lineWide(view.unit);
    stroke(pen, path, edgeInk, wide + 9, 1);
    stroke(pen, path, "#FFFFFF", wide + 4, 1);
    stroke(pen, path, wireInk[marks.line.colour] ?? "#FFFFFF", wide, 1);
  }
  for (const ring of marks.rings) {
    if (ring.tone === "cross") continue;
    const r = marks.radius * mix(2.6, 1, close);
    k.globalAlpha = close * (ring.tone === "faint" ? 0.55 : 1);
    circle(k, ring, r, edgeInk, thick + 5);
    circle(k, ring, r, tones[ring.tone], thick);
  }
  k.globalAlpha = 1;
  for (const probe of marks.probes) probePen(pen, probe, view.unit, close);
  for (const ring of marks.rings) {
    if (ring.tone !== "cross") continue;
    const arm = marks.radius * 0.78;
    for (const [c, w] of [[edgeInk, thick + 9], ["#FFFFFF", thick + 5], [tones.cross, thick + 1]] as [string, number][]) for (const way of [1, -1]) stroke(pen, [{ x: ring.x - arm, y: ring.y - arm * way }, { x: ring.x + arm, y: ring.y + arm * way }], c, w, close);
  }
  for (const pill of marks.pills) pillOn(pen, pill, told);
}

function pillOn(pen: Pen, pill: Pill, a: number): void {
  if (a <= 0.01) return;
  const k = pen.k;
  const c = tones[pill.tone];
  if (pill.lead !== null) {
    stroke(pen, pill.lead, edgeInk, 7, a);
    stroke(pen, pill.lead, c, 3, a);
  }
  const [x, y] = [pill.x - pill.wide / 2, pill.y - pill.tall / 2];
  pen.round(x, y, pill.wide, pill.tall, 13);
  k.globalAlpha = a * 0.94;
  k.fillStyle = edgeInk;
  k.fill();
  k.globalAlpha = a;
  k.strokeStyle = c;
  k.lineWidth = 2.5;
  k.stroke();
  k.globalAlpha = 1;
  bareText(pen, pill.tag, x + 15, pill.y + 2, tagSize, c, a, "left", 700);
  if (pill.word !== "") bareText(pen, pill.word, x + pill.wide - 15, pill.y + 2, wordSize, lookTheme.ink, a, "right", 600);
}

function body(pen: Pen, at: NonNullable<Marks["body"]>, unit: number, thick: number, a: number): void {
  if (a <= 0.01) return;
  const k = pen.k;
  const [x, y, X, Y] = at.box;
  const middle = (y + Y) / 2;
  const left = at.usb === "left";
  const outline = (c: string, w: number, dash: number[]) => {
    pen.round(x, y, X - x, Y - y, unit * 0.5);
    k.setLineDash(dash);
    k.strokeStyle = c;
    k.lineWidth = w;
    k.stroke();
    k.setLineDash([]);
  };
  k.globalAlpha = a;
  outline(edgeInk, thick + 5, []);
  outline(tones.step, thick, [unit * 0.8, unit * 0.45]);
  const [wide, tall] = [unit * 2.2, unit * 3];
  const from = left ? x - unit * 0.7 : X + unit * 0.7 - wide;
  pen.round(from, middle - tall / 2, wide, tall, unit * 0.25);
  k.fillStyle = "#C6CCD3";
  k.fill();
  k.strokeStyle = edgeInk;
  k.lineWidth = 4;
  k.stroke();
  k.globalAlpha = 1;
  const long = pen.wide(usbHere, tagSize, 700) + 30;
  pillOn(pen, { hole: "", tag: usbHere, word: "", x: left ? from + wide + 14 + long / 2 : from - 14 - long / 2, y: middle, wide: long, tall: pillTall, tone: "step", lead: null }, a);
}

function probePen(pen: Pen, probe: Probe, unit: number, a: number): void {
  if (a <= 0.01) return;
  const k = pen.k;
  const hue = probe.hue === "red" ? "#E0483C" : "#262A30";
  const turned = (points: [number, number][]) => {
    const [c, s] = [Math.cos((probe.angle * Math.PI) / 180), Math.sin((probe.angle * Math.PI) / 180)];
    return points.map(([x, y]) => [probe.x + (x * c - y * s) * unit, probe.y + (x * s + y * c) * unit]);
  };
  const tip = turned([[0, 0], [-0.12, -1.4], [0.12, -1.4]]);
  const grip = turned([[-0.24, -1.4], [0.24, -1.4], [0.36, -2], [0.36, -probeLong], [-0.36, -probeLong], [-0.36, -2]]);
  k.lineJoin = "round";
  pen.line(grip, edgeInk, 11, a, { shut: 1, flat: 1 });
  pen.line(grip, "#FFFFFF", 6, a, { shut: 1, flat: 1 });
  pen.area(grip, hue, a);
  pen.line(tip, edgeInk, 6, a, { shut: 1, flat: 1 });
  pen.area(tip, "#E6EAEF", a);
}
