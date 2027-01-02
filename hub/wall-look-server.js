// @ts-check
import { ease, lookTheme, mix, noiseFrom } from "./wall-look-pen.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").Point} Point */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */
/** @typedef {{ id: string, district: string, state?: string, tall?: number | null, lit?: number | null, name?: string | null }} Building */
/** @typedef {{ name: string, says: string, share: number, tone: string, cut?: boolean }} Band */
/** @typedef {{ head: string, under: string, bands: Band[] }} Split */
/** @typedef {{ name: string, size: number, sparks: number, top: boolean, shield: boolean }} RingDevice */

const turn = Math.PI * 2;
/** @type {Readonly<Record<string, readonly [number, number, number, number, number]>>} */
export const plots = {
  jarvis: [-5.1, -5.1, 1.8, 1.8, 5.2],
  kokoro: [-2.3, -5.1, 1.4, 1.4, 3.3],
  whisper: [-5.1, -2.4, 1.5, 1.5, 3.9],
  ears: [-2.7, -2.8, 1.2, 1.2, 1.7],
  piper: [-1.2, -2.7, 1, 1, 1],
  openwakeword: [-2.9, -1.2, 1.1, 1, 1],
  jellyfin: [2.4, -5.1, 2.6, 2, 2.6],
  seerr: [0.8, -5, 1.1, 1.1, 1.8],
  qbittorrent: [0.8, -2.6, 1.5, 1.5, 1.8],
  sonarr: [2.9, -2.4, 1.1, 1.1, 1.4],
  radarr: [4.4, -2.4, 0.9, 0.9, 1],
  prowlarr: [2.9, -0.9, 0.9, 0.8, 0.7],
  byparr: [4.3, -1, 1, 0.9, 1.1],
  beszel: [-5, 1, 1.1, 1.1, 2.4],
  kuma: [-2.6, 1.2, 1.2, 1.2, 1.4],
  "beszel-agent": [-4.8, 3.7, 1, 1, 0.9],
  api: [0.4, 1, 1.6, 1.6, 2],
  caddy: [2.7, 1, 1.1, 1.1, 1.1],
  homepage: [4.3, 1.1, 1, 1, 0.9],
  adguard: [0.5, 3.6, 1.4, 1.3, 1.3],
  mcp: [3.2, 3.8, 1.5, 1, 0.8],
};
/** @type {readonly (readonly [number, number, number, number, number])[]} */
const spare = [[-2.7, 3.8, 1, 1, 1], [-4, 2.5, 0.8, 0.8, 0.8], [2.1, 2.7, 0.9, 0.9, 0.8], [5, 4.6, 0.8, 0.8, 0.8]];
/** @type {Readonly<Record<string, string>>} */
const districtTone = { voice: "voice", media: "media", watch: "watch", civic: "civic" };
export const stageSeconds = 1.15;
const firstStageAt = 0.9;
export const mostNamed = 4;
const labelX = 1560;
const restingTurn = 0.76;

/** @param {Building[]} buildings @returns {{ one: Building, x: number, y: number, w: number, d: number, h: number, win: number }[]} */
export function laid(buildings) {
  let extra = 0;
  return buildings.flatMap((one, i) => {
    const plot = plots[one.id] ?? spare[extra++];
    if (plot === undefined) return [];
    const [x, y, w, d, base] = plot;
    return [{ one, x, y, w, d, h: typeof one.tall === "number" ? 0.55 + one.tall * 4.65 : base, win: i + 1 }];
  });
}

