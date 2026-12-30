// @ts-check

/**
 * @typedef {{ button: string, tag: string, at: Record<string, string | number>, letter?: [string, number, number], big?: boolean }} Shape
 * @typedef {{ look: "part" | "glass", tag: string, at: Record<string, string | number>, letter?: [string, number, number], tags?: boolean }} Still
 * @typedef {{ viewBox: string, body: string, marks: string, shapes: Shape[], still: Still[], full: boolean, tight?: string }} Drawing
 * @typedef {{ kind: string, name: string, parts?: string[] }} Drawable
 * @typedef {(part: string) => string} NameOf
 */

export const plainTag = "A tag";
export const leastTap = 44;
export const drawnWide = 320;
const usualParts = /** @type {Record<string, string[]>} */ ({ controller: ["screen"], shortcuts: ["keypad", "dial", "oled"] });
const joystick = /** @type {Record<string, string>} */ ({ up: "Joystick up", down: "Joystick down", left: "Joystick left", right: "Joystick right", press: "Joystick, pressed in", a: "Top button (A)", b: "Second button (B)", x: "Third button (X)", y: "Bottom button (Y)" });
const spelt = /** @type {Record<string, string>} */ ({ star: "*", hash: "#" });
const legends = [["1", "2", "3", "a"], ["4", "5", "6", "b"], ["7", "8", "9", "c"], ["star", "0", "hash", "d"]];

/**
 * @param {string} button
 * @returns {boolean}
 */
export function isTag(button) {
  return button.startsWith("tag-");
}

/**
 * @param {string} button
 * @returns {boolean}
 */
export function isDial(button) {
  return button.startsWith("dial-");
}

/**
 * @param {string} kind
 * @param {string} button
 * @param {Record<string, string>} [labels]
 * @returns {string | undefined}
 */
export function picoButtonName(kind, button, labels = {}) {
  if (isTag(button)) return labels[button] ?? plainTag;
  if (kind !== "shortcuts" && Object.hasOwn(joystick, button)) return joystick[button];
  const key = /^key-([0-9a-d]|star|hash)$/.exec(button)?.[1];
  if (key !== undefined) return `Key ${legendOf(key)}`;
  const face = kind === "oldphone" ? /^b([1-6])$/.exec(button)?.[1] : undefined;
  if (face !== undefined) return `Button ${face}`;
  const dial = /^dial-([12])$/.exec(button)?.[1];
  return dial === undefined ? undefined : `Dial ${dial}`;
}

/**
 * @param {string} key
 * @returns {string}
 */
function legendOf(key) {
  return spelt[key] ?? key.toUpperCase();
}

/**
 * @param {string} button
 * @returns {string | null}
 */
export function partOf(button) {
  if (isTag(button)) return "tags";
  if (button.startsWith("key-")) return "keypad";
  if (button === "dial-1") return "dial";
  if (button === "dial-2") return "dialtwo";
  return Object.hasOwn(joystick, button) ? "screen" : null;
}

/**
 * @param {Drawable} gadget
 * @param {string} button
 * @returns {boolean}
 */
export function isFitted(gadget, button) {
  const part = gadget.kind === "clipon" ? "wire" : partOf(button);
  return gadget.parts === undefined || part === null || gadget.parts.includes(part);
}

/**
 * @param {number} tall
 * @returns {string}
 */
function box(tall) {
  return `M24 4H296Q316 4 316 24V${tall - 24}Q316 ${tall - 4} 296 ${tall - 4}H24Q4 ${tall - 4} 4 ${tall - 24}V24Q4 4 24 4Z`;
}

/**
 * @param {string} name
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 * @returns {Still}
 */
function reader(name, x, y, width, height) {
  return { look: "part", tag: "rect", at: { x, y, width, height, rx: 12 }, letter: [name, x + width / 2, y + height / 2 + 5], tags: true };
}

