// @ts-check
import { ease } from "./wall-look-pen.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").Point} Point */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */
/** @typedef {{ night: boolean, up: number | null, cloud: number, wet: number, snow: boolean, frost: boolean, beads: { time: string, name: string, tone: string, on: boolean }[] }} HillsDraw */

const base = 100;
const sunX = 1300;
const sunLow = 700;
const sunHigh = 385;
const dayHills = ["civic", "roof", "media", "next", "grass"];
const nightHills = ["civic", "jarvis", "civic", "jarvis", "civic"];
const puffs = [[1050, 330, 150], [1600, 250, 200], [1470, 420, 120], [820, 240, 130], [1290, 235, 170], [1740, 390, 140]];

/** @param {Pen} pen @param {number} x @param {number} layer @param {number} t @returns {number} */
function hillAt(pen, x, layer, t) {
  return base + pen.ridge((x - 700) / 1120, layer, t);
}

/** @param {number} up @returns {number} */
export function sunAt(up) {
  return sunLow + (sunHigh - sunLow) * Math.max(0, Math.min(1, up));
}

/** @param {number} n @param {number} i @returns {number} */
export function spread(n, i) {
  return n < 2 ? 0.5 : 0.06 + (0.88 * i) / (n - 1);
}

/** @param {Pen} pen @param {number} x @param {number} y @param {number} r @param {string} from @param {string} to @param {number} a */
function disc(pen, x, y, r, from, to, a) {
  if (a <= 0.01) return;
  const k = pen.k;
  const g = k.createRadialGradient(x - r * 0.25, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, from);
  g.addColorStop(1, to);
  k.globalAlpha = Math.min(1, a);
  k.fillStyle = g;
  k.beginPath();
  k.arc(x, y, r, 0, 7);
  k.fill();
  k.globalAlpha = 1;
}

/** @param {Pen} pen @param {number} t @param {HillsDraw} draw @param {number} a */
function sky(pen, t, draw, a) {
  const k = pen.k;
  const dark = draw.night ? 1 : draw.up === null ? 0.35 : 1 - draw.up * 0.7;
  const stars = dark * (1 - draw.cloud * 0.85);
  k.fillStyle = "#FFFFFF";
  for (let q = 0; q < 130; q++) {
    const y = 130 + pen.v[q] * (draw.night ? 380 : 170);
    k.globalAlpha = Math.max(0, a * stars * 0.8 * (0.4 + 0.6 * Math.abs(Math.sin(t * 0.6 + q))) * (1 - (y - 130) / 420));
    k.fillRect(640 + pen.u[q] * 1280, y, 2.4, 2.4);
  }
  k.globalAlpha = 1;
  if (draw.night) {
    pen.lamp(sunX + 300, 270, 190, "#CFC6FF", 0.5 * a * (1 - draw.cloud * 0.5));
    disc(pen, sunX + 300, 270, 58, "#FFFFFF", "#C9C3E8", a);
  } else if (draw.up !== null) {
    const y = sunAt(draw.up) + (1 - a) * 60;
    const clear = 1 - draw.cloud * 0.55;
    pen.lamp(sunX, y + 30, 640, "#FF8E5A", 0.46 * a * clear);
    pen.lamp(sunX, y, 300, "#FFD9A0", 0.8 * a * clear);
    if (draw.cloud < 1) {
      for (let q = 0; q < 9; q++) {
        const g = -2.9 + q * 0.33 + 0.04 * Math.sin(t * 0.4 + q);
        const far = 300 + 70 * Math.sin(t * 0.7 + q * 2);
        pen.line([[sunX + Math.cos(g) * 130, y + Math.sin(g) * 130], [sunX + Math.cos(g) * far, y + Math.sin(g) * far]], "#FFD9A0", 2, a * 0.28);
      }
    }
    disc(pen, sunX, y, 94, "#FFF3DA", "#FFC46B", a * (draw.cloud >= 1 ? 0.55 : 1));
  }
  const seen = draw.cloud >= 1 ? 6 : draw.cloud > 0 ? 3 : 0;
  const tint = draw.night ? "#7E8CE0" : draw.cloud >= 1 ? "#B9C3D6" : "#FFD0A8";
  for (const [cx, cy, w] of puffs.slice(0, seen)) {
    const x = cx + 26 * Math.sin(t * 0.12 + cx);
    for (let q = 0; q < 3; q++) pen.card(x + q * 26 - (draw.cloud >= 1 ? w * 0.4 : 0), cy + q * 13, (w - q * 44) * (draw.cloud >= 1 ? 1.8 : 1), 9, a * (draw.night ? 0.25 : 0.5), { bg: tint, f: 0.5, r: 5, c: tint });
  }
}

