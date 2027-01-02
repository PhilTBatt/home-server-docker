const turn = Math.PI * 2;
const less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const long = Math.hypot(...a) || 1;
  return [a[0] / long, a[1] / long, a[2] / long];
};

export function joined(rings) {
  const faces = [];
  for (let at = 0; at < rings.length; at += 1) {
    const low = rings[at];
    const high = rings[(at + 1) % rings.length];
    for (let k = 0; k < low.length; k += 1) {
      const next = (k + 1) % low.length;
      faces.push([low[k], low[next], high[next]], [low[k], high[next], high[k]]);
    }
  }
  return faces.filter(([a, b, c]) => Math.hypot(...cross(less(b, a), less(c, a))) > 1e-9);
}

const ring = (count, z, far, twist = 0) => Array.from({ length: count }, (_, k) => {
  const angle = (k / count) * turn;
  const r = far(angle);
  return [Math.cos(angle + twist) * r, Math.sin(angle + twist) * r, z];
});
const point = (count, z) => Array.from({ length: count }, () => [0, 0, z]);

export function pot({ count, high, steps, far, twist = () => 0, wall = 2, floor = 2 }) {
  const levels = Array.from({ length: steps + 1 }, (_, at) => (at / steps) * high);
  const outer = levels.map((z) => ring(count, z, (angle) => far(angle, z / high), twist(z / high)));
  const inner = levels.map((z) => Math.max(floor, z)).map((z) => ring(count, z, (angle) => far(angle, z / high) - wall, twist(z / high))).reverse();
  return joined([point(count, 0), ...outer, ...inner, point(count, floor)]);
}

const area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function ears(outline) {
  const left = outline.map((_, at) => at);
  const out = [];
  for (let guard = outline.length ** 2; left.length > 3 && guard > 0; guard -= 1) {
    const at = left.findIndex((_, k) => {
      const [a, b, c] = [left[(k + left.length - 1) % left.length], left[k], left[(k + 1) % left.length]];
      if (area(outline[a], outline[b], outline[c]) <= 1e-9) return false;
      return left.every((one) => [a, b, c].includes(one) || area(outline[a], outline[b], outline[one]) < 0 || area(outline[b], outline[c], outline[one]) < 0 || area(outline[c], outline[a], outline[one]) < 0);
    });
    if (at === -1) break;
    out.push([left[(at + left.length - 1) % left.length], left[at], left[(at + 1) % left.length]]);
    left.splice(at, 1);
  }
  return [...out, left];
}

export function raised(given, high, from = 0) {
  const outline = given.filter((one, at) => Math.hypot(one[0] - given[(at + 1) % given.length][0], one[1] - given[(at + 1) % given.length][1]) > 0.01);
  const low = outline.map(([x, y]) => [x, y, from]);
  const top = outline.map(([x, y]) => [x, y, from + high]);
  const sides = outline.flatMap((_, k) => {
    const next = (k + 1) % outline.length;
    return [[low[k], low[next], top[next]], [low[k], top[next], top[k]]];
  });
  return [...sides, ...ears(outline).flatMap(([a, b, c]) => [[top[a], top[b], top[c]], [low[c], low[b], low[a]]])];
}

export function cogRing(teeth, outer, hole, high, count = teeth * 12) {
  const far = (angle) => {
    const along = ((angle / turn) * teeth) % 1;
    const rise = Math.max(0, Math.min(1, (0.3 - Math.abs(along - 0.5)) * 8));
    return outer * (0.86 + 0.14 * rise);
  };
  return joined([ring(count, 0, () => hole), ring(count, 0, far), ring(count, high, far), ring(count, high, () => hole)]);
}

export function toothedRing(teeth, outer, root, deep, high, count = teeth * 6) {
  const far = (angle) => {
    const along = ((angle / turn) * teeth) % 1;
    return root - deep * Math.max(0, Math.min(1, (0.3 - Math.abs(along - 0.5)) * 8));
  };
  return joined([ring(count, 0, far), ring(count, 0, () => outer), ring(count, high, () => outer), ring(count, high, far)]);
}

export const placed = (faces, by, spin = 0) => faces.map((face) => face.map(([x, y, z]) => [x * Math.cos(spin) - y * Math.sin(spin) + by[0], x * Math.sin(spin) + y * Math.cos(spin) + by[1], z + by[2]]));

export function stl(faces) {
  const bytes = new Uint8Array(84 + faces.length * 50);
  const view = new DataView(bytes.buffer);
  view.setUint32(80, faces.length, true);
  faces.forEach(([a, b, c], at) => {
    [unit(cross(less(b, a), less(c, a))), a, b, c].flat().forEach((value, k) => view.setFloat32(84 + at * 50 + k * 4, value, true));
  });
  return bytes;
}

