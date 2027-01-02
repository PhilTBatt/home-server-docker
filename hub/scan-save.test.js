// @ts-check
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { build } from "esbuild";

const here = new URL("./", import.meta.url);
/** @param {string} contents @param {string} folder @param {"browser" | "node"} platform */
async function bundled(contents, folder, platform) {
  const built = await build({ stdin: { contents, resolveDir: new URL(folder, here).pathname, loader: "ts" }, bundle: true, format: "esm", platform, write: false, logLevel: "silent", absWorkingDir: here.pathname, external: ["three", "three/*"] });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}
const S = await bundled('export * from "./save.ts"; export { meshOf } from "./ui/model-side.tsx";', "./src/scan/", "browser");
const A = await bundled('export { readThreeMf } from "./modellibrary/threemf.ts"; export { openZip } from "./workshop/zip.ts"; export { libraryFileMost, fileLabel, kindOf } from "./modellibrary/library.ts";', "../api/src/modules/", "node");

function made() {
  const positions = Float32Array.from([0, 0, 0, 20, 0, 0, 20, 10, 0, 0, 10, 0, 0, 0, 5.25, 20, 0, 5.25, 20, 10, 5.25, 0, 10, 5.25]);
  const faces = (/** @type {number[][]} */ quads) => quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]);
  const sides = faces([[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]);
  const top = faces([[4, 5, 6, 7]]);
  const under = faces([[0, 3, 2, 1]]);
  const parts = [{ name: "White & grey", colour: "#e9e6df", first: 0, count: sides.length }, { name: "Green", colour: "#1f7a46", first: sides.length, count: top.length }, { name: "White too", colour: "#e9e6df", first: sides.length + top.length, count: under.length }];
  return { positions, indices: Uint32Array.from([...sides, ...top, ...under]), parts, size: { wide: 20, deep: 10, high: 5.25 }, used: 30, of: 32 };
}
/** @param {Uint8Array} bytes */
async function asTheHubReads(bytes) {
  const folder = mkdtempSync(join(tmpdir(), "scan-"));
  try {
    const file = join(folder, "scan.3mf");
    writeFileSync(file, bytes);
    const zip = await A.openZip(file);
    try {
      return await A.readThreeMf(zip);
    } finally {
      await zip.close();
    }
  } finally {
    rmSync(folder, { recursive: true });
  }
}

test("the hub's own reader shows the coloured file in its colours, at its size, as one thing", async () => {
  const read = await asTheHubReads(S.colourFile(made(), 'My "board" <1> & more'));
  assert.equal(read.plates.length, 1);
  assert.equal(read.dropped, 0);
  assert.equal(read.project, true);
  const [plate] = read.plates;
  assert.deepEqual(plate.parts.map((/** @type {any} */ one) => [one.name, one.colour, one.count]), [["White & grey", "#e9e6df", 24], ["Green", "#1f7a46", 6], ["White too", "#e9e6df", 6]]);
  assert.deepEqual([plate.min, plate.max], [[0, 0, 0], [20, 10, 5.25]]);
  const flat = (/** @type {any} */ mesh) => [...mesh.indices].flatMap((/** @type {number} */ corner) => [...mesh.positions.slice(corner * 3, corner * 3 + 3)]);
  assert.deepEqual(flat(plate), flat(made()), "every triangle is where it was, the same way round");
});

test("a colour used twice is one filament, and any name is safe inside the file", () => {
  const text = new TextDecoder().decode(S.colourFile(made(), "x"));
  assert.match(text, /\{"filament_colour":\["#e9e6df","#1f7a46"\]\}/);
  assert.equal(text.split('<item objectid="901"/>').length, 2);
  const named = new TextDecoder().decode(S.colourFile(made(), 'My "board" <1> & more'));
  assert.match(named, /value="My &quot;board&quot; &lt;1&gt; &amp; more"/, "a slicer's stricter reader opens it too");
  assert.match(named, /value="White &amp; grey"/);
});

test("the file to print is one closed shape with every triangle in it", () => {
  const bytes = S.printFile(made(), "x");
  const view = new DataView(bytes.buffer);
  assert.deepEqual([bytes.length, view.getUint32(80, true)], [84 + 12 * 50, 12]);
  const edges = new Map();
  for (let t = 0; t < 12; t += 1) {
    const corner = (/** @type {number} */ n) => [0, 4, 8].map((by) => view.getFloat32(84 + t * 50 + 12 + n * 12 + by, true)).join(",");
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) edges.set(`${corner(a)}|${corner(b)}`, (edges.get(`${corner(a)}|${corner(b)}`) ?? 0) + 1);
  }
  for (const [edge, count] of edges) assert.deepEqual([count, edges.get(edge.split("|").reverse().join("|"))], [1, 1], edge);
});

