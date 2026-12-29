import { useEffect, useRef, useState } from "preact/hooks";
import { catalogue, picoPins, stripOf, type Circuit } from "../model.js";
import { axisWords, baseWords, clampWindow, exponentialFit, historyOf, moveCursor, nearestCursor, niceScale, panWindow, sampleAfterIn, signedVoltsWords, spanWords, tapCursors, timeBases, windowOf, zoomWindow, type Cursors, type Span, type TauFit } from "../scope.js";
import { voltsWords } from "../units.js";
import { CloseIcon, DownIcon, MinusIcon, PlusIcon, UpIcon } from "./icons.js";
import type { Probe, RunController, RunSnapshot } from "./run-controller.js";

export const probeHues = ["#5fd4f4", "#ffb02e"] as const;
const names = ["A", "B"] as const;
const cursorNames = ["1", "2"] as const;
const legSigns: Readonly<Record<string, string>> = { p: "+", a: "+", n: "−", k: "−" };

export const scopeLayout = { left: 44, right: 4, top: 20, foot: 16, grab: 24, slop: 8 } as const;

export function probeWords(circuit: Circuit, probe: Probe | null): string {
  if (probe === null) return "tap a point";
  if (probe.what === "part") {
    const part = circuit.parts.find((one) => one.id === probe.part);
    return part === undefined ? "gone" : `across ${part.id}`;
  }
  const pico = circuit.parts.find((part) => part.kind === "pico");
  const pin = pico === undefined ? -1 : pico.at.findIndex((hole) => stripOf(hole) === probe.strip);
  if (pin >= 0) return picoPins[pin]?.name ?? probe.hole;
  if (probe.strip === "tp" || probe.strip === "bp") return "+\u00a0rail";
  if (probe.strip === "tn" || probe.strip === "bn") return "−\u00a0rail";
  const legs = circuit.parts.flatMap((part) => (part.kind === "pico" ? [] : part.at.map((hole, index) => ({ part, hole, leg: catalogue[part.kind].legs[index] ?? "" }))));
  const leg = legs.find((one) => one.hole === probe.hole) ?? legs.find((one) => stripOf(one.hole) === probe.strip);
  if (leg === undefined) return probe.hole;
  const sign = legSigns[leg.leg];
  return catalogue[leg.part.kind].legs.length === 2 && sign !== undefined ? `${leg.part.id}\u00a0${sign}` : leg.part.id;
}

export function acrossWords(seconds: number): string {
  const base = timeBases.find((one) => Math.abs(one - seconds) < one * 1e-6);
  return base === undefined ? spanWords(seconds) : baseWords(base);
}

type Gesture = { kind: "tap" | "pan" | "cursor" | "pinch"; startX: number; startY: number; window: Span; cursor: 0 | 1 | null; spread: number; anchor: number };