export function drawn(faces, colour, side = 144) {
  const eye = unit([1, -1.5, 1.1]);
  const right = unit(cross([0, 0, 1], eye));
  const up = cross(eye, right);
  const sun = unit([0.6, -0.5, 1.4]);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const points = faces.map((face) => face.map((one) => [dot(one, right), dot(one, up), dot(one, eye)]));
  let [left, low, far, top] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points.flat()) [left, low, far, top] = [Math.min(left, x), Math.min(low, y), Math.max(far, x), Math.max(top, y)];
  const scale = (side * 0.84) / Math.max(far - left, top - low);
  const put = ([x, y, z]) => [(x - (left + far) / 2) * scale + side / 2, side / 2 - (y - (low + top) / 2) * scale, z];
  const depth = new Float32Array(side * side).fill(-Infinity);
  const pixels = new Uint8Array(side * side * 3);
  for (let at = 0; at < side * side; at += 1) pixels.set([24, 28, 36], at * 3);
  faces.forEach(([p, q, r], index) => {
    const normal = unit(cross(less(q, p), less(r, p)));
    if (dot(normal, eye) <= 0) return;
    const shade = 0.34 + 0.66 * Math.max(0, dot(normal, sun));
    const paint = colour.map((one) => Math.round(one * shade));
    const [a, b, c] = points[index].map(put);
    const whole = area(a, b, c);
    if (Math.abs(whole) < 1e-6) return;
    const [fromX, toX] = [Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), Math.min(side - 1, Math.ceil(Math.max(a[0], b[0], c[0])))];
    const [fromY, toY] = [Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), Math.min(side - 1, Math.ceil(Math.max(a[1], b[1], c[1])))];
    for (let y = fromY; y <= toY; y += 1) {
      for (let x = fromX; x <= toX; x += 1) {
        const here = [x + 0.5, y + 0.5];
        const [u, v, w] = [area(b, c, here) / whole, area(c, a, here) / whole, area(a, b, here) / whole];
        if (u < -0.001 || v < -0.001 || w < -0.001) continue;
        const z = u * a[2] + v * b[2] + w * c[2];
        if (z <= depth[y * side + x]) continue;
        depth[y * side + x] = z;
        pixels.set(paint, (y * side + x) * 3);
      }
    }
  });
  return png(pixels, side);
}

const crcs = Uint32Array.from({ length: 256 }, (_, one) => {
  let value = one;
  for (let k = 0; k < 8; k += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
const crcOf = (bytes) => {
  let value = 0xffffffff;
  for (const one of bytes) value = crcs[(value ^ one) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
};
const four = (value) => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];

function png(pixels, side) {
  const wide = side * 3 + 1;
  const rows = new Uint8Array(side * wide);
  for (let y = 0; y < side; y += 1) rows.set(pixels.subarray(y * side * 3, (y + 1) * side * 3), y * wide + 1);
  const most = 65535;
  const pieces = Math.ceil(rows.length / most);
  const packed = new Uint8Array(2 + pieces * 5 + rows.length + 4);
  packed.set([0x78, 0x01]);
  for (let at = 0; at < pieces; at += 1) {
    const piece = rows.subarray(at * most, (at + 1) * most);
    packed.set([at === pieces - 1 ? 1 : 0, piece.length & 255, piece.length >> 8, ~piece.length & 255, (~piece.length >> 8) & 255], 2 + at * (most + 5));
    packed.set(piece, 7 + at * (most + 5));
  }
  let [a, b] = [1, 0];
  for (const one of rows) {
    a = (a + one) % 65521;
    b = (b + a) % 65521;
  }
  packed.set(four(((b << 16) | a) >>> 0), packed.length - 4);
  const chunk = (name, data) => {
    const body = new Uint8Array(data.length + 12);
    body.set(four(data.length));
    body.set([...name].map((one) => one.charCodeAt(0)), 4);
    body.set(data, 8);
    body.set(four(crcOf(body.subarray(4, data.length + 8))), data.length + 8);
    return body;
  };
  const parts = [[137, 80, 78, 71, 13, 10, 26, 10], chunk("IHDR", [...four(side), ...four(side), 8, 2, 0, 0, 0]), chunk("IDAT", packed), chunk("IEND", [])];
  const out = new Uint8Array(parts.reduce((sum, one) => sum + one.length, 0));
  let at = 0;
  for (const one of parts) {
    out.set(one, at);
    at += one.length;
  }
  return out;
}
