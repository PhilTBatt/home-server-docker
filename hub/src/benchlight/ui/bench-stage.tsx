import type { ComponentChildren, RefObject } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { cornersOf } from "../../benchcam/session.js";
import type { Spot } from "../../benchcam/flat.js";
import { spotOf } from "../../benchcam/lattice.js";
import { GridOverlay, StepOverlay, TapsOverlay } from "../../benchcam/ui/overlay.js";
import { edgeOf, fitAll, fitEdge, onPicture, outlineOf, toPicture, type Size } from "../../benchcam/view.js";
import { loupeSize, loupeSpot } from "../../circuits/geometry.js";
import type { FlowView } from "../camera-flow.js";

export type BenchStageProps = { view: FlowView; video: RefObject<HTMLVideoElement | null>; picture: Size; onTouch: (at: Spot) => void; children?: ComponentChildren };

export function BenchStage({ view, video, picture, onTouch, children }: BenchStageProps) {
  const box = useRef<HTMLDivElement>(null);
  const loupe = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [aim, setAim] = useState<Spot | null>(null);
  const names = cornersOf(view.board);
  const { found, step } = view;
  const on = step !== "start";
  const aiming = (step === "corners" && view.busy === null) || step === "tap";
  const close = found !== null && (step === "confirm" || step === "hole");
  const placed = close ? fitEdge(size, picture, edgeOf(outlineOf(found.board).map((unit) => spotOf(found.lens, unit.x, unit.y)))) : fitAll(size, picture);

  useLayoutEffect(() => {
    const element = box.current;
    if (element === null) return;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (aim === null) return;
    let live = true;
    const draw = () => {
      const canvas = loupe.current;
      const pen = canvas?.getContext("2d") ?? null;
      if (!live) return;
      if (pen !== null && canvas !== null && video.current !== null) {
        const at = toPicture(placed, aim);
        const span = loupeSize / (placed.k * 2.6);
        pen.fillStyle = "#080c13";
        pen.fillRect(0, 0, canvas.width, canvas.height);
        pen.drawImage(video.current, at.x - span / 2, at.y - span / 2, span, span, 0, 0, canvas.width, canvas.height);
      }
      requestAnimationFrame(draw);
    };
    draw();
    return () => {
      live = false;
    };
  }, [aim, placed.k, placed.x, placed.y]);

  useEffect(() => {
    if (!aiming) setAim(null);
  }, [aiming]);

  const spotAt = (event: PointerEvent): Spot => {
    const frame = (box.current as HTMLDivElement).getBoundingClientRect();
    return { x: event.clientX - frame.left, y: event.clientY - frame.top };
  };
  const touch = (at: Spot) => {
    const there = toPicture(placed, at);
    if (onPicture(there, picture)) onTouch(there);
  };
  const key = (event: KeyboardEvent) => {
    if (!aiming) return;
    const far = event.shiftKey ? 20 : 4;
    const moves: Record<string, Spot> = { ArrowLeft: { x: -far, y: 0 }, ArrowRight: { x: far, y: 0 }, ArrowUp: { x: 0, y: -far }, ArrowDown: { x: 0, y: far } };
    const move = moves[event.key];
    const from = aim ?? { x: size.width / 2, y: size.height / 2 };
    if (move !== undefined) {
      event.preventDefault();
      setAim({ x: Math.min(size.width, Math.max(0, from.x + move.x)), y: Math.min(size.height, Math.max(0, from.y + move.y)) });
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      touch(from);
    } else if (event.key === "Escape") setAim(null);
  };
  const spot = aim === null || !aiming ? null : loupeSpot(aim, size);
  const lit = view.lit === null ? null : { x: view.lit.x * placed.k + placed.x, y: view.lit.y * placed.k + placed.y };
  const hint = step === "corners" ? `Tap hole ${names[view.taps.length] ?? ""}` : "Tap where the light should go";

  return (
    <div
      ref={box}
      class={`bc-stage${aiming ? " bc-stage-aiming" : ""}`}
      role={aiming ? "application" : "group"}
      aria-label={aiming ? `The camera's picture. ${hint}, or move with the arrow keys and press Enter.` : "The camera's picture"}
      tabIndex={aiming ? 0 : -1}
      onKeyDown={key}
      onBlur={() => setAim(null)}
      onPointerDown={(event) => {
        if (!aiming || (event.target as Element).closest("button, input, a, label") !== null) return;
        event.preventDefault();
        (box.current as HTMLDivElement).setPointerCapture(event.pointerId);
        setAim(spotAt(event));
      }}
      onPointerMove={(event) => {
        if (aim !== null && event.buttons > 0) setAim(spotAt(event));
      }}
      onPointerUp={() => {
        if (aim === null) return;
        if (aiming) touch(aim);
        setAim(null);
      }}
      onPointerCancel={() => setAim(null)}
    >
      <video ref={video} class="bc-video" muted playsinline hidden={!on} style={{ width: `${picture.width}px`, height: `${picture.height}px`, transform: `translate(${placed.x}px, ${placed.y}px) scale(${placed.k})` }}></video>
      {on && size.width > 0 ? (
        step === "corners" ? (
          <TapsOverlay taps={view.taps} names={names} placed={placed} stage={size} />
        ) : step === "confirm" && found !== null ? (
          <GridOverlay found={found} placed={placed} stage={size} />
        ) : step === "hole" && found !== null && view.hole !== null ? (
          <StepOverlay found={found} mark={{ holes: [view.hole], wire: null, part: null }} placed={placed} stage={size} faint={false} />
        ) : lit !== null ? (
          <svg class="bc-overlay" width={size.width} height={size.height} viewBox={`0 0 ${size.width} ${size.height}`} aria-hidden="true">
            <circle cx={lit.x} cy={lit.y} r="16" fill="none" stroke="#080c13" stroke-width="5" />
            <circle cx={lit.x} cy={lit.y} r="16" fill="none" stroke="#f5d547" stroke-width="2.6" />
          </svg>
        ) : null
      ) : null}
      {children}
      {spot !== null ? (
        <div class="bc-loupe" style={{ transform: `translate(${spot.x - loupeSize / 2}px, ${spot.y - loupeSize / 2}px)` }}>
          <canvas ref={loupe} class="bc-loupe-picture" width={loupeSize * 2} height={loupeSize * 2}></canvas>
          <span class="bc-loupe-cross"></span>
          {step === "corners" ? <span class="bc-loupe-name">{names[view.taps.length]}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