/** @param {Pen} pen @param {LookFrame} f @param {boolean} still */
function ground(pen, f, still) {
  pen.camera(restingTurn + (still ? 0 : 0.06 * Math.sin(f.t * 0.3)) + f.spin, 0.6, 47, 1275, 585);
  pen.begin();
  pen.box(-6, -6, -0.55, 12, 12, 0.55, "slab", { L: -2, fl: 0.8 });
  pen.wire([[-0.25, -6, 0.03], [-0.25, 6, 0.03]], "jarvis", 2, { L: -1, a: 0.6 });
  pen.wire([[-6, -0.25, 0.03], [6, -0.25, 0.03]], "jarvis", 2, { L: -1, a: 0.6 });
  for (let q = 0; q < 5; q++) {
    const at = (((still ? 0 : f.t) * 0.16 + q / 5 + 0.07) % 1) * 12 - 6;
    pen.ball(q % 2 ? [at, -0.25, 0.15] : [-0.25, at, 0.15], 0.06, "next", { glow: 12, L: 1 });
  }
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>} draw */
function city(pen, f, draw) {
  const all = laid(draw.buildings);
  pen.lamp(1270, 590, 640, "jarvis", 0.14 * f.a);
  ground(pen, f, false);
  for (const { one, x, y, w, d, h, win } of all) {
    const bad = one.state === "down" || one.state === "unwell";
    const dark = bad || one.state === "off" || one.state === "unknown";
    const tone = bad ? "bad" : one.state === "unknown" ? "slab" : (districtTone[one.district] ?? "slab");
    pen.box(x, y, 0, w, d, h, tone, { win: dark ? 0 : win, lit: typeof one.lit === "number" ? 0.16 + one.lit * 0.6 : 0.52, hot: bad ? 0.5 + 0.5 * Math.sin(f.t * 3) : 0, fl: one.state === "off" || one.state === "unknown" ? 0.45 : 1, ed: one.state === "off" || one.state === "unknown" ? 0.5 : 0.95 });
  }
  pen.end(f.a);
  const named = all.filter(({ one }) => typeof one.name === "string" && one.name !== "").map((place) => ({ place, box: pen.around(place.x, place.y, 0, place.w, place.d, place.h) }));
  const across = (/** @type {{ x: number, y: number, w: number, d: number }} */ one) => (one.x + one.w / 2) * Math.cos(restingTurn + f.spin) - (one.y + one.d / 2) * Math.sin(restingTurn + f.spin);
  const shown = named.slice(0, named.length > mostNamed ? mostNamed - 1 : mostNamed).sort((a, b) => across(a.place) - across(b.place));
  const lines = shown.length + (named.length > shown.length ? 1 : 0);
  shown.forEach(({ place, box }, i) => {
    const y = (lines > 2 ? 206 : 262) + i * (lines > 2 ? 54 : 92);
    const from = box[0] + Math.min(box[2] / 2 - 8, Math.max(8 - box[2] / 2, labelX - 46 - box[0]));
    pen.lock(box[0], box[1], box[2], box[3], "bad", f.a, f.a);
    pen.line([[from, box[1] - box[3] / 2], [labelX - 46, y], [labelX - 14, y]], "bad", 2.4, f.a, { flat: 1 });
    pen.text(pen.clip(place.one.name ?? "", 1824 - labelX, 38, 700), labelX, y, 38, "bad", f.a, "left", 700);
  });
  if (named.length > shown.length) pen.text(`and ${named.length - shown.length} more`, labelX, 206 + shown.length * 54, 34, "bad", f.a, "left", 600);
}

/** @type {{ since: number | null, done: boolean }} */
const building = { since: null, done: false };

