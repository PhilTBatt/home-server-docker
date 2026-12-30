import { Component, type ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { catalogue, columnsOf, isHole, picoPins, pinsAlong, stripOf, type Board, type Circuit, type Hole, type Kind, type Part, type Wire } from "../model.js";
import {
  aimRelease,
  between,
  boardBox,
  breakouts,
  clampView,
  clearHit,
  coveredHoles,
  fitCircuit,
  fitFor,
  framed,
  hitTest,
  holeKeys,
  keyStep,
  holePoint,
  loupeSize,
  loupeSpot,
  loupeView,
  nearestHole,
  netsOf,
  noCover,
  offBoardSpots,
  panBounds,
  partBounds,
  pinched,
  pitch,
  pitchPx,
  actPitchPx,
  sureLeastPx,
  reachPx,
  rowNames,
  sameView,
  shownWhole,
  startHole,
  stripPath,
  toWorld,
  visibleWorld,
  wirePath,
  worldBox,
  zoomAbout,
  zoomedTo,
  type Box,
  type Cover,
  type Hit,
  type Point,
  type Size,
  type View,
} from "../geometry.js";
import { legSpot, movePart, moveLeg, moveWireEnd, partSpot, place, placement, tap, tapHole, wireEndSpot, wireSpot, type StudioState } from "../store.js";
import { boardSummary, holeSaid } from "../words.js";
import { FitIcon } from "./icons.js";
import { ledHues, PartShape, wireHues, type Decoration } from "./part-shapes.js";

export type OverlayContext = { circuit: Circuit; view: View; size: Size; pitchPx: number; spots: ReadonlyMap<string, Point>; holePoint: (hole: Hole) => Point };
export type BoardEdit = { state: StudioState; apply: (change: (state: StudioState) => StudioState) => void };
export type BoardRun = { press: (id: string, down: boolean) => void; pick: (hit: Hit) => void };
export type BoardFlash = { what: "part" | "wire"; id: string; key: number };
export type BoardViewProps = {
  circuit: Circuit;
  readOnly?: boolean;
  edit?: BoardEdit;
  showJoined?: boolean;
  cover?: Cover;
  fitKey?: string | number;
  label?: string;
  overlay?: (context: OverlayContext) => ComponentChildren;
  decorate?: (part: Part) => Decoration | null | undefined;
  run?: BoardRun;
  keepInView?: string | null;
  flash?: BoardFlash | null;
  focus?: { names: readonly string[]; key: number; near?: boolean } | null;
  frameBox?: { key: number; box: Box } | null;
};

type Aiming =
  | { what: "place"; kind: Kind }
  | { what: "wire"; from: Hole }
  | { what: "part"; id: string; leg: number; dx: number; dy: number }
  | { what: "leg"; id: string; leg: number }
  | { what: "wire-end"; id: string; end: "from" | "to" };
type Aim = { aiming: Aiming; hole: Hole | null };
type Gesture =
  | { kind: "idle" }
  | { kind: "press"; id: number; start: Point; hit: Hit; grab: Aiming | null; timer: number | null; touch: boolean }
  | { kind: "pan"; id: number; last: Point }
  | { kind: "aim"; id: number; start: Point; slid: boolean; aiming: Aiming; touch: boolean; last: Point }
  | { kind: "pinch"; last: { middle: Point; spread: number }; first: { middle: Point; spread: number }; from: View };
type Raster = { box: Box; k: number; every: boolean };
type Cue = { words: string; low: boolean; key: number };

const holdMs = 350;
const ghostMs = 450;
const cueMs = 1700;
const pulseMs = 1500;
const rasterMost = 6e6;
const everyColumnPx = 28;
const rulerEveryPx = 22;
const rulerBand = 18;
const nearColumns = 16;
const netHues: readonly string[] = ["#e5484d", "#2f7de1", "#1f9d63", "#e09b13", "#8e4ec6", "#0d9eb5", "#d6409f", "#6e7f1a", "#c2581b", "#5b5bd6"];
let boards = 0;

function columnNumbers(board: Board, every: boolean): number[] {
  const columns = columnsOf(board);
  if (every) return Array.from({ length: columns }, (_, index) => index + 1);
  const numbers = [1];
  for (let column = 5; column <= columns; column += 5) numbers.push(column);
  return numbers;
}

function GlowDefs() {
  return (
    <defs>
      {(["red", "yellow", "green", "blue", "white"] as const).map((colour) => (
        <radialGradient id={`cs-glow-${colour}`}>
          <stop offset="0" stop-color={ledHues[colour].lens} stop-opacity="0.95" />
          <stop offset="0.35" stop-color={ledHues[colour].lens} stop-opacity="0.5" />
          <stop offset="1" stop-color={ledHues[colour].lens} stop-opacity="0" />
        </radialGradient>
      ))}
    </defs>
  );
}

export function BoardLayer({ board, holes }: { board: Board; holes: string }) {
  const columns = columnsOf(board);
  const plastic = boardBox(board);
  const right = plastic.x + plastic.width;
  const numbers = columnNumbers(board, false);
  const letters = rowNames.slice(2, 12);
  const railEnd = columns * pitch + 8;
  return (
    <g>
      <rect x={plastic.x + 1.5} y={plastic.y + 3} width={plastic.width} height={plastic.height} rx="7" fill="#000" fill-opacity="0.35" />
      <rect x={plastic.x} y={plastic.y} width={plastic.width} height={plastic.height} rx="7" fill="#efe8d6" stroke="#c9c1ab" stroke-width="1" />
      <rect x={plastic.x} y={1.5 * pitch + 3.5} width={plastic.width} height="1.2" fill="#d6ceb8" />
      <rect x={plastic.x} y={15.5 * pitch - 4.7} width={plastic.width} height="1.2" fill="#d6ceb8" />
      <rect x={plastic.x} y={8 * pitch + 2} width={plastic.width} height={pitch - 4} fill="#dcd4bf" />
      <rect x={plastic.x} y={8 * pitch + 2} width={plastic.width} height="1.4" fill="#c4bca6" />
      <rect x={plastic.x} y={9 * pitch - 3.4} width={plastic.width} height="1.4" fill="#f7f2e4" />
      <g stroke-width="1.7" stroke-linecap="round">
        <line x1="12" y1={-11} x2={railEnd} y2={-11} stroke="#2f63c9" />
        <line x1="12" y1={pitch + 11} x2={railEnd} y2={pitch + 11} stroke="#d9382e" />
        <line x1="12" y1={16 * pitch - 11} x2={railEnd} y2={16 * pitch - 11} stroke="#2f63c9" />
        <line x1="12" y1={17 * pitch + 11} x2={railEnd} y2={17 * pitch + 11} stroke="#d9382e" />
      </g>
      <defs>
        <pattern id={holes} x={pitch / 2} y={pitch / 2} width={pitch} height={pitch} patternUnits="userSpaceOnUse">
          <rect x={pitch / 2 - 4} y={pitch / 2 - 4} width="8" height="8" rx="1.5" fill="#26282b" />
        </pattern>
      </defs>
      {[
        [-0.5, 2],
        [2.5, 5],
        [9.5, 5],
        [15.5, 2],
      ].map(([top, rows]) => (
        <rect x={pitch / 2} y={(top as number) * pitch} width={columns * pitch} height={(rows as number) * pitch} fill={`url(#${holes})`} />
      ))}
      <g class="cs-board-word" font-size="7.5" text-anchor="middle" fill="#8a826c">
        {numbers.map((column) => (
          <text x={column * pitch} y={2 * pitch + 2.7}>
            {column}
          </text>
        ))}
        {numbers.map((column) => (
          <text x={column * pitch} y={15 * pitch + 2.7}>
            {column}
          </text>
        ))}
        {letters.map((letter) => (
          <text x="5.5" y={holePoint(`${letter}1`).y + 2.7}>
            {letter}
          </text>
        ))}
        {letters.map((letter) => (
          <text x={right - 11.5} y={holePoint(`${letter}1`).y + 2.7}>
            {letter}
          </text>
        ))}
      </g>
      <g class="cs-board-word" font-size="10" text-anchor="middle">
        {[1, 17].map((row) => (
          <g fill="#d9382e">
            <text x="5.5" y={row * pitch + 3.5}>
              +
            </text>
            <text x={right - 11.5} y={row * pitch + 3.5}>
              +
            </text>
          </g>
        ))}
        {[0, 16].map((row) => (
          <g fill="#2f63c9">
            <text x="5.5" y={row * pitch + 3.5}>
              −
            </text>
            <text x={right - 11.5} y={row * pitch + 3.5}>
              −
            </text>
          </g>
        ))}
      </g>
    </g>
  );
}

function rasterBox(board: Board): Box {
  const plastic = boardBox(board);
  return { x: plastic.x - 1, y: plastic.y - 1, width: plastic.width + 3.5, height: plastic.height + 5 };
}

function overlap(a: Box, b: Box): Box | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

function holds(outer: Box, inner: Box): boolean {
  return inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 && inner.x + inner.width <= outer.x + outer.width + 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5;
}

function roundedPath(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  if (typeof context.roundRect === "function") context.roundRect(x, y, width, height, radius);
  else context.rect(x, y, width, height);
}

const holeRows: readonly number[] = [0, 1, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 16, 17];

function paintBoard(context: CanvasRenderingContext2D, board: Board, every: boolean, font: string): void {
  const columns = columnsOf(board);
  const plastic = boardBox(board);
  const right = plastic.x + plastic.width;
  context.fillStyle = "rgba(0, 0, 0, 0.35)";
  context.beginPath();
  roundedPath(context, plastic.x + 1.5, plastic.y + 3, plastic.width, plastic.height, 7);
  context.fill();
  context.fillStyle = "#efe8d6";
  context.beginPath();
  roundedPath(context, plastic.x, plastic.y, plastic.width, plastic.height, 7);
  context.fill();
  context.strokeStyle = "#c9c1ab";
  context.lineWidth = 1;
  context.stroke();
  context.fillStyle = "#d6ceb8";
  context.fillRect(plastic.x, 1.5 * pitch + 3.5, plastic.width, 1.2);
  context.fillRect(plastic.x, 15.5 * pitch - 4.7, plastic.width, 1.2);
  context.fillStyle = "#dcd4bf";
  context.fillRect(plastic.x, 8 * pitch + 2, plastic.width, pitch - 4);
  context.fillStyle = "#c4bca6";
  context.fillRect(plastic.x, 8 * pitch + 2, plastic.width, 1.4);
  context.fillStyle = "#f7f2e4";
  context.fillRect(plastic.x, 9 * pitch - 3.4, plastic.width, 1.4);
  context.lineWidth = 1.7;
  context.lineCap = "round";
  for (const [y, hue] of [
    [-11, "#2f63c9"],
    [pitch + 11, "#d9382e"],
    [16 * pitch - 11, "#2f63c9"],
    [17 * pitch + 11, "#d9382e"],
  ] as const) {
    context.strokeStyle = hue;
    context.beginPath();
    context.moveTo(12, y);
    context.lineTo(columns * pitch + 8, y);
    context.stroke();
  }
  context.fillStyle = "#26282b";
  context.beginPath();
  for (const row of holeRows) for (let column = 1; column <= columns; column += 1) roundedPath(context, column * pitch - 4, row * pitch - 4, 8, 8, 1.5);
  context.fill();
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  context.fillStyle = "#8a826c";
  context.font = `600 7.5px ${font}`;
  for (const column of columnNumbers(board, every)) {
    context.fillText(String(column), column * pitch, 2 * pitch + 2.7);
    context.fillText(String(column), column * pitch, 15 * pitch + 2.7);
  }
  for (const letter of rowNames.slice(2, 12)) {
    const y = holePoint(`${letter}1`).y + 2.7;
    context.fillText(letter, 5.5, y);
    context.fillText(letter, right - 11.5, y);
  }
  context.font = `600 10px ${font}`;
  for (const [row, mark, hue] of [
    [1, "+", "#d9382e"],
    [17, "+", "#d9382e"],
    [0, "−", "#2f63c9"],
    [16, "−", "#2f63c9"],
  ] as const) {
    context.fillStyle = hue;
    context.fillText(mark, 5.5, row * pitch + 3.5);
    context.fillText(mark, right - 11.5, row * pitch + 3.5);
  }
}

function NetsLayer({ circuit }: { circuit: Circuit }) {
  const nets = netsOf(circuit);
  return (
    <g class="cs-nets" fill="none" stroke-linecap="round" stroke-width="12" stroke-opacity="0.4" pointer-events="none">
      {[...nets].map(([strip, net]) => {
        const hue = netHues[net % netHues.length] as string;
        return <path key={strip} d={stripPath(strip, circuit.board)} stroke={hue} />;
      })}
    </g>
  );
}

function sameDecoration(a: Decoration | null, b: Decoration | null): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  const keys = Object.keys(a) as (keyof Decoration)[];
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) {
    const left = a[key];
    const right = b[key];
    if (left === right) continue;
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length || left.some((value, index) => value !== right[index])) return false;
  }
  return true;
}

