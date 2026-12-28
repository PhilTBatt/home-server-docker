import { render, type ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { CircuitFrame, CircuitView, GuideStep } from "../wall-circuit.js";
import { badCircuitLine } from "../wall-circuit.js";
import { bodyBox, bodyOf, boardBox, fitBox, fitView, holePoint, isOffBoard, mostPitchPx, pitch, wirePath, type Point, type Size } from "./circuits/geometry.js";
import { picoPins, readCircuit, stripOf, type Circuit, type Part } from "./circuits/model.js";
import { BoardView, type OverlayContext } from "./circuits/ui/board-view.js";
import { DiagramView } from "./circuits/ui/diagram-view.js";
import { PartShape } from "./circuits/ui/part-shapes.js";
import { CurrentDots, decorationsOf } from "./circuits/ui/run-layer.js";
import { ampsWords } from "./circuits/units.js";

export type WallLayout = { sides: boolean; shown: Circuit; spots: ReadonlyMap<string, Point>; band: { left: number; right: number } };
export type Readout = { key: string; x: number; y: number; text: string; tone: "lit" | "plain" };
export type PinBadge = { key: string; x: number; y: number; text: string; mode: "in" | "out"; high: boolean };

const drawn = new WeakSet<HTMLElement>();
const read: { text: string; circuit: Circuit | null } = { text: "", circuit: null };
const laid: { circuit: Circuit | null; width: number; height: number; layout: WallLayout | null } = { circuit: null, width: 0, height: 0, layout: null };
const sideGap = 14;
const stackGap = 40;
const fitPad = 20;
const readoutFont = 11;

export function checked(value: unknown): Circuit | null {
  const text = JSON.stringify(value);
  if (text === read.text) return read.circuit;
  const got = readCircuit(value);
  read.text = text;
  read.circuit = "problem" in got ? null : got.circuit;
  return read.circuit;
}

export function scaleOf(shown: number, laid: number): number {
  const scale = laid > 0 ? shown / laid : 1;
  return Number.isFinite(scale) && scale >= 0.2 && scale <= 8 ? Math.round(scale * 1000) / 1000 : 1;
}

function boardRoom(circuit: Circuit) {
  const plastic = boardBox(circuit.board);
  return { x: plastic.x - 6, y: plastic.y - 6, width: plastic.width + 12, height: plastic.height + 12 };
}

function middleOf(part: Part): Point {
  const points = part.at.map(holePoint);
  return { x: points.reduce((sum, point) => sum + point.x, 0) / points.length, y: points.reduce((sum, point) => sum + point.y, 0) / points.length };
}

function sizeOf(part: Part): { width: number; height: number } {
  const box = bodyBox(bodyOf(part, { x: 0, y: 0 }));
  return { width: box.width, height: box.height };
}

export function wallLayout(circuit: Circuit, size: Size): WallLayout {
  const leads = circuit.parts.filter(isOffBoard);
  const room = boardRoom(circuit);
  const centre = room.x + room.width / 2;
  const sideOf = (part: Part) => (middleOf(part).x < centre ? "left" : "right");
  const band = { left: 0, right: 0 };
  for (const part of leads) band[sideOf(part)] = Math.max(band[sideOf(part)], sizeOf(part).width + 2 * sideGap);
  const most = mostPitchPx / pitch;
  const beside = Math.min(most, (size.width - fitPad) / (room.width + band.left + band.right), (size.height - fitPad) / room.height);
  const above = fitView(fitBox(circuit), size).k;
  if (leads.length === 0 || !(beside >= above)) return { sides: false, shown: circuit, spots: new Map(), band: { left: 0, right: 0 } };
  const spots = new Map<string, Point>();
  const half = room.y + room.height / 2;
  for (const side of ["left", "right"] as const) {
    const row = leads
      .filter((part) => sideOf(part) === side)
      .map((part) => {
        const legs = middleOf(part);
        const tall = sizeOf(part).height;
        const wanted = legs.y + (legs.y < half ? 60 : -60);
        return { part, tall, y: Math.min(room.y + room.height - tall / 2, Math.max(room.y + tall / 2, wanted)) };
      })
      .sort((one, other) => one.y - other.y || (one.part.id < other.part.id ? -1 : 1));
    for (let index = 1; index < row.length; index += 1) {
      const before = row[index - 1] as (typeof row)[number];
      const one = row[index] as (typeof row)[number];
      one.y = Math.max(one.y, before.y + before.tall / 2 + one.tall / 2 + stackGap);
    }
    const last = row[row.length - 1];
    const over = last === undefined ? 0 : last.y + last.tall / 2 - (room.y + room.height);
    const x = side === "left" ? room.x - band.left / 2 : room.x + room.width + band.right / 2;
    for (const one of row) spots.set(one.part.id, { x, y: Math.round(over > 0 ? one.y - over : one.y) });
  }
  return { sides: true, shown: { ...circuit, parts: circuit.parts.filter((part) => !isOffBoard(part)) }, spots, band };
}

export function layoutFor(circuit: Circuit, size: Size): WallLayout {
  if (laid.layout !== null && laid.circuit === circuit && laid.width === size.width && laid.height === size.height) return laid.layout;
  const layout = wallLayout(circuit, size);
  Object.assign(laid, { circuit, width: size.width, height: size.height, layout });
  return layout;
}

export function coverOf(layout: WallLayout, circuit: Circuit, size: Size): { top: number; right: number; bottom: number; left: number } {
  if (!layout.sides) return { top: 0, right: 0, bottom: 0, left: 0 };
  const room = boardRoom(circuit);
  const k = Math.min(mostPitchPx / pitch, (size.width - fitPad) / (room.width + layout.band.left + layout.band.right), (size.height - fitPad) / room.height);
  return { top: 0, right: Math.floor(layout.band.right * k), bottom: 0, left: Math.floor(layout.band.left * k) };
}

function centreOf(part: Part, spot: Point | undefined): Point {
  const body = bodyOf(part, spot);
  if (body.shape === "bar") return { x: (body.from.x + body.to.x) / 2, y: (body.from.y + body.to.y) / 2 };
  if (body.shape === "round") return { x: body.x, y: body.y };
  return { x: body.x + body.width / 2, y: body.y + body.height / 2 };
}

export function readoutsOf(circuit: Circuit, frame: CircuitFrame | null, spots: ReadonlyMap<string, Point>): Readout[] {
  if (frame === null) return [];
  const readings = new Map(frame.parts.map((one) => [one.id, one] as const));
  const shown: Readout[] = [];
  for (const part of circuit.parts) {
    const reading = readings.get(part.id);
    if (reading === undefined || reading.state === "burnt" || reading.state === "smoking") continue;
    const tone = reading.state === "lit" ? "lit" : "plain";
    if (part.kind === "led") {
      const centre = centreOf(part, undefined);
      shown.push({ key: part.id, x: centre.x, y: centre.y - 24, text: ampsWords(Math.abs(reading.amps)), tone });
    } else if (isOffBoard(part)) {
      const spot = spots.get(part.id);
      if (spot === undefined) continue;
      const box = bodyBox(bodyOf(part, spot));
      shown.push({ key: part.id, x: box.x + box.width / 2, y: box.y + box.height + 14, text: ampsWords(Math.abs(reading.amps)), tone });
    }
  }
  return shown;
}

function usedStrips(circuit: Circuit, skip: string): Set<string> {
  const used = new Set<string>();
  for (const part of circuit.parts) if (part.id !== skip) for (const hole of part.at) used.add(stripOf(hole));
  for (const wire of circuit.wires) {
    used.add(stripOf(wire.from));
    used.add(stripOf(wire.to));
  }
  return used;
}

export function pinBadgesOf(circuit: Circuit, frame: CircuitFrame | null): PinBadge[] {
  const pico = circuit.parts.find((part) => part.kind === "pico");
  if (frame === null || pico === undefined) return [];
  const used = usedStrips(circuit, pico.id);
  const body = bodyOf(pico);
  const middle = body.shape === "box" ? body.y + body.height / 2 : 0;
  const badges: PinBadge[] = [];
  for (const pin of frame.pins) {
    const known = picoPins.find((one) => one.gpio === pin.gpio);
    const hole = known === undefined ? undefined : pico.at[known.pin - 1];
    if (hole === undefined || (pin.mode === "in" && !used.has(stripOf(hole)))) continue;
    const point = holePoint(hole);
    const level = Math.min(1, Math.max(0, pin.level));
    const text = pin.mode === "in" ? (level >= 0.5 ? "1" : "0") : level >= 0.995 ? "1" : level <= 0.005 ? "0" : `${Math.round(level * 100)}%`;
    badges.push({ key: `gp${pin.gpio}`, x: point.x, y: point.y < middle ? point.y + 38 : point.y - 38, text, mode: pin.mode, high: level >= 0.5 });
  }
  return badges;
}

function pillWidth(text: string): number {
  return Math.round(text.length * readoutFont * 0.6 + 12);
}

export function Readouts({ readouts, badges }: { readouts: readonly Readout[]; badges: readonly PinBadge[] }) {
  return (
    <g class="ccw-readouts">
      {readouts.map((one) => (
        <g key={one.key} class={`ccw-readout ccw-readout-${one.tone}`}>
          <rect x={one.x - pillWidth(one.text) / 2} y={one.y - 8.5} width={pillWidth(one.text)} height="17" rx="8.5" />
          <text x={one.x} y={one.y + 4} text-anchor="middle" font-size={readoutFont}>
            {one.text}
          </text>
        </g>
      ))}
      {badges.map((one) => (
        <g key={one.key} class={`ccw-pin ccw-pin-${one.mode}${one.high ? " ccw-pin-high" : ""}`}>
          <rect x={one.x - 8.5} y={one.y - 10} width="17" height="20" rx="4" />
          <text x={one.x} y={one.y + 4.5} text-anchor="middle" font-size={one.text.length > 1 ? 7.5 : 13}>
            {one.text}
          </text>
        </g>
      ))}
    </g>
  );
}

function Unscaled({ children }: { children: (size: Size) => ComponentChildren }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const box = outer.current;
    const held = inner.current;
    if (box === null || held === null) return;
    const fit = () => {
      const scale = scaleOf(box.getBoundingClientRect().width, box.offsetWidth);
      const width = Math.round(box.offsetWidth * scale);
      const height = Math.round(box.offsetHeight * scale);
      held.style.width = `${width}px`;
      held.style.height = `${height}px`;
      held.style.transform = `scale(${1 / scale})`;
      setSize((before) => (before.width === width && before.height === height ? before : { width, height }));
    };
    fit();
    const watcher = new ResizeObserver(fit);
    watcher.observe(box);
    window.addEventListener("resize", fit);
    return () => {
      watcher.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);
  return (
    <div ref={outer} class="ccw-unscaled-box">
      <div ref={inner} class="ccw-unscaled">
        {size.width > 0 ? children(size) : null}
      </div>
    </div>
  );
}

export function WallBoard({ circuit, view, size }: { circuit: Circuit; view: CircuitView; size: Size }) {
  const frame = view.frame;
  const layout = layoutFor(circuit, size);
  const cover = coverOf(layout, circuit, size);
  const decorate = decorationsOf(circuit, frame);
  const leads = layout.sides ? circuit.parts.filter(isOffBoard) : [];
  const overlay = (context: OverlayContext) => {
    const spots = layout.sides ? layout.spots : context.spots;
    return (
      <g>
        {leads.map((part) => (
          <PartShape key={part.id} part={part} spot={layout.spots.get(part.id)} decoration={decorate(part)} />
        ))}
        <CurrentDots context={layout.sides ? { ...context, spots } : context} circuit={circuit} frame={frame} running={view.moving} />
        <Readouts readouts={readoutsOf(circuit, frame, spots)} badges={pinBadgesOf(circuit, frame)} />
      </g>
    );
  };
  return <BoardView circuit={layout.shown} readOnly cover={cover} fitKey={`${read.text} ${cover.left} ${cover.right}`} label={`${view.title}, on the breadboard`} decorate={decorate} overlay={overlay} />;
}

export function Faults({ view }: { view: CircuitView }) {
  if (view.faults.length === 0) return null;
  return (
    <ul class="ccw-faults" aria-label="What's gone wrong">
      {view.faults.map((words) => (
        <li key={words} class="ccw-fault">
          {words}
        </li>
      ))}
    </ul>
  );
}

export function Stale({ view }: { view: CircuitView }) {
  if (view.note === "") return null;
  return (
    <p class="ccw-stale" role="status">
      {view.note}
    </p>
  );
}

export function guideMarks(circuit: Circuit, flash: { what: "wire" | "part"; id: string } | null): { path: string | null; holes: string[] } {
  if (flash === null) return { path: null, holes: [] };
  if (flash.what === "wire") {
    const wire = circuit.wires.find((one) => one.id === flash.id);
    return wire === undefined ? { path: null, holes: [] } : { path: wirePath(wire), holes: [wire.from, wire.to] };
  }
  const part = circuit.parts.find((one) => one.id === flash.id);
  if (part === undefined) return { path: null, holes: [] };
  return { path: null, holes: part.kind === "pico" ? [part.at[0] as string, part.at[19] as string, part.at[20] as string, part.at[39] as string] : [...part.at] };
}

export function GuideBoard({ circuit, guide, size, moving }: { circuit: Circuit; guide: GuideStep; size: Size; moving: boolean }) {
  const layout = layoutFor(circuit, size);
  const cover = coverOf(layout, circuit, size);
  const leads = layout.sides ? circuit.parts.filter(isOffBoard) : [];
  const marks = guideMarks(layout.shown, guide.flash);
  const overlay = (context: OverlayContext) => (
    <g>
      {leads.map((part) => (
        <PartShape key={part.id} part={part} spot={layout.spots.get(part.id)} />
      ))}
      <g class="ccw-guide-mark" pointer-events="none">
        {marks.path === null ? null : <path d={marks.path} fill="none" stroke="#ffd166" stroke-width="3" stroke-linecap="round" />}
        {marks.holes.map((hole) => {
          const at = context.holePoint(hole);
          return <circle key={hole} cx={at.x} cy={at.y} r="11" fill="none" stroke="#ffd166" stroke-width="2.6" />;
        })}
      </g>
      <g key={guide.key} class={moving ? "ccw-guide-pulse" : "ccw-guide-still"} pointer-events="none">
        {marks.path === null ? null : <path d={marks.path} fill="none" stroke="#ffd166" stroke-width="13" stroke-linecap="round" />}
        {marks.holes.map((hole) => {
          const at = context.holePoint(hole);
          return <circle key={hole} cx={at.x} cy={at.y} r="11" fill="#ffd166" />;
        })}
      </g>
    </g>
  );
  return <BoardView circuit={layout.shown} readOnly cover={cover} fitKey={`${guide.show} ${circuit.parts.length} ${circuit.wires.length} ${cover.left} ${cover.right}`} label="The board for this step" overlay={overlay} />;
}

export const guideLongFrom = 330;

export function guideLong({ say, done }: Pick<GuideStep, "say" | "done">): boolean {
  return say.length * 2 + done.length > guideLongFrom;
}

export function GuideCard({ view, guide }: { view: CircuitView; guide: GuideStep }) {
  const circuit = guide.show === "words" ? null : checked(view.circuit);
  return (
    <div class={`ccw-guide ccw-guide-${circuit === null ? "alone" : guide.show}${guideLong(guide) ? " ccw-guide-long" : ""}`}>
      <div class="ccw-guide-words">
        <p class="ccw-guide-count">
          <span class="ccw-guide-step">{guide.step}</span>
          <span class="ccw-guide-of">of {guide.of}</span>
        </p>
        <p class="ccw-guide-say">{guide.say}</p>
        {guide.done === "" ? null : <p class="ccw-guide-done">Done when: {guide.done}</p>}
        <p class="ccw-guide-hint">Say next step, go back, or show me where a wire goes.</p>
      </div>
      {circuit === null ? null : <div class="ccw-guide-board">{guide.show === "diagram" ? <DiagramView circuit={circuit} label="A drawing for this step" /> : <Unscaled>{(size) => <GuideBoard circuit={circuit} guide={guide} size={size} moving={view.moving} />}</Unscaled>}</div>}
    </div>
  );
}

export function CircuitBoard({ view }: { view: CircuitView }) {
  if (view.guide !== undefined) return <GuideCard view={view} guide={view.guide} />;
  if (view.state !== "shown") return <p class="ccw-empty">{view.line}</p>;
  const circuit = checked(view.circuit);
  if (circuit === null) return <p class="ccw-empty">{badCircuitLine}</p>;
  return (
    <div class="ccw-stack">
      <div class={`ccw-board${view.note === "" ? "" : " ccw-board-stale"}`}>
        <Unscaled>{(size) => <WallBoard circuit={circuit} view={view} size={size} />}</Unscaled>
        <Stale view={view} />
      </div>
      <Faults view={view} />
    </div>
  );
}

export function drawCircuit(box: HTMLElement, view: CircuitView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<CircuitBoard view={view} />, box);
}

export function forgetCircuit(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
