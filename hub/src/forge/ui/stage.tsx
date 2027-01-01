import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { turnWithNunchuk } from "../../studio/nunchuk.js";
import { alongLine, farthest, fit, nearest, onPlane, orbit, pan, pixelSize, project, rayAt, startCam, zoom, type Cam, type Screen } from "../camera.js";
import type { Drawn } from "../engine.js";
import { handlesOf, pullOps, type Handle } from "../handles.js";
import { bed, colourHex, envOf, evalNum, type Design, type Num, type Op } from "../model.js";
import { dragOps, workingWith } from "../motion.js";
import { pick, type Pickable } from "../pick.js";
import { boxOf, placed, translation, multiply, type Mat, type V3 } from "../pose.js";
import type { BuildReply } from "../protocol.js";
import { snapMove, type Box3, type Guide } from "../snap.js";
import { createView3d, handleSpot, type Lit, type Strain, type View3d } from "../view3d.js";
import type { Forge } from "../worker-client.js";

export type Boxes = Readonly<Record<string, Box3>>;
export type StageProps = {
  design: Design;
  selected: string | null;
  picking: boolean;
  readOnly: boolean;
  forge: Forge;
  meshes: Map<string, Drawn>;
  lit: readonly Lit[];
  faded?: readonly string[];
  strain?: Strain | null;
  playKey?: number;
  fitOn?: { id: string; yaw: number | null } | null;
  fitKey: number;
  poses?: Readonly<Record<string, Mat>> | null;
  onTapPart: (id: string, at: V3 | null, facing: V3 | null) => void;
  onTapEmpty: () => void;
  onOps: (ops: readonly Op[], more: { merge?: string; label?: string; say?: string }) => void;
  onSay: (words: string | null) => void;
  onBuilt: (reply: BuildReply, boxes: Boxes) => void;
  onFailed: (words: string) => void;
};

export const tapSlop = 7;
export const handleReach = 22;
export const bendMs = 700;
const under = 14;
export const no3d = "This phone's browser can't draw 3D here, so the design can't be shown. The sizes and the checks still work.";

type Mode =
  | { kind: "idle" }
  | { kind: "orbit"; part: string | null; hit: V3 | null; facing: V3 | null; x: number; y: number; moved: boolean }
  | { kind: "move"; id: string; going: string[]; grab: V3; facing: V3; start: V3; box: Box3; moved: boolean; x: number; y: number; at: V3; guides: Guide[] }
  | { kind: "lift"; id: string; going: string[]; from: number; start: V3; box: Box3; at: V3 }
  | { kind: "pull"; id: string; handle: Handle; from: number; done: number; design: Design }
  | { kind: "pinch"; span: number; midX: number; midY: number };

export function restPose(design: Design, id: string): Mat | null {
  const part = design.parts.find((one) => one.id === id);
  if (part === undefined) return null;
  const env = envOf(design);
  return placed(part.at.map((one) => evalNum(one, env) ?? 0) as V3, part.turn.map((one) => evalNum(one, env) ?? 0) as V3);
}

function restsOf(design: Design, ids: readonly string[], by: V3): Record<string, Mat> {
  return Object.fromEntries(ids.flatMap((id) => {
    const rest = restPose(design, id);
    return rest === null ? [] : [[id, multiply(translation(by), rest)]];
  }));
}

export function dragged(design: Design, id: string, to: [Num, Num, Num]): { ops: Op[]; more: { label?: string; say?: string } } {
  const ops = dragOps(design, id, to);
  const name = design.parts.find((part) => part.id === id)?.name ?? id;
  return { ops, more: ops.length < 2 ? {} : { label: `moved ${name} and what works with it`, say: `${ops.length === 2 ? "Both parts" : `All ${ops.length} parts`} moved together. To move just one, type its place under Where it sits.` } };
}

export function boxesOf(design: Design, drawn: ReadonlyMap<string, Drawn>, poses?: Readonly<Record<string, Mat>> | null): Record<string, Box3> {
  const out: Record<string, Box3> = {};
  for (const part of design.parts) {
    const mesh = drawn.get(part.id);
    const pose = poses?.[part.id] ?? restPose(design, part.id);
    if (mesh !== undefined && pose !== null) out[part.id] = boxOf(pose, mesh.min, mesh.max);
  }
  return out;
}

