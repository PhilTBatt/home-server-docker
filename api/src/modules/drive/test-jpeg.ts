type Coder = { raw: Buffer; codes: Uint16Array; longs: Uint8Array };

const order = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const greySteps = [16, 11, 12, 14, 12, 10, 16, 14, 13, 14, 18, 17, 16, 19, 24, 40, 26, 24, 22, 22, 24, 49, 35, 37, 29, 40, 58, 51, 61, 60, 57, 51, 56, 55, 64, 72, 92, 78, 64, 68, 87, 69, 55, 56, 80, 109, 81, 87, 95, 98, 103, 104, 103, 62, 77, 113, 121, 112, 100, 120, 92, 101, 103, 99];
const colourSteps = [17, 18, 18, 24, 21, 24, 47, 26, 26, 47, 99, 66, 56, 66, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99];
const greyDc = coderOf("00010501010101010100000000000000000102030405060708090a0b");
const colourDc = coderOf("00030101010101010101010000000000000102030405060708090a0b");
const greyAc = coderOf("0002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa");
const colourAc = coderOf("00020102040403040705040400010277000102031104052131061241510761711322328108144291a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa");
const squeeze = Array.from({ length: 8 }, (_, i) => (i === 0 ? 1 : Math.SQRT2 * Math.cos((i * Math.PI) / 16)));

function coderOf(hex: string): Coder {
  const raw = Buffer.from(hex, "hex");
  const codes = new Uint16Array(256);
  const longs = new Uint8Array(256);
  let code = 0;
  let at = 16;
  for (let long = 1; long <= 16; long += 1) {
    for (let i = 0; i < raw[long - 1]!; i += 1) {
      codes[raw[at]!] = code;
      longs[raw[at]!] = long;
      code += 1;
      at += 1;
    }
    code <<= 1;
  }
  return { raw, codes, longs };
}

function turnLine(cells: Float64Array, at: number, gap: number): void {
  const s07 = cells[at]! + cells[at + 7 * gap]!;
  const d07 = cells[at]! - cells[at + 7 * gap]!;
  const s16 = cells[at + gap]! + cells[at + 6 * gap]!;
  const d16 = cells[at + gap]! - cells[at + 6 * gap]!;
  const s25 = cells[at + 2 * gap]! + cells[at + 5 * gap]!;
  const d25 = cells[at + 2 * gap]! - cells[at + 5 * gap]!;
  const s34 = cells[at + 3 * gap]! + cells[at + 4 * gap]!;
  const d34 = cells[at + 3 * gap]! - cells[at + 4 * gap]!;
  const outer = s07 + s34;
  const inner = s16 + s25;
  const lean = (s16 - s25 + s07 - s34) * Math.SQRT1_2;
  cells[at] = outer + inner;
  cells[at + 4 * gap] = outer - inner;
  cells[at + 2 * gap] = s07 - s34 + lean;
  cells[at + 6 * gap] = s07 - s34 - lean;
  const low = d34 + d25;
  const middle = (d25 + d16) * Math.SQRT1_2;
  const top = d16 + d07;
  const swing = (low - top) * 0.38268343236508984;
  const lower = 0.541196100146197 * low + swing;
  const upper = 1.3065629648763766 * top + swing;
  const near = d07 + middle;
  const far = d07 - middle;
  cells[at + 5 * gap] = far + lower;
  cells[at + 3 * gap] = far - lower;
  cells[at + gap] = near + upper;
  cells[at + 7 * gap] = near - upper;
}

