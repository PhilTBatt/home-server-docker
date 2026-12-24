import type { VNode } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { catalogue, type Circuit, type Hole, type Part } from "../model.js";
import { bodyBox, bodyOf, holePoint, pitch, wireBend, type Point } from "../geometry.js";
import type { OverlayContext } from "./board-view.js";
import type { KitShow } from "../kit-types.js";
import { leadStartsOf, type Decoration } from "./part-shapes.js";
import { gadgetNotes } from "../gadget-parts.js";

export type FrameLike = {
  parts: readonly { id: string; amps: number; state: string; light?: number; rgb?: readonly number[]; volts?: number; screen?: string }[];
  wires: readonly { id: string; amps: number }[];
  legs?: readonly { part: string; leg: string; amps: number }[];
  pins?: readonly { gpio: number; level: number; mode?: string }[];
  faults?: readonly { part: string }[];
  kit?: Readonly<Record<string, KitShow>>;
};

export type DotPath = { key: string; d: string; middle: Point; angle: number; wire: string | null; part: string | null; leg: string | null };

export const dotRules = { leastAmps: 0.00001, mostAmps: 1, slowest: 9, fastest: 150, gap: 13, picoLed: 25 } as const;

export function dotSpeed(amps: number): number {
  const size = Math.abs(amps);
  if (!Number.isFinite(size) || size < dotRules.leastAmps) return 0;
  const share = Math.min(1, Math.log10(size / dotRules.leastAmps) / Math.log10(dotRules.mostAmps / dotRules.leastAmps));
  return Math.sign(amps) * (dotRules.slowest + (dotRules.fastest - dotRules.slowest) * share);
}

function glowLevel(value: number | undefined): number {
  return value === undefined || !Number.isFinite(value) ? 0 : Math.round(Math.min(1, Math.max(0, value)) * 40) / 40;
}

export function decorationsOf(circuit: Circuit, frame: FrameLike | null): (part: Part) => Decoration | null {
  const made = new Map<string, Decoration>();
  if (frame !== null) {
    const kindOf = new Map(circuit.parts.map((part) => [part.id, part.kind] as const));
    const faulty = new Set((frame.faults ?? []).map((fault) => fault.part));
    for (const note of gadgetNotes(circuit, (id) => frame.parts.find((one) => one.id === id)?.volts)) faulty.add(note.part);
    for (const reading of frame.parts) {
      const kind = kindOf.get(reading.id);
      if (kind === undefined) continue;
      const decoration: Decoration = {};
      if (reading.state === "burnt") decoration.burnt = true;
      if (reading.state === "smoking") decoration.smoking = true;
      if (reading.state === "pressed") decoration.pressed = true;
      if (reading.state === "sounding") decoration.sounding = true;
      if (kind === "led" && reading.state !== "burnt" && glowLevel(reading.light) > 0) decoration.glow = glowLevel(reading.light);
      if (kind === "motor" && reading.state === "spinning") decoration.spinning = glowLevel(reading.light);
      if (kind === "strip" && reading.rgb !== undefined && reading.rgb.some((value) => value > 0)) decoration.rgb = reading.rgb;
      if (kind === "oled" && reading.screen !== undefined) decoration.screen = reading.screen;
      if (kind === "pico") {
        const led = (frame.pins ?? []).find((pin) => pin.gpio === dotRules.picoLed);
        if (led !== undefined && led.mode !== "in" && glowLevel(led.level) > 0) decoration.glow = glowLevel(led.level);
      }
      const kit = frame.kit?.[reading.id];
      if (kit !== undefined) decoration.kit = kit;
      if (faulty.has(reading.id)) decoration.warn = true;
      if (Object.keys(decoration).length > 0) made.set(reading.id, decoration);
    }
  }
  return (part) => made.get(part.id) ?? null;
}

function rounded(value: number): number {
  return Math.round(value * 100) / 100;
}

