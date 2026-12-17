import { render } from "preact";
import type { Signal } from "../wall-hands-show.js";
import type { ServerMap } from "../wall-map.js";
import type { Server3dHow } from "../wall-preact.js";
import { lowPowerClass } from "../wall-low-power.js";
import { createApart, keepSceneMs, labelRect, labelSpot, nameSpots, pieceAt, pieceNames, pieceWords, placePieces, serverLayout, smoothEdges, warmFrames, warmWaitMs, type ApartNow, type LabelSpot, type Layout, type PieceWords, type Placed } from "../wall-server3d.js";
import { createServerScene, type ServerScene } from "./wall-server3d-scene.js";

export const noWebgl = "This screen can't draw 3D, so the server stays as it is.";
export const watchMs = 500;

type Label = { words: PieceWords; spot: LabelSpot };
type Kept = { apart: ReturnType<typeof createApart>; scene: ServerScene | "failed" | null; layout: Layout; key: string; map: ServerMap; how: Server3dHow; hand: { x: number; y: number }; near: string | null; placed: Placed[]; waiting: boolean; timer: ReturnType<typeof setTimeout> | null; drawn: string; names: string[]; widths: number[]; tagged: string[]; smooth: boolean; warming: boolean };

const kept = new WeakMap<HTMLElement, Kept>();
const spare = new WeakMap<HTMLElement, { scene: ServerScene; timer: ReturnType<typeof setTimeout> }>();
const rounds = new WeakMap<HTMLElement, number>();

export function Server3dPanel({ label, failed, names = [], round = 0 }: { label: Label | null; failed: boolean; names?: string[]; round?: number }) {
  return (
    <>
      <canvas key={`canvas-${round}`} class="s3-canvas" width={1280} height={720}></canvas>
      {failed ? (
        <p key="none" class="s3-none">
          {noWebgl}
        </p>
      ) : (
        <div key="names" class="s3-names">
          {names.map((name, i) => (
            <span key={`${i}-${name}`} class="s3-tag">
              {name}
            </span>
          ))}
        </div>
      )}
      {label === null ? null : (
        <div key="label" class={`s3-label s3-${label.spot.side} s3-tone-${label.words.tone}`} style={{ left: `${label.spot.left}px`, top: `${label.spot.top}px` }}>
          <span class="s3-name">{label.words.name}</span>
          {label.words.lines.map((line, i) => (
            <span key={`line-${i}`} class="s3-line">
              {line}
            </span>
          ))}
        </div>
      )}
    </>
  );
}

function layoutKey(map: ServerMap): string {
  return JSON.stringify([map.nodes.map((node) => [node.id, node.group, node.x, node.y, node.size, node.state]), map.links.map((link) => [link.from, link.to])]);
}

function keptFor(box: HTMLElement, map: ServerMap, how: Server3dHow): Kept {
  const key = layoutKey(map);
  const known = kept.get(box);
  if (known !== undefined) {
    if (known.key !== key) {
      known.layout = serverLayout(map);
      known.key = key;
    }
    const names = pieceNames(known.layout, map.host);
    if (names.join("\n") !== known.names.join("\n")) {
      known.names = names;
      known.widths = [];
      known.tagged = [];
    }
    known.map = map;
    known.how = how;
    return known;
  }
  const layout = serverLayout(map);
  const one: Kept = { apart: createApart(), scene: null, layout, key, map, how, hand: { x: 640, y: 360 }, near: null, placed: [], waiting: false, timer: null, drawn: "", names: pieceNames(layout, map.host), widths: [], tagged: [], smooth: smoothEdges(lowPowerNow(box), []), warming: false };
  kept.set(box, one);
  return one;
}

function lowPowerNow(box: HTMLElement): boolean {
  return box.ownerDocument.body.classList.contains(lowPowerClass);
}

function showBox(box: HTMLElement, shown: boolean, on: boolean): void {
  box.hidden = !shown;
  box.classList.toggle("s3-on", on);
  box.parentElement?.classList.toggle("s3-shown", shown);
  box.parentElement?.classList.toggle("s3-apart", on);
}

