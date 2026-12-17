import type { Element, Netlist } from "./model.js";

export type Solved = {
  ok: true;
  volts: Float64Array;
  amps: Record<string, number>;
  watts: Record<string, number>;
  note: null | "limited";
  speeds: Record<string, number>;
  path: "newton" | "damped" | "gmin" | "source" | "relaxed";
  iterations: number;
  steps: number;
  rushed: boolean;
};
export type Unsolved = { ok: false; why: "no-path" | "did-not-settle" | "bad-circuit"; words: string };
export type Held = { volts?: Readonly<Record<string, number>>; amps?: Readonly<Record<string, number>>; speeds?: Readonly<Record<string, number>> };
export type Sim = {
  dc(): Solved | Unsolved;
  step(seconds: number): Solved | Unsolved;
  retarget(netlist: Netlist): void;
  time(): number;
  hold?(held: Held): void;
  held?(): Held;
};
export type SimOptions = {
  reltol?: number;
  vntol?: number;
  abstol?: number;
  stepError?: number;
  maxSolves?: number;
  plainCap?: number;
  dampedCap?: number;
  gminCap?: number;
  sourceCap?: number;
  stepCap?: number;
};
export type Tie = { node: number; siemens: number };

export const solverConstants = {
  thermalVolts: (1.38064852e-23 / 1.6021766208e-19) * 300.15,
  junctionLeak: 1e-12,
  nodeLeak: 1e-12,
  strongTie: 1,
  weakTie: 1e-9,
  bodyDiodeAmps: 1e-14,
} as const;

export const solverWords = {
  didNotSettle: "The simulator could not find voltages that settle for this circuit.",
  noAnswer: "This circuit has no single answer, such as coils wired in a closed loop.",
  badValue: "A part in this circuit has a value the simulator cannot use.",
  badStep: "The time to step by must be more than zero.",
} as const;

const vt = solverConstants.thermalVolts;
const leak = solverConstants.junctionLeak;
const bodyAmps = solverConstants.bodyDiodeAmps;
const bodyCritical = vt * Math.log(vt / (Math.SQRT2 * bodyAmps));
const smallestPivot = 1e-14;
const largestExp = 700;
const softAfter = 4;
const leapAfter = 3;
const mostNoiseAmps = 1e-8;
const mostNoiseVolts = 0.25;
const quietShare = 1e-12;
const quietFloor = 1e-15;
const quietSpeed = 1e-12;
const quietMost = 0.5;
const quietStride = 0.25;

let outAmps = 0;
let outSiemens = 0;
let outGate = 0;
let wasLimited = false;

function junction(volts: number, saturation: number, vte: number): void {
  if (volts >= -3 * vte) {
    const grown = Math.exp(Math.min(largestExp, volts / vte));
    outAmps = saturation * (grown - 1);
    outSiemens = (saturation * grown) / vte;
  } else {
    let arg = (3 * vte) / (volts * Math.E);
    arg = arg * arg * arg;
    outAmps = -saturation * (1 + arg);
    outSiemens = (saturation * 3 * arg) / volts;
  }
}

function limitJunction(next: number, last: number, vte: number, critical: number): number {
  if (next > critical && Math.abs(next - last) > 2 * vte) {
    wasLimited = true;
    if (last > 0) {
      const arg = 1 + (next - last) / vte;
      return arg > 0 ? last + vte * Math.log(arg) : critical;
    }
    return vte * Math.log(next / vte);
  }
  if (next < 0) {
    const floor = last > 0 ? -last - 1 : 2 * last - 1;
    if (next < floor) {
      wasLimited = true;
      return floor;
    }
  }
  return next;
}

function limitGate(next: number, last: number, threshold: number): number {
  const high = Math.abs(2 * (last - threshold)) + 2;
  const low = high / 2 + 2;
  const top = threshold + 3.5;
  const change = next - last;
  if (last >= threshold) {
    if (last >= top) {
      if (change <= 0) {
        if (next >= top) return -change > low ? last - low : next;
        return Math.max(next, threshold + 2);
      }
      return change >= high ? last + high : next;
    }
    return change <= 0 ? Math.max(next, threshold - 0.5) : Math.min(next, threshold + 4);
  }
  if (change <= 0) return -change > high ? last - high : next;
  const edge = threshold + 0.5;
  if (next <= edge) return change > low ? last + low : next;
  return edge;
}

function limitDrain(next: number, last: number): number {
  if (last >= 3.5) {
    if (next > last) return Math.min(next, 3 * last + 2);
    return next < 3.5 ? Math.max(next, 2) : next;
  }
  return next > last ? Math.min(next, 4) : Math.max(next, -0.5);
}

function channel(gate: number, drain: number, threshold: number, gain: number, slope: number): void {
  const over = gate - threshold;
  if (over <= 0) {
    outAmps = 0;
    outGate = 0;
    outSiemens = 0;
    return;
  }
  const lifted = gain * (1 + slope * drain);
  if (over <= drain) {
    outAmps = lifted * over * over * 0.5;
    outGate = lifted * over;
    outSiemens = slope * gain * over * over * 0.5;
  } else {
    outAmps = lifted * drain * (over - 0.5 * drain);
    outGate = lifted * drain;
    outSiemens = lifted * (over - drain) + slope * gain * drain * (over - 0.5 * drain);
  }
}

type Pattern = { lowStart: Int32Array; low: Int32Array; upStart: Int32Array; up: Int32Array; leftStart: Int32Array; left: Int32Array };

let plainFactor = false;

function patternOf(n: number, filled: Uint8Array): Pattern {
  for (let k = 0; k < n; k += 1) {
    for (let i = k + 1; i < n; i += 1) {
      if (filled[i * n + k] === 0) continue;
      for (let j = k + 1; j < n; j += 1) if (filled[k * n + j] === 1) filled[i * n + j] = 1;
    }
  }
  const lowStart = new Int32Array(n + 1);
  const upStart = new Int32Array(n + 1);
  const leftStart = new Int32Array(n + 1);
  const low: number[] = [];
  const up: number[] = [];
  const left: number[] = [];
  for (let k = 0; k < n; k += 1) {
    for (let i = k + 1; i < n; i += 1) if (filled[i * n + k] === 1) low.push(i);
    for (let j = k + 1; j < n; j += 1) if (filled[k * n + j] === 1) up.push(j);
    for (let j = 0; j < k; j += 1) if (filled[k * n + j] === 1) left.push(j);
    lowStart[k + 1] = low.length;
    upStart[k + 1] = up.length;
    leftStart[k + 1] = left.length;
  }
  return { lowStart, low: Int32Array.from(low), upStart, up: Int32Array.from(up), leftStart, left: Int32Array.from(left) };
}

function factor(a: Float64Array, n: number, swaps: Int32Array, columns: Int32Array, isBranch: Uint8Array, pattern: Pattern | null): boolean {
  let k = 0;
  if (pattern !== null) {
    const lowStart = pattern.lowStart;
    const low = pattern.low;
    const upStart = pattern.upStart;
    const up = pattern.up;
    for (; k < n; k += 1) {
      const rowK = k * n;
      const diagonal = Math.abs(a[rowK + k] as number);
      let best = diagonal;
      let row = k;
      const first = lowStart[k] as number;
      const last = lowStart[k + 1] as number;
      for (let place = first; place < last; place += 1) {
        const i = low[place] as number;
        const size = Math.abs(a[i * n + k] as number);
        if (size > best) {
          best = size;
          row = i;
        }
      }
      if (best !== best || best === Infinity) return false;
      if (isBranch[k] === 1) {
        if (!(best > smallestPivot)) return false;
      } else if (best < solverConstants.nodeLeak) {
        a[rowK + k] = solverConstants.nodeLeak;
        row = k;
        best = solverConstants.nodeLeak;
      }
      if (diagonal >= 1e-3 * best) row = k;
      if (row !== k) break;
      swaps[k] = k;
      const pivot = a[rowK + k] as number;
      const from = upStart[k] as number;
      const to = upStart[k + 1] as number;
      for (let place = first; place < last; place += 1) {
        const rowI = (low[place] as number) * n;
        let scale = a[rowI + k] as number;
        if (scale === 0) continue;
        scale /= pivot;
        a[rowI + k] = scale;
        for (let c = from; c < to; c += 1) {
          const j = up[c] as number;
          a[rowI + j] = (a[rowI + j] as number) - scale * (a[rowK + j] as number);
        }
      }
    }
  }
  plainFactor = pattern !== null && k === n;
  for (; k < n; k += 1) {
    const rowK = k * n;
    const diagonal = Math.abs(a[rowK + k] as number);
    let best = diagonal;
    let row = k;
    for (let i = k + 1; i < n; i += 1) {
      const size = Math.abs(a[i * n + k] as number);
      if (size > best) {
        best = size;
        row = i;
      }
    }
    if (best !== best || best === Infinity) return false;
    if (isBranch[k] === 1) {
      if (!(best > smallestPivot)) return false;
    } else if (best < solverConstants.nodeLeak) {
      a[rowK + k] = solverConstants.nodeLeak;
      row = k;
      best = solverConstants.nodeLeak;
    }
    if (diagonal >= 1e-3 * best) row = k;
    swaps[k] = row;
    if (row !== k) {
      const rowR = row * n;
      for (let j = 0; j < n; j += 1) {
        const held = a[rowK + j] as number;
        a[rowK + j] = a[rowR + j] as number;
        a[rowR + j] = held;
      }
    }
    const pivot = a[rowK + k] as number;
    let count = 0;
    for (let j = k + 1; j < n; j += 1) {
      if (a[rowK + j] !== 0) {
        columns[count] = j;
        count += 1;
      }
    }
    for (let i = k + 1; i < n; i += 1) {
      const rowI = i * n;
      let scale = a[rowI + k] as number;
      if (scale === 0) continue;
      scale /= pivot;
      a[rowI + k] = scale;
      for (let c = 0; c < count; c += 1) {
        const j = columns[c] as number;
        a[rowI + j] = (a[rowI + j] as number) - scale * (a[rowK + j] as number);
      }
    }
  }
  return true;
}

