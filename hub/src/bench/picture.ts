import type { LookFrame, Pen } from "../../wall-look-pen.js";
import { ease } from "../../wall-look-pen.js";
import type { Box } from "./marks.js";

type Shown = HTMLImageElement | HTMLVideoElement;
type Seams = { picture: () => HTMLImageElement; film: () => HTMLVideoElement; later: (run: () => void, ms: number) => unknown; unlater: (timer: unknown) => void };

const fadeSeconds = 0.6;
export const pictureWaitsMs: readonly number[] = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000];
const olderMs = 80;
export const goneMs = 2_000;
export const gettingWords = { picture: "Getting the picture…", film: "Getting the film…" };
export const cantWords = { picture: "The picture couldn’t be loaded. Trying again.", film: "The film couldn’t be loaded. Trying again." };

const seams: Seams = {
  picture: () => new Image(),
  film: () => document.createElement("video"),
  later: (run, ms) => setTimeout(run, ms),
  unlater: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
};
let on: string | null = null;
let shown: Shown | null = null;
let ready = false;
let failed = 0;
let share = 0;
let since: number | null = null;
let asked = false;
let drawer: Pen | null = null;
let next: unknown = null;
let going: unknown = null;

export function pictureSeams(parts: Partial<Seams>): void {
  Object.assign(seams, parts);
  leavePicture();
}

export function pictureId(draw: { thing: unknown; id: unknown; film?: unknown }): string | null {
  return draw.thing === "picture" && typeof draw.film === "boolean" && typeof draw.id === "string" ? (/^picture ([0-9a-f]{8})$/.exec(draw.id)?.[1] ?? null) : null;
}

function isFilm(one: Shown): one is HTMLVideoElement {
  return "pause" in one;
}

function drop(): void {
  seams.unlater(next);
  const was = shown;
  shown = next = since = null;
  ready = asked = false;
  share = 0;
  was?.removeAttribute("src");
  if (was !== null && isFilm(was)) {
    was.pause();
    was.load();
  }
}

export function leavePicture(): void {
  seams.unlater(going);
  drop();
  on = drawer = going = null;
  failed = 0;
}

export function pictureLeft(): void {
  if (on !== null) going ??= seams.later(leavePicture, goneMs);
}

export function pictureRests(): boolean {
  return !ready || share === 1;
}

function fetched(id: string, film: boolean): void {
  const one = film ? seams.film() : seams.picture();
  shown = one;
  one.addEventListener(film ? "loadeddata" : "load", () => {
    if (shown !== one) return;
    ready = true;
    failed = 0;
    drawer?.again();
  });
  one.addEventListener("error", () => {
    if (shown !== one) return;
    drop();
    next = seams.later(() => fetched(id, film), pictureWaitsMs[Math.min(failed, pictureWaitsMs.length - 1)] as number);
    failed += 1;
    drawer?.again();
  });
  if (isFilm(one)) Object.assign(one, { muted: true, loop: true, playsInline: true, preload: "auto" });
  one.src = `/api/renders/${id}/file`;
}

function rolling(film: HTMLVideoElement, still: boolean): void {
  if (still) return film.pause();
  if (film.paused) void film.play().catch(() => undefined);
  if (asked) return;
  asked = true;
  const turned = () => {
    if (shown !== film) return;
    if (drawer?.up() == null) return wait();
    asked = false;
    drawer.again();
  };
  const wait = () => ("requestVideoFrameCallback" in film ? film.requestVideoFrameCallback(turned) : seams.later(turned, olderMs));
  wait();
}

export function fitIn(wide: number, tall: number, [x, y, X, Y]: Box = [716, 196, 1808, 884]): Box {
  const by = Math.min((X - x) / wide, (Y - y) / tall) / 2;
  const [cx, cy] = [(x + X) / 2, (y + Y) / 2];
  return [cx - wide * by, cy - tall * by, cx + wide * by, cy + tall * by];
}

export function paintPicture(pen: Pen, f: LookFrame, id: string, film: boolean, a: number): void {
  if (f.page.guest) return leavePicture();
  const here = pen.up()?.draw === f.draw;
  if (here) {
    seams.unlater(going);
    going = null;
  }
  if (on !== id) {
    if (!here) return;
    leavePicture();
    on = id;
    fetched(id, film);
  }
  drawer = pen;
  if (shown === null || !ready) return pen.text((failed > 0 ? cantWords : gettingWords)[film ? "film" : "picture"], 1262, 540, 36, "soft", a, "center", 500, true);
  since ??= f.t;
  share = f.still || f.t < since ? 1 : Math.min(1, (f.t - since) / fadeSeconds);
  if (isFilm(shown)) rolling(shown, f.still);
  const [x, y, X, Y] = isFilm(shown) ? fitIn(shown.videoWidth, shown.videoHeight) : fitIn(shown.naturalWidth, shown.naturalHeight);
  const k = pen.k;
  k.save();
  k.globalAlpha = a * ease(share);
  k.beginPath();
  if ("roundRect" in k) k.roundRect(x, y, X - x, Y - y, 18);
  else (k as CanvasRenderingContext2D).rect(x, y, X - x, Y - y);
  k.clip();
  k.drawImage(shown, x, y, X - x, Y - y);
  k.restore();
}
