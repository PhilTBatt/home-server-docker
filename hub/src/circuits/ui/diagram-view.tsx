import { h, type ComponentChildren, type VNode } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { fitView, noCover, reachPx, type Cover, type Point, type Size, type View } from "../geometry.js";
import type { Circuit, Live } from "../model.js";
import { layoutSchematic, type Hit, type SymbolNode } from "../schematic.js";

export type DiagramDecoration = { glow?: number; burnt?: boolean };
export type DiagramViewProps = {
  circuit: Circuit;
  live?: Live;
  decorate?: (partId: string) => DiagramDecoration | null | undefined;
  onPick?: (partId: string) => void;
  cover?: Cover;
  fitKey?: number;
  label?: string;
};

const mostScale = 3;
const tapSlop = 8;
const tapMs = 600;

export function nearestHit(hits: readonly Hit[], view: View, point: Point, reach = reachPx): string | null {
  let best: string | null = null;
  let least = Infinity;
  for (const hit of hits) {
    const gap = Math.hypot(hit.x * view.k + view.x - point.x, hit.y * view.k + view.y - point.y) - hit.r * view.k;
    if (gap <= reach && gap < least) {
      least = gap;
      best = hit.id;
    }
  }
  return best;
}

export function zoomedAbout(view: View, point: Point, factor: number, least: number): View {
  const k = Math.min(mostScale, Math.max(least, view.k * factor));
  const ratio = k / view.k;
  return { k, x: point.x - (point.x - view.x) * ratio, y: point.y - (point.y - view.y) * ratio };
}

function shape(node: SymbolNode, key: string, decorate: DiagramViewProps["decorate"], inherited: DiagramDecoration | null): VNode {
  const id = node.attrs["data-id"];
  const decoration = typeof id === "string" ? (decorate?.(id) ?? null) : inherited;
  const attrs: Record<string, unknown> = { ...node.attrs, key };
  if (typeof id === "string") attrs.class = decoration?.burnt === true ? "cs-dg-part cs-dg-burnt" : "cs-dg-part";
  if (node.attrs["data-role"] === "light" && decoration?.glow !== undefined && Number.isFinite(decoration.glow)) attrs.opacity = Math.min(1, Math.max(0, decoration.glow));
  if (node.tag === "text") attrs.class = "cs-dg-words";
  const kids: ComponentChildren[] = node.kids.map((kid, index) => shape(kid, String(index), decorate, decoration));
  if (node.text !== null) kids.push(node.text);
  return h(node.tag, attrs, ...kids);
}

export function DiagramView({ circuit, live, decorate, onPick, cover = noCover, fitKey = 0, label = "The circuit as a diagram" }: DiagramViewProps) {
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [view, setView] = useState<View>({ k: 1, x: 0, y: 0 });
  const viewNow = useRef(view);
  viewNow.current = view;
  const moved = useRef(false);
  const fingers = useRef(new Map<number, Point>());
  const press = useRef<{ at: Point; when: number; still: boolean } | null>(null);
  const drawn = useMemo(() => layoutSchematic(circuit, live), [circuit, live]);
  const fitted = useMemo(() => (size === null ? null : fitView({ x: 0, y: 0, width: drawn.width, height: drawn.height }, size, cover, 8)), [size, drawn.width, drawn.height, cover]);
  const least = fitted === null ? 0.1 : Math.min(fitted.k, 1) * 0.6;

  useLayoutEffect(() => {
    const box = frame.current;
    if (box === null) return;
    const read = (): void => setSize({ width: box.clientWidth, height: box.clientHeight });
    read();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(read);
    watch.observe(box);
    return () => watch.disconnect();
  }, []);

  useLayoutEffect(() => {
    moved.current = false;
  }, [fitKey]);

  useLayoutEffect(() => {
    if (fitted !== null && !moved.current) setView(fitted);
  }, [fitted, fitKey]);

  useEffect(() => {
    const box = frame.current;
    if (box === null) return;
    const wheel = (event: WheelEvent): void => {
      event.preventDefault();
      const edge = box.getBoundingClientRect();
      moved.current = true;
      setView((before) => zoomedAbout(before, { x: event.clientX - edge.left, y: event.clientY - edge.top }, Math.exp(-event.deltaY * 0.0015), least));
    };
    box.addEventListener("wheel", wheel, { passive: false });
    return () => box.removeEventListener("wheel", wheel);
  }, [least]);

  const spot = (event: PointerEvent): Point => {
    const edge = (frame.current as HTMLDivElement).getBoundingClientRect();
    return { x: event.clientX - edge.left, y: event.clientY - edge.top };
  };
  const pair = (): { middle: Point; spread: number } | null => {
    const [a, b] = [...fingers.current.values()];
    if (a === undefined || b === undefined) return null;
    return { middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, spread: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  const down = (event: PointerEvent): void => {
    if (event.target instanceof Element && event.target.closest("button") !== null) return;
    const at = spot(event);
    try {
      (frame.current as HTMLDivElement).setPointerCapture(event.pointerId);
    } catch {
      press.current = null;
    }
    fingers.current.set(event.pointerId, at);
    press.current = fingers.current.size === 1 ? { at, when: Date.now(), still: true } : null;
  };

  const move = (event: PointerEvent): void => {
    const before = fingers.current.get(event.pointerId);
    if (before === undefined) return;
    const at = spot(event);
    const held = press.current;
    if (held !== null && Math.hypot(at.x - held.at.x, at.y - held.at.y) > tapSlop) held.still = false;
    if (fingers.current.size === 1) {
      fingers.current.set(event.pointerId, at);
      if (held !== null && held.still) return;
      moved.current = true;
      setView((old) => ({ k: old.k, x: old.x + at.x - before.x, y: old.y + at.y - before.y }));
      return;
    }
    const was = pair();
    fingers.current.set(event.pointerId, at);
    const now = pair();
    if (was === null || now === null || was.spread <= 0 || now.spread <= 0) return;
    moved.current = true;
    setView((old) => {
      const zoomed = zoomedAbout(old, was.middle, now.spread / was.spread, least);
      return { k: zoomed.k, x: zoomed.x + now.middle.x - was.middle.x, y: zoomed.y + now.middle.y - was.middle.y };
    });
  };

  const up = (event: PointerEvent): void => {
    if (!fingers.current.delete(event.pointerId)) return;
    const held = press.current;
    press.current = null;
    if (event.type !== "pointerup" || held === null || !held.still || Date.now() - held.when > tapMs || fingers.current.size > 0) return;
    const id = nearestHit(drawn.hits, viewNow.current, held.at);
    if (id !== null) onPick?.(id);
  };

  const fit = (): void => {
    moved.current = false;
    if (fitted !== null) setView(fitted);
  };

  return (
    <div class="cs-dg" ref={frame} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <svg class="cs-dg-svg" role="img" aria-label={label} width="100%" height="100%">
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>{drawn.nodes.map((node, index) => shape(node, String(index), decorate, null))}</g>
      </svg>
      {drawn.nodes.length === 0 ? <p class="cs-dg-empty">Nothing to draw yet. Put a part on the breadboard and it shows up here.</p> : null}
      <button type="button" class="cs-dg-fit" aria-label="Fit the diagram to the screen" onClick={fit}>
        Fit
      </button>
    </div>
  );
}