function piece(kind: number, ...parts: (Buffer | number[])[]): Buffer {
  const body = Buffer.concat(parts.map((part) => Buffer.from(part)));
  return Buffer.concat([Buffer.from([0xff, kind, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
}

function stepsAt(base: readonly number[], quality: number): number[] {
  const much = quality < 50 ? 5000 / quality : 200 - 2 * quality;
  return base.map((step) => Math.min(255, Math.max(1, Math.floor((step * much + 50) / 100))));
}

export function jpegOf(wide: number, high: number, light: (x: number, y: number) => number, options: { quality?: number; colour?: boolean; restart?: number; split?: readonly [number, number] } = {}): Buffer {
  const { quality = 75, colour = false, restart = 0 } = options;
  const [across, down] = colour ? (options.split ?? [2, 2]) : [1, 1];
  const groupWide = 8 * across;
  const groupHigh = 8 * down;
  const groupsWide = Math.ceil(wide / groupWide);
  const groupsHigh = Math.ceil(high / groupHigh);
  const fullWide = groupsWide * groupWide;
  const fullHigh = groupsHigh * groupHigh;
  const grey = new Uint8ClampedArray(fullWide * fullHigh);
  for (let y = 0; y < high; y += 1) {
    const row = y * fullWide;
    for (let x = 0; x < wide; x += 1) grey[row + x] = light(x, y);
    grey.fill(grey[row + wide - 1]!, row + wide, row + fullWide);
  }
  for (let y = high; y < fullHigh; y += 1) grey.copyWithin(y * fullWide, (high - 1) * fullWide, high * fullWide);

  const greyTable = stepsAt(greySteps, quality);
  const colourTable = stepsAt(colourSteps, quality);
  const sharesOf = (table: readonly number[]) => Float64Array.from(order, (place, i) => 1 / (table[i]! * 8 * squeeze[place >> 3]! * squeeze[place & 7]!));
  const greyShares = sharesOf(greyTable);
  const colourShares = sharesOf(colourTable);
  const head = Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    piece(0xe0, Buffer.from("JFIF\0"), [1, 1, 0, 0, 1, 0, 1, 0, 0]),
    piece(0xdb, [0], greyTable),
    ...(colour ? [piece(0xdb, [1], colourTable)] : []),
    piece(0xc0, [8, high >> 8, high & 255, wide >> 8, wide & 255, colour ? 3 : 1, 1, (across << 4) | down, 0, ...(colour ? [2, 0x11, 1, 3, 0x11, 1] : [])]),
    piece(0xc4, [0x00], greyDc.raw),
    piece(0xc4, [0x10], greyAc.raw),
    ...(colour ? [piece(0xc4, [0x01], colourDc.raw), piece(0xc4, [0x11], colourAc.raw)] : []),
    ...(restart > 0 ? [piece(0xdd, [restart >> 8, restart & 255])] : []),
    piece(0xda, colour ? [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0] : [1, 1, 0, 0, 63, 0]),
  ]);

  let out = Buffer.alloc(Math.max(65_536, wide * high));
  let at = 0;
  let held = 0;
  let have = 0;
  const cells = new Float64Array(64);
  const before = [0, 0, 0];

  const put = (code: number, long: number) => {
    held = (held << long) | code;
    have += long;
    while (have >= 8) {
      have -= 8;
      const next = (held >>> have) & 255;
      out[at++] = next;
      if (next === 255) out[at++] = 0;
    }
  };
  const settle = () => {
    if (have > 0) put((1 << (8 - have)) - 1, 8 - have);
  };
  const number = (coder: Coder, zeros: number, value: number) => {
    const size = 32 - Math.clz32(Math.abs(value));
    const pair = (zeros << 4) | size;
    put(coder.codes[pair]!, coder.longs[pair]!);
    if (size > 0) put(value < 0 ? value + (1 << size) - 1 : value, size);
  };
  const block = (which: number, parts: Float64Array, dc: Coder, ac: Coder) => {
    for (let row = 0; row < 64; row += 8) turnLine(cells, row, 1);
    for (let column = 0; column < 8; column += 1) turnLine(cells, column, 8);
    const level = Math.round(cells[0]! * parts[0]!);
    number(dc, 0, level - before[which]!);
    before[which] = level;
    let zeros = 0;
    for (let i = 1; i < 64; i += 1) {
      const value = Math.round(cells[order[i]!]! * parts[i]!);
      if (value === 0) {
        zeros += 1;
        continue;
      }
      for (; zeros > 15; zeros -= 16) put(ac.codes[0xf0]!, ac.longs[0xf0]!);
      number(ac, zeros, value);
      zeros = 0;
    }
    if (zeros > 0) put(ac.codes[0]!, ac.longs[0]!);
  };

  for (let group = 0; group < groupsWide * groupsHigh; group += 1) {
    if (at + 8192 > out.length) out = Buffer.concat([out], out.length * 2);
    if (restart > 0 && group > 0 && group % restart === 0) {
      settle();
      out[at++] = 0xff;
      out[at++] = 0xd0 + ((group / restart - 1) & 7);
      before.fill(0);
    }
    const corner = Math.floor(group / groupsWide) * groupHigh * fullWide + (group % groupsWide) * groupWide;
    for (let v = 0; v < down; v += 1)
      for (let h = 0; h < across; h += 1) {
        const from = corner + 8 * (v * fullWide + h);
        for (let i = 0; i < 64; i += 1) cells[i] = grey[from + (i >> 3) * fullWide + (i & 7)]! - 128;
        block(0, greyShares, greyDc, greyAc);
      }
    for (let which = 1; colour && which < 3; which += 1) {
      for (let i = 0; i < 64; i += 1) cells[i] = (grey[corner + (i >> 3) * down * fullWide + (i & 7) * across]! - 128) / (which === 1 ? -3 : 4);
      block(which, colourShares, colourDc, colourAc);
    }
  }
  settle();
  return Buffer.concat([head, out.subarray(0, at), Buffer.from([0xff, 0xd9])]);
}
