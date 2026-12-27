import { area, changeSettings, newMask, wasLike } from "./changes.js";
import { fullOf } from "./colours.js";
import type { Spot } from "./flat.js";
import { likeEmpty, type HoleSeen, type Look } from "./hole-state.js";
import { sheetScale, toPixel, type Sheet } from "./sheet.js";
import { closed } from "./trace.js";

export const stayedSettings = { taken: 0.66, bare: 0.72, more: 0.2, near: 0.42, far: 0.62, sectors: 24, share: 0.45, free: 13, bareFree: 10, bareLike: 0.95, full: 0.35, dark: 0.45, lost: 0.35, grey: 0.2, light: 0.7 } as const;

export function endsIn(hole: Spot, was: Sheet, is: Sheet, least: number = stayedSettings.free): boolean {
  const { near, far, sectors, share } = stayedSettings;
  const all = new Array<number>(sectors).fill(0);
  const hits = new Array<number>(sectors).fill(0);
  const [cx, cy] = [toPixel(hole.x), toPixel(hole.y)];
  const reach = far * sheetScale;
  for (let y = Math.max(0, Math.floor(cy - reach)); y <= Math.min(is.high - 1, Math.ceil(cy + reach)); y += 1) for (let x = Math.max(0, Math.floor(cx - reach)); x <= Math.min(is.wide - 1, Math.ceil(cx + reach)); x += 1) {
    const out = Math.hypot(x - cx, y - cy) / sheetScale;
    if (out < near || out > far) continue;
    const sector = Math.floor(((Math.atan2(y - cy, x - cx) / Math.PI + 1) / 2) * sectors) % sectors;
    const at = y * is.wide + x;
    all[sector] = (all[sector] as number) + 1;
    if (!wasLike(was, at, is.tone[at * 3] as number, is.tone[at * 3 + 1] as number, is.tone[at * 3 + 2] as number, changeSettings.changed)) hits[sector] = (hits[sector] as number) + 1;
  }
  const on = all.map((count, index) => count > 0 && (hits[index] as number) > count * share);
  let free = 0;
  let most = 0;
  for (let index = 0; index < 2 * sectors; index += 1) {
    free = on[index % sectors] ? 0 : free + 1;
    most = Math.max(most, Math.min(free, sectors));
  }
  return most >= least;
}

function plain({ tone, black }: Sheet, at: number): boolean {
  const [r, g, b] = [tone[at * 3] as number, tone[at * 3 + 1] as number, tone[at * 3 + 2] as number];
  return fullOf(r, g, b) < stayedSettings.grey && (black || Math.min(r, g, b) > stayedSettings.light);
}

function ownCells(before: Sheet, now: Sheet, mine: readonly Spot[]): Uint8Array {
  const { wide, high } = now;
  const mask = closed(newMask(before, now).map((one, at) => (one === 1 && !plain(now, at) ? 1 : 0)), wide, high, 2);
  const own = new Uint8Array(mask.length);
  const stack: number[] = [];
  const reach = Math.round(sheetScale * 0.6);
  for (const spot of mine) {
    const [cx, cy] = [Math.round(toPixel(spot.x)), Math.round(toPixel(spot.y))];
    for (let j = -reach; j <= reach; j += 1) for (let i = -reach; i <= reach; i += 1) {
      const at = (cy + j) * wide + cx + i;
      if (cy + j < 0 || cy + j >= high || cx + i < 0 || cx + i >= wide || mask[at] === 0 || own[at] === 1) continue;
      own[at] = 1;
      stack.push(at);
    }
  }
  while (stack.length > 0) {
    const at = stack.pop() as number;
    const x = at % wide;
    for (const next of [at - wide, at + wide, x > 0 ? at - 1 : -1, x < wide - 1 ? at + 1 : -1]) {
      if (next < 0 || next >= mask.length || mask[next] === 0 || own[next] === 1) continue;
      own[next] = 1;
      stack.push(next);
    }
  }
  return own;
}

function meets(own: Uint8Array, now: Sheet, hole: Spot): boolean {
  const reach = Math.round(sheetScale * 0.3);
  const [cx, cy] = [Math.round(toPixel(hole.x)), Math.round(toPixel(hole.y))];
  for (let j = -reach; j <= reach; j += 1) for (let i = -reach; i <= reach; i += 1) if (own[(cy + j) * now.wide + cx + i] === 1) return true;
  return false;
}

const busy = ({ tone, black }: Sheet, at: number): boolean => {
  const [r, g, b] = [tone[at * 3] as number, tone[at * 3 + 1] as number, tone[at * 3 + 2] as number];
  return fullOf(r, g, b) > stayedSettings.full || (!black && Math.max(r, g, b) < stayedSettings.dark);
};

function lostMore(before: Sheet, now: Sheet, own: Uint8Array, holes: readonly HoleSeen[]): boolean {
  const { wide, high } = now;
  const skip = new Uint8Array(wide * high);
  const reach = Math.round(sheetScale * 0.36);
  for (const hole of holes) {
    const [cx, cy] = [Math.round(toPixel(hole.x)), Math.round(toPixel(hole.y))];
    for (let j = -reach; j <= reach; j += 1) for (let i = -reach; i <= reach; i += 1) skip[(cy + j) * wide + cx + i] = 1;
  }
  let gone = 0;
  let came = 0;
  for (const at of newMask(before, now).entries()) {
    if (at[1] === 0 || skip[at[0]] === 1 || own[at[0]] === 1) continue;
    const [was, is] = [busy(before, at[0]), busy(now, at[0])];
    if (was && !is) gone += 1;
    if (!was && is) came += 1;
  }
  return area(gone) - area(came) > stayedSettings.lost;
}

export function allStayed(look: Look, before: Sheet, now: Sheet, holes: readonly HoleSeen[], mine: readonly string[], drawn: ReadonlySet<string>): boolean {
  const { taken, bare, more, free, bareFree, bareLike } = stayedSettings;
  const own = ownCells(before, now, holes.filter((hole) => mine.includes(hole.hole)));
  if (lostMore(before, now, own, holes)) return false;
  return holes.every((hole) => {
    if (hole.clear || mine.includes(hole.hole)) return true;
    const like = likeEmpty(look, now, hole);
    if (hole.empty) return like >= taken || !endsIn(hole, before, now) || meets(own, now, hole);
    if (drawn.has(hole.hole) && hole.filled && !hole.plain && !meets(own, now, hole)) return false;
    return like < bare || like - likeEmpty(look, before, hole) < more || !endsIn(hole, now, before, like >= bareLike ? bareFree : free);
  });
}
