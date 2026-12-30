import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { kindNames, placeWords, socketWords, type Build, type Part, type PlugKind } from "../model.js";
import { aimView, between, clampView, clashAt, fitView, gap, layoutOf, middleOf, nearest, partBox, grown, centredOn, pinched, plugPath, reachPx, sameView, screenBox, toWorld, within, zoomAbout, type Box, type Layout, type PlaceSpot, type Point, type Size, type SocketSpot, type View } from "../layout.js";
import { benchId, litPlaces, sourcesFor, socketsFor, whyNotSocket, type Lit, type StudioState } from "../store.js";
import { FitIcon } from "./icons.js";

export type Tap = { what: "case" } | { what: "place"; id: string } | { what: "source"; id: string } | { what: "socket"; id: string } | { what: "part"; id: string } | { what: "plug"; id: string } | { what: "tray" } | { what: "nothing" } | { what: "say"; words: string };
export type Edit = { state: StudioState; tap: (tap: Tap) => void };
export type OverlayContext = { build: Build; layout: Layout; k: number };
export type BenchViewProps = { build: Build; readOnly?: boolean; edit?: Edit; fitKey?: number; show?: { ids: readonly string[]; key: number } | null; flash?: { ids: readonly string[]; key: number } | null; overlay?: (context: OverlayContext) => ComponentChildren; label?: string };

type Gesture = { kind: "idle" } | { kind: "press"; id: number; start: Point; touch: boolean } | { kind: "pan"; id: number; last: Point } | { kind: "pinch"; first: { middle: Point; spread: number }; from: View };
type Spot = { id: string; box: Box; name: string; tap: Tap };

const ghostMs = 450;
const restMs = 120;
const wordless = 0.01;
const underShelf = 14;
const partOrder: readonly string[] = ["cooler", "cpu", "memory", "storage", "gpu", "fan", "psu", "board"];

function reduced(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function r(value: number): number {
  return Math.round(value * 10) / 10;
}

function Rect({ box, cls, rx = 2 }: { box: Box; cls: string; rx?: number }) {
  return <rect class={cls} x={r(box.x)} y={r(box.y)} width={r(box.width)} height={r(box.height)} rx={rx} />;
}

function partName(build: Build, id: string): string {
  return build.parts.find((one) => one.id === id)?.name ?? id;
}

export function spotsOf(build: Build, layout: Layout, state: StudioState | null, lit: readonly Lit[]): Spot[] {
  if (state?.hand != null) {
    const ok = new Set(lit.filter((one) => one.ok).map((one) => one.id));
    return layout.places.filter((place) => ok.has(place.id)).map((place) => ({ id: place.id, box: place.box, name: place.id === benchId ? "the bench" : placeWords(place.id), tap: { what: "place", id: place.id } }));
  }
  if (state?.cable != null) {
    const cable = state.cable;
    if (cable.from === null) {
      return sourcesFor(build, cable.kind)
        .map((id): Spot | null => {
          const box = id === "monitor" ? layout.monitor : cable.kind === "front-panel" ? (layout.case === null ? null : { x: layout.case.frontPanel.x - 10, y: layout.case.frontPanel.y - 10, width: 20, height: 20 }) : partBox(layout, id);
          return box === null ? null : { id, box, name: id === "monitor" ? "the monitor" : partName(build, id), tap: { what: "source", id } };
        })
        .filter((one): one is Spot => one !== null);
    }
    const free = new Set(socketsFor(build, cable.kind));
    return layout.sockets.filter((socket) => free.has(socket.id)).map((socket) => ({ id: socket.id, box: socket.box, name: socketWords(build, socket.id), tap: { what: "socket", id: socket.id } }));
  }
  const parts = layout.parts.map((one) => ({ id: one.id, box: one.boxes.reduce((a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.max(a.x + a.width, b.x + b.width) - Math.min(a.x, b.x), height: Math.max(a.y + a.height, b.y + b.height) - Math.min(a.y, b.y) })), name: `${kindNames[one.kind]} ${partName(build, one.id)}`, tap: { what: "part", id: one.id } as Tap }));
  return parts;
}

function partRank(build: Build, id: string): number {
  const part = build.parts.find((one) => one.id === id);
  if (part === undefined) return 99;
  const at = partOrder.indexOf(part.kind);
  return part.at === null ? 50 : at < 0 ? 40 : at;
}

export function hitPart(build: Build, layout: Layout, point: Point, reach: number): string | null {
  const found = layout.parts.filter((one) => one.boxes.some((box) => gap(point, box) <= reach));
  if (found.length === 0) return null;
  const inside = found.filter((one) => one.boxes.some((box) => gap(point, box) === 0));
  const pool = inside.length > 0 ? inside : found;
  return [...pool].sort((a, b) => partRank(build, a.id) - partRank(build, b.id))[0]?.id ?? null;
}