function centreOf(part: Part, spot: Point | undefined): Point {
  const body = bodyOf(part, spot);
  if (body.shape === "bar") return { x: (body.from.x + body.to.x) / 2, y: (body.from.y + body.to.y) / 2 };
  if (body.shape === "round") return { x: body.x, y: body.y };
  return { x: body.x + body.width / 2, y: body.y + body.height / 2 };
}

export function dotPaths(circuit: Circuit, spots: ReadonlyMap<string, Point>): DotPath[] {
  const paths: DotPath[] = [];
  for (const wire of circuit.wires) {
    const from = holePoint(wire.from);
    const to = holePoint(wire.to);
    const bend = wireBend(wire);
    paths.push({
      key: wire.id,
      d: `M${from.x} ${from.y}Q${rounded(bend.x)} ${rounded(bend.y)} ${to.x} ${to.y}`,
      middle: { x: 0.25 * from.x + 0.5 * bend.x + 0.25 * to.x, y: 0.25 * from.y + 0.5 * bend.y + 0.25 * to.y },
      angle: Math.atan2(to.y - from.y, to.x - from.x),
      wire: wire.id,
      part: null,
      leg: null,
    });
  }
  for (const part of circuit.parts) {
    const entry = catalogue[part.kind];
    const names = entry.legs;
    if (entry.footprint === "lead") {
      const spot = spots.get(part.id);
      if (spot === undefined) continue;
      const starts = leadStartsOf(part, spot);
      part.at.forEach((hole, index) => {
        const to = starts[index];
        if (to === undefined) return;
        const from = holePoint(hole);
        const half = (from.y + to.y) / 2;
        paths.push({
          key: `${part.id}.${names[index]}`,
          d: `M${from.x} ${from.y}C${from.x} ${rounded(half)} ${to.x} ${rounded(half)} ${to.x} ${to.y}`,
          middle: { x: (from.x + to.x) / 2, y: half },
          angle: Math.atan2(to.y - from.y, (to.x - from.x) * 1.5),
          wire: null,
          part: part.id,
          leg: names[index] ?? null,
        });
      });
    } else if (entry.footprint === "flex" && part.at.length === 2) {
      const a = holePoint(part.at[0] as Hole);
      const b = holePoint(part.at[1] as Hole);
      const span = Math.hypot(b.x - a.x, b.y - a.y);
      if (span < pitch * 0.5) continue;
      const body = bodyOf(part);
      const half = body.shape === "bar" ? Math.hypot(body.to.x - body.from.x, body.to.y - body.from.y) / 2 : body.shape === "round" ? body.r : 0;
      const reach = Math.max(0, span / 2 - Math.min(half, span / 2 - 1));
      const ux = (b.x - a.x) / span;
      const uy = (b.y - a.y) / span;
      const ends: [Point, Point, number][] = [
        [a, { x: a.x + ux * reach, y: a.y + uy * reach }, 0],
        [b, { x: b.x - ux * reach, y: b.y - uy * reach }, 1],
      ];
      for (const [from, to, index] of ends) {
        paths.push({
          key: `${part.id}.${names[index]}`,
          d: `M${from.x} ${from.y}L${rounded(to.x)} ${rounded(to.y)}`,
          middle: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
          angle: Math.atan2(to.y - from.y, to.x - from.x),
          wire: null,
          part: part.id,
          leg: names[index] ?? null,
        });
      }
    }
  }
  return paths;
}

