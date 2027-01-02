export type Tag = { id: number; x: number; y: number; bits: number };
export type Mat = { width: number; height: number; tag: number; cell: number; inner: { width: number; height: number; cell: number; across: number; down: number }; tags: readonly Tag[] };

export const tagCells = 6;
const wantedTags = 30;
const apart = 4;

function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function turned(bits: number): number {
  let out = 0;
  for (let r = 0; r < 4; r += 1) for (let c = 0; c < 4; c += 1) if ((bits >> (r * 4 + c)) & 1) out |= 1 << (c * 4 + (3 - r));
  return out;
}

export function differ(a: number, b: number): number {
  let n = 0;
  for (let left = a ^ b; left !== 0; left &= left - 1) n += 1;
  return n;
}

function codes(): number[] {
  const roll = dice(20270101);
  const out: number[] = [];
  while (out.length < wantedTags) {
    const bits = Math.floor(roll() * 65536);
    const on = differ(bits, 0);
    if (on < 5 || on > 11) continue;
    let way = bits;
    let fits = true;
    for (let t = 0; t < 4 && fits; t += 1) {
      if (t > 0 && differ(way, bits) < apart) fits = false;
      if (out.some((other) => differ(other, way) < apart)) fits = false;
      way = turned(way);
    }
    if (fits) out.push(bits);
  }
  return out;
}

function laid(): Mat {
  const width = 270;
  const height = 192;
  const tag = 21;
  const across = 10;
  const down = 7;
  const stepX = (width - tag) / (across - 1);
  const stepY = (height - tag) / (down - 1);
  const bits = codes();
  const tags: Tag[] = [];
  for (let row = 0; row < down; row += 1) {
    for (let col = 0; col < across; col += 1) {
      if (row > 0 && row < down - 1 && col > 0 && col < across - 1) continue;
      const id = tags.length;
      tags.push({ id, x: -width / 2 + tag / 2 + col * stepX, y: height / 2 - tag / 2 - row * stepY, bits: bits[id] });
    }
  }
  const cell = 3.5;
  return { width, height, tag, cell: tag / tagCells, inner: { width: 62 * cell, height: 40 * cell, cell, across: 62, down: 40 }, tags };
}

export const mat: Mat = laid();

const speckle: Uint8Array = (() => {
  const roll = dice(8128);
  const { across, down } = mat.inner;
  return Uint8Array.from({ length: across * down }, () => (roll() < 0.5 ? 1 : 0));
})();

export function inkAt(x: number, y: number): boolean {
  const { inner, tag, cell } = mat;
  if (Math.abs(x) < inner.width / 2 && Math.abs(y) < inner.height / 2) {
    const col = Math.min(inner.across - 1, Math.floor((x + inner.width / 2) / inner.cell));
    const row = Math.min(inner.down - 1, Math.floor((inner.height / 2 - y) / inner.cell));
    return speckle[row * inner.across + col] === 1;
  }
  for (const one of mat.tags) {
    const col = Math.floor((x - one.x + tag / 2) / cell);
    const row = Math.floor((one.y + tag / 2 - y) / cell);
    if (col < 0 || row < 0 || col >= tagCells || row >= tagCells) continue;
    if (col === 0 || row === 0 || col === tagCells - 1 || row === tagCells - 1) return true;
    return ((one.bits >> ((row - 1) * 4 + (col - 1))) & 1) === 0;
  }
  return false;
}

export function tagCorners(tag: Tag): { x: number; y: number }[] {
  const h = mat.tag / 2;
  return [
    { x: tag.x - h, y: tag.y + h },
    { x: tag.x + h, y: tag.y + h },
    { x: tag.x + h, y: tag.y - h },
    { x: tag.x - h, y: tag.y - h },
  ];
}

export const paper: Readonly<{ width: number; height: number; line: number; shortest: number; longest: number }> = { width: 297, height: 210, line: 200, shortest: 180, longest: 220 };

export function matSvg(): string {
  const left = paper.width / 2;
  const top = paper.height / 2 - 1;
  const box = (x: number, y: number, w: number, h: number): string => `M${(left + x).toFixed(3)} ${(top - y).toFixed(3)}h${w.toFixed(3)}v${h.toFixed(3)}h${(-w).toFixed(3)}z`;
  const ink: string[] = [];
  const { inner } = mat;
  for (let row = 0; row < inner.down; row += 1) {
    for (let col = 0; col < inner.across; col += 1) {
      if (speckle[row * inner.across + col] === 0) continue;
      let run = 1;
      while (col + run < inner.across && speckle[row * inner.across + col + run] === 1) run += 1;
      ink.push(box(-inner.width / 2 + col * inner.cell, inner.height / 2 - row * inner.cell, run * inner.cell, inner.cell));
      col += run;
    }
  }
  for (const tag of mat.tags) {
    for (let row = 0; row < tagCells; row += 1) {
      for (let col = 0; col < tagCells; col += 1) {
        const x = tag.x - mat.tag / 2 + col * mat.cell;
        const y = tag.y + mat.tag / 2 - row * mat.cell;
        if (inkAt(x + mat.cell / 2, y - mat.cell / 2)) ink.push(box(x, y, mat.cell, mat.cell));
      }
    }
  }
  const under = top + mat.height / 2 + 5.5;
  const from = left - paper.line / 2;
  const line = `M${from} ${under - 1.5}v3M${from} ${under}h${paper.line}M${from + paper.line} ${under - 1.5}v3`;
  const says = `<text x="${from + paper.line + 2}" y="${under + 1}" font-size="3" font-family="sans-serif">${paper.line} mm</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${paper.width}mm" height="${paper.height}mm" viewBox="0 0 ${paper.width} ${paper.height}" shape-rendering="crispEdges"><rect width="${paper.width}" height="${paper.height}" fill="#fff"/><path d="${ink.join("")}" fill="#000"/><path d="${line}" stroke="#000" stroke-width="0.3" fill="none"/>${says}</svg>`;
}
