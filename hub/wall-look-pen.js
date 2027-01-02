// @ts-check

/** @typedef {"jarvis" | "next" | "watch" | "bad" | "media" | "civic" | "field" | "soft"} Tone */
/** @typedef {{ kick: string, big: string, sub: string, rows: [string, string][] }} LookWords */
/** @typedef {LookWords & { state: "ok" | "empty" | "failed" | "off" | "waiting", tone: string, draw: Record<string, any> | null, flip?: { on: string, off: string, words: LookWords }, credit?: string }} LookBody */
/** @typedef {{ id: string, name: string, chip?: string, of?: string, body: LookBody | null }} LookTab */
/** @typedef {{ kind: "look", id: string, title: string, under: string, bar: "tabs" | "toggle" | "steps", at: string, opens: string, guest: boolean, tabs: LookTab[] }} LookPage */
/** @typedef {{ key: string, box: [number, number, number, number], tab?: string, pick?: string, open?: string, say?: { id: string, words: string } }} LookSpot */
/** @typedef {{ t: number, tab: string, from: string, e: number, a: number, draw: Record<string, any> | null, draws: Record<string, Record<string, any> | null>, body: LookBody, page: LookPage, flip: boolean, pick: string | null, still: boolean, spin: number, look: { yaw: number, pitch: number, zoom: number } | null }} LookFrame */
/** @typedef {{ cont: 0 | 1 | 2, fits: (tab: string, draw: Record<string, any>) => boolean, paint: (pen: Pen, f: LookFrame) => void, bare?: (pen: Pen, f: LookFrame) => void, spots?: (f: LookFrame) => LookSpot[], rests?: (f: LookFrame) => boolean, moves?: (f: LookFrame) => [number, number, number, number] | null, left?: () => void, turns?: boolean, zooms?: boolean }} Look */
/** @typedef {number[]} Point */
/** @typedef {{ f?: Point[], l?: Point[], b?: Point, r?: number, w?: number, c: string, n?: number[] | 0, m?: Point, L?: number, up?: number, a?: number, sh?: number, fl?: number, ed?: number, see?: number, hot?: number, two?: number, bare?: number, nb?: number, win?: number, lit?: number, hh?: number, ww?: number, glow?: number, plain?: number, shut?: number, flow?: number, gap?: number, id?: number, z?: number }} Shape */
/** @typedef {Partial<Shape>} Extras */

export const lookWide = 1920;
export const lookTall = 1080;
export const lookTheme = {
  bg: "#090A12",
  halo: "#0A0C14",
  ink: "#F6F4F0",
  pink: "#FF8FC2", soft: "#B3BBCB",
  on: "#FFC857",
  onInk: "#171208",
  off: "#1D2130",
  dot: "#313748",
  deep: "#07090F",
  font: '"Chakra Petch", "Arial Narrow", sans-serif',
  body: '"Sora", system-ui, sans-serif',
};
/** @type {Record<string, string>} */
export const lookColours = {
  jarvis: "#5FD8F0", next: "#FFC857", watch: "#5CE8A4", bad: "#FF6A55", media: "#FF9E4A", pink: "#FF8FC2", civic: "#A48BFF", voice: "#5FD8F0", field: "#6FB7FF", soft: "#B3BBCB",
  grass: "#5CE8A4", wall: "#F2E6CF", roof: "#FF7F6B", cloud: "#DDE8F5", stone: "#B8AFA2", train: "#5CE8A4", slab: "#7C8CA8", plate: "#7C8CA8", print: "#FF9E4A",
  line: "#FFFFFF", post: "#8A97A5", grid: "#5A6680", ghost: "#F0C9A0", case: "#7FD6E8", board: "#5CE8A4", chip: "#FFC857", metal: "#E8EDF2", sense: "#A48BFF",
};
/** @type {[number, number, number, number, string, number][]} */
const pools = [[1350, 260, 900, 0.7, "#33287A", 0.42], [1560, 980, 820, 0.55, "#0F5560", 0.4], [420, 1000, 760, 0.6, "#5A2E3C", 0.42]];
const grainMask = 4095;
const sheetsHeld = 4;
const floorsHeld = 2;
const unseen = 0.002;
const near = 0.001;
export const bareFill = 0.5;
export const keptGlowFrom = 100;
export const keptGlowPixels = 5_000_000;
const glowsAskedHeld = 24;
const turn = Math.PI * 2;

/** @param {number} seed @returns {() => number} */
export function noiseFrom(seed) {
  let now = seed;
  return () => {
    now = (now * 1664525 + 1013904223) >>> 0;
    return now / 4294967296;
  };
}

/** @param {number} x @returns {number} */
export function ease(x) {
  return x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (x * 6 - 15) + 10);
}

/** @param {number} a @param {number} b @param {number} t @returns {number} */
export function mix(a, b, t) {
  return a + (b - a) * t;
}

