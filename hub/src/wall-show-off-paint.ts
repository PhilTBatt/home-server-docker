import { countMs, type Galaxy } from "../wall-show-off.js";

const counted = new WeakMap<HTMLElement, { to: number; shown: number; frame: number }>();
const painted = new WeakSet<HTMLCanvasElement>();

export function stillNow(): boolean {
  return document.body.classList.contains("low-power") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function shownAt(from: number, to: number, part: number): number {
  return part >= 1 ? to : Math.round(from + (to - from) * (1 - (1 - part) ** 3));
}

export function countTo(element: HTMLElement | null, to: number): void {
  if (element === null) return;
  const was = counted.get(element);
  if (was?.to === to) return;
  if (was !== undefined) cancelAnimationFrame(was.frame);
  const from = was?.shown ?? 0;
  const say = (value: number) => {
    element.textContent = value.toLocaleString("en-GB");
  };
  const state = { to, shown: to, frame: 0 };
  counted.set(element, state);
  if (stillNow()) return say(to);
  state.shown = from;
  say(from);
  let started: number | null = null;
  const step = (at: number) => {
    started ??= at;
    const part = (at - started) / countMs;
    state.shown = shownAt(from, to, part);
    say(state.shown);
    if (part < 1 && element.isConnected) state.frame = requestAnimationFrame(step);
    else say(to);
  };
  state.frame = requestAnimationFrame(step);
}

export function paintOnce(canvas: HTMLCanvasElement | null, paint: (canvas: HTMLCanvasElement) => void): void {
  if (canvas === null || painted.has(canvas)) return;
  painted.add(canvas);
  paint(canvas);
}

export function paintGalaxy(canvas: HTMLCanvasElement, galaxy: Galaxy): void {
  const pen = canvas.getContext("2d");
  if (pen === null) return;
  const middle = galaxy.size / 2;
  const glow = (x: number, y: number, r: number, stops: [number, string][]) => {
    const shade = pen.createRadialGradient(x, y, 0, x, y, r);
    for (const [at, colour] of stops) shade.addColorStop(at, colour);
    pen.fillStyle = shade;
    pen.beginPath();
    pen.arc(x, y, r, 0, Math.PI * 2);
    pen.fill();
  };
  pen.clearRect(0, 0, galaxy.size, galaxy.size);
  pen.globalCompositeOperation = "lighter";
  for (const one of galaxy.haze) glow(one.x, one.y, one.r, [[0, `${one.tone}26`], [0.5, `${one.tone}10`], [1, `${one.tone}00`]]);
  glow(middle, middle, 190, [[0, "#fffaf0ff"], [0.12, "#fff3d6f0"], [0.3, "#ffc87488"], [0.6, "#ff9f5a2a"], [1, "#ff9f5a00"]]);
  for (const star of galaxy.stars) {
    if (star.bright) glow(star.x, star.y, star.r * 4, [[0, `${star.tone}cc`], [1, `${star.tone}00`]]);
    pen.globalAlpha = star.alpha;
    pen.fillStyle = star.bright ? "#ffffff" : star.tone;
    pen.beginPath();
    pen.arc(star.x, star.y, star.r, 0, Math.PI * 2);
    pen.fill();
    pen.globalAlpha = 1;
  }
}
