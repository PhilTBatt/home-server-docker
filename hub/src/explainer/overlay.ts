import type { Film, State, Tag, Travel } from "./film.js";
import type { Place, Tone, Trail, V3 } from "./format.js";
import { basisOf, seen, type Basis } from "./lens.js";

export type P2 = [number, number];
export type Rect = { x: number; y: number; w: number; h: number };
export type Placed = Rect & { key: string; lines: string[]; side: "left" | "right" | "above" | "below" };
export type Anchor = { key: string; text: string; spots: P2[]; side?: Place };
export type Measure = (text: string) => number;

export const inks = { plate: "rgba(7, 13, 25, 0.66)", edge: "rgba(170, 208, 255, 0.30)", text: "#f3f7fd", line: "rgba(236, 244, 255, 0.86)", mark: "#7fe9ff", arrow: "#ffcf5c", dark: "rgba(5, 9, 18, 0.75)" };
export const tones: Readonly<Record<Tone, readonly [number, number, number]>> = { plain: [127, 233, 255], good: [116, 240, 162], bad: [255, 84, 66] };
const mixed = (a: readonly number[], b: readonly number[], t: number): number[] => a.map((one, k) => Math.round(one + ((b[k] as number) - one) * t));
export const family = "Sora, system-ui, sans-serif";

