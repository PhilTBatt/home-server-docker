// @ts-check
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const bed = 256;
const mostBytes = 1024 * 1024;
const mostHanging = 5;
const atOnce = 4;
const mixes = 6;
const shells = /** @type {Record<string, number>} */ ({ box: 2 });

/**
 * @typedef {{ name: string, value: number, min: number, max: number }} Size
 * @typedef {{ id: string, scad: string, sizes: readonly Size[] }} Part
 * @typedef {{ size: number[], low: number, shells: number, open: number, hanging: number, bytes: number }} Measured
 */

/**
 * @param {Buffer} stl
 * @returns {Measured}
 */
export function measure(stl) {
  const count = stl.length >= 84 ? stl.readUInt32LE(80) : 0;
  if (count === 0 || stl.length !== 84 + count * 50) throw new Error("not a binary STL");
  const least = [Infinity, Infinity, Infinity];
  const most = [-Infinity, -Infinity, -Infinity];
  /** @type {Map<string, number>} */
  const points = new Map();
  /** @type {Map<string, number>} */
  const edges = new Map();
  /** @type {number[]} */
  const parent = [];
  /** @type {(at: number) => number} */
  const root = (at) => {
    while (parent[at] !== at) at = parent[at] = parent[parent[at]];
    return at;
  };
  /** @type {{ ids: number[], corners: number[][] }[]} */
  const faces = [];
  for (let face = 0; face < count; face += 1) {
    const corners = [0, 1, 2].map((corner) => [0, 1, 2].map((axis) => stl.readFloatLE(84 + face * 50 + 12 + corner * 12 + axis * 4)));
    const ids = corners.map((corner) => {
      corner.forEach((value, axis) => {
        least[axis] = Math.min(least[axis], value);
        most[axis] = Math.max(most[axis], value);
      });
      const key = corner.map((value) => Math.round(value * 5000)).join(",");
      const known = points.get(key);
      if (known !== undefined) return known;
      points.set(key, points.size);
      parent.push(parent.length);
      return points.size - 1;
    });
    if (new Set(ids).size < 3) continue;
    faces.push({ ids, corners });
    ids.forEach((id, at) => {
      const next = ids[(at + 1) % 3];
      parent[root(id)] = root(next);
      edges.set(`${id}>${next}`, (edges.get(`${id}>${next}`) ?? 0) + 1);
    });
  }
  let open = 0;
  for (const [edge, times] of edges) if (times !== 1 || edges.get(edge.split(">").reverse().join(">")) !== 1) open += 1;
  let hanging = 0;
  for (const { corners: [a, b, c] } of faces) {
    const u = b.map((value, axis) => value - a[axis]);
    const v = c.map((value, axis) => value - a[axis]);
    const across = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const long = Math.hypot(...across);
    if (long > 0 && across[2] / long < -0.71 && Math.max(a[2], b[2], c[2]) > least[2] + 0.01) hanging += long / 2;
  }
  return { size: most.map((value, axis) => value - least[axis]), low: least[2], shells: new Set(faces.map((face) => root(face.ids[0]))).size, open, hanging, bytes: stl.length };
}

/**
 * @param {Part} part
 * @returns {{ name: string, values: Record<string, number> }[]}
 */
export function triesOf(part) {
  /** @type {(pick: (size: Size, at: number) => number) => Record<string, number>} */
  const all = (pick) => Object.fromEntries(part.sizes.map((size, at) => [size.name, pick(size, at)]));
  const tries = [{ name: "usual", values: all((size) => size.value) }, { name: "all smallest", values: all((size) => size.min) }, { name: "all biggest", values: all((size) => size.max) }];
  for (const one of part.sizes) for (const end of /** @type {const} */ (["min", "max"])) tries.push({ name: `${one.name} ${one[end]}`, values: all((size) => (size === one ? size[end] : size.value)) });
  let seed = [...part.id].reduce((sum, letter) => sum * 31 + letter.charCodeAt(0), 7) % 2147483647;
  for (let mix = 1; mix <= mixes; mix += 1) {
    const values = all((size) => ((seed = (seed * 48271) % 2147483647) % 2 === 0 ? size.min : size.max));
    tries.push({ name: `mix ${mix} ${JSON.stringify(values)}`, values });
  }
  return tries;
}

