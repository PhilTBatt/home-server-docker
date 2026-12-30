// @ts-check

/**
 * @typedef {{ page: number, use: number, size: number, at: number, low: number, high: number }} Bit
 * @typedef {{ id: string, index: number, connected: boolean, mapping: string, axes: number[], buttons: { pressed: boolean, value: number }[] }} Pad
 */

const keyNames = Object.freeze(/** @type {Record<number, string>} */ ({ 304: "A", 305: "B", 306: "C", 307: "X", 308: "Y", 309: "Z", 310: "L1", 311: "R1", 312: "L2", 313: "R2", 314: "SELECT", 315: "START", 316: "MODE", 317: "THUMBL", 318: "THUMBR" }));
const fallsBack = Object.freeze(/** @type {Record<string, string>} */ ({ A: "OK", B: "Back", C: "OK", X: "Delete", Y: "Space", Z: "OK", SELECT: "Menu", START: "OK", MODE: "Home", THUMBL: "OK", THUMBR: "OK" }));
const axisNames = Object.freeze(/** @type {Record<number, string>} */ ({ 0: "X", 1: "Y", 2: "Z", 3: "RX", 4: "RY", 5: "RZ", 6: "THROTTLE", 7: "RUDDER", 8: "WHEEL", 9: "RTRIGGER", 10: "LTRIGGER" }));
const oneSided = ["THROTTLE", "RTRIGGER", "LTRIGGER"];
const chromeButtons = ["A", "B", "X", "Y", "L1", "R1", "L2", "R2", "SELECT", "START", "THUMBL", "THUMBR", "", "", "", "", "MODE"];

/** @param {readonly number[]} says @returns {Bit[]} */
export function readBits(says) {
  /** @type {Bit[]} */
  const out = [];
  /** @type {number[]} */
  let uses = [];
  let page = 0, low = 0, high = 0, size = 0, count = 0, first = 0, bit = 0;
  for (let at = 0; at < says.length;) {
    const head = says[at] ?? 0, long = [0, 1, 2, 4][head & 3] ?? 0, value = says[at + 1] ?? 0, signed = (value << 24) >> 24;
    const tag = head & 0xfc;
    if (tag === 0x04) page = value;
    if (tag === 0x14) low = signed;
    if (tag === 0x24) high = signed;
    if (tag === 0x74) size = value;
    if (tag === 0x94) count = value;
    if (tag === 0x08) uses.push(value);
    if (tag === 0x18) first = value;
    if (tag === 0x28) uses = Array.from({ length: value - first + 1 }, (_, i) => first + i);
    if (tag === 0xa0) uses = [];
    if (tag === 0x80) {
      for (let i = 0; i < count; i += 1) out.push({ page, use: uses[i] ?? 0, size, at: bit + i * size, low, high });
      bit += count * size;
      uses = [];
    }
    at += 1 + long;
  }
  return out;
}

/** @param {readonly number[]} bytes @param {Bit} one */
function rawOf(bytes, one) {
  if (one.size === 1) return ((bytes[one.at >> 3] ?? 0) >> (one.at & 7)) & 1;
  return ((bytes[one.at >> 3] ?? 0) << 24) >> 24;
}

/** @param {Bit} one */
const codeOf = (one) => (one.page === 9 ? 303 + one.use : one.page === 2 ? ({ 0xc4: 9, 0xc5: 10 })[one.use] ?? -1 : one.use & 15);

/** @param {readonly number[]} says @param {readonly number[]} bytes */
function androidOf(says, bytes) {
  const bits = readBits(says);
  const keys = new Set(bits.filter((one) => one.page === 9 && rawOf(bytes, one) === 1).map((one) => keyNames[codeOf(one)] ?? "unknown"));
  /** @type {Map<string, number>} */
  const axes = new Map(bits.filter((one) => one.page !== 9).sort((a, b) => codeOf(a) - codeOf(b)).map((one) => {
    const name = axisNames[codeOf(one)] ?? "", raw = rawOf(bytes, one), way = (raw - one.low) / (one.high - one.low);
    return [name, oneSided.includes(name) ? way : way * 2 - 1];
  }));
  return { keys, axes };
}

