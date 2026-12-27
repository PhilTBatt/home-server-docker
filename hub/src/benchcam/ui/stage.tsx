import type { ComponentChildren, RefObject } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { loupeSize, loupeSpot } from "../../circuits/geometry.js";
import type { Found } from "../board-find.js";
import type { Spot } from "../flat.js";
import { spotOf } from "../lattice.js";
import { cornersOf, onBoard, screenOf, type Session } from "../session.js";
import { edgeOf, fitAll, fitEdge, holeMargin, onPicture, outlineOf, settled, toPicture, type Placed, type Size } from "../view.js";
import { GridOverlay, StepOverlay, TapsOverlay } from "./overlay.js";

export type StageProps = { session: Session; video: RefObject<HTMLVideoElement | null>; picture: Size; onTouch: (at: Spot) => void; children?: ComponentChildren };

const nudge = 4;
const bigNudge = 20;

export function Stage({ session, video, picture, onTouch, children }: StageProps) {
  const box = useRef<HTMLDivElement>(null);
  const loupe = useRef<HTMLCanvasElement>(null);
  const placedNow = useRef<Placed | null>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [aim, setAim] = useState<Spot | null>(null);
  const screen = screenOf(session);
  const running = session.phase === "running";
  const names = cornersOf(session.board);
  const found = running && onBoard(session) ? session.found : null;

  useLayoutEffect(() => {
    const element = box.current;
    if (element === null) return;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    if (typeof ResizeObserver !== "function") return;
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);

  const close = screen === "step" && session.agreed && found !== null;
  const edge = (margin?: number) => edgeOf(outlineOf((found as Found).board, margin).map((unit) => spotOf((found as Found).lens, unit.x, unit.y)));
  const wanted = close ? fitEdge(size, picture, edge()) : fitAll(size, picture);
  const placed = close ? settled(placedNow.current, wanted, size, edge(holeMargin)) : wanted;
  placedNow.current = placed;

  useEffect(() => {
    if (aim === null) return;
    let live = true;
    const draw = () => {
      if (!live) return;
      const canvas = loupe.current;
      const pen = canvas?.getContext("2d") ?? null;
      if (pen !== null && canvas !== null && video.current !== null) {
        const at = toPicture(placed, aim);
        const zoom = placed.k * 2.6;
        pen.fillStyle = "#080c13";
        pen.fillRect(0, 0, canvas.width, canvas.height);
        const span = loupeSize / zoom;
        pen.drawImage(video.current, at.x - span / 2, at.y - span / 2, span, span, 0, 0, canvas.width, canvas.height);
      }
      requestAnimationFrame(draw);
    };
    draw();
    return () => {
      live = false;
    };
  }, [aim, placed.k, placed.x, placed.y]);

  const spotAt = (event: PointerEvent): Spot => {
    const frame = (box.current as HTMLDivElement).getBoundingClientRect();
    return { x: event.clientX - frame.left, y: event.clientY - frame.top };
  };
  const touch = (at: Spot) => {
    const on = toPicture(placed, at);
    if (onPicture(on, picture)) onTouch(on);
  };
  const aiming = running && screen === "taps";
  const key = (event: KeyboardEvent) => {
    if (!aiming) return;
    const far = event.shiftKey ? bigNudge : nudge;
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
  const spot = aim === null ? null : loupeSpot(aim, size);

  return (
    <div
      ref={box}
      class={`bc-stage${aiming ? " bc-stage-aiming" : ""}`}
      role={aiming ? "application" : "group"}
      aria-label={aiming ? `The camera's picture. Tap hole ${names[session.taps.length] ?? ""}, or move with the arrow keys and press Enter.` : "The camera's picture"}
      tabIndex={aiming ? 0 : -1}
      onKeyDown={key}
      onBlur={() => setAim(null)}
      onPointerDown={(event) => {
        if (!running || (event.target as Element).closest("button, input, select, a") !== null) return;
        const at = spotAt(event);
        if (!aiming) return touch(at);
        event.preventDefault();
        (box.current as HTMLDivElement).setPointerCapture(event.pointerId);
        setAim(at);
      }}
      onPointerMove={(event) => {
        if (aim !== null && event.buttons > 0) setAim(spotAt(event));
      }}
      onPointerUp={() => {
        if (aim === null || !aiming) return;
        touch(aim);
        setAim(null);
      }}
      onPointerCancel={() => setAim(null)}
    >
      <video ref={video} class="bc-video" muted playsinline hidden={!running} style={{ width: `${picture.width}px`, height: `${picture.height}px`, transform: `translate(${placed.x}px, ${placed.y}px) scale(${placed.k})` }}></video>
      {running && size.width > 0 ? (
        screen === "taps" || screen === "fitting" ? (
          <TapsOverlay taps={session.taps} names={names} placed={placed} stage={size} />
        ) : screen === "confirm" && found !== null ? (
          <GridOverlay found={found} placed={placed} stage={size} />
        ) : found !== null && session.agreed && session.step?.mark !== null && session.step?.mark !== undefined ? (
          <StepOverlay found={found} mark={session.step.mark} placed={placed} stage={size} faint={session.camera === "lost"} />
        ) : null
      ) : null}
      {children}
      {spot !== null && aim !== null ? (
        <div class="bc-loupe" style={{ transform: `translate(${spot.x - loupeSize / 2}px, ${spot.y - loupeSize / 2}px)` }}>
          <canvas ref={loupe} class="bc-loupe-picture" width={loupeSize * 2} height={loupeSize * 2}></canvas>
          <span class="bc-loupe-cross"></span>
          <span class="bc-loupe-name">{names[session.taps.length]}</span>
        </div>
      ) : null}
    </div>
  );
}