test("its name becomes a file name the hub takes as it is", () => {
  assert.equal(S.fileName("Scan 1 Jan 16:20", "colour"), "Scan 1 Jan 16:20.3mf");
  assert.equal(S.fileName("Scan 1 Jan 16:20", "print"), "Scan 1 Jan 16:20.stl");
  assert.equal(S.fileName("  ../a\\b\n<c> ", "print"), ".. a b c.stl");
  assert.equal(S.fileName(" / ", "colour"), "Scan.3mf");
  for (const name of [S.fileName("Scan 1 Jan 16:20", "colour"), S.fileName("x".repeat(200), "print"), S.fileName("Café £5", "print"), S.fileName(`${"x".repeat(75)}\u{1f600}\u{1f600}`, "print")]) assert.equal(A.fileLabel(decodeURIComponent(encodeURIComponent(name)))?.slice(0, 74), name.slice(0, 74));
  assert.equal(A.fileLabel(S.fileName("x".repeat(200), "print")), S.fileName("x".repeat(200), "print"));
  assert.ok(S.fileName("x".repeat(200), "print").length <= 80);
});

/** @param {any} answer */
function hub(answer) {
  /** @type {any[]} */
  const asks = [];
  const send = async (/** @type {any[]} */ ...one) => {
    asks.push(one);
    if (answer === null) throw new TypeError("gone");
    return { ok: answer[0] < 400, status: answer[0], json: async () => { if (answer[1] === undefined) throw new SyntaxError("x"); return answer[1]; } };
  };
  return { asks, send };
}

test("saving sends just the model, in the shape the upload wants, and gives back its id", async () => {
  for (const [as, type] of [["colour", ".3mf"], ["print", ".stl"]]) {
    const { asks, send } = hub([201, { model: { id: "0a1b2c3d" } }]);
    assert.deepEqual(await S.saveScan(made(), "Scan 1 Jan 16:20", as, send), { ok: true, id: "0a1b2c3d" });
    assert.equal(asks.length, 1);
    const [path, init] = asks[0];
    assert.deepEqual([path, init.method, init.headers], ["/api/model-library/upload", "POST", { "Content-Type": "application/octet-stream", "File-Name": `Scan%201%20Jan%2016%3A20${type}` }]);
    assert.deepEqual(init.body, as === "colour" ? S.colourFile(made(), "Scan 1 Jan 16:20") : S.printFile(made(), "x"));
  }
});

test("each way it can't be saved says why, and only being logged out offers the login", async () => {
  const ask = async (/** @type {any} */ answer) => S.saveScan(made(), "x", "print", hub(answer).send);
  assert.deepEqual(await ask(null), { ok: false, words: S.cantReachWords, login: false });
  assert.deepEqual(await ask([401, {}]), { ok: false, words: S.loggedOutWords, login: true });
  assert.deepEqual(await ask([413, { error: "x" }]), { ok: false, words: S.tooBigWords, login: false });
  assert.deepEqual(await ask([423, { error: "x" }]), { ok: false, words: S.lockedWords, login: false });
  assert.deepEqual(await ask([409, { error: "The model library is full" }]), { ok: false, words: "The model library is full.", login: false });
  assert.deepEqual(await ask([500, undefined]), { ok: false, words: S.oddWords, login: false });
  assert.deepEqual(await ask([201, { model: {} }]), { ok: false, words: S.oddWords, login: false }, "an odd yes isn't taken for one");
});

test("one over the hub's limit is never sent", async () => {
  assert.equal(S.mostBytes, A.libraryFileMost);
  const big = { ...made(), indices: new Uint32Array(3 * Math.ceil(S.mostBytes / 50)) };
  const { asks, send } = hub([201, { model: { id: "0a1b2c3d" } }]);
  assert.deepEqual(await S.saveScan(big, "x", "print", send), { ok: false, words: S.tooBigWords, login: false });
  assert.equal(asks.length, 0);
});

test("the viewer is given the whole scan, its colours and the box it fits in", () => {
  const scan = made();
  const mesh = S.meshOf(scan);
  assert.deepEqual([mesh.header.min, mesh.header.max, mesh.header.triangles, mesh.header.vertices, mesh.header.parts], [[0, 0, 0], [20, 10, 5.25], 12, 8, scan.parts]);
  assert.equal(mesh.positions, scan.positions);
});
