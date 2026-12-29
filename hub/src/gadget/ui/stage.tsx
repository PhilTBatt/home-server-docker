import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { turnWithNunchuk } from "../../studio/nunchuk.js";
import { between, homeLook, nearer, robotLooks, turned, type Looking } from "../frame.js";
import { createGadgetView, type GadgetView, type Shown, type Tapped } from "../view.js";

export type MakeView = (canvas: HTMLCanvasElement) => GadgetView;
export type StageProps = { name: string; shown: Shown | null; chosen: Tapped | null; waiting: string | null; robot?: boolean; onTap: (id: Tapped) => void; makeView?: MakeView };

const pullMs = 750;
const stillPx = 8;
const reduced = (): boolean => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
const eased = (t: number): number => t * t * (3 - 2 * t);
type Finger = { x: number; y: number };

export function Stage({ name, shown, chosen, waiting, robot = false, onTap, makeView = createGadgetView }: StageProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<GadgetView>(null);
  const look = useRef<Looking>(robot ? robotLooks.shut : homeLook);
  const held = useRef(false);
  const moving = useRef<number | null>(null);
  const fingers = useRef(new Map<number, Finger>());
  const press = useRef<{ moved: number; many: boolean } | null>(null);
  const [flat, setFlat] = useState(false);
  const [open, setOpen] = useState(0);
  const openNow = useRef(0);

  const see = (next: Looking) => {
    look.current = next;
    view.current?.look(next);
  };
  const pull = (by: number) => {
    openNow.current = by;
    setOpen(by);
    if (robot && !held.current) see(between(robotLooks.shut, robotLooks.open, by));
    view.current?.pull(by);
  };
  const still = () => {
    if (moving.current !== null) window.cancelAnimationFrame(moving.current);
    moving.current = null;
  };
  const slide = (to: number) => {
    still();
    if (reduced()) return pull(to);
    const from = openNow.current;
    let began: number | null = null;
    const step = (now: number) => {
      began ??= now;
      const t = Math.min(1, (now - began) / pullMs);
      pull(from + (to - from) * eased(t));
      moving.current = t < 1 ? window.requestAnimationFrame(step) : null;
    };
    moving.current = window.requestAnimationFrame(step);
  };
  const turn = (next: Looking) => {
    held.current = true;
    see(next);
  };

  useLayoutEffect(() => {
    if (canvas.current === null || box.current === null) return;
    const made = makeView(canvas.current);
    view.current = made;
    setFlat(made === null);
    if (made === null) return;
    const fit = () => {
      const room = box.current?.getBoundingClientRect();
      if (room !== undefined) made.resize(room.width, room.height, window.devicePixelRatio || 1);
    };
    fit();
    made.look(look.current);
    const watch = new ResizeObserver(fit);
    watch.observe(box.current);
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      turn(nearer(look.current, Math.exp(-event.deltaY * 0.0012)));
    };
    const surface = canvas.current;
    surface.addEventListener("wheel", wheel, { passive: false });
    const letGo = turnWithNunchuk({ read: () => look.current, write: turn, turned: (from: Looking, by) => nearer(turned(from, by.yaw / 0.4, by.pitch / 0.35), by.zoom) });
    return () => {
      letGo();
      still();
      surface.removeEventListener("wheel", wheel);
      watch.disconnect();
      made.stop();
      view.current = null;
    };
  }, []);
  useEffect(() => {
    if (shown !== null) view.current?.show(shown);
  }, [shown]);
  useEffect(() => view.current?.choose(chosen), [chosen, shown]);

  const spot = (event: PointerEvent): Finger => {
    const room = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: event.clientX - room.left, y: event.clientY - room.top };
  };
  const apart = (): number => {
    const [a, b] = [...fingers.current.values()];
    return a === undefined || b === undefined ? 0 : Math.hypot(a.x - b.x, a.y - b.y);
  };
  const down = (event: PointerEvent) => {
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    fingers.current.set(event.pointerId, spot(event));
    press.current = fingers.current.size === 1 ? { moved: 0, many: false } : { moved: press.current?.moved ?? 0, many: true };
  };
  const move = (event: PointerEvent) => {
    const was = fingers.current.get(event.pointerId);
    if (was === undefined || press.current === null) return;
    const now = spot(event);
    const before = apart();
    fingers.current.set(event.pointerId, now);
    press.current.moved += Math.hypot(now.x - was.x, now.y - was.y);
    if (fingers.current.size === 2 && before > 0) turn(nearer(look.current, apart() / before));
    else if (fingers.current.size === 1 && press.current.moved > stillPx) turn(turned(look.current, now.x - was.x, now.y - was.y));
  };
  const lift = (event: PointerEvent) => {
    if (!fingers.current.delete(event.pointerId)) return;
    const done = press.current;
    if (fingers.current.size > 0 || done === null) return;
    press.current = null;
    if (event.type !== "pointerup" || done.many || done.moved > stillPx) return;
    const at = spot(event);
    const hit = view.current?.tapped(at.x, at.y) ?? null;
    if (hit !== null) onTap(hit);
  };
  const keys = (event: KeyboardEvent) => {
    const step: Readonly<Record<string, Looking>> = { ArrowLeft: turned(look.current, -30, 0), ArrowRight: turned(look.current, 30, 0), ArrowUp: turned(look.current, 0, 25), ArrowDown: turned(look.current, 0, -25), "+": nearer(look.current, 1.15), "=": nearer(look.current, 1.15), "-": nearer(look.current, 1 / 1.15), "0": homeLook };
    const next = step[event.key];
    if (next === undefined) return;
    event.preventDefault();
    turn(next);
  };

  return (
    <div class="gt-stage">
      <div ref={box} class="gt-picture">
        <canvas ref={canvas} class="gt-canvas" tabIndex={0} role="img" aria-label={`${name}, in 3D, ${open > 0.5 ? "pulled open" : "closed"}. The arrow keys turn it.`} onPointerDown={down} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift} onKeyDown={keys}></canvas>
        {flat ? <p class="gt-over">This browser can't draw in 3D. Everything else here still works.</p> : waiting !== null ? <p class="gt-over" role="status">{waiting}</p> : null}
      </div>
      {flat || shown === null ? null : (
        <div class="gt-pull">
          <button type="button" class="gt-pill" onClick={() => slide(open > 0.5 ? 0 : 1)}>
            {open > 0.5 ? "Close it up" : "Pull it open"}
          </button>
          <input
            class="gt-slide"
            type="range"
            min={0}
            max={100}
            aria-label="How far it's pulled open"
            value={Math.round(open * 100)}
            onInput={(event) => {
              still();
              pull(Number((event.target as HTMLInputElement).value) / 100);
            }}
          />
        </div>
      )}
    </div>
  );
}