/** @param {LookFrame} f @returns {number} */
function stagesUp(f) {
  if (f.still) return Infinity;
  if (building.since === null || f.a < 0.2 || f.t < building.since) building.since = f.t;
  return (f.t - building.since - firstStageAt) / stageSeconds;
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>} draw */
function growth(pen, f, draw) {
  const at = stagesUp(f);
  /** @type {Map<string, number>} */
  const stageOf = new Map();
  draw.stages.forEach((/** @type {{ adds: string[] }} */ stage, /** @type {number} */ i) => stage.adds.forEach((id) => stageOf.set(id, i)));
  const last = draw.stages.length - 1;
  pen.lamp(1270, 590, 640, "civic", 0.14 * f.a);
  ground(pen, f, true);
  for (const { one, x, y, w, d, h, win } of laid(draw.buildings)) {
    const up = ease(Math.min(1, (at - (stageOf.get(one.id) ?? last)) * 1.4));
    if (up < 0.02) continue;
    pen.box(x, y, 0, w, d, Math.max(0.05, h * up), districtTone[one.district] ?? "slab", { win, hot: up < 1 ? 1 : 0 });
  }
  pen.end(f.a);
  const now = draw.stages[Math.max(0, Math.min(last, Math.floor(at)))];
  pen.text(now.when, 1824, 214, 42, "next", f.a, "right", 700);
  pen.text(pen.clip(now.name, 410, 40, 600), 1824, 264, 40, lookTheme.ink, f.a, "right", 600);
  building.done = at >= last + 1;
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>} draw */
function code(pen, f, draw) {
  const best = Math.max(1, ...draw.days.map((/** @type {number | null} */ count) => count ?? 0));
  const weeks = draw.days.length / 7;
  pen.camera(0.62 + f.spin, 0.62, 50, 1265, 590);
  pen.lamp(1265, 590, 620, "watch", 0.14 * f.a);
  pen.begin();
  pen.box(-8.3, -3.8, -0.3, 16.6, 7.6, 0.3, "slab", { L: -2, fl: 0.7 });
  /** @type {number[]} */
  const tall = draw.days.map((/** @type {number | null} */ count) => (count === null || count === 0 ? 0 : 0.25 + 4.35 * (count / best) ** 0.75));
  tall.forEach((full, i) => {
    if (draw.days[i] === null) return;
    const week = Math.floor(i / 7), day = i % 7;
    const x = -8 + week + 0.1, y = -3.5 + day + 0.1;
    const h = full * ease(f.a * 1.6 - week * 0.035);
    if (h < 0.05) {
      pen.face([[x, y, 0.03], [x + 0.8, y, 0.03], [x + 0.8, y + 0.8, 0.03], [x, y + 0.8, 0.03]], "civic", { L: -1, ed: 0.5, fl: 0.5, plain: 1 });
      return;
    }
    pen.box(x, y, 0, 0.8, 0.8, h, i === draw.best?.at ? "next" : h > 1.7 ? "watch" : h > 0.75 ? "jarvis" : "civic", { ed: 0.9, plain: 1 });
  });
  pen.end(f.a);
  for (const [week, name] of draw.months) {
    if (week >= weeks) continue;
    const [x, y] = pen.project([-8 + week + 0.5, 4.5, 0]);
    pen.text(name, x - 10, y + 26, 34, lookTheme.soft, f.a, "center", 500);
  }
  if (draw.best === null) return;
  const { at, when, says } = draw.best;
  const [x, y] = pen.project([-8 + Math.floor(at / 7) + 0.5, -3.5 + (at % 7) + 0.5, tall[at]]);
  const half = Math.max(pen.wide(when, 40, 700), pen.wide(says, 32, 500, true)) / 2 + 6;
  const to = Math.max(700 + half, Math.min(1824 - half, x));
  pen.text(when, to, Math.max(200, y - 84), 40, "next", f.a, "center", 700);
  pen.text(says, to, Math.max(240, y - 44), 32, lookTheme.ink, f.a, "center", 500, true);
}