function substitute(a: Float64Array, n: number, swaps: Int32Array, b: Float64Array, pattern: Pattern | null): void {
  if (pattern !== null) {
    const leftStart = pattern.leftStart;
    const left = pattern.left;
    const upStart = pattern.upStart;
    const up = pattern.up;
    for (let i = 1; i < n; i += 1) {
      const rowI = i * n;
      let sum = b[i] as number;
      const last = leftStart[i + 1] as number;
      for (let place = leftStart[i] as number; place < last; place += 1) {
        const j = left[place] as number;
        const lower = a[rowI + j] as number;
        if (lower !== 0) sum -= lower * (b[j] as number);
      }
      b[i] = sum;
    }
    for (let i = n - 1; i >= 0; i -= 1) {
      const rowI = i * n;
      let sum = b[i] as number;
      const last = upStart[i + 1] as number;
      for (let place = upStart[i] as number; place < last; place += 1) {
        const j = up[place] as number;
        const upper = a[rowI + j] as number;
        if (upper !== 0) sum -= upper * (b[j] as number);
      }
      b[i] = sum / (a[rowI + i] as number);
    }
    return;
  }
  for (let k = 0; k < n; k += 1) {
    const row = swaps[k] as number;
    if (row !== k) {
      const held = b[k] as number;
      b[k] = b[row] as number;
      b[row] = held;
    }
  }
  for (let i = 1; i < n; i += 1) {
    const rowI = i * n;
    let sum = b[i] as number;
    for (let j = 0; j < i; j += 1) {
      const lower = a[rowI + j] as number;
      if (lower !== 0) sum -= lower * (b[j] as number);
    }
    b[i] = sum;
  }
  for (let i = n - 1; i >= 0; i -= 1) {
    const rowI = i * n;
    let sum = b[i] as number;
    for (let j = i + 1; j < n; j += 1) {
      const upper = a[rowI + j] as number;
      if (upper !== 0) sum -= upper * (b[j] as number);
    }
    b[i] = sum / (a[rowI + i] as number);
  }
}

function substituteAcross(a: Float64Array, n: number, swaps: Int32Array, b: Float64Array): void {
  for (let i = 0; i < n; i += 1) {
    let sum = b[i] as number;
    for (let j = 0; j < i; j += 1) {
      const upper = a[j * n + i] as number;
      if (upper !== 0) sum -= upper * (b[j] as number);
    }
    b[i] = sum / (a[i * n + i] as number);
  }
  for (let i = n - 1; i >= 0; i -= 1) {
    let sum = b[i] as number;
    for (let j = i + 1; j < n; j += 1) {
      const lower = a[j * n + i] as number;
      if (lower !== 0) sum -= lower * (b[j] as number);
    }
    b[i] = sum;
  }
  for (let k = n - 1; k >= 0; k -= 1) {
    const row = swaps[k] as number;
    if (row !== k) {
      const held = b[k] as number;
      b[k] = b[row] as number;
      b[row] = held;
    }
  }
}

function terminalsOf(element: Element): number[] {
  if (element.type === "r" || element.type === "l") return [element.a, element.b];
  if (element.type === "d") return [element.a, element.k];
  if (element.type === "q") return [element.c, element.b, element.e];
  if (element.type === "m") return [element.d, element.g, element.s];
  return [element.p, element.n];
}