export function tapAt(build: Build, layout: Layout, state: StudioState | null, lit: readonly Lit[], point: Point, k: number): { tap: Tap } | { zoom: Box[] } {
  const reach = reachPx / k;
  if (state?.hand != null) {
    const ok = lit.filter((one) => one.ok).map((one) => one.id);
    const candidates = layout.places.filter((place) => ok.includes(place.id) && place.id !== benchId);
    const near = within(point, candidates, reach);
    if (near.length > 1 && clashAt(near.map((one) => one.box), k)) {
      const inside = near.filter((one) => gap(point, one.box) === 0);
      if (inside.length !== 1) return { zoom: near.map((one) => one.box) };
      return { tap: { what: "place", id: (inside[0] as PlaceSpot).id } };
    }
    const best = nearest(point, candidates, reach);
    if (best !== null) return { tap: { what: "place", id: best.id } };
    const why = lit.filter((one) => !one.ok);
    const other = nearest(point, layout.places.filter((place) => why.some((one) => one.id === place.id) && place.layer !== "on"), reach) ?? nearest(point, layout.places.filter((place) => why.some((one) => one.id === place.id)), reach);
    if (other !== null && other.id !== benchId) {
      const said = why.find((one) => one.id === other.id);
      return { tap: { what: "say", words: said !== undefined && !said.ok ? said.why : "It doesn't go there." } };
    }
    const bench = layout.places.find((place) => place.id === benchId);
    if (bench !== undefined && ok.includes(benchId) && gap(point, bench.box) === 0) return { tap: { what: "place", id: benchId } };
    return { tap: { what: "say", words: ok.length === 0 ? "There's nowhere for it yet." : "Tap one of the lit places." } };
  }
  if (state?.cable != null) {
    const cable = state.cable;
    const sources = spotsOf(build, layout, { ...state, cable: { ...cable, from: null } }, lit);
    if (cable.from === null || sources.length > 1) {
      const source = nearest(point, sources, reach);
      if (source !== null && (cable.from === null || gap(point, source.box) === 0)) return { tap: source.tap };
      if (cable.from === null) return { tap: { what: "say", words: sources.length === 0 ? "Nothing in the build has that cable yet." : "Tap one of the lit parts first." } };
    }
    const free = new Set(socketsFor(build, cable.kind));
    const sockets = layout.sockets.filter((socket) => free.has(socket.id));
    const near = within(point, sockets, reach);
    if (near.length > 1 && clashAt(near.map((one) => one.box), k)) {
      const inside = near.filter((one) => gap(point, one.box) === 0);
      if (inside.length !== 1) return { zoom: near.map((one) => one.box) };
      return { tap: { what: "socket", id: (inside[0] as SocketSpot).id } };
    }
    const best = nearest(point, sockets, reach);
    if (best !== null) return { tap: { what: "socket", id: best.id } };
    const other = nearest(point, layout.sockets, reach);
    if (other !== null) return { tap: { what: "say", words: whyNotSocket(build, cable, other.id) ?? "It doesn't go there." } };
    return { tap: { what: "say", words: sockets.length === 0 ? "There's nowhere left for that cable." : "Tap one of the lit sockets." } };
  }
  const plugged = layout.sockets.filter((socket) => build.plugs.some((plug) => plug.to === socket.id));
  const socketHit = within(point, plugged, Math.min(reach, 4)).find((one) => gap(point, one.box) === 0);
  if (socketHit !== undefined) {
    const plug = build.plugs.find((one) => one.to === socketHit.id);
    if (plug !== undefined) return { tap: { what: "plug", id: plug.id } };
  }
  const part = hitPart(build, layout, point, reach);
  if (part !== null) return { tap: { what: "part", id: part } };
  if (layout.ghost !== null && gap(point, layout.ghost) === 0) return { tap: { what: "case" } };
  const tray = layout.places.find((place) => place.id === "tray");
  if (tray !== undefined && gap(point, tray.box) === 0 && !build.parts.some((one) => one.kind === "board" && one.at === "tray")) return { tap: { what: "tray" } };
  return { tap: { what: "nothing" } };
}

const plugHue: Readonly<Record<PlugKind, string>> = { atx24: "atx24", eps: "eps", pcie: "pcie", "sata-power": "sata-power", "sata-data": "sata-data", "cpu-fan": "cpu-fan", fan: "fan", "front-panel": "front-panel", monitor: "monitor" };