/** @param {readonly number[]} says @param {readonly (readonly number[])[]} reports @returns {string[]} */
export function homeScreenHears(says, reports) {
  /** @type {string[]} */
  const heard = [];
  /** @type {Set<string>} */
  let was = new Set();
  for (const bytes of reports) {
    const { keys, axes } = androidOf(says, bytes);
    const now = new Set([...keys].flatMap((key) => fallsBack[key] ?? []));
    for (const [axis, back, on] of /** @type {const} */ ([["X", "Left", "Right"], ["Y", "Up", "Down"]])) {
      const at = axes.get(axis) ?? 0;
      if (Math.abs(at) >= 0.5) now.add(at < 0 ? back : on);
    }
    heard.push(...[...now].filter((one) => !was.has(one)));
    was = now;
  }
  return heard;
}

/** @param {string} id @param {number[]} axes @param {number[]} values @returns {Pad} */
const padFrom = (id, axes, values) => ({ id: `${id} (Vendor: 2e8a Product: 0005)`, index: 0, connected: true, mapping: "", axes, buttons: values.map((value) => ({ pressed: value > 0.12, value })) });

/** @type {Record<string, (name: string, says: readonly number[], bytes: readonly number[]) => Pad>} */
export const browsers = {
  "Chrome on a phone": (name, says, bytes) => {
    const { keys, axes } = androidOf(says, bytes);
    const last = (/** @type {string[]} */ names) => [...axes.keys()].findLast((one) => names.includes(one));
    const left = last(["LTRIGGER"]), right = last(["RTRIGGER", "THROTTLE"]), across = last(["RX", "Z"]), down = last(["RY", "RZ"]);
    const values = chromeButtons.map((one) => Number(keys.has(one)));
    if (left !== undefined && right !== undefined) values.splice(6, 2, axes.get(left) ?? 0, axes.get(right) ?? 0);
    return padFrom(`MicroPython ${name}`, [axes.get("X") ?? 0, axes.get("Y") ?? 0, axes.get(across ?? "") ?? 0, axes.get(down ?? "") ?? 0], values);
  },
  "a newer Chrome on a phone": (name, says, bytes) => {
    const { axes } = androidOf(says, bytes), pad = /** @type {Pad} */ (browsers["Chrome on a phone"]?.(name, says, bytes));
    pad.axes.push(...["RUDDER", "WHEEL"].flatMap((one) => axes.get(one) ?? []));
    pad.buttons.push(...[0, 0].map((value) => ({ pressed: false, value })));
    return pad;
  },
  ...Object.fromEntries([false, true].map((swapped) => [`Windows or a Mac, its spare axes ${swapped ? "last first" : "in order"}`, (/** @type {string} */ name, /** @type {readonly number[]} */ says, /** @type {readonly number[]} */ bytes) => {
    const bits = readBits(says), sticks = bits.filter((one) => one.page === 1), spare = bits.filter((one) => one.page === 2);
    /** @type {number[]} */
    const axes = [];
    for (const one of sticks) axes[one.use - 0x30] = rawOf(bytes, one) / 127;
    for (const one of swapped ? spare.toReversed() : spare) {
      let at = 0;
      while (axes[at] !== undefined) at += 1;
      axes[at] = rawOf(bytes, one) / 127;
    }
    return padFrom(name, Array.from(axes, (one) => one ?? 0), bits.filter((one) => one.page === 9).map((one) => rawOf(bytes, one)));
  }])),
  Linux: (name, says, bytes) => {
    const bits = readBits(says), flat = 254 >> 4;
    const stretch = (/** @type {number} */ raw) => (Math.abs(raw) <= flat ? 0 : Math.sign(raw) * Math.min(1, (Math.abs(raw) - flat) / (127 - 2 * flat)));
    return padFrom(`MicroPython ${name}`, bits.filter((one) => one.page !== 9).sort((a, b) => codeOf(a) - codeOf(b)).map((one) => stretch(rawOf(bytes, one))), bits.filter((one) => one.page === 9).map((one) => rawOf(bytes, one)));
  },
};
