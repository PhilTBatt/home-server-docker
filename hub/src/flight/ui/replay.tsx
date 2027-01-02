import { useEffect, useRef, useState } from "preact/hooks";
import { PauseIcon, PlayIcon } from "../../circuits/ui/icons.js";
import type { Film } from "../film.js";
import { seconds } from "../words.js";

export type Clock = { at: number; playing: boolean; slow: boolean; whole: boolean };
export const startClock: Clock = { at: 0, playing: true, slow: true, whole: false };
const rest = 0.7;

export const spanOf = (films: readonly Film[]): { from: number; to: number } => ({ from: Math.min(0, ...films.map((film) => film.frames[0].seconds)), to: Math.max(0.1, ...films.map((film) => film.frames[film.frames.length - 1].seconds)) });

export function useClock(films: readonly Film[]): [Clock, (next: Partial<Clock>) => void] {
  const [clock, setClock] = useState<Clock>(startClock);
  const { from, to } = spanOf(films);
  useEffect(() => {
    if (!clock.playing || films.length === 0) return undefined;
    let last = performance.now();
    let asked = 0;
    const tick = (now: number) => {
      const passed = ((now - last) / 1000) * (clock.slow ? 0.25 : 1);
      last = now;
      setClock((was) => ({ ...was, at: was.at > to + rest * (was.slow ? 0.25 : 1) ? from : was.at + passed }));
      asked = requestAnimationFrame(tick);
    };
    asked = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(asked);
  }, [clock.playing, clock.slow, films.length, from, to]);
  return [clock, (next) => setClock((was) => ({ ...was, ...next }))];
}

export function frameAt(film: Film, at: number): number {
  let best = 0;
  film.frames.forEach((frame, n) => {
    if (frame.seconds <= at + 1e-3) best = n;
  });
  return best;
}

export function spaced(film: Film): number[] {
  const seen = film.frames.flatMap((frame, n) => (Number.isFinite(frame.x) ? [n] : []));
  const out: number[] = [];
  const far = Math.max(film.width, film.height) * 0.1;
  for (const n of seen) {
    const was = out.length === 0 ? null : film.frames[out[out.length - 1]];
    if (was === null || Math.hypot((film.frames[n].x - was.x) * film.width, (film.frames[n].y - was.y) * film.height) >= far) out.push(n);
  }
  return out;
}

function draw(pen: CanvasRenderingContext2D, film: Film, pictures: readonly ImageBitmap[], clock: Clock, colour: string): void {
  const { width, height } = film;
  const now = clock.whole ? film.frames.length - 1 : frameAt(film, clock.at);
  pen.drawImage(pictures[now], 0, 0, width, height);
  const big = Math.max(width, height);
  if (clock.whole) for (const n of spaced(film)) {
    const { x, y } = film.frames[n];
    pen.save();
    pen.beginPath();
    pen.arc(x * width, y * height, big * 0.055, 0, Math.PI * 2);
    pen.clip();
    pen.drawImage(pictures[n], 0, 0, width, height);
    pen.restore();
  }
  const seen = film.frames.slice(0, now + 1).filter((frame) => Number.isFinite(frame.x));
  if (seen.length === 0) return;
  pen.lineJoin = "round";
  pen.lineCap = "round";
  for (const [thick, line] of [[big * 0.012, "rgba(5, 8, 14, 0.6)"], [big * 0.006, colour]] as const) {
    pen.lineWidth = thick;
    pen.strokeStyle = line;
    pen.beginPath();
    seen.forEach((frame, n) => (n === 0 ? pen.moveTo(frame.x * width, frame.y * height) : pen.lineTo(frame.x * width, frame.y * height)));
    pen.stroke();
  }
  if (clock.whole || !Number.isFinite(film.frames[now].x)) return;
  const last = seen[seen.length - 1];
  pen.beginPath();
  pen.arc(last.x * width, last.y * height, big * 0.045, 0, Math.PI * 2);
  pen.stroke();
}

export function Replay({ film, clock, tone, label }: { film: Film; clock: Clock; tone: number; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pictures, setPictures] = useState<readonly ImageBitmap[]>([]);
  useEffect(() => {
    let live = true;
    let made: ImageBitmap[] = [];
    void Promise.all(film.frames.map((frame) => createImageBitmap(new Blob([frame.jpeg as Uint8Array<ArrayBuffer>], { type: "image/jpeg" })))).then(
      (all) => {
        made = all;
        if (live) setPictures(all);
        else for (const one of all) one.close();
      },
      () => undefined,
    );
    return () => {
      live = false;
      setPictures([]);
      for (const one of made) one.close();
    };
  }, [film]);
  useEffect(() => {
    const element = canvas.current;
    const pen = element?.getContext("2d") ?? null;
    if (element === null || pen === null || pictures.length !== film.frames.length) return;
    draw(pen, film, pictures, clock, getComputedStyle(element).color);
  }, [film, pictures, clock]);
  return <canvas ref={canvas} class={`fl-film fl-tone-${tone}`} width={film.width} height={film.height} role="img" aria-label={label}></canvas>;
}

export function Controls({ films, clock, onClock }: { films: readonly Film[]; clock: Clock; onClock: (next: Partial<Clock>) => void }) {
  const { from, to } = spanOf(films);
  return (
    <div class="fl-controls">
      <button type="button" class="cs-round" aria-label={clock.playing ? "Pause" : "Play"} onClick={() => onClock({ playing: !clock.playing, whole: false })}>
        {clock.playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <input type="range" aria-label="Move through the flight" aria-valuetext={seconds(clock.at)} min={from} max={to} step="0.005" value={Math.min(to, clock.at)} onInput={(event) => onClock({ at: event.currentTarget.valueAsNumber, playing: false, whole: false })} />
      <button type="button" class="fl-chip" aria-pressed={clock.slow} onClick={() => onClock({ slow: !clock.slow })}>
        Slow
      </button>
      <button type="button" class="fl-chip" aria-pressed={clock.whole} onClick={() => onClock({ whole: !clock.whole, playing: false })}>
        All at once
      </button>
    </div>
  );
}