function label(text: string, box: Box, k: number, cls = "pc-word"): ComponentChildren {
  const size = 12.5 / k;
  if (box.width * k < Math.min(text.length, 18) * 7 + 8 || box.height * k < 16) return null;
  const most = Math.floor((box.width * k - 8) / 7);
  const shown = text.length > most ? `${text.slice(0, Math.max(1, most - 1))}…` : text;
  return (
    <text class={cls} x={r(box.x + box.width / 2)} y={r(box.y + box.height / 2 + size * 0.35)} font-size={r(size * 100) / 100} text-anchor="middle">
      {shown}
    </text>
  );
}

const cardWords: Readonly<Record<Part["kind"], string>> = { cpu: "CPU", cooler: "Cooler", board: "Board", memory: "Memory", gpu: "Graphics", storage: "Drive", psu: "Power", case: "Case", fan: "Fan" };

export function PartShape({ part, boxes, k, onBench }: { part: Part; boxes: Box[]; k: number; onBench: boolean }) {
  const first = boxes[0] as Box;
  if (onBench && part.kind !== "board") {
    return (
      <g class={`pc-card${part.guess ? " pc-guess" : ""}`}>
        <Rect box={first} cls="pc-card-body" rx={6} />
        {label(part.name, { ...first, y: first.y + 6, height: first.height - 12 }, k, "pc-word pc-word-card") ?? label(cardWords[part.kind], first, k, "pc-word pc-word-card")}
      </g>
    );
  }
  if (part.kind === "cpu") return <Rect box={first} cls="pc-cpu" rx={2} />;
  if (part.kind === "cooler") {
    const middle = middleOf(first);
    return (
      <g class="pc-cooler">
        <Rect box={first} cls="pc-cooler-body" rx={part.facts.liquid === true ? 8 : 4} />
        {part.facts.liquid === true ? <circle class="pc-cooler-fan" cx={r(middle.x)} cy={r(middle.y)} r={r(first.width * 0.3)} /> : Array.from({ length: 9 }, (_, index) => <line class="pc-cooler-fin" x1={r(first.x + 6)} x2={r(first.x + first.width - 6)} y1={r(first.y + 10 + index * ((first.height - 20) / 8))} y2={r(first.y + 10 + index * ((first.height - 20) / 8))} />)}
        {label(part.name, { x: first.x, y: first.y + first.height - 22, width: first.width, height: 20 }, k)}
      </g>
    );
  }
  if (part.kind === "memory") return <g class="pc-stick">{boxes.map((box) => <Rect box={box} cls="pc-stick-body" rx={1} />)}</g>;
  if (part.kind === "gpu") {
    const fans = first.width > 150 ? 2 : 1;
    return (
      <g class="pc-gpu">
        <Rect box={first} cls="pc-gpu-body" rx={4} />
        {Array.from({ length: fans }, (_, index) => <circle class="pc-gpu-fan" cx={r(first.x + (first.width * (index + 1)) / (fans + 1))} cy={r(first.y + first.height / 2)} r={r(Math.min(first.height / 2 - 3, first.width / (fans * 2 + 1)))} />)}
        {label(part.name, { x: first.x, y: first.y, width: first.width, height: Math.min(first.height, 20) }, k)}
      </g>
    );
  }
  if (part.kind === "fan") {
    return (
      <g class="pc-fan">
        {boxes.map((box) => {
          const middle = middleOf(box);
          return (
            <g>
              <Rect box={box} cls="pc-fan-body" rx={3} />
              <circle class="pc-fan-hub" cx={r(middle.x)} cy={r(middle.y)} r={r(Math.min(box.width, box.height) * 0.3)} />
            </g>
          );
        })}
      </g>
    );
  }
  if (part.kind === "psu") {
    return (
      <g class="pc-psu">
        <Rect box={first} cls="pc-psu-body" rx={3} />
        {label(part.name, first, k)}
      </g>
    );
  }
  if (part.kind === "storage") {
    return (
      <g class="pc-drive">
        <Rect box={first} cls={part.at !== null && part.at.startsWith("m2-") ? "pc-m2-body" : "pc-drive-body"} rx={2} />
        {label(part.name, first, k)}
      </g>
    );
  }
  return null;
}

function BoardShape({ layout, k }: { layout: Layout; k: number }) {
  const board = layout.board;
  if (board === null) return null;
  const slots = layout.places.filter((place) => place.layer === "board");
  return (
    <g class={`pc-board${board.assumed ? " pc-assumed" : ""}`}>
      <Rect box={board.box} cls="pc-board-body" rx={3} />
      <Rect box={board.io} cls="pc-io" rx={2} />
      {board.holes.map((hole) => <circle class="pc-hole" cx={r(hole.x)} cy={r(hole.y)} r="3.2" />)}
      {slots.map((place) => <Rect box={place.box} cls={`pc-slot pc-slot-${place.kind}${place.assumed ? " pc-assumed" : ""}`} rx={place.kind === "socket" ? 4 : 1.5} />)}
      {layout.sockets.filter((socket) => socket.part === board.id).map((socket) => (
        <g key={socket.id} data-socket={socket.id}>
          <Rect box={socket.box} cls={`pc-socket pc-plug-${plugHue[socket.wants]}${socket.assumed ? " pc-assumed" : ""}`} rx={1} />
        </g>
      ))}
      {label(board.onBench ? "Board on the bench" : "", { x: board.box.x, y: board.box.y + board.box.height - 24, width: board.box.width, height: 20 }, k)}
    </g>
  );
}