export function dotAmps(circuit: Circuit, frame: FrameLike | null): Map<string, number> {
  const amps = new Map<string, number>();
  if (frame === null) return amps;
  for (const wire of frame.wires) amps.set(wire.id, wire.amps);
  if (frame.legs !== undefined) {
    for (const leg of frame.legs) amps.set(`${leg.part}.${leg.leg}`, leg.amps);
    return amps;
  }
  const flowOf = new Map(frame.parts.map((part) => [part.id, part.amps] as const));
  for (const part of circuit.parts) {
    const legs = catalogue[part.kind].legs;
    const flow = flowOf.get(part.id);
    if (flow === undefined || legs.length !== 2) continue;
    const out = part.kind === "battery" || part.kind === "supply" ? -1 : 1;
    amps.set(`${part.id}.${legs[0]}`, flow * out);
    amps.set(`${part.id}.${legs[1]}`, -flow * out);
  }
  return amps;
}

export function stillWanted(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function useStill(): boolean {
  const [still, setStill] = useState(stillWanted);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setStill(query.matches);
    change();
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  return still;
}

type Mover = { element: SVGGElement; speed: number };
type Spinner = { element: SVGGElement; rate: number; at: Point };
type Flash = { part: string; at: Point; began: number };

export type RingShape = { key: string; x: number; y: number; width: number; height: number; r: number };

export function ringOf(part: Part, spot: Point | undefined, pad = 5): RingShape {
  const body = bodyOf(part, spot);
  if (body.shape === "round") return { key: part.id, x: body.x - body.r - pad, y: body.y - body.r - pad, width: 2 * (body.r + pad), height: 2 * (body.r + pad), r: body.r + pad };
  const box = bodyBox(body);
  return { key: part.id, x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad, r: Math.min(10, (box.height + 2 * pad) / 2) };
}

export function holdCues(circuit: Circuit, frame: FrameLike | null, running: boolean, pressedOnce: ReadonlySet<string>): string[] {
  if (!running || frame === null) return [];
  const pressed = new Set(frame.parts.filter((one) => one.state === "pressed").map((one) => one.id));
  return circuit.parts.filter((part) => part.kind === "button" && !pressed.has(part.id) && !pressedOnce.has(part.id)).map((part) => part.id);
}

export function CurrentDots(props: { context: OverlayContext; circuit: Circuit; frame: FrameLike | null; running: boolean; ring?: string | null; culprits?: readonly string[] }): VNode | null {
  const { context, circuit, frame, running } = props;
  const pressedOnce = useRef(new Set<string>());
  const paths = useMemo(() => dotPaths(circuit, context.spots), [circuit, context.spots]);
  const amps = useMemo(() => dotAmps(circuit, frame), [circuit, frame]);
  const movers = useRef(new Map<string, Mover>());
  const spinners = useRef(new Map<string, Spinner>());
  const drifters = useRef(new Map<string, SVGGElement>());
  const phases = useRef(new Map<string, number>());
  const flashLayer = useRef<SVGGElement>(null);
  const flashes = useRef<Flash[]>([]);
  const burnt = useRef<Set<string> | null>(null);
  const still = useStill();
  const readings = frame === null ? [] : frame.parts;
  const partOf = useMemo(() => new Map(circuit.parts.map((part) => [part.id, part] as const)), [circuit]);

  const nowBurnt = new Set(readings.filter((one) => one.state === "burnt").map((one) => one.id));
  if (burnt.current !== null && !still) {
    for (const id of nowBurnt) {
      const part = partOf.get(id);
      if (!burnt.current.has(id) && part !== undefined) flashes.current.push({ part: id, at: centreOf(part, context.spots.get(id)), began: typeof performance === "undefined" ? 0 : performance.now() });
    }
  }
  burnt.current = frame === null ? null : nowBurnt;

  const active = running && !still && frame !== null;
  useEffect(() => {
    if (!active && flashes.current.length === 0) return;
    let handle = 0;
    let last = performance.now();
    let alive = true;
    const step = (now: number) => {
      if (!alive) return;
      const seconds = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (active) {
        for (const [key, mover] of movers.current) {
          const phase = ((phases.current.get(key) ?? 0) - mover.speed * seconds) % dotRules.gap;
          phases.current.set(key, phase);
          mover.element.setAttribute("stroke-dashoffset", String(Math.round(phase * 100) / 100));
        }
        for (const [key, spinner] of spinners.current) {
          const angle = ((phases.current.get(key) ?? 0) + spinner.rate * seconds) % 360;
          phases.current.set(key, angle);
          spinner.element.setAttribute("transform", `rotate(${Math.round(angle * 10) / 10} ${spinner.at.x} ${spinner.at.y})`);
        }
        const beat = (now / 1000) % 1.6;
        for (const drifter of drifters.current.values()) {
          drifter.setAttribute("transform", `translate(0 ${Math.round(-beat * 5 * 10) / 10})`);
          drifter.setAttribute("opacity", String(Math.round(Math.sin((beat / 1.6) * Math.PI) * 100) / 100));
        }
      }
      const layer = flashLayer.current;
      if (layer !== null) {
        flashes.current = flashes.current.filter((flash) => now - flash.began < 520);
        while (layer.childNodes.length > flashes.current.length) layer.removeChild(layer.lastChild as ChildNode);
        while (layer.childNodes.length < flashes.current.length) {
          const ring = document.createElementNS(layer.namespaceURI, "circle");
          ring.setAttribute("fill", "#fff8d8");
          layer.appendChild(ring);
        }
        flashes.current.forEach((flash, index) => {
          const ring = layer.childNodes[index] as SVGCircleElement;
          const t = Math.max(0, (now - flash.began) / 520);
          ring.setAttribute("cx", String(flash.at.x));
          ring.setAttribute("cy", String(flash.at.y));
          ring.setAttribute("r", String(Math.round((10 + 30 * t) * 10) / 10));
          ring.setAttribute("fill-opacity", String(Math.round((1 - t) * 0.9 * 100) / 100));
        });
      }
      if (document.visibilityState === "visible" && (active || flashes.current.length > 0)) handle = requestAnimationFrame(step);
      else handle = 0;
    };
    const wake = () => {
      if (handle === 0 && document.visibilityState === "visible") {
        last = performance.now();
        handle = requestAnimationFrame(step);
      }
    };
    wake();
    document.addEventListener("visibilitychange", wake);
    return () => {
      alive = false;
      if (handle !== 0) cancelAnimationFrame(handle);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [active, nowBurnt.size]);

  if (frame === null) pressedOnce.current.clear();
  else for (const one of frame.parts) if (one.state === "pressed") pressedOnce.current.add(one.id);
  if (frame === null) return null;
  const keep = <T,>(store: Map<string, T>, key: string, make: (element: SVGGElement) => T) => (element: SVGGElement | null) => {
    if (element === null) store.delete(key);
    else store.set(key, make(element));
  };
  const extras: VNode[] = [];
  for (const reading of readings) {
    const part = partOf.get(reading.id);
    if (part === undefined) continue;
    const at = centreOf(part, context.spots.get(part.id));
    if (reading.state === "spinning" && part.kind === "motor") {
      const rate = 120 + 900 * Math.min(1, Math.max(0, reading.light ?? 0.5));
      extras.push(
        <g key={`spin-${part.id}`} ref={keep(spinners.current, `spin-${part.id}`, (element) => ({ element, rate, at }))} transform={`rotate(${Math.round((phases.current.get(`spin-${part.id}`) ?? 0) * 10) / 10} ${at.x} ${at.y})`}>
          <circle cx={at.x} cy={at.y} r="8.5" fill="#e6e9ec" stroke="#7b838c" stroke-width="0.7" />
          <path d={`M${at.x - 7} ${at.y}H${at.x + 7}M${at.x} ${at.y - 7}V${at.y + 7}`} stroke="#30343a" stroke-width="2.2" stroke-linecap="round" />
          <circle cx={at.x + 5.2} cy={at.y} r="1.7" fill="#f0a11c" />
        </g>,
      );
    }
    if (reading.state === "smoking") {
      extras.push(
        <g key={`smoke-${part.id}`} ref={keep(drifters.current, `smoke-${part.id}`, (element) => element)} opacity={0.75} fill="none" stroke="#c9ced6" stroke-width="1.6" stroke-linecap="round">
          <path d={`M${at.x - 6} ${at.y - 8}q-3 -4 0 -8t0 -8`} />
          <path d={`M${at.x} ${at.y - 10}q3 -4 0 -8t0 -8`} />
          <path d={`M${at.x + 6} ${at.y - 8}q-3 -4 0 -8t0 -7`} />
        </g>,
      );
    }
    if (reading.state === "sounding") {
      extras.push(
        <g key={`sound-${part.id}`} ref={keep(drifters.current, `sound-${part.id}`, (element) => element)} opacity={0.8} fill="none" stroke="#5fd4f4" stroke-width="1.5" stroke-linecap="round">
          <path d={`M${at.x - 9} ${at.y - 18}a12 12 0 0 1 18 0`} />
          <path d={`M${at.x - 14} ${at.y - 22}a18 18 0 0 1 28 0`} />
        </g>,
      );
    }
  }
  return (
    <g class="cs-run-layer" pointer-events="none">
      <g fill="none" stroke-linecap="round" stroke-dasharray={`0.01 ${dotRules.gap - 0.01}`}>
        {paths.map((path) => {
          const flow = amps.get(path.key) ?? 0;
          const speed = dotSpeed(flow);
          if (speed === 0) return null;
          if (still) {
            const turn = (path.angle * 180) / Math.PI + (speed < 0 ? 180 : 0);
            return (
              <g key={path.key} transform={`translate(${rounded(path.middle.x)} ${rounded(path.middle.y)}) rotate(${Math.round(turn)})`} stroke-dasharray="none">
                <path d="M-4.5 -3.6L3.5 0L-4.5 3.6Z" fill="#ffe14d" stroke="#2b2200" stroke-width="0.9" stroke-linejoin="round" />
              </g>
            );
          }
          return (
            <g key={path.key} ref={keep(movers.current, path.key, (element) => ({ element, speed }))} stroke-dashoffset={Math.round((phases.current.get(path.key) ?? 0) * 100) / 100}>
              <path d={path.d} stroke="#2b2200" stroke-opacity="0.6" stroke-width="5" />
              <path d={path.d} stroke="#ffe14d" stroke-width="3.2" />
            </g>
          );
        })}
      </g>
      {extras}
      {holdCues(circuit, frame, running, pressedOnce.current).map((id) => {
        const part = partOf.get(id);
        if (part === undefined) return null;
        const ring = ringOf(part, context.spots.get(id), 4);
        return (
          <g key={`hold-${id}`} class="cs-hold-cue">
            <rect class="cs-cue-ring" x={ring.x} y={ring.y} width={ring.width} height={ring.height} rx={ring.r} />
            <text class="cs-cue-word" x={ring.x + ring.width / 2} y={ring.y - 4} text-anchor="middle">
              hold me
            </text>
          </g>
        );
      })}
      {(props.culprits ?? []).map((id) => {
        const part = partOf.get(id);
        if (part === undefined || id === props.ring) return null;
        const ring = ringOf(part, context.spots.get(id), 6);
        return <rect key={`culprit-${id}`} class="cs-culprit-ring" x={ring.x} y={ring.y} width={ring.width} height={ring.height} rx={ring.r} />;
      })}
      {props.ring !== undefined && props.ring !== null && partOf.has(props.ring)
        ? (() => {
            const ring = ringOf(partOf.get(props.ring) as Part, context.spots.get(props.ring), 6);
            return <rect key="read-ring" class="cs-read-ring" x={ring.x} y={ring.y} width={ring.width} height={ring.height} rx={ring.r} />;
          })()
        : null}
      <g ref={flashLayer} />
    </g>
  );
}
