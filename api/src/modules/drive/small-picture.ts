export type Small = { wide: number; high: number; light: Uint8Array };

type Codes = { quick: Uint16Array; last: Int32Array; shift: Int32Array; symbols: Uint8Array };
type Part = { id: number; across: number; down: number; table: number };
type Frame = { wide: number; high: number; parts: Part[] };
type Tables = { steps: number[]; dc: (Uint8Array | undefined)[]; ac: (Uint8Array | undefined)[]; restart: number };

export const smallLong = 32;
export const smallShort = 24;
export const biggestBytes = 1_000_000;
export const leastSide = 16;
export const mostSide = 4096;
export const sameView = 0.01;
export const somethingMoved = 0.025;

const quickBits = 9;
const usualLight = 110;
const dimmest = 40;
const washedOut = 240;
const noticed = 6;
const certain = 18;
const mostGain = 1.6;
const mostLean = 0.15;
const mostOffset = 10;
const mostBand = 0.08;
const leastUseful = 40;
const darkest = 20;
const fewestEdges = 8;

function codesOf(raw: Uint8Array | undefined): Codes | null {
  if (raw === undefined) return null;
  const quick = new Uint16Array(1 << quickBits);
  const last = new Int32Array(17).fill(-1);
  const shift = new Int32Array(17);
  const symbols = raw.subarray(16);
  let code = 0;
  let at = 0;
  for (let long = 1; long <= 16; long += 1) {
    const many = raw[long - 1]!;
    if (code + many > 1 << long) return null;
    shift[long] = at - code;
    if (long <= quickBits) for (let i = 0; i < many; i += 1) quick.fill((long << 8) | symbols[at + i]!, (code + i) << (quickBits - long), (code + i + 1) << (quickBits - long));
    at += many;
    code += many;
    if (many > 0) last[long] = code - 1;
    code <<= 1;
  }
  return at === 0 ? null : { quick, last, shift, symbols };
}

function readSteps(bytes: Buffer, from: number, end: number, steps: number[]): boolean {
  let at = from;
  while (at < end) {
    const head = bytes[at]!;
    const wide = head >> 4;
    if (wide > 1 || (head & 15) > 3 || at + 1 + 64 * (wide + 1) > end) return false;
    const first = wide === 1 ? bytes.readUInt16BE(at + 1) : bytes[at + 1]!;
    if (first === 0) return false;
    steps[head & 15] = first;
    at += 1 + 64 * (wide + 1);
  }
  return true;
}

function readCodes(bytes: Buffer, from: number, end: number, tables: Tables): boolean {
  let at = from;
  while (at < end) {
    const head = bytes[at]!;
    if (head >> 4 > 1 || (head & 15) > 3 || at + 17 > end) return false;
    let many = 0;
    for (let i = 1; i <= 16; i += 1) many += bytes[at + i]!;
    if (many > 256 || at + 17 + many > end) return false;
    (head >> 4 === 0 ? tables.dc : tables.ac)[head & 15] = bytes.subarray(at + 1, at + 17 + many);
    at += 17 + many;
  }
  return true;
}

function readFrame(bytes: Buffer, from: number, end: number): Frame | null {
  if (end - from < 6 || bytes[from] !== 8) return null;
  const high = bytes.readUInt16BE(from + 1);
  const wide = bytes.readUInt16BE(from + 3);
  const many = bytes[from + 5]!;
  if (Math.min(wide, high) < leastSide || Math.max(wide, high) > mostSide || (many !== 1 && many !== 3) || end - from !== 6 + 3 * many) return null;
  const parts = Array.from({ length: many }, (_, i) => ({ id: bytes[from + 6 + 3 * i]!, across: bytes[from + 7 + 3 * i]! >> 4, down: bytes[from + 7 + 3 * i]! & 15, table: bytes[from + 8 + 3 * i]! }));
  if (parts.some((part) => part.across < 1 || part.across > 4 || part.down < 1 || part.down > 4 || part.table > 3) || new Set(parts.map((part) => part.id)).size !== many) return null;
  if (many === 1) return { wide, high, parts: [{ ...parts[0]!, across: 1, down: 1 }] };
  const [first] = parts;
  if (parts.some((part) => part.across > first!.across || part.down > first!.down) || parts.reduce((sum, part) => sum + part.across * part.down, 0) > 10) return null;
  return String.fromCharCode(...parts.map((part) => part.id)) === "RGB" ? null : { wide, high, parts };
}