export function ScopePanel({ controller, snap, circuit, onClose }: { controller: RunController; snap: RunSnapshot; circuit: Circuit; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [folded, setFolded] = useState(false);
  const [cursors, setCursors] = useState<Cursors>([null, null]);
  const [look, setLook] = useState<Span | null>(null);
  const frozen = !snap.running;
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<Gesture | null>(null);
  const waiting = useRef(0);
  const channels = ([0, 1] as const).filter((channel) => snap.probes[channel] !== null && snap.probes[channel] !== undefined);
  const lead = channels[0];

  const shown = (): Span => {
    const trace = controller.trace;
    const follow = windowOf(trace.latest()?.time ?? 0, snap.base);
    return frozen && look !== null ? clampWindow(look, historyOf(trace)) : follow;
  };
  const fitOf = (): TauFit | null => {
    const [one, two] = cursors;
    if (!frozen || one === null || two === null || lead === undefined) return null;
    return exponentialFit((time) => controller.trace.read(time, lead), one, two, sampleAfterIn(controller.trace));
  };
  const state = useRef({ snap, cursors, folded, shown, fit: null as TauFit | null });
  state.current = { snap, cursors, folded, shown, fit: fitOf() };

  const draw = () => {
    waiting.current = 0;
    const element = canvas.current;
    if (element === null || state.current.folded) return;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const width = element.clientWidth;
    const height = element.clientHeight;
    if (width === 0 || height === 0) return;
    if (element.width !== Math.round(width * ratio) || element.height !== Math.round(height * ratio)) {
      element.width = Math.round(width * ratio);
      element.height = Math.round(height * ratio);
    }
    const context = element.getContext("2d");
    if (context === null) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const trace = controller.trace;
    const now = state.current.snap;
    const view = state.current.shown();
    const range = trace.range(view.from, view.to);
    const scale = niceScale(range?.low ?? 0, range?.high ?? 5);
    const { left, top, right } = scopeLayout;
    const bottom = height - scopeLayout.foot;
    const plot = width - left - right;
    const x = (time: number) => left + ((time - view.from) / (view.to - view.from)) * plot;
    const y = (volts: number) => bottom - ((volts - scale.low) / (scale.high - scale.low)) * (bottom - top);
    context.font = "11px system-ui, sans-serif";
    context.textBaseline = "middle";
    context.lineWidth = 1;
    for (let volts = scale.low; volts <= scale.high + scale.step / 2; volts += scale.step) {
      context.strokeStyle = Math.abs(volts) < scale.step / 1000 ? "rgba(169,184,202,0.55)" : "rgba(169,184,202,0.18)";
      context.beginPath();
      context.moveTo(left, Math.round(y(volts)) + 0.5);
      context.lineTo(width - right, Math.round(y(volts)) + 0.5);
      context.stroke();
      context.fillStyle = "#a9b8ca";
      context.textAlign = "right";
      context.fillText(axisWords(volts, scale.step), left - 5, y(volts));
    }
    context.textBaseline = "alphabetic";
    const parts = Math.max(2, Math.min(5, Math.floor(plot / 95)));
    for (let part = 0; part <= parts; part += 1) {
      const time = view.from + ((view.to - view.from) * part) / parts;
      context.strokeStyle = "rgba(169,184,202,0.12)";
      context.beginPath();
      context.moveTo(Math.round(x(time)) + 0.5, top);
      context.lineTo(Math.round(x(time)) + 0.5, bottom);
      context.stroke();
      context.fillStyle = "#8394a8";
      context.textAlign = part === 0 ? "left" : part === parts ? "right" : "center";
      context.fillText(spanWords(time), x(time), height - 3);
    }
    const history = historyOf(trace);
    if (history !== null && history.to - history.from > view.to - view.from + 1e-9) {
      const whole = history.to - history.from;
      const barFrom = left + ((view.from - history.from) / whole) * plot;
      const barTo = left + ((view.to - history.from) / whole) * plot;
      context.fillStyle = "rgba(169,184,202,0.14)";
      context.fillRect(left, 2, plot, 3);
      context.fillStyle = "rgba(228,236,245,0.6)";
      context.fillRect(Math.max(left, barFrom), 2, Math.max(3, Math.min(barTo, width - right) - Math.max(left, barFrom)), 3);
    }
    context.save();
    context.beginPath();
    context.rect(left, 0, plot, height);
    context.clip();
    const first = Math.max(0, trace.firstIn(view.from) - 1);
    const end = Math.min(trace.size(), trace.firstIn(view.to) + 1);
    const thin = end - first > plot * 2;
    for (const channel of [0, 1] as const) {
      if (now.probes[channel] === null || now.probes[channel] === undefined) continue;
      context.strokeStyle = probeHues[channel];
      context.lineWidth = 1.8;
      context.lineJoin = "round";
      context.beginPath();
      let started = false;
      if (thin) {
        let column = Number.NaN;
        let low = 0;
        let high = 0;
        const flush = () => {
          if (Number.isNaN(column)) return;
          if (started) context.lineTo(column + 0.5, y(low));
          else context.moveTo(column + 0.5, y(low));
          context.lineTo(column + 0.5, y(high));
          started = true;
        };
        for (let index = first; index < end; index += 1) {
          const value = trace.valueAt(index, channel);
          if (value === null) continue;
          const px = Math.floor(x(trace.timeAt(index)));
          if (px !== column) {
            flush();
            column = px;
            low = value;
            high = value;
          } else {
            low = Math.min(low, value);
            high = Math.max(high, value);
          }
        }
        flush();
      } else {
        for (let index = first; index < end; index += 1) {
          const value = trace.valueAt(index, channel);
          if (value === null) continue;
          const px = x(trace.timeAt(index));
          if (started) context.lineTo(px, y(value));
          else context.moveTo(px, y(value));
          started = true;
        }
      }
      context.stroke();
    }
    const fit = state.current.fit;
    if (fit !== null) {
      context.strokeStyle = "rgba(94,227,176,0.7)";
      context.setLineDash([2, 3]);
      context.beginPath();
      context.moveTo(x(fit.start), Math.round(y(fit.atVolts)) + 0.5);
      context.lineTo(x(fit.at), Math.round(y(fit.atVolts)) + 0.5);
      context.stroke();
      context.setLineDash([]);
      context.fillStyle = "#5ee3b0";
      context.beginPath();
      context.arc(x(fit.at), y(fit.atVolts), 4, 0, Math.PI * 2);
      context.fill();
      context.textAlign = x(fit.at) > left + plot - 40 ? "right" : "left";
      context.fillText("63%", x(fit.at) + (x(fit.at) > left + plot - 40 ? -7 : 7), y(fit.atVolts) + (fit.settle > fit.startVolts ? 14 : -6));
    }
    context.restore();
    state.current.cursors.forEach((time, index) => {
      if (time === null || time < view.from || time > view.to) return;
      const at = Math.round(x(time)) + 0.5;
      context.strokeStyle = "#e4ecf5";
      context.lineWidth = 1;
      context.setLineDash([4, 3]);
      context.beginPath();
      context.moveTo(at, top);
      context.lineTo(at, bottom);
      context.stroke();
      context.setLineDash([]);
      context.fillStyle = "#e4ecf5";
      context.beginPath();
      context.roundRect(at - 10, 5, 20, 15, 4);
      context.fill();
      context.fillStyle = "#0b0d10";
      context.textAlign = "center";
      context.font = "bold 11px system-ui, sans-serif";
      context.fillText(cursorNames[index] as string, at, 16.5);
      context.font = "11px system-ui, sans-serif";
    });
  };
  const ask = () => {
    if (waiting.current === 0) waiting.current = requestAnimationFrame(draw);
  };

  useEffect(() => {
    const off = controller.onTrace(ask);
    const element = canvas.current;
    const watcher = element !== null && typeof ResizeObserver === "function" ? new ResizeObserver(ask) : null;
    if (element !== null) watcher?.observe(element);
    return () => {
      off();
      watcher?.disconnect();
      if (waiting.current !== 0) cancelAnimationFrame(waiting.current);
      waiting.current = 0;
    };
  }, [controller, folded]);
  useEffect(ask, [cursors, folded, snap.base, snap.probes, frozen, look]);
  useEffect(() => {
    if (!frozen) {
      setCursors([null, null]);
      setLook(null);
    }
  }, [frozen]);

  const box = () => (canvas.current as HTMLCanvasElement).getBoundingClientRect();
  const plotWidth = () => Math.max(1, box().width - scopeLayout.left - scopeLayout.right);
  const timeAtX = (clientX: number, window: Span): number => {
    const share = Math.min(1, Math.max(0, (clientX - box().left - scopeLayout.left) / plotWidth()));
    return window.from + share * (window.to - window.from);
  };
  const usable = () => frozen && controller.trace.size() > 0;
  const startPinch = () => {
    const points = [...fingers.current.values()];
    const a = points[0] as { x: number; y: number };
    const b = points[1] as { x: number; y: number };
    const window = shown();
    gesture.current = { kind: "pinch", startX: (a.x + b.x) / 2, startY: (a.y + b.y) / 2, window, cursor: null, spread: Math.max(12, Math.abs(a.x - b.x)), anchor: timeAtX((a.x + b.x) / 2, window) };
  };
  const down = (event: PointerEvent) => {
    if (!usable()) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.current.size >= 2) return startPinch();
    const window = shown();
    const reach = (scopeLayout.grab / plotWidth()) * (window.to - window.from);
    const grabbed = nearestCursor(cursors, timeAtX(event.clientX, window), reach);
    gesture.current = { kind: grabbed === null ? "tap" : "cursor", startX: event.clientX, startY: event.clientY, window, cursor: grabbed, spread: 0, anchor: 0 };
  };
  const move = (event: PointerEvent) => {
    if (!fingers.current.has(event.pointerId)) return;
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const now = gesture.current;
    if (now === null) return;
    const history = historyOf(controller.trace);
    if (now.kind === "pinch") {
      const points = [...fingers.current.values()];
      if (points.length < 2) return;
      const a = points[0] as { x: number; y: number };
      const b = points[1] as { x: number; y: number };
      const spread = Math.max(12, Math.abs(a.x - b.x));
      const zoomed = zoomWindow(now.window, now.spread / spread, now.anchor, history);
      const middle = (a.x + b.x) / 2;
      const slide = ((now.startX - middle) / plotWidth()) * (zoomed.to - zoomed.from);
      setLook(panWindow(zoomed, slide, history));
      return;
    }
    if (now.kind === "cursor" && now.cursor !== null) {
      const index = now.cursor;
      setCursors((before) => moveCursor(before, index, timeAtX(event.clientX, now.window)));
      return;
    }
    if (now.kind === "tap" && Math.abs(event.clientX - now.startX) < scopeLayout.slop) return;
    now.kind = "pan";
    const slide = ((now.startX - event.clientX) / plotWidth()) * (now.window.to - now.window.from);
    setLook(panWindow(now.window, slide, history));
  };
  const up = (event: PointerEvent) => {
    if (!fingers.current.delete(event.pointerId)) return;
    const now = gesture.current;
    if (fingers.current.size > 0) {
      if (now?.kind === "pinch") gesture.current = null;
      return;
    }
    gesture.current = null;
    if (now !== null && now.kind === "tap" && event.type === "pointerup") {
      const time = timeAtX(event.clientX, now.window);
      setCursors((before) => tapCursors(before, time));
    }
  };

  const zoomBy = (factor: number) => {
    const window = shown();
    setLook(zoomWindow(window, factor, (window.from + window.to) / 2, historyOf(controller.trace)));
  };
  const latest = controller.trace.latest();
  const baseAt = timeBases.indexOf(snap.base);
  const view = shown();
  const width = view.to - view.from;
  const read = (time: number, channel: 0 | 1) => controller.trace.read(time, channel);
  const lines: { text: string; tone?: string }[] = [];
  const [one, two] = cursors;
  if (frozen && controller.trace.size() > 0) {
    cursors.forEach((time, index) => {
      if (time === null) return;
      const values = channels.map((channel) => `${names[channel]} ${voltsWords(read(time, channel) ?? 0)}`);
      lines.push({ text: `${cursorNames[index]}: ${spanWords(time)} · ${values.join(" · ")}` });
    });
    if (one !== null && two !== null) {
      const changes = channels.map((channel) => `ΔV${channels.length > 1 ? ` ${names[channel]}` : ""} ${signedVoltsWords((read(two, channel) ?? 0) - (read(one, channel) ?? 0), voltsWords)}`);
      lines.push({ text: `Δt ${spanWords(Math.abs(two - one))}${changes.length > 0 ? ` · ${changes.join(" · ")}` : ""}`, tone: "cs-scope-delta" });
      const fit = state.current.fit;
      if (fit !== null) lines.push({ text: `τ ≈ ${spanWords(fit.tau)} (63% point)`, tone: "cs-scope-tau" });
    } else if (one !== null) lines.push({ text: "Tap again for cursor 2, or drag cursor 1 by its tab.", tone: "cs-scope-hint" });
    else lines.push({ text: "Paused: drag to scroll back, pinch to zoom, tap to put cursor 1.", tone: "cs-scope-hint" });
  }
  return (
    <section class={`cs-scope${folded ? " cs-scope-folded" : ""}`} aria-label="Scope">
      <header class="cs-scope-top">
        {([0, 1] as const).map((channel) => {
          const probe = snap.probes[channel] ?? null;
          const value = latest === null ? null : channel === 0 ? latest.a : latest.b;
          return (
            <button type="button" class={`cs-probe cs-probe-${names[channel].toLowerCase()}`} aria-label={probe === null ? `Probe ${names[channel]}: tap a point on the board` : `Probe ${names[channel]}, ${probeWords(circuit, probe)}. Tap to take it off`} disabled={probe === null} onClick={() => controller.setProbe(channel, null)}>
              <b>{names[channel]}</b>
              <span class="cs-probe-where">{probeWords(circuit, probe)}</span>
              {probe !== null && value !== null ? <strong>{voltsWords(value)}</strong> : null}
            </button>
          );
        })}
        <button type="button" class="cs-round" aria-label={folded ? "Show the trace" : "Fold the trace away"} aria-expanded={folded ? "false" : "true"} onClick={() => setFolded(!folded)}>
          {folded ? <UpIcon /> : <DownIcon />}
        </button>
        <button type="button" class="cs-round" aria-label="Close the scope" onClick={onClose}>
          <CloseIcon />
        </button>
      </header>
      {folded ? null : (
        <div class="cs-scope-body">
          <canvas ref={canvas} class="cs-scope-canvas" role="img" aria-label={frozen ? "Volts against time. Drag to scroll, pinch to zoom, tap to place a cursor" : "Volts against time"} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
          <div class="cs-scope-foot">
            <div class="cs-scope-base" role="group" aria-label="Time across the screen">
              <button type="button" class="cs-round" aria-label="Less time across the screen" disabled={frozen ? width <= (timeBases[0] as number) + 1e-9 : baseAt <= 0} onClick={() => (frozen ? zoomBy(0.5) : controller.setBase(timeBases[baseAt - 1] as number))}>
                <MinusIcon />
              </button>
              <span>{frozen && look !== null ? acrossWords(width) : baseWords(snap.base)} across</span>
              <button type="button" class="cs-round" aria-label="More time across the screen" disabled={frozen ? width >= (timeBases[timeBases.length - 1] as number) - 1e-9 : baseAt >= timeBases.length - 1} onClick={() => (frozen ? zoomBy(2) : controller.setBase(timeBases[baseAt + 1] as number))}>
                <PlusIcon />
              </button>
            </div>
            {frozen && (one !== null || two !== null) ? (
              <button type="button" class="cs-pill cs-scope-clear" onClick={() => setCursors([null, null])}>
                Clear cursors
              </button>
            ) : null}
          </div>
          <p class="cs-scope-read" aria-live={frozen ? "polite" : "off"} hidden={lines.length === 0}>
            {lines.map((line) => (
              <span class={line.tone}>{line.text}</span>
            ))}
          </p>
        </div>
      )}
    </section>
  );
}