function freshCanvas(box: HTMLElement, one: Kept): void {
  rounds.set(box, (rounds.get(box) ?? 0) + 1);
  one.drawn = "";
  panel(box, one, null);
}

function sceneFor(box: HTMLElement, one: Kept): ServerScene | null {
  if (one.scene === "failed") return null;
  if (one.scene !== null && !one.scene.lost()) return one.scene;
  if (one.scene !== null) {
    one.scene.dispose();
    one.scene = null;
    freshCanvas(box, one);
  }
  const parked = spare.get(box);
  if (parked !== undefined) {
    spare.delete(box);
    clearTimeout(parked.timer);
    if (!parked.scene.lost()) {
      one.scene = parked.scene;
      return one.scene;
    }
    parked.scene.dispose();
    freshCanvas(box, one);
  }
  const canvas = box.querySelector("canvas");
  if (canvas === null) return null;
  try {
    one.scene = createServerScene(canvas, { pixelRatio: 1, antialias: one.smooth });
    return one.scene;
  } catch {
    one.scene = "failed";
    return null;
  }
}

function panel(box: HTMLElement, one: Kept, label: Label | null): void {
  const round = rounds.get(box) ?? 0;
  const key = JSON.stringify([label, one.scene === "failed", one.names, round]);
  if (key === one.drawn) return;
  one.drawn = key;
  box.classList.toggle("s3-failed", one.scene === "failed");
  render(<Server3dPanel label={label} failed={one.scene === "failed"} names={one.names} round={round} />, box);
}

function idle(run: () => void): void {
  if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: warmWaitMs });
  else setTimeout(run, 0);
}

function build(box: HTMLElement, one: Kept): void {
  if (kept.get(box) !== one || one.scene !== null) return;
  if (one.drawn === "") panel(box, one, null);
  const canvas = box.querySelector("canvas");
  if (canvas === null) return;
  try {
    one.scene = createServerScene(canvas, { pixelRatio: 1, antialias: one.smooth });
  } catch {
    return;
  }
  idle(() => {
    const scene = one.scene;
    if (kept.get(box) !== one || scene === null || scene === "failed" || !box.hidden) return;
    scene.show(one.layout, placePieces(one.layout, { blend: 0, yaw: 0, lift: 0, turnX: 0, turnY: 0, held: null, time: 0 }), 0);
  });
}

function warm(box: HTMLElement, one: Kept): void {
  if (one.warming || one.scene !== null) return;
  one.warming = true;
  if (spare.has(box)) {
    sceneFor(box, one);
    return;
  }
  const gaps: number[] = [];
  let last = -1;
  const frame = (at: number): void => {
    if (kept.get(box) !== one || one.scene !== null) return;
    if (last >= 0) gaps.push(at - last);
    last = at;
    if (gaps.length < warmFrames) {
      requestAnimationFrame(frame);
      return;
    }
    one.smooth = smoothEdges(lowPowerNow(box), gaps);
    idle(() => build(box, one));
  };
  requestAnimationFrame(frame);
}

function placeNames(box: HTMLElement, one: Kept, state: ApartNow, label: Label | null): void {
  const holder = box.querySelector(".s3-names");
  if (holder === null) return;
  const tags = [...holder.children].filter((tag): tag is HTMLElement => tag instanceof HTMLElement);
  if (one.widths.length !== tags.length || one.widths.some((wide) => !(wide > 0))) {
    one.widths = tags.map((tag) => tag.offsetWidth);
    one.tagged = [];
  }
  const avoid = label === null ? [] : [labelRect(label.spot, label.words.lines.length)];
  const near = state.held === null ? one.near : null;
  const spots = nameSpots(one.layout, one.placed, one.widths, state.blend, { skip: state.held, first: near, avoid });
  tags.forEach((tag, i) => {
    const spot = spots[i];
    if (spot === undefined) return;
    const close = near !== null && one.layout.pieces[i]?.id === near;
    const want = `${spot.x},${spot.y},${spot.opacity.toFixed(2)},${close}`;
    if (one.tagged[i] === want) return;
    one.tagged[i] = want;
    tag.style.transform = `translate(${spot.x}px, ${spot.y}px)`;
    tag.style.opacity = spot.opacity.toFixed(2);
    tag.classList.toggle("s3-near", close);
  });
}