function CaseShape({ layout, build, k }: { layout: Layout; build: Build; k: number }) {
  const shape = layout.case;
  if (shape === null) {
    const ghost = layout.ghost ?? { x: 0, y: 0, width: 360, height: 470 };
    return (
      <g class="pc-ghost">
        <Rect box={ghost} cls="pc-ghost-frame" rx={6} />
        {label("Tap here to pick a case", { x: ghost.x, y: ghost.y + ghost.height / 2 - 20, width: ghost.width, height: 40 }, k)}
      </g>
    );
  }
  const frame = shape.frame;
  const boardIn = build.parts.some((part) => part.kind === "board" && part.at === "tray");
  return (
    <g class="pc-case">
      <rect class="pc-case-wall" x={r(frame.x - 25)} y={r(frame.y - 25)} width={r(frame.width + 50)} height={r(frame.height + 50)} rx="10" />
      <Rect box={frame} cls="pc-case-inside" rx={4} />
      <Rect box={shape.shroud} cls="pc-shroud" rx={2} />
      {shape.cage === null ? null : <Rect box={shape.cage} cls="pc-cage" rx={2} />}
      {boardIn ? null : <Rect box={shape.tray} cls={`pc-tray-zone${shape.trayAssumed ? " pc-assumed" : ""}`} rx={3} />}
      {boardIn ? null : shape.holes.map((hole) => <circle class={build.standoffs ? "pc-standoff" : "pc-hole"} cx={r(hole.x)} cy={r(hole.y)} r={build.standoffs ? "4.5" : "3.2"} />)}
      {boardIn ? null : label(build.standoffs ? "Standoffs in" : "Tap here to fit the standoffs", { x: shape.tray.x, y: shape.tray.y + shape.tray.height / 2 - 12, width: shape.tray.width, height: 24 }, k)}
      {layout.places.filter((place) => place.layer === "case" && place.id !== "tray" && place.id !== benchId).map((place) => <Rect box={place.box} cls={`pc-mount pc-mount-${place.kind}${place.assumed ? " pc-assumed" : ""}`} rx={2} />)}
      {shape.gpuLine === null ? null : <line class="pc-gpu-line" x1={r(shape.gpuLine)} x2={r(shape.gpuLine)} y1="20" y2={r(shroudLine(layout) - 4)} />}
      <circle class="pc-front-panel" cx={r(shape.frontPanel.x)} cy={r(shape.frontPanel.y)} r="5" />
    </g>
  );
}

function shroudLine(layout: Layout): number {
  return layout.case?.shroud.y ?? 360;
}

function Drawing({ build, layout, k, part: picked = null, plug: plugged = null }: { build: Build; layout: Layout; k: number; part?: string | null; plug?: string | null }) {
  return (
    <>
      {layout.board !== null ? (
        <g data-part={layout.board.id}>
          <BoardShape layout={layout} k={k} />
        </g>
      ) : null}
      {layout.parts
        .filter((one) => one.kind !== "board")
        .sort((a, b) => partRank(build, b.id) - partRank(build, a.id))
        .map((one) => {
          const part = build.parts.find((item) => item.id === one.id);
          return part === undefined ? null : (
            <g key={one.id} class={`pc-part${picked === one.id ? " pc-picked" : ""}${part.guess ? " pc-guess" : ""}`} data-part={one.id}>
              <PartShape part={part} boxes={one.boxes} k={k} onBench={!one.fitted} />
            </g>
          );
        })}
      {layout.sockets.filter((socket) => socket.part !== layout.board?.id).map((socket) => (
        <g key={socket.id} data-socket={socket.id}>
          <Rect box={socket.box} cls={`pc-socket pc-plug-${plugHue[socket.wants]}`} rx={1} />
        </g>
      ))}
      <g class="pc-plugs">
        {build.plugs.map((plug) => {
          const path = plugPath(layout, plug);
          return path === null ? null : <path class={`pc-cable pc-cable-${plugHue[plug.kind]}${plugged === plug.id ? " pc-picked" : ""}`} d={path} stroke-width={r(k === wordless ? 4 : Math.min(8, Math.max(2.5, 3 / k)))} />;
        })}
      </g>
    </>
  );
}

