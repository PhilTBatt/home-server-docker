import { useRef, useState } from "preact/hooks";
import { envOf, evalNum, limits, type Design, type Extrude, type Num, type Op, type Part } from "../model.js";
import { mainPath, mainSolid } from "../handles.js";
import { Sheet } from "./sheet.js";

type P = [number, number];

export const sketchGrid = 1;

export function outlineOf(design: Design, part: Part): P[] | null {
  const solid = mainSolid(part);
  if (solid === null || solid.kind !== "extrude") return null;
  const env = envOf(design);
  return solid.outline.map((point) => [evalNum(point[0], env) ?? 0, evalNum(point[1], env) ?? 0] as P);
}

export function nearestEdge(points: readonly P[], at: P): number {
  let best = 0;
  let far = Infinity;
  for (let k = 0; k < points.length; k += 1) {
    const a = points[k] as P;
    const b = points[(k + 1) % points.length] as P;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / Math.max(1e-9, dx * dx + dy * dy)));
    const d = Math.hypot(at[0] - (a[0] + dx * t), at[1] - (a[1] + dy * t));
    if (d < far) {
      far = d;
      best = k;
    }
  }
  return best;
}

export function crosses(points: readonly P[]): boolean {
  const side = (a: P, b: P, c: P) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      if (j === i + 1 || (i === 0 && j === points.length - 1)) continue;
      const a = points[i] as P;
      const b = points[(i + 1) % points.length] as P;
      const c = points[j] as P;
      const d = points[(j + 1) % points.length] as P;
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
    }
  }
  return false;
}