function tick(box: HTMLElement): void {
  const one = kept.get(box);
  if (one === undefined) return;
  one.waiting = false;
  if (!one.how.open()) {
    forgetServer3d(box);
    return;
  }
  const now = Date.now();
  const still = one.how.still();
  const state = one.apart.step(now, still);
  if (!state.shown) {
    showBox(box, false, false);
    return;
  }
  if (one.drawn === "") panel(box, one, null);
  showBox(box, true, state.target > 0 || state.blend > 0.25);
  one.placed = placePieces(one.layout, { blend: state.blend, yaw: state.yaw, lift: state.lift, turnX: state.turnX, turnY: state.turnY, held: state.held, time: still ? 0 : now / 1000 });
  const scene = sceneFor(box, one);
  if (scene === null) {
    one.apart.shut();
    showBox(box, true, false);
    panel(box, one, null);
    return;
  }
  scene.show(one.layout, one.placed, state.blend);
  const lifted = state.held !== null && state.lift >= 0.5 ? state.held : null;
  const index = lifted === null ? -1 : one.layout.pieces.findIndex((piece) => piece.id === lifted);
  const words = lifted === null ? null : pieceWords(one.map, lifted);
  const label = words === null || index < 0 ? null : { words, spot: labelSpot(one.placed[index], one.layout.pieces[index].size * 1.25) };
  panel(box, one, label);
  placeNames(box, one, state, label);
  wake(box, one, state.moving);
}

function wake(box: HTMLElement, one: Kept, moving: boolean): void {
  if (one.waiting) return;
  if (one.timer !== null) clearTimeout(one.timer);
  one.timer = null;
  one.waiting = true;
  if (moving) requestAnimationFrame(() => tick(box));
  else one.timer = setTimeout(() => tick(box), watchMs);
}

export function drawServer3d(box: HTMLElement, map: ServerMap, signal: Signal, how: Server3dHow): boolean {
  const one = keptFor(box, map, how);
  if (one.scene === "failed") return false;
  warm(box, one);
  let taken = false;
  if (signal.kind === "aim") {
    one.hand = { x: signal.x, y: signal.y };
    if (!one.apart.apart()) return false;
    if (one.apart.held() === null) {
      const near = pieceAt(one.layout, one.placed, one.hand);
      if (near === one.near) return false;
      one.near = near;
    } else one.apart.aim(one.hand);
  } else if (signal.kind === "stretch") {
    one.apart.stretch(signal.zoom, signal.turn);
    taken = true;
  } else if (signal.kind === "stretch-end") one.apart.stretchEnd(how.now);
  else if (signal.kind === "grab") taken = one.apart.grab(one.apart.apart() ? pieceAt(one.layout, one.placed, one.hand) : null, one.hand);
  else if (signal.kind === "let-go") one.apart.letGo(how.now);
  else if (signal.kind === "rest") one.apart.rest();
  else return false;
  if (one.waiting && one.timer !== null) {
    clearTimeout(one.timer);
    one.timer = null;
    one.waiting = false;
  }
  wake(box, one, true);
  return taken;
}

function letGo(box: HTMLElement, scene: ServerScene): void {
  if (spare.get(box)?.scene !== scene) return;
  spare.delete(box);
  scene.dispose();
  if (kept.has(box)) return;
  render(null, box);
  box.classList.remove("s3-failed");
}

export function forgetServer3d(box: HTMLElement): void {
  const one = kept.get(box);
  if (one === undefined) return;
  if (one.timer !== null) clearTimeout(one.timer);
  kept.delete(box);
  showBox(box, false, false);
  if (one.scene !== null && one.scene !== "failed" && !one.scene.lost()) {
    const scene = one.scene;
    spare.set(box, { scene, timer: setTimeout(() => letGo(box, scene), keepSceneMs) });
    return;
  }
  if (one.scene !== null && one.scene !== "failed") one.scene.dispose();
  render(null, box);
  box.classList.remove("s3-failed");
}
