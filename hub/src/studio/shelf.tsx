import type { ComponentChildren } from "preact";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { DownIcon } from "./icons.js";
import { p } from "./shape.js";
import { panelId, tabId } from "./tabs.js";

export type Step = 0 | 1 | 2;
export type Heights = readonly [number, number, number];
export type ShelfHold = { step: Step; opened: Step; set: (step: Step) => void; raise: () => void };
export type ShelfProps = { shelf: ShelfHold; tab: string; title: string; stage: ComponentChildren; lead?: ComponentChildren; children: ComponentChildren };

export const wideWhen = "(min-width: 900px), (orientation: landscape) and (min-width: 640px) and (max-height: 540px)";
export const glideMs = 170;
const stageLeast = 150;
const underShelf = 14;
const tapPx = 5;
const throwMs = 120;

export function shelfHeights(all: number, low: number): Heights {
  const full = Math.max(low, all - Math.min(stageLeast, all * 0.35));
  return [low, Math.min(full, Math.max(all / 2, low + 130)), full];
}

export function nearestStep(heights: Heights, want: number): Step {
  let best: Step = 0;
  for (const step of [1, 2] as const) if (Math.abs(heights[step] - want) < Math.abs(heights[best] - want)) best = step;
  return best;
}

export function stepBy(step: Step, key: string, wide: boolean): Step | null {
  if (wide) return key === "ArrowUp" || key === "ArrowLeft" ? (step === 0 ? 1 : step) : key === "ArrowDown" || key === "ArrowRight" ? 0 : null;
  if (key === "ArrowUp") return Math.min(2, step + 1) as Step;
  if (key === "ArrowDown") return Math.max(0, step - 1) as Step;
  if (key === "Home") return 0;
  if (key === "End") return 2;
  return null;
}

export const sideWide = (all: number): number => (all >= 900 ? 384 : Math.round(all * 0.42));
export const glided = (from: number, to: number, part: number): number => from + (to - from) * (1 - (1 - Math.min(1, Math.max(0, part))) ** 3);

export function useShelf(start: Step = 1): ShelfHold {
  const [held, setHeld] = useState<{ step: Step; opened: Step }>({ step: start, opened: start === 0 ? 1 : start });
  const set = useCallback((step: Step) => setHeld((now) => ({ step, opened: step === 0 ? now.opened : step })), []);
  const raise = useCallback(() => setHeld((now) => (now.step === 0 ? { ...now, step: now.opened } : now)), []);
  return useMemo(() => ({ ...held, set, raise }), [held]);
}

const matches = (query: string): boolean => typeof window.matchMedia === "function" && window.matchMedia(query).matches;