/** @param {string} hex @returns {number[]} */
function parts(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

/** @param {number[]} rgb @returns {string} */
function hexOf(rgb) {
  return `#${rgb.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("")}`;
}

/** @param {number[]} rgb @param {number} by @returns {number[]} */
function lit(rgb, by) {
  return rgb.map((x) => Math.round(Math.max(0, Math.min(255, by <= 1 ? x * by : x + (255 - x) * (by - 1)))));
}

/** @param {string} a @param {string} b @param {number} t @returns {string} */
function between(a, b, t) {
  const y = parts(b);
  return hexOf(parts(a).map((x, i) => x + (y[i] - x) * (Math.round(t * 30) / 30)));
}

/** @param {string} hex @returns {typeof pools} */
export function groundPools(hex) {
  return [...pools, [1280, 430, 760, 0.8, between(hex, "#2A2F6A", 0.55), 0.34], [1720, 1000, 760, 0.7, between(hex, "#123F4A", 0.5), 0.26]];
}

export class Pen {
  /**
   * @param {CanvasRenderingContext2D} context
   * @param {(wide: number, tall: number) => HTMLCanvasElement} makeCanvas
   */
  constructor(context, makeCanvas) {
    this.k = context;
    this.main = context;
    this.fitted = { s: 1, x: 0, y: 0 };
    this.makeCanvas = makeCanvas;
    this.theme = lookTheme;
    const roll = noiseFrom(11);
    this.u = Float32Array.from({ length: 4096 }, roll);
    this.v = Float32Array.from({ length: 4096 }, roll);
    this.w = Float32Array.from({ length: 4096 }, roll);
    /** @type {Map<string, any>} */
    this.kept = new Map();
    /** @type {Shape[]} */
    this.shapes = [];
    this.view = { c: 1, s: 0, p: 0.5, q: 0.86, S: 40, ox: 1250, oy: 560, k: 0 };
    this.scatter = 0;
    this.grains = 1;
    this.bare = false;
    this.fx = 0;
    this.fy = 0;
    /** @type {Uint32Array | null} */
    this.pixels = null;
    /** @type {{ canvas: HTMLCanvasElement, context: CanvasRenderingContext2D, wide: number, tall: number }[]} */
    this.sheets = [];
    /** @type {ImageData | null} */
    this.image = null;
    this.dirty = [lookWide, lookTall, 0, 0];
    /** @type {{ tone: string, canvas: HTMLCanvasElement }[]} */
    this.floors = [];
    /** @type {{ first: HTMLCanvasElement, over: HTMLCanvasElement | null, share: number } | null} */
    this.under = null;
    /** @type {Map<string, { canvas: HTMLCanvasElement, left: number, top: number, size: number }>} */
    this.glows = new Map();
    /** @type {Set<string>} */
    this.glowsAsked = new Set();
    this.again = () => undefined;
    /** @type {() => { draw: unknown, guest: boolean, still: boolean } | null} */
    this.up = () => null;
  }

  /** @param {string} name @returns {string} */
  colour(name) {
    if (this.bare) return lookColours.slab;
    return lookColours[name] ?? (name?.startsWith("#") ? name : lookTheme.ink);
  }

  /** @template T @param {string} key @param {() => T} make @returns {T} */
  keep(key, make) {
    if (!this.kept.has(key)) this.kept.set(key, make());
    return this.kept.get(key);
  }

  fresh() {
    this.kept.clear();
    this.floors = [];
  }

  /** @param {number} s @param {number} x @param {number} y @returns {boolean} */
  fit(s, x, y) {
    const now = this.fitted;
    if (now.s === s && now.x === x && now.y === y) return false;
    this.fitted = { s, x, y };
    this.floors = [];
    for (const one of this.glows.values()) one.canvas.width = 0;
    this.glows.clear();
    this.glowsAsked.clear();
    return true;
  }

  /** @returns {boolean} */
  fits() {
    const { s, x, y } = this.fitted;
    return this.k === this.main && (s !== 1 || x !== 0 || y !== 0);
  }

  home() {
    const { s, x, y } = this.fitted;
    this.main.setTransform(s, 0, 0, s, x, y);
  }

  /** @returns {boolean} */
  atHome() {
    const { s, x, y } = this.fitted;
    const now = this.k.getTransform();
    return Math.abs(now.a - s) < near && Math.abs(now.d - s) < near && now.b === 0 && now.c === 0 && Math.abs(now.e - x) < near && Math.abs(now.f - y) < near;
  }

  /** @param {string} hex @param {number} by @returns {string} */
  shade(hex, by) {
    const step = Math.round(by * 40) / 40;
    return this.keep(`s${hex}${step}`, () => hexOf(lit(parts(hex), step)));
  }

  /** @param {string} a @param {string} b @param {number} t @returns {string} */
  blend(a, b, t) {
    return this.keep(`b${a}${b}${Math.round(t * 30) / 30}`, () => between(a, b, t));
  }

  /** @param {string} hex @param {number} by @param {number} [alpha] @returns {number} */
  pixel(hex, by, alpha = 255) {
    return this.keep(`p${hex}${(by * 24) | 0}/${alpha}`, () => {
      const v = lit(parts(hex), by);
      return ((alpha << 24) | (v[2] << 16) | (v[1] << 8) | v[0]) >>> 0;
    });
  }

  /** @param {string} hex @returns {HTMLCanvasElement} */
  glow(hex) {
    return this.keep(`g${hex}`, () => {
      const s = this.makeCanvas(64, 64);
      const g = /** @type {CanvasRenderingContext2D} */ (s.getContext("2d"));
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, hex);
      r.addColorStop(0.25, `${hex}88`);
      r.addColorStop(0.6, `${hex}22`);
      r.addColorStop(1, `${hex}00`);
      g.fillStyle = r;
      g.fillRect(0, 0, 64, 64);
      return s;
    });
  }

  /** @param {string} hex @param {number} x @param {number} y @param {number} r @param {boolean} [fitted] @returns {{ canvas: HTMLCanvasElement, left: number, top: number } | null} */
  glowAt(hex, x, y, r, fitted = false) {
    const key = `${fitted ? "f" : ""}${hex}/${x}/${y}/${r}`;
    if (fitted) {
      const { s, x: fx, y: fy } = this.fitted;
      x = x * s + fx;
      y = y * s + fy;
      r *= s;
    }
    const had = this.glows.get(key);
    if (had !== undefined) {
      this.glows.delete(key);
      this.glows.set(key, had);
      return had;
    }
    const left = Math.floor(x - r), top = Math.floor(y - r);
    const wide = Math.ceil(x + r) - left, tall = Math.ceil(y + r) - top;
    const size = wide * tall;
    if (size > keptGlowPixels) return null;
    if (!this.glowsAsked.delete(key)) {
      this.glowsAsked.add(key);
      if (this.glowsAsked.size > glowsAskedHeld) this.glowsAsked.delete([...this.glowsAsked][0]);
      return null;
    }
    for (const [old, one] of this.glows) {
      if ([...this.glows.values()].reduce((sum, each) => sum + each.size, size) <= keptGlowPixels) break;
      one.canvas.width = 0;
      this.glows.delete(old);
    }
    const canvas = this.makeCanvas(wide, tall);
    const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
    g.drawImage(this.glow(hex), x - r - left, y - r - top, r * 2, r * 2);
    const made = { canvas, left, top, size };
    this.glows.set(key, made);
    return made;
  }

  /** @param {number} x @param {number} y @param {number} r @param {string} c @param {number} a */
  lamp(x, y, r, c, a) {
    if (a <= 0.004 || this.bare) return;
    const k = this.k;
    const hex = this.colour(c);
    const fitted = r >= keptGlowFrom && this.fits() && this.atHome();
    const kept = r >= keptGlowFrom ? this.glowAt(hex, x, y, r, fitted) : null;
    k.globalAlpha = Math.min(1, a);
    if (kept === null) k.drawImage(this.glow(hex), x - r, y - r, r * 2, r * 2);
    else if (fitted) {
      k.setTransform(1, 0, 0, 1, 0, 0);
      k.drawImage(kept.canvas, kept.left, kept.top);
      this.home();
    } else k.drawImage(kept.canvas, kept.left, kept.top);
    k.globalAlpha = 1;
  }

  /** @param {Point[]} q @param {boolean | number} [shut] */
  path(q, shut) {
    const k = this.k;
    k.beginPath();
    k.moveTo(q[0][0], q[0][1]);
    for (let i = 1; i < q.length; i++) k.lineTo(q[i][0], q[i][1]);
    if (shut) k.closePath();
  }

  /** @param {Point[]} q @param {string} c @param {number} a */
  area(q, c, a) {
    if (a <= 0.004 || q.length < 3) return;
    const k = this.k;
    this.path(q, true);
    k.globalAlpha = Math.min(1, a);
    k.fillStyle = this.colour(c);
    k.fill();
    k.globalAlpha = 1;
  }

  /** @param {string} under @param {string} over @param {number} share @returns {string} */
  laid(under, over, share) {
    const [u, o] = [under, over].map((hex) => this.keep(`h${hex}`, () => parts(hex)));
    return `rgb(${[0, 1, 2].map((i) => Math.round(u[i] + (o[i] - u[i]) * share)).join(",")})`;
  }

  /** @param {Point[]} q @param {string} under @param {number} first @param {string} over @param {number} a */
  areas(q, under, first, over, a) {
    const A = Math.min(1, first), B = Math.min(1, a);
    const all = 1 - (1 - A) * (1 - B);
    if (B <= 0.004 || all <= 0.004) return this.area(q, under, first);
    if (q.length < 3) return;
    const k = this.k;
    this.path(q, true);
    k.globalAlpha = all;
    k.fillStyle = this.laid(this.colour(under), this.colour(over), B / all);
    k.fill();
    k.globalAlpha = 1;
  }

  /** @param {Point[]} q @param {string} c @param {number} w @param {number} a @param {{ shut?: number, flat?: number }} [o] */
  line(q, c, w, a, o = {}) {
    if (a <= 0.004 || q.length < 2) return;
    const k = this.k;
    k.lineJoin = k.lineCap = "round";
    this.path(q, o.shut);
    k.strokeStyle = this.colour(c);
    if (w >= 1.5 && !o.flat && !this.bare) {
      k.globalAlpha = Math.min(1, a) * 0.13;
      k.lineWidth = w * 6;
      k.stroke();
    }
    k.globalAlpha = Math.min(1, a);
    k.lineWidth = this.bare ? Math.min(w, 2) : w;
    k.stroke();
    k.globalAlpha = 1;
  }

  /** @param {number} size @param {number} [weight] @param {boolean | number} [body] @returns {string} */
  font(size, weight = 600, body = false) {
    return `${weight} ${Math.round(size)}px ${body ? lookTheme.body : lookTheme.font}`;
  }

  /** @param {string} words @param {number} size @param {number} [weight] @param {boolean | number} [body] @returns {number} */
  wide(words, size, weight, body) {
    this.k.font = this.font(size, weight, body);
    return this.k.measureText(words).width;
  }

  /** @param {string} words @param {number} most @param {number} size @param {number} [weight] @param {boolean | number} [body] @returns {string} */
  clip(words, most, size, weight, body) {
    if (this.wide(words, size, weight, body) <= most) return words;
    let cut = words;
    while (cut.length > 1 && this.wide(`${cut}…`, size, weight, body) > most) cut = cut.slice(0, -1);
    return `${cut.trimEnd()}…`;
  }

  /** @param {string} words @param {number} most @param {number} size @param {number} lines @param {number} [weight] @param {boolean | number} [body] @returns {string[]} */
  wrap(words, most, size, lines, weight, body) {
    /** @type {string[]} */
    const out = [];
    let line = "";
    const all = words.split(" ");
    for (let i = 0; i < all.length; i++) {
      const next = line === "" ? all[i] : `${line} ${all[i]}`;
      if (line === "" || this.wide(next, size, weight, body) <= most) {
        line = next;
        continue;
      }
      if (out.length === lines - 1) {
        out.push(this.clip([line, ...all.slice(i)].join(" "), most, size, weight, body));
        return out;
      }
      out.push(this.clip(line, most, size, weight, body));
      line = all[i];
    }
    if (line !== "") out.push(this.clip(line, most, size, weight, body));
    return out;
  }

  /**
   * @param {string} words @param {number} x @param {number} y @param {number} size @param {string} c @param {number} a
   * @param {CanvasTextAlign} [align] @param {number} [weight] @param {boolean | number} [body]
   */
  text(words, x, y, size, c, a, align = "left", weight = 600, body = false) {
    if (a <= 0.01 || words === "") return;
    const k = this.k;
    k.font = this.font(size, weight, body);
    k.textAlign = align;
    k.textBaseline = "middle";
    k.globalAlpha = Math.min(1, a);
    k.lineWidth = 9;
    k.lineJoin = "round";
    k.strokeStyle = lookTheme.halo;
    k.strokeText(words, x, y);
    k.fillStyle = this.colour(c);
    k.fillText(words, x, y);
    k.globalAlpha = 1;
  }

  /** @param {number} x @param {number} y @param {number} w @param {number} h @param {string} c @param {number} a @param {number} [closed] */
  lock(x, y, w, h, c, a, closed = 1) {
    if (a <= 0.01) return;
    const open = 1 - closed;
    const W = w / 2 + Math.min(w * 0.4, 90) * open;
    const H = h / 2 + Math.min(h * 0.4, 90) * open;
    const L = Math.min(W, H) * 0.42;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.line([[x + i * W, y + j * (H - L)], [x + i * W, y + j * H], [x + i * (W - L), y + j * H]], c, 3.4, a);
  }

  buffer() {
    if (this.pixels !== null) return;
    this.image = this.k.createImageData(lookWide, lookTall);
    this.pixels = new Uint32Array(this.image.data.buffer);
  }

  /** @param {number} x @param {number} y @param {number} X @param {number} Y */
  touch(x, y, X, Y) {
    const d = this.dirty;
    if (x < d[0]) d[0] = x;
    if (y < d[1]) d[1] = y;
    if (X > d[2]) d[2] = X;
    if (Y > d[3]) d[3] = Y;
  }

  /** @param {number} x @param {number} y @param {number} size @param {number} c */
  dot(x, y, size, c) {
    x |= 0;
    y |= 0;
    if (x < 1 || y < 1 || x > 1915 || y > 1075 || this.pixels === null) return;
    const p = this.pixels;
    const o = y * lookWide + x;
    p[o] = c;
    if (size > 1) p[o + 1] = p[o + 1920] = p[o + 1921] = c;
    if (size > 2) p[o + 2] = p[o + 1922] = p[o + 3840] = p[o + 3841] = p[o + 3842] = c;
  }

  /** @param {number} w @param {number} h @returns {{ canvas: HTMLCanvasElement, context: CanvasRenderingContext2D }} */
  sheet(w, h) {
    const wide = Math.min(lookWide, Math.ceil(w / 256) * 256);
    const tall = Math.min(lookTall, Math.ceil(h / 256) * 256);
    const had = this.sheets.find((one) => one.wide === wide && one.tall === tall);
    if (had !== undefined) return had;
    const canvas = this.makeCanvas(wide, tall);
    const made = { canvas, context: /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d")), wide, tall };
    this.sheets = [made, ...this.sheets].slice(0, sheetsHeld);
    return made;
  }

  /** @param {number} [a] */
  settle(a = 1) {
    const d = this.dirty;
    if (this.pixels === null || this.image === null || d[2] <= d[0]) return;
    const x = Math.max(0, d[0] | 0);
    const y = Math.max(0, d[1] | 0);
    const X = Math.min(lookWide, Math.ceil(d[2]) + 3);
    const Y = Math.min(lookTall, Math.ceil(d[3]) + 3);
    const w = X - x;
    const h = Y - y;
    if (w > 0 && h > 0) {
      const { canvas, context } = this.sheet(w, h);
      context.putImageData(this.image, -x, -y, x, y, w, h);
      this.k.globalAlpha = a;
      this.k.drawImage(canvas, 0, 0, w, h, x, y, w, h);
      this.k.globalAlpha = 1;
      for (let i = y; i < Y; i++) this.pixels.fill(0, i * lookWide + x, i * lookWide + X);
    }
    this.dirty = [lookWide, lookTall, 0, 0];
  }

  /** @param {number} j @param {number} s */
  fling(j, s) {
    const g = this.w[j] * 6.283 + s * 3.4;
    const R = s * s * 250 * (0.25 + this.u[(j + 9) & grainMask]);
    this.fx = Math.cos(g) * R;
    this.fy = Math.sin(g) * R * 0.7;
  }

  /** @param {Point[]} q @param {string} c @param {number} from @param {number} count @param {number} s @param {number} [sh] */
  grain(q, c, from, count, s, sh = 1.1) {
    const n = Math.round(count * this.grains);
    if (n <= 0 || this.bare) return;
    this.buffer();
    const last = q[3] ?? q[2];
    const tones = [this.pixel(c, 0.55 * sh + 0.15), this.pixel(c, 0.85 * sh + 0.1), this.pixel(c, 1.05), this.pixel(c, 1.45)];
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const v of q) {
      x0 = Math.min(x0, v[0]);
      x1 = Math.max(x1, v[0]);
      y0 = Math.min(y0, v[1]);
      y1 = Math.max(y1, v[1]);
    }
    const reach = s ? 320 * s * s + 6 : 3;
    this.touch(x0 - reach, y0 - reach, x1 + reach, y1 + reach);
    for (let i = 0; i < n; i++) {
      const j = (from + i * 7) & grainMask;
      const k = (j + (i >> 9) * 1013) & grainMask;
      const u = this.u[j];
      const v = this.v[k];
      const w = this.w[(j + k) & grainMask];
      let x = (q[0][0] * (1 - u) + q[1][0] * u) * (1 - v) + (last[0] * (1 - u) + q[2][0] * u) * v;
      let y = (q[0][1] * (1 - u) + q[1][1] * u) * (1 - v) + (last[1] * (1 - u) + q[2][1] * u) * v;
      if (s) {
        this.fling(k, s);
        x += this.fx;
        y += this.fy;
      }
      this.dot(x, y, w > 0.94 ? 3 : w > 0.3 ? 2 : 1, tones[w < 0.38 ? 0 : w < 0.8 ? 1 : w < 0.96 ? 2 : 3]);
    }
  }

  /** @param {string} c @returns {HTMLCanvasElement} */
  wash(c) {
    const hex = lookColours[c] ?? lookTheme.soft;
    return this.keep(`wash${hex}`, () => {
      const s = this.makeCanvas(480, 270);
      const g = /** @type {CanvasRenderingContext2D} */ (s.getContext("2d"));
      g.fillStyle = lookTheme.bg;
      g.fillRect(0, 0, 480, 270);
      for (const [x, y, r, sq, h, a] of groundPools(hex)) {
        g.save();
        g.translate(x / 4, y / 4);
        g.scale(1, sq);
        const z = g.createRadialGradient(0, 0, 0, 0, 0, r / 4);
        z.addColorStop(0, h);
        z.addColorStop(0.5, `${h}66`);
        z.addColorStop(1, `${h}00`);
        g.globalAlpha = a;
        g.fillStyle = z;
        g.fillRect(-r / 4, -r / 4, r / 2, r / 2);
        g.restore();
      }
      return s;
    });
  }

  /** @param {string} from @param {string} to @param {number} e */
  ground(from, to, e) {
    const k = this.k;
    const fitted = this.fits();
    k.imageSmoothingEnabled = true;
    k.globalAlpha = 1;
    if (fitted) k.setTransform(1, 0, 0, 1, 0, 0);
    if (from === to || e >= 1 || e < unseen) {
      this.under = { first: this.settledGround(e < unseen ? from : to), over: null, share: 0 };
      k.drawImage(this.under.first, 0, 0);
      if (fitted) this.home();
      return;
    }
    const first = this.settledGround(from);
    const over = this.settledGround(to);
    this.under = { first, over, share: e };
    k.drawImage(first, 0, 0);
    k.globalAlpha = e;
    k.drawImage(over, 0, 0);
    k.globalAlpha = 1;
    if (fitted) this.home();
  }

  /** @param {number} a */
  veil(a) {
    if (a <= 0.004 || this.under === null) return;
    const k = this.k;
    const { first, over, share } = this.under;
    const all = Math.min(1, a);
    const second = all * share;
    const fitted = this.fits() && this.atHome();
    const { s, x, y } = this.fitted;
    const unfit = !fitted && (s !== 1 || x !== 0 || y !== 0);
    if (fitted) k.setTransform(1, 0, 0, 1, 0, 0);
    /** @param {HTMLCanvasElement} floor */
    const lay = (floor) => (unfit ? k.drawImage(floor, -x / s, -y / s, floor.width / s, floor.height / s) : k.drawImage(floor, 0, 0));
    if (second < 1) {
      k.globalAlpha = (all - second) / (1 - second);
      lay(first);
    }
    if (over !== null) {
      k.globalAlpha = second;
      lay(over);
    }
    k.globalAlpha = 1;
    if (fitted) this.home();
  }

  /** @param {string} tone @returns {HTMLCanvasElement} */
  settledGround(tone) {
    const had = this.floors.find((one) => one.tone === tone);
    const fitted = this.fits();
    const { s, x, y } = this.fitted;
    const canvas = had?.canvas ?? (this.floors.length < floorsHeld ? this.makeCanvas(fitted ? this.main.canvas.width : lookWide, fitted ? this.main.canvas.height : lookTall) : this.floors[floorsHeld - 1].canvas);
    if (had === undefined) {
      const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
      g.imageSmoothingEnabled = true;
      if (fitted) g.setTransform(s, 0, 0, s, x, y);
      g.drawImage(this.wash(tone), 0, 0, lookWide, lookTall);
    }
    this.floors = [{ tone, canvas }, ...this.floors.filter((one) => one.canvas !== canvas)];
    return canvas;
  }

  /** @param {number} t @param {boolean} [awake] @param {[number, number]} [at] */
  ring(t, awake = true, [x, y] = [132, 96]) {
    const c = awake ? "jarvis" : "slab";
    const b = 1 + 0.06 * Math.sin(t * 2.2);
    this.lamp(x, y, 84 * b, c, awake ? 0.5 : 0.2);
    this.lamp(x, y, 26, "#FFFFFF", awake ? 1 : 0.4);
    const k = this.k;
    for (const [r, a, s, w] of [[22, 0, 6.3, 2.5], [33, t * 0.8, 4.2, 3], [40, -t * 0.5, 1.4, 2]]) {
      k.globalAlpha = awake ? 1 : 0.6;
      k.strokeStyle = this.colour(r === 40 && awake ? "next" : c);
      k.lineWidth = w;
      k.beginPath();
      k.arc(x, y, r, a, a + s);
      k.stroke();
    }
    k.globalAlpha = 1;
  }

  /** @param {number} yaw @param {number} pitch @param {number} scale @param {number} x @param {number} y @param {number} [depth] */
  camera(yaw, pitch, scale, x, y, depth = 0) {
    this.view = { c: Math.cos(yaw), s: Math.sin(yaw), p: Math.sin(pitch), q: Math.cos(pitch), S: scale, ox: x, oy: y, k: depth };
  }

  /** @param {Point} a @returns {[number, number, number]} */
  project(a) {
    const C = this.view;
    const z = a[2] ?? 0;
    const X = a[0] * C.c - a[1] * C.s;
    const D = a[0] * C.s + a[1] * C.c;
    const d = D * C.q + z * C.p;
    const f = C.S / (1 - C.k * d);
    return [C.ox + X * f, C.oy + (D * C.p - z * C.q) * f, d];
  }

  begin() {
    this.shapes = [];
  }

  /** @param {Point[]} f @param {string} c @param {Extras} [o] */
  face(f, c, o = {}) {
    this.shapes.push({ f, c, ...o });
  }

  /** @param {Point[]} l @param {string} c @param {number} w @param {Extras} [o] */
  wire(l, c, w, o = {}) {
    if (l.length > 1) this.shapes.push({ l, c, w, ...o });
  }

  /** @param {Point} b @param {number} r @param {string} c @param {Extras} [o] */
  ball(b, r, c, o = {}) {
    this.shapes.push({ b, r, c, ...o });
  }

  /** @param {number} x @param {number} y @param {number} z @param {number} w @param {number} d @param {number} h @param {string} c @param {Extras} [o] */
  box(x, y, z, w, d, h, c, o = {}) {
    const X = x + w, Y = y + d, Z = z + h;
    const q = { ...o, m: [x + w / 2, y + d / 2, z] };
    /** @type {[Point[], number[] | 0][]} */
    const sides = [
      [[[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]], 0],
      [[[x, Y, Z], [X, Y, Z], [X, Y, z], [x, Y, z]], [0, 1]],
      [[[X, y, Z], [x, y, Z], [x, y, z], [X, y, z]], [0, -1]],
      [[[X, Y, Z], [X, y, Z], [X, y, z], [X, Y, z]], [1, 0]],
      [[[x, y, Z], [x, Y, Z], [x, Y, z], [x, y, z]], [-1, 0]],
    ];
    for (const [f, n] of sides) this.face(f, c, { ...q, n, win: n ? o.win : 0, hh: h, ww: n && n[0] ? d : w });
  }

  /** @param {number} [a] */
  end(a = 1) {
    let id = 0;
    for (const e of this.shapes) {
      e.id = id++;
      const f = e.f;
      const m = e.m ?? (f ? [0, 1, 2].map((i) => f.reduce((sum, v) => sum + (v[i] ?? 0), 0) / f.length) : (e.b ?? /** @type {Point[]} */ (e.l)[/** @type {Point[]} */ (e.l).length >> 1]));
      e.z = (e.L ?? 0) * 1e4 + this.project([m[0], m[1], e.m ? 0 : (m[2] ?? 0)])[2] + (e.up ?? 0);
    }
    this.shapes.sort((p, q) => /** @type {number} */ (p.z) - /** @type {number} */ (q.z));
    const whole = 1 - ease(this.scatter * 1.5);
    for (const e of this.shapes) {
      const alpha = (e.a ?? 1) * a;
      if (alpha < 0.01) continue;
      if (e.f) this.drawFace(e, alpha);
      else if (e.l) this.line(e.l.map((v) => this.project(v)), e.c, e.w ?? 2, alpha * whole, { shut: e.shut, flat: e.plain });
      else this.drawBall(e, alpha * whole);
    }
    this.settle(a);
  }

  /** @param {Shape} e @param {number} a */
  drawFace(e, a) {
    const q = /** @type {Point[]} */ (e.f).map((v) => this.project(v));
    let size = 0;
    for (let i = 0; i < q.length; i++) {
      const u = q[i], v = q[(i + 1) % q.length];
      size += u[0] * v[1] - v[0] * u[1];
    }
    size /= 2;
    if (size < 0.5 && !e.two) return;
    const C = this.view;
    const c = this.colour(e.c);
    const sh = e.sh ?? (e.n ? 0.74 - 0.2 * (e.n[0] * C.c - e.n[1] * C.s) : 1.1);
    const hot = e.hot ?? 0;
    const S = this.scatter;
    const so = S > 0.02 ? a * (1 - ease(S * 1.5)) : a;
    if (this.bare) {
      this.area(q, "slab", so * bareFill);
      if (!e.bare) this.line(q, "slab", 1.5, so * 0.7, { shut: 1 });
      return;
    }
    this.areas(q, lookTheme.deep, so * (e.see ?? 0.94), this.shade(c, sh), so * (e.n ? 0.34 : 0.5) * (e.fl ?? 1) + hot * 0.22 * so);
    if (!e.bare) this.line(q, this.shade(c, 1.12), 2, so * (e.ed ?? 0.95), { shut: 1, flat: e.plain });
    else if (!e.nb) this.line(q, c, 1, so * 0.25, { shut: 1 });
    if (S > 0.02) this.grain(q, c, /** @type {number} */ (e.id) * 97, Math.min(1500, Math.abs(size) / 34 + 6) | 0, S);
    if (e.win && a > 0.3) this.windows(q, e, so);
  }

  /** @param {Point[]} q @param {Shape} e @param {number} a */
  windows(q, e, a) {
    const nx = Math.max(1, Math.round((e.ww ?? 1) / 0.62));
    const nz = Math.max(1, Math.round((e.hh ?? 1) / 0.62));
    /** @param {number} u @param {number} v @returns {Point} */
    const at = (u, v) => [(q[0][0] * (1 - u) + q[1][0] * u) * (1 - v) + (q[3][0] * (1 - u) + q[2][0] * u) * v, (q[0][1] * (1 - u) + q[1][1] * u) * (1 - v) + (q[3][1] * (1 - u) + q[2][1] * u) * v];
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const roll = this.w[(/** @type {number} */ (e.win) * 131 + i * 17 + j * 41 + (e.n && e.n[0] ? 7 : 0)) & grainMask];
        if (roll > (e.lit ?? 0.52)) continue;
        const u = (i + 0.28) / nx, v = (j + 0.3) / nz, U = u + 0.44 / nx, V = v + 0.42 / nz;
        this.area([at(u, v), at(U, v), at(U, V), at(u, V)], "#FFF0C4", a * Math.min(1, 0.55 + roll * 0.8));
      }
    }
  }

  /** @param {Shape} e @param {number} a */
  drawBall(e, a) {
    const size = /** @type {number} */ (e.r) * this.view.S;
    if (size < 0.5 || a < 0.01) return;
    const [x, y] = this.project(/** @type {Point} */ (e.b));
    const c = this.colour(e.c);
    const k = this.k;
    if (e.glow) this.lamp(x, y, size * e.glow, c, a * 0.8);
    k.beginPath();
    k.arc(x, y, size, 0, 7);
    const under = Math.min(1, a) * 0.94, over = Math.min(1, a) * 0.82;
    const all = 1 - (1 - under) * (1 - over);
    k.globalAlpha = this.bare ? Math.min(1, a) * bareFill : all;
    k.fillStyle = c;
    if (!this.bare) {
      const g = k.createRadialGradient(x - size * 0.35, y - size * 0.4, size * 0.1, x, y, size);
      g.addColorStop(0, this.laid(lookTheme.deep, c, over / all));
      g.addColorStop(1, this.laid(lookTheme.deep, this.shade(c, 0.4), over / all));
      k.fillStyle = g;
    }
    k.fill();
    k.globalAlpha = Math.min(1, a);
    k.strokeStyle = c;
    k.lineWidth = 2;
    k.stroke();
    k.globalAlpha = 1;
  }

  /** @param {number} x @param {number} y @param {number} w @param {number} h @param {number} r */
  round(x, y, w, h, r) {
    const k = this.k;
    k.beginPath();
    if (typeof k.roundRect === "function") k.roundRect(x, y, w, h, r);
    else k.rect(x, y, w, h);
  }

  /** @param {number} x @param {number} y @param {number} w @param {number} h @param {number} a @param {{ r?: number, f?: number, bg?: string, on?: boolean | number, c?: string }} [o] */
  card(x, y, w, h, a, o = {}) {
    if (a <= 0.01) return;
    const k = this.k;
    this.round(x, y, w, h, o.r ?? 20);
    k.globalAlpha = Math.min(1, a) * (o.f ?? 0.78);
    k.fillStyle = o.bg ?? "#141722";
    k.fill();
    k.globalAlpha = Math.min(1, a) * (o.on ? 1 : 0.22);
    k.strokeStyle = this.colour(o.c ?? "#C9D3E6");
    k.lineWidth = o.on ? 3 : 1.5;
    k.stroke();
    k.globalAlpha = 1;
  }

  /** @param {number} x @param {number} y @param {number} w @param {number} h @param {number} share @param {string} c @param {number} a */
  meter(x, y, w, h, share, c, a) {
    const k = this.k;
    /** @param {number} W @param {string} col @param {number} A */
    const fill = (W, col, A) => {
      this.round(x, y, Math.max(W, h), h, h / 2);
      k.globalAlpha = Math.min(1, A);
      k.fillStyle = col;
      k.fill();
      k.globalAlpha = 1;
    };
    if (a <= 0.01) return;
    fill(w, "#FFFFFF", 0.13 * a);
    if (share > 0) fill(w * Math.min(1, share), this.colour(c), a);
  }

  /** @param {number} x @param {number} y @param {number} r @param {number} from @param {number} to @param {string} c @param {number} w @param {number} a @param {number} [squash] */
  arc(x, y, r, from, to, c, w, a, squash = 1) {
    if (a <= 0.01 || r <= 0) return;
    const k = this.k;
    k.beginPath();
    k.ellipse(x, y, r, r * squash, 0, from, to);
    k.strokeStyle = this.colour(c);
    k.lineCap = "round";
    if (!this.bare) {
      k.globalAlpha = Math.min(1, a) * 0.14;
      k.lineWidth = w * 4;
      k.stroke();
    }
    k.globalAlpha = Math.min(1, a);
    k.lineWidth = w;
    k.stroke();
    k.globalAlpha = 1;
  }

  /** @param {number} x @param {number} y @param {number} r @param {number | null} share @param {string} c @param {number} a @param {string} value @param {string} name */
  dial(x, y, r, share, c, a, value, name) {
    this.arc(x, y, r, 2.36, 7.07, "#FFFFFF", 12, 0.13 * a);
    if (share !== null) this.arc(x, y, r, 2.36, 2.36 + 4.71 * Math.max(0, Math.min(1, share)), c, 12, a);
    this.text(value, x, y - 4, r * 0.5, lookTheme.ink, a, "center", 700);
    this.text(name, x, y + r * 0.82, 32, lookTheme.soft, a, "center", 500, true);
  }

  /**
   * @param {(pen: Pen, t: number) => void} thing @param {number} t @param {number} x @param {number} y @param {number} size @param {number} a
   * @param {{ thin?: boolean | number, yaw?: number, pitch?: number, spin?: number, c?: string, flat?: boolean, sway?: number }} [o]
   */
  model(thing, t, x, y, size, a, o = {}) {
    this.camera((o.yaw ?? 0.74) + (o.sway ?? 0.08) * Math.sin(t * 0.3 + x) + (o.spin ?? 0), o.pitch ?? 0.62, size, x, y);
    if (!o.flat) this.lamp(x, y, size * 8, o.c ?? "jarvis", 0.13 * a);
    this.begin();
    thing(this, t);
    if (o.thin) for (const q of this.shapes) if (q.w) q.w = Math.max(1, q.w * 0.42);
    this.end(a);
  }

  /** @param {number} x @param {number} y @param {number} R @param {number} t @param {number} a @param {{ n?: number, c?: string, s?: number, w?: number, j?: number, wait?: boolean }} [o] */
  swarm(x, y, R, t, a, o = {}) {
    if (a <= 0.01) return;
    this.buffer();
    const n = Math.round((o.n ?? 8600) * (this.grains < 1 ? 0.45 : 1));
    const c = this.colour(o.c ?? "jarvis");
    const tones = [this.pixel(c, 0.45), this.pixel(c, 0.8), this.pixel(c, 1.2), 0xffffffff];
    const squash = o.s ?? 1;
    const S = this.scatter;
    this.lamp(x, y, R * 2.3, c, 0.3 * a);
    const reach = R * 1.7 + S * S * 320;
    this.touch(x - reach, y - reach, x + reach, y + reach);
    for (let i = 0; i < n; i++) {
      const j = i & grainMask;
      const core = i % 12 === 0;
      const z = 1 - (2 * (i + 0.5)) / n;
      const q = Math.sqrt(1 - z * z);
      const g = i * 2.39996 + t * (o.w ?? 0.35) * (o.s !== undefined ? 1 + 1.6 * this.u[j] : 1);
      const b = (core ? 0.26 : 1) * R * (1 + (o.j ?? 0.03) * Math.sin(t * 5 + this.v[j] * 18 + z * 6) + (this.w[j] > 0.94 ? 0.28 * this.u[j] : 0)) * (o.s !== undefined ? 0.35 + 0.75 * this.u[j] : 1);
      const D = q * Math.sin(g);
      const Z = z * squash;
      const d = D * 0.93 - Z * 0.36;
      if (d < -0.35 && i % 3) continue;
      let X = x + q * Math.cos(g) * b;
      let Y = y + (Z * 0.93 + D * 0.36) * b;
      if (S) {
        this.fling(j, S);
        X += this.fx;
        Y += this.fy;
      }
      this.dot(X, Y, this.w[j] > 0.93 && !core ? 3 : this.w[j] > 0.3 ? 2 : 1, tones[core ? 3 : d > 0.45 ? 2 : d > -0.1 ? 1 : 0]);
    }
    if (!o.wait) this.settle(a);
  }

  /** @param {number} u @param {number} layer @param {number} t @returns {number} */
  ridge(u, layer, t) {
    return 520 + layer * 66 + Math.sin(u * 6.1 + layer * 1.7 + t * 0.05) * (50 - layer * 5) + Math.sin(u * 13 + layer * 2.3) * 13;
  }

  /** @param {number} t @param {number} a @param {string[]} colours @param {number} [base] */
  hills(t, a, colours, base = 0) {
    for (let layer = 0; layer < 5; layer++) {
      /** @type {Point[]} */
      const q = [];
      for (let x = 0; x <= 1920; x += 24) q.push([x, base + this.ridge((x - 700) / 1120, layer, t)]);
      const shut = [...q, [1920, 1080], [0, 1080]];
      this.areas(shut, "#090B13", a * 0.8, colours[layer], a * (0.1 + layer * 0.012));
      this.line(q, colours[layer], 2, a * (0.35 + layer * 0.13));
    }
  }

  /** @param {number} u @param {number} layer @param {number} t @param {number} base @param {number} up @param {number} a @param {string} head @param {string} name @param {string} c @param {boolean} [on] */
  bead(u, layer, t, base, up, a, head, name, c, on = false) {
    const x = 700 + u * 1120;
    const y = base + this.ridge(u, layer, t);
    this.line([[x, y], [x, y - up]], c, 2.4, a * 0.8);
    this.lamp(x, y, on ? 60 : 34, c, a);
    this.arc(x, y, on ? 13 : 8, 0, 6.3, "#FFFFFF", 3, a);
    this.text(head, x, y - up - 62, 40, lookTheme.ink, a, "center", 700);
    this.text(name, x, y - up - 24, 32, on ? c : lookTheme.soft, a, "center", 500, true);
  }

  /** @param {[string, string, string?][]} list @param {number} a @param {string} c */
  stack(list, a, c) {
    for (let j = Math.min(4, list.length - 1); j >= 0; j--) {
      const [head, name, side] = list[j];
      const z = 1 / (1 + j * 0.17);
      const w = 960 * z, h = 190 * z;
      const x = 1250 - w / 2;
      const y = 700 - j * 138 * (1 - j * 0.035) + (1 - a) * 60;
      const A = a * (1 - j * 0.17);
      this.card(x, y, w, h, A, { f: 0.95, bg: j ? "#121520" : "#1A1E2B", on: !j, c });
      this.text(this.clip(head, w - (side ? 380 : 80) * z, 46 * z, 700), x + 40 * z, y + h * 0.36, 46 * z, j ? lookTheme.ink : c, A, "left", 700);
      this.text(this.clip(name, w - 80 * z, 36 * z, 500, true), x + 40 * z, y + h * 0.7, 36 * z, j ? lookTheme.soft : lookTheme.ink, A, "left", 500, true);
      if (side) this.text(side, x + w - 40 * z, y + h * 0.36, 34 * z, lookTheme.soft, A, "right", 500, true);
    }
  }

  /** @param {[string, string, string | null, string, string?][]} list @param {number} a @param {number} on @param {{ x?: number, w?: number, y?: number, h?: number }} [o] */
  list(list, a, on, o = {}) {
    const { x = 700, w = 1124, y: top = 196, h = 100 } = o;
    list.forEach((q, j) => {
      const g = ease(a * 1.5 - j * 0.07);
      const y = top + j * h;
      const right = this.wide(q[3], 36, 700);
      this.card(x, y, w, h - 14, g, { on: j === on, c: q[4] ?? "next", r: 14 });
      this.text(q[0], x + 32, y + h / 2 - 6, 46, lookTheme.ink, g, "left", 700);
      const mid = q[2] ? this.wide(q[2], 34, 500, true) + 40 : 0;
      this.text(this.clip(q[1], w - 200 - right - mid - 80, 38, 500, true), x + 200, y + h / 2 - 6, 38, lookTheme.ink, g, "left", 500, true);
      if (q[2]) this.text(q[2], x + w - 64 - right - mid / 2, y + h / 2 - 6, 34, lookTheme.soft, g, "center", 500, true);
      this.text(q[3], x + w - 32, y + h / 2 - 6, 36, q[4] ?? "watch", g, "right", 700);
    });
  }

  /** @param {number} x @param {number} y @param {number} z @param {number} w @param {number} d @param {number} h @param {number} [pad] @returns {[number, number, number, number]} */
  around(x, y, z, w, d, h, pad = 26) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const X of [x, x + w]) {
      for (const Y of [y, y + d]) {
        for (const Z of [z, z + h]) {
          const q = this.project([X, Y, Z]);
          x0 = Math.min(x0, q[0]);
          x1 = Math.max(x1, q[0]);
          y0 = Math.min(y0, q[1]);
          y1 = Math.max(y1, q[1]);
        }
      }
    }
    return [(x0 + x1) / 2, (y0 + y1) / 2, x1 - x0 + pad, y1 - y0 + pad];
  }

  /** @param {number} x @param {number} y @param {number} r @param {number} share @param {string} c @param {number} a @param {string} [clock] */
  clockRing(x, y, r, share, c, a, clock) {
    this.arc(x, y, r, 0, turn, "#FFFFFF", Math.max(4, r * 0.05), a * 0.2);
    if (share > 0) this.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + turn * Math.min(1, share), c, Math.max(5, r * 0.09), a);
    const read = clock === undefined ? null : /^(\d{1,2}):(\d{2})$/.exec(clock);
    if (read === null) return;
    const minute = (Number(read[2]) / 60) * turn;
    const hour = ((Number(read[1]) % 12) / 12) * turn + minute / 12;
    this.line([[x + Math.sin(hour) * r * 0.42, y - Math.cos(hour) * r * 0.42], [x, y], [x + Math.sin(minute) * r * 0.64, y - Math.cos(minute) * r * 0.64]], lookTheme.ink, Math.max(4, r * 0.07), a, { flat: 1 });
  }
}