/** @type {Drawing} */
const controller = {
  viewBox: "0 0 320 188",
  body: box(188),
  marks: "M33 87l-7 7 7 7M107 87l7 7-7 7M63 57l7-7 7 7M63 131l7 7 7-7M152 62h54M152 80h72M152 98h40M152 116h64",
  still: [{ look: "glass", tag: "rect", at: { x: 136, y: 40, width: 108, height: 108, rx: 6 } }],
  shapes: [
    { button: "up", tag: "rect", at: { x: 52, y: 36, width: 36, height: 36, rx: 8 } },
    { button: "down", tag: "rect", at: { x: 52, y: 116, width: 36, height: 36, rx: 8 } },
    { button: "left", tag: "rect", at: { x: 12, y: 76, width: 36, height: 36, rx: 8 } },
    { button: "right", tag: "rect", at: { x: 92, y: 76, width: 36, height: 36, rx: 8 } },
    { button: "press", tag: "circle", at: { cx: 70, cy: 94, r: 18 } },
    ...["a", "b", "x", "y"].map((button, at) => ({ button, tag: "rect", at: { x: 254, y: 10 + at * 43, width: 54, height: 39, rx: 10 }, letter: /** @type {[string, number, number]} */ ([button.toUpperCase(), 281, 35 + at * 43]) })),
  ],
  full: false,
};

/** @type {Drawing} */
const oldphone = {
  viewBox: "0 0 320 300",
  body: "M100 4H220Q240 4 240 24V276Q240 296 220 296H100Q80 296 80 276V24Q80 4 100 4Z",
  marks: "M146 14h28M108 42h44M108 56h76",
  still: [{ look: "glass", tag: "rect", at: { x: 94, y: 24, width: 132, height: 48, rx: 6 } }],
  shapes: [1, 2, 3, 4, 5, 6].map((number, at) => {
    const x = 94 + (at % 2) * 70;
    const y = 82 + Math.floor(at / 2) * 68;
    return { button: `b${number}`, tag: "rect", at: { x, y, width: 62, height: 60, rx: 10 }, letter: [String(number), x + 31, y + 38], big: true };
  }),
  full: false,
  tight: "76 0 168 300",
};

/**
 * @param {string[]} parts
 * @returns {Drawing | null}
 */
function shortcuts(parts) {
  const has = (/** @type {string} */ part) => parts.includes(part);
  /** @type {Shape[]} */
  const shapes = [];
  /** @type {Still[]} */
  const still = [];
  let marks = "";
  let tall = 16;
  if (has("dial")) shapes.push({ button: "dial-1", tag: "circle", at: { cx: 56, cy: 48, r: 32 }, letter: ["Dial 1", 56, 53] });
  if (has("dialtwo")) shapes.push({ button: "dial-2", tag: "circle", at: { cx: 264, cy: 48, r: 32 }, letter: ["Dial 2", 264, 53] });
  if (has("oled")) {
    still.push({ look: "glass", tag: "rect", at: { x: 104, y: 20, width: 112, height: 56, rx: 6 } });
    marks = "M118 40h52M118 56h80";
  }
  if (shapes.length > 0 || still.length > 0) tall = 96;
  if (has("keypad")) {
    legends.forEach((line, row) => line.forEach((key, column) => shapes.push({ button: `key-${key}`, tag: "rect", at: { x: 20 + column * 72, y: tall + row * 64, width: 64, height: 56, rx: 10 }, letter: [legendOf(key), 52 + column * 72, tall + 36 + row * 64], big: true })));
    tall += 256;
  }
  if (has("tags")) {
    still.push(reader("Tag reader", 100, tall, 120, 52));
    tall += 60;
  }
  if (tall === 16) return null;
  return { viewBox: `0 0 320 ${tall + 8}`, body: box(tall + 8), marks, shapes, still, full: true };
}

const pins = (/** @type {number} */ y) => Array.from({ length: 20 }, (_, at) => `M${36 + at * 13} ${y}h5`).join("");
const widest = 296;
const between = 8;

/**
 * @typedef {{ part: string, words: string, wide: number }} Tile
 */

/**
 * @param {string} part
 * @param {string} name
 * @returns {Tile}
 */
function tile(part, name) {
  const letters = [...name];
  const words = letters.length > 30 ? `${letters.slice(0, 29).join("")}\u2026` : name;
  return { part, words, wide: Math.min(widest, Math.max(88, [...words].length * 9 + 28)) };
}

/**
 * @param {string[]} parts
 * @param {NameOf} nameOf
 * @returns {Tile[][]}
 */