/** @param {Pen} pen @param {number} t @param {HillsDraw} draw @param {number} a */
function falling(pen, t, draw, a) {
  const drops = Math.round(90 * draw.wet);
  const k = pen.k;
  if (drops === 0) return;
  if (draw.snow) k.fillStyle = "#FFFFFF";
  for (let i = 0; i < drops; i++) {
    const fall = (pen.w[i * 5 + 11] + t * (draw.snow ? 0.08 : 0.55)) % 1;
    const x = 690 + pen.u[i * 5 + 11] * 1130 + (draw.snow ? 16 * Math.sin(t + i) : -fall * 40);
    const y = 190 + fall * 640;
    if (draw.snow) {
      k.globalAlpha = a * 0.75;
      k.beginPath();
      k.arc(x, y, 3.2, 0, 7);
      k.fill();
    } else pen.line([[x, y], [x - 5, y + 26]], "field", 2.4, a * 0.5, { flat: 1 });
  }
  k.globalAlpha = 1;
}

/** @param {Pen} pen @param {number} t @param {number} a @param {string} c */
function city(pen, t, a, c) {
  const k = pen.k;
  for (let b = 0; b < 26; b++) {
    const x = 1430 + b * 16;
    const h = 36 + 92 * pen.u[b * 3 + 1] * Math.exp(-(((b - 12) / 8) ** 2));
    const y = hillAt(pen, x, 1, t) + 8;
    /** @type {Point[]} */
    const block = [[x, y], [x, y - h], [x + 14, y - h], [x + 14, y]];
    pen.area(block, "#0A0C16", a);
    pen.line(block, c, 1.4, a * 0.8, { flat: 1 });
    k.fillStyle = "#FFE2A0";
    for (let w = 0; w < h / 13 - 1; w++) {
      for (const o of [3, 8]) {
        if (pen.v[b * 7 + w * 3 + o] <= 0.5) continue;
        k.globalAlpha = a * (0.6 + 0.4 * Math.sin(t * 0.5 + b + w));
        k.fillRect(x + o, y - h + 6 + w * 13, 3.4, 5);
      }
    }
    k.globalAlpha = 1;
  }
}

/** @param {Pen} pen @param {number} t @param {number} a @param {string} rail */
function train(pen, t, a, rail) {
  for (let x = 690; x < 1920; x += 58) {
    const y = hillAt(pen, x, 3, t);
    pen.line([[x, y + 2], [x, y + 30]], rail, 1.4, a * 0.4, { flat: 1 });
  }
  const head = 640 + ((t * 0.045) % 1.25) * 1290;
  for (let c = 0; c < 3; c++) {
    const x = head - c * 68;
    if (x < 560 || x > 1900) continue;
    const y = hillAt(pen, x, 3, t);
    const g = Math.atan2(hillAt(pen, x + 62, 3, t) - y, 62);
    /** @type {(u: number, v: number) => Point} */
    const at = (u, v) => [x + u * Math.cos(g) + v * Math.sin(g), y + u * Math.sin(g) - v * Math.cos(g)];
    const body = [at(0, 3), at(0, 30), at(c ? 62 : 52, 30), at(62, c ? 30 : 12), at(62, 3)];
    pen.area(body, "#0B1018", a);
    pen.area(body, "watch", a * 0.35);
    pen.line(body, "watch", 2, a, { shut: 1 });
    for (let w = 0; w < 4; w++) pen.area([at(7 + w * 12, 14), at(7 + w * 12, 23), at(15 + w * 12, 23), at(15 + w * 12, 14)], "#FFEDB8", a);
    if (c === 0) {
      const lamp = at(62, 10);
      pen.lamp(lamp[0], lamp[1], 60, "#FFFFFF", a * 0.8);
    }
  }
}

/** @param {Pen} pen @param {number} t @param {number} a @param {HillsDraw} draw */
function house(pen, t, a, draw) {
  const x = 1010;
  const y = hillAt(pen, x + 50, 4, t) + 10;
  /** @type {Point[]} */
  const walls = [[x, y], [x, y - 62], [x + 96, y - 62], [x + 96, y]];
  pen.area(walls, "#12131C", a);
  pen.area(walls, "wall", a * 0.3);
  pen.line(walls, "wall", 2, a);
  /** @type {Point[]} */
  const roof = [[x - 12, y - 60], [x + 48, y - 106], [x + 108, y - 60]];
  pen.area(roof, "#12131C", a);
  pen.area(roof, draw.snow ? "cloud" : "roof", a * 0.5);
  pen.line(roof, "roof", 2, a, { shut: 1 });
  for (const u of [16, 58]) pen.area([[x + u, y - 44], [x + u + 22, y - 44], [x + u + 22, y - 20], [x + u, y - 20]], "#FFDC8C", a * (draw.night && u > 20 ? 0.15 : 0.95));
  pen.lamp(x + 28, y - 32, 70, "#FFDC8C", a * 0.6);
  for (let q = 0; q < 5; q++) {
    const f = (t * 0.12 + q / 5) % 1;
    pen.lamp(x + 76 + 16 * Math.sin(f * 5 + q), y - 108 - f * 90, 10 + f * 22, "#DDE8F5", a * 0.3 * (1 - f));
  }
}