export function handleAt(handles: readonly Handle[], cam: Cam, screen: Screen, x: number, y: number): Handle | null {
  let best: { handle: Handle; far: number } | null = null;
  for (const handle of handles) {
    const spot = project(cam, handleSpot(handle, cam, screen), screen);
    const far = Math.hypot(spot.x - x, spot.y - y);
    if (spot.depth > 0 && far <= handleReach && (best === null || far < best.far)) best = { handle, far };
  }
  return best?.handle ?? null;
}

export function sameSpan(dist: number, was: Screen, is: Screen): number {
  const least = (screen: Screen) => Math.min(1, screen.width / screen.height);
  return Math.max(nearest, Math.min(farthest, (dist * least(was)) / least(is)));
}

function rounded(value: number): number {
  return Math.round(value * 100) / 100;
}

export function Stage(props: StageProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const view = useRef<View3d | null>(null);
  const cam = useRef<Cam>(startCam);
  const screen = useRef<Screen>({ width: 1, height: 1 });
  const framed = useRef<Cam | null>(null);
  const placedYet = useRef(false);
  const drawn = useRef(props.meshes);
  const mode = useRef<Mode>({ kind: "idle" });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pending = useRef(false);
  const latest = useRef(props);
  latest.current = props;
  const [failed, setFailed] = useState(false);
  const [shownKey, setShownKey] = useState(0);
  const building = useRef<{ busy: boolean; next: Design | null }>({ busy: false, next: null });
  const preview = useRef<Record<string, Mat>>({});
  const fitted = useRef(-1);
  const shownOf = useRef<Design | null>(null);
  const wasEmpty = useRef(true);
  const known = useRef(new Set<string>());
  const grown = useRef({ by: 1, turn: 0 });

  const draw = () => {
    if (pending.current) return;
    pending.current = true;
    requestAnimationFrame(() => {
      pending.current = false;
      view.current?.render();
    });
  };

  const boxes = (): Record<string, Box3> => boxesOf(latest.current.design, drawn.current, latest.current.poses);

  const handles = (): Handle[] => {
    const now = latest.current;
    if (now.readOnly || now.selected === null || now.picking || now.poses) return [];
    const part = now.design.parts.find((one) => one.id === now.selected);
    const box = boxes()[now.selected];
    return part === undefined || box === undefined ? [] : handlesOf(now.design, part, box);
  };

  const mark = () => {
    const target = canvas.current;
    if (target === null) return;
    const round = (spot: { x: number; y: number }) => [Math.round(spot.x), Math.round(spot.y)];
    const parts: Record<string, number[]> = {};
    for (const [id, box] of Object.entries(boxes())) parts[id] = round(project(cam.current, [((box.min[0] as number) + (box.max[0] as number)) / 2, ((box.min[1] as number) + (box.max[1] as number)) / 2, ((box.min[2] as number) + (box.max[2] as number)) / 2], screen.current));
    const grips: Record<string, number[]> = {};
    for (const handle of handles()) grips[handle.id] = round(project(cam.current, handleSpot(handle, cam.current, screen.current), screen.current));
    target.dataset.spots = JSON.stringify({ parts, handles: grips });
  };

  const showStrain = () => {
    const strain = latest.current.strain ?? null;
    view.current?.setStrain(strain === null ? null : { ...strain, drawn: strain.drawn * grown.current.by });
  };

  const showAll = () => {
    const now = latest.current;
    const scene = view.current;
    if (scene === null) return;
    scene.setParts(now.design.parts.flatMap((part) => {
      const mesh = drawn.current.get(part.id);
      const pose = now.poses?.[part.id] ?? preview.current[part.id] ?? restPose(now.design, part.id);
      return mesh === undefined || pose === null ? [] : [{ id: part.id, colour: colourHex[part.colour], drawn: mesh, pose }];
    }));
    scene.setSelected(now.selected);
    scene.setFaded(now.faded ?? []);
    const active = mode.current.kind === "pull" ? mode.current.handle.id : mode.current.kind === "lift" ? "lift" : null;
    scene.setHandles(mode.current.kind === "move" ? [] : handles(), active);
    scene.setLit(now.lit);
    showStrain();
    scene.setCam(cam.current);
    mark();
    draw();
  };

  useEffect(() => {
    if (canvas.current === null) return;
    const made = createView3d(canvas.current);
    if (made === null) {
      setFailed(true);
      return;
    }
    view.current = made;
    const size = () => {
      const box = frame.current?.getBoundingClientRect();
      if (box === undefined) return;
      const before = screen.current;
      const next = { width: Math.max(1, box.width), height: Math.max(1, box.height) };
      const sized = placedYet.current;
      if (sized && next.width === before.width && next.height === before.height) return;
      screen.current = next;
      placedYet.current = true;
      made.resize(next.width, next.height, Math.min(2, window.devicePixelRatio || 1));
      if (!sized) return showAll();
      if (cam.current === framed.current) frameAll();
      else cam.current = { ...cam.current, dist: sameSpan(cam.current.dist, before, next) };
      made.setCam(cam.current);
      made.setHandles(mode.current.kind === "move" ? [] : handles(), null);
      mark();
      made.render();
    };
    size();
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(size);
    if (frame.current !== null) watch?.observe(frame.current);
    window.addEventListener("resize", size);
    return () => {
      watch?.disconnect();
      window.removeEventListener("resize", size);
      view.current = null;
      made.dispose();
    };
  }, []);

  useEffect(() => {
    const run = async (design: Design) => {
      building.current.busy = true;
      const answer = await props.forge.build(design);
      building.current.busy = false;
      if (answer.kind === "built") {
        const keep = new Set([...answer.same, ...answer.parts.map((part) => part.id)]);
        for (const id of [...drawn.current.keys()]) if (!keep.has(id)) drawn.current.delete(id);
        for (const part of answer.parts) drawn.current.set(part.id, part);
        if (building.current.next === null) {
          shownOf.current = design;
          latest.current.onBuilt(answer, boxesOf(design, drawn.current));
          setShownKey((key) => key + 1);
        }
      } else if (answer.kind === "failed" && building.current.next === null) latest.current.onFailed(answer.words);
      const next = building.current.next;
      building.current.next = null;
      if (next !== null) void run(next);
    };
    if (building.current.busy) building.current.next = props.design;
    else void run(props.design);
  }, [props.design, props.forge]);

  useLayoutEffect(showAll, [shownKey, props.design, props.selected, props.picking, props.lit, props.poses, props.faded, props.readOnly, props.strain]);

  const look = props.strain?.look ?? null;
  useEffect(() => {
    if (look === null) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    const mine = grown.current.turn + 1;
    grown.current = { by: still ? 1 : 0, turn: mine };
    let from: number | null = null;
    const step = (time: number) => {
      if (grown.current.turn !== mine || view.current === null) return;
      from ??= time;
      const share = Math.min(1, (time - from) / bendMs);
      grown.current.by = 1 - (1 - share) ** 3;
      showStrain();
      view.current.render();
      if (share < 1) requestAnimationFrame(step);
    };
    if (still) {
      showStrain();
      draw();
    } else requestAnimationFrame(step);
    return () => {
      grown.current = { by: 1, turn: grown.current.turn + 1 };
    };
  }, [look, props.playKey]);

  const frameAll = () => {
    const mine = latest.current.fitOn;
    const each = boxes();
    const only = mine === undefined || mine === null ? undefined : each[mine.id];
    const all = only === undefined ? Object.values(each) : [only];
    if (all.length === 0) cam.current = startCam;
    else {
      const min: V3 = [Infinity, Infinity, only === undefined ? 0 : Infinity];
      const max: V3 = [-Infinity, -Infinity, only === undefined ? 10 : -Infinity];
      for (const box of all) {
        for (let k = 0; k < 3; k += 1) {
          min[k] = Math.min(min[k] as number, box.min[k] as number);
          max[k] = Math.max(max[k] as number, box.max[k] as number);
        }
      }
      cam.current = fit(min, max, screen.current, screen.current.height - under, { ...startCam, yaw: only === undefined ? cam.current.yaw : (mine?.yaw ?? cam.current.yaw), pitch: cam.current.pitch }, only === undefined ? 55 : 14);
    }
    framed.current = cam.current;
  };

  const fitNow = () => {
    frameAll();
    view.current?.setCam(cam.current);
    view.current?.setHandles(handles(), null);
    mark();
    draw();
  };

  const fitOwed = (): boolean => {
    if (fitted.current === latest.current.fitKey || shownOf.current !== latest.current.design) return false;
    fitted.current = latest.current.fitKey;
    fitNow();
    return true;
  };

  useEffect(() => {
    if (!fitOwed()) fitNow();
  }, [props.fitKey]);

  useEffect(() => turnWithNunchuk({
    read: () => cam.current,
    write: (next) => {
      cam.current = next;
      view.current?.setCam(next);
      draw();
    },
    turned: (from: Cam, by) => zoom(orbit(from, by.yaw / 0.4, by.pitch / 0.4), 1 / by.zoom),
  }), []);

  useEffect(() => {
    const ids = new Set(drawn.current.keys());
    const added = [...ids].filter((id) => !known.current.has(id));
    const all = boxes();
    const lost = added.some((id) => {
      const box = all[id];
      if (box === undefined) return false;
      const clear = screen.current.height - under;
      for (let corner = 0; corner < 8; corner += 1) {
        const at = project(cam.current, [(corner & 1 ? box.max[0] : box.min[0]) as number, (corner & 2 ? box.max[1] : box.min[1]) as number, (corner & 4 ? box.max[2] : box.min[2]) as number], screen.current);
        if (at.depth <= 0 || at.x < 8 || at.x > screen.current.width - 8 || at.y < 8 || at.y > clear - 8) return true;
      }
      return false;
    });
    if (!fitOwed() && shownKey > 0 && ((wasEmpty.current && ids.size > 0) || (lost && added.length <= 2))) fitNow();
    wasEmpty.current = ids.size === 0;
    known.current = ids;
  }, [shownKey]);

  const spot = (event: PointerEvent): { x: number; y: number } => {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  const pickables = (): Pickable[] => {
    const now = latest.current;
    return now.design.parts.flatMap((part) => {
      const mesh = drawn.current.get(part.id);
      const pose = now.poses?.[part.id] ?? restPose(now.design, part.id);
      return mesh === undefined || pose === null ? [] : [{ id: part.id, positions: mesh.positions, indices: mesh.indices, min: mesh.min, max: mesh.max, pose }];
    });
  };

  const endPreview = () => {
    preview.current = {};
    view.current?.setGuides([], null);
  };

  const down = (event: PointerEvent) => {
    const at = spot(event);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    pointers.current.set(event.pointerId, at);
    if (pointers.current.size === 2) {
      endPreview();
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      mode.current = { kind: "pinch", span: Math.hypot(a.x - b.x, a.y - b.y), midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2 };
      showAll();
      return;
    }
    if (pointers.current.size > 2) return;
    const now = latest.current;
    const grabbed = handleAt(handles(), cam.current, screen.current, at.x, at.y);
    const ray = rayAt(cam.current, at.x, at.y, screen.current);
    if (grabbed !== null && now.selected !== null) {
      const part = now.design.parts.find((one) => one.id === now.selected);
      const box = boxes()[now.selected];
      if (part !== undefined && box !== undefined) {
        if (grabbed.id === "lift") {
          const env = envOf(now.design);
          mode.current = { kind: "lift", id: part.id, going: workingWith(now.design, part.id), from: alongLine(ray, grabbed.at, [0, 0, 1]), start: part.at.map((one) => evalNum(one, env) ?? 0) as V3, box, at: part.at.map((one) => evalNum(one, env) ?? 0) as V3 };
        } else {
          const dir: V3 = [0, 0, 0];
          dir[grabbed.axis] = grabbed.sign;
          mode.current = { kind: "pull", id: part.id, handle: grabbed, from: alongLine(ray, grabbed.at, dir), done: 0, design: now.design };
        }
        showAll();
        return;
      }
    }
    const hit = pick(ray, pickables());
    if (hit !== null && hit.id === now.selected && !now.readOnly && !now.picking && !now.poses) {
      const part = now.design.parts.find((one) => one.id === hit.id);
      const box = boxes()[hit.id];
      if (part !== undefined && box !== undefined) {
        const env = envOf(now.design);
        const start = part.at.map((one) => evalNum(one, env) ?? 0) as V3;
        mode.current = { kind: "move", id: hit.id, going: workingWith(now.design, hit.id), grab: hit.point, facing: hit.normal, start, box, moved: false, x: at.x, y: at.y, at: start, guides: [] };
        return;
      }
    }
    mode.current = { kind: "orbit", part: hit?.id ?? null, hit: hit?.point ?? null, facing: hit?.normal ?? null, x: at.x, y: at.y, moved: false };
  };

  const move = (event: PointerEvent) => {
    if (!pointers.current.has(event.pointerId)) return;
    const at = spot(event);
    const before = pointers.current.get(event.pointerId) as { x: number; y: number };
    pointers.current.set(event.pointerId, at);
    const now = latest.current;
    const current = mode.current;
    if (current.kind === "pinch") {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number } | undefined];
      if (b === undefined) return;
      const span = Math.hypot(a.x - b.x, a.y - b.y);
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      cam.current = pan(zoom(cam.current, current.span / Math.max(1, span)), midX - current.midX, midY - current.midY, screen.current);
      mode.current = { kind: "pinch", span, midX, midY };
      view.current?.setCam(cam.current);
      draw();
      return;
    }
    if (current.kind === "orbit") {
      if (!current.moved && Math.hypot(at.x - current.x, at.y - current.y) < tapSlop) return;
      current.moved = true;
      cam.current = orbit(cam.current, at.x - before.x, at.y - before.y);
      view.current?.setCam(cam.current);
      draw();
      return;
    }
    const ray = rayAt(cam.current, at.x, at.y, screen.current);
    if (current.kind === "move") {
      if (!current.moved && Math.hypot(at.x - current.x, at.y - current.y) < tapSlop) return;
      const on = onPlane(ray, current.grab[2]);
      if (on === null) return;
      const first = !current.moved;
      current.moved = true;
      const shift: V3 = [on[0] - current.grab[0], on[1] - current.grab[1], 0];
      const moving: Box3 = { min: [(current.box.min[0] as number) + shift[0], (current.box.min[1] as number) + shift[1], current.box.min[2] as number], max: [(current.box.max[0] as number) + shift[0], (current.box.max[1] as number) + shift[1], current.box.max[2] as number] };
      const others = Object.entries(boxes()).filter(([id]) => !current.going.includes(id)).map(([, box]) => box);
      const snapped = snapMove(moving, others, Math.max(1, 7 * pixelSize(cam.current, current.grab, screen.current)), [0, 1]);
      current.at = [rounded(current.start[0] + shift[0] + snapped.shift[0]), rounded(current.start[1] + shift[1] + snapped.shift[1]), current.start[2]];
      current.guides = snapped.guides;
      preview.current = restsOf(now.design, current.going, [current.at[0] - current.start[0], current.at[1] - current.start[1], 0]);
      view.current?.setPoses(preview.current);
      view.current?.setGuides(snapped.guides, [(moving.min[0] as number) + snapped.shift[0] + ((moving.max[0] as number) - (moving.min[0] as number)) / 2, (moving.min[1] as number) + snapped.shift[1] + ((moving.max[1] as number) - (moving.min[1] as number)) / 2, moving.min[2] as number]);
      if (first) view.current?.setHandles([], null);
      now.onSay(`${current.at[0]}, ${current.at[1]} mm${snapped.guides.length > 0 ? " · snapped" : ""}`);
      draw();
      return;
    }
    if (current.kind === "lift") {
      const along = alongLine(ray, [((current.box.min[0] as number) + (current.box.max[0] as number)) / 2, ((current.box.min[1] as number) + (current.box.max[1] as number)) / 2, current.box.max[2] as number], [0, 0, 1]);
      const dz = along - current.from;
      const moving: Box3 = { min: [current.box.min[0] as number, current.box.min[1] as number, (current.box.min[2] as number) + dz], max: [current.box.max[0] as number, current.box.max[1] as number, (current.box.max[2] as number) + dz] };
      const others = Object.entries(boxes()).filter(([id]) => !current.going.includes(id)).map(([, box]) => box);
      const snapped = snapMove(moving, others, Math.max(1, 7 * pixelSize(cam.current, current.start, screen.current)), [2]);
      current.at = [current.start[0], current.start[1], rounded(current.start[2] + dz + snapped.shift[2])];
      preview.current = restsOf(now.design, current.going, [0, 0, current.at[2] - current.start[2]]);
      view.current?.setPoses(preview.current);
      view.current?.setGuides(snapped.guides, [((moving.min[0] as number) + (moving.max[0] as number)) / 2, ((moving.min[1] as number) + (moving.max[1] as number)) / 2, moving.min[2] as number]);
      now.onSay(`${rounded((current.box.min[2] as number) + (current.at[2] - current.start[2]))} mm off the bed${snapped.guides.length > 0 ? " · snapped" : ""}`);
      draw();
      return;
    }
    if (current.kind === "pull") {
      const dir: V3 = [0, 0, 0];
      dir[current.handle.axis] = current.handle.sign;
      const delta = Math.round((alongLine(ray, current.handle.at, dir) - current.from) * 2) / 2;
      if (delta === current.done) return;
      const part = current.design.parts.find((one) => one.id === current.id);
      if (part === undefined) return;
      const made = pullOps(current.design, part, current.handle.id, delta);
      if ("problem" in made) {
        now.onSay(made.problem);
        return;
      }
      current.done = delta;
      const live = now.design.parts.find((one) => one.id === current.id);
      const ops = live === undefined ? [] : backThenForward(current.design, now.design, current.id, made.ops);
      now.onOps(ops, { merge: `pull:${current.id}:${current.handle.id}`, label: `resizing ${part.name}`, say: `${made.value} mm` });
    }
  };

  const up = (event: PointerEvent) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.delete(event.pointerId);
    const now = latest.current;
    const current = mode.current;
    mark();
    if (current.kind === "pinch") {
      mode.current = { kind: "idle" };
      if (pointers.current.size === 1) {
        const [left] = [...pointers.current.values()] as [{ x: number; y: number }];
        mode.current = { kind: "orbit", part: null, hit: null, facing: null, x: left.x, y: left.y, moved: true };
      }
      return;
    }
    mode.current = { kind: "idle" };
    const drop = (id: string, to: [Num, Num, Num]) => {
      const made = dragged(now.design, id, to);
      now.onOps(made.ops, made.more);
    };
    if (current.kind === "orbit") {
      if (current.moved) return;
      if (current.part !== null) now.onTapPart(current.part, current.hit, current.facing);
      else now.onTapEmpty();
      return;
    }
    if (current.kind === "move") {
      if (!current.moved) {
        now.onTapPart(current.id, current.grab, current.facing);
        return;
      }
      const part = now.design.parts.find((one) => one.id === current.id);
      endPreview();
      if (part !== undefined && (current.at[0] !== current.start[0] || current.at[1] !== current.start[1])) drop(current.id, [typeof part.at[0] === "string" ? part.at[0] : current.at[0], typeof part.at[1] === "string" ? part.at[1] : current.at[1], part.at[2]]);
      else now.onSay(null);
      showAll();
      return;
    }
    if (current.kind === "lift") {
      const part = now.design.parts.find((one) => one.id === current.id);
      endPreview();
      if (part !== undefined && current.at[2] !== current.start[2] && typeof part.at[2] !== "string") drop(current.id, [part.at[0], part.at[1], current.at[2]]);
      else now.onSay(part !== undefined && typeof part.at[2] === "string" ? "Its height is worked out from sizes: change those instead." : null);
      showAll();
      return;
    }
    showAll();
  };

  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    cam.current = zoom(cam.current, event.deltaY > 0 ? 1.12 : 1 / 1.12);
    view.current?.setCam(cam.current);
    draw();
  };

  const words = useMemo(() => `The design in 3D on a ${bed.x} by ${bed.y} mm bed: ${props.design.parts.length === 0 ? "nothing on it yet" : props.design.parts.map((part) => part.name).join(", ")}`, [props.design.parts]);

  return (
    <div ref={frame} class="fg-view3d">
      <canvas ref={canvas} class="fg-canvas" role="img" aria-label={words} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel}></canvas>
      {failed ? <p class="fg-no3d">{no3d}</p> : null}
    </div>
  );
}

function backThenForward(start: Design, live: Design, id: string, ops: readonly Op[]): Op[] {
  const was = start.parts.find((one) => one.id === id);
  const is = live.parts.find((one) => one.id === id);
  if (was === undefined || is === undefined) return [...ops];
  const back: Op[] = [];
  if (JSON.stringify(was.at) !== JSON.stringify(is.at)) back.push({ op: "move", id, at: was.at });
  return [...back.filter((one) => !ops.some((other) => other.op === "move")), ...ops];
}
