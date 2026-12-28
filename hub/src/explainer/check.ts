import type { Solid3 } from "../forge/engine.js";
import type { Mat } from "../forge/pose.js";
import type { Film, State } from "./film.js";
import type { V3 } from "./format.js";
import { overlap, tieOf, cross2, createOverlay, type Placed } from "./overlay.js";
import { between, seen, basisOf, swing } from "./lens.js";

export type Found = { moment: string; words: string; asked?: true };
export const screens = [{ name: "a wide screen", width: 1920, height: 944 }, { name: "a phone on its side", width: 860, height: 400 }, { name: "a phone upright", width: 412, height: 470 }] as const;
export const fontFor = (width: number, height: number): number => Math.max(12.5, height * (width > height * 1.15 ? 0.03 : 0.028));
const roughWidth = (font: number) => (text: string): number => text.length * font * 0.6;
const swingMost = 34;

export function labelsIn(film: Film): Found[] {
  const out: Found[] = [];
  for (const screen of screens) {
    const font = fontFor(screen.width, screen.height);
    const overlay = createOverlay(film);
    const room = { width: screen.width, height: screen.height, font };
    for (const beat of film.beats) {
      const labels = beat.moment.labels ?? [];
      if (labels.length === 0) continue;
      const placed = overlay.placedFor(beat.at, room, roughWidth(font));
      const say = (words: string) => out.push({ moment: beat.moment.id, words: `On ${screen.name}, ${words}` });
      placed.forEach((box, k) => {
        const text = labels[k]?.text ?? "";
        if (box.x < 0 || box.y < 0 || box.x + box.w > room.width || box.y + box.h > room.height) say(`the label '${text}' is off the picture.`);
        placed.forEach((other, j) => {
          if (j > k && overlap(box, other) > 1) say(`the labels '${text}' and '${labels[j]?.text ?? ""}' are on top of each other.`);
        });
      });
      for (const into of [beat.settled, (beat.settled + beat.seconds) / 2, beat.seconds - 0.05]) {
        const state = film.at(beat.from + into, { aspect: room.width / room.height });
        const spots = state.tags.map((tag) => {
          const one = seen(basisOf(state.pose), tag.point, room.width / room.height);
          return [one.x * room.width, one.y * room.height] as [number, number];
        });
        spots.forEach((spot, k) => {
          if (spot[0] < -2 || spot[1] < -2 || spot[0] > room.width + 2 || spot[1] > room.height + 2) say(`'${labels[k]?.text ?? ""}' points at something out of the picture.`);
          for (let j = k + 1; j < spots.length; j += 1) if (cross2(tieOf(placed[k] as Placed, spot), spot, tieOf(placed[j] as Placed, spots[j] as [number, number]), spots[j] as [number, number])) say(`the lines from '${labels[k]?.text ?? ""}' and '${labels[j]?.text ?? ""}' cross.`);
        });
      }
    }
  }
  return out.filter((one, k) => out.findIndex((other) => other.moment === one.moment && other.words === one.words) === k);
}

export function offIn(film: Film): Found[] {
  const out: Found[] = [];
  for (const screen of screens) {
    const font = fontFor(screen.width, screen.height);
    const aspect = screen.width / screen.height;
    for (const beat of film.beats) {
      const state = film.at(beat.from + beat.seconds - 0.4, { aspect });
      const basis = basisOf(state.pose);
      const outside = (point: V3, tall = 0): boolean => {
        const spot = seen(basis, point, aspect);
        return spot.x * screen.width < -2 || spot.x * screen.width > screen.width + 2 || spot.y * screen.height < tall - 2 || spot.y * screen.height > screen.height - tall + 2;
      };
      state.pointers.forEach((pointer, k) => {
        if (pointer.path.some((point) => outside(point))) out.push({ moment: beat.moment.id, words: `On ${screen.name}, arrow ${k + 1} runs out of the picture.` });
      });
      for (const travel of state.travels) {
        const trail = film.explanation.trails.find((one) => one.id === travel.id);
        if (trail?.kind !== "words" || beat.moment.trails?.some((one) => one.id === trail.id) !== true) continue;
        if (outside(trail.through[trail.through.length - 1] as V3, font * 0.95)) out.push({ moment: beat.moment.id, words: `On ${screen.name}, '${trail.text ?? trail.name}' ends up out of the picture.` });
      }
    }
  }
  return out;
}