function readBlocks(bytes: Buffer, from: number, end: number, frame: Frame, tables: Tables): Float32Array | null {
  const { parts } = frame;
  const many = parts.length;
  if (end - from !== 4 + 2 * many || bytes[from] !== many || bytes[end - 3] !== 0 || bytes[end - 2] !== 63 || bytes[end - 1] !== 0) return null;
  const dcs: Codes[] = [];
  const acs: Codes[] = [];
  const steps: number[] = [];
  for (let i = 0; i < many; i += 1) {
    const picks = bytes[from + 2 + 2 * i]!;
    const dc = codesOf(tables.dc[picks >> 4]);
    const ac = codesOf(tables.ac[picks & 15]);
    const step = tables.steps[parts[i]!.table];
    if (bytes[from + 1 + 2 * i] !== parts[i]!.id || dc === null || ac === null || step === undefined) return null;
    dcs.push(dc);
    acs.push(ac);
    steps.push(step);
  }
  const { across, down } = parts[0]!;
  const blocksWide = Math.ceil(frame.wide / 8);
  const blocksHigh = Math.ceil(frame.high / 8);
  const groupsWide = Math.ceil(frame.wide / (8 * across));
  const groups = groupsWide * Math.ceil(frame.high / (8 * down));
  const light = new Float32Array(blocksWide * blocksHigh);
  const before = [0, 0, 0];
  const size = bytes.length;
  let at = end;
  let held = 0;
  let have = 0;
  let made = 0;
  let restarts = 0;

  const fill = () => {
    while (have <= 24) {
      let next = 0;
      if (at < size && bytes[at] !== 0xff) next = bytes[at++]!;
      else if (at + 1 < size && bytes[at + 1] === 0) {
        next = 0xff;
        at += 2;
      } else made += 8;
      held = (held << 8) | next;
      have += 8;
    }
  };
  const symbol = (codes: Codes): number => {
    if (have < 16) fill();
    const quick = codes.quick[(held >>> (have - quickBits)) & ((1 << quickBits) - 1)]!;
    if (quick !== 0) {
      have -= quick >> 8;
      return quick & 255;
    }
    for (let long = quickBits + 1; long <= 16; long += 1) {
      const code = (held >>> (have - long)) & ((1 << long) - 1);
      if (code <= codes.last[long]!) {
        have -= long;
        return codes.symbols[code + codes.shift[long]!]!;
      }
    }
    return -1;
  };

  for (let group = 0; group < groups; group += 1) {
    if (tables.restart > 0 && group > 0 && group % tables.restart === 0) {
      if (have - made >= 8) return null;
      while (bytes[at] === 0xff && bytes[at + 1] === 0xff) at += 1;
      if (bytes[at] !== 0xff || bytes[at + 1] !== 0xd0 + (restarts & 7)) return null;
      at += 2;
      restarts += 1;
      held = have = made = 0;
      before.fill(0);
    }
    for (let i = 0; i < many; i += 1) {
      const part = parts[i]!;
      const dc = dcs[i]!;
      const ac = acs[i]!;
      const step = steps[i]!;
      const blocks = part.across * part.down;
      for (let block = 0; block < blocks; block += 1) {
        const long = symbol(dc);
        if (long < 0 || long > 11) return null;
        if (long > 0) {
          if (have < 16) fill();
          have -= long;
          const value = (held >>> have) & ((1 << long) - 1);
          before[i]! += value < 1 << (long - 1) ? value - (1 << long) + 1 : value;
        }
        const level = before[i]! * step;
        if (level > 1024 + step || level < -1024 - step) return null;
        for (let place = 1; place < 64; place += 1) {
          const pair = symbol(ac);
          const bits = pair & 15;
          if (pair === 0) break;
          if (pair < 0 || bits > 10 || (bits === 0 && pair !== 0xf0)) return null;
          place += pair >> 4;
          if (place > 63) return null;
          if (have < bits) fill();
          have -= bits;
        }
        if (have < made) return null;
        if (i > 0) continue;
        const x = (group % groupsWide) * across + (block % across);
        const y = Math.floor(group / groupsWide) * down + Math.floor(block / across);
        if (x < blocksWide && y < blocksHigh) light[y * blocksWide + x] = Math.min(255, Math.max(0, level / 8 + 128));
      }
    }
  }
  while (at + 1 < size && (bytes[at] !== 0xff || bytes[at + 1] === 0 || bytes[at + 1] === 0xff)) at += 1;
  return bytes[at] === 0xff && bytes[at + 1] === 0xd9 ? light : null;
}

