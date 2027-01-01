export type Triple = [number, number, number];
export type Solid = { size: Triple; at: Triple; colour: string; up?: string; round?: number; soft?: boolean; tube?: boolean; top?: number; sides?: number; lean?: Triple; glow?: boolean };
export type Faces = { position: number[]; normal: number[]; colour: number[]; index: number[] };
export type Fit = { scale: Triple; move: Triple };

const shade = 0.78;

export function rgb(hex: string): Triple {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as Triple;
}

export function mix(from: string, to: string, part: number): string {
  const a = rgb(from);
  const b = rgb(to);
  return `#${a.map((one, axis) => Math.round((one + (b[axis] - one) * Math.min(Math.max(part, 0), 1)) * 255).toString(16).padStart(2, "0")).join("")}`;
}

export function brightness(hex: string): number {
  const [r, g, b] = rgb(hex);
  return r * 0.3 + g * 0.59 + b * 0.11;
}

export function against(hex: string, part: number): string {
  return mix(hex, brightness(hex) < 0.3 ? "#ffffff" : "#000000", part);
}

export function linear(hex: string): Triple {
  return rgb(hex).map((one) => (one <= 0.04045 ? one / 12.92 : ((one + 0.055) / 1.055) ** 2.4)) as Triple;
}

export function noFaces(): Faces {
  return { position: [], normal: [], colour: [], index: [] };
}

function leaned(point: Triple, lean: Triple | undefined): Triple {
  if (lean === undefined) return point;
  let [x, y, z] = point;
  [y, z] = [y * Math.cos(lean[0]) - z * Math.sin(lean[0]), y * Math.sin(lean[0]) + z * Math.cos(lean[0])];
  [x, y] = [x * Math.cos(lean[2]) - y * Math.sin(lean[2]), x * Math.sin(lean[2]) + y * Math.cos(lean[2])];
  [x, z] = [x * Math.cos(lean[1]) + z * Math.sin(lean[1]), -x * Math.sin(lean[1]) + z * Math.cos(lean[1])];
  return [x, y, z];
}

function unit([x, y, z]: Triple): Triple {
  const long = Math.hypot(x, y, z) || 1;
  return [x / long, y / long, z / long];
}

type Put = (point: Triple, normal: Triple) => void;

function stops(half: number, round: number, soft: boolean): number[] {
  if (round <= 0) return [-half, half];
  const inner = half - round;
  const middle = soft ? [-inner - round / 2, -inner, inner, inner + round / 2] : [-inner, inner];
  return [-half, ...middle, half];
}

function block(solid: Solid, put: Put, index: number[], first: number): void {
  const half = solid.size.map((one) => one / 2) as Triple;
  const round = half.map((one) => Math.min(one, solid.round ?? 0)) as Triple;
  const soft = solid.soft === true;
  let next = first;
  for (const axis of [0, 1, 2]) {
    const u = (axis + 1) % 3;
    const v = (axis + 2) % 3;
    const across = stops(half[u], round[u], soft);
    const along = stops(half[v], round[v], soft);
    for (const side of [1, -1]) {
      for (const b of along) {
        for (const a of across) {
          const on: Triple = [0, 0, 0];
          on[axis] = side * half[axis];
          on[u] = a;
          on[v] = b;
          const inner = on.map((one, each) => Math.min(Math.max(one, round[each] - half[each]), half[each] - round[each])) as Triple;
          const out = round[axis] <= 0 ? null : unit(on.map((one, each) => (round[each] <= 0 ? 0 : (one - inner[each]) / round[each])) as Triple);
          if (out === null) put(on, on.map((_, each) => (each === axis ? side : 0)) as Triple);
          else put(inner.map((one, each) => one + out[each] * round[each]) as Triple, unit(out.map((one, each) => (round[each] <= 0 ? 0 : one / round[each])) as Triple));
        }
      }
      for (let row = 0; row < along.length - 1; row++) {
        for (let column = 0; column < across.length - 1; column++) {
          const a = next + row * across.length + column;
          const c = a + across.length;
          if (side === 1) index.push(a, a + 1, c + 1, a, c + 1, c);
          else index.push(a, c + 1, a + 1, a, c, c + 1);
        }
      }
      next += across.length * along.length;
    }
  }
}

