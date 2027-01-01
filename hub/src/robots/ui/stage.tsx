import { useEffect, useRef } from "preact/hooks";
import type { PinReport } from "../../circuits/pico-protocol.js";
import { driveOf, type Drive } from "../brain.js";
import { tiltedOver, type Scene, type Sim } from "../goals.js";
import type { Robot } from "../model.js";
import { paint, type Palette, type Picture } from "../paint.js";
import { commandsFrom } from "../pico-bridge.js";
import { coverOf, covered, cutDown, middleOf, type Cover } from "../rooms.js";
import type { Pad } from "../store.js";
import { colours as shades } from "./pictures.js";
import { turnWithNunchuk } from "../../studio/nunchuk.js";
import { blockSolids, followed, framed, lift, orbit, overRoom, pickPad, pickPart, project, shownPads, solidsOf, startCamera, zoom, type Camera, type Solid } from "../view3d.js";

export type Tap = { pad: Pad } | { part: string } | null;
export type StageProps = {
  robot: Robot;
  scene: Scene;
  playing: boolean;
  speed: number;
  drive: "brain" | "hand" | "pico";
  hand: readonly number[];
  rivals?: readonly Robot[];
  selected: string | null;
  pads: readonly Pad[];
  trail: boolean;
  runKey: number;
  label: string;
  pins?: () => readonly PinReport[];
  onSenses?: (senses: readonly number[]) => void;
  onStuck?: () => void;
  onTap?: (tap: Tap) => void;
  onRead?: (read: Read) => void;
};

export type Read = { live: boolean; time: string; name: string; gone: string; rival: string | null };

type Runner = { robot: Robot; sim: Sim; drive: Drive; commands: number[]; senses: number[]; pose: number[]; trail: number[]; fell: boolean; startX: number; cover: Cover | null; steps: number };
type World = typeof import("../../physics/world.js");

export const laneGap = 240;
export const tapReach = 22;
export const mostSteps = 10;
export const trailEvery = 12;
export const mostTrail = 1200;

const tickOf = (runners: readonly Runner[]): number => Math.min(1 / 60, ...runners.map((one) => one.sim.dt));
const gapIn = (scene: Scene): number => (scene.room === null ? laneGap : 0);

let world: Promise<World> | null = null;
function loadWorld(): Promise<World> {
  world ??= import("../../physics/world.js").then(async (loaded) => {
    await loaded.ready();
    return loaded;
  });
  world.catch(() => (world = null));
  return world;
}

const colours: Palette = { ...shades, ground: "#090a12" };
const degreesEach = (0.008 * 180) / Math.PI;

