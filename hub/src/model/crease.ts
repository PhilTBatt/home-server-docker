export type Creased = { positions: Float32Array; normals: Float32Array; indices: Uint32Array };

export const creaseDegrees = 35;
export const mostCreased = 1_500_000;
const sameWay = Math.cos((1.8 * Math.PI) / 180);

function cornersAt(vertices: number, indices: ArrayLike<number>): { from: Uint32Array; corners: Uint32Array; most: number } {
  const from = new Uint32Array(vertices + 1);
  for (let c = 0; c < indices.length; c++) from[indices[c] + 1] += 1;
  let most = 0;
  for (let v = 0; v < vertices; v++) {
    if (from[v + 1] > most) most = from[v + 1];
    from[v + 1] += from[v];
  }
  const next = from.slice(0, vertices);
  const corners = new Uint32Array(indices.length);
  for (let c = 0; c < indices.length; c++) corners[next[indices[c]]++] = c;
  return { from, corners, most };
}

function facesOf(positions: ArrayLike<number>, indices: ArrayLike<number>): Float32Array {
  const faces = new Float32Array(indices.length);
  for (let f = 0; f + 2 < indices.length; f += 3) {
    const a = indices[f] * 3;
    const b = indices[f + 1] * 3;
    const c = indices[f + 2] * 3;
    const ux = positions[b] - positions[a];
    const uy = positions[b + 1] - positions[a + 1];
    const uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a];
    const vy = positions[c + 1] - positions[a + 1];
    const vz = positions[c + 2] - positions[a + 2];
    faces[f] = uy * vz - uz * vy;
    faces[f + 1] = uz * vx - ux * vz;
    faces[f + 2] = ux * vy - uy * vx;
  }
  return faces;
}

function angleAt(positions: ArrayLike<number>, indices: ArrayLike<number>, corner: number, across: number): number {
  const f = corner - (corner % 3);
  const a = indices[corner] * 3;
  const b = indices[f + ((corner + 1) % 3)] * 3;
  const c = indices[f + ((corner + 2) % 3)] * 3;
  return Math.atan2(across, (positions[b] - positions[a]) * (positions[c] - positions[a]) + (positions[b + 1] - positions[a + 1]) * (positions[c + 1] - positions[a + 1]) + (positions[b + 2] - positions[a + 2]) * (positions[c + 2] - positions[a + 2]));
}

export function creased(positions: Float32Array, indices: Uint32Array, degrees = creaseDegrees): Creased {
  const vertices = Math.floor(positions.length / 3);
  const { from, corners, most } = cornersAt(vertices, indices);
  const faces = facesOf(positions, indices);
  const smooth = Math.cos((degrees * Math.PI) / 180);
  const out = new Uint32Array(indices.length);
  let room = Math.max(4, Math.ceil(vertices * 1.5));
  let spots = new Float32Array(room * 3);
  let normals = new Float32Array(room * 3);
  let made = 0;
  const wayOf = new Int32Array(most);
  const ways = new Float32Array(most * 3);
  const sums = new Float32Array(most * 3);
  const given = new Int32Array(most);

  for (let v = 0; v < vertices; v++) {
    const start = from[v];
    const count = from[v + 1] - start;
    let kinds = 0;
    for (let i = 0; i < count; i++) {
      const corner = corners[start + i];
      const f = corner - (corner % 3);
      const long = Math.hypot(faces[f], faces[f + 1], faces[f + 2]);
      if (!(long > 0)) {
        wayOf[i] = -1;
        continue;
      }
      const x = faces[f] / long;
      const y = faces[f + 1] / long;
      const z = faces[f + 2] / long;
      let at = 0;
      while (at < kinds && ways[at * 3] * x + ways[at * 3 + 1] * y + ways[at * 3 + 2] * z < sameWay) at++;
      if (at === kinds) {
        ways[at * 3] = x;
        ways[at * 3 + 1] = y;
        ways[at * 3 + 2] = z;
        sums[at * 3] = sums[at * 3 + 1] = sums[at * 3 + 2] = 0;
        kinds++;
      }
      const weight = angleAt(positions, indices, corner, long);
      sums[at * 3] += faces[f] * weight;
      sums[at * 3 + 1] += faces[f + 1] * weight;
      sums[at * 3 + 2] += faces[f + 2] * weight;
      wayOf[i] = at;
    }
    const first = made;
    for (let w = 0; w < Math.max(1, kinds); w++) {
      let x = 0;
      let y = 0;
      let z = 0;
      for (let o = 0; o < kinds; o++) {
        if (o !== w && ways[w * 3] * ways[o * 3] + ways[w * 3 + 1] * ways[o * 3 + 1] + ways[w * 3 + 2] * ways[o * 3 + 2] < smooth) continue;
        x += sums[o * 3];
        y += sums[o * 3 + 1];
        z += sums[o * 3 + 2];
      }
      const long = Math.hypot(x, y, z);
      x = long > 0 ? x / long : 0;
      y = long > 0 ? y / long : 0;
      z = long > 0 ? z / long : 1;
      let at = first;
      while (at < made && normals[at * 3] * x + normals[at * 3 + 1] * y + normals[at * 3 + 2] * z < 0.99999) at++;
      if (at === made) {
        if (made === room) {
          room = Math.ceil(room * 1.6);
          const wider = new Float32Array(room * 3);
          wider.set(spots);
          spots = wider;
          const longer = new Float32Array(room * 3);
          longer.set(normals);
          normals = longer;
        }
        for (let axis = 0; axis < 3; axis++) spots[made * 3 + axis] = positions[v * 3 + axis];
        normals[made * 3] = x;
        normals[made * 3 + 1] = y;
        normals[made * 3 + 2] = z;
        made++;
      }
      given[w] = at;
    }
    for (let i = 0; i < count; i++) out[corners[start + i]] = wayOf[i] < 0 ? first : given[wayOf[i]];
  }
  return { positions: spots.slice(0, made * 3), normals: normals.slice(0, made * 3), indices: out };
}
