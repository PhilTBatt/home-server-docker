export const totalCodewords = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346] as const;
export const eccPerBlock = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26] as const;
export const blockCount = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5] as const;
export const alignmentAt: readonly (readonly number[])[] = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
export const mostVersion = 10;
export const levelBits = 0;

export type Qr = { version: number; mask: number; size: number; modules: boolean[][] };

export function dataCodewords(version: number): number {
  return totalCodewords[version - 1] - eccPerBlock[version - 1] * blockCount[version - 1];
}

function countBits(version: number): number {
  return version < 10 ? 8 : 16;
}

export function byteCapacity(version: number): number {
  return Math.floor((dataCodewords(version) * 8 - 4 - countBits(version)) / 8);
}

export function versionFor(length: number): number | null {
  for (let version = 1; version <= mostVersion; version++) if (length <= byteCapacity(version)) return version;
  return null;
}

function gfMultiply(a: number, b: number): number {
  let product = 0;
  for (let bit = 7; bit >= 0; bit--) {
    product = (product << 1) ^ ((product >>> 7) * 0x11d);
    product ^= ((b >>> bit) & 1) * a;
  }
  return product & 0xff;
}

export function rsDivisor(degree: number): number[] {
  const result = new Array<number>(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let step = 0; step < degree; step++) {
    for (let index = 0; index < degree; index++) {
      result[index] = gfMultiply(result[index], root);
      if (index + 1 < degree) result[index] ^= result[index + 1];
    }
    root = gfMultiply(root, 0x02);
  }
  return result;
}

export function rsRemainder(data: readonly number[], degree: number): number[] {
  const divisor = rsDivisor(degree);
  const result = new Array<number>(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ (result.shift() as number);
    result.push(0);
    for (let index = 0; index < degree; index++) result[index] ^= gfMultiply(divisor[index], factor);
  }
  return result;
}

export function formatBits(mask: number): number {
  const data = (levelBits << 3) | mask;
  let rem = data;
  for (let step = 0; step < 10; step++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

export function versionBits(version: number): number {
  let rem = version;
  for (let step = 0; step < 12; step++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | rem;
}

export function codewords(bytes: Uint8Array, version: number): number[] {
  const capacityBits = dataCodewords(version) * 8;
  const bits: number[] = [];
  const put = (value: number, length: number) => {
    for (let bit = length - 1; bit >= 0; bit--) bits.push((value >>> bit) & 1);
  };
  put(0b0100, 4);
  put(bytes.length, countBits(version));
  for (const byte of bytes) put(byte, 8);
  put(0, Math.min(4, capacityBits - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacityBits; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data: number[] = [];
  for (let index = 0; index < bits.length; index += 8) data.push(bits.slice(index, index + 8).reduce((byte, bit) => (byte << 1) | bit, 0));
  return data;
}

export function interleaved(data: readonly number[], version: number): number[] {
  const blocks = blockCount[version - 1];
  const ecc = eccPerBlock[version - 1];
  const total = totalCodewords[version - 1];
  const shortCount = blocks - (total % blocks);
  const shortLength = Math.floor(total / blocks);
  const dataBlocks: number[][] = [];
  const eccBlocks: number[][] = [];
  let at = 0;
  for (let index = 0; index < blocks; index++) {
    const length = shortLength - ecc + (index < shortCount ? 0 : 1);
    const block = data.slice(at, at + length);
    at += length;
    dataBlocks.push(block);
    eccBlocks.push(rsRemainder(block, ecc));
  }
  const result: number[] = [];
  const longest = shortLength - ecc + 1;
  for (let index = 0; index < longest; index++) for (const block of dataBlocks) if (index < block.length) result.push(block[index]);
  for (let index = 0; index < ecc; index++) for (const block of eccBlocks) result.push(block[index]);
  return result;
}

type Grid = { size: number; dark: boolean[][]; fixed: boolean[][] };

function emptyGrid(size: number): Grid {
  return { size, dark: Array.from({ length: size }, () => new Array<boolean>(size).fill(false)), fixed: Array.from({ length: size }, () => new Array<boolean>(size).fill(false)) };
}

function setFixed(grid: Grid, x: number, y: number, dark: boolean): void {
  grid.dark[y][x] = dark;
  grid.fixed[y][x] = true;
}

function drawFinder(grid: Grid, cx: number, cy: number): void {
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= grid.size || y >= grid.size) continue;
      const ring = Math.max(Math.abs(dx), Math.abs(dy));
      setFixed(grid, x, y, ring !== 2 && ring !== 4);
    }
  }
}

function drawAlignment(grid: Grid, cx: number, cy: number): void {
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setFixed(grid, cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
}

function drawFormat(grid: Grid, mask: number): void {
  const bits = formatBits(mask);
  const bit = (index: number) => ((bits >>> index) & 1) === 1;
  const size = grid.size;
  for (let index = 0; index <= 5; index++) setFixed(grid, 8, index, bit(index));
  setFixed(grid, 8, 7, bit(6));
  setFixed(grid, 8, 8, bit(7));
  setFixed(grid, 7, 8, bit(8));
  for (let index = 9; index < 15; index++) setFixed(grid, 14 - index, 8, bit(index));
  for (let index = 0; index < 8; index++) setFixed(grid, size - 1 - index, 8, bit(index));
  for (let index = 8; index < 15; index++) setFixed(grid, 8, size - 15 + index, bit(index));
  setFixed(grid, 8, size - 8, true);
}

function drawFunctions(grid: Grid, version: number): void {
  const size = grid.size;
  for (let index = 0; index < size; index++) {
    setFixed(grid, 6, index, index % 2 === 0);
    setFixed(grid, index, 6, index % 2 === 0);
  }
  drawFinder(grid, 3, 3);
  drawFinder(grid, size - 4, 3);
  drawFinder(grid, 3, size - 4);
  const spots = alignmentAt[version - 1];
  for (let i = 0; i < spots.length; i++) {
    for (let j = 0; j < spots.length; j++) {
      const corner = (i === 0 && j === 0) || (i === 0 && j === spots.length - 1) || (i === spots.length - 1 && j === 0);
      if (!corner) drawAlignment(grid, spots[i], spots[j]);
    }
  }
  drawFormat(grid, 0);
  if (version >= 7) {
    const bits = versionBits(version);
    for (let index = 0; index < 18; index++) {
      const dark = ((bits >>> index) & 1) === 1;
      const a = size - 11 + (index % 3);
      const b = Math.floor(index / 3);
      setFixed(grid, a, b, dark);
      setFixed(grid, b, a, dark);
    }
  }
}

function drawData(grid: Grid, all: readonly number[]): void {
  const size = grid.size;
  let index = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (grid.fixed[y][x] || index >= all.length * 8) continue;
        grid.dark[y][x] = ((all[index >>> 3] >>> (7 - (index & 7))) & 1) === 1;
        index++;
      }
    }
  }
}

