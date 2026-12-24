export type P2 = [number, number];

export type GearCut = { teeth: number; module: number; addendum?: number; dedendum?: number; backlash?: number; steps?: number };

export const pressureAngle = 20;

export function backlashOf(module: number): number {
  return 0.05 + 0.05 * module;
}

export function pitchRadius(teeth: number, module: number): number {
  return (teeth * module) / 2;
}

export function gearOutline(cut: GearCut): P2[] {
  const { teeth, module } = cut;
  const alpha = (pressureAngle * Math.PI) / 180;
  const r = pitchRadius(teeth, module);
  const base = r * Math.cos(alpha);
  const tip = r + (cut.addendum ?? module);
  const root = Math.max(0.2, r - (cut.dedendum ?? 1.25 * module));
  const backlash = cut.backlash ?? backlashOf(module);
  const halfAtPitch = Math.PI / (2 * teeth) - backlash / (2 * r);
  const inv = (phi: number) => Math.tan(phi) - phi;
  const steps = cut.steps ?? 6;
  const start = Math.max(base, root);
  const flank: { rho: number; half: number }[] = [];
  for (let k = 0; k <= steps; k += 1) {
    const rho = start + ((tip - start) * k) / steps;
    const half = halfAtPitch + inv(alpha) - inv(Math.acos(Math.min(1, base / rho)));
    flank.push({ rho, half: Math.max(half, 0.0005) });
  }
  const points: P2[] = [];
  const gapHalf = Math.PI / teeth;
  for (let tooth = 0; tooth < teeth; tooth += 1) {
    const centre = (2 * Math.PI * tooth) / teeth;
    const first = flank[0] as { rho: number; half: number };
    const rootHalf = Math.min(first.half, gapHalf - 0.001);
    if (root < start) points.push([root * Math.cos(centre - rootHalf), root * Math.sin(centre - rootHalf)]);
    for (const one of flank) points.push([one.rho * Math.cos(centre - one.half), one.rho * Math.sin(centre - one.half)]);
    for (const one of [...flank].reverse()) points.push([one.rho * Math.cos(centre + one.half), one.rho * Math.sin(centre + one.half)]);
    if (root < start) points.push([root * Math.cos(centre + rootHalf), root * Math.sin(centre + rootHalf)]);
    points.push([root * Math.cos(centre + gapHalf), root * Math.sin(centre + gapHalf)]);
  }
  return points;
}

export function rackOutline(teeth: number, module: number, back: number, backlash = backlashOf(module)): P2[] {
  const pitch = Math.PI * module;
  const tan = Math.tan((pressureAngle * Math.PI) / 180);
  const half = pitch / 4 - backlash / 2;
  const top = module;
  const bottom = -1.25 * module;
  const left = (-teeth * pitch) / 2;
  const points: P2[] = [[left, bottom - back]];
  points.push([left + teeth * pitch, bottom - back]);
  points.push([left + teeth * pitch, bottom]);
  for (let tooth = teeth - 1; tooth >= 0; tooth -= 1) {
    const centre = left + (tooth + 0.5) * pitch;
    points.push([centre + half - bottom * tan, bottom]);
    points.push([centre + half - top * tan, top]);
    points.push([centre - half + top * tan, top]);
    points.push([centre - half + bottom * tan, bottom]);
  }
  points.push([left, bottom]);
  return points;
}

export function ratchetOutline(teeth: number, r: number, depth: number): P2[] {
  const points: P2[] = [];
  for (let tooth = 0; tooth < teeth; tooth += 1) {
    const from = (2 * Math.PI * tooth) / teeth;
    const to = (2 * Math.PI * (tooth + 1)) / teeth;
    points.push([r * Math.cos(from), r * Math.sin(from)]);
    const mid = from + (to - from) * 0.5;
    const midR = r - depth * 0.5;
    points.push([midR * Math.cos(mid), midR * Math.sin(mid)]);
    points.push([(r - depth) * Math.cos(to), (r - depth) * Math.sin(to)]);
  }
  return points;
}

export function camOutline(r: number, lift: number, steps = 72): P2[] {
  const points: P2[] = [];
  for (let k = 0; k < steps; k += 1) {
    const angle = (2 * Math.PI * k) / steps;
    const rho = r + (lift * (1 - Math.cos(angle))) / 2;
    points.push([rho * Math.cos(angle), rho * Math.sin(angle)]);
  }
  return points;
}

export function circleOutline(r: number, steps: number): P2[] {
  const points: P2[] = [];
  for (let k = 0; k < steps; k += 1) points.push([r * Math.cos((2 * Math.PI * k) / steps), r * Math.sin((2 * Math.PI * k) / steps)]);
  return points;
}

export function area(points: readonly P2[]): number {
  let sum = 0;
  for (let at = 0; at < points.length; at += 1) {
    const a = points[at] as P2;
    const b = points[(at + 1) % points.length] as P2;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

const glyphs: Readonly<Record<string, string>> = {
  A: "0e11111f111111",
  B: "1e11111e11111e",
  C: "0e11101010110e",
  D: "1e11111111111e",
  E: "1f10101e10101f",
  F: "1f10101e101010",
  G: "0e11101711110f",
  H: "1111111f111111",
  I: "0e04040404040e",
  J: "0702020202120c",
  K: "11121418141211",
  L: "1010101010101f",
  M: "111b1515111111",
  N: "11191513111111",
  O: "0e11111111110e",
  P: "1e11111e101010",
  Q: "0e11111115120d",
  R: "1e11111e141211",
  S: "0f10100e01011e",
  T: "1f040404040404",
  U: "1111111111110e",
  V: "11111111110a04",
  W: "1111111515150a",
  X: "11110a040a1111",
  Y: "11110a04040404",
  Z: "1f01020408101f",
  "0": "0e11131519110e",
  "1": "040c040404040e",
  "2": "0e11010204081f",
  "3": "1e01010e01011e",
  "4": "02060a121f0202",
  "5": "1f101e0101110e",
  "6": "0608101e11110e",
  "7": "1f010204080808",
  "8": "0e11110e11110e",
  "9": "0e11110f01020c",
  ".": "00000000000c0c",
  ":": "000c0c000c0c00",
  "+": "0004041f040400",
  "-": "0000001f000000",
  "/": "01020204080810",
  "!": "04040404040004",
  "?": "0e110102040004",
  " ": "00000000000000",
};

export function textSquares(text: string, size: number): { x: number; y: number; side: number; width: number }[] {
  const side = size / 7;
  const width = text.length * 6 * side - side;
  const out: { x: number; y: number; side: number; width: number }[] = [];
  [...text].forEach((char, at) => {
    const rows = glyphs[char] ?? glyphs["?"] ?? "";
    for (let row = 0; row < 7; row += 1) {
      const bits = parseInt(rows.slice(row * 2, row * 2 + 2), 16);
      for (let col = 0; col < 5; col += 1) if ((bits & (1 << (4 - col))) !== 0) out.push({ x: at * 6 * side + col * side - width / 2, y: (6 - row) * side - size / 2, side, width });
    }
  });
  return out;
}