export function BuildPicture({ build }: { build: Build }) {
  const layout = useMemo(() => layoutOf(build), [build]);
  const seen = grown(layout.case?.frame ?? layout.ghost ?? layout.world, 34);
  return (
    <svg class="pc-svg pc-picture" viewBox={`${seen.x} ${seen.y} ${seen.width} ${seen.height}`} preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <CaseShape layout={layout} build={build} k={wordless} />
      <Drawing build={build} layout={layout} k={wordless} />
    </svg>
  );
}

export function homeOn(layout: Layout, all: Size, tall: boolean): View {
  const size = { width: all.width, height: Math.max(1, all.height - underShelf) };
  const whole = fitView(layout.world, size);
  const shape = layout.case?.frame ?? layout.ghost;
  if (shape === null || layout.bench !== null) return whole;
  const box = grown(shape, 33);
  const k = Math.min(size.width / box.width, (size.height / box.height) * (tall ? 1.6 : 1));
  const middle = centredOn(box, k, size);
  return k <= whole.k ? whole : box.height * k <= size.height ? middle : { ...middle, y: -box.y * k };
}

export function BenchView({ build, readOnly = false, edit, fitKey = 0, show = null, flash = null, overlay, label: name = "PC case" }: BenchViewProps) {
  const editing = !readOnly && edit !== undefined;
  const state = editing ? edit.state : null;
  const frame = useRef<HTMLDivElement>(null);
  const pan = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const view = useRef<View>({ k: 1, x: 0, y: 0 });
  const size = useRef<Size>({ width: 0, height: 0 });
  const bucket = useRef(1);
  const moving = useRef<number | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture>({ kind: "idle" });
  const [settled, setSettled] = useState<View>(view.current);
  const [cue, setCue] = useState<{ words: string; key: number } | null>(null);
  const [focusAt, setFocusAt] = useState<number | null>(null);
  const [said, setSaid] = useState("");
  const upright = () => typeof window !== "undefined" && window.innerHeight > window.innerWidth;
  const [tall, setTall] = useState(upright);
  const kept = useRef<"home" | "whole" | "aimed" | "his">("home");
  const aimed = useRef<{ boxes: Box[]; focus: Box | null }>({ boxes: [], focus: null });
  const resting = useRef<number | null>(null);
  const benchWanted = state !== null && state.hand !== null;
  const layout = useMemo(() => layoutOf(build, { bench: benchWanted, tall }), [build, benchWanted, tall]);
  const lit = useMemo<Lit[]>(() => (state === null || state.hand === null ? [] : litPlaces(build, state.hand, layout.places.map((place) => place.id))), [build, state?.hand, layout]);
  const spots = useMemo(() => spotsOf(build, layout, state, lit), [build, layout, state?.hand, state?.cable, lit]);
  const live = useRef({ build, layout, state, lit, edit, spots, tall });
  live.current = { build, layout, state, lit, edit, spots, tall };

  const clamped = (next: View): View => clampView(next, live.current.layout.world, size.current);

  const showView = (next: View) => {
    view.current = next;
    const element = pan.current;
    const world = live.current.layout.world;
    const k = bucket.current;
    if (element !== null) element.style.transform = `translate(${r(next.x + world.x * next.k)}px, ${r(next.y + world.y * next.k)}px) scale(${Math.round((next.k / k) * 100000) / 100000})`;
  };

  const settle = (next: View) => {
    const world = live.current.layout.world;
    bucket.current = next.k;
    const element = svg.current;
    if (element !== null) {
      element.style.width = `${Math.ceil(world.width * next.k)}px`;
      element.style.height = `${Math.ceil(world.height * next.k)}px`;
    }
    showView(next);
    setSettled(next);
  };

  const stop = () => {
    if (moving.current !== null) cancelAnimationFrame(moving.current);
    moving.current = null;
  };

  const glide = (target: View, ms = 260) => {
    stop();
    const from = view.current;
    if (sameView(from, target)) return settle(target);
    if (reduced()) return settle(target);
    const began = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / ms);
      showView(between(from, target, t));
      if (t < 1) moving.current = requestAnimationFrame(step);
      else {
        moving.current = null;
        settle(target);
      }
    };
    moving.current = requestAnimationFrame(step);
  };

  const standing = (): View => {
    const { layout: drawn, tall: up } = live.current;
    return kept.current === "home" ? homeOn(drawn, size.current, up) : kept.current === "whole" ? fitView(drawn.world, { ...size.current, height: Math.max(1, size.current.height - underShelf) }) : clamped(view.current);
  };

  const fit = (to: "home" | "whole", smooth: boolean) => {
    kept.current = to;
    if (size.current.width === 0) return;
    if (smooth) glide(standing());
    else {
      stop();
      settle(standing());
    }
  };

  const aim = (boxes: Box[], focus: Box | null) => {
    kept.current = "aimed";
    aimed.current = { boxes, focus };
    if (size.current.width === 0 || boxes.length === 0) return;
    glide(clamped(aimView(boxes, focus, live.current.layout.world, size.current)));
  };

  const rest = () => {
    resting.current = null;
    if (kept.current === "aimed") aim(aimed.current.boxes, aimed.current.focus);
    else settle(standing());
  };

  useLayoutEffect(() => {
    const element = frame.current;
    if (element === null) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      const first = size.current.width === 0;
      size.current = { width: rect.width, height: rect.height };
      setTall(upright());
      if (first) return settle(standing());
      if (kept.current !== "aimed") {
        stop();
        showView(standing());
      }
      if (resting.current !== null) clearTimeout(resting.current);
      resting.current = window.setTimeout(rest, restMs);
    };
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(element);
    return () => {
      watcher.disconnect();
      stop();
      if (resting.current !== null) clearTimeout(resting.current);
    };
  }, []);

  useEffect(() => fit("home", true), [fitKey, tall]);
  useEffect(() => settle(standing()), [layout.world.x, layout.world.y, layout.world.width, layout.world.height]);

  const handKey = state?.hand === null || state?.hand === undefined ? "" : state.hand.what === "new" ? `new ${state.hand.draft.kind} ${state.hand.draft.ref ?? state.hand.draft.name}` : `move ${state.hand.id}`;
  const cableKey = state?.cable === null || state?.cable === undefined ? "" : `${state.cable.kind} ${state.cable.from ?? ""}`;
  const aiming = useRef(false);
  useEffect(() => {
    if (handKey === "" && cableKey === "") {
      if (aiming.current) fit("home", true);
      aiming.current = false;
      return;
    }
    aiming.current = true;
    const targets = live.current.spots.filter((one) => one.id !== benchId);
    const best = live.current.lit.find((one) => one.ok && one.best);
    const focus = best === undefined ? null : (targets.find((one) => one.id === best.id)?.box ?? null);
    if (targets.length > 0) aim(targets.map((one) => one.box), focus);
  }, [handKey, cableKey]);

  const pickedKey = state?.selected?.what === "part" ? state.selected.id : null;
  useEffect(() => {
    const box = pickedKey === null ? null : partBox(live.current.layout, pickedKey);
    if (box === null || size.current.width === 0) return;
    const on = screenBox(view.current, box);
    const middle = { x: on.x + on.width / 2, y: on.y + on.height / 2 };
    if (middle.x > 0 && middle.y > 0 && middle.x < size.current.width && middle.y < size.current.height - underShelf) return;
    kept.current = "his";
    glide(clamped(centredOn(box, view.current.k, size.current)));
  }, [pickedKey]);

  const spotKey = spots.map((one) => one.id).join(" ");
  useEffect(() => setFocusAt(null), [handKey, cableKey, spotKey]);

  useEffect(() => {
    if (show === null || show.ids.length === 0) return;
    const boxes = show.ids.map((id) => partBox(live.current.layout, id)).filter((one): one is Box => one !== null);
    if (boxes.length > 0) aim(boxes, boxes[0] as Box);
  }, [show?.key]);

  const say = (words: string) => setCue({ words, key: Date.now() });

  useEffect(() => {
    if (cue === null) return;
    const gone = window.setTimeout(() => setCue(null), 1700);
    return () => clearTimeout(gone);
  }, [cue?.key]);

  const local = (event: { clientX: number; clientY: number }): Point => {
    const rect = (frame.current as HTMLDivElement).getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const measured = (): { middle: Point; spread: number } => {
    const [a, b] = [...pointers.current.values()] as [Point, Point];
    return { middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, spread: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  const act = (point: Point) => {
    const current = live.current;
    const result = tapAt(current.build, current.layout, current.state, current.lit, toWorld(view.current, point), view.current.k);
    if ("zoom" in result) {
      aim(result.zoom, null);
      say("Zoomed in: tap again");
      return;
    }
    if (result.tap.what === "say") {
      current.edit?.tap(result.tap);
      return;
    }
    if (readOnly) return;
    current.edit?.tap(result.tap);
  };

  const eatGhostClick = (at: PointerEvent) => {
    const eat = (click: MouseEvent) => {
      if (Math.abs(click.clientX - at.clientX) > 24 || Math.abs(click.clientY - at.clientY) > 24) return;
      window.removeEventListener("click", eat, true);
      if (click.target instanceof Node && frame.current?.contains(click.target) === true) return;
      click.preventDefault();
      click.stopPropagation();
    };
    window.addEventListener("click", eat, true);
    window.setTimeout(() => window.removeEventListener("click", eat, true), ghostMs);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const element = frame.current;
    if (element === null) return;
    const point = local(event);
    pointers.current.set(event.pointerId, point);
    try {
      element.setPointerCapture(event.pointerId);
    } catch {
      pointers.current.set(event.pointerId, point);
    }
    stop();
    if (resting.current !== null) {
      clearTimeout(resting.current);
      resting.current = null;
      settle(view.current);
    }
    if (pointers.current.size === 2) {
      gesture.current = { kind: "pinch", first: measured(), from: view.current };
      return;
    }
    if (pointers.current.size > 2) return;
    gesture.current = { kind: "press", id: event.pointerId, start: point, touch: event.pointerType !== "mouse" };
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!pointers.current.has(event.pointerId)) return;
    const point = local(event);
    pointers.current.set(event.pointerId, point);
    const now = gesture.current;
    if (now.kind === "pinch") {
      if (pointers.current.size < 2) return;
      kept.current = "his";
      showView(clamped(pinched(now.from, now.first, measured(), live.current.layout.world, size.current)));
      return;
    }
    if (now.kind === "press" && now.id === event.pointerId) {
      if (Math.hypot(point.x - now.start.x, point.y - now.start.y) < (now.touch ? 9 : 4)) return;
      gesture.current = { kind: "pan", id: now.id, last: now.start };
    }
    const moved = gesture.current;
    if (moved.kind === "pan" && moved.id === event.pointerId) {
      kept.current = "his";
      showView(clamped({ k: view.current.k, x: view.current.x + point.x - moved.last.x, y: view.current.y + point.y - moved.last.y }));
      moved.last = point;
    }
  };

  const finish = (event: PointerEvent, cancelled: boolean) => {
    if (!pointers.current.has(event.pointerId)) return;
    const point = local(event);
    pointers.current.delete(event.pointerId);
    const now = gesture.current;
    if (now.kind === "pinch") {
      const [left] = [...pointers.current.entries()];
      gesture.current = left === undefined ? { kind: "idle" } : { kind: "pan", id: left[0], last: left[1] };
      settle(view.current);
      return;
    }
    if (now.kind === "press" && now.id === event.pointerId) {
      gesture.current = { kind: "idle" };
      if (cancelled) return;
      if (now.touch) eatGhostClick(event);
      act(point);
      return;
    }
    if (now.kind === "pan" && now.id === event.pointerId) {
      gesture.current = { kind: "idle" };
      settle(view.current);
    }
  };

  useEffect(() => {
    const element = frame.current;
    if (element === null) return;
    let still: number | null = null;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      kept.current = "his";
      stop();
      const factor = Math.exp(-Math.max(-120, Math.min(120, event.deltaY)) * 0.0022);
      showView(clamped(zoomAbout(view.current, local(event), factor, live.current.layout.world, size.current)));
      if (still !== null) clearTimeout(still);
      still = window.setTimeout(() => {
        still = null;
        settle(view.current);
      }, 160);
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => {
      element.removeEventListener("wheel", wheel);
      if (still !== null) clearTimeout(still);
    };
  }, []);

  const move = (next: View) => {
    kept.current = "his";
    settle(clamped(next));
  };

  const keyed = (event: KeyboardEvent) => {
    const list = live.current.spots;
    if (event.key === "ArrowRight" || event.key === "ArrowDown" || event.key === "ArrowLeft" || event.key === "ArrowUp") {
      if (event.shiftKey) {
        event.preventDefault();
        const step = 40;
        const dx = event.key === "ArrowLeft" ? step : event.key === "ArrowRight" ? -step : 0;
        const dy = event.key === "ArrowUp" ? step : event.key === "ArrowDown" ? -step : 0;
        return move({ ...view.current, x: view.current.x + dx, y: view.current.y + dy });
      }
      if (list.length === 0) return;
      event.preventDefault();
      const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
      const next = focusAt === null ? (forward ? 0 : list.length - 1) : (focusAt + (forward ? 1 : -1) + list.length) % list.length;
      setFocusAt(next);
      const spot = list[next] as Spot;
      setSaid(`${spot.name}, ${next + 1} of ${list.length}`);
      const on = screenBox(view.current, spot.box);
      const space = size.current;
      if (on.x < 0 || on.y < 0 || on.x + on.width > space.width || on.y + on.height > space.height) aim([spot.box], spot.box);
    } else if (event.key === "Enter" || event.key === " ") {
      if (event.target !== event.currentTarget || focusAt === null || list[focusAt] === undefined) return;
      event.preventDefault();
      live.current.edit?.tap((list[focusAt] as Spot).tap);
    } else if (event.key === "+" || event.key === "=") move(zoomAbout(view.current, { x: size.current.width / 2, y: size.current.height / 2 }, 1.25, live.current.layout.world, size.current));
    else if (event.key === "-") move(zoomAbout(view.current, { x: size.current.width / 2, y: size.current.height / 2 }, 0.8, live.current.layout.world, size.current));
    else if (event.key === "0") fit("whole", true);
  };

  const k = settled.k;
  const world = layout.world;
  const litOk = new Set(lit.filter((one) => one.ok).map((one) => one.id));
  const best = lit.find((one) => one.ok && one.best)?.id ?? null;
  const pickedPart = state?.selected?.what === "part" ? state.selected.id : state?.hand?.what === "move" ? state.hand.id : null;
  const pickedPlug = state?.selected?.what === "plug" ? state.selected.id : null;
  const focused = focusAt === null ? null : (spots[focusAt] ?? null);
  const cableLit = state?.cable != null ? spots : [];
  const summary = `${name}: ${build.parts.length === 0 ? "nothing in it yet" : build.parts.map((part) => `${kindNames[part.kind]} ${part.name}${part.at === null ? (part.kind === "case" ? "" : ", on the bench") : `, in ${placeWords(part.at)}`}`).join("; ")}. ${build.plugs.length} cable${build.plugs.length === 1 ? "" : "s"} plugged in.`;
  const ringed = state?.selected?.what === "part" ? partBox(layout, state.selected.id) : null;
  const flashBoxes = flash === null ? [] : flash.ids.map((id) => partBox(layout, id)).filter((one): one is Box => one !== null);
  return (
    <div
      ref={frame}
      class={`pc-bench${state?.hand != null || state?.cable != null ? " pc-aiming" : ""}`}
      role="application"
      aria-roledescription="PC case, side view"
      aria-label={summary}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => finish(event, false)}
      onPointerCancel={(event) => finish(event, true)}
      onKeyDown={keyed}
    >
      <div ref={pan} class="pc-pan">
        <svg ref={svg} class="pc-svg" viewBox={`${world.x} ${world.y} ${world.width} ${world.height}`} aria-hidden="true">
          {layout.bench === null ? null : (
            <g class={`pc-bench-zone${litOk.has(benchId) ? " pc-lit" : ""}`}>
              <Rect box={layout.bench} cls="pc-bench-top" rx={8} />
              {label("Bench: parts not fitted yet", { x: layout.bench.x, y: layout.bench.y + 6, width: layout.bench.width, height: 22 }, k)}
            </g>
          )}
          <CaseShape layout={layout} build={build} k={k} />
          {layout.case === null ? null : (
            <g class="pc-monitor">
              <Rect box={layout.monitor} cls="pc-monitor-body" rx={4} />
              {label("Monitor", layout.monitor, k)}
            </g>
          )}
          <Drawing build={build} layout={layout} k={k} part={pickedPart} plug={pickedPlug} />
          {layout.places
            .filter((place) => litOk.has(place.id) && place.id !== benchId)
            .map((place) => (
              <g class={`pc-target${place.id === best ? " pc-target-best" : ""}`} data-spot={place.id}>
                <Rect box={place.box} cls="pc-lit-box" rx={2} />
              </g>
            ))}
          {cableLit.map((spot) => (
            <g class="pc-target" data-spot={spot.id}>
              <Rect box={spot.box} cls="pc-lit-box" rx={1.5} />
            </g>
          ))}
          {focused === null ? null : <rect class="pc-key-ring" x={r(focused.box.x - 3)} y={r(focused.box.y - 3)} width={r(focused.box.width + 6)} height={r(focused.box.height + 6)} rx="3" stroke-width={r(3 / k)} />}
          {ringed === null ? null : <rect class="pc-ring" x={r(ringed.x - 5)} y={r(ringed.y - 5)} width={r(ringed.width + 10)} height={r(ringed.height + 10)} rx="6" stroke-width={r(2.2 / k)} />}
          {flashBoxes.map((one, index) => (
            <rect key={`${flash?.key ?? 0}-${index}`} class="pc-pulse" x={r(one.x - 4)} y={r(one.y - 4)} width={r(one.width + 8)} height={r(one.height + 8)} rx="4" stroke-width={r(3 / k)} />
          ))}
          {overlay?.({ build, layout, k })}
        </svg>
      </div>
      {cue === null ? null : (
        <p class="pc-cue" role="status">
          {cue.words}
        </p>
      )}
      <p class="pc-sr" aria-live="polite">
        {said}
      </p>
      <button type="button" class="pc-round pc-fit" aria-label="Fit the whole case on screen" onPointerDown={(event) => event.stopPropagation()} onClick={() => fit("whole", true)}>
        <FitIcon />
      </button>
    </div>
  );
}