export function Shelf({ shelf, tab, title, stage, lead, children }: ShelfProps) {
  const body = useRef<HTMLDivElement>(null);
  const room = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const rest = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(() => matches(wideWhen));
  const [dragging, setDragging] = useState(false);
  const at = useRef({ high: 0, side: 0 });
  const frame = useRef(0);
  const placed = useRef(false);
  const drag = useRef<{ id: number; y: number; high: number; heights: Heights; lastY: number; lastAt: number; speed: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const { step, set } = shelf;

  const heights = (): Heights => shelfHeights(body.current?.clientHeight ?? 0, top.current?.offsetHeight ?? 0);
  const draw = () => {
    if (room.current === null || box.current === null) return;
    const { high, side } = at.current;
    room.current.style.right = `${side}px`;
    room.current.style.bottom = wide ? "0px" : `${Math.max(0, high - underShelf)}px`;
    box.current.style.height = wide ? "" : `${high}px`;
    box.current.style.width = wide && step > 0 ? `${sideWide(body.current?.clientWidth ?? 0)}px` : "";
  };
  const glide = (now: boolean) => {
    window.cancelAnimationFrame(frame.current);
    const from = { ...at.current };
    const to = { high: wide ? 0 : heights()[step], side: wide && step > 0 ? sideWide(body.current?.clientWidth ?? 0) : 0 };
    if (now || matches("(prefers-reduced-motion: reduce)")) {
      at.current = to;
      draw();
      return;
    }
    const start = performance.now();
    const move = (time: number) => {
      const part = (time - start) / glideMs;
      at.current = { high: glided(from.high, to.high, part), side: glided(from.side, to.side, part) };
      draw();
      if (part < 1) frame.current = window.requestAnimationFrame(move);
    };
    draw();
    frame.current = window.requestAnimationFrame(move);
  };
  const latest = useRef(glide);
  latest.current = glide;

  useLayoutEffect(() => {
    if (dragging) return;
    glide(!placed.current);
    placed.current = true;
  }, [step, dragging]);
  useLayoutEffect(() => {
    glide(true);
  }, [wide]);
  useLayoutEffect(() => {
    if (rest.current !== null) rest.current.scrollTop = 0;
  }, [tab]);
  useLayoutEffect(() => {
    const resized = new ResizeObserver(() => {
      setWide(matches(wideWhen));
      if (drag.current === null) latest.current(true);
    });
    if (body.current !== null) resized.observe(body.current);
    if (top.current !== null) resized.observe(top.current);
    return () => {
      resized.disconnect();
      window.cancelAnimationFrame(frame.current);
    };
  }, []);

  const press = (event: PointerEvent) => {
    dragged.current = false;
    if (wide || drag.current !== null || (event.pointerType === "mouse" && event.button !== 0)) return;
    window.cancelAnimationFrame(frame.current);
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    drag.current = { id: event.pointerId, y: event.clientY, high: at.current.high, heights: heights(), lastY: event.clientY, lastAt: event.timeStamp, speed: 0, moved: false };
  };
  const pull = (event: PointerEvent) => {
    const held = drag.current;
    if (held === null || held.id !== event.pointerId) return;
    if (!held.moved && Math.abs(event.clientY - held.y) <= tapPx) return;
    if (!held.moved) {
      held.moved = true;
      setDragging(true);
    }
    held.speed = (held.lastY - event.clientY) / Math.max(1, event.timeStamp - held.lastAt);
    held.lastY = event.clientY;
    held.lastAt = event.timeStamp;
    at.current.high = Math.max(held.heights[0], Math.min(held.heights[2], held.high + held.y - event.clientY));
    draw();
  };
  const drop = (event: PointerEvent) => {
    const held = drag.current;
    if (held === null || held.id !== event.pointerId) return;
    drag.current = null;
    if (!held.moved) {
      glide(false);
      return;
    }
    dragged.current = true;
    const thrown = event.type === "pointercancel" || event.timeStamp - held.lastAt > throwMs ? 0 : held.speed * throwMs;
    const next = nearestStep(held.heights, at.current.high + thrown);
    set(next);
    setDragging(false);
    if (next === step) glide(false);
  };
  const tap = (event: MouseEvent) => {
    if (dragged.current && event.detail !== 0) {
      dragged.current = false;
      return;
    }
    set(step === 0 ? shelf.opened : 0);
  };
  const key = (event: KeyboardEvent) => {
    const next = stepBy(step, event.key, wide);
    if (next === null) return;
    event.preventDefault();
    set(next);
  };
  const shut = step === 0 && !dragging;
  return (
    <div ref={body} class={`${p}-body${wide ? ` ${p}-wide` : ""}${step === 0 ? ` ${p}-folded` : ""}`} id={panelId} role="tabpanel" aria-labelledby={tabId(tab)}>
      <div ref={room} class={`${p}-stage`}>
        {stage}
      </div>
      <section ref={box} class={`${p}-shelf`} aria-label={title}>
        <div ref={top} class={`${p}-shelf-top`}>
          <button type="button" class={`${p}-grip`} aria-expanded={shut ? "false" : "true"} aria-controls={`${p}-shelf-rest`} onPointerDown={press} onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop} onClick={tap} onKeyDown={key}>
            <span class={`${p}-grip-words`}>{title}</span>
            <DownIcon prefix={p} size={22} />
          </button>
          {lead === undefined || lead === null ? null : <div class={`${p}-lead`}>{lead}</div>}
        </div>
        <div ref={rest} id={`${p}-shelf-rest`} class={`${p}-rest${shut ? ` ${p}-shut` : ""}`} inert={shut}>
          {children}
        </div>
      </section>
    </div>
  );
}