const inside = (rect: Rect, by = 0): Rect => ({ x: rect.x - by, y: rect.y - by, w: rect.w + by * 2, h: rect.h + by * 2 });
export const overlap = (a: Rect, b: Rect): number => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const turnOf = (a: P2, b: P2, c: P2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export const cross2 = (a: P2, b: P2, c: P2, d: P2): boolean => turnOf(a, b, c) * turnOf(a, b, d) < 0 && turnOf(c, d, a) * turnOf(c, d, b) < 0;
export const through = (a: P2, b: P2, rect: Rect): boolean => {
  const corner: P2[] = [[rect.x, rect.y], [rect.x + rect.w, rect.y], [rect.x + rect.w, rect.y + rect.h], [rect.x, rect.y + rect.h]];
  const within = (p: P2) => p[0] > rect.x && p[0] < rect.x + rect.w && p[1] > rect.y && p[1] < rect.y + rect.h;
  return within(a) || within(b) || corner.some((one, k) => cross2(a, b, one, corner[(k + 1) % 4] as P2));
};

export function tieOf(box: Placed, spot: P2): P2 {
  if (box.side === "left") return [box.x + box.w, Math.max(box.y + box.h * 0.25, Math.min(box.y + box.h * 0.75, spot[1]))];
  if (box.side === "right") return [box.x, Math.max(box.y + box.h * 0.25, Math.min(box.y + box.h * 0.75, spot[1]))];
  const x = Math.max(box.x + box.w * 0.2, Math.min(box.x + box.w * 0.8, spot[0]));
  return box.side === "above" ? [x, box.y + box.h] : [x, box.y];
}

export function wrapped(text: string, most: number, measure: Measure): string[] {
  if (measure(text) <= most) return [text];
  const words = text.split(" ");
  let best: string[] = [text];
  let least = Infinity;
  for (let at = 1; at < words.length; at += 1) {
    const two = [words.slice(0, at).join(" "), words.slice(at).join(" ")];
    const wide = Math.max(...two.map(measure));
    if (wide < least) {
      least = wide;
      best = two;
    }
  }
  return best;
}

function spread(wanted: { at: number; size: number }[], low: number, high: number, gap: number): number[] {
  const out = wanted.map((one) => one.at);
  for (let turn = 0; turn < 60; turn += 1) {
    let still = true;
    for (let k = 0; k < out.length; k += 1) {
      const size = (wanted[k] as { size: number }).size;
      out[k] = Math.max(low + size / 2, Math.min(high - size / 2, out[k] as number));
      if (k === 0) continue;
      const need = ((wanted[k - 1] as { size: number }).size + size) / 2 + gap;
      const short = need - ((out[k] as number) - (out[k - 1] as number));
      if (short > 0.05) {
        out[k - 1] = (out[k - 1] as number) - short / 2;
        out[k] = (out[k] as number) + short / 2;
        still = false;
      }
    }
    if (still) break;
  }
  return out;
}

export type Room = { width: number; height: number; font: number; title?: boolean };
const sides = ["left", "right", "above", "below"] as const;

export function layout(anchors: readonly Anchor[], matters: readonly Rect[], room: Room, measure: Measure): Placed[] {
  const count = anchors.length;
  if (count === 0) return [];
  const { width, height, font } = room;
  const pad = font * 0.6;
  const edge = font * 0.8;
  const gap = font * 1.5;
  const wide = width > height * 1.15;
  const most = wide ? width * 0.24 : width * 0.42;
  const spots = anchors.map((one) => one.spots[one.spots.length - 1] as P2);
  const boxes = anchors.map((one) => {
    const lines = wrapped(one.text, most, measure);
    return { lines, w: Math.max(...lines.map(measure)) + pad * 2, h: font * (0.75 + lines.length * 1.18) };
  });
  const clipped = matters.map((one) => ({ x: Math.max(0, one.x), y: Math.max(0, one.y), w: Math.min(width, one.x + one.w) - Math.max(0, one.x), h: Math.min(height, one.y + one.h) - Math.max(0, one.y) })).filter((one) => one.w > 0 && one.h > 0);
  const all = [...clipped, ...spots.map((one) => ({ x: one[0], y: one[1], w: 0, h: 0 }))];
  const rect = { x0: Math.min(...all.map((one) => one.x)), x1: Math.max(...all.map((one) => one.x + one.w)), y0: Math.min(...all.map((one) => one.y)), y1: Math.max(...all.map((one) => one.y + one.h)) };

  const arrange = (choice: readonly number[], swaps: readonly number[]): Placed[] => {
    const out: (Placed | null)[] = anchors.map(() => null);
    sides.forEach((side, which) => {
      const members = choice.map((one, k) => ({ one, k })).filter(({ one }) => one === which).map(({ k }) => k);
      if (members.length === 0) return;
      const upright = side === "left" || side === "right";
      members.sort((a, b) => (upright ? (spots[a] as P2)[1] - (spots[b] as P2)[1] : (spots[a] as P2)[0] - (spots[b] as P2)[0]));
      for (const at of swaps) if (at + 1 < members.length) [members[at], members[at + 1]] = [members[at + 1] as number, members[at] as number];
      const wanted = members.map((k) => (upright ? { at: (spots[k] as P2)[1], size: (boxes[k] as { h: number }).h } : { at: (spots[k] as P2)[0], size: (boxes[k] as { w: number }).w }));
      const set = spread(wanted, edge, (upright ? height : width) - edge, font * 0.45);
      members.forEach((k, at) => {
        const { w, h, lines } = boxes[k] as { w: number; h: number; lines: string[] };
        const middle = set[at] as number;
        const x = side === "left" ? Math.max(edge, rect.x0 - gap - w) : side === "right" ? Math.min(width - edge - w, rect.x1 + gap) : middle - w / 2;
        const y = side === "above" ? Math.max(edge, rect.y0 - gap - h) : side === "below" ? Math.min(height - edge - h, rect.y1 + gap) : middle - h / 2;
        out[k] = { key: (anchors[k] as Anchor).key, lines, side, x, y, w, h };
      });
    });
    return out as Placed[];
  };

  const cost = (placed: readonly Placed[]): number => {
    let sum = 0;
    placed.forEach((box, k) => {
      const anchor = anchors[k] as Anchor;
      const spot = spots[k] as P2;
      const tie = tieOf(box, spot);
      sum += Math.hypot(tie[0] - spot[0], tie[1] - spot[1]) / font;
      if (anchor.side !== undefined && anchor.side !== box.side) sum += 60;
      if (!wide && (box.side === "left" || box.side === "right")) sum += 3;
      if (wide && (box.side === "above" || box.side === "below") && anchor.side !== box.side) sum += 5;
      for (const one of clipped) sum += (overlap(inside(box, font * 0.2), one) / (box.w * box.h)) * 160;
      if (box.x < edge - 0.5 || box.y < edge - 0.5 || box.x + box.w > width - edge + 0.5 || box.y + box.h > height - edge + 0.5) sum += 400;
      for (const mine of anchor.spots) if (through(mine, mine, inside(box, font * 0.2))) sum += 500;
      placed.forEach((other, j) => {
        if (j === k) return;
        sum += (overlap(inside(box, font * 0.15), other) / (box.w * box.h)) * 900;
        const theirs = anchors[j] as Anchor;
        for (let at = 0; at < anchor.spots.length; at += 1) {
          const mine = anchor.spots[at] as P2;
          const their = theirs.spots[at] as P2;
          if (j > k && cross2(tieOf(box, mine), mine, tieOf(other, their), their)) sum += 700;
          if (through(tieOf(box, mine), mine, inside(other, font * 0.1))) sum += 500;
          if (Math.hypot(mine[0] - their[0], mine[1] - their[1]) > font * 0.8 && through(mine, mine, inside(other, font * 0.5))) sum += 300;
        }
      });
    });
    return sum;
  };

  let best: Placed[] | null = null;
  let least = Infinity;
  const options = count <= 4 || !wide || anchors.some((one) => one.side === "above" || one.side === "below") ? 4 : 2;
  const total = options ** count;
  const step = Math.max(1, Math.floor(total / (count > 4 ? 1200 : 5000)));
  for (let code = 0; code < total; code += step) {
    const choice: number[] = [];
    let left = code;
    for (let k = 0; k < count; k += 1) {
      choice.push(left % options);
      left = Math.floor(left / options);
    }
    for (const swaps of [[], [0], [1], [2]] as const) {
      const placed = arrange(choice, swaps);
      const sum = cost(placed) + swaps.length * 0.01;
      if (sum < least) {
        least = sum;
        best = placed;
      }
    }
  }
  return best ?? [];
}

export function curve(points: readonly V3[], each = 14): V3[] {
  if (points.length < 3) return Array.from({ length: each + 1 }, (_, k) => [0, 1, 2].map((axis) => (points[0]?.[axis] as number) + (((points[1]?.[axis] as number) - (points[0]?.[axis] as number)) * k) / each) as V3);
  const out: V3[] = [];
  for (let at = 0; at + 1 < points.length; at += 1) {
    const [a, b, c, d] = [points[Math.max(0, at - 1)], points[at], points[at + 1], points[Math.min(points.length - 1, at + 2)]] as [V3, V3, V3, V3];
    for (let k = at === 0 ? 0 : 1; k <= each; k += 1) {
      const t = k / each;
      out.push([0, 1, 2].map((axis) => {
        const [p, q, r, s] = [a[axis], b[axis], c[axis], d[axis]] as [number, number, number, number];
        return 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t);
      }) as V3);
    }
  }
  return out;
}