/** @param {number} at @returns {number} */
function beat(at) {
  return at > 0.4 && at < 0.43 ? 14 : at > 0.43 && at < 0.47 ? -78 : at > 0.47 && at < 0.5 ? 34 : at > 0.6 && at < 0.7 ? -14 * Math.sin((at - 0.6) * 31.4) : 0;
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>} draw */
function health(pen, f, draw) {
  const { a, t } = f;
  const whole = 1 - ease(pen.scatter * 1.5);
  draw.dials.forEach((/** @type {{ name: string, says: string, share: number, tone: string }} */ dial, /** @type {number} */ j) => {
    const x = 1254 + (j - (draw.dials.length - 1) / 2) * 276;
    pen.dial(x, 330, 108, dial.share * ease(a * 1.5 - j * 0.1), dial.tone, a * whole, dial.says, dial.name);
    crumble(pen, [[x - 100, 236], [x + 100, 236], [x + 100, 424], [x - 100, 424]], dial.tone, j * 300, 700);
  });
  /** @type {Point[]} */
  const pulse = [];
  if (draw.pulse === null) pulse.push([700, 555], [1820, 555]);
  else for (let x = 0; x <= 1120; x += 6) pulse.push([700 + x, 555 + beat((((x / 280 - t * 0.55) % 1) + 1) % 1)]);
  pen.line(pulse, draw.pulse ?? "stone", 4, a * whole * (draw.pulse === null ? 0.5 : 1));
  crumble(pen, [[700, 500], [1820, 500], [1820, 590], [700, 590]], draw.pulse ?? "stone", 1900, 900);
  draw.cells.forEach((/** @type {{ name: string, says: string, tone: string }} */ cell, /** @type {number} */ j) => {
    const g = ease(a * 1.6 - 0.2 - j * 0.06) * whole;
    const x = 700 + (j % 3) * 382, y = 670 + Math.floor(j / 3) * 126;
    pen.card(x, y, 360, 108, g);
    pen.arc(x + 40, y + 54, 11, 0, 6.3, cell.tone, 5, g);
    pen.text(cell.name, x + 72, y + 34, 32, lookTheme.soft, g, "left", 500, true);
    const size = pen.wide(cell.says, 36, 700) > 276 ? 31 : 36;
    pen.text(pen.clip(cell.says, 276, size, 700), x + 72, y + 74, size, lookTheme.ink, g, "left", 700);
    crumble(pen, [[x, y], [x + 360, y], [x + 360, y + 108], [x, y + 108]], cell.tone, 2600 + j * 200, 420);
  });
  pen.settle(a);
}

/** @param {Pen} pen @param {Point[]} q @param {string} c @param {number} from @param {number} count */
function crumble(pen, q, c, from, count) {
  if (pen.scatter > 0.02) pen.grain(q, pen.colour(c), from, count, pen.scatter);
}

/** @param {Band[]} bands @param {number} tall @returns {number[]} */
export function slotsOf(bands, tall = 700) {
  const least = Math.min(92, tall / Math.max(1, bands.length));
  const slots = bands.map((band) => Math.max(band.share * 470 + 26, least));
  const over = slots.reduce((sum, slot) => sum + slot, 0) - tall;
  if (over <= 0) return slots;
  const loose = slots.reduce((sum, slot) => sum + slot - least, 0);
  return slots.map((slot) => slot - (loose === 0 ? 0 : ((slot - least) / loose) * over));
}