/**
 * @param {string} source
 * @param {string} out
 * @param {Record<string, number>} values
 * @returns {Promise<{ code: number | null, log: string, ms: number }>}
 */
function openscad(source, out, values) {
  return new Promise((done, fail) => {
    const began = performance.now();
    const child = spawn("openscad", ["--hardwarnings", "--export-format", "binstl", "-o", out, ...Object.entries(values).flatMap(([name, value]) => ["-D", `${name}=${value}`]), source], { stdio: ["ignore", "ignore", "pipe"], timeout: 60_000 });
    let log = "";
    child.stderr.on("data", (piece) => (log += piece));
    child.on("error", fail);
    child.on("close", (code) => done({ code, log, ms: performance.now() - began }));
  });
}

/**
 * @param {string} dist
 * @param {string[]} only
 * @returns {Promise<number>}
 */
async function main(dist, only) {
  const { knownParts } = /** @type {{ knownParts: readonly Part[] }} */ (await import(pathToFileURL(resolve(dist, "modules/design/known.js")).href));
  const parts = knownParts.filter((part) => only.length === 0 || only.includes(part.id));
  const folder = await mkdtemp(join(tmpdir(), "try-parts-"));
  /** @type {string[]} */
  const faults = [];
  const jobs = parts.flatMap((part) => triesOf(part).map((one, at) => ({ part, one, at })));
  const total = jobs.length;
  /** @type {Map<string, { usual: Measured | null, ms: number, hanging: number, wide: number }>} */
  const seen = new Map(parts.map((part) => [part.id, { usual: null, ms: 0, hanging: 0, wide: 0 }]));
  const work = async () => {
    for (let job = jobs.shift(); job !== undefined; job = jobs.shift()) {
      const { part, one, at } = job;
      const source = join(folder, `${part.id}-${at}.scad`);
      const out = join(folder, `${part.id}-${at}.stl`);
      await writeFile(source, part.scad);
      const { code, log, ms } = await openscad(source, out, one.values);
      /** @type {(what: string) => void} */
      const fault = (what) => void faults.push(`${part.id}, ${one.name}: ${what}`);
      if (code !== 0 || /WARNING|ERROR/.test(log)) {
        fault(`OpenSCAD said ${log.split("\n").filter((line) => /WARNING|ERROR/.test(line)).join(" ") || `exit ${code}`}`);
        continue;
      }
      const got = measure(await readFile(out));
      const wanted = shells[part.id] ?? 1;
      if (got.open > 0) fault(`${got.open} edges aren't shared by exactly two faces`);
      if (Math.abs(got.low) > 0.001) fault(`starts at ${got.low.toFixed(3)} mm, not on the bed`);
      if (got.shells !== wanted) fault(`${got.shells} separate pieces, not ${wanted}`);
      if (got.size.some((value) => value > bed)) fault(`${got.size.map((value) => value.toFixed(0)).join(" by ")} mm is bigger than the bed`);
      if (got.hanging > mostHanging) fault(`${got.hanging.toFixed(1)} mm2 hangs with nothing under it`);
      if (got.bytes > mostBytes) fault(`${got.bytes} bytes is a big file`);
      const row = seen.get(part.id);
      if (row === undefined) continue;
      if (at === 0) Object.assign(row, { usual: got, ms });
      row.hanging = Math.max(row.hanging, got.hanging);
      row.wide = Math.max(row.wide, ...got.size);
    }
  };
  try {
    await Promise.all(Array.from({ length: atOnce }, work));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
  for (const [id, row] of seen) if (row.usual !== null) console.log(`${id.padEnd(16)} ${row.usual.size.map((value) => value.toFixed(1)).join(" x ").padEnd(24)} ${(row.usual.bytes / 1024).toFixed(0).padStart(4)} KB ${(row.ms / 1000).toFixed(2)} s  most hanging ${row.hanging.toFixed(1)} mm2  longest at any size ${row.wide.toFixed(0)} mm`);
  for (const fault of faults) console.log(`fault: ${fault}`);
  console.log(`${parts.length} parts, ${total} renders, ${faults.length} faults`);
  return parts.length === 0 || faults.length > 0 ? 1 : 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv[2] === undefined) {
    console.error("node lab/try-parts.mjs <the API's compiled folder> [part ids]");
    process.exitCode = 1;
  } else process.exitCode = await main(process.argv[2], process.argv.slice(3));
}
