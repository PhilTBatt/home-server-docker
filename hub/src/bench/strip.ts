import type { LookFrame, Pen } from "../../wall-look-pen.js";
import { ease, mix } from "../../wall-look-pen.js";
import type { Build } from "./build.js";
import { drawStrip, sawTone, stripFor, stripLeft, stripWide, type Drawer, type Strip } from "./need.js";

type Side = { strip: Strip; canvas: HTMLCanvasElement | null };

export const stripSeconds = 0.6;
export const stripTallest = 300;
const noteSize = 30;
const state = { now: null as Side | null, was: null as Side | null, at: -Infinity, for: null as unknown };

export function stripOf(pen: Pen, build: Build, under: number, aside: number): Strip | null {
  return pen.keep(`strip${Math.round(under)}/${aside}/${JSON.stringify([build.kind, build.need, build.saw, build.live !== null])}`, () => stripFor(pen, build, under, aside));
}

export function forgetStrip(): void {
  Object.assign(state, { now: null, was: null, at: -Infinity, for: null });
}

export function stripSettled(): boolean {
  return state.was === null;
}

function sheeted(pen: Pen, strip: Strip, drawer: Drawer, spare: HTMLCanvasElement | null): HTMLCanvasElement | null {
  const canvas = spare ?? pen.makeCanvas(stripWide, stripTallest);
  const context = canvas.getContext("2d");
  if (context === null) return null;
  const { k, view, scatter } = pen;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalAlpha = 1;
  context.clearRect(0, 0, stripWide, stripTallest);
  context.setTransform(1, 0, 0, 1, -stripLeft, -strip.top);
  Object.assign(pen, { k: context, scatter: 0 });
  try {
    drawStrip(pen, strip, drawer);
  } finally {
    Object.assign(pen, { k, view, scatter });
  }
  return canvas;
}

export function paintStrip(pen: Pen, f: LookFrame, strip: Strip | null, drawer: Drawer, a: number): void {
  if (strip === null) return forgetStrip();
  if (state.now === null || state.now.strip.key !== strip.key || state.for !== pen.kept.get("strip-drawn")) {
    const spare = state.was?.canvas ?? null;
    state.was = f.still || state.now?.strip.key === strip.key ? null : state.now;
    state.at = f.t;
    state.now = { strip, canvas: sheeted(pen, strip, drawer, state.was === null ? (state.now?.canvas ?? spare) : spare) };
    state.for = {};
    pen.kept.set("strip-drawn", state.for);
  }
  const p = state.was === null || f.still || f.t < state.at ? 1 : Math.min(1, (f.t - state.at) / stripSeconds);
  const e = ease(p);
  const from = state.was?.strip ?? strip;
  pen.card(stripLeft, mix(from.top, strip.top, e), stripWide, mix(from.tall, strip.tall, e), a, { r: 18, f: 0.92, bg: "#10131E", ...(strip.build.saw === null ? {} : { on: 1, c: sawTone[strip.build.saw.kind] }) });
  const put = (side: Side, share: number) => {
    if (share <= 0.01 || side.canvas === null) return;
    pen.k.globalAlpha = share * a;
    pen.k.drawImage(side.canvas, 0, 0, stripWide, side.strip.tall, stripLeft, side.strip.top, stripWide, side.strip.tall);
    pen.k.globalAlpha = 1;
  };
  if (state.was !== null) put(state.was, 1 - ease(p * 2));
  put(state.now, state.was === null ? 1 : ease(p * 2 - 1));
  if (p >= 1) state.was = null;
}

export function noteOn(pen: Pen, words: string, a: number): void {
  if (a <= 0.01) return;
  const wide = pen.wide(words, noteSize, 600) + 92;
  const [x, y] = [stripLeft, 196];
  pen.card(x, y, wide, 56, a, { r: 16, f: 0.9, bg: "#10131E" });
  const at = y + 28;
  pen.round(x + 20, at - 11, 28, 22, 6);
  const k = pen.k;
  k.globalAlpha = a;
  k.strokeStyle = pen.colour("soft");
  k.lineWidth = 3;
  k.stroke();
  k.globalAlpha = 1;
  pen.line([[x + 48, at - 3], [x + 60, at - 9], [x + 60, at + 9], [x + 48, at + 3]], "soft", 3, a, { flat: 1 });
  pen.text(words, x + 74, at + 1, noteSize, "soft", a, "left", 600);
}