/** @param {Pen} pen @param {LookFrame} f @param {Split} given */
function split(pen, f, given) {
  const { a, t } = f;
  const tall = 470, x0 = 880, x1 = 1480;
  const whole = 1 - ease(pen.scatter * 1.5);
  const slots = slotsOf(given.bands);
  let y0 = 530 - tall / 2, y1 = 540 - slots.reduce((sum, slot) => sum + slot, 0) / 2;
  pen.lamp(x0, 530, 330, lookTheme.ink, 0.1 * a);
  given.bands.forEach((band, j) => {
    const h = band.share * tall;
    const thick = Math.max(h, 2);
    const g = ease(a * 1.7 - j * 0.12);
    const from = y0 + h / 2, to = y1 + slots[j] / 2, X = band.cut ? 1330 : x1, middle = (x0 + x1) / 2;
    /** @param {number} u @returns {Point} */
    const at = (u) => {
      const q = 1 - u;
      return [q * q * q * x0 + 3 * q * q * u * middle + 3 * q * u * u * middle + u * u * u * x1, q * q * q * from + 3 * q * q * u * from + 3 * q * u * u * to + u * u * u * to];
    };
    const end = g * (band.cut ? (X - x0) / (x1 - x0) : 1);
    if (end > 0.02) {
      const way = Array.from({ length: 33 }, (_, i) => at((i / 32) * end));
      /** @type {Point[]} */
      const up = way.map(([x, y]) => [x, y - thick / 2]);
      /** @type {Point[]} */
      const down = way.map(([x, y]) => [x, y + thick / 2]);
      pen.area([...up, ...[...down].reverse()], band.tone, 0.17 * a * whole);
      pen.line(up, band.tone, 2.2, a * whole);
      if (h > 3) pen.line(down, band.tone, 2.2, a * whole);
      const motes = h < 1 ? 0 : Math.round(4 + h / 9);
      for (let i = 0; i < motes; i++) {
        const q = (i * 53 + j * 911) & 4095;
        const [x, y] = at(((pen.u[q] + t * (0.1 + pen.w[q] * 0.1)) % 1) * end);
        pen.lamp(x, y + (pen.v[q] - 0.5) * h, 9, band.tone, a * 0.8 * whole);
      }
      for (let i = 0; i < 4; i++) crumble(pen, [up[i * 8], up[i * 8 + 8], down[i * 8 + 8], down[i * 8]], band.tone, j * 700 + i * 90, Math.min(420, h * 3 + 30));
    }
    if (band.cut && g > 0.85) {
      const [x, y] = at(end);
      for (let q = -2; q <= 2; q++) {
        const cell = hexagon(x + 14, Math.min(y, 808) + q * 35, 20, 0);
        pen.area(cell, "next", 0.25 * a * whole);
        pen.line(cell, "next", 2.4, a * whole, { shut: 1, flat: 1 });
      }
    }
    const size = pen.wide(band.name, 38, 700) > 1824 - x1 - 28 ? 32 : 38;
    pen.text(pen.clip(band.name, 1824 - x1 - 28, size, 700), x1 + 28, to - 19, size, lookTheme.ink, g * a, "left", 700);
    pen.text(band.says, x1 + 28, to + 21, 34, band.tone, g * a, "left", 600);
    y0 += h;
    y1 += slots[j];
  });
  pen.settle(a);
  pen.area([[x0 - 14, 530 - tall / 2], [x0, 530 - tall / 2], [x0, 530 + tall / 2], [x0 - 14, 530 + tall / 2]], lookTheme.ink, a * whole);
  pen.text(given.head, x0 - 14, 530 - tall / 2 - (given.under === "" ? 42 : 72), 48, lookTheme.ink, a, "center", 700);
  pen.text(given.under, x0 - 14, 530 - tall / 2 - 28, 34, lookTheme.soft, a, "center", 500, true);
}

/** @param {number} x @param {number} y @param {number} r @param {number} from @returns {Point[]} */
function hexagon(x, y, r, from) {
  return Array.from({ length: 6 }, (_, q) => [x + Math.cos(from + q * (turn / 6)) * r, y + Math.sin(from + q * (turn / 6)) * r]);
}

const ring = { x: 1180, y: 540, r: 340, seat: 226, cells: 72 };

/** @param {number} count @returns {number[]} */
export function seatsOf(count) {
  return Array.from({ length: count }, (_, j) => -Math.PI / 2 + ((j - (count > 1 ? 1.5 : 0)) * turn) / count);
}

/** @param {Point[]} seats @returns {number[]} */
export function labelRoom(seats) {
  return seats.map(([x, y], i) => {
    const side = Math.sqrt(Math.max(0, (ring.r - 10) ** 2 - (y + 50 - ring.y) ** 2));
    let most = Math.min(236, 2 * (ring.x + side - x), 2 * (x - ring.x + side));
    if (Math.abs(y + 50 - ring.y) < 110) most = Math.min(most, 2 * (Math.abs(x - ring.x) - 82));
    seats.forEach(([X, Y], j) => {
      if (j !== i && Math.abs(Y - y) < 60) most = Math.min(most, Math.abs(X - x) - 6);
    });
    return Math.max(60, most);
  });
}

