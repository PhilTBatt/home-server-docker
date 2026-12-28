import { createDrawer, qualities, type Drawer, type Quality } from "./draw.js";
import type { Film, State } from "./film.js";
import { createOverlay, type Overlay, type Room } from "./overlay.js";
import type { Pose } from "./lens.js";
import type { Loaded } from "./draw.js";

export type Orbit = { yaw: number; pitch: number; zoom: number };
export type Step = { scale: number; quality: Quality };
export const noOrbit: Orbit = { yaw: 0, pitch: 0, zoom: 1 };
export const steps: readonly Step[] = [
  { scale: 0.45, quality: { ...qualities.light, shadows: 512, edges: 0 } },
  { scale: 0.6, quality: { ...qualities.light, edges: 0 } },
  { scale: 0.75, quality: qualities.light },
  { scale: 1, quality: qualities.light },
  { scale: 1, quality: qualities.full },
];
export const slowMs = 24;
export const quickMs = 17.6;

export function pacer(start: number) {
  let at = Math.max(0, Math.min(steps.length - 1, start));
  let ceiling = steps.length - 1;
  let held: number[] = [];
  let good = 0;
  return {
    step: () => at,
    note(ms: number): boolean {
      if (ms > 400) return false;
      held.push(ms);
      if (held.length < 24) return false;
      const middle = [...held].sort((a, b) => a - b)[12] as number;
      held = [];
      if (middle > slowMs && at > 0) {
        ceiling = at - 1;
        at -= middle > slowMs * 2 && at > 1 ? 2 : 1;
        good = 0;
        return true;
      }
      good = middle <= quickMs ? good + 1 : 0;
      if (good >= 6 && at < ceiling) {
        at += 1;
        good = 0;
        return true;
      }
      return false;
    },
  };
}

export const turned = (pose: Pose, orbit: Orbit): Pose => ({ ...pose, yaw: pose.yaw + orbit.yaw, pitch: Math.max(-8, Math.min(89, pose.pitch + orbit.pitch)), dist: pose.dist * orbit.zoom });
export const lookingRound = (orbit: Orbit): number => Math.min(1, Math.max(Math.abs(orbit.yaw), Math.abs(orbit.pitch), Math.abs(Math.log(orbit.zoom)) * 60) / 8);
export const fontOf = (width: number, height: number, ratio: number): number => Math.max(12.5 * ratio, height * (width > height * 1.15 ? 0.03 : 0.028));

export type Screen = NonNullable<ReturnType<typeof createScreen>>;
type Make = (canvas: HTMLCanvasElement) => Drawer | null;

export function createScreen(canvas: HTMLCanvasElement, over: HTMLCanvasElement, make: Make = (target) => createDrawer(target)) {
  const drawer = make(canvas);
  const ctx = over.getContext("2d");
  if (drawer === null || ctx === null) {
    drawer?.dispose();
    return null;
  }
  let film: Film | null = null;
  let overlay: Overlay | null = null;
  let size = { width: 2, height: 2, ratio: 1 };

  const stateAt = (t: number, orbit: Orbit): State => {
    const state = (film as Film).at(t, { aspect: size.width / size.height });
    return orbit === noOrbit ? state : { ...state, pose: turned(state.pose, orbit) };
  };

  return {
    drawer,
    load(next: Film, loaded: Loaded) {
      film = next;
      overlay = createOverlay(next);
      drawer.load(loaded);
    },
    size(width: number, height: number, ratio: number) {
      size = { width: Math.max(2, width), height: Math.max(2, height), ratio };
    },
    draw(t: number, orbit: Orbit, quality: Quality, scale: number, shutter = 0, title = false) {
      if (film === null || overlay === null) return null;
      const width = Math.max(2, Math.round(size.width * size.ratio * scale));
      const height = Math.max(2, Math.round(size.height * size.ratio * scale));
      drawer.render((offset) => stateAt(t + offset, orbit), { width, height, quality, shutter, frame: Math.round(t * 60) });
      const wide = Math.round(size.width * size.ratio);
      const tall = Math.round(size.height * size.ratio);
      if (over.width !== wide || over.height !== tall) {
        over.width = wide;
        over.height = tall;
      } else ctx.clearRect(0, 0, wide, tall);
      const state = stateAt(t, orbit);
      const quiet = 1 - lookingRound(orbit);
      const room: Room = { width: wide, height: tall, font: fontOf(wide, tall, size.ratio), title };
      overlay.paint(ctx, quiet >= 1 ? state : { ...state, tags: state.tags.map((tag) => ({ ...tag, shown: tag.shown * quiet })) }, room);
      return state;
    },
    lost: () => drawer.lost(),
    close() {
      drawer.dispose();
      film = null;
      overlay = null;
    },
  };
}