export function SketchSheet({ design, part, onOps, onClose }: { design: Design; part: Part; onOps: (ops: readonly Op[], label?: string) => void; onClose: () => void }) {
  const [points, setPoints] = useState<P[]>(() => outlineOf(design, part) ?? []);
  const solid = mainSolid(part) as Extrude | null;
  const given = useRef(new Map(points.map((point, at) => [point, solid?.outline[at] as [Num, Num]])));
  const [picked, setPicked] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ at: number; moved: boolean; from: P } | null>(null);
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  const span = Math.max(40, Math.max(...xs, 0) - Math.min(...xs, 0) + 20, Math.max(...ys, 0) - Math.min(...ys, 0) + 20);
  const left = Math.min(...xs, 0) - 10;
  const bottom = Math.min(...ys, 0) - 10;
  const frozen = useRef({ left, bottom, span });
  if (drag.current === null) frozen.current = { left, bottom, span };
  const box = frozen.current;
  const toWorld = (event: PointerEvent): P => {
    const rect = (svg.current as SVGSVGElement).getBoundingClientRect();
    const x = box.left + ((event.clientX - rect.left) / rect.width) * box.span;
    const y = box.bottom + (1 - (event.clientY - rect.top) / rect.height) * box.span;
    return [Math.round(x / sketchGrid) * sketchGrid, Math.round(y / sketchGrid) * sketchGrid];
  };
  const sx = (x: number) => ((x - box.left) / box.span) * 300;
  const sy = (y: number) => (1 - (y - box.bottom) / box.span) * 300;
  const reach = (box.span / 300) * 26;
  const down = (event: PointerEvent) => {
    const at = toWorld(event);
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    let near: number | null = null;
    points.forEach((point, k) => {
      if (Math.hypot(point[0] - at[0], point[1] - at[1]) <= reach && (near === null || Math.hypot(point[0] - at[0], point[1] - at[1]) < Math.hypot((points[near] as P)[0] - at[0], (points[near] as P)[1] - at[1]))) near = k;
    });
    if (near !== null) {
      drag.current = { at: near, moved: false, from: at };
      setPicked(near);
      return;
    }
    if (points.length >= limits.points) return;
    const after = points.length < 2 ? points.length - 1 : nearestEdge(points, at);
    const next = [...points.slice(0, after + 1), at, ...points.slice(after + 1)];
    setPoints(next);
    setPicked(after + 1);
    drag.current = { at: after + 1, moved: false, from: at };
  };
  const move = (event: PointerEvent) => {
    const held = drag.current;
    if (held === null) return;
    const at = toWorld(event);
    if (!held.moved && at[0] === held.from[0] && at[1] === held.from[1]) return;
    held.moved = true;
    setPoints((before) => before.map((point, k) => (k === held.at ? at : point)));
  };
  const up = () => {
    drag.current = null;
    setPoints((before) => [...before]);
  };
  const bad = points.length < 3 ? "An outline needs at least three points: tap the grid to add them." : crosses(points) ? "The outline crosses itself: move a point so it doesn't." : null;
  const fixed = [...given.current].some(([point, was]) => was.some((one) => typeof one === "string") && !points.includes(point));
  const save = () => {
    if (bad !== null || solid === null) return;
    onOps([{ op: "shape", id: part.id, shape: replaceMain(part, { ...solid, outline: points.map((point) => given.current.get(point) ?? [point[0], point[1]]) }) }], `redrew ${part.name}`);
    onClose();
  };
  const chosen = picked === null ? null : (points[picked] ?? null);
  const lines: number[] = [];
  for (let at = Math.ceil(box.left / 10) * 10; at <= box.left + box.span; at += 10) lines.push(at);
  const rows: number[] = [];
  for (let at = Math.ceil(box.bottom / 10) * 10; at <= box.bottom + box.span; at += 10) rows.push(at);
  return (
    <Sheet title="Draw the outline" onClose={onClose} full>
      <p class="fg-muted">Tap the grid to add a corner, drag a corner to move it. Each small step is 1 mm and each line 10 mm. It's seen from above; Tall is how far it rises.</p>
      <svg ref={svg} class="fg-sketch" viewBox="0 0 300 300" role="img" aria-label={`The outline: ${points.length} corners`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {lines.map((x) => (
          <line class={x === 0 ? "fg-sketch-axis" : "fg-sketch-line"} x1={sx(x)} y1={0} x2={sx(x)} y2={300} />
        ))}
        {rows.map((y) => (
          <line class={y === 0 ? "fg-sketch-axis" : "fg-sketch-line"} x1={0} y1={sy(y)} x2={300} y2={sy(y)} />
        ))}
        {points.length >= 2 ? <polygon class={`fg-sketch-shape${bad !== null ? " fg-sketch-bad" : ""}`} points={points.map((point) => `${sx(point[0])},${sy(point[1])}`).join(" ")} /> : null}
        {points.map((point, k) => (
          <circle class={`fg-sketch-point${k === picked ? " fg-sketch-picked" : ""}`} cx={sx(point[0])} cy={sy(point[1])} r={k === picked ? 9 : 7} />
        ))}
      </svg>
      <p class="fg-muted" role="status">
        {bad ?? (chosen === null ? `${points.length} corners.` : `Corner ${(picked as number) + 1} of ${points.length}: ${chosen[0]}, ${chosen[1]} mm.`)}
        {fixed ? " A corner you moved or took out was worked out from your sizes. It won't change with them now." : ""}
      </p>
      <div class="fg-row">
        <button type="button" class="fg-pill" disabled={picked === null || points.length <= 3} onClick={() => {
          setPoints((before) => before.filter((_one, k) => k !== picked));
          setPicked(null);
        }}>
          Remove corner
        </button>
        <button type="button" class="fg-pill" onClick={() => {
          setPoints([]);
          setPicked(null);
        }}>
          Start again
        </button>
        <button type="button" class="fg-pill fg-main" data-act="sketch-done" disabled={bad !== null} onClick={save}>
          Done
        </button>
      </div>
    </Sheet>
  );
}

function replaceMain(part: Part, next: Extrude): Part["shape"] {
  const path = mainPath(part.shape);
  const swap = (shape: Part["shape"], depth: number): Part["shape"] => {
    if (depth === path.length) return { ...next, ...(shape.at === undefined ? {} : { at: shape.at }), ...(shape.turn === undefined ? {} : { turn: shape.turn }) };
    if (shape.kind === "cut" || shape.kind === "join") return { ...shape, of: shape.of.map((one, at) => (at === 0 ? swap(one, depth + 1) : one)) };
    return shape;
  };
  return swap(part.shape, 0);
}