/** @type {Map<string, { j: number, at: number, speed: number, lean: number, bad: boolean, out: boolean }[]>} */
const bags = new Map();

/** @param {RingDevice[]} devices */
function bagOf(devices) {
  const key = devices.map((one) => `${one.size}/${one.sparks}`).join(",");
  const had = bags.get(key);
  if (had !== undefined) return had;
  if (bags.size > 8) bags.clear();
  const roll = noiseFrom(9);
  const bag = devices.flatMap((one, j) => {
    const looks = one.size === 0 ? 0 : 1 + Math.round(24 * one.size * one.size);
    const sparks = one.sparks === 0 ? 0 : Math.max(1, Math.round(24 * one.sparks));
    return Array.from({ length: looks + sparks }, (_, i) => ({ j, at: roll(), speed: 0.16 + roll() * 0.2, lean: (roll() - 0.5) * 0.55, bad: i >= looks, out: roll() > 0.5 }));
  });
  bags.set(key, bag);
  return bag;
}

/** @param {number} x @param {number} y @param {number} j @returns {Point[]} */
function cellAt(x, y, j) {
  const g = (j / ring.cells) * turn;
  return hexagon(x + Math.cos(g) * ring.r, y + Math.sin(g) * ring.r, 16, g);
}

/** @param {Pen} pen @returns {HTMLCanvasElement} */
function shieldOf(pen) {
  return pen.keep("shield", () => {
    const size = (ring.r + 40) * 2;
    const kept = pen.makeCanvas(size, size);
    const k = /** @type {CanvasRenderingContext2D} */ (kept.getContext("2d"));
    k.strokeStyle = k.fillStyle = pen.colour("jarvis");
    k.lineWidth = 1.5;
    for (let j = 0; j < ring.cells; j++) {
      const cell = cellAt(size / 2, size / 2, j);
      k.beginPath();
      cell.forEach(([x, y], i) => (i === 0 ? k.moveTo(x, y) : k.lineTo(x, y)));
      k.closePath();
      k.globalAlpha = 0.08;
      k.fill();
      k.globalAlpha = 0.4;
      k.stroke();
    }
    return kept;
  });
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>} draw */
function network(pen, f, draw) {
  const { a, t } = f;
  const { x: X, y: Y, r: R, seat, cells } = ring;
  const whole = 1 - ease(pen.scatter * 1.5);
  const A = a * whole;
  /** @type {RingDevice[]} */
  const devices = draw.devices;
  const angles = seatsOf(devices.length);
  /** @type {Point[]} */
  const seats = angles.map((g) => [X + Math.cos(g) * seat, Y + Math.sin(g) * seat]);
  const hot = new Float32Array(cells);
  pen.lamp(X, Y, 520, "jarvis", 0.2 * a);
  pen.lamp(X, Y, 110, "jarvis", 0.8 * a);
  pen.arc(X, Y, 74 + 3 * Math.sin(t * 1.5), 0, 6.3, "#FFFFFF", 3, A);
  pen.text("Server", X, Y, 38, lookTheme.ink, a, "center", 700);
  devices.forEach((one, j) => {
    const g = angles[j];
    pen.line([[X + Math.cos(g) * 90, Y + Math.sin(g) * 90], seats[j]], one.shield ? "jarvis" : "stone", 1.8, 0.4 * A, { flat: 1 });
  });
  for (const mote of bagOf(devices)) {
    const g = angles[mote.j], to = g + mote.lean * 0.8;
    const at = (mote.at + t * mote.speed) % 1;
    const u = mote.bad ? Math.min(1, at * 1.5) : at;
    const o = mote.out || mote.bad ? u : 1 - u;
    if (mote.bad && at > 0.66) {
      const z = (at - 0.66) / 0.34;
      const cell = Math.round((((to % turn) + turn) % turn) / turn * cells) % cells;
      const glow = Math.max(0, 1 - z * 1.6);
      hot[cell] = Math.max(hot[cell], glow);
      for (const by of [1, cells - 1]) hot[(cell + by) % cells] = Math.max(hot[(cell + by) % cells], glow * 0.7);
      pen.lamp(X + Math.cos(to) * R, Y + Math.sin(to) * R, 34 * (1 - z) + 6, "next", (1 - z) * A);
      continue;
    }
    const r = mix(seat, mote.bad ? R : 420, o), angle = mix(g, to, o);
    pen.lamp(X + Math.cos(angle) * r, Y + Math.sin(angle) * r, 9, mote.bad ? "bad" : "jarvis", A * (r > 350 ? Math.max(0, 1 - (r - 350) / 60) : 1));
  }
  if (A > 0.01) {
    const k = pen.k;
    k.globalAlpha = Math.min(1, A);
    k.drawImage(shieldOf(pen), X - R - 40, Y - R - 40);
    k.globalAlpha = 1;
  }
  for (let j = 0; j < cells; j++) {
    if (hot[j] <= 0.05 && pen.scatter <= 0.02) continue;
    const cell = cellAt(X, Y, j);
    pen.area(cell, "next", hot[j] * 0.6 * A);
    pen.line(cell, "next", 1.8, hot[j] * A, { shut: 1, flat: 1 });
    crumble(pen, cell.slice(0, 4), hot[j] > 0.15 ? "next" : "jarvis", j * 60, 34);
  }
  const room = labelRoom(seats);
  devices.forEach((one, j) => {
    const [x, y] = seats[j];
    const r = 16 + one.size * 20;
    const tone = one.top ? "next" : one.shield ? "jarvis" : "stone";
    const round = hexagon(x, y, r, 0);
    pen.arc(x, y, r / 2, 0, 6.3, lookTheme.deep, r, A);
    pen.arc(x, y, r / 2, 0, 6.3, tone, r, 0.4 * A);
    pen.arc(x, y, r, 0, 6.3, tone, 3, A);
    crumble(pen, round.slice(0, 4), tone, 4000 + j * 90, 120);
    const size = pen.wide(one.name, 30, 600) > room[j] ? 28 : 30;
    pen.text(pen.clip(one.name, room[j], size, 600), x, y + r + 26, size, lookTheme.ink, a, "center", 600);
  });
  pen.settle(a);
  draw.top.forEach((/** @type {[string, string]} */ [name, says], /** @type {number} */ j) => {
    pen.text(pen.clip(name, 262, 32, 500, true), 1824, 232 + j * 96, 32, lookTheme.soft, a, "right", 500, true);
    pen.text(says, 1824, 272 + j * 96, 38, j ? lookTheme.ink : "next", a, "right", 700);
  });
  if (draw.more > 0) pen.text(`and ${draw.more} more here`, 1824, 860, 32, lookTheme.soft, a, "right", 500, true);
}