/** @param {Pen} pen @param {number} t @param {HillsDraw} draw @param {number} a */
function land(pen, t, draw, a) {
  const colours = draw.night ? nightHills : draw.frost || draw.snow ? ["civic", "roof", "media", "field", "cloud"] : dayHills;
  for (let layer = 0; layer < 5; layer++) {
    /** @type {Point[]} */
    const q = [];
    for (let x = 0; x <= 1920; x += 24) q.push([x, hillAt(pen, x, layer, t)]);
    if (layer === 1) city(pen, t, a, colours[1]);
    const shut = [...q, [1920, 1080], [0, 1080]];
    pen.area(shut, "#090B13", a * 0.86);
    pen.area(shut, colours[layer], a * (0.11 + layer * 0.012));
    pen.line(q, colours[layer], 2, a * (0.35 + layer * 0.13));
    if (layer === 1 || layer === 3) for (let m = 0; m < 3; m++) pen.lamp(500 + m * 620 + 60 * Math.sin(t * 0.1 + m + layer), hillAt(pen, 900 + m * 300, layer, t) + 60, 330, draw.night ? "#7E8CE0" : "#FFC9A0", a * 0.09);
    if (layer === 3) train(pen, t, a, colours[3]);
    if (layer === 4) {
      house(pen, t, a, draw);
      if (!draw.frost && !draw.snow) continue;
      for (let i = 0; i < 70; i++) {
        const x = 660 + pen.u[i + 300] * 1240;
        pen.lamp(x, hillAt(pen, x, 4, t) + 8 + pen.v[i + 300] * 60, 7, "#FFFFFF", a * Math.max(0, Math.sin(t * 1.4 + i * 2.1)) * 0.8);
      }
    }
  }
}

/** @param {number} i @param {number} n @returns {number} */
export function stemOf(i, n) {
  return n <= 4 ? 64 + (i % 2) * 70 + (i > 2 ? 84 : 0) : i % 2 === 0 ? 64 : n === 5 ? 196 : 240;
}

/** @param {Pen} pen @param {number} t @param {HillsDraw} draw @param {number} a */
function hills(pen, t, draw, a) {
  if (a <= 0.01) return;
  sky(pen, t, draw, a);
  land(pen, t, draw, a);
  falling(pen, t, draw, a);
}

/** @param {Pen} pen @param {number} t @param {HillsDraw} draw @param {number} a */
function beads(pen, t, draw, a) {
  if (a <= 0.01) return;
  draw.beads.forEach((bead, i) => {
    const half = pen.wide(bead.name, 32, 500, true) / 2;
    const x = Math.max(700 + half, Math.min(1822 - half, 700 + spread(draw.beads.length, i) * 1120));
    pen.bead((x - 700) / 1120, 2, t, base, stemOf(i, draw.beads.length), ease(a * 1.6 - i * 0.1), bead.time, bead.name, bead.tone, bead.on);
  });
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 1,
  fits: (_tab, draw) => draw.kind === "hills" && Array.isArray(draw.beads) && draw.beads.length <= 6 && draw.beads.every((/** @type {any} */ one) => typeof one?.time === "string" && typeof one.name === "string" && typeof one.tone === "string") && typeof draw.cloud === "number" && typeof draw.wet === "number" && (draw.up === null || typeof draw.up === "number"),
  paint(pen, f) {
    const draw = /** @type {HillsDraw} */ (f.draw);
    const was = /** @type {HillsDraw | null} */ (f.from === f.tab ? null : (f.draws[f.from] ?? null));
    if (was === null || f.e >= 1) {
      hills(pen, f.t, draw, f.a);
      beads(pen, f.t, draw, f.a);
      return;
    }
    if (was.night === draw.night) hills(pen, f.t, draw, f.a);
    else {
      hills(pen, f.t, was, f.a * (1 - f.e ** 3));
      hills(pen, f.t, draw, f.a * f.e);
    }
    beads(pen, f.t, was, f.a * (1 - ease(f.e * 2)));
    beads(pen, f.t, draw, f.a * ease(f.e * 2 - 1));
  },
  bare(pen, f) {
    for (let layer = 0; layer < 5; layer += 2) {
      /** @type {Point[]} */
      const q = [];
      for (let x = 640; x <= 1920; x += 24) q.push([x, hillAt(pen, x, layer, 0)]);
      pen.line(q, "slab", 2, f.a * 0.6);
    }
    pen.arc(sunX, 660, 94, Math.PI, Math.PI * 2, "slab", 2, f.a * 0.5);
  },
};