export function masked(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

function applyMask(grid: Grid, mask: number): void {
  for (let y = 0; y < grid.size; y++) for (let x = 0; x < grid.size; x++) if (!grid.fixed[y][x] && masked(mask, x, y)) grid.dark[y][x] = !grid.dark[y][x];
}

const finderLike = [
  [true, false, true, true, true, false, true, false, false, false, false],
  [false, false, false, false, true, false, true, true, true, false, true],
];

function lineScore(line: readonly boolean[]): number {
  let score = 0;
  let run = 1;
  for (let index = 1; index <= line.length; index++) {
    if (index < line.length && line[index] === line[index - 1]) {
      run++;
      continue;
    }
    if (run >= 5) score += 3 + (run - 5);
    run = 1;
  }
  for (let start = -4; start < line.length - 6; start++) {
    for (const pattern of finderLike) {
      if (pattern.every((dark, offset) => (start + offset >= 0 && start + offset < line.length ? line[start + offset] : false) === dark)) score += 40;
    }
  }
  return score;
}

export function penalty(modules: readonly (readonly boolean[])[]): number {
  const size = modules.length;
  let score = 0;
  for (let y = 0; y < size; y++) score += lineScore(modules[y]);
  for (let x = 0; x < size; x++) score += lineScore(modules.map((row) => row[x]));
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const dark = modules[y][x];
      if (dark === modules[y][x + 1] && dark === modules[y + 1][x] && dark === modules[y + 1][x + 1]) score += 3;
    }
  }
  const darkCount = modules.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
  const total = size * size;
  const k = Math.ceil(Math.abs(darkCount * 20 - total * 10) / total) - 1;
  return score + Math.max(0, k) * 10;
}

export function qrWithMask(bytes: Uint8Array, mask: number): Qr | null {
  const version = versionFor(bytes.length);
  if (version === null || !Number.isInteger(mask) || mask < 0 || mask > 7) return null;
  const size = version * 4 + 17;
  const grid = emptyGrid(size);
  drawFunctions(grid, version);
  drawData(grid, interleaved(codewords(bytes, version), version));
  applyMask(grid, mask);
  drawFormat(grid, mask);
  return { version, mask, size, modules: grid.dark };
}

export function qrOf(bytes: Uint8Array): Qr | null {
  let best: Qr | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const made = qrWithMask(bytes, mask);
    if (made === null) return null;
    const score = penalty(made.modules);
    if (score < bestScore) {
      best = made;
      bestScore = score;
    }
  }
  return best;
}

export function rowsOf(qr: Qr): string[] {
  return qr.modules.map((row) => row.map((dark) => (dark ? "1" : "0")).join(""));
}