/** @param {unknown} list @param {(one: any) => boolean} good @param {number} most */
function each(list, good, most) {
  return Array.isArray(list) && list.length <= most && list.every((one) => typeof one === "object" && one !== null && good(one));
}

/** @param {any} one */
function isSplit(one) {
  return typeof one === "object" && one !== null && typeof one.head === "string" && typeof one.under === "string" && one.bands?.length > 0 && each(one.bands, (band) => typeof band.name === "string" && typeof band.says === "string" && band.share >= 0 && band.share <= 1 && typeof band.tone === "string", 8);
}

/** @type {Readonly<Record<string, (draw: any) => boolean>>} */
const shapes = {
  city: (draw) => each(draw.buildings, (one) => typeof one.id === "string" && typeof one.district === "string", 60),
  growth: (draw) => each(draw.buildings, (one) => typeof one.id === "string" && typeof one.district === "string", 60) && draw.stages?.length > 0 && each(draw.stages, (one) => typeof one.when === "string" && typeof one.name === "string" && Array.isArray(one.adds), 12),
  health: (draw) => each(draw.dials, (one) => typeof one.says === "string" && Number.isFinite(one.share), 4) && each(draw.cells, (one) => typeof one.name === "string" && typeof one.says === "string", 6) && (draw.pulse === null || typeof draw.pulse === "string"),
  split: isSplit,
  ring: (draw) => each(draw.devices, (one) => typeof one.name === "string" && one.size >= 0 && one.sparks >= 0, 8) && each(draw.top, (one) => one.length === 2, 3) && Number.isInteger(draw.more) && (draw.split === undefined || isSplit(draw.split)),
  code: (draw) => Array.isArray(draw.days) && draw.days.length === 112 && Array.isArray(draw.months) && (draw.best === null || (typeof draw.best?.when === "string" && typeof draw.best.says === "string" && Number.isInteger(draw.best.at))),
};

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits: (_tab, draw) => shapes[draw.kind]?.(draw) === true,
  paint(pen, f) {
    const draw = /** @type {Record<string, any>} */ (f.draw);
    if (draw.kind !== "growth") Object.assign(building, { since: null, done: false });
    if (draw.kind === "city") city(pen, f, draw);
    else if (draw.kind === "growth") growth(pen, f, draw);
    else if (draw.kind === "health") health(pen, f, draw);
    else if (draw.kind === "split") split(pen, f, /** @type {Split} */ (/** @type {unknown} */ (draw)));
    else if (draw.kind === "code") code(pen, f, draw);
    else if (f.flip && draw.split !== undefined) split(pen, f, draw.split);
    else network(pen, f, draw);
  },
  moves(f) {
    const draw = f.draw;
    if (draw?.kind === "city") return [850, 150, 1700, 850];
    if (draw?.kind === "health") return [680, 455, 1840, 650];
    if (draw?.kind === "split" || (draw?.kind === "ring" && f.flip && draw.split !== undefined)) return [870, 180, 1490, 900];
    if (draw?.kind === "ring") return [720, 80, 1640, 1000];
    return null;
  },
  rests(f) {
    const draw = f.draw;
    if (draw?.kind === "code") return true;
    if (draw?.kind === "health") return draw.pulse === null;
    return draw?.kind === "growth" && building.done;
  },
  bare(pen, f) {
    if (f.tab === "health") {
      for (let j = 0; j < 4; j++) pen.arc(840 + j * 276, 330, 108, 2.36, 7.07, "stone", 6, 0.6 * f.a);
      for (let j = 0; j < 6; j++) pen.card(700 + (j % 3) * 382, 670 + Math.floor(j / 3) * 126, 360, 108, 0.6 * f.a);
      return;
    }
    if (f.tab === "network" || f.tab === "blocked") {
      for (let j = 0; j < ring.cells; j++) pen.line(cellAt(ring.x, ring.y, j), "stone", 1.5, 0.5 * f.a, { shut: 1 });
      return;
    }
    if (f.tab === "memory") {
      pen.line([[866, 295], [880, 295], [880, 765], [866, 765]], "stone", 2, 0.7 * f.a, { shut: 1 });
      for (let j = 0; j < 4; j++) pen.line(Array.from({ length: 17 }, (_, i) => [880 + i * 37.5, mix(295 + j * 156, 250 + j * 190, ease(i / 16))]), "stone", 2, 0.5 * f.a);
      return;
    }
    if (f.tab === "code") {
      pen.camera(0.62 + f.spin, 0.62, 50, 1265, 590);
      pen.begin();
      pen.box(-8.3, -3.8, -0.3, 16.6, 7.6, 0.3, "slab", { L: -2 });
      pen.end(f.a);
      return;
    }
    ground(pen, { ...f, t: 0 }, true);
    for (const [x, y, w, d, h] of Object.values(plots)) pen.box(x, y, 0, w, d, h, "slab");
    pen.end(f.a);
  },
};
