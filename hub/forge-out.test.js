// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { crc32 as zlibCrc } from "node:zlib";
import { bundled, manifold, part } from "./forge-rig.js";

const model = await bundled("./src/forge/model.ts");
const exp = await bundled("./src/forge/export.ts");
const out = await bundled("./src/forge/out.ts");
const panel = await bundled("./src/forge/ui/out-panel.tsx");
const { createEngine } = await bundled("./src/forge/engine.ts");
const wasm = await manifold();
const engine = createEngine(wasm);

/** @param {Uint8Array} zip */
function entries(zip) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  /** @type {{ name: string; data: Uint8Array }[]} */
  const found = [];
  for (let n = 0; n < count; n += 1) {
    assert.equal(view.getUint32(at, true), 0x02014b50);
    assert.equal(view.getUint16(at + 10, true), 0, "stored, not squeezed");
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = Buffer.from(zip.subarray(at + 46, at + 46 + nameLength)).toString("latin1");
    assert.equal(view.getUint32(local, true), 0x04034b50);
    const data = zip.subarray(local + 30 + view.getUint16(local + 26, true), local + 30 + view.getUint16(local + 26, true) + size);
    assert.equal(zlibCrc(data), crc, `${name}'s checksum`);
    found.push({ name, data });
    at += 46 + nameLength;
  }
  return found;
}

function lumpsOf(/** @type {any} */ design) {
  const read = model.readDesign(JSON.parse(JSON.stringify(design))).design;
  const built = engine.build(read);
  const lumps = built.parts.map((/** @type {any} */ one) => engine.lump(one, read.parts.find((/** @type {any} */ p) => p.id === one.id).name));
  built.free();
  return lumps;
}

const two = { ...model.emptyDesign(), parts: [part("box", { kind: "box", size: [20, 10, 5] }, [30, 0, 0]), part("peg", { kind: "cylinder", r: 4, h: 12 })] };

test("the checksum and the zip are right by Node's own reckoning", () => {
  assert.equal(exp.crc32(Buffer.from("123456789")), 0xcbf43926);
  const zip = exp.zipOf([{ name: "a.txt", data: Buffer.from("Example one") }, { name: "folder/b.txt", data: Buffer.from("Example two, longer") }]);
  assert.deepEqual(entries(zip).map((one) => [one.name, Buffer.from(one.data).toString()]), [["a.txt", "Example one"], ["folder/b.txt", "Example two, longer"]]);
});

test("an STL of a design has every triangle of every part, where the part sits on the bed, with normals pointing out", () => {
  const lumps = lumpsOf(two);
  const stl = exp.stlOf(lumps);
  const view = new DataView(stl.buffer);
  const count = view.getUint32(80, true);
  assert.equal(count, exp.trianglesIn(lumps));
  assert.equal(stl.length, 84 + count * 50);
  assert.equal(lumps[0].indices.length / 3, 12, "a box is twelve triangles");
  let minX = Infinity;
  let maxX = -Infinity;
  let volume = 0;
  for (let t = 0; t < 12; t += 1) {
    const at = 84 + t * 50;
    const n = [0, 4, 8].map((k) => view.getFloat32(at + k, true));
    const v = [0, 1, 2].map((corner) => [0, 4, 8].map((k) => view.getFloat32(at + 12 + corner * 12 + k, true)));
    assert.ok(Math.abs(Math.hypot(n[0], n[1], n[2]) - 1) < 1e-5);
    for (const corner of v) {
      minX = Math.min(minX, corner[0]);
      maxX = Math.max(maxX, corner[0]);
    }
    volume += (v[0][0] * (v[1][1] * v[2][2] - v[1][2] * v[2][1]) - v[0][1] * (v[1][0] * v[2][2] - v[1][2] * v[2][0]) + v[0][2] * (v[1][0] * v[2][1] - v[1][1] * v[2][0])) / 6;
  }
  assert.deepEqual([minX, maxX], [20, 40], "moved to where the part is");
  assert.ok(Math.abs(volume - 1000) < 0.01, `wound outwards, so its volume is ${volume}`);
});