export function cameraIn(film: Film): Found[] {
  const out: Found[] = [];
  film.beats.forEach((beat, k) => {
    if (k === 0) return;
    const from = film.restPose(k - 1, { aspect: 2 });
    const to = film.restPose(k, { aspect: 2 });
    let most = 0;
    for (let step = 0; step < 40; step += 1) {
      const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
      most = Math.max(most, swing(between(from, to, ease(step / 40)), between(from, to, ease((step + 1) / 40))) / (beat.settled / 40));
    }
    if (most > swingMost) out.push({ moment: beat.moment.id, words: `The camera swings at ${Math.round(most)} degrees a second: ${swingMost} is the most that's easy to watch.` });
  });
  return out;
}

export function timesIn(film: Film): Found[] {
  const out: Found[] = [];
  for (const beat of film.beats) {
    const state = film.at(beat.from + beat.seconds - 0.5, { aspect: 2 });
    for (const tag of state.tags) if (tag.shown < 0.5) out.push({ moment: beat.moment.id, words: `The label '${tag.text}' comes in too late to read: give it a 'say' that's earlier in the words, or the moment more seconds.` });
    if (beat.moment.run !== undefined && beat.moment.run.to > beat.run.reach + 0.02) out.push({ moment: beat.moment.id, words: `'${beat.moment.run.name}' is asked to run to ${beat.moment.run.to}, and it stops at ${beat.run.reach.toFixed(2)}: ${film.stage(beat.moment.run.name).worked.stop?.say ?? ""} That's right if it's meant to be stuck.`, ...(beat.run.from === beat.run.to ? {} : { asked: true as const }) });
  }
  return out;
}

export function coilsIn(film: Film): Found[] {
  const out: Found[] = [];
  for (const coil of film.explanation.coils) {
    let least = Infinity;
    let where = "";
    for (const beat of film.beats) for (let k = 0; k <= 30; k += 1) {
      const state = film.at(beat.from + (beat.seconds * k) / 30, { aspect: 2 });
      const now = state.coils.find((one) => one.id === coil.id);
      if (now === undefined) continue;
      const long = Math.hypot(now.to[0] - now.from[0], now.to[1] - now.from[1], now.to[2] - now.from[2]);
      if (long < least) {
        least = long;
        where = beat.moment.id;
      }
    }
    const solid = coil.turns * coil.wire;
    if (least < solid) out.push({ moment: where, words: `${coil.name} is squashed to ${least.toFixed(1)} mm, and its ${coil.turns} turns of ${coil.wire} mm wire take up ${solid.toFixed(1)}.` });
  }
  return out;
}

export function throughIn(film: Film, solidOf: (state: State, shape: string) => Solid3 | null, touch = 0.03): Found[] {
  const out: Found[] = [];
  const nameOf = (id: string) => film.design.parts.find((one) => one.id === id)?.name ?? id;
  for (const beat of film.beats) {
    const before = film.beats[beat.at - 1]?.moment.apart?.length ?? 0;
    if ((beat.moment.apart?.length ?? 0) === 0 && before === 0) continue;
    const told = new Set<string>();
    const count = Math.max(24, Math.ceil((beat.act[1] - beat.act[0]) * 16));
    let last: Record<string, string> = {};
    for (let k = 0; k <= count; k += 1) {
      const state = film.at(beat.from + beat.act[0] + ((beat.act[1] - beat.act[0]) * k) / count, { aspect: 2 });
      const shown = state.parts.filter((part) => part.seen > 0.3);
      const now = Object.fromEntries(shown.map((part) => [part.id, part.pose.map((one) => one.toFixed(3)).join()]));
      const moving = shown.filter((part) => last[part.id] !== undefined && last[part.id] !== now[part.id]);
      last = now;
      for (const one of moving) for (const other of shown) {
        if (other.id === one.id || (moving.includes(other) && other.id < one.id)) continue;
        const key = [one.id, other.id].sort().join("|");
        if (told.has(key)) continue;
        const a = solidOf(state, one.shape);
        const b = solidOf(state, other.shape);
        if (a === null || b === null) continue;
        const placedA = a.transform(one.pose as Mat);
        const placedB = b.transform(other.pose as Mat);
        const both = placedA.intersect(placedB);
        const volume = both.isEmpty() ? 0 : both.volume();
        for (const thing of [placedA, placedB, both]) thing.delete();
        if (volume > touch) {
          told.add(key);
          out.push({ moment: beat.moment.id, words: `${nameOf(one.id)} goes through ${nameOf(other.id)} as things come apart.` });
        }
      }
    }
  }
  return out;
}

export function allIn(film: Film, solidOf: ((state: State, shape: string) => Solid3 | null) | null): Found[] {
  return [...cameraIn(film), ...timesIn(film), ...labelsIn(film), ...offIn(film), ...coilsIn(film), ...(solidOf === null ? [] : throughIn(film, solidOf))];
}