function good(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function badValue(element: Element): boolean {
  if (element.type === "r") return !good(element.ohms) || element.ohms <= 0;
  if (element.type === "v") return !good(element.volts) || !good(element.ohms) || element.ohms <= 0 || (element.limit !== undefined && (!good(element.limit) || element.limit <= 0));
  if (element.type === "d") {
    const model = element.model;
    return !good(model.is) || model.is <= 0 || !good(model.n) || model.n <= 0 || !good(model.rs) || model.rs < 0;
  }
  if (element.type === "c") return !good(element.farads) || element.farads <= 0;
  if (element.type === "l") return !good(element.henries) || element.henries <= 0;
  if (element.type === "q") {
    const model = element.model;
    return !good(model.is) || model.is <= 0 || !good(model.bf) || model.bf <= 0 || !good(model.br) || model.br <= 0;
  }
  if (element.type === "m") {
    const model = element.model;
    return !good(model.vto) || !good(model.kp) || model.kp <= 0 || !good(model.lambda) || model.lambda < 0;
  }
  if (element.type === "motor") {
    const model = element.model;
    if (!good(model.ohms) || model.ohms <= 0 || !good(model.henries) || model.henries < 0) return true;
    return !good(model.backEmf) || !good(model.inertia) || model.inertia <= 0 || !good(model.friction) || model.friction <= 0;
  }
  return true;
}

function faultIn(netlist: Netlist): boolean {
  if (!Number.isInteger(netlist.nodes) || netlist.nodes < 0 || netlist.nodes > 4000) return true;
  if (netlist.nodes > 0 && (!Number.isInteger(netlist.ground) || netlist.ground < 0 || netlist.ground >= netlist.nodes)) return true;
  const seen = new Set<string>();
  for (const element of netlist.elements) {
    if (typeof element.id !== "string" || seen.has(element.id)) return true;
    seen.add(element.id);
    for (const node of terminalsOf(element)) {
      if (!Number.isInteger(node) || node < 0 || node >= netlist.nodes) return true;
    }
    if (badValue(element)) return true;
  }
  return false;
}

function sameTerminals(element: Element, terms: Int32Array, at: number): boolean {
  if (element.type === "r" || element.type === "l") return terms[at] === element.a && terms[at + 1] === element.b && terms[at + 2] === -1;
  if (element.type === "d") return terms[at] === element.a && terms[at + 1] === element.k && terms[at + 2] === -1;
  if (element.type === "q") return terms[at] === element.c && terms[at + 1] === element.b && terms[at + 2] === element.e;
  if (element.type === "m") return terms[at] === element.d && terms[at + 1] === element.g && terms[at + 2] === element.s;
  return terms[at] === element.p && terms[at + 1] === element.n && terms[at + 2] === -1;
}

function groupsOf(netlist: Netlist, everyLink: boolean): Int32Array {
  const parent = new Int32Array(netlist.nodes);
  for (let i = 0; i < parent.length; i += 1) parent[i] = i;
  const find = (node: number): number => {
    let root = node;
    while (parent[root] !== root) root = parent[root] as number;
    let walk = node;
    while (parent[walk] !== root) {
      const next = parent[walk] as number;
      parent[walk] = root;
      walk = next;
    }
    return root;
  };
  const join = (left: number, right: number): void => {
    const a = find(left);
    const b = find(right);
    if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
  };
  for (const element of netlist.elements) {
    if (element.type === "c") {
      if (everyLink) join(element.p, element.n);
    } else if (element.type === "m") {
      join(element.d, element.s);
      if (everyLink) join(element.g, element.s);
    } else {
      const nodes = terminalsOf(element);
      for (let i = 1; i < nodes.length; i += 1) join(nodes[0] as number, nodes[i] as number);
    }
  }
  for (let i = 0; i < parent.length; i += 1) parent[i] = find(i);
  return parent;
}

export function tiesOf(netlist: Netlist): Tie[] {
  if (faultIn(netlist) || netlist.nodes === 0) return [];
  const whole = groupsOf(netlist, true);
  const steady = groupsOf(netlist, false);
  const sizes = new Int32Array(netlist.nodes);
  for (let i = 0; i < netlist.nodes; i += 1) sizes[steady[i] as number] = (sizes[steady[i] as number] as number) + 1;
  const anchor = new Map<number, number>();
  for (const element of netlist.elements) {
    if (element.type === "v" && !anchor.has(steady[element.n] as number)) anchor.set(steady[element.n] as number, element.n);
  }
  const ties: Tie[] = [];
  const done = new Set<number>();
  const tied = new Set<number>();
  for (let node = 0; node < netlist.nodes; node += 1) {
    const group = steady[node] as number;
    if (done.has(group)) continue;
    done.add(group);
    if (group === steady[netlist.ground]) continue;
    const island = whole[node] as number;
    const alone = island !== whole[netlist.ground] && !tied.has(island);
    if (!alone && sizes[group] === 1) continue;
    if (alone) tied.add(island);
    ties.push({ node: anchor.get(group) ?? node, siemens: alone ? solverConstants.strongTie : solverConstants.weakTie });
  }
  return ties;
}

export function voltsAt(netlist: Netlist, solved: Solved, strip: string): number | null {
  const node = netlist.nodeOf[strip];
  return node === undefined || node >= solved.volts.length ? null : (solved.volts[node] as number);
}

function orderOf(count: number, cliques: readonly (readonly number[])[]): Int32Array {
  const linked = new Uint8Array(count * count);
  const degree = new Int32Array(count);
  for (const clique of cliques) {
    for (const a of clique) {
      for (const b of clique) {
        if (a >= 0 && b >= 0 && a !== b && linked[a * count + b] === 0) {
          linked[a * count + b] = 1;
          degree[a] = (degree[a] as number) + 1;
        }
      }
    }
  }
  const place = new Int32Array(count);
  const gone = new Uint8Array(count);
  const near = new Int32Array(count);
  for (let step = 0; step < count; step += 1) {
    let pick = -1;
    for (let i = 0; i < count; i += 1) {
      if (gone[i] === 0 && (pick < 0 || (degree[i] as number) < (degree[pick] as number))) pick = i;
    }
    place[pick] = step;
    gone[pick] = 1;
    let found = 0;
    for (let i = 0; i < count; i += 1) {
      if (gone[i] === 0 && linked[pick * count + i] === 1) {
        near[found] = i;
        found += 1;
        degree[i] = (degree[i] as number) - 1;
      }
    }
    for (let a = 0; a < found; a += 1) {
      const left = near[a] as number;
      for (let b = a + 1; b < found; b += 1) {
        const right = near[b] as number;
        if (linked[left * count + right] === 0) {
          linked[left * count + right] = 1;
          linked[right * count + left] = 1;
          degree[left] = (degree[left] as number) + 1;
          degree[right] = (degree[right] as number) + 1;
        }
      }
    }
  }
  return place;
}

export function createSim(netlist: Netlist, options: SimOptions = {}): Sim {
  const reltol = options.reltol ?? 1e-6;
  const vntol = options.vntol ?? 1e-9;
  const abstol = options.abstol ?? 1e-13;
  const stepError = options.stepError ?? 1e-3;
  const maxSolves = options.maxSolves ?? 64;
  const plainCap = options.plainCap ?? 100;
  const dampedCap = options.dampedCap ?? 400;
  const gminCap = options.gminCap ?? 100;
  const sourceCap = options.sourceCap ?? 100;
  const stepCap = options.stepCap ?? 40;

  let faulty = false;
  let signature = "";
  let nodes = 0;
  let size = 0;
  let nodeUnknowns = 0;
  let unknownOf = new Int32Array(0);
  let isBranch = new Uint8Array(0);
  let staticA = new Float64Array(0);
  let staticB = new Float64Array(0);
  let baseA = new Float64Array(0);
  let baseB = new Float64Array(0);
  let work = new Float64Array(0);
  let rhs = new Float64Array(0);
  let x = new Float64Array(0);
  let keptX = new Float64Array(0);
  let probe = new Float64Array(0);
  let swaps = new Int32Array(0);
  let columns = new Int32Array(0);
  let baseKey = NaN;
  let workHolds = false;
  let nonlinear = false;
  let dynamic = false;
  let solvedOnce = false;
  let warmable = false;
  let clock = 0;
  let fresh = true;
  let stepNext = 0;
  let stepLast = 0;
  let stepBefore = 0;
  let lastPath: Solved["path"] = "newton";
  let lastIterations = 0;
  let sourceScale = 1;
  let soft = false;
  let relax = 1;
  let rowNoise = new Float64Array(0);
  let nodeNoise = new Float64Array(0);
  let lastStrips: Record<string, number> = {};
  let lastVolts = new Float64Array(0);
  let shapeKnown = false;
  let shapeGround = 0;
  let shapeTypes: Element["type"][] = [];
  let shapeIds: string[] = [];
  let shapeTerms = new Int32Array(0);
  let tieRows = new Int32Array(0);
  let tieSiemens = new Float64Array(0);
  let qBaseIds: string[] = [];
  let pattern: Pattern | null = null;
  let plainWork = false;
  let quiet: Solved | null = null;
  let owed = 0;
  let leaned = false;
  let quietBefore = new Float64Array(0);
  let quietAfter = new Float64Array(0);

  let rIds: string[] = [];
  let rA = new Int32Array(0);
  let rB = new Int32Array(0);
  let rG = new Float64Array(0);

  let vIds: string[] = [];
  let vP = new Int32Array(0);
  let vN = new Int32Array(0);
  let vVolts = new Float64Array(0);
  let vG = new Float64Array(0);
  let vR = new Float64Array(0);
  let vLimit = new Float64Array(0);
  let vFolded = new Uint8Array(0);
  let keptFolded = new Uint8Array(0);

  let dIds: string[] = [];
  let dA = new Int32Array(0);
  let dK = new Int32Array(0);
  let dIs = new Float64Array(0);
  let dVte = new Float64Array(0);
  let dRs = new Float64Array(0);
  let dCritical = new Float64Array(0);
  let dVj = new Float64Array(0);
  let keptVj = new Float64Array(0);
  let dAmps = new Float64Array(0);
  let dSlope = new Float64Array(0);
  let dOffset = new Float64Array(0);

  let cIds: string[] = [];
  let cP = new Int32Array(0);
  let cN = new Int32Array(0);
  let cF = new Float64Array(0);
  let cV0 = new Float64Array(0);
  let cV1 = new Float64Array(0);
  let cV2 = new Float64Array(0);
  let cAmps = new Float64Array(0);
  let cSlope = new Float64Array(0);

  let lIds: string[] = [];
  let lA = new Int32Array(0);
  let lB = new Int32Array(0);
  let lRow = new Int32Array(0);
  let lH = new Float64Array(0);
  let lI0 = new Float64Array(0);
  let lI1 = new Float64Array(0);
  let lI2 = new Float64Array(0);
  let lSlope = new Float64Array(0);

  let qIds: string[] = [];
  let qC = new Int32Array(0);
  let qB = new Int32Array(0);
  let qE = new Int32Array(0);
  let qIs = new Float64Array(0);
  let qBf = new Float64Array(0);
  let qBr = new Float64Array(0);
  let qCritical = new Float64Array(0);
  let qVbe = new Float64Array(0);
  let qVbc = new Float64Array(0);
  let keptVbe = new Float64Array(0);
  let keptVbc = new Float64Array(0);
  let qLine = new Float64Array(0);
  let qSwamp = new Float64Array(0);

  let mIds: string[] = [];
  let mD = new Int32Array(0);
  let mG = new Int32Array(0);
  let mS = new Int32Array(0);
  let mVto = new Float64Array(0);
  let mKp = new Float64Array(0);
  let mLambda = new Float64Array(0);
  let mVgs = new Float64Array(0);
  let mVds = new Float64Array(0);
  let keptVgs = new Float64Array(0);
  let keptVds = new Float64Array(0);
  let mLine = new Float64Array(0);

  let tIds: string[] = [];
  let tP = new Int32Array(0);
  let tN = new Int32Array(0);
  let tModel = new Float64Array(0);
  let tI0 = new Float64Array(0);
  let tI1 = new Float64Array(0);
  let tI2 = new Float64Array(0);
  let tW0 = new Float64Array(0);
  let tW1 = new Float64Array(0);
  let tW2 = new Float64Array(0);
  let tSlope = new Float64Array(0);
  let tLine = new Float64Array(0);

  const addTo = (matrix: Float64Array, row: number, column: number, value: number): void => {
    if (row >= 0 && column >= 0) matrix[row * size + column] = (matrix[row * size + column] as number) + value;
  };
  const conduct = (matrix: Float64Array, a: number, b: number, siemens: number): void => {
    addTo(matrix, a, a, siemens);
    addTo(matrix, b, b, siemens);
    addTo(matrix, a, b, -siemens);
    addTo(matrix, b, a, -siemens);
  };
  const steer = (matrix: Float64Array, from: number, to: number, plus: number, minus: number, siemens: number): void => {
    addTo(matrix, from, plus, siemens);
    addTo(matrix, from, minus, -siemens);
    addTo(matrix, to, plus, -siemens);
    addTo(matrix, to, minus, siemens);
  };
  const push = (vector: Float64Array, from: number, to: number, amps: number): void => {
    if (from >= 0) vector[from] = (vector[from] as number) - amps;
    if (to >= 0) vector[to] = (vector[to] as number) + amps;
  };
  const at = (vector: Float64Array, index: number): number => (index < 0 ? 0 : (vector[index] as number));

  function sameShape(next: Netlist): boolean {
    if (!shapeKnown || faulty || next.nodes !== nodes || next.ground !== shapeGround) return false;
    const elements = next.elements;
    if (!Array.isArray(elements) || elements.length !== shapeIds.length) return false;
    for (let index = 0; index < elements.length; index += 1) {
      const element = elements[index] as Element;
      if (element.type !== shapeTypes[index] || element.id !== shapeIds[index] || !sameTerminals(element, shapeTerms, index * 3)) return false;
    }
    for (let index = 0; index < elements.length; index += 1) if (badValue(elements[index] as Element)) return false;
    return true;
  }

  function stampStatic(): void {
    staticA.fill(0);
    staticB.fill(0);
    for (let node = 0; node < nodes; node += 1) addTo(staticA, unknownOf[node] as number, unknownOf[node] as number, solverConstants.nodeLeak);
    for (let k = 0; k < tieRows.length; k += 1) addTo(staticA, tieRows[k] as number, tieRows[k] as number, tieSiemens[k] as number);
    let r = 0;
    let v = 0;
    let l = 0;
    for (const type of shapeTypes) {
      if (type === "r") {
        conduct(staticA, rA[r] as number, rB[r] as number, rG[r] as number);
        r += 1;
      } else if (type === "v") {
        if (vLimit[v] === Infinity) {
          conduct(staticA, vP[v] as number, vN[v] as number, vG[v] as number);
          push(staticB, vN[v] as number, vP[v] as number, (vVolts[v] as number) / (vR[v] as number));
        }
        v += 1;
      } else if (type === "l") {
        const row = lRow[l] as number;
        addTo(staticA, row, lA[l] as number, 1);
        addTo(staticA, row, lB[l] as number, -1);
        addTo(staticA, lA[l] as number, row, 1);
        addTo(staticA, lB[l] as number, row, -1);
        l += 1;
      }
    }
  }

  function structure(): Uint8Array {
    const filled = new Uint8Array(size * size);
    const mark = (row: number, column: number): void => {
      if (row >= 0 && column >= 0) filled[row * size + column] = 1;
    };
    const pair = (a: number, b: number): void => {
      mark(a, a);
      mark(b, b);
      mark(a, b);
      mark(b, a);
    };
    const block = (rows: readonly number[], columns: readonly number[]): void => {
      for (const row of rows) for (const column of columns) mark(row, column);
    };
    for (let i = 0; i < size; i += 1) mark(i, i);
    for (let k = 0; k < rIds.length; k += 1) pair(rA[k] as number, rB[k] as number);
    for (let k = 0; k < vIds.length; k += 1) pair(vP[k] as number, vN[k] as number);
    for (let k = 0; k < dIds.length; k += 1) pair(dA[k] as number, dK[k] as number);
    for (let k = 0; k < cIds.length; k += 1) pair(cP[k] as number, cN[k] as number);
    for (let k = 0; k < tIds.length; k += 1) pair(tP[k] as number, tN[k] as number);
    for (let k = 0; k < lIds.length; k += 1) block([lRow[k] as number, lA[k] as number, lB[k] as number], [lRow[k] as number, lA[k] as number, lB[k] as number]);
    for (let k = 0; k < qIds.length; k += 1) block([qC[k] as number, qB[k] as number, qE[k] as number], [qC[k] as number, qB[k] as number, qE[k] as number]);
    for (let k = 0; k < mIds.length; k += 1) block([mD[k] as number, mS[k] as number], [mD[k] as number, mG[k] as number, mS[k] as number]);
    return filled;
  }

  function refit(next: Netlist): void {
    const hadSolution = warmable;
    solvedOnce = false;
    warmable = hadSolution;
    fresh = true;
    baseKey = NaN;
    workHolds = false;
    if (!hadSolution) x.fill(0);
    lastStrips = next.nodeOf;
    let r = 0;
    let v = 0;
    let d = 0;
    let c = 0;
    let l = 0;
    let q = 0;
    let m = 0;
    let t = 0;
    let limited = false;
    for (const element of next.elements) {
      if (element.type === "r") {
        rG[r] = 1 / element.ohms;
        r += 1;
      } else if (element.type === "v") {
        vVolts[v] = element.volts;
        vR[v] = element.ohms;
        vG[v] = 1 / element.ohms;
        vLimit[v] = element.limit ?? Infinity;
        if (element.limit === undefined) vFolded[v] = 0;
        else limited = true;
        v += 1;
      } else if (element.type === "d") {
        dIs[d] = element.model.is;
        dVte[d] = element.model.n * vt;
        dRs[d] = element.model.rs;
        dCritical[d] = (dVte[d] as number) * Math.log((dVte[d] as number) / (Math.SQRT2 * element.model.is));
        d += 1;
      } else if (element.type === "c") {
        cF[c] = element.farads;
        cV1[c] = cV0[c] as number;
        cV2[c] = cV0[c] as number;
        c += 1;
      } else if (element.type === "l") {
        lH[l] = element.henries;
        lI1[l] = lI0[l] as number;
        lI2[l] = lI0[l] as number;
        x[lRow[l] as number] = lI0[l] as number;
        l += 1;
      } else if (element.type === "q") {
        qIs[q] = element.model.is;
        qBf[q] = element.model.bf;
        qBr[q] = element.model.br;
        qCritical[q] = vt * Math.log(vt / (Math.SQRT2 * element.model.is));
        q += 1;
      } else if (element.type === "m") {
        mVto[m] = element.model.vto;
        mKp[m] = element.model.kp;
        mLambda[m] = element.model.lambda;
        m += 1;
      } else {
        tModel[t * 5] = element.model.ohms;
        tModel[t * 5 + 1] = element.model.henries;
        tModel[t * 5 + 2] = element.model.backEmf;
        tModel[t * 5 + 3] = element.model.inertia;
        tModel[t * 5 + 4] = element.model.friction;
        tI1[t] = tI0[t] as number;
        tI2[t] = tI0[t] as number;
        tW1[t] = tW0[t] as number;
        tW2[t] = tW0[t] as number;
        t += 1;
      }
    }
    stampStatic();
    nonlinear = d + q + m > 0 || limited;
    keep();
  }

  function compile(next: Netlist): void {
    hush();
    if (sameShape(next)) {
      refit(next);
      return;
    }
    const oldStates = new Map<string, number[]>();
    for (let k = 0; k < cIds.length; k += 1) oldStates.set(`c ${cIds[k]}`, [cV0[k] as number]);
    for (let k = 0; k < lIds.length; k += 1) oldStates.set(`l ${lIds[k]}`, [lI0[k] as number]);
    for (let k = 0; k < tIds.length; k += 1) oldStates.set(`motor ${tIds[k]}`, [tI0[k] as number, tW0[k] as number]);
    for (let k = 0; k < dIds.length; k += 1) oldStates.set(`d ${dIds[k]}`, [dVj[k] as number]);
    for (let k = 0; k < qIds.length; k += 1) oldStates.set(`q ${qIds[k]}`, [qVbe[k] as number, qVbc[k] as number]);
    for (let k = 0; k < mIds.length; k += 1) oldStates.set(`m ${mIds[k]}`, [mVgs[k] as number, mVds[k] as number]);
    for (let k = 0; k < vIds.length; k += 1) oldStates.set(`v ${vIds[k]}`, [vFolded[k] as number]);
    const hadSolution = warmable;
    const oldVolts = lastVolts;
    const oldStrips = lastStrips;
    const oldNodes = nodes;

    faulty = faultIn(next);
    solvedOnce = false;
    warmable = hadSolution && !faulty;
    fresh = true;
    baseKey = NaN;
    workHolds = false;
    if (faulty) {
      nodes = 0;
      size = 0;
      return;
    }
    const elements = next.elements;
    nodes = next.nodes;
    shapeKnown = true;
    shapeGround = next.ground;
    shapeTypes = elements.map((element) => element.type);
    shapeIds = elements.map((element) => element.id);
    shapeTerms = new Int32Array(elements.length * 3).fill(-1);
    elements.forEach((element, index) => terminalsOf(element).forEach((node, place) => (shapeTerms[index * 3 + place] = node)));
    const count = (type: Element["type"]): number => elements.reduce((sum, element) => sum + (element.type === type ? 1 : 0), 0);
    const coils = count("l");
    nodeUnknowns = Math.max(0, nodes - 1);
    size = nodeUnknowns + coils;

    let shape = `${nodes} ${next.ground}`;
    for (const element of elements) shape += `|${element.type} ${terminalsOf(element).join(" ")}`;
    const first = new Int32Array(nodes);
    let unknown = 0;
    for (let node = 0; node < nodes; node += 1) {
      if (node === next.ground) {
        first[node] = -1;
      } else {
        first[node] = unknown;
        unknown += 1;
      }
    }
    const reorder = shape !== signature;
    if (reorder) {
      const cliques: number[][] = [];
      let coil = 0;
      for (const element of elements) {
        const clique = terminalsOf(element).map((node) => first[node] as number);
        if (element.type === "l") {
          clique.push(nodeUnknowns + coil);
          coil += 1;
        }
        cliques.push(clique);
      }
      const place = orderOf(size, cliques);
      unknownOf = new Int32Array(nodes);
      for (let node = 0; node < nodes; node += 1) unknownOf[node] = (first[node] as number) < 0 ? -1 : (place[first[node] as number] as number);
      lRow = new Int32Array(coils);
      isBranch = new Uint8Array(size);
      for (let k = 0; k < coils; k += 1) {
        lRow[k] = place[nodeUnknowns + k] as number;
        isBranch[lRow[k] as number] = 1;
      }
      signature = shape;
      staticA = new Float64Array(size * size);
      staticB = new Float64Array(size);
      baseA = new Float64Array(size * size);
      baseB = new Float64Array(size);
      work = new Float64Array(size * size);
      rhs = new Float64Array(size);
      keptX = new Float64Array(size);
      probe = new Float64Array(size);
      rowNoise = new Float64Array(size);
      nodeNoise = new Float64Array(size);
      swaps = new Int32Array(size);
      columns = new Int32Array(size);
    }
    x = new Float64Array(size);
    if (hadSolution) {
      const strips = Object.keys(next.nodeOf);
      if (strips.length > 0) {
        for (const strip of strips) {
          const before = oldStrips[strip];
          const now = next.nodeOf[strip] as number;
          if (before !== undefined && before < oldVolts.length && now < nodes && (unknownOf[now] as number) >= 0) {
            x[unknownOf[now] as number] = oldVolts[before] as number;
          }
        }
      } else if (oldNodes === nodes) {
        for (let node = 0; node < nodes; node += 1) {
          if ((unknownOf[node] as number) >= 0) x[unknownOf[node] as number] = oldVolts[node] as number;
        }
      }
    }
    lastStrips = next.nodeOf;

    const u = (node: number): number => unknownOf[node] as number;
    const resistors = count("r");
    rIds = [];
    rA = new Int32Array(resistors);
    rB = new Int32Array(resistors);
    rG = new Float64Array(resistors);
    const sources = count("v");
    vIds = [];
    vP = new Int32Array(sources);
    vN = new Int32Array(sources);
    vVolts = new Float64Array(sources);
    vG = new Float64Array(sources);
    vR = new Float64Array(sources);
    vLimit = new Float64Array(sources);
    vFolded = new Uint8Array(sources);
    keptFolded = new Uint8Array(sources);
    const diodes = count("d");
    dIds = [];
    dA = new Int32Array(diodes);
    dK = new Int32Array(diodes);
    dIs = new Float64Array(diodes);
    dVte = new Float64Array(diodes);
    dRs = new Float64Array(diodes);
    dCritical = new Float64Array(diodes);
    dVj = new Float64Array(diodes);
    keptVj = new Float64Array(diodes);
    dAmps = new Float64Array(diodes);
    dSlope = new Float64Array(diodes);
    dOffset = new Float64Array(diodes);
    const capacitors = count("c");
    cIds = [];
    cP = new Int32Array(capacitors);
    cN = new Int32Array(capacitors);
    cF = new Float64Array(capacitors);
    cV0 = new Float64Array(capacitors);
    cV1 = new Float64Array(capacitors);
    cV2 = new Float64Array(capacitors);
    cAmps = new Float64Array(capacitors);
    cSlope = new Float64Array(capacitors);
    lIds = [];
    lA = new Int32Array(coils);
    lB = new Int32Array(coils);
    lH = new Float64Array(coils);
    lI0 = new Float64Array(coils);
    lI1 = new Float64Array(coils);
    lI2 = new Float64Array(coils);
    lSlope = new Float64Array(coils);
    const transistors = count("q");
    qIds = [];
    qC = new Int32Array(transistors);
    qB = new Int32Array(transistors);
    qE = new Int32Array(transistors);
    qIs = new Float64Array(transistors);
    qBf = new Float64Array(transistors);
    qBr = new Float64Array(transistors);
    qCritical = new Float64Array(transistors);
    qVbe = new Float64Array(transistors);
    qVbc = new Float64Array(transistors);
    keptVbe = new Float64Array(transistors);
    keptVbc = new Float64Array(transistors);
    qLine = new Float64Array(transistors * 8);
    qSwamp = new Float64Array(transistors);
    const fets = count("m");
    mIds = [];
    mD = new Int32Array(fets);
    mG = new Int32Array(fets);
    mS = new Int32Array(fets);
    mVto = new Float64Array(fets);
    mKp = new Float64Array(fets);
    mLambda = new Float64Array(fets);
    mVgs = new Float64Array(fets);
    mVds = new Float64Array(fets);
    keptVgs = new Float64Array(fets);
    keptVds = new Float64Array(fets);
    mLine = new Float64Array(fets * 4);
    const motors = count("motor");
    tIds = [];
    tP = new Int32Array(motors);
    tN = new Int32Array(motors);
    tModel = new Float64Array(motors * 5);
    tI0 = new Float64Array(motors);
    tI1 = new Float64Array(motors);
    tI2 = new Float64Array(motors);
    tW0 = new Float64Array(motors);
    tW1 = new Float64Array(motors);
    tW2 = new Float64Array(motors);
    tSlope = new Float64Array(motors * 2);
    tLine = new Float64Array(motors * 4);

    const ties = tiesOf(next);
    tieRows = Int32Array.from(ties, (tie) => u(tie.node));
    tieSiemens = Float64Array.from(ties, (tie) => tie.siemens);

    for (const element of elements) {
      const old = oldStates.get(`${element.type} ${element.id}`);
      if (element.type === "r") {
        const k = rIds.length;
        rIds.push(element.id);
        rA[k] = u(element.a);
        rB[k] = u(element.b);
        rG[k] = 1 / element.ohms;
      } else if (element.type === "v") {
        const k = vIds.length;
        vIds.push(element.id);
        vP[k] = u(element.p);
        vN[k] = u(element.n);
        vVolts[k] = element.volts;
        vR[k] = element.ohms;
        vG[k] = 1 / element.ohms;
        vLimit[k] = element.limit ?? Infinity;
        vFolded[k] = old !== undefined && element.limit !== undefined ? (old[0] as number) : 0;
      } else if (element.type === "d") {
        const k = dIds.length;
        dIds.push(element.id);
        dA[k] = u(element.a);
        dK[k] = u(element.k);
        dIs[k] = element.model.is;
        dVte[k] = element.model.n * vt;
        dRs[k] = element.model.rs;
        dCritical[k] = (dVte[k] as number) * Math.log((dVte[k] as number) / (Math.SQRT2 * element.model.is));
        dVj[k] = old !== undefined ? (old[0] as number) : (dCritical[k] as number);
      } else if (element.type === "c") {
        const k = cIds.length;
        cIds.push(element.id);
        cP[k] = u(element.p);
        cN[k] = u(element.n);
        cF[k] = element.farads;
        const held = old !== undefined ? (old[0] as number) : 0;
        cV0[k] = held;
        cV1[k] = held;
        cV2[k] = held;
      } else if (element.type === "l") {
        const k = lIds.length;
        lIds.push(element.id);
        lA[k] = u(element.a);
        lB[k] = u(element.b);
        lH[k] = element.henries;
        const held = old !== undefined ? (old[0] as number) : 0;
        lI0[k] = held;
        lI1[k] = held;
        lI2[k] = held;
        x[lRow[k] as number] = held;
      } else if (element.type === "q") {
        const k = qIds.length;
        qIds.push(element.id);
        qC[k] = u(element.c);
        qB[k] = u(element.b);
        qE[k] = u(element.e);
        qIs[k] = element.model.is;
        qBf[k] = element.model.bf;
        qBr[k] = element.model.br;
        qCritical[k] = vt * Math.log(vt / (Math.SQRT2 * element.model.is));
        qVbe[k] = old !== undefined ? (old[0] as number) : (qCritical[k] as number);
        qVbc[k] = old !== undefined ? (old[1] as number) : 0;
      } else if (element.type === "m") {
        const k = mIds.length;
        mIds.push(element.id);
        mD[k] = u(element.d);
        mG[k] = u(element.g);
        mS[k] = u(element.s);
        mVto[k] = element.model.vto;
        mKp[k] = element.model.kp;
        mLambda[k] = element.model.lambda;
        mVgs[k] = old !== undefined ? (old[0] as number) : element.model.vto;
        mVds[k] = old !== undefined ? (old[1] as number) : 0;
      } else {
        const k = tIds.length;
        tIds.push(element.id);
        tP[k] = u(element.p);
        tN[k] = u(element.n);
        tModel[k * 5] = element.model.ohms;
        tModel[k * 5 + 1] = element.model.henries;
        tModel[k * 5 + 2] = element.model.backEmf;
        tModel[k * 5 + 3] = element.model.inertia;
        tModel[k * 5 + 4] = element.model.friction;
        const amps = old !== undefined ? (old[0] as number) : 0;
        const speed = old !== undefined ? (old[1] as number) : 0;
        tI0[k] = amps;
        tI1[k] = amps;
        tI2[k] = amps;
        tW0[k] = speed;
        tW1[k] = speed;
        tW2[k] = speed;
      }
    }
    qBaseIds = qIds.map((id) => `${id}.b`);
    if (reorder) pattern = size > 0 ? patternOf(size, structure()) : null;
    stampStatic();
    nonlinear = diodes + transistors + fets > 0 || vLimit.some((limit) => limit !== Infinity);
    dynamic = capacitors + coils + motors > 0;
    keep();
  }

  function keep(): void {
    keptX.set(x);
    keptVj.set(dVj);
    keptVbe.set(qVbe);
    keptVbc.set(qVbc);
    keptVgs.set(mVgs);
    keptVds.set(mVds);
    keptFolded.set(vFolded);
  }

  function restore(): void {
    x.set(keptX);
    dVj.set(keptVj);
    qVbe.set(keptVbe);
    qVbc.set(keptVbc);
    mVgs.set(keptVgs);
    mVds.set(keptVds);
    vFolded.set(keptFolded);
  }

  function coldStart(): void {
    x.fill(0);
    dVj.set(dCritical);
    qVbe.set(qCritical);
    qVbc.fill(0);
    mVgs.set(mVto);
    mVds.fill(0);
    vFolded.fill(0);
  }

  function buildBase(a0: number, a1: number, a2: number): void {
    const key = a0;
    if (key !== baseKey) {
      baseA.set(staticA);
      for (let k = 0; k < cIds.length; k += 1) {
        if (a0 > 0) conduct(baseA, cP[k] as number, cN[k] as number, (cF[k] as number) * a0);
      }
      for (let k = 0; k < lIds.length; k += 1) {
        if (a0 > 0) addTo(baseA, lRow[k] as number, lRow[k] as number, -(lH[k] as number) * a0);
      }
      for (let k = 0; k < tIds.length; k += 1) {
        const ohms = tModel[k * 5] as number;
        const henries = tModel[k * 5 + 1] as number;
        const backEmf = tModel[k * 5 + 2] as number;
        const drag = (tModel[k * 5 + 3] as number) * a0 + (tModel[k * 5 + 4] as number);
        const siemens = drag > 0 ? 1 / (henries * a0 + ohms + (backEmf * backEmf) / drag) : 0;
        tLine[k * 4] = siemens;
        conduct(baseA, tP[k] as number, tN[k] as number, siemens);
      }
      baseKey = key;
      workHolds = false;
    }
    for (let i = 0; i < size; i += 1) baseB[i] = (staticB[i] as number) * sourceScale;
    if (a0 > 0) {
      for (let k = 0; k < cIds.length; k += 1) {
        push(baseB, cP[k] as number, cN[k] as number, (cF[k] as number) * (a1 * (cV0[k] as number) + a2 * (cV1[k] as number)));
      }
      for (let k = 0; k < lIds.length; k += 1) {
        baseB[lRow[k] as number] = (lH[k] as number) * (a1 * (lI0[k] as number) + a2 * (lI1[k] as number));
      }
    }
    for (let k = 0; k < tIds.length; k += 1) {
      const henries = tModel[k * 5 + 1] as number;
      const backEmf = tModel[k * 5 + 2] as number;
      const inertia = tModel[k * 5 + 3] as number;
      const drag = inertia * a0 + (tModel[k * 5 + 4] as number);
      const ampsPast = a1 * (tI0[k] as number) + a2 * (tI1[k] as number);
      const speedPast = a1 * (tW0[k] as number) + a2 * (tW1[k] as number);
      const siemens = tLine[k * 4] as number;
      const offset = a0 > 0 && drag > 0 ? siemens * (-henries * ampsPast + (backEmf * inertia * speedPast) / drag) : 0;
      tLine[k * 4 + 1] = offset;
      tLine[k * 4 + 2] = drag > 0 ? backEmf / drag : 0;
      tLine[k * 4 + 3] = a0 > 0 && drag > 0 ? (-inertia * speedPast) / drag : 0;
      push(baseB, tP[k] as number, tN[k] as number, offset);
    }
  }

  function stampDevices(): void {
    for (let k = 0; k < vIds.length; k += 1) {
      const limit = vLimit[k] as number;
      if (limit === Infinity) continue;
      if (vFolded[k] !== 0) {
        push(rhs, vN[k] as number, vP[k] as number, limit);
        if (vFolded[k] === 2) conduct(work, vP[k] as number, vN[k] as number, vG[k] as number);
      } else {
        conduct(work, vP[k] as number, vN[k] as number, vG[k] as number);
        push(rhs, vN[k] as number, vP[k] as number, (vVolts[k] as number) * sourceScale * (vG[k] as number));
      }
    }
    for (let k = 0; k < dIds.length; k += 1) {
      const volts = dVj[k] as number;
      junction(volts, dIs[k] as number, dVte[k] as number);
      const amps = outAmps + leak * volts;
      const siemens = outSiemens + leak;
      const spread = 1 + siemens * (dRs[k] as number);
      dAmps[k] = amps;
      dSlope[k] = siemens / spread;
      dOffset[k] = (amps - siemens * volts) / spread;
      conduct(work, dA[k] as number, dK[k] as number, dSlope[k] as number);
      push(rhs, dA[k] as number, dK[k] as number, dOffset[k] as number);
    }
    for (let k = 0; k < qIds.length; k += 1) {
      const vbe = qVbe[k] as number;
      const vbc = qVbc[k] as number;
      junction(vbe, qIs[k] as number, vt);
      const forward = outAmps;
      const forwardSlope = outSiemens;
      junction(vbc, qIs[k] as number, vt);
      const reverse = outAmps;
      const reverseSlope = outSiemens;
      const bf = qBf[k] as number;
      const br = qBr[k] as number;
      const ic = forward - reverse - reverse / br - leak * vbc;
      const ib = forward / bf + leak * vbe + reverse / br + leak * vbc;
      const icBe = forwardSlope;
      const icBc = -reverseSlope * (1 + 1 / br) - leak;
      const ibBe = forwardSlope / bf + leak;
      const ibBc = reverseSlope / br + leak;
      const line = k * 8;
      qLine[line] = ic - icBe * vbe - icBc * vbc;
      qLine[line + 1] = icBe;
      qLine[line + 2] = icBc;
      qLine[line + 3] = ib - ibBe * vbe - ibBc * vbc;
      qLine[line + 4] = ibBe;
      qLine[line + 5] = ibBc;
      qLine[line + 6] = ic;
      qLine[line + 7] = ib;
      qSwamp[k] = 1e-12 * (Math.abs(forward) + Math.abs(reverse));
      const c = qC[k] as number;
      const b = qB[k] as number;
      const e = qE[k] as number;
      steer(work, c, e, b, e, icBe);
      steer(work, c, e, b, c, icBc);
      push(rhs, c, e, qLine[line] as number);
      steer(work, b, e, b, e, ibBe);
      steer(work, b, e, b, c, ibBc);
      push(rhs, b, e, qLine[line + 3] as number);
    }
    for (let k = 0; k < mIds.length; k += 1) {
      const vgs = mVgs[k] as number;
      const vds = mVds[k] as number;
      let amps = 0;
      let gateSlope = 0;
      let drainSlope = 0;
      if (vds >= 0) {
        channel(vgs, vds, mVto[k] as number, mKp[k] as number, mLambda[k] as number);
        amps = outAmps;
        gateSlope = outGate;
        drainSlope = outSiemens;
      } else {
        channel(vgs - vds, -vds, mVto[k] as number, mKp[k] as number, mLambda[k] as number);
        amps = -outAmps;
        gateSlope = -outGate;
        drainSlope = outGate + outSiemens;
      }
      const across = -vds;
      junction(across, bodyAmps, vt);
      amps -= outAmps + leak * across;
      drainSlope += outSiemens + leak;
      const line = k * 4;
      mLine[line] = amps - gateSlope * vgs - drainSlope * vds;
      mLine[line + 1] = gateSlope;
      mLine[line + 2] = drainSlope;
      mLine[line + 3] = amps;
      const d = mD[k] as number;
      const g = mG[k] as number;
      const s = mS[k] as number;
      steer(work, d, s, g, s, gateSlope);
      steer(work, d, s, d, s, drainSlope);
      push(rhs, d, s, mLine[line] as number);
    }
  }

  function checkDevices(): boolean {
    let settled = true;
    for (let k = 0; k < vIds.length; k += 1) {
      const limit = vLimit[k] as number;
      if (limit === Infinity) continue;
      const across = at(rhs, vP[k] as number) - at(rhs, vN[k] as number);
      const wants = ((vVolts[k] as number) * sourceScale - across) * (vG[k] as number) > limit ? (across < 0 ? 2 : 1) : 0;
      if (wants !== vFolded[k]) {
        vFolded[k] = wants;
        settled = false;
      }
    }
    for (let k = 0; k < dIds.length; k += 1) {
      const across = at(rhs, dA[k] as number) - at(rhs, dK[k] as number);
      const amps = (dSlope[k] as number) * across + (dOffset[k] as number);
      const before = dAmps[k] as number;
      const gap = Math.abs(amps - before) - relax * reltol * Math.max(Math.abs(amps), Math.abs(before)) - relax * abstol;
      if (gap > 0 && !(soft && gap <= noiseAt(dA[k] as number) + noiseAt(dK[k] as number))) settled = false;
      wasLimited = false;
      dVj[k] = limitJunction(across - (dRs[k] as number) * amps, dVj[k] as number, dVte[k] as number, dCritical[k] as number);
      if (wasLimited) settled = false;
    }
    for (let k = 0; k < qIds.length; k += 1) {
      const base = at(rhs, qB[k] as number);
      const vbe = base - at(rhs, qE[k] as number);
      const vbc = base - at(rhs, qC[k] as number);
      const line = k * 8;
      const ic = (qLine[line] as number) + (qLine[line + 1] as number) * vbe + (qLine[line + 2] as number) * vbc;
      const ib = (qLine[line + 3] as number) + (qLine[line + 4] as number) * vbe + (qLine[line + 5] as number) * vbc;
      const icBefore = qLine[line + 6] as number;
      const ibBefore = qLine[line + 7] as number;
      const swamp = relax * abstol + (qSwamp[k] as number);
      const gapC = Math.abs(ic - icBefore) - relax * reltol * Math.max(Math.abs(ic), Math.abs(icBefore)) - swamp;
      const gapB = Math.abs(ib - ibBefore) - relax * reltol * Math.max(Math.abs(ib), Math.abs(ibBefore)) - swamp;
      if ((gapC > 0 || gapB > 0) && !(soft && Math.max(gapC, gapB) <= noiseAt(qB[k] as number) + noiseAt(qE[k] as number) + noiseAt(qC[k] as number))) settled = false;
      wasLimited = false;
      qVbe[k] = limitJunction(vbe, qVbe[k] as number, vt, qCritical[k] as number);
      qVbc[k] = limitJunction(vbc, qVbc[k] as number, vt, qCritical[k] as number);
      if (wasLimited) settled = false;
    }
    for (let k = 0; k < mIds.length; k += 1) {
      const source = at(rhs, mS[k] as number);
      const vgsRaw = at(rhs, mG[k] as number) - source;
      const vdsRaw = at(rhs, mD[k] as number) - source;
      const line = k * 4;
      const amps = (mLine[line] as number) + (mLine[line + 1] as number) * vgsRaw + (mLine[line + 2] as number) * vdsRaw;
      const before = mLine[line + 3] as number;
      const gap = Math.abs(amps - before) - relax * reltol * Math.max(Math.abs(amps), Math.abs(before)) - relax * abstol;
      if (gap > 0 && !(soft && gap <= noiseAt(mD[k] as number) + noiseAt(mS[k] as number))) settled = false;
      const vgsLast = mVgs[k] as number;
      const vdsLast = mVds[k] as number;
      const threshold = mVto[k] as number;
      let vgs = vgsRaw;
      let vds = vdsRaw;
      if (vdsLast >= 0) {
        vgs = limitGate(vgsRaw, vgsLast, threshold);
        if (vgs !== vgsRaw) vds = vgs - (vgsRaw - vdsRaw);
        vds = limitDrain(vds, vdsLast);
      } else {
        const vgdRaw = vgsRaw - vdsRaw;
        const vgd = limitGate(vgdRaw, vgsLast - vdsLast, threshold);
        if (vgd !== vgdRaw) vds = vgsRaw - vgd;
        const turned = limitDrain(-vds, -vdsLast);
        if (turned !== -vds) vds = -turned;
        if (vgd !== vgdRaw || vds !== vdsRaw) vgs = vgd + vds;
      }
      if (vds < 0) {
        wasLimited = false;
        const across = limitJunction(-vds, -vdsLast, vt, bodyCritical);
        if (wasLimited) {
          vds = -across;
          settled = false;
        }
      }
      if (Math.abs(vgs - vgsRaw) > relax * (reltol * Math.abs(vgsRaw) + vntol) || Math.abs(vds - vdsRaw) > relax * (reltol * Math.abs(vdsRaw) + vntol)) settled = false;
      mVgs[k] = vgs;
      mVds[k] = vds;
    }
    return settled;
  }

  function measureRows(): void {
    if (pattern !== null) {
      const leftStart = pattern.leftStart;
      const left = pattern.left;
      const upStart = pattern.upStart;
      const up = pattern.up;
      for (let k = 0; k < size; k += 1) {
        const row = k * size;
        let sum = Math.abs(rhs[k] as number);
        for (let place = leftStart[k] as number; place < (leftStart[k + 1] as number); place += 1) {
          const j = left[place] as number;
          const entry = work[row + j] as number;
          if (entry !== 0) sum += Math.abs(entry * (x[j] as number));
        }
        const diagonal = work[row + k] as number;
        if (diagonal !== 0) sum += Math.abs(diagonal * (x[k] as number));
        for (let place = upStart[k] as number; place < (upStart[k + 1] as number); place += 1) {
          const j = up[place] as number;
          const entry = work[row + j] as number;
          if (entry !== 0) sum += Math.abs(entry * (x[j] as number));
        }
        rowNoise[k] = 1e-15 * sum;
      }
      nodeNoise.fill(-1);
      return;
    }
    for (let k = 0; k < size; k += 1) {
      const row = k * size;
      let sum = Math.abs(rhs[k] as number);
      for (let j = 0; j < size; j += 1) {
        const entry = work[row + j] as number;
        if (entry !== 0) sum += Math.abs(entry * (x[j] as number));
      }
      rowNoise[k] = 1e-15 * sum;
    }
    nodeNoise.fill(-1);
  }

  function noiseAt(index: number): number {
    return index < 0 ? 0 : Math.min(mostNoiseAmps, rowNoise[index] as number);
  }

  function slackOf(index: number): number {
    if (index < 0 || !soft) return 0;
    const known = nodeNoise[index] as number;
    if (known >= 0) return known;
    probe.fill(0);
    probe[index] = 1;
    substituteAcross(work, size, swaps, probe);
    let sum = 0;
    for (let k = 0; k < size; k += 1) sum += Math.abs(probe[k] as number) * (rowNoise[k] as number);
    nodeNoise[index] = Math.min(mostNoiseVolts, sum);
    return nodeNoise[index] as number;
  }

  function newton(cap: number, dampVolts: number, extraLeak: number): number {
    if (size === 0) return 1;
    for (let iteration = 1; iteration <= cap; iteration += 1) {
      rhs.set(baseB);
      soft = false;
      if (nonlinear || extraLeak > 0 || !workHolds) {
        work.set(baseA);
        if (extraLeak > 0) {
          for (let i = 0; i < size; i += 1) {
            if (isBranch[i] === 0) work[i * size + i] = (work[i * size + i] as number) + extraLeak;
          }
        }
        if (nonlinear) stampDevices();
        workHolds = false;
        if (iteration >= softAfter) {
          measureRows();
          soft = true;
        }
        if (!factor(work, size, swaps, columns, isBranch, pattern)) return -1;
        plainWork = plainFactor;
        workHolds = !nonlinear && extraLeak === 0;
      }
      substitute(work, size, swaps, rhs, plainWork ? pattern : null);
      let settled = true;
      let leaning = false;
      let widest = 0;
      for (let i = 0; i < size; i += 1) {
        const now = rhs[i] as number;
        if (now !== now || now === Infinity || now === -Infinity) return 0;
        const change = Math.abs(now - (x[i] as number));
        if (isBranch[i] === 0 && change > widest) widest = change;
      }
      if (dampVolts > 0 && widest > dampVolts) {
        const scale = dampVolts / widest;
        for (let i = 0; i < size; i += 1) rhs[i] = (x[i] as number) + scale * ((rhs[i] as number) - (x[i] as number));
        settled = false;
      }
      for (let i = 0; i < size; i += 1) {
        const now = rhs[i] as number;
        const before = x[i] as number;
        const change = Math.abs(now - before);
        if (change <= relax * reltol * Math.max(Math.abs(now), Math.abs(before)) + relax * (isBranch[i] === 0 ? vntol : abstol)) continue;
        if (soft && change <= slackOf(i)) leaning = true;
        else settled = false;
      }
      if (nonlinear && !checkDevices()) settled = false;
      x.set(rhs);
      if (!nonlinear && dampVolts === 0) return iteration;
      if (settled) {
        leaned ||= leaning;
        return iteration;
      }
    }
    return 0;
  }

  function settleStrictly(withSources: boolean, a0: number, a1: number, a2: number, warm: boolean): number {
    sourceScale = 1;
    buildBase(a0, a1, a2);
    let result = 0;
    if (warm) {
      result = newton(plainCap, 0, 0);
      if (result !== 0) {
        lastPath = "newton";
        return result;
      }
    }
    coldStart();
    result = newton(plainCap, 0, 0);
    if (result !== 0) {
      lastPath = "newton";
      return result;
    }
    coldStart();
    result = newton(dampedCap, 0.4, 0);
    if (result !== 0) {
      lastPath = "damped";
      return result;
    }
    coldStart();
    let total = 0;
    let extra = 1e-2;
    for (let stage = 0; stage < 13; stage += 1) {
      result = newton(gminCap, 0, stage === 12 ? 0 : extra);
      if (result <= 0) break;
      total += result;
      extra /= 10;
    }
    if (result !== 0) {
      lastPath = "gmin";
      return result < 0 ? result : total;
    }
    if (!withSources) return 0;
    coldStart();
    total = 0;
    let reached = 0;
    let stride = 0.1;
    sourceScale = 0;
    buildBase(a0, a1, a2);
    result = newton(sourceCap, 0, 0);
    let tries = 0;
    while (result > 0 && reached < 1 && tries < 400) {
      tries += 1;
      const target = Math.min(1, reached + stride);
      keep();
      sourceScale = target;
      buildBase(a0, a1, a2);
      const got = newton(sourceCap, 0, 0);
      if (got < 0) {
        result = got;
      } else if (got === 0) {
        restore();
        stride /= 2;
        if (stride < 1e-6) result = 0;
      } else {
        total += got;
        reached = target;
        stride = Math.min(0.25, stride * 1.5);
      }
    }
    sourceScale = 1;
    if (result > 0 && reached >= 1) {
      lastPath = "source";
      return total;
    }
    return result < 0 ? result : 0;
  }

  function settle(withSources: boolean, a0: number, a1: number, a2: number, warm: boolean): number {
    let result = settleStrictly(withSources, a0, a1, a2, warm);
    if (result !== 0) return result;
    relax = 100;
    sourceScale = 1;
    buildBase(a0, a1, a2);
    coldStart();
    result = newton(plainCap, 0, 0);
    if (result === 0) {
      coldStart();
      result = newton(dampedCap, 0.4, 0);
    }
    relax = 1;
    lastPath = "relaxed";
    return result;
  }

  function readings(steady: boolean): () => { amps: Record<string, number>; watts: Record<string, number> } {
    const atRG = x.length;
    const atVolts = atRG + rG.length;
    const atVG = atVolts + vVolts.length;
    const atLimit = atVG + vG.length;
    const atSlope = atLimit + vLimit.length;
    const atOffset = atSlope + dSlope.length;
    const atC = atOffset + dOffset.length;
    const atQ = atC + cAmps.length;
    const atM = atQ + qLine.length;
    const atT = atM + mLine.length;
    const atFolded = atT + tI0.length;
    const kept = new Float64Array(atFolded + vFolded.length);
    kept.set(x, 0);
    kept.set(rG, atRG);
    kept.set(vVolts, atVolts);
    kept.set(vG, atVG);
    kept.set(vLimit, atLimit);
    kept.set(dSlope, atSlope);
    kept.set(dOffset, atOffset);
    kept.set(cAmps, atC);
    kept.set(qLine, atQ);
    kept.set(mLine, atM);
    kept.set(tI0, atT);
    kept.set(vFolded, atFolded);
    const atX = 0;
    const r = { ids: rIds, a: rA, b: rB };
    const v = { ids: vIds, p: vP, n: vN };
    const d = { ids: dIds, a: dA, k: dK };
    const c = { ids: cIds, p: cP, n: cN };
    const l = { ids: lIds, a: lA, b: lB, row: lRow };
    const q = { ids: qIds, bases: qBaseIds, c: qC, b: qB, e: qE };
    const m = { ids: mIds, d: mD, g: mG, s: mS };
    const t = { ids: tIds, p: tP, n: tN };
    let made: { amps: Record<string, number>; watts: Record<string, number> } | null = null;
    const on = (index: number): number => (index < 0 ? 0 : (kept[atX + index] as number));
    return () => {
      if (made !== null) return made;
      const amps: Record<string, number> = {};
      const watts: Record<string, number> = {};
      for (let k = 0; k < r.ids.length; k += 1) {
        const across = on(r.a[k] as number) - on(r.b[k] as number);
        const id = r.ids[k] as string;
        amps[id] = across * (kept[atRG + k] as number);
        watts[id] = across * across * (kept[atRG + k] as number);
      }
      for (let k = 0; k < v.ids.length; k += 1) {
        const across = on(v.p[k] as number) - on(v.n[k] as number);
        const id = v.ids[k] as string;
        const folded = kept[atFolded + k] as number;
        const given = folded === 0 ? ((kept[atVolts + k] as number) - across) * (kept[atVG + k] as number) : (kept[atLimit + k] as number) - (folded === 2 ? across * (kept[atVG + k] as number) : 0);
        amps[id] = -given;
        watts[id] = -given * across;
      }
      for (let k = 0; k < d.ids.length; k += 1) {
        const across = on(d.a[k] as number) - on(d.k[k] as number);
        const id = d.ids[k] as string;
        amps[id] = (kept[atSlope + k] as number) * across + (kept[atOffset + k] as number);
        watts[id] = across * (amps[id] as number);
      }
      for (let k = 0; k < c.ids.length; k += 1) {
        const across = on(c.p[k] as number) - on(c.n[k] as number);
        const id = c.ids[k] as string;
        amps[id] = steady ? 0 : (kept[atC + k] as number);
        watts[id] = across * (amps[id] as number);
      }
      for (let k = 0; k < l.ids.length; k += 1) {
        const across = on(l.a[k] as number) - on(l.b[k] as number);
        const id = l.ids[k] as string;
        amps[id] = kept[atX + (l.row[k] as number)] as number;
        watts[id] = across * (amps[id] as number);
      }
      for (let k = 0; k < q.ids.length; k += 1) {
        const base = on(q.b[k] as number);
        const emitter = on(q.e[k] as number);
        const collector = on(q.c[k] as number);
        const line = k * 8;
        const ic = (kept[atQ + line] as number) + (kept[atQ + line + 1] as number) * (base - emitter) + (kept[atQ + line + 2] as number) * (base - collector);
        const ib = (kept[atQ + line + 3] as number) + (kept[atQ + line + 4] as number) * (base - emitter) + (kept[atQ + line + 5] as number) * (base - collector);
        const id = q.ids[k] as string;
        amps[id] = ic;
        amps[q.bases[k] as string] = ib;
        watts[id] = (collector - emitter) * ic + (base - emitter) * ib;
      }
      for (let k = 0; k < m.ids.length; k += 1) {
        const source = on(m.s[k] as number);
        const vgs = on(m.g[k] as number) - source;
        const vds = on(m.d[k] as number) - source;
        const line = k * 4;
        const id = m.ids[k] as string;
        amps[id] = (kept[atM + line] as number) + (kept[atM + line + 1] as number) * vgs + (kept[atM + line + 2] as number) * vds;
        watts[id] = vds * (amps[id] as number);
      }
      for (let k = 0; k < t.ids.length; k += 1) {
        const across = on(t.p[k] as number) - on(t.n[k] as number);
        const id = t.ids[k] as string;
        amps[id] = kept[atT + k] as number;
        watts[id] = across * (amps[id] as number);
      }
      made = { amps, watts };
      return made;
    };
  }

  function snapshot(steady: boolean, steps: number, rushed: boolean): Solved {
    const volts = new Float64Array(nodes);
    for (let node = 0; node < nodes; node += 1) volts[node] = at(x, unknownOf[node] as number);
    const speeds: Record<string, number> = {};
    let note: Solved["note"] = null;
    for (let k = 0; k < vIds.length; k += 1) if (vFolded[k] !== 0) note = "limited";
    for (let k = 0; k < tIds.length; k += 1) speeds[tIds[k] as string] = tW0[k] as number;
    const read = readings(steady);
    lastVolts = volts;
    solvedOnce = true;
    warmable = true;
    return {
      ok: true,
      volts,
      get amps() {
        return read().amps;
      },
      get watts() {
        return read().watts;
      },
      note,
      speeds,
      path: lastPath,
      iterations: lastIterations,
      steps,
      rushed,
    };
  }

  function failure(code: number): Unsolved {
    if (code < 0) return { ok: false, why: "bad-circuit", words: solverWords.noAnswer };
    return { ok: false, why: "did-not-settle", words: solverWords.didNotSettle };
  }

  function rest(): void {
    for (let k = 0; k < cIds.length; k += 1) {
      const across = at(x, cP[k] as number) - at(x, cN[k] as number);
      cV0[k] = across;
      cV1[k] = across;
      cV2[k] = across;
      cAmps[k] = 0;
    }
    for (let k = 0; k < lIds.length; k += 1) {
      const amps = x[lRow[k] as number] as number;
      lI0[k] = amps;
      lI1[k] = amps;
      lI2[k] = amps;
    }
    for (let k = 0; k < tIds.length; k += 1) {
      const across = at(x, tP[k] as number) - at(x, tN[k] as number);
      const amps = (tLine[k * 4] as number) * across + (tLine[k * 4 + 1] as number);
      const speed = (tLine[k * 4 + 2] as number) * amps + (tLine[k * 4 + 3] as number);
      tI0[k] = amps;
      tI1[k] = amps;
      tI2[k] = amps;
      tW0[k] = speed;
      tW1[k] = speed;
      tW2[k] = speed;
    }
  }

  function dc(): Solved | Unsolved {
    hush();
    if (faulty) return { ok: false, why: "bad-circuit", words: solverWords.badValue };
    const result = settle(true, 0, 0, 0, warmable);
    if (result <= 0) {
      coldStart();
      solvedOnce = false;
      warmable = false;
      return failure(result);
    }
    lastIterations = result;
    rest();
    keep();
    fresh = true;
    return snapshot(true, 0, false);
  }

  function misfit(next: number, now: number, last: number, before: number, h: number, order: number, floor: number): number {
    const slopeA = (next - now) / h;
    const slopeB = (now - last) / stepLast;
    const bendA = (slopeA - slopeB) / (h + stepLast);
    let error = 0;
    if (order === 1) {
      error = h * h * Math.abs(bendA);
    } else {
      const slopeC = (last - before) / stepBefore;
      const bendB = (slopeB - slopeC) / (stepLast + stepBefore);
      const twist = (bendA - bendB) / (h + stepLast + stepBefore);
      error = ((h * h * (h + stepLast) * (h + stepLast)) / (2 * h + stepLast)) * Math.abs(twist);
    }
    return error / (stepError * Math.max(Math.abs(next), Math.abs(now)) + floor);
  }

  function worstMisfit(h: number, order: number): number {
    let worst = 0;
    for (let k = 0; k < cIds.length; k += 1) {
      const across = at(x, cP[k] as number) - at(x, cN[k] as number);
      worst = Math.max(worst, misfit(across, cV0[k] as number, cV1[k] as number, cV2[k] as number, h, order, 0.1 * stepError));
    }
    for (let k = 0; k < lIds.length; k += 1) {
      const amps = x[lRow[k] as number] as number;
      worst = Math.max(worst, misfit(amps, lI0[k] as number, lI1[k] as number, lI2[k] as number, h, order, 1e-3 * stepError));
    }
    for (let k = 0; k < tIds.length; k += 1) {
      const across = at(x, tP[k] as number) - at(x, tN[k] as number);
      const amps = (tLine[k * 4] as number) * across + (tLine[k * 4 + 1] as number);
      const speed = (tLine[k * 4 + 2] as number) * amps + (tLine[k * 4 + 3] as number);
      worst = Math.max(worst, misfit(amps, tI0[k] as number, tI1[k] as number, tI2[k] as number, h, order, 1e-3 * stepError));
      worst = Math.max(worst, misfit(speed, tW0[k] as number, tW1[k] as number, tW2[k] as number, h, order, stepError));
    }
    return worst;
  }

  function accept(a0: number, a1: number, a2: number): void {
    for (let k = 0; k < cIds.length; k += 1) {
      const across = at(x, cP[k] as number) - at(x, cN[k] as number);
      cAmps[k] = (cF[k] as number) * (a0 * across + a1 * (cV0[k] as number) + a2 * (cV1[k] as number));
      cV2[k] = cV1[k] as number;
      cV1[k] = cV0[k] as number;
      cV0[k] = across;
    }
    for (let k = 0; k < lIds.length; k += 1) {
      lI2[k] = lI1[k] as number;
      lI1[k] = lI0[k] as number;
      lI0[k] = x[lRow[k] as number] as number;
    }
    for (let k = 0; k < tIds.length; k += 1) {
      const across = at(x, tP[k] as number) - at(x, tN[k] as number);
      const amps = (tLine[k * 4] as number) * across + (tLine[k * 4 + 1] as number);
      const speed = (tLine[k * 4 + 2] as number) * amps + (tLine[k * 4 + 3] as number);
      tI2[k] = tI1[k] as number;
      tI1[k] = tI0[k] as number;
      tI0[k] = amps;
      tW2[k] = tW1[k] as number;
      tW1[k] = tW0[k] as number;
      tW0[k] = speed;
    }
    keep();
  }

  function probeSlopes(h: number): void {
    buildBase(1 / h, -1 / h, 0);
    const result = newton(stepCap, 0, 0);
    for (let k = 0; k < cIds.length; k += 1) cSlope[k] = result > 0 ? (at(x, cP[k] as number) - at(x, cN[k] as number) - (cV0[k] as number)) / h : 0;
    for (let k = 0; k < lIds.length; k += 1) lSlope[k] = result > 0 ? ((x[lRow[k] as number] as number) - (lI0[k] as number)) / h : 0;
    for (let k = 0; k < tIds.length; k += 1) {
      const across = at(x, tP[k] as number) - at(x, tN[k] as number);
      const amps = (tLine[k * 4] as number) * across + (tLine[k * 4 + 1] as number);
      const speed = (tLine[k * 4 + 2] as number) * amps + (tLine[k * 4 + 3] as number);
      tSlope[k * 2] = result > 0 ? (amps - (tI0[k] as number)) / h : 0;
      tSlope[k * 2 + 1] = result > 0 ? (speed - (tW0[k] as number)) / h : 0;
    }
    restore();
  }

  function bend(h: number): void {
    for (let k = 0; k < cIds.length; k += 1) {
      cV1[k] = (cV0[k] as number) - (cSlope[k] as number) * h;
      cV2[k] = (cV0[k] as number) - 2 * (cSlope[k] as number) * h;
    }
    for (let k = 0; k < lIds.length; k += 1) {
      lI1[k] = (lI0[k] as number) - (lSlope[k] as number) * h;
      lI2[k] = (lI0[k] as number) - 2 * (lSlope[k] as number) * h;
    }
    for (let k = 0; k < tIds.length; k += 1) {
      tI1[k] = (tI0[k] as number) - (tSlope[k * 2] as number) * h;
      tI2[k] = (tI0[k] as number) - 2 * (tSlope[k * 2] as number) * h;
      tW1[k] = (tW0[k] as number) - (tSlope[k * 2 + 1] as number) * h;
      tW2[k] = (tW0[k] as number) - 2 * (tSlope[k * 2 + 1] as number) * h;
    }
    stepLast = h;
    stepBefore = h;
  }

  function stateNow(into: Float64Array): void {
    let place = 0;
    into.set(cV0, place);
    place += cV0.length;
    into.set(lI0, place);
    place += lI0.length;
    into.set(tI0, place);
    place += tI0.length;
    into.set(tW0, place);
  }

  function stillSince(before: Float64Array, after: Float64Array): boolean {
    const speeds = after.length - tW0.length;
    for (let k = 0; k < after.length; k += 1) {
      const a = before[k] as number;
      const b = after[k] as number;
      if (!(Math.abs(b - a) <= quietShare * Math.max(Math.abs(a), Math.abs(b)) + (k >= speeds ? quietSpeed : quietFloor))) return false;
    }
    return true;
  }

  function hush(): void {
    quiet = null;
    owed = 0;
  }

  function step(seconds: number): Solved | Unsolved {
    if (faulty) return { ok: false, why: "bad-circuit", words: solverWords.badValue };
    if (!(seconds > 0) || seconds === Infinity) return { ok: false, why: "bad-circuit", words: solverWords.badStep };
    if (!dynamic) return advance(seconds);
    if (quiet !== null && owed + seconds <= quietMost) {
      owed += seconds;
      clock += seconds;
      return quiet;
    }
    const due = owed;
    owed = 0;
    quiet = null;
    const length = cV0.length + lI0.length + tI0.length + tW0.length;
    if (quietBefore.length !== length) {
      quietBefore = new Float64Array(length);
      quietAfter = new Float64Array(length);
    }
    stateNow(quietBefore);
    leaned = false;
    if (due > 0) {
      const shown = clock;
      clock -= due;
      let paid = 0;
      let most = quietStride;
      while (due - paid > due * 1e-12) {
        const stride = Math.min(due - paid, most);
        if (advance(stride).ok) {
          paid += stride;
        } else if (most > quietStride / 8) {
          most /= 4;
        } else {
          break;
        }
      }
      clock = shown;
    }
    const result = advance(seconds);
    if (result.ok && !result.rushed && !leaned && result.steps > 0) {
      stateNow(quietAfter);
      if (stillSince(quietBefore, quietAfter)) quiet = result;
    }
    return result;
  }

  function advance(seconds: number): Solved | Unsolved {
    if (!dynamic) {
      const result = settle(true, 0, 0, 0, warmable);
      if (result <= 0) {
        coldStart();
        solvedOnce = false;
        warmable = false;
        return failure(result);
      }
      lastIterations = result;
      keep();
      clock += seconds;
      return snapshot(true, 1, false);
    }
    const smallest = seconds * 1e-9;
    if (stepLast === 0) {
      stepLast = seconds;
      stepBefore = seconds;
    }
    let h = stepNext > 0 ? Math.min(stepNext, seconds) : seconds;
    let forcedStride = seconds;
    let elapsed = 0;
    let solves = 0;
    let steps = 0;
    let iterations = 0;
    let failures = 0;
    let hurried = 0;
    let pressed = false;
    let probedAt = -1;
    sourceScale = 1;
    lastPath = "newton";
    while (seconds - elapsed > seconds * 1e-12) {
      const left = seconds - elapsed;
      const forced = pressed || solves >= maxSolves;
      if (forced) hurried += 1;
      if (hurried > 240) {
        clock += elapsed;
        return failure(0);
      }
      if (forced) {
        h = Math.min(left, forcedStride);
      } else if (left <= h * 1.5) {
        h = left;
      } else if (left < h * 2) {
        h = left / 2;
      }
      if (fresh) {
        if (probedAt !== elapsed) {
          probeSlopes(Math.max(smallest, h * 1e-6));
          probedAt = elapsed;
          solves += 1;
        }
        bend(h);
      }
      const order = fresh || forced || h > 2.0001 * stepLast ? 1 : 2;
      const ratio = h / stepLast;
      const a0 = order === 1 ? 1 / h : (1 + 2 * ratio) / (h * (1 + ratio));
      const a1 = order === 1 ? -1 / h : -(1 + ratio) / h;
      const a2 = order === 1 ? 0 : (ratio * ratio) / (h * (1 + ratio));
      buildBase(a0, a1, a2);
      let result = newton(stepCap, 0, 0);
      let leapt = false;
      solves += 1;
      if (result < 0) {
        restore();
        clock += elapsed;
        return failure(result);
      }
      if (result === 0) {
        restore();
        failures += 1;
        const atSmallest = !(h > smallest * 1.0001);
        if (failures >= leapAfter || atSmallest) {
          result = settle(false, a0, a1, a2, false);
          solves += 8;
          leapt = result > 0;
        }
        if (result < 0 || (result === 0 && atSmallest && forced)) {
          restore();
          clock += elapsed;
          return failure(result);
        }
        if (result === 0 && atSmallest) {
          restore();
          pressed = true;
          forcedStride = Math.max(left / 64, smallest * 16);
          h = forcedStride;
          fresh = true;
          continue;
        }
        if (result === 0) {
          restore();
          h = Math.max(h / 4, smallest);
          forcedStride = h;
          fresh = true;
          continue;
        }
      }
      iterations += result;
      const worst = forced ? 0 : worstMisfit(h, order);
      if (worst > 1 && h > smallest * 1.0001) {
        restore();
        h = Math.max(smallest, h * Math.min(0.5, Math.max(0.1, 0.9 * Math.pow(worst, -1 / (order + 1)))));
        continue;
      }
      accept(a0, a1, a2);
      stepBefore = stepLast;
      stepLast = h;
      elapsed += h;
      steps += 1;
      fresh = leapt || pressed;
      pressed = false;
      const grow = worst > 0 ? Math.min(2, Math.max(0.3, 0.9 * Math.pow(worst, -1 / (order + 1)))) : 2;
      stepNext = Math.max(smallest * 4, h * grow);
      h = stepNext;
      forcedStride = Math.min(seconds, forcedStride * 2);
    }
    clock += seconds;
    lastIterations = iterations;
    return snapshot(false, steps, hurried > 0);
  }

  function hold(held: Held): void {
    hush();
    for (let k = 0; k < cIds.length; k += 1) {
      const volts = held.volts?.[cIds[k] as string];
      if (volts === undefined || !Number.isFinite(volts)) continue;
      cV0[k] = volts;
      cV1[k] = volts;
      cV2[k] = volts;
      cAmps[k] = 0;
    }
    for (let k = 0; k < lIds.length; k += 1) {
      const amps = held.amps?.[lIds[k] as string];
      if (amps === undefined || !Number.isFinite(amps)) continue;
      lI0[k] = amps;
      lI1[k] = amps;
      lI2[k] = amps;
      x[lRow[k] as number] = amps;
    }
    for (let k = 0; k < tIds.length; k += 1) {
      const id = tIds[k] as string;
      const amps = held.amps?.[id];
      const speed = held.speeds?.[id];
      if (amps !== undefined && Number.isFinite(amps)) {
        tI0[k] = amps;
        tI1[k] = amps;
        tI2[k] = amps;
      }
      if (speed !== undefined && Number.isFinite(speed)) {
        tW0[k] = speed;
        tW1[k] = speed;
        tW2[k] = speed;
      }
    }
    fresh = true;
    keep();
  }

  function held(): Held {
    const volts: Record<string, number> = {};
    const amps: Record<string, number> = {};
    const speeds: Record<string, number> = {};
    for (let k = 0; k < cIds.length; k += 1) volts[cIds[k] as string] = cV0[k] as number;
    for (let k = 0; k < lIds.length; k += 1) amps[lIds[k] as string] = lI0[k] as number;
    for (let k = 0; k < tIds.length; k += 1) {
      amps[tIds[k] as string] = tI0[k] as number;
      speeds[tIds[k] as string] = tW0[k] as number;
    }
    return { volts, amps, speeds };
  }

  compile(netlist);

  return {
    dc,
    step,
    retarget(next: Netlist): void {
      compile(next);
    },
    hold,
    held,
    time(): number {
      return clock;
    },
  };
}