test("a 3MF of a design is a real package: each part its own named object in millimetres, names made safe", () => {
  const lumps = lumpsOf(two);
  lumps[1].name = 'Peg <"&> one';
  const files = entries(exp.threeMfOf(lumps));
  assert.deepEqual(files.map((one) => one.name), ["[Content_Types].xml", "_rels/.rels", "3D/3dmodel.model"]);
  const xml = Buffer.from(files[2].data).toString("latin1");
  assert.match(xml, /<model unit="millimeter"[^>]* xmlns="http:\/\/schemas\.microsoft\.com\/3dmanufacturing\/core\/2015\/02">/);
  assert.deepEqual([...xml.matchAll(/<object id="(\d+)" type="model" name="([^"]*)">/g)].map((one) => [one[1], one[2]]), [["1", "Example box"], ["2", "Peg      one"]]);
  assert.equal((xml.match(/<item objectid=/g) ?? []).length, 2);
  assert.equal((xml.match(/<triangle /g) ?? []).length, exp.trianglesIn(lumps));
  assert.equal((xml.match(/<vertex /g) ?? []).length, lumps.reduce((/** @type {number} */ sum, /** @type {any} */ lump) => sum + lump.positions.length / 3, 0));
  assert.ok(!/[<>&"]\s*one/.test(xml.split("name=")[2] ?? ""));
  assert.match(Buffer.from(files[1].data).toString(), /Target="\/3D\/3dmodel\.model"/);
  assert.equal(exp.fileOf("stl", lumps).length, exp.stlOf(lumps).length);
});

test("the phone saves the file under the design's id, puts it on the print list with its model linked, and shows it on the workbench", async () => {
  /** @type {any[]} */
  const calls = [];
  /** @type {Record<string, { status: number; json: unknown } | null>} */
  const replies = {
    "POST /api/forge/designs/0a1b2c3d/library": { status: 201, json: { model: { id: "m1", title: "Example hook" }, kind: "3mf" } },
    "POST /api/print-list": { status: 201, json: { item: { id: "p1" }, items: [], again: false } },
    "PUT /api/print-list/p1/model": { status: 200, json: { item: {} } },
    "POST /api/bench/show": { status: 200, json: { shown: true, wall: "opened", say: "It's on the wall." } },
  };
  const hub = out.createOut(async (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ body, /** @type {string | undefined} */ type) => (calls.push([method, path, type ?? null, body instanceof Blob ? `blob ${body.size} ${body.type}` : body]), replies[`${method} ${path}`] ?? null));
  const kept = await hub.keep("0a1b2c3d", "3mf", new Uint8Array(120));
  assert.deepEqual(kept, { ok: true, value: { id: "m1", title: "Example hook" } });
  assert.deepEqual(await hub.toPrint(kept.value), { ok: true, value: { again: false } });
  assert.deepEqual(await hub.onWall(kept.value), { ok: true, value: "It's on the wall." });
  assert.deepEqual(calls, [
    ["POST", "/api/forge/designs/0a1b2c3d/library", "model/3mf", "blob 120 model/3mf"],
    ["POST", "/api/print-list", null, { text: "Example hook", note: "Designed in the Design studio" }],
    ["PUT", "/api/print-list/p1/model", null, { id: "m1", title: "Example hook" }],
    ["POST", "/api/bench/show", null, { what: "model", id: "m1" }],
  ]);
  replies["POST /api/forge/designs/0a1b2c3d/library"] = { status: 409, json: { error: "Example: your models are full" } };
  assert.deepEqual(await hub.keep("0a1b2c3d", "stl", new Uint8Array(134)), { ok: false, words: "Example: your models are full" });
  replies["PUT /api/print-list/p1/model"] = null;
  assert.match((await hub.toPrint(kept.value)).words, /on the print list, but the model couldn't be linked/);
  replies["POST /api/bench/show"] = { status: 409, json: { error: "Example: guests are here" } };
  assert.deepEqual(await hub.onWall(kept.value), { ok: false, words: "Example: guests are here" });
  assert.deepEqual([panel.outShown({ parts: [] }), panel.outShown({ parts: [1] })], [false, true]);
  replies["POST /api/bench/show"] = { status: 401, json: { error: "Unauthorized" } };
  assert.deepEqual(await hub.onWall(kept.value), { ok: false, words: "Log in on the hub's main page first, then come back." });
});

test("a hub that never answers can't leave a file being sent for ever: two minutes for the file, half a minute for the rest", async (t) => {
  const was = globalThis.fetch;
  t.after(() => void (globalThis.fetch = was));
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const signals = t.mock.method(AbortSignal, "timeout", (/** @type {number} */ ms) => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(), ms);
    return stop.signal;
  });
  globalThis.fetch = /** @type {any} */ ((/** @type {string} */ _path, /** @type {any} */ more) => new Promise((_done, refuse) => more.signal.addEventListener("abort", () => refuse(new Error("too slow")))));
  const hub = out.createOut();
  /** @type {any[]} */
  const said = [];
  void hub.keep("0a1b2c3d", "stl", new Uint8Array(134)).then((/** @type {any} */ done) => said.push(done));
  t.mock.timers.tick(119_000);
  await new Promise(setImmediate);
  assert.deepEqual(said, [], "a big one on a slow signal is left to go");
  t.mock.timers.tick(1_000);
  await new Promise(setImmediate);
  void hub.onWall({ id: "m1", title: "Example hook" }).then((/** @type {any} */ done) => said.push(done));
  t.mock.timers.tick(30_000);
  await new Promise(setImmediate);
  assert.deepEqual(said, Array(2).fill({ ok: false, words: "The hub didn't answer." }));
  assert.deepEqual(signals.mock.calls.map((one) => one.arguments[0]), [120_000, 30_000]);
});

test("a hub that takes the model and never answers isn't waited on for ever", async () => {
  /** @type {any[]} */
  const sent = [];
  const was = globalThis.fetch;
  globalThis.fetch = /** @type {any} */ (async (/** @type {string} */ path, /** @type {any} */ init) => (sent.push([path, init.signal instanceof AbortSignal]), Promise.reject(new Error("no answer"))));
  try {
    assert.deepEqual(await out.createOut().onWall({ id: "m1", title: "Example hook" }), { ok: false, words: "The hub didn't answer." });
  } finally {
    globalThis.fetch = was;
  }
  assert.deepEqual(sent, [["/api/bench/show", true]]);
});
