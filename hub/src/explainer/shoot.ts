import { qualities, type Quality } from "./draw.js";
import type { Film } from "./film.js";
import { paintCaption } from "./overlay.js";
import { noOrbit, type Screen } from "./screen.js";
import { saveVideo, type Saved } from "./save-video.js";

export const video = { width: 1920, height: 1080, fps: 30, strip: 0.126 };
export type Filming = { film: Film; screen: Screen; words: boolean; progress(done: number, all: number): void; stop: AbortSignal; quality?: Quality; size?: { width: number; height: number; fps: number } };

export const pictureTall = (height: number, words: boolean): number => (words ? Math.round((height * (1 - video.strip)) / 2) * 2 : height);
export const framesIn = (film: Film, fps: number): number => Math.max(1, Math.round(film.total * fps));

export function frameOf(filming: Pick<Filming, "film" | "screen" | "words">, page: HTMLCanvasElement, over: HTMLCanvasElement, drawn: HTMLCanvasElement, t: number, quality: Quality, fps = video.fps): void {
  const ctx = page.getContext("2d") as CanvasRenderingContext2D;
  const tall = pictureTall(page.height, filming.words);
  filming.screen.size(page.width, tall, 1);
  const state = filming.screen.draw(t, noOrbit, quality, 1, 0.5 / fps, true);
  if (filming.screen.lost()) throw new Error("The drawing stopped, because the device needed the memory.");
  ctx.drawImage(drawn, 0, 0, page.width, tall);
  ctx.drawImage(over, 0, 0, page.width, tall);
  if (tall < page.height) paintCaption(ctx, state?.line?.text ?? null, { x: 0, y: tall, w: page.width, h: page.height - tall });
}

export async function shoot(filming: Filming, drawn: HTMLCanvasElement, over: HTMLCanvasElement): Promise<Saved | { problem: string }> {
  const { film, stop, progress } = filming;
  const { width, height, fps } = filming.size ?? video;
  const page = document.createElement("canvas");
  page.width = width;
  page.height = height;
  return saveVideo({
    width,
    height,
    fps,
    frames: framesIn(film, fps),
    sound: null,
    draw: (frame) => {
      frameOf(filming, page, over, drawn, (frame + 0.5) / fps, filming.quality ?? qualities.film, fps);
      return page;
    },
    progress,
    stop,
  });
}