export function Stage(props: StageProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const camera = useRef<Camera>({ ...startCamera });
  const dirty = useRef(true);
  const runners = useRef<Runner[]>([]);
  const built = useRef("");
  const fitted = useRef("");
  const wasLive = useRef(false);
  const zoomed = useRef(false);
  const pending = useRef(false);
  const clock = useRef({ last: 0, owed: 0, t: 0, fps: 60 });

  useEffect(() => {
    dirty.current = true;
  });

  useEffect(() => {
    const view = canvas.current;
    if (view === null) return undefined;
    const pen = view.getContext("2d");
    if (pen === null) return undefined;
    let raf = 0;
    let alive = true;
    const pointers = new Map<number, { x: number; y: number }>();
    let down: { x: number; y: number; at: number; moved: boolean } | null = null;
    let pinch = 0;
    let drawn = false;

    const size = (): void => {
      const box = view.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.max(1, Math.round(box.width));
      const height = Math.max(1, Math.round(box.height));
      if (view.width !== Math.round(width * ratio) || view.height !== Math.round(height * ratio)) {
        view.width = Math.round(width * ratio);
        view.height = Math.round(height * ratio);
      }
      pen.setTransform(ratio, 0, 0, ratio, 0, 0);
      const changed = camera.current.width !== width || camera.current.height !== height;
      camera.current = { ...camera.current, width, height };
      dirty.current = true;
      if (!changed) return;
      if (!zoomed.current && !latest.current.playing) fitted.current = "";
      if (drawn) draw(latest.current);
    };

    const free = (): void => {
      for (const runner of runners.current) runner.sim.free();
      runners.current = [];
      built.current = "";
    };

    const build = (key: string): void => {
      if (pending.current) return;
      pending.current = true;
      const now = latest.current;
      const all = [now.robot, ...(now.rivals ?? [])];
      void loadWorld()
        .then((loaded) => {
          if (!alive || latest.current !== now && keyOf(latest.current) !== key) return;
          free();
          runners.current = all.map((robot) => {
            const sim = loaded.createSim(robot, now.scene);
            return { robot, sim, drive: driveOf(robot), commands: new Array<number>(sim.motors).fill(0), senses: [], pose: [], trail: [], fell: false, startX: sim.state().x, cover: now.scene.room === null ? null : coverOf(now.scene.room), steps: 0 };
          });
          built.current = key;
          if (now.scene.room !== null) {
            camera.current = overRoom(camera.current, now.scene.room);
            fitted.current = "room";
          }
          clock.current = { ...clock.current, owed: 0, t: 0 };
          dirty.current = true;
        })
        .catch(() => (alive ? latest.current.onStuck?.() : undefined))
        .finally(() => {
          pending.current = false;
        });
    };

    const keyOf = (now: StageProps): string => `${now.runKey}|${JSON.stringify([now.robot.parts, now.robot.joints, now.drive === "brain" ? now.robot.brain : now.drive, now.rivals ?? []])}|${JSON.stringify(now.scene)}`;

    const step = (now: StageProps): void => {
      const state = clock.current;
      const tick = tickOf(runners.current);
      state.t += tick;
      runners.current.forEach((runner, lane) => {
        if (runner.steps * runner.sim.dt > state.t - tick / 2) return;
        runner.sim.senses(runner.senses);
        if (lane === 0 && now.drive === "hand") for (let at = 0; at < runner.commands.length; at += 1) runner.commands[at] = now.hand[at] ?? 0;
        else if (lane === 0 && now.drive === "pico") {
          if (now.pins !== undefined) commandsFrom(runner.robot, now.pins(), runner.commands);
          now.onSenses?.(runner.senses);
        } else runner.drive(runner.steps * runner.sim.dt, runner.senses, runner.commands);
        runner.sim.step(runner.commands);
        const at = runner.sim.state();
        runner.cover?.mark(at.x * 1000, at.z * 1000, runner.steps);
        if (runner.steps % trailEvery === 0) {
          if (at.up < tiltedOver) runner.fell = true;
          if (runner.trail.length < mostTrail) runner.trail.push(at.x * 1000, at.z * 1000 + lane * gapIn(now.scene));
        }
        runner.steps += 1;
      });
    };

    const draw = (now: StageProps): void => {
      const solids: Solid[] = [];
      const live = now.playing && runners.current.length > 0 && built.current === keyOf(now);
      const robots = [now.robot, ...(now.rivals ?? [])];
      robots.forEach((robot, lane) => {
        const runner = live ? runners.current[lane] : undefined;
        let made: Solid[];
        if (runner !== undefined) {
          runner.pose.length = 0;
          runner.sim.pose(runner.pose);
          made = solidsOf(robot, runner.pose);
        } else made = solidsOf(robot);
        for (const solid of made) solids.push(lane === 0 ? solid : { ...solid, id: `${lane}:${solid.id}`, at: [solid.at[0], solid.at[1], solid.at[2] + lane * gapIn(now.scene)] });
      });
      const fitKey = `${robots.length}|${JSON.stringify(now.robot.parts.map((part) => [part.at, part.size]))}`;
      if (!live && fitted.current !== fitKey) {
        const from = fitted.current === "room" ? { ...camera.current, yaw: startCamera.yaw, pitch: startCamera.pitch } : camera.current;
        fitted.current = fitKey;
        zoomed.current = false;
        camera.current = framed(from, solids);
      } else if (!live && wasLive.current) camera.current = zoomed.current ? { ...camera.current, target: framed(camera.current, solids).target } : framed(camera.current, solids);
      wasLive.current = live;
      if (live && now.scene.room === null) {
        const lead = runners.current[0] as Runner;
        const at = lead.sim.state();
        camera.current = followed(camera.current, [at.x * 1000, 0, at.z * 1000 + ((robots.length - 1) * laneGap) / 2], 0.12);
      }
      const up = lift(now.robot);
      const shown = live ? [] : shownPads(camera.current, now.pads, up);
      const blocks = blockSolids([...(now.scene.floor ?? []), ...cutDown(now.scene)]);
      const room = now.scene.room;
      const seen = live && room !== null ? (runners.current[0]?.cover?.first ?? []).flatMap((first, at) => (first === -1 ? [] : [middleOf(room, at)])) : [];
      const trail = live && now.trail ? runners.current.flatMap((runner) => runner.trail) : [];
      const picture: Picture = { solids: [...blocks, ...solids], selected: now.selected, pads: shown, trail: robots.length > 1 ? [] : trail, target: now.scene.target, grid: now.scene.floor === null && (room === null || !live), dim: [], tiles: seen };
      const faces = paint(pen, camera.current, picture, colours);
      view.dataset.faces = String(faces);
      const padWords = JSON.stringify(shown.map((one) => [one.pad.face, Math.round(one.x), Math.round(one.y), one.pad.at]));
      if (view.dataset.pads !== padWords) view.dataset.pads = padWords;
      if (!live) {
        const partWords = JSON.stringify(solidsOf(now.robot).map((solid) => {
          const at = project(camera.current, [solid.at[0], solid.at[1] + solid.size[1] / 2, solid.at[2]]);
          return [solid.id, Math.round(at?.x ?? -1), Math.round(at?.y ?? -1)];
        }));
        if (view.dataset.parts !== partWords) view.dataset.parts = partWords;
      }
      view.dataset.playing = live ? "yes" : "no";
      const wentOf = (runner: Runner): string => `${runner.cover === null || room === null ? `${(runner.sim.state().x - runner.startX).toFixed(2)} m` : `${Math.round(covered(runner.cover, room, runner.steps) * 100)}%`}${runner.fell ? ", fell" : ""}`;
      const first = live ? runners.current[0] : undefined;
      const second = live ? runners.current[1] : undefined;
      now.onRead?.({ live, time: `${(live ? clock.current.t : 0).toFixed(1)} s`, name: room === null || !now.playing ? "Gone" : "Floor covered", gone: first === undefined ? (room === null || !now.playing ? "0.00 m" : "0%") : wentOf(first), rival: robots.length < 2 ? null : second === undefined ? "0.00 m" : wentOf(second) });
    };

    const frame = (time: number): void => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const now = latest.current;
      const state = clock.current;
      const gap = state.last === 0 ? 16 : Math.min(100, time - state.last);
      state.last = time;
      if (now.playing) {
        const key = keyOf(now);
        if (built.current !== key) build(key);
        else {
          state.fps = state.fps * 0.9 + (1000 / Math.max(1, gap)) * 0.1;
          view.dataset.fps = state.fps.toFixed(1);
          state.owed += (gap / 1000) * now.speed;
          const dt = tickOf(runners.current);
          let done = 0;
          while (state.owed >= dt && done < mostSteps) {
            step(now);
            state.owed -= dt;
            done += 1;
          }
          if (done === mostSteps) state.owed = 0;
          dirty.current = true;
        }
      } else if (runners.current.length > 0) {
        free();
        dirty.current = true;
      }
      if (!dirty.current) return;
      dirty.current = false;
      draw(now);
    };
    const watcher = new ResizeObserver(size);
    watcher.observe(view);
    size();
    drawn = true;
    raf = requestAnimationFrame(frame);

    const place = (event: PointerEvent): { x: number; y: number } => {
      const box = view.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    const onDown = (event: PointerEvent): void => {
      view.setPointerCapture(event.pointerId);
      if (event.isPrimary) pointers.clear();
      const at = place(event);
      pointers.set(event.pointerId, at);
      if (pointers.size === 1) down = { ...at, at: event.timeStamp, moved: false };
      else {
        down = null;
        const two = [...pointers.values()];
        pinch = Math.hypot((two[0]?.x ?? 0) - (two[1]?.x ?? 0), (two[0]?.y ?? 0) - (two[1]?.y ?? 0));
      }
    };
    const onMove = (event: PointerEvent): void => {
      const before = pointers.get(event.pointerId);
      if (before === undefined) return;
      const at = place(event);
      pointers.set(event.pointerId, at);
      if (pointers.size === 1) {
        if (down !== null && Math.hypot(at.x - down.x, at.y - down.y) > 8) down.moved = true;
        if (down === null || down.moved) camera.current = orbit(camera.current, at.x - before.x, at.y - before.y);
      } else if (pointers.size === 2) {
        const two = [...pointers.values()];
        const far = Math.hypot((two[0]?.x ?? 0) - (two[1]?.x ?? 0), (two[0]?.y ?? 0) - (two[1]?.y ?? 0));
        if (pinch > 0 && far > 0) camera.current = zoom(camera.current, far / pinch);
        zoomed.current = true;
        pinch = far;
      }
      dirty.current = true;
    };
    const onUp = (event: PointerEvent): void => {
      const at = pointers.get(event.pointerId);
      pointers.delete(event.pointerId);
      const tap = at !== undefined && down !== null && !down.moved && event.timeStamp - down.at <= 600 && pointers.size === 0;
      if (pointers.size === 0) down = null;
      const now = latest.current;
      if (!tap || at === undefined || now.onTap === undefined || now.playing) return;
      const pad = pickPad(shownPads(camera.current, now.pads, lift(now.robot)), at.x, at.y, tapReach);
      if (pad !== null) return now.onTap({ pad });
      const part = pickPart(camera.current, solidsOf(now.robot), at.x, at.y, now.selected);
      now.onTap(part === null ? null : { part });
    };
    const onTouchEnd = (event: TouchEvent): void => {
      if (event.cancelable) event.preventDefault();
    };
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      camera.current = zoom(camera.current, event.deltaY < 0 ? 1.1 : 1 / 1.1);
      zoomed.current = true;
      dirty.current = true;
    };
    const onCancel = (event: PointerEvent): void => {
      pointers.delete(event.pointerId);
      down = null;
    };
    view.addEventListener("pointerdown", onDown);
    view.addEventListener("pointermove", onMove);
    view.addEventListener("pointerup", onUp);
    view.addEventListener("pointercancel", onCancel);
    view.addEventListener("touchend", onTouchEnd, { passive: false });
    view.addEventListener("wheel", onWheel, { passive: false });
    const letGo = turnWithNunchuk({
      read: () => camera.current,
      write: (next) => {
        if (next.dist !== camera.current.dist) zoomed.current = true;
        camera.current = next;
        dirty.current = true;
      },
      turned: (from: Camera, by) => zoom(orbit(from, by.yaw / degreesEach, by.pitch / degreesEach), by.zoom),
    });
    return () => {
      alive = false;
      letGo();
      cancelAnimationFrame(raf);
      watcher.disconnect();
      view.removeEventListener("pointerdown", onDown);
      view.removeEventListener("pointermove", onMove);
      view.removeEventListener("pointerup", onUp);
      view.removeEventListener("pointercancel", onCancel);
      view.removeEventListener("touchend", onTouchEnd);
      view.removeEventListener("wheel", onWheel);
      free();
    };
  }, []);

  return (
    <div class="rb-stage">
      <canvas ref={canvas} class="rb-canvas" role="img" aria-label={props.label}></canvas>
    </div>
  );
}
