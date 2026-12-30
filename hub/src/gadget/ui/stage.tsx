import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { turnWithNunchuk } from "../../studio/nunchuk.js";
import { between, homeLook, nearer, robotLooks, turned, type Looking } from "../frame.js";
import type { Lid } from "../lid.js";
import { createGadgetView, type GadgetView, type Shown, type Tapped } from "../view.js";

export type MakeView = (canvas: HTMLCanvasElement) => GadgetView;
export type StageProps = { name: string; shown: Shown | null; chosen: Tapped | null; says: string | null; robot: boolean; turnedTo: number; lid: Lid; onTap: (id: Tapped) => void; makeView?: MakeView };

const stillPx = 8;
type Finger = { x: number; y: number };

export function Stage({ name, shown, chosen, says, robot, turnedTo, lid, onTap, makeView = createGadgetView }: StageProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const view = useRef<GadgetView>(null);
  const first = (): Looking => (robot ? robotLooks.shut : homeLook);
  const look = useRef<Looking>(first());
  const held = useRef(false);
  const kind = useRef(robot);
  kind.current = robot;
  const fingers = useRef(new Map<number, Finger>());
  const press = useRef<{ moved: number; many: boolean } | null>(null);
  const [flat, setFlat] = useState(false);
  const [open, setOpen] = useState(lid.open() > 0.5);

  const see = (next: Looking) => {
    look.current = next;
    view.current?.look(next);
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
    if (ring.current !== null) made.ring(ring.current);
    made.look(look.current);
    const pulled = (by: number) => {
      setOpen(by > 0.5);
      if (kind.current && !held.current) see(between(robotLooks.shut, robotLooks.open, by));
      made.pull(by);
    };
    pulled(lid.open());
    const unheard = lid.hear(pulled);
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
      unheard();
      surface.removeEventListener("wheel", wheel);
      watch.disconnect();
      made.stop();
      view.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    held.current = false;
    see(robot ? between(robotLooks.shut, robotLooks.open, lid.open()) : homeLook);
  }, [turnedTo, robot]);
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
    const step: Readonly<Record<string, Looking>> = { ArrowLeft: turned(look.current, -30, 0), ArrowRight: turned(look.current, 30, 0), ArrowUp: turned(look.current, 0, 25), ArrowDown: turned(look.current, 0, -25), "+": nearer(look.current, 1.15), "=": nearer(look.current, 1.15), "-": nearer(look.current, 1 / 1.15), "0": first() };
    const next = step[event.key];
    if (next === undefined) return;
    event.preventDefault();
    turn(next);
  };

  const words = flat ? (says ?? "This browser can't draw in 3D. Everything else here still works.") : says;
  return (
    <div ref={box} class="gt-stage">
      <canvas ref={canvas} class={`gt-canvas${shown === null ? " gt-canvas-empty" : ""}`} tabIndex={0} role="img" aria-label={`${name}, in 3D, ${open ? "pulled open" : "closed"}. The arrow keys turn it.`} onPointerDown={down} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift} onKeyDown={keys}></canvas>
      <span ref={ring} class="gt-ring" aria-hidden="true" hidden></span>
      <p class="gt-over" role="status" hidden={words === null}>
        {words}
      </p>
    </div>
  );
}