function lined(parts, nameOf) {
  /** @type {Tile[][]} */
  const lines = [];
  let used = Infinity;
  for (const one of parts.map((part) => tile(part, nameOf(part)))) {
    if (used + between + one.wide > widest) {
      lines.push([one]);
      used = one.wide;
    } else {
      /** @type {Tile[]} */ (lines.at(-1)).push(one);
      used += between + one.wide;
    }
  }
  return lines;
}

/**
 * @param {string[]} parts
 * @returns {Drawing | null}
 */
function roombox(parts) {
  /** @type {Still[]} */
  const still = [];
  let marks = "";
  let tall = 16;
  if (parts.includes("sensors")) {
    [["Air", 60], ["Light", 160], ["Movement", 260]].forEach(([name, x]) => still.push({ look: "part", tag: "circle", at: { cx: x, cy: 44, r: 24 }, letter: [String(name), Number(x), 88] }));
    marks = "M50 40q5-5 10 0t10 0M50 48q5-5 10 0t10 0M160 34v-6M160 60v-6M147 44h-6M179 44h-6M153 44a7 7 0 1 0 14 0a7 7 0 1 0-14 0M253 44a7 7 0 1 0 14 0a7 7 0 1 0-14 0M246 34a18 18 0 0 0 0 20M274 34a18 18 0 0 1 0 20";
    tall = 104;
  }
  const lamp = parts.includes("light");
  const tags = parts.includes("tags");
  if (lamp) {
    const x = tags ? 68 : 160;
    still.push({ look: "part", tag: "path", at: { d: `M${x - 26} ${tall + 40}a26 26 0 0 1 52 0v6h-52Z` }, letter: ["Lamp", x, tall + 64] });
    marks += `M${x - 34} ${tall + 46}h68`;
  }
  if (tags) still.push(reader("Tag reader", lamp ? 136 : 88, tall, lamp ? 164 : 144, 68));
  if (lamp || tags) tall += 80;
  if (tall === 16 || parts.some((part) => !["sensors", "light", "tags"].includes(part))) return null;
  return { viewBox: `0 0 320 ${tall}`, body: box(tall), marks, shapes: [], still, full: false };
}

/**
 * @param {string[]} parts
 * @param {NameOf} nameOf
 * @returns {Drawing}
 */
function board(parts, nameOf) {
  /** @type {Still[]} */
  const still = [
    { look: "part", tag: "rect", at: { x: 6, y: 46, width: 36, height: 36, rx: 4 } },
    { look: "part", tag: "rect", at: { x: 136, y: 42, width: 44, height: 44, rx: 4 }, letter: ["Pico", 158, 69] },
    { look: "glass", tag: "rect", at: { x: 220, y: 36, width: 64, height: 56, rx: 4 } },
    { look: "part", tag: "circle", at: { cx: 60, cy: 40, r: 6 } },
  ];
  let tall = 128;
  for (const line of lined(parts, nameOf)) {
    let x = (drawnWide - line.reduce((sum, one) => sum + one.wide, 0) - between * (line.length - 1)) / 2;
    for (const one of line) {
      still.push({ look: "part", tag: "rect", at: { x, y: tall, width: one.wide, height: 40, rx: 12 }, letter: [one.words, x + one.wide / 2, tall + 25], tags: one.part === "tags" });
      x += one.wide + between;
    }
    tall += 48;
  }
  return { viewBox: `0 0 320 ${tall}`, body: "M30 12H290Q302 12 302 24V104Q302 116 290 116H30Q18 116 18 104V24Q18 12 30 12Z", marks: `${pins(20)}${pins(108)}`, shapes: [], still, full: false, tight: "2 8 304 112" };
}

/**
 * @param {Drawable} gadget
 * @param {NameOf} [nameOf]
 * @returns {Drawing}
 */
export function picoDrawing(gadget, nameOf = (part) => part) {
  const parts = gadget.parts ?? usualParts[gadget.kind] ?? [];
  const own = gadget.kind === "oldphone" ? oldphone : gadget.kind === "controller" && parts.includes("screen") ? controller : gadget.kind === "shortcuts" ? shortcuts(parts) : gadget.kind === "roombox" ? roombox(parts) : null;
  return own ?? board(parts, nameOf);
}
