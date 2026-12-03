import type { JarvisDesk } from "../wall/jarvis.js";
import type { Canvas } from "./store.js";

export function privateShowing(canvas: Canvas, at: number): boolean {
  const showing = canvas.showing(at);
  return showing !== null && canvas.find(showing.from, showing.id, at)?.card.private === true;
}

export function guestDesk(desk: JarvisDesk, canvas: Canvas | undefined, guest: () => boolean): JarvisDesk {
  if (canvas === undefined) return desk;
  return { ...desk, hides: (id, at) => id === "canvas" && guest() && privateShowing(canvas, at) };
}