type PartItemProps = { part: Part; spot: Point | undefined; decoration: Decoration | null; faint: boolean; crowd: Point | null };

class PartItem extends Component<PartItemProps> {
  shouldComponentUpdate(after: PartItemProps): boolean {
    const before = this.props;
    return !(before.part === after.part && before.faint === after.faint && before.spot?.x === after.spot?.x && before.spot?.y === after.spot?.y && before.crowd?.x === after.crowd?.x && before.crowd?.y === after.crowd?.y && sameDecoration(before.decoration, after.decoration));
  }
  render() {
    return (
      <g opacity={this.props.faint ? 0.28 : 1}>
        <PartShape part={this.props.part} spot={this.props.spot} decoration={this.props.decoration} crowd={this.props.crowd} />
      </g>
    );
  }
}

function middleOf(part: Part): Point {
  const from = holePoint(part.at[0] as Hole);
  const to = holePoint(part.at[part.at.length - 1] as Hole);
  return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
}

function crowding(parts: readonly Part[]): Map<string, Point> {
  const round = parts.filter((part) => part.kind === "led" || part.kind === "ldr" || part.kind === "capacitor");
  const near = new Map<string, Point>();
  for (const part of round) {
    if (part.kind !== "led") continue;
    const here = middleOf(part);
    let best: Point | null = null;
    let gap = 24;
    for (const other of round) {
      if (other === part) continue;
      const there = middleOf(other);
      const distance = Math.hypot(there.x - here.x, there.y - here.y);
      if (distance < gap) {
        gap = distance;
        best = there;
      }
    }
    if (best !== null) near.set(part.id, best);
  }
  return near;
}

function focusBox(circuit: Circuit, focus: readonly string[], spots: ReadonlyMap<string, Point>): Box | null {
  let box: Box | null = null;
  for (const name of focus) {
    const part = circuit.parts.find((one) => one.id === name);
    const next = part !== undefined ? partBounds(part, spots.get(part.id)) : isHole(circuit.board, name) ? { x: holePoint(name).x - 10, y: holePoint(name).y - 10, width: 20, height: 20 } : null;
    if (next === null) continue;
    box = box === null ? next : { x: Math.min(box.x, next.x), y: Math.min(box.y, next.y), width: Math.max(box.x + box.width, next.x + next.width) - Math.min(box.x, next.x), height: Math.max(box.y + box.height, next.y + next.height) - Math.min(box.y, next.y) };
  }
  return box;
}

export function focusedView(view: View, box: Box, near: boolean, board: Board, size: Size, cover: Cover, bounds?: Box): View {
  const beside = near ? Math.max(pitch, (nearColumns * pitch - box.width) / 2) : pitch;
  return framed(near ? { ...view, k: Number.MAX_VALUE } : view, { x: box.x - beside, y: box.y - pitch, width: box.width + 2 * beside, height: box.height + 2 * pitch }, board, size, cover, bounds);
}

export function order(part: Part): number {
  const shape = catalogue[part.kind].footprint;
  if (part.kind === "pico" || breakouts.includes(part.kind)) return 0;
  return shape === "lead" ? 2 : 1;
}

export function WireShape({ wire, faint = false }: { wire: Wire; faint?: boolean }) {
  const path = wirePath(wire);
  const from = holePoint(wire.from);
  const to = holePoint(wire.to);
  const hue = wireHues[wire.colour];
  return (
    <g fill="none" stroke-linecap="round" opacity={faint ? 0.3 : 1}>
      <path d={path} stroke="#0b0d10" stroke-opacity="0.4" stroke-width="6.2" />
      <path d={path} stroke={hue} stroke-width="4.2" />
      <path d={path} stroke="#fff" stroke-opacity={wire.colour === "white" ? 0 : 0.22} stroke-width="1.1" />
      <circle cx={from.x} cy={from.y} r="3.1" fill="#c3c9d0" stroke="#6f7780" stroke-width="0.7" />
      <circle cx={to.x} cy={to.y} r="3.1" fill="#c3c9d0" stroke="#6f7780" stroke-width="0.7" />
    </g>
  );
}

