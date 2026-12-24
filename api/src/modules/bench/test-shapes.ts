export type Corner = readonly [number, number, number];

export function boxMesh(at: Corner, size: Corner): number[] {
  const [x, y, z] = at;
  const [X, Y, Z] = [x + size[0], y + size[1], z + size[2]];
  const quads: Corner[][] = [
    [[x, y, z], [x, Y, z], [X, Y, z], [X, y, z]],
    [[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]],
    [[x, y, z], [X, y, z], [X, y, Z], [x, y, Z]],
    [[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]],
    [[X, Y, z], [x, Y, z], [x, Y, Z], [X, Y, Z]],
    [[x, Y, z], [x, y, z], [x, y, Z], [x, Y, Z]],
  ];
  return quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap((one) => [...(one as Corner)]));
}

export function stlOf(points: readonly number[]): Buffer {
  const count = points.length / 9;
  const out = Buffer.alloc(84 + count * 50);
  out.writeUInt32LE(count, 80);
  points.forEach((value, index) => out.writeFloatLE(value, 84 + Math.floor(index / 9) * 50 + 12 + (index % 9) * 4));
  return out;
}