export function alongPath(path: readonly P2[], share: number): { at: P2; way: number } {
  const lengths = path.slice(1).map((point, k) => Math.hypot(point[0] - (path[k] as P2)[0], point[1] - (path[k] as P2)[1]));
  let left = Math.max(0, Math.min(1, share)) * lengths.reduce((sum, one) => sum + one, 0);
  for (let k = 0; k < lengths.length; k += 1) {
    const from = path[k] as P2;
    const to = path[k + 1] as P2;
    const long = lengths[k] as number;
    if (left <= long || k === lengths.length - 1) {
      const part = long === 0 ? 0 : Math.min(1, left / long);
      return { at: [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part], way: Math.atan2(to[1] - from[1], to[0] - from[0]) };
    }
    left -= long;
  }
  return { at: path[0] ?? [0, 0], way: 0 };
}

function paintTrail(ctx: CanvasRenderingContext2D, trail: Trail, path: readonly P2[], travel: Travel, font: number, width: number): void {
  const draw = (wide: number, colour: string) => {
    ctx.beginPath();
    path.forEach((point, k) => (k === 0 ? ctx.moveTo(point[0], point[1]) : ctx.lineTo(point[0], point[1])));
    ctx.strokeStyle = colour;
    ctx.lineWidth = wide;
    ctx.stroke();
  };
  ctx.save();
  if (trail.kind === "sound") {
    const count = 5;
    for (let k = 0; k < count; k += 1) {
      const share = (((travel.at * 0.55 + k / count) % 1) + 1) % 1;
      const { at, way } = alongPath(path, share);
      const r = font * (0.7 + share * 1.9);
      ctx.globalAlpha = travel.shown * Math.sin(share * Math.PI) ** 0.7;
      for (const [colour, wide] of [["rgba(90, 220, 255, 0.25)", 0.36], [inks.mark, 0.12]] as const) {
        ctx.strokeStyle = colour;
        ctx.lineWidth = font * wide;
        ctx.beginPath();
        ctx.arc(at[0] - Math.cos(way) * r, at[1] - Math.sin(way) * r, r, way - 0.72, way + 0.72);
        ctx.stroke();
      }
    }
  } else {
    ctx.globalAlpha = travel.shown;
    draw(font * 0.3, "rgba(90, 220, 255, 0.12)");
    draw(Math.max(1, font * 0.07), "rgba(150, 226, 255, 0.55)");
    if (trail.kind === "signal") {
      const count = 7;
      for (let k = 0; k < count; k += 1) {
        const share = (((travel.at * 0.42 + k / count) % 1) + 1) % 1;
        const { at } = alongPath(path, share);
        const near = Math.min(1, Math.min(share, 1 - share) * 9);
        for (const [r, colour] of [[0.62, "rgba(90, 220, 255, 0.20)"], [0.36, "rgba(140, 235, 255, 0.55)"], [0.18, "#ffffff"]] as const) {
          ctx.globalAlpha = travel.shown * near;
          ctx.fillStyle = colour;
          ctx.beginPath();
          ctx.arc(at[0], at[1], font * r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else {
      const { at: spot } = alongPath(path, travel.share);
      const text = trail.text ?? trail.name;
      ctx.font = `600 ${font}px ${family}`;
      const wide = ctx.measureText(text).width + font * 1.3;
      const edge = wide / 2 + font * 0.5;
      const at: P2 = [spot[0] < 0 || spot[0] > width || width < edge * 2 ? spot[0] : Math.max(edge, Math.min(width - edge, spot[0])), spot[1]];
      ctx.beginPath();
      ctx.roundRect(at[0] - wide / 2, at[1] - font * 0.95, wide, font * 1.9, font * 0.95);
      ctx.fillStyle = "#dff6ff";
      ctx.shadowColor = "rgba(90, 220, 255, 0.8)";
      ctx.shadowBlur = font * 0.9;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#0b1a2c";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, at[0], at[1] + font * 0.04);
    }
  }
  ctx.restore();
}

const corner = (box: { min: V3; max: V3 }): V3[] => Array.from({ length: 8 }, (_, k) => [k & 1 ? box.max[0] : box.min[0], k & 2 ? box.max[1] : box.min[1], k & 4 ? box.max[2] : box.min[2]] as V3);

export function rectOn(basis: Basis, box: { min: V3; max: V3 }, width: number, height: number): Rect {
  const points = corner(box).map((one) => seen(basis, one, width / height));
  const xs = points.map((one) => one.x * width);
  const ys = points.map((one) => one.y * height);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export type Overlay = ReturnType<typeof createOverlay>;

export function createOverlay(film: Film) {
  const kept = new Map<string, Placed[]>();

  const placedFor = (at: number, room: Room, measure: Measure): Placed[] => {
    const key = `${at}:${room.width}:${room.height}:${room.font.toFixed(1)}`;
    const known = kept.get(key);
    if (known !== undefined) return known;
    if (kept.size > 200) kept.clear();
    const beat = film.beats[at];
    if (beat === undefined || (beat.moment.labels?.length ?? 0) === 0) return [];
    const frame = { aspect: room.width / room.height };
    const states = [Math.max(beat.settled, beat.act[0]), (beat.settled + beat.seconds) / 2, beat.seconds - 0.05].map((into) => film.at(beat.from + Math.min(into, beat.seconds - 0.01), frame));
    const on = (state: State, tag: Tag): P2 => {
      const spot = seen(basisOf(state.pose), tag.point, frame.aspect);
      return [spot.x * room.width, spot.y * room.height];
    };
    const last = states[states.length - 1] as State;
    const anchors: Anchor[] = last.tags.map((tag, k) => ({ key: tag.key, text: tag.text, spots: states.map((state) => on(state, state.tags[k] as Tag)), ...(tag.side === undefined ? {} : { side: tag.side }) }));
    const matter = new Set([...(beat.moment.labels ?? []).map((one) => one.on), ...(beat.moment.light ?? []), ...(beat.moment.arrows ?? []).map((one) => one.on)]);
    const basis = basisOf(last.pose);
    const rects = [...matter].map((id) => film.boxAt(last, id)).filter((one): one is { min: V3; max: V3 } => one !== null).map((box) => rectOn(basis, box, room.width, room.height)).filter((one) => one.w * one.h < room.width * room.height * 0.3);
    for (const pointer of last.pointers) {
      const points = pointer.path.map((point) => seen(basis, point, frame.aspect));
      const xs = points.map((one) => one.x * room.width);
      const ys = points.map((one) => one.y * room.height);
      rects.push({ x: Math.min(...xs) - room.font * 0.4, y: Math.min(...ys) - room.font * 0.4, w: Math.max(...xs) - Math.min(...xs) + room.font * 0.8, h: Math.max(...ys) - Math.min(...ys) + room.font * 0.8 });
    }
    const made = layout(anchors, rects, room, measure);
    kept.set(key, made);
    return made;
  };

  const plate = (ctx: CanvasRenderingContext2D, box: Rect, r: number) => {
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, r);
  };

  function paint(ctx: CanvasRenderingContext2D, state: State, room: Room): void {
    const { width, height, font } = room;
    const basis = basisOf(state.pose);
    const aspect = width / height;
    const spot = (point: V3): P2 => {
      const one = seen(basis, point, aspect);
      return [one.x * width, one.y * height];
    };
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const travel of state.travels) {
      const trail = film.explanation.trails.find((one) => one.id === travel.id);
      if (trail === undefined) continue;
      const path = curve(trail.through).map(spot);
      paintTrail(ctx, trail, path, travel, font, room.width);
    }
    for (const drawing of state.drawings) {
      const points = drawing.points.map(spot);
      const long = points.length - 1;
      const reach = drawing.shown * long;
      ctx.beginPath();
      points.forEach((point, k) => {
        if (k === 0) return ctx.moveTo(point[0], point[1]);
        if (k <= reach) return ctx.lineTo(point[0], point[1]);
        if (k - 1 < reach) {
          const before = points[k - 1] as P2;
          const share = reach - (k - 1);
          ctx.lineTo(before[0] + (point[0] - before[0]) * share, before[1] + (point[1] - before[1]) * share);
        }
      });
      ctx.globalAlpha = Math.min(1, drawing.shown * 2);
      const colour = mixed(tones[drawing.was], tones[drawing.tone], drawing.turned);
      for (const [ink, wide] of [[`rgba(${colour.join(", ")}, 0.34)`, font * 0.5], [inks.dark, Math.max(3.5, font * 0.24)], [`rgb(${colour.join(", ")})`, Math.max(1.6, font * 0.14)]] as const) {
        ctx.strokeStyle = ink;
        ctx.lineWidth = wide;
        ctx.stroke();
      }
    }
    for (const pointer of state.pointers) {
      if (pointer.shown <= 0) continue;
      const all = pointer.path.map(spot);
      const lengths = all.slice(1).map((point, k) => Math.hypot(point[0] - (all[k] as P2)[0], point[1] - (all[k] as P2)[1]));
      const total = lengths.reduce((sum, one) => sum + one, 0);
      let left = total * Math.max(0.12, pointer.shown);
      const points: P2[] = [all[0] as P2];
      for (let k = 0; k < lengths.length && left > 0; k += 1) {
        const from = all[k] as P2;
        const to = all[k + 1] as P2;
        const share = Math.min(1, left / Math.max(1e-6, lengths[k] as number));
        points.push([from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share]);
        left -= lengths[k] as number;
      }
      const tip = points[points.length - 1] as P2;
      const back = points[Math.max(0, points.length - 3)] as P2;
      const angle = Math.atan2(tip[1] - back[1], tip[0] - back[0]);
      const size = font * 0.62;
      const head: P2[] = [[tip[0] + Math.cos(angle) * size * 0.7, tip[1] + Math.sin(angle) * size * 0.7], [tip[0] - Math.cos(angle - 0.62) * size, tip[1] - Math.sin(angle - 0.62) * size], [tip[0] - Math.cos(angle + 0.62) * size, tip[1] - Math.sin(angle + 0.62) * size]];
      ctx.globalAlpha = Math.min(1, pointer.shown * 1.6);
      for (const [colour, more] of [[inks.dark, font * 0.22], [pointer.tone === "plain" ? inks.arrow : `rgb(${tones[pointer.tone].join(", ")})`, 0]] as const) {
        ctx.strokeStyle = colour;
        ctx.fillStyle = colour;
        ctx.lineWidth = font * 0.2 + more;
        ctx.beginPath();
        points.forEach((point, k) => (k === 0 ? ctx.moveTo(point[0], point[1]) : ctx.lineTo(point[0], point[1])));
        ctx.stroke();
        ctx.beginPath();
        head.forEach((point, k) => (k === 0 ? ctx.moveTo(point[0], point[1]) : ctx.lineTo(point[0], point[1])));
        ctx.closePath();
        ctx.lineWidth = more;
        if (more > 0) ctx.stroke();
        ctx.fill();
      }
    }
    if (room.title === true && state.beat.at === 0) {
      const shown = Math.min(1, Math.max(0, (state.into - 0.5) / 0.7)) * Math.min(1, Math.max(0, (state.beat.seconds - 0.7 - state.into) / 0.6));
      const lines = wrapped(film.explanation.name, width * 0.4, (text) => {
        ctx.font = `600 ${font * 1.9}px ${family}`;
        return ctx.measureText(text).width;
      });
      ctx.globalAlpha = shown;
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
      ctx.shadowBlur = font;
      lines.forEach((line, k) => ctx.fillText(line, font * 2.4, font * (3.6 + k * 2.3)));
      ctx.shadowBlur = 0;
    }
    if (state.tags.some((tag) => tag.shown > 0)) {
      ctx.font = `600 ${font}px ${family}`;
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      const measure: Measure = (text) => ctx.measureText(text).width;
      const now = placedFor(state.beat.at, room, measure);
      const before = placedFor(state.beat.at - 1, room, measure);
      const share = state.beat.settled <= 0 ? 1 : Math.min(1, state.into / Math.max(0.01, state.beat.settled));
      const eased = share * share * (3 - 2 * share);
      const boxes = now.map((box) => {
        const was = before.find((one) => one.key === box.key);
        return was === undefined || eased >= 1 ? box : { ...box, x: was.x + (box.x - was.x) * eased, y: was.y + (box.y - was.y) * eased, side: eased < 0.5 ? was.side : box.side };
      });
      state.tags.forEach((tag, k) => {
        const box = boxes[k];
        if (box === undefined || tag.shown <= 0) return;
        const point = spot(tag.point);
        const tie = tieOf(box, point);
        ctx.globalAlpha = tag.shown;
        const reach: P2 = [tie[0] + (point[0] - tie[0]) * tag.shown, tie[1] + (point[1] - tie[1]) * tag.shown];
        for (const [colour, wide] of [[inks.dark, font * 0.2], [inks.line, Math.max(1.2, font * 0.075)]] as const) {
          ctx.strokeStyle = colour;
          ctx.lineWidth = wide;
          ctx.beginPath();
          ctx.moveTo(tie[0], tie[1]);
          ctx.lineTo(reach[0], reach[1]);
          ctx.stroke();
        }
        ctx.fillStyle = inks.dark;
        ctx.beginPath();
        ctx.arc(reach[0], reach[1], font * 0.27, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = inks.line;
        ctx.beginPath();
        ctx.arc(reach[0], reach[1], font * 0.17, 0, Math.PI * 2);
        ctx.fill();
      });
      state.tags.forEach((tag, k) => {
        const box = boxes[k];
        if (box === undefined || tag.shown <= 0) return;
        ctx.globalAlpha = tag.shown;
        plate(ctx, box, font * 0.42);
        ctx.fillStyle = inks.plate;
        ctx.fill();
        ctx.strokeStyle = inks.edge;
        ctx.lineWidth = Math.max(1, font * 0.05);
        ctx.stroke();
        ctx.fillStyle = inks.text;
        box.lines.forEach((line, at) => ctx.fillText(line, box.x + box.w / 2, box.y + box.h / 2 + (at - (box.lines.length - 1) / 2) * font * 1.18 + font * 0.04));
      });
    }
    ctx.restore();
  }

  return { paint, placedFor };
}

export function twoLines(text: string, most: number, measure: Measure): string[] {
  if (measure(text) <= most) return [text];
  const words = text.split(" ");
  let best: string[] = [text];
  let least = Infinity;
  for (let at = 1; at < words.length; at += 1) {
    const two = [words.slice(0, at).join(" "), words.slice(at).join(" ")];
    const wide = Math.max(measure(two[0] as string), measure(two[1] as string) * 0.985);
    if (wide < least) {
      least = wide;
      best = two;
    }
  }
  return best;
}

export function paintCaption(ctx: CanvasRenderingContext2D, text: string | null, box: Rect, shown = 1): void {
  ctx.save();
  ctx.fillStyle = "#070b14";
  ctx.fillRect(box.x, box.y, box.w, box.h);
  if (text !== null && text !== "") {
    let font = box.h * 0.29;
    ctx.font = `500 ${font}px ${family}`;
    const measure: Measure = (one) => ctx.measureText(one).width;
    let lines = twoLines(text, box.w * 0.9, measure);
    const wide = Math.max(...lines.map(measure));
    if (wide > box.w * 0.94) {
      font *= (box.w * 0.94) / wide;
      ctx.font = `500 ${font}px ${family}`;
      lines = twoLines(text, box.w * 0.94, measure);
    }
    ctx.globalAlpha = shown;
    ctx.fillStyle = "#eef3fb";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    lines.forEach((line, k) => ctx.fillText(line, box.x + box.w / 2, box.y + box.h / 2 + (k - (lines.length - 1) / 2) * font * 1.3));
  }
  ctx.restore();
}