function ringsAt(holes: readonly Hole[], hue: string) {
  return holes.map((hole) => {
    const point = holePoint(hole);
    return <circle cx={point.x} cy={point.y} r="6.4" fill="none" stroke={hue} stroke-width="1.8" />;
  });
}

function pinOn(circuit: Circuit, hole: Hole): string | null {
  const strip = stripOf(hole);
  for (const part of circuit.parts) {
    if (part.kind !== "pico" && !breakouts.includes(part.kind)) continue;
    const leg = part.at.findIndex((one) => stripOf(one) === strip);
    if (leg >= 0) return part.kind === "pico" ? (picoPins[leg]?.name ?? null) : (catalogue[part.kind].legs[leg] ?? "").toUpperCase();
  }
  return null;
}

function boundsOfWire(wire: Wire): Box {
  const from = holePoint(wire.from);
  const to = holePoint(wire.to);
  return { x: Math.min(from.x, to.x) - 8, y: Math.min(from.y, to.y) - 8, width: Math.abs(from.x - to.x) + 16, height: Math.abs(from.y - to.y) + 16 };
}

export function BoardView({ circuit, readOnly = false, edit, showJoined = false, cover = noCover, fitKey = 0, label, overlay, decorate, run, keepInView = null, flash = null, focus = null, frameBox = null }: BoardViewProps) {
  const editing = !readOnly && edit !== undefined;
  const fast = !readOnly;
  const state = editing ? edit.state : null;
  const frame = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const world = useRef<SVGGElement>(null);
  const pan = useRef<HTMLDivElement>(null);
  const raster = useRef<HTMLCanvasElement>(null);
  const ruler = useRef<HTMLCanvasElement>(null);
  const rulerSide = useRef<HTMLCanvasElement>(null);
  const rulerKeys = useRef({ across: "", down: "" });
  const family = useRef<string | null>(null);
  const mirror = useRef<SVGGElement>(null);
  const loupe = useRef<HTMLDivElement>(null);
  const loupeWorld = useRef<SVGGElement>(null);
  const view = useRef<View>({ k: 1, x: 0, y: 0 });
  const size = useRef<Size>({ width: 0, height: 0 });
  const fitted = useRef(true);
  const moving = useRef<number | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture>({ kind: "idle" });
  const drift = useRef<number | null>(null);
  const bucket = useRef(0);
  const painted = useRef<Raster | null>(null);
  const rulerAsk = useRef<number | null>(null);
  const cueTimer = useRef<number | null>(null);
  const [aim, setAim] = useState<Aim | null>(null);
  const [settled, setSettled] = useState<View>(view.current);
  const [ready, setReady] = useState(false);
  const [cue, setCue] = useState<Cue | null>(null);
  const [pulse, setPulse] = useState<BoardFlash | null>(null);
  const [cursor, setCursor] = useState<Hole | null>(null);
  const [said, setSaid] = useState("");
  const keyPress = useRef<string | null>(null);
  const id = useMemo(() => `cs-world-${(boards += 1)}`, []);
  const board = circuit.board;
  const bounds = useMemo(() => (fast ? panBounds(circuit) : undefined), [fast, circuit]);
  const live = useRef<{ circuit: Circuit; state: StudioState | null; cover: Cover; editing: boolean; run: BoardRun | undefined; bounds: Box | undefined; frameBox: { key: number; box: Box } | null; wanted: Box | null }>({ circuit, state, cover, editing, run, bounds, frameBox, wanted: null });
  live.current = { circuit, state, cover, editing, run, bounds, frameBox, wanted: live.current.wanted };
  const pressing = useRef(new Map<number, string>());

  const clamped = (next: View, room: Cover = live.current.cover): View => clampView(next, live.current.circuit.board, size.current, room, live.current.bounds);

  const font = () => {
    if (family.current !== null) return family.current;
    const element = frame.current;
    const found = element === null ? "" : getComputedStyle(element).getPropertyValue("--body").trim();
    family.current = found === "" ? "system-ui, sans-serif" : found;
    return family.current;
  };

  const paint = (next: View) => {
    const canvas = raster.current;
    if (canvas === null || bucket.current === 0 || size.current.width === 0) return;
    const k = bucket.current;
    const whole = rasterBox(live.current.circuit.board);
    const seen = visibleWorld(next, size.current);
    const ratio = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    let scale = k * ratio;
    let margin = 0.5;
    let box = overlap({ x: seen.x - seen.width * margin, y: seen.y - seen.height * margin, width: seen.width * (1 + 2 * margin), height: seen.height * (1 + 2 * margin) }, whole);
    while (box !== null && margin > 0.05 && box.width * box.height * scale * scale > rasterMost) {
      margin /= 2;
      box = overlap({ x: seen.x - seen.width * margin, y: seen.y - seen.height * margin, width: seen.width * (1 + 2 * margin), height: seen.height * (1 + 2 * margin) }, whole);
    }
    if (box === null) {
      canvas.hidden = true;
      painted.current = { box: { x: 0, y: 0, width: 0, height: 0 }, k, every: false };
      return;
    }
    if (box.width * box.height * scale * scale > rasterMost) scale = Math.sqrt(rasterMost / (box.width * box.height));
    const origin = worldBox(live.current.circuit.board);
    canvas.hidden = false;
    canvas.width = Math.max(1, Math.ceil(box.width * scale));
    canvas.height = Math.max(1, Math.ceil(box.height * scale));
    canvas.style.width = `${box.width * k}px`;
    canvas.style.height = `${box.height * k}px`;
    canvas.style.left = `${(box.x - origin.x) * k}px`;
    canvas.style.top = `${(box.y - origin.y) * k}px`;
    const context = canvas.getContext("2d");
    if (context === null) return;
    context.setTransform(scale, 0, 0, scale, -box.x * scale, -box.y * scale);
    const every = k * pitch >= everyColumnPx;
    paintBoard(context, live.current.circuit.board, every, font());
    painted.current = { box, k, every };
  };

  const keepPainted = (next: View) => {
    const now = painted.current;
    if (now === null || now.k !== bucket.current) return paint(next);
    const seen = overlap(visibleWorld(next, size.current), rasterBox(live.current.circuit.board));
    if (seen !== null && !holds(now.box, seen)) paint(next);
  };

  const drawRuler = () => {
    rulerAsk.current = null;
    const across = ruler.current;
    const down = rulerSide.current;
    if (across === null || down === null) return;
    const { width, height } = size.current;
    const ratio = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    const now = view.current;
    const room = live.current.cover;
    const top = room.left > 0 || room.right > 0 ? 0 : room.top;
    const bottom = height - room.bottom;
    const plastic = boardBox(live.current.circuit.board);
    const step = now.k * pitch;
    const screenX = (x: number) => x * now.k + now.x;
    const screenY = (y: number) => y * now.k + now.y;
    const onScreen = step >= 13 && screenX(plastic.x + plastic.width) > 0 && screenX(plastic.x) < width && screenY(plastic.y + plastic.height) > top && screenY(plastic.y) < bottom;
    const letterLeft = screenX(5.5);
    const letterRight = screenX(plastic.x + plastic.width - 11.5);
    const lettersShown = (letterLeft > 3 && letterLeft < width - 3) || (letterRight > 3 && letterRight < width - 3);
    const numbersShown = [screenY(2 * pitch), screenY(15 * pitch)].some((y) => y > top + 6 && y < bottom - 4);
    const wantAcross = onScreen && !numbersShown;
    const firstColumn = screenX(pitch);
    const wantDown = onScreen && !lettersShown && !(firstColumn > -step * 0.3 && firstColumn < rulerBand + step * 0.3);
    const family = wantAcross || wantDown ? font() : "";
    const band = "rgba(9, 14, 23, 0.82)";
    const every = step >= rulerEveryPx;
    const columns = wantAcross ? columnNumbers(live.current.circuit.board, every).map((column) => ({ text: String(column), at: Math.round(screenX(column * pitch) * 2) / 2 })).filter((one) => one.at >= (wantDown ? rulerBand : 0) + 6 && one.at <= width - 6) : [];
    const from = wantAcross ? top + rulerBand : top;
    const rows = wantDown ? rowNames.map((row, index) => ({ row, index, at: Math.round(screenY(holePoint(`${row}1`).y) * 2) / 2 })).filter((one) => one.at >= from + 6 && one.at <= bottom - 6) : [];
    const acrossKey = wantAcross ? `${width} ${top} ${ratio} ${columns.map((one) => `${one.text}@${one.at}`).join(",")}` : "";
    const downKey = wantDown ? `${height} ${from} ${bottom} ${ratio} ${rows.map((one) => `${one.row}@${one.at}`).join(",")}` : "";
    across.hidden = !wantAcross;
    down.hidden = !wantDown;
    if (wantAcross && rulerKeys.current.across !== acrossKey) {
      rulerKeys.current.across = acrossKey;
      across.style.top = `${top}px`;
      across.style.width = `${width}px`;
      const wide = Math.round(width * ratio);
      const tall = Math.round(rulerBand * ratio);
      if (across.width !== wide || across.height !== tall) {
        across.width = wide;
        across.height = tall;
      }
      const context = across.getContext("2d");
      if (context !== null) {
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.clearRect(0, 0, width, rulerBand);
        context.fillStyle = band;
        context.fillRect(0, 0, width, rulerBand);
        context.fillStyle = "#d8e6f2";
        context.font = `600 10.5px ${family}`;
        context.textAlign = "center";
        context.textBaseline = "middle";
        for (const one of columns) context.fillText(one.text, one.at, rulerBand / 2 + 0.5);
      }
    }
    if (wantDown && rulerKeys.current.down !== downKey) {
      rulerKeys.current.down = downKey;
      down.style.top = `${from}px`;
      down.style.height = `${Math.max(0, bottom - from)}px`;
      const wide = Math.round(rulerBand * ratio);
      const tall = Math.max(1, Math.round((bottom - from) * ratio));
      if (down.width !== wide || down.height !== tall) {
        down.width = wide;
        down.height = tall;
      }
      const context = down.getContext("2d");
      if (context !== null) {
        context.setTransform(ratio, 0, 0, ratio, 0, -from * ratio);
        context.clearRect(0, from, rulerBand, bottom - from);
        context.fillStyle = band;
        context.fillRect(0, from, rulerBand, bottom - from);
        context.textAlign = "center";
        context.textBaseline = "middle";
        for (const one of rows) {
          const rail = one.index < 2 || one.index > 11;
          context.font = `${rail ? 700 : 600} ${rail ? 13 : 10.5}px ${family}`;
          context.fillStyle = rail ? (one.row.endsWith("p") ? "#ff6b61" : "#6f9cff") : "#d8e6f2";
          context.fillText(rail ? (one.row.endsWith("p") ? "+" : "−") : one.row, rulerBand / 2, one.at + 0.5);
        }
      }
    }
  };

  const askRuler = () => {
    if (!fast || rulerAsk.current !== null) return;
    rulerAsk.current = requestAnimationFrame(drawRuler);
  };

  const show = (next: View) => {
    view.current = next;
    if (fast) {
      const origin = worldBox(live.current.circuit.board);
      const k = bucket.current === 0 ? next.k : bucket.current;
      const element = pan.current;
      if (element !== null) element.style.transform = `translate(${Math.round((next.x + origin.x * next.k) * 100) / 100}px, ${Math.round((next.y + origin.y * next.k) * 100) / 100}px) scale(${Math.round((next.k / k) * 100000) / 100000})`;
      mirror.current?.setAttribute("transform", `translate(${Math.round(next.x * 100) / 100} ${Math.round(next.y * 100) / 100}) scale(${Math.round(next.k * 10000) / 10000})`);
      keepPainted(next);
      askRuler();
    } else world.current?.setAttribute("transform", `translate(${Math.round(next.x * 100) / 100} ${Math.round(next.y * 100) / 100}) scale(${Math.round(next.k * 10000) / 10000})`);
    svg.current?.classList.toggle("cs-near", pitchPx(next) >= 30);
  };

  const rebucket = (next: View) => {
    if (!fast) return;
    if (bucket.current !== 0 && Math.abs(next.k / bucket.current - 1) < 0.01) return;
    bucket.current = next.k;
    const origin = worldBox(live.current.circuit.board);
    const element = svg.current;
    if (element !== null) {
      element.style.width = `${Math.ceil(origin.width * next.k)}px`;
      element.style.height = `${Math.ceil(origin.height * next.k)}px`;
    }
    world.current?.setAttribute("transform", `scale(${Math.round(next.k * 100000) / 100000}) translate(${-origin.x} ${-origin.y})`);
    paint(next);
    show(next);
  };

  const settle = (next: View) => {
    rebucket(next);
    setSettled(next);
  };

  const stop = () => {
    if (moving.current !== null) cancelAnimationFrame(moving.current);
    moving.current = null;
  };

  const glide = (target: View, ms = 240) => {
    stop();
    const from = view.current;
    if (sameView(from, target)) return;
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) {
      show(target);
      settle(target);
      return;
    }
    const began = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / ms);
      show(between(from, target, t));
      if (t < 1) moving.current = requestAnimationFrame(step);
      else {
        moving.current = null;
        settle(target);
      }
    };
    moving.current = requestAnimationFrame(step);
  };

  const fitTarget = (whole: boolean): View => {
    const room = { ...live.current.cover, top: 0 };
    if (readOnly || whole) return fitFor(live.current.circuit, size.current, room);
    return fitCircuit(live.current.circuit, size.current, room, 10, live.current.frameBox?.box);
  };

  const fit = (smooth: boolean, whole = false) => {
    if (size.current.width === 0) return;
    const target = fitTarget(whole);
    fitted.current = true;
    if (smooth) glide(target);
    else {
      stop();
      show(target);
      settle(target);
    }
  };

  const fitButton = () => {
    if (size.current.width === 0) return;
    const circuitFit = fitTarget(false);
    fit(true, sameView(view.current, circuitFit) || sameView(settled, circuitFit));
  };

  useLayoutEffect(() => {
    const element = frame.current;
    if (element === null) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      const before = size.current;
      const first = before.width === 0;
      size.current = { width: rect.width, height: rect.height };
      if (rect.width === 0) return;
      if (first || fitted.current) fit(false);
      else {
        const { k, x, y } = view.current;
        const middle = clamped({ k, x: x + (rect.width - before.width) / 2, y: y + (rect.height - before.height) / 2 });
        const kept = live.current.wanted;
        if (kept !== null) stop();
        const next = kept === null ? middle : framed(middle, kept, live.current.circuit.board, size.current, live.current.cover, live.current.bounds);
        show(next);
        settle(next);
      }
      askRuler();
      setReady(true);
    };
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(element);
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    let alive = true;
    void fonts?.ready.then(() => {
      if (!alive) return;
      painted.current = null;
      rulerKeys.current = { across: "", down: "" };
      keepPainted(view.current);
      askRuler();
    });
    return () => {
      alive = false;
      watcher.disconnect();
      stop();
      if (rulerAsk.current !== null) cancelAnimationFrame(rulerAsk.current);
      if (cueTimer.current !== null) clearTimeout(cueTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    painted.current = null;
    bucket.current = 0;
    fit(false);
  }, [fitKey, board]);

  useEffect(() => {
    if (ready) askRuler();
  }, [cover.top, cover.left, cover.right, cover.bottom]);

  const selected = state?.selected ?? null;
  const spots = useMemo(() => offBoardSpots(circuit), [circuit]);

  useEffect(() => {
    const wanted = selected ?? (keepInView === null ? null : { what: "part" as const, id: keepInView });
    live.current.wanted = null;
    if (!ready || wanted === null || gesture.current.kind !== "idle") return;
    const part = wanted.what === "part" ? circuit.parts.find((one) => one.id === wanted.id) : undefined;
    const wire = wanted.what === "wire" ? circuit.wires.find((one) => one.id === wanted.id) : undefined;
    const box = part !== undefined ? partBounds(part, spots.get(part.id)) : wire !== undefined ? boundsOfWire(wire) : null;
    if (box === null) return;
    live.current.wanted = box;
    const target = framed(view.current, box, board, size.current, cover, bounds);
    if (!sameView(target, view.current)) {
      fitted.current = false;
      glide(target);
    }
  }, [ready, selected?.id, selected?.what, keepInView, cover.bottom, cover.right, cover.top, cover.left, circuit]);

  const flashKey = flash === null ? null : flash.key;
  useEffect(() => {
    if (!ready || flash === null) return;
    const part = flash.what === "part" ? circuit.parts.find((one) => one.id === flash.id) : undefined;
    const wire = flash.what === "wire" ? circuit.wires.find((one) => one.id === flash.id) : undefined;
    const box = part !== undefined ? partBounds(part, spots.get(part.id)) : wire !== undefined ? boundsOfWire(wire) : null;
    if (box === null) return;
    setPulse(flash);
    const target = framed(view.current, box, board, size.current, cover, bounds);
    if (!sameView(target, view.current)) {
      fitted.current = false;
      glide(target);
    }
    const gone = window.setTimeout(() => setPulse((before) => (before !== null && before.key === flash.key ? null : before)), pulseMs);
    return () => clearTimeout(gone);
  }, [ready, flashKey]);

  useEffect(() => {
    if (!ready || frameBox === null) return;
    fitted.current = false;
    glide(framed(view.current, frameBox.box, board, size.current, cover, bounds), 320);
  }, [ready, frameBox?.key]);

  const focusKey = focus === null ? "" : `${focus.key} ${focus.names.join(" ")}`;
  useEffect(() => {
    if (!ready || focus === null || focus.names.length === 0) return;
    const box = focusBox(circuit, focus.names, spots);
    if (box === null) return;
    const target = focusedView(view.current, box, focus.near === true, board, size.current, cover, bounds);
    if (!sameView(target, view.current)) {
      fitted.current = false;
      glide(target);
    }
  }, [ready, focusKey]);

  const say = (words: string, point: Point) => {
    if (cueTimer.current !== null) clearTimeout(cueTimer.current);
    setCue({ words, low: point.y < size.current.height / 2, key: performance.now() });
    cueTimer.current = window.setTimeout(() => {
      cueTimer.current = null;
      setCue(null);
    }, cueMs);
  };

  useEffect(() => {
    if (gesture.current.kind === "idle") setAim(null);
  }, [state?.hand, state?.wireFrom]);

  const local = (event: { clientX: number; clientY: number }): Point => {
    const rect = (frame.current as HTMLDivElement).getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const holeUnder = (point: Point, aiming: Aiming): Hole | null => {
    const at = toWorld(view.current, point);
    const spot = aiming.what === "part" ? { x: at.x - aiming.dx, y: at.y - aiming.dy } : at;
    return nearestHole(spot, live.current.circuit.board, pitch * 1.7);
  };

  const moveLoupe = (point: Point, shown: boolean) => {
    const element = loupe.current;
    if (element === null) return;
    element.hidden = !shown;
    if (!shown) return;
    const spot = loupeSpot(point, size.current);
    element.style.transform = `translate(${Math.round(spot.x - loupeSize / 2)}px, ${Math.round(spot.y - loupeSize / 2)}px)`;
    element.dataset.side = spot.side;
    const inner = loupeView(view.current, point);
    loupeWorld.current?.setAttribute("transform", `translate(${Math.round(inner.x * 100) / 100} ${Math.round(inner.y * 100) / 100}) scale(${Math.round(inner.k * 1000) / 1000})`);
  };

  const aimAt = (aiming: Aiming, point: Point) => {
    const hole = holeUnder(point, aiming);
    setAim((before) => (before !== null && before.hole === hole && before.aiming === aiming ? before : { aiming, hole }));
  };

  const endDrift = () => {
    if (drift.current !== null) cancelAnimationFrame(drift.current);
    drift.current = null;
  };

  const startDrift = () => {
    if (drift.current !== null) return;
    const step = () => {
      const now = gesture.current;
      if (now.kind !== "aim" || !now.touch) {
        drift.current = null;
        return;
      }
      const edge = 34;
      const pull = (value: number, most: number) => (value < edge ? (edge - value) / edge : value > most - edge ? -(value - (most - edge)) / edge : 0);
      const dx = pull(now.last.x, size.current.width) * 7;
      const dy = pull(now.last.y, size.current.height) * 7;
      if ((dx !== 0 || dy !== 0) && now.slid) {
        const next = clamped({ k: view.current.k, x: view.current.x + dx, y: view.current.y + dy });
        if (!sameView(next, view.current)) {
          fitted.current = false;
          show(next);
          moveLoupe(now.last, true);
          aimAt(now.aiming, now.last);
        }
      }
      drift.current = requestAnimationFrame(step);
    };
    drift.current = requestAnimationFrame(step);
  };

  const startAim = (pointer: number, aiming: Aiming, point: Point, touch: boolean, slid: boolean) => {
    gesture.current = { kind: "aim", id: pointer, start: point, slid, aiming, touch, last: point };
    if (aiming.what !== "place" && aiming.what !== "wire" && frame.current !== null) frame.current.dataset.carrying = "yes";
    moveLoupe(point, touch);
    aimAt(aiming, point);
    if (touch) startDrift();
  };

  const clearAim = () => {
    if (frame.current !== null) delete frame.current.dataset.carrying;
    endDrift();
    moveLoupe({ x: 0, y: 0 }, false);
    setAim(null);
  };

  const measured = (): { middle: Point; spread: number } => {
    const [a, b] = [...pointers.current.values()] as [Point, Point];
    return { middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, spread: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  const nearestLeg = (part: Part, point: Point): { leg: number; dx: number; dy: number } => {
    const at = toWorld(view.current, point);
    let best = 0;
    let gap = Number.POSITIVE_INFINITY;
    part.at.forEach((hole, index) => {
      const spot = holePoint(hole);
      const distance = Math.hypot(spot.x - at.x, spot.y - at.y);
      if (distance < gap) {
        gap = distance;
        best = index;
      }
    });
    const spot = holePoint(part.at[best] as Hole);
    const reach = pitch * 0.5;
    const dx = at.x - spot.x;
    const dy = at.y - spot.y;
    return { leg: best, dx: Math.abs(dx) <= reach ? 0 : dx, dy: Math.abs(dy) <= reach ? 0 : dy };
  };

  const grabFor = (hit: Hit, point: Point, held: boolean): Aiming | null => {
    const now = live.current;
    if (now.state === null) return null;
    const chosen = now.state.selected;
    if (hit.what === "wire-end") return chosen !== null && chosen.what === "wire" && chosen.id === hit.id ? { what: "wire-end", id: hit.id, end: hit.end } : null;
    const partId = hit.what === "part" ? hit.id : hit.what === "leg" ? hit.part : null;
    if (partId === null) return null;
    const part = now.circuit.parts.find((one) => one.id === partId);
    if (part === undefined) return null;
    const isChosen = chosen !== null && chosen.what === "part" && chosen.id === partId;
    if (!isChosen && !held) return null;
    const shape = catalogue[part.kind].footprint;
    if (hit.what === "leg" && (shape === "flex" || shape === "lead")) return { what: "leg", id: partId, leg: hit.leg };
    return { what: "part", id: partId, ...nearestLeg(part, point) };
  };

  const drop = (aiming: Aiming, hole: Hole) => {
    const apply = edit?.apply;
    if (apply === undefined) return;
    if (aiming.what === "place") apply((before) => place(before, aiming.kind, hole));
    else if (aiming.what === "wire") apply((before) => tapHole(before, hole));
    else if (aiming.what === "part") apply((before) => movePart(before, aiming.id, aiming.leg, hole));
    else if (aiming.what === "leg") apply((before) => moveLeg(before, aiming.id, aiming.leg, hole));
    else apply((before) => moveWireEnd(before, aiming.id, aiming.end, hole));
  };

  const zoomIn = (point: Point, words: string) => {
    fitted.current = false;
    glide(zoomedTo(view.current, point, live.current.circuit.board, size.current, live.current.cover, live.current.bounds));
    say(words, point);
  };

  const sureHit = (point: Point): Hit | null => {
    const current = live.current;
    if ((!current.editing && current.run === undefined) || pitchPx(view.current) < sureLeastPx) return null;
    return clearHit(toWorld(view.current, point), current.circuit, reachPx / view.current.k);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    setCursor(null);
    const element = frame.current;
    if (element === null) return;
    const point = local(event);
    const running = live.current.run;
    if (running !== undefined && (live.current.state === null || (live.current.state.hand === null && live.current.state.wireFrom === null))) {
      const under = pitchPx(view.current) >= actPitchPx ? hitTest(toWorld(view.current, point), live.current.circuit, reachPx / view.current.k) : (sureHit(point) ?? { what: "nothing" as const });
      const pressed = under.what === "part" ? under.id : under.what === "leg" ? under.part : null;
      if (pressed !== null && live.current.circuit.parts.some((part) => part.id === pressed && part.kind === "button") && !(live.current.state?.selected?.id === pressed)) {
        pressing.current.set(event.pointerId, pressed);
        try {
          element.setPointerCapture(event.pointerId);
        } catch {
          pressing.current.set(event.pointerId, pressed);
        }
        running.press(pressed, true);
        return;
      }
    }
    pointers.current.set(event.pointerId, point);
    try {
      element.setPointerCapture(event.pointerId);
    } catch {
      pointers.current.set(event.pointerId, point);
    }
    stop();
    const now = gesture.current;
    if (pointers.current.size === 2) {
      if (now.kind === "press" && now.timer !== null) clearTimeout(now.timer);
      clearAim();
      fitted.current = false;
      const first = measured();
      gesture.current = { kind: "pinch", last: first, first, from: view.current };
      return;
    }
    if (pointers.current.size > 2) return;
    const touch = event.pointerType !== "mouse";
    const current = live.current;
    if (current.editing && current.state !== null) {
      if (current.state.hand !== null) return startAim(event.pointerId, { what: "place", kind: current.state.hand }, point, touch, false);
      if (current.state.wireFrom !== null) return startAim(event.pointerId, { what: "wire", from: current.state.wireFrom }, point, touch, false);
    }
    const hit: Hit = current.editing || running !== undefined ? hitTest(toWorld(view.current, point), current.circuit, reachPx / view.current.k) : { what: "nothing" };
    const grab = grabFor(hit, point, false);
    const held = current.editing && grab === null ? grabFor(hit, point, true) : null;
    const pointer = event.pointerId;
    const timer =
      held === null
        ? null
        : window.setTimeout(() => {
            const waiting = gesture.current;
            if (waiting.kind !== "press" || waiting.id !== pointer) return;
            if (held.what === "part") edit?.apply((before) => (before.selected?.id === held.id ? before : { ...before, selected: { what: "part", id: held.id }, wireFrom: null, wireTapped: null, hand: null }));
            startAim(pointer, held, pointers.current.get(pointer) ?? point, waiting.touch, true);
          }, holdMs);
    gesture.current = { kind: "press", id: event.pointerId, start: point, hit, grab, timer, touch };
  };

  const onPointerMove = (event: PointerEvent) => {
    const point = local(event);
    const now = gesture.current;
    if (!pointers.current.has(event.pointerId)) {
      const current = live.current;
      if (event.pointerType === "mouse" && now.kind === "idle" && current.editing && current.state !== null) {
        if (current.state.hand !== null) aimAt({ what: "place", kind: current.state.hand }, point);
        else if (current.state.wireFrom !== null) aimAt({ what: "wire", from: current.state.wireFrom }, point);
      }
      return;
    }
    pointers.current.set(event.pointerId, point);
    if (now.kind === "pinch") {
      if (pointers.current.size < 2) return;
      const after = measured();
      show(clamped(pinched(now.from, now.first, after, live.current.circuit.board, size.current)));
      now.last = after;
      return;
    }
    if (now.kind === "press" && now.id === event.pointerId) {
      const slop = now.touch ? 9 : 4;
      if (Math.hypot(point.x - now.start.x, point.y - now.start.y) < slop) return;
      if (now.timer !== null) clearTimeout(now.timer);
      if (now.grab !== null) return startAim(now.id, now.grab, point, now.touch, true);
      fitted.current = false;
      gesture.current = { kind: "pan", id: now.id, last: now.start };
    }
    const moved = gesture.current;
    if (moved.kind === "pan" && moved.id === event.pointerId) {
      show(clamped({ k: view.current.k, x: view.current.x + point.x - moved.last.x, y: view.current.y + point.y - moved.last.y }));
      moved.last = point;
      return;
    }
    if (moved.kind === "aim" && moved.id === event.pointerId) {
      if (!moved.slid && Math.hypot(point.x - moved.start.x, point.y - moved.start.y) >= (moved.touch ? 9 : 4)) moved.slid = true;
      moved.last = point;
      moveLoupe(point, moved.touch);
      aimAt(moved.aiming, point);
    }
  };

  const eatGhostClick = (at: PointerEvent) => {
    const until = performance.now() + ghostMs;
    const eat = (click: MouseEvent) => {
      if (Math.abs(click.clientX - at.clientX) > 24 || Math.abs(click.clientY - at.clientY) > 24) return;
      window.removeEventListener("click", eat, true);
      if (performance.now() > until || (click.target instanceof Node && frame.current?.contains(click.target) === true)) return;
      click.preventDefault();
      click.stopPropagation();
    };
    window.addEventListener("click", eat, true);
    window.setTimeout(() => window.removeEventListener("click", eat, true), ghostMs);
  };

  const finish = (event: PointerEvent, cancelled: boolean) => {
    const held = pressing.current.get(event.pointerId);
    if (held !== undefined) {
      pressing.current.delete(event.pointerId);
      if (![...pressing.current.values()].includes(held)) live.current.run?.press(held, false);
      return;
    }
    if (!pointers.current.has(event.pointerId)) return;
    const point = local(event);
    pointers.current.delete(event.pointerId);
    const now = gesture.current;
    if (now.kind === "pinch") {
      const [left] = [...pointers.current.entries()];
      if (left !== undefined) gesture.current = { kind: "pan", id: left[0], last: left[1] };
      else gesture.current = { kind: "idle" };
      settle(view.current);
      return;
    }
    if (now.kind === "press" && now.id === event.pointerId) {
      if (now.timer !== null) clearTimeout(now.timer);
      gesture.current = { kind: "idle" };
      settle(view.current);
      if (cancelled) return;
      if (now.touch) eatGhostClick(event);
      let hit = now.hit;
      if (pitchPx(view.current) < actPitchPx) {
        const sure = sureHit(point);
        if (sure === null) return zoomIn(point, "Zoomed in: tap again");
        hit = sure;
      }
      if (live.current.run !== undefined) live.current.run.pick(hit);
      else if (live.current.editing) edit?.apply((before) => tap(before, hit));
      return;
    }
    if (now.kind === "pan" && now.id === event.pointerId) {
      gesture.current = { kind: "idle" };
      settle(view.current);
      return;
    }
    if (now.kind === "aim" && now.id === event.pointerId) {
      gesture.current = { kind: "idle" };
      const hole = holeUnder(point, now.aiming);
      clearAim();
      settle(view.current);
      if (cancelled) return;
      if (now.touch) eatGhostClick(event);
      if (aimRelease(pitchPx(view.current), now.slid) === "zoom") return zoomIn(point, now.aiming.what === "wire" ? "Zoomed in: now tap the hole for the wire's end" : "Zoomed in: now tap the hole");
      if (hole !== null) drop(now.aiming, hole);
    }
  };

  useEffect(() => {
    const element = frame.current;
    if (element === null) return;
    let rest: number | null = null;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      stop();
      fitted.current = false;
      const factor = Math.exp(-Math.max(-120, Math.min(120, event.deltaY)) * 0.0022);
      const next = clamped(zoomAbout(view.current, local(event), factor, live.current.circuit.board, size.current));
      show(next);
      if (rest !== null) clearTimeout(rest);
      rest = window.setTimeout(() => {
        rest = null;
        settle(view.current);
      }, 160);
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => {
      element.removeEventListener("wheel", wheel);
      if (rest !== null) clearTimeout(rest);
    };
  }, []);

  const keepHoleInView = (hole: Hole) => {
    const at = holePoint(hole);
    const box = { x: at.x - pitch, y: at.y - pitch, width: 2 * pitch, height: 2 * pitch };
    const target = shownWhole(view.current, box, live.current.circuit.board, size.current, live.current.cover, 16, live.current.bounds);
    if (sameView(target, view.current)) return;
    fitted.current = false;
    glide(target, 140);
  };

  const tell = (hole: Hole) => {
    const current = live.current;
    const words = holeSaid(current.circuit, hole, pinOn(current.circuit, hole));
    const doing = current.state === null ? "" : current.state.hand !== null ? ". Enter places it here" : current.state.wireFrom !== null ? ". Enter ends the wire here" : "";
    setSaid(`${words}${doing}`);
  };

  const hitAt = (hole: Hole): Hit => hitTest(holePoint(hole), live.current.circuit, pitch * 0.45);

  const actAt = (hole: Hole) => {
    const current = live.current;
    const hit = hitAt(hole);
    const now = current.state;
    if (current.run !== undefined && (now === null || (now.hand === null && now.wireFrom === null))) return current.run.pick(hit.what === "hole" ? hit : hit.what === "leg" ? { what: "part", id: hit.part } : hit);
    const apply = edit?.apply;
    if (!current.editing || now === null || apply === undefined) return;
    if (now.hand !== null || now.wireFrom !== null) {
      const kind = now.hand;
      apply((before) => (kind !== null && before.hand === kind ? place(before, kind, hole) : tapHole(before, hole)));
      return;
    }
    if (hit.what === "leg") return apply((before) => tap(before, { what: "part", id: hit.part }));
    if (hit.what === "wire-end") return apply((before) => tap(before, { what: "wire", id: hit.id }));
    apply((before) => tap(before, hit));
  };

  const releaseKey = () => {
    const held = keyPress.current;
    keyPress.current = null;
    if (held !== null) live.current.run?.press(held, false);
    return held !== null;
  };

  const pressAt = (hole: Hole) => {
    const running = live.current.run;
    if (running === undefined) return;
    const hit = hitAt(hole);
    const id = hit.what === "part" ? hit.id : hit.what === "leg" ? hit.part : null;
    if (id === null || !live.current.circuit.parts.some((part) => part.id === id && part.kind === "button")) return;
    keyPress.current = id;
    running.press(id, true);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target !== event.currentTarget && (event.key === "Enter" || event.key === " ")) return;
    const centre = { x: size.current.width / 2, y: size.current.height / 2 };
    if (!readOnly && holeKeys.includes(event.key) && !event.shiftKey) {
      event.preventDefault();
      const from = cursor ?? startHole(view.current, size.current, board, live.current.cover);
      const next = cursor === null ? from : keyStep(from, event.key, board);
      setCursor(next);
      keepHoleInView(next);
      tell(next);
      return;
    }
    if (!readOnly && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      if (cursor === null) {
        const first = startHole(view.current, size.current, board, live.current.cover);
        setCursor(first);
        tell(first);
        return;
      }
      if (event.key === " ") {
        if (!event.repeat) pressAt(cursor);
        return;
      }
      if (event.repeat) return;
      actAt(cursor);
      return;
    }
    const step = 48;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const move = moves[event.key];
    let next: View | null = null;
    if (move !== undefined) next = { k: view.current.k, x: view.current.x + move[0], y: view.current.y + move[1] };
    else if (event.key === "+" || event.key === "=") next = zoomAbout(view.current, cursor === null ? centre : toScreenPoint(cursor), 1.25, board, size.current);
    else if (event.key === "-") next = zoomAbout(view.current, cursor === null ? centre : toScreenPoint(cursor), 0.8, board, size.current);
    else if (event.key === "0") {
      event.preventDefault();
      return fitButton();
    }
    if (next === null) return;
    event.preventDefault();
    fitted.current = false;
    glide(clamped(next, cover), 140);
  };

  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key === " " && releaseKey()) event.preventDefault();
  };

  const toScreenPoint = (hole: Hole): Point => {
    const at = holePoint(hole);
    return { x: at.x * view.current.k + view.current.x, y: at.y * view.current.k + view.current.y };
  };

  const lifted = aim !== null && (aim.aiming.what === "part" || aim.aiming.what === "leg") ? aim.aiming.id : null;
  const liftedWire = aim !== null && aim.aiming.what === "wire-end" ? aim.aiming.id : null;

  const boardLayer = useMemo(() => <BoardLayer board={board} holes={`${id}-holes`} />, [board, id]);
  const netsLayer = useMemo(() => (showJoined ? <NetsLayer circuit={circuit} /> : null), [showJoined, circuit]);
  const crowded = useMemo(() => crowding(circuit.parts), [circuit.parts]);
  const partsLayer = useMemo(() => {
    const sorted = [...circuit.parts].sort((left, right) => order(left) - order(right));
    const item = (part: Part) => <PartItem key={part.id} part={part} spot={spots.get(part.id)} decoration={decorate?.(part) ?? null} faint={part.id === lifted} crowd={crowded.get(part.id) ?? null} />;
    const windows = coveredHoles(circuit);
    return (
      <g>
        {sorted.filter((part) => order(part) === 0).map(item)}
        {windows.length === 0 ? null : (
          <g class="cs-see-through" pointer-events="none">
            {windows.map((hole) => {
              const point = holePoint(hole);
              return (
                <g key={hole}>
                  <rect x={point.x - 5} y={point.y - 5} width="10" height="10" rx="2.2" fill="#efe8d6" stroke="#123f7e" stroke-width="0.7" />
                  <rect x={point.x - 4} y={point.y - 4} width="8" height="8" rx="1.5" fill="#26282b" />
                </g>
              );
            })}
          </g>
        )}
        {sorted.filter((part) => order(part) !== 0).map(item)}
      </g>
    );
  }, [circuit.parts, circuit.board, spots, decorate, lifted, crowded]);
  const wiresLayer = useMemo(
    () => (
      <g>
        {circuit.wires.map((wire) => (
          <WireShape key={wire.id} wire={wire} faint={wire.id === liftedWire} />
        ))}
      </g>
    ),
    [circuit.wires, liftedWire],
  );

  let ghost: ComponentChildren = null;
  let aimHole: Hole | null = null;
  let aimProblem: string | null = null;
  if (aim !== null && aim.hole !== null && state !== null) {
    const aiming = aim.aiming;
    const good = "#2fbf8a";
    const bad = "#ff5f4e";
    if (aiming.what === "wire" || aiming.what === "wire-end") {
      const spot = aiming.what === "wire" ? wireSpot(circuit, aiming.from, aim.hole) : wireEndSpot(circuit, aiming.id, aiming.end, aim.hole);
      aimProblem = spot.problem;
      aimHole = spot.to ?? aim.hole;
      const fixed = aiming.what === "wire" ? aiming.from : spot.from;
      const wire: Wire = { id: aiming.what === "wire" ? "w999" : aiming.id, from: aiming.what === "wire-end" && aiming.end === "from" ? aimHole : fixed, to: aiming.what === "wire-end" && aiming.end === "from" ? fixed : aimHole, colour: spot.colour };
      ghost = (
        <g>
          {wire.from !== wire.to ? (
            <g opacity="0.8">
              <WireShape wire={wire} />
            </g>
          ) : null}
          {ringsAt([aimHole], spot.problem === null ? good : bad)}
        </g>
      );
    } else {
      const spot = aiming.what === "place" ? placement(circuit, aiming.kind, aim.hole) : aiming.what === "part" ? partSpot(circuit, aiming.id, aiming.leg, aim.hole) : legSpot(circuit, aiming.id, aiming.leg, aim.hole);
      aimProblem = spot.problem;
      aimHole = spot.at === null ? aim.hole : aiming.what === "leg" ? aim.hole : ((aiming.what === "part" ? spot.at[aiming.leg] : pinsAlong({ kind: aiming.kind, at: spot.at })[0]) ?? aim.hole);
      const moved = aiming.what === "place" ? undefined : circuit.parts.find((one) => one.id === aiming.id);
      const part: Part | null = spot.at === null ? null : aiming.what === "place" ? { id: `${catalogue[aiming.kind].prefix}999`, kind: aiming.kind, at: spot.at, ...catalogue[aiming.kind].defaults } : moved !== undefined ? { ...moved, at: spot.at } : null;
      const spotAt = part === null ? undefined : offBoardSpots({ ...circuit, parts: [...circuit.parts.filter((one) => one.id !== part.id), part] }).get(part.id);
      ghost = (
        <g>
          {part !== null ? (
            <g opacity={spot.problem === null ? 0.82 : 0.45}>
              <PartShape part={part} spot={spotAt} />
            </g>
          ) : null}
          {ringsAt(spot.at ?? [aim.hole], spot.problem === null ? good : bad)}
        </g>
      );
    }
  }

  const aimPin = aimHole === null ? null : pinOn(circuit, aimHole);
  const chosenPart = selected !== null && selected.what === "part" ? circuit.parts.find((one) => one.id === selected.id) : undefined;
  const chosenWire = selected !== null && selected.what === "wire" ? circuit.wires.find((one) => one.id === selected.id) : undefined;
  let marks: ComponentChildren = null;
  if (chosenPart !== undefined && chosenPart.id !== lifted) {
    const box = partBounds(chosenPart, spots.get(chosenPart.id));
    const shape = catalogue[chosenPart.kind].footprint;
    marks = (
      <g>
        <rect class="cs-chosen" x={box.x - 5} y={box.y - 5} width={box.width + 10} height={box.height + 10} rx="8" fill="none" stroke="#5fd4f4" stroke-width="1.8" stroke-dasharray="6 4" />
        {shape === "flex" || shape === "lead" ? ringsAt(chosenPart.at, "#5fd4f4") : null}
      </g>
    );
  } else if (chosenWire !== undefined && chosenWire.id !== liftedWire) {
    marks = (
      <g>
        <path d={wirePath(chosenWire)} fill="none" stroke="#5fd4f4" stroke-opacity="0.75" stroke-width="9" stroke-linecap="round" />
        <WireShape wire={chosenWire} />
        {ringsAt([chosenWire.from, chosenWire.to], "#5fd4f4")}
      </g>
    );
  }
  const wireFrom = state?.wireFrom ?? null;
  const startMark =
    wireFrom !== null ? (
      <g>
        <path d={stripPath(stripOf(wireFrom), board)} fill="none" stroke="#5fd4f4" stroke-opacity="0.35" stroke-width="12" stroke-linecap="round" />
        <circle cx={holePoint(wireFrom).x} cy={holePoint(wireFrom).y} r="7.4" fill="#5fd4f4" fill-opacity="0.25" stroke="#1aa7d0" stroke-width="2" />
        <circle cx={holePoint(wireFrom).x} cy={holePoint(wireFrom).y} r="2.6" fill="#1aa7d0" />
      </g>
    ) : null;

  let pulseMark: ComponentChildren = null;
  if (pulse !== null) {
    const part = pulse.what === "part" ? circuit.parts.find((one) => one.id === pulse.id) : undefined;
    const wire = pulse.what === "wire" ? circuit.wires.find((one) => one.id === pulse.id) : undefined;
    if (part !== undefined) {
      const box = partBounds(part, spots.get(part.id));
      pulseMark = <rect key={pulse.key} class="cs-pulse" x={box.x - 7} y={box.y - 7} width={box.width + 14} height={box.height + 14} rx="10" fill="#ffd166" fill-opacity="0.16" stroke="#ffd166" stroke-width="2.6" />;
    } else if (wire !== undefined) pulseMark = <path key={pulse.key} class="cs-pulse" d={wirePath(wire)} fill="none" stroke="#ffd166" stroke-opacity="0.8" stroke-width="10" stroke-linecap="round" />;
  }

  let focusMarks: ComponentChildren = null;
  if (focus !== null && focus.names.length > 0) {
    focusMarks = (
      <g class="cs-focus" pointer-events="none">
        {focus.names.map((name) => {
          const part = circuit.parts.find((one) => one.id === name);
          if (part !== undefined) {
            const box = partBounds(part, spots.get(part.id));
            return <rect x={box.x - 8} y={box.y - 8} width={box.width + 16} height={box.height + 16} rx="11" fill="#5fd4f4" fill-opacity="0.1" stroke="#5fd4f4" stroke-opacity="0.85" stroke-width="2" />;
          }
          if (!isHole(board, name)) return null;
          const at = holePoint(name);
          return <circle cx={at.x} cy={at.y} r="9.5" fill="#5fd4f4" fill-opacity="0.16" stroke="#5fd4f4" stroke-opacity="0.9" stroke-width="2" />;
        })}
      </g>
    );
  }

  const cursorAt = cursor === null || !isHole(board, cursor) ? null : holePoint(cursor);
  const cursorMark =
    cursorAt === null ? null : (
      <g class="cs-key-ring" pointer-events="none">
        <circle cx={cursorAt.x} cy={cursorAt.y} r="9" fill="none" stroke="#0b0d10" stroke-width="4.4" />
        <circle cx={cursorAt.x} cy={cursorAt.y} r="9" fill="none" stroke="#f5d547" stroke-width="2.4" />
        <path d={`M${cursorAt.x - 14} ${cursorAt.y}h4M${cursorAt.x + 10} ${cursorAt.y}h4M${cursorAt.x} ${cursorAt.y - 14}v4M${cursorAt.x} ${cursorAt.y + 10}v4`} stroke="#f5d547" stroke-width="2" stroke-linecap="round" />
      </g>
    );
  const summary = useMemo(() => (label !== undefined ? label : boardSummary(circuit)), [label, circuit]);
  const context: OverlayContext = { circuit, view: settled, size: size.current, pitchPx: pitchPx(settled), spots, holePoint };
  const fitStyle = (element: HTMLButtonElement | null) => {
    if (element === null) return;
    element.style.bottom = `${12 + cover.bottom}px`;
    element.style.right = `${12 + cover.right}px`;
  };
  const cueStyle = (element: HTMLParagraphElement | null) => {
    if (element === null) return;
    element.style.top = cue !== null && !cue.low ? `${10 + cover.top}px` : "";
    element.style.bottom = cue !== null && cue.low ? `${10 + cover.bottom}px` : "";
  };

  const saidLine = useMemo(
    () =>
      readOnly ? null : (
        <p class="cs-sr" aria-live="polite">
          {said}
        </p>
      ),
    [readOnly, said],
  );
  const cueLine = useMemo(
    () =>
      fast ? (
        <p ref={cueStyle} class={`cs-cue${cue !== null && cue.low ? " cs-cue-low" : ""}`} role="status" hidden={cue === null}>
          {cue?.words ?? ""}
        </p>
      ) : null,
    [fast, cue, cover.top, cover.bottom],
  );

  const content = (
    <g id={id}>
      <GlowDefs />
      {fast ? null : boardLayer}
      {netsLayer}
      {partsLayer}
      {wiresLayer}
      {startMark}
      {marks}
      {focusMarks}
      {pulseMark}
      {overlay !== undefined ? overlay(context) : null}
      {ghost}
      {cursorMark}
    </g>
  );

  return (
    <div
      ref={frame}
      class={`cs-board${editing && (state?.hand !== null || state?.wireFrom !== null) ? " cs-aiming" : ""}`}
      tabIndex={0}
      role="application"
      aria-roledescription="breadboard"
      aria-label={summary}
      aria-describedby={readOnly ? undefined : `${id}-keys`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => finish(event, false)}
      onPointerCancel={(event) => finish(event, true)}
      onPointerLeave={() => {
        if (gesture.current.kind === "idle") setAim(null);
      }}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onBlur={() => {
        const held = keyPress.current;
        keyPress.current = null;
        if (held !== null) live.current.run?.press(held, false);
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {fast ? (
        <svg class="cs-svg" hidden aria-hidden="true">
          <g ref={mirror} />
        </svg>
      ) : null}
      {fast ? (
        <div ref={pan} class="cs-pan">
          <canvas ref={raster} class="cs-raster" aria-hidden="true" hidden></canvas>
          <svg ref={svg} class="cs-svg cs-svg-pan" aria-hidden="true">
            <g ref={world}>{content}</g>
          </svg>
        </div>
      ) : (
        <svg ref={svg} class="cs-svg" aria-hidden="true">
          <g ref={world}>{content}</g>
        </svg>
      )}
      {fast ? <canvas ref={ruler} class="cs-ruler" aria-hidden="true" hidden></canvas> : null}
      {fast ? <canvas ref={rulerSide} class="cs-ruler cs-ruler-side" aria-hidden="true" hidden></canvas> : null}
      <div ref={loupe} class="cs-loupe" hidden>
        <svg class="cs-loupe-svg" width={loupeSize} height={loupeSize} aria-hidden="true">
          <g ref={loupeWorld}>
            {fast ? <BoardLayer board={board} holes={`${id}-loupe-holes`} /> : null}
            <use href={`#${id}`} />
          </g>
          <path d={`M${loupeSize / 2 - 7} ${loupeSize / 2}h14M${loupeSize / 2} ${loupeSize / 2 - 7}v14`} stroke="#0b0d10" stroke-opacity="0.55" stroke-width="1.2" />
        </svg>
        <div class="cs-loupe-words">
          <span class={`cs-loupe-name${aimProblem !== null ? " cs-loupe-bad" : ""}`}>{aimHole === null ? "Off the board" : aimPin === null ? aimHole : `${aimHole} · ${aimPin}`}</span>
          {aimProblem !== null ? <span class="cs-loupe-why">{aimProblem}</span> : null}
        </div>
      </div>
      {readOnly ? null : (
        <p id={`${id}-keys`} class="cs-sr">
          Arrow keys move hole by hole, Home and End go to the ends of a row. Enter places the part in hand, starts or ends a wire, or picks what's in the hole. Space holds a button down while it runs. Escape cancels. Plus and minus zoom, 0 fits.
        </p>
      )}
      {saidLine}
      {cueLine}
      <button type="button" ref={fitStyle} class="cs-round cs-fit" aria-label={readOnly ? "Fit the whole board on screen" : "Fit the circuit on screen; tap again for the whole board"} onPointerDown={(event) => event.stopPropagation()} onClick={fitButton}>
        <FitIcon />
      </button>
    </div>
  );
}