function shares(from: number, to: number): [number, number][][] {
  return Array.from({ length: to }, (_, i) => {
    const start = (i * from) / to;
    const stop = ((i + 1) * from) / to;
    return Array.from({ length: Math.ceil(stop - 1e-9) - Math.floor(start) }, (_, j): [number, number] => {
      const cell = Math.floor(start) + j;
      return [cell, (Math.min(stop, cell + 1) - Math.max(start, cell)) / (stop - start)];
    });
  });
}

function shrink(blocks: Float32Array, frame: Frame): Small {
  const [wide, high] = frame.wide >= frame.high ? [smallLong, smallShort] : [smallShort, smallLong];
  const from = Math.ceil(frame.wide / 8);
  const columns = shares(from, wide);
  const light = new Uint8Array(wide * high);
  shares(Math.ceil(frame.high / 8), high).forEach((rows, y) =>
    columns.forEach((cells, x) => {
      let sum = 0;
      for (const [row, tall] of rows) for (const [cell, broad] of cells) sum += blocks[row * from + cell]! * tall * broad;
      light[y * wide + x] = Math.round(sum);
    }),
  );
  return { wide, high, light };
}

export function smallOf(bytes: Buffer): Small | null {
  if (bytes.length > biggestBytes || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const tables: Tables = { steps: [], dc: [], ac: [], restart: 0 };
  let frame: Frame | null = null;
  let at = 2;
  while (at + 3 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const kind = bytes[at + 1]!;
    if (kind === 0xff) {
      at += 1;
      continue;
    }
    if (kind < 0xc0 || (kind >= 0xd0 && kind <= 0xd9)) return null;
    const from = at + 4;
    const end = at + 2 + bytes.readUInt16BE(at + 2);
    if (end < from || end > bytes.length) return null;
    if (kind === 0xda) {
      const blocks = frame === null ? null : readBlocks(bytes, from, end, frame, tables);
      return blocks === null ? null : shrink(blocks, frame!);
    }
    if (kind === 0xc0 || kind === 0xc1) {
      if (frame !== null) return null;
      frame = readFrame(bytes, from, end);
      if (frame === null) return null;
    } else if (kind === 0xdb && !readSteps(bytes, from, end, tables.steps)) return null;
    else if (kind === 0xc4 && !readCodes(bytes, from, end, tables)) return null;
    else if (kind === 0xdd) {
      if (end - from !== 2) return null;
      tables.restart = bytes.readUInt16BE(from);
    } else if (kind === 0xee && end - from >= 12 && bytes.toString("latin1", from, from + 5) === "Adobe" && bytes[from + 11] !== 1) return null;
    at = end;
  }
  return null;
}

function middle(values: number[]): number {
  return values.sort((a, b) => a - b)[values.length >> 1]!;
}

function within(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function solve(rows: number[][]): number[] | null {
  const many = rows.length;
  for (let i = 0; i < many; i += 1) {
    if (Math.abs(rows[i]![i]!) < 1e-6) return null;
    for (let j = i + 1; j < many; j += 1) {
      const much = rows[j]![i]! / rows[i]![i]!;
      for (let k = i; k <= many; k += 1) rows[j]![k]! -= much * rows[i]![k]!;
    }
  }
  const found = Array<number>(many).fill(0);
  for (let i = many - 1; i >= 0; i -= 1) found[i] = (rows[i]![many]! - found.reduce((sum, value, k) => (k > i ? sum + rows[i]![k]! * value : sum), 0)) / rows[i]![i]!;
  return found;
}

export function apart(one: Small, other: Small): number {
  const { wide, high } = one;
  if (other.wide !== wide || other.high !== high || one.light.length !== other.light.length || one.light.length === 0) return 1;
  const sum = (light: Uint8Array) => light.reduce((all, value) => all + value, 0);
  const [bright, dim] = sum(one.light) >= sum(other.light) ? [one.light, other.light] : [other.light, one.light];
  const lift = usualLight / Math.max(dimmest, sum(dim) / dim.length);
  const useful = Array.from(bright.keys()).filter((i) => bright[i]! < washedOut && bright[i]! > 4);
  const leans = [Float64Array.from(bright), Float64Array.from(bright, (value, i) => value * ((2 * (i % wide)) / wide - 1)), Float64Array.from(bright, (value, i) => value * ((2 * Math.floor(i / wide)) / high - 1)), new Float64Array(bright.length).fill(1)];
  let fit = [useful.length < leastUseful ? 1 : within(middle(useful.map((i) => dim[i]! / bright[i]!)), 1 / mostGain, 1), 0, 0, 0];
  const guess = (i: number) => leans[0]![i]! * fit[0]! + leans[1]![i]! * fit[1]! + leans[2]![i]! * fit[2]! + fit[3]!;
  const left = () => {
    const wanted = Array.from(bright, (_, i) => guess(i));
    const bands = Array.from({ length: high }, (_, y) => {
      const ratios: number[] = [];
      for (let i = y * wide; i < (y + 1) * wide; i += 1) if (bright[i]! < washedOut && wanted[i]! > 4) ratios.push(dim[i]! / wanted[i]!);
      return ratios.length < wide / 2 ? 1 : middle(ratios);
    });
    const smooth = bands.map((band, y) => within(middle([bands[y - 1] ?? band, band, bands[y + 1] ?? band]), 1 - mostBand, 1 + mostBand));
    wanted.forEach((value, i) => (wanted[i] = value * smooth[Math.floor(i / wide)]!));
    return wanted.reduce((all, value, i) => (bright[i]! >= washedOut && dim[i]! > value ? all : all + within((Math.abs(dim[i]! - value) * lift - noticed) / (certain - noticed), 0, 1)), 0) / wanted.length;
  };
  let least = left();
  for (let round = 0; round < 6 && least > 0 && useful.length >= leastUseful; round += 1) {
    const rows = Array.from({ length: 4 }, () => Array<number>(5).fill(0));
    for (const i of useful) {
      const trust = 1 / (1 + (((dim[i]! - guess(i)) * lift) / noticed) ** 2) ** 2;
      for (let j = 0; j < 4; j += 1) {
        for (let k = 0; k < 4; k += 1) rows[j]![k]! += trust * leans[j]![i]! * leans[k]![i]!;
        rows[j]![4]! += trust * leans[j]![i]! * dim[i]!;
      }
    }
    const next = solve(rows);
    if (next === null) break;
    fit = [within(next[0]!, 1 / mostGain, mostGain), within(next[1]!, -mostLean, mostLean), within(next[2]!, -mostLean, mostLean), within(next[3]!, -mostOffset, mostOffset)];
    least = Math.min(least, left());
  }
  return least;
}

export function plain(one: Small): boolean {
  const { wide, high, light } = one;
  if (light.filter((value) => value > darkest).length < light.length / 20) return true;
  const step = Math.max(4, (0.06 * light.reduce((all, value) => all + value, 0)) / light.length);
  let edges = 0;
  for (let y = 0; y < high; y += 1)
    for (let x = 0; x < wide; x += 1) {
      const here = light[y * wide + x]!;
      if (x + 1 < wide && Math.abs(here - light[y * wide + x + 1]!) > step) edges += 1;
      if (y + 1 < high && Math.abs(here - light[(y + 1) * wide + x]!) > step) edges += 1;
    }
  return edges < fewestEdges;
}