function tube(solid: Solid, put: Put, index: number[], first: number): void {
  const [wide, tall, deep] = solid.size.map((one) => one / 2);
  const top = solid.top ?? 1;
  const low = Math.min(1, 1 / Math.max(top, 1e-6));
  const high = Math.min(1, top);
  const sides = solid.sides ?? 12;
  const slope = ((low - high) * Math.min(wide, deep)) / (tall * 2 || 1);
  const turn = (step: number) => (step / sides) * Math.PI * 2;
  for (let step = 0; step <= sides; step++) {
    const x = Math.sin(turn(step));
    const z = Math.cos(turn(step));
    put([x * wide * low, -tall, z * deep * low], unit([x, slope, z]));
    put([x * wide * high, tall, z * deep * high], unit([x, slope, z]));
  }
  for (let step = 0; step < sides; step++) {
    const a = first + step * 2;
    index.push(a, a + 2, a + 3, a, a + 3, a + 1);
  }
  let next = first + (sides + 1) * 2;
  for (const [y, reach] of [[tall, high], [-tall, low]]) {
    if (reach <= 1e-6) continue;
    for (let step = 0; step < sides; step++) put([Math.sin(turn(step)) * wide * reach, y, Math.cos(turn(step)) * deep * reach], [0, Math.sign(y), 0]);
    for (let step = 1; step < sides - 1; step++) index.push(next, next + (y > 0 ? step : step + 1), next + (y > 0 ? step + 1 : step));
    next += sides;
  }
}

export function addSolid(faces: Faces, solid: Solid): void {
  const middle = solid.at[1] + solid.size[1] / 2;
  const low = linear(solid.colour);
  const high = solid.up === undefined ? low : linear(solid.up);
  const put: Put = (point, normal) => {
    const spot = leaned(point, solid.lean);
    const part = solid.size[1] === 0 ? 0 : point[1] / solid.size[1] + 0.5;
    faces.position.push(spot[0] + solid.at[0], spot[1] + middle, spot[2] + solid.at[2]);
    faces.normal.push(...leaned(normal, solid.lean));
    faces.colour.push(...low.map((one, each) => one + (high[each] - one) * part));
  };
  (solid.tube === true ? tube : block)(solid, put, faces.index, faces.position.length / 3);
}

export function fitOf(all: Faces[], width: number, height: number, depth: number): Fit {
  const want = [[-width / 2, width / 2], [0, height], [-depth / 2, depth / 2]];
  const scale: Triple = [1, 1, 1];
  const move: Triple = [0, 0, 0];
  for (const axis of [0, 1, 2]) {
    let least = Infinity;
    let most = -Infinity;
    for (const { position } of all) {
      for (let at = axis; at < position.length; at += 3) {
        least = Math.min(least, position[at]);
        most = Math.max(most, position[at]);
      }
    }
    if (!(most > least)) continue;
    scale[axis] = (want[axis][1] - want[axis][0]) / (most - least);
    move[axis] = want[axis][0] - least * scale[axis];
  }
  return { scale, move };
}

export function fitted(faces: Faces, { scale, move }: Fit, height: number, shaded: boolean): Faces {
  for (let at = 0; at < faces.position.length; at += 3) {
    for (const axis of [0, 1, 2]) faces.position[at + axis] = faces.position[at + axis] * scale[axis] + move[axis];
    const dim = shaded ? shade + (1 - shade) * Math.min(1, faces.position[at + 1] / Math.max(1, Math.min(height, 70))) : 1;
    for (const axis of [0, 1, 2]) faces.colour[at + axis] *= dim;
    const normal = unit([0, 1, 2].map((axis) => faces.normal[at + axis] / scale[axis]) as Triple);
    for (const axis of [0, 1, 2]) faces.normal[at + axis] = normal[axis];
  }
  return faces;
}
