import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { refusedStatement as apiRefuses } from "./scad.js";

type Rendered = { status: number; stl?: Buffer; body?: { error: string; log: string } };
type Designer = { server: Server; render(asked: unknown, gone: AbortSignal): Promise<Rendered>; flags(): string[] };
type Lib = {
  createDesigner(options: { command: string[]; scratch: string; renderMs?: number; outputBytes?: number; waiting?: number; triangles?: number }): Designer;
  paramArgs(params: unknown): string[] | null;
  paramValue(value: unknown): string | null;
  refusedStatement(source: string): string | null;
  cleanLog(text: string, folder: string): string;
  binaryFromAscii(text: string, most: number): Buffer | null;
  isBinaryStl(bytes: Buffer): boolean;
  limits: { sourceBytes: number; bodyBytes: number; params: number };
  tryFlags: string[];
  refusedWords: string;
};

const here = dirname(fileURLToPath(import.meta.url));
const lib = (await import(pathToFileURL(join(here, "..", "..", "..", "..", "openscad", "server.mjs")).href)) as Lib;

const pretend = `
const { writeFileSync, readFileSync, appendFileSync } = require("node:fs");
const { spawn } = require("node:child_process");
const { join, dirname } = require("node:path");
const args = process.argv.slice(2);
const out = args[args.indexOf("-o") + 1];
const source = readFileSync(args[args.length - 1], "utf8");
const seen = process.env.HOME === dirname(out) ? "home-is-scratch" : "home-leaked";
appendFileSync(join(__dirname, "calls.log"), JSON.stringify({ args: args.map((one) => one.split(dirname(out)).join("<dir>")), env: Object.keys(process.env).sort(), seen, cwd: process.cwd() === dirname(out) }) + "\\n");
const one = () => { const b = Buffer.alloc(134); b.writeUInt32LE(1, 80); b.writeFloatLE(1, 84 + 12 + 12); b.writeFloatLE(1, 84 + 12 + 28); return b; };
if (source.includes("// old") && (args.includes("--export-format") || args.includes("--hardwarnings"))) { process.stderr.write("Unrecognised option '" + (args.includes("--hardwarnings") ? "--hardwarnings" : "--export-format") + "'\\n"); process.exit(1); }
if (source.includes("// slow")) { const child = spawn("sleep", ["600"], { stdio: "ignore" }); writeFileSync(join(__dirname, "grandchild.pid"), String(child.pid)); setInterval(() => {}, 1000); }
else if (source.includes("// fail")) { process.stderr.write("Fontconfig warning: no fonts\\nERROR: Parser error in file " + args[args.length - 1] + ", line 3: syntax error\\n\\u001b[31mCan't parse file\\n"); process.exit(1); }
else if (source.includes("// empty")) { process.stderr.write("Current top level object is empty.\\n"); process.exit(1); }
else if (source.includes("// big")) { writeFileSync(out, Buffer.alloc(300000)); }
else if (source.includes("// ascii")) { writeFileSync(out, "solid OpenSCAD_Model\\n facet normal 0 0 1\\n  outer loop\\n   vertex 0 0 0\\n   vertex 10 0 0\\n   vertex 0 10 0\\n  endloop\\n endfacet\\nendsolid OpenSCAD_Model\\n"); }
else if (source.includes("// junk")) { writeFileSync(out, "not a model at all"); }
else if (source.includes("// loud")) { process.stderr.write("x".repeat(500000)); writeFileSync(out, one()); }
else writeFileSync(out, one());
`;

const realTimeout = setTimeout;
async function until(there: () => Promise<boolean>, what: string): Promise<void> {
  const end = performance.now() + 120_000;
  while (!(await there())) {
    assert.ok(performance.now() < end, `${what} never happened`);
    await new Promise((resolve) => realTimeout(resolve, 10));
  }
}

async function kit(options: { renderMs?: number; outputBytes?: number; waiting?: number; triangles?: number } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "designer-"));
  const scratch = join(dir, "scratch");
  const { mkdir } = await import("node:fs/promises");
  await mkdir(scratch);
  await writeFile(join(dir, "openscad.cjs"), pretend);
  const designer = lib.createDesigner({ command: [process.execPath, join(dir, "openscad.cjs")], scratch, ...options });
  const calls = async () => (await readFile(join(dir, "calls.log"), "utf8").catch(() => "")).split("\n").filter((line) => line !== "").map((line) => JSON.parse(line) as { args: string[]; env: string[]; seen: string; cwd: boolean });
  const began = () => until(async () => (await calls()).length > 0, "the first render starting");
  const closing = new AbortController();
  const going: Promise<Rendered>[] = [];
  const render = (asked: unknown, gone = new AbortController().signal) => {
    const rendering = designer.render(asked, AbortSignal.any([gone, closing.signal]));
    going.push(rendering);
    return rendering;
  };
  const close = async () => {
    closing.abort();
    await Promise.allSettled(going);
    await rm(dir, { recursive: true, force: true });
  };
  return { dir, scratch, designer, calls, began, render, close };
}

async function alive(pid: number): Promise<boolean> {
  const stat = await readFile(`/proc/${pid}/stat`, "utf8").catch(() => null);
  if (stat === null) return false;
  return stat.slice(stat.lastIndexOf(")") + 2, stat.lastIndexOf(")") + 3) !== "Z";
}

test("a model is made as a binary STL, with OpenSCAD given a list of arguments and nothing of the container's own", async () => {
  const k = await kit();
  try {
    const made = await k.render({ scad: "width = 30;\ncube(width);", params: { width: 35.5, thick: true, label: "Hall hook" } });
    assert.equal(made.status, 200);
    assert.ok(made.stl !== undefined && lib.isBinaryStl(made.stl));
    const [call] = await k.calls();
    assert.deepEqual(call.args, ["-o", "<dir>/out.stl", "--hardwarnings", "--export-format", "binstl", "-D", "width=35.5", "-D", "thick=true", "-D", 'label="Hall hook"', "<dir>/model.scad"]);
    assert.deepEqual(call.env, ["HOME", "LANG", "OPENSCADPATH", "PATH", "XDG_CACHE_HOME", "XDG_CONFIG_HOME"]);
    assert.equal(call.seen, "home-is-scratch");
    assert.equal(call.cwd, true);
    assert.deepEqual(await readdir(k.scratch), [], "the render's folder is removed afterwards");
  } finally {
    await k.close();
  }
});

test("sizes are data: a name or a value that could carry code never reaches the command line", async () => {
  const k = await kit();
  try {
    const bad: unknown[] = [
      { "width;cube(99)": 1 },
      { "$fn": 400 },
      { Width: 1 },
      { "a b": 1 },
      { "-o": 1 },
      { ["x".repeat(33)]: 1 },
      { width: "1; import(\"/etc/passwd\")" },
      { width: '"' },
      { width: "a\\b" },
      { width: "a\nb" },
      { width: "$(id)" },
      { width: "`id`" },
      { width: "x".repeat(41) },
      { width: Number.NaN },
      { width: Number.POSITIVE_INFINITY },
      { width: 1e12 },
      { width: null },
      { width: [1] },
      { width: { a: 1 } },
      [1, 2],
      "width=1",
      null,
      Object.fromEntries(Array.from({ length: 41 }, (_, index) => [`p${index}`, 1])),
    ];
    for (const params of bad) {
      const made = await k.render({ scad: "cube(1);", params });
      assert.equal(made.status, 400, JSON.stringify(params));
      assert.equal(made.body?.error, "bad request");
    }
    assert.deepEqual(await k.calls(), [], "OpenSCAD was never started for any of them");
    assert.equal(lib.paramValue(1e-7), "0");
    assert.equal(lib.paramValue(-12.3456789), "-12.345679");
    assert.equal(lib.paramValue(false), "false");
    assert.equal(lib.paramValue("M3 x 0.5"), '"M3 x 0.5"');
    assert.deepEqual(lib.paramArgs({}), []);
  } finally {
    await k.close();
  }
});

const refused = ["include <MCAD/gears.scad>", "use <../../etc/x.scad>", "include<a.scad>", "use\n<a.scad>", 'import("/etc/passwd");', 'translate([1,2,3]) import ("a.stl");', 'surface(file = "/proc/self/environ");', "x = 1; surface\t(file=\"a.png\");", "// import(\"a.stl\")", 'import/**/("/etc/passwd");', 'import // x\n("/etc/passwd");', 'surface /*a*/ (file="x");', "include /* a */ <a.scad>", 'use// a\n<a.scad>', 's = "/*"; import/**/("a.stl"); t = "*/";', 's = "\\"/*"; import/* */("a.stl");', 'echo(dxf_dim(file="a.dxf", name="x"));', 'echo(dxf_cross (file="a.dxf"));', 'linear_extrude(file = "a.dxf", height = 2);', 'rotate_extrude(file="a.dxf");', 'linear_extrude(height = 2, file/**/= "a.dxf");'];
const fine = ["cube(1);", "reuse = 3; cube(reuse);", "house = 2; cube(house < 5 ? 1 : 2);", "important = 1; cube(important);", "module resurface() { cube(1); } resurface();", "my_import = 2; cube(my_import);", "profile = 4; cube(profile);", 'text("a // b /* c");', "/* a note */ cube(1); // done", "cube(1); /* imports nothing */"];

test("the three copies of the statement filter agree: the API's, the container's and Jarvis's, on every case and on thousands of made-up mixtures", async () => {
  const source = await readFile(join(here, "..", "..", "..", "..", "jarvis", "src", "model-design.ts"), "utf8");
  const copy = /^function withoutComments\([^]*?^}\n\nfunction refusedStatement\([^]*?^}\n/m.exec(source)?.[0] ?? "";
  const jarvisRefuses = new Function(`${stripTypeScriptTypes(copy)}\nreturn refusedStatement;`)() as (scad: string) => boolean;
  const verdicts = (scad: string) => [apiRefuses(scad) !== null, lib.refusedStatement(scad) !== null, jarvisRefuses(scad)];
  for (const scad of refused) assert.deepEqual(verdicts(scad), [true, true, true], scad);
  for (const scad of fine) assert.deepEqual(verdicts(scad), [false, false, false], scad);
  const pieces = ["include", "use", "import", "surface", "dxf_dim", "dxf_cross", "file", "text", "x", "_", "$", " ", "\n", "/*", "*/", "//", '"', "\\", "(", ")", "<", ">", "=", ";", "a.stl"];
  let seed = 7;
  const next = () => (seed = (seed * 48271) % 2147483647);
  let hits = 0;
  for (let round = 0; round < 20_000; round++) {
    const scad = Array.from({ length: 2 + (next() % 9) }, () => pieces[next() % pieces.length]).join("");
    const [api, container, jarvis] = verdicts(scad);
    if (api) hits += 1;
    if (api !== container || api !== jarvis) assert.fail(`they disagree on ${JSON.stringify(scad)}: ${[api, container, jarvis].join(", ")}`);
  }
  assert.ok(hits > 200 && hits < 19_800, `${hits} of the mixtures were refused`);
});

test("statements that read other files are refused before OpenSCAD starts, and the API refuses the same ones", async () => {
  const k = await kit();
  try {
    for (const scad of refused) {
      const made = await k.render({ scad, params: {} });
      assert.equal(made.status, 400, scad);
      assert.deepEqual(made.body, { error: "refused", log: lib.refusedWords });
      assert.notEqual(apiRefuses(scad), null, scad);
    }
    assert.deepEqual(await k.calls(), []);
    for (const scad of fine) {
      assert.equal(lib.refusedStatement(scad), null, scad);
      assert.equal(apiRefuses(scad), null, scad);
      assert.equal((await k.render({ scad, params: {} })).status, 200, scad);
    }
  } finally {
    await k.close();
  }
});

test("the request's shape and size are checked", async () => {
  const k = await kit();
  try {
    for (const asked of [null, [], "cube(1);", { scad: "cube(1);" }, { scad: "cube(1);", params: {}, more: 1 }, { scad: 5, params: {} }, { scad: "  ", params: {} }, { scad: "cube(1);\0", params: {} }, { scad: "x".repeat(lib.limits.sourceBytes + 1), params: {} }]) assert.equal((await k.render(asked)).status, 400, JSON.stringify(asked).slice(0, 60));
    assert.deepEqual(await k.calls(), []);
  } finally {
    await k.close();
  }
});

test("a render past its time limit is killed with everything it started, and its folder removed", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const k = await kit({ renderMs: 400 });
  try {
    const rendering = k.render({ scad: "// slow\ncube(1);", params: {} });
    const written = () => readFile(join(k.dir, "grandchild.pid"), "utf8").catch(() => "");
    await until(async () => (await written()) !== "", "the render starting a process of its own");
    const pid = Number(await written());
    t.mock.timers.tick(399);
    assert.equal(await alive(pid), true, "it runs until then");
    t.mock.timers.tick(1);
    let over = false;
    void rendering.then(() => (over = true));
    await until(async () => over, "the render being stopped");
    const made = await rendering;
    assert.equal(made.status, 422);
    assert.equal(made.body?.error, "too slow");
    await until(async () => !(await alive(pid)), "the end of the process it started");
    assert.equal(await alive(pid), false, "the process it started is gone too");
    assert.equal(await alive(process.pid), true);
    assert.deepEqual(await readdir(k.scratch), []);
    assert.equal((await k.render({ scad: "cube(1);", params: {} })).status, 200, "and the next render still works");
  } finally {
    await k.close();
  }
});

test("a caller that goes away stops its render", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const k = await kit({ renderMs: 20_000 });
  try {
    const gone = new AbortController();
    const rendering = k.render({ scad: "// slow\ncube(1);", params: {} }, gone.signal);
    await k.began();
    gone.abort();
    assert.equal((await rendering).status, 499);
    assert.deepEqual(await readdir(k.scratch), []);
  } finally {
    await k.close();
  }
});

test("a model over the size cap or the triangle cap isn't returned", async () => {
  const k = await kit({ outputBytes: 100_000 });
  try {
    const made = await k.render({ scad: "// big\ncube(1);", params: {} });
    assert.equal(made.status, 422);
    assert.equal(made.body?.error, "too big");
    assert.equal(made.stl, undefined);
  } finally {
    await k.close();
  }
  const few = await kit({ triangles: 0 });
  try {
    assert.equal((await few.render({ scad: "cube(1);", params: {} })).body?.error, "too big");
    assert.equal((await few.render({ scad: "// ascii\ncube(1);", params: {} })).body?.error, "render failed");
  } finally {
    await few.close();
  }
});

test("OpenSCAD's failure text comes back cleaned: no folder names, no control characters, no noise, capped", async () => {
  const k = await kit();
  try {
    const made = await k.render({ scad: "// fail\ncube(1;", params: {} });
    assert.equal(made.status, 422);
    assert.deepEqual(made.body, { error: "render failed", log: "ERROR: Parser error in file /model.scad, line 3: syntax error\n[31mCan't parse file" });
    assert.equal((await k.render({ scad: "// empty\n", params: {} })).body?.log, "Current top level object is empty.");
    assert.equal((await k.render({ scad: "// junk\ncube(1);", params: {} })).body?.error, "render failed");
    assert.equal((await k.render({ scad: "// loud\ncube(1);", params: {} })).status, 200, "a flood on stderr is cut off, not kept");
    assert.ok(lib.cleanLog(`${"ERROR: x ".repeat(2000)}`, "/scratch").length <= 2000);
  } finally {
    await k.close();
  }
});

test("an ASCII STL is turned into a binary one, with its facing worked out", async () => {
  const k = await kit();
  try {
    const made = await k.render({ scad: "// ascii\ncube(1);", params: {} });
    assert.equal(made.status, 200);
    const stl = made.stl as Buffer;
    assert.equal(lib.isBinaryStl(stl), true);
    assert.equal(stl.readUInt32LE(80), 1);
    assert.deepEqual([stl.readFloatLE(84), stl.readFloatLE(88), stl.readFloatLE(92)], [0, 0, 1]);
    assert.equal(stl.readFloatLE(84 + 12 + 12), 10);
    assert.equal(lib.binaryFromAscii("solid x\nvertex 1 2 3\nvertex 1 2\nendsolid", 10), null);
    assert.equal(lib.binaryFromAscii("solid x\nvertex a b c\nvertex 1 2 3\nvertex 1 2 3\n", 10), null);
  } finally {
    await k.close();
  }
});

test("an OpenSCAD that doesn't know a flag is asked again without it, and it isn't offered again", async () => {
  const k = await kit();
  try {
    assert.deepEqual(k.designer.flags(), lib.tryFlags);
    const made = await k.render({ scad: "// old\ncube(1);", params: { a: 1 } });
    assert.equal(made.status, 200);
    assert.deepEqual(k.designer.flags(), []);
    const calls = await k.calls();
    assert.equal(calls.length, 3);
    assert.deepEqual(calls[2].args, ["-o", "<dir>/out.stl", "-D", "a=1", "<dir>/model.scad"]);
    await k.render({ scad: "cube(2);", params: {} });
    assert.equal((await k.calls()).length, 4);
  } finally {
    await k.close();
  }
});

test("one render at a time: one more waits its turn, and any past that is told it's busy", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const k = await kit({ renderMs: 1500 });
  try {
    const first = k.render({ scad: "// slow\ncube(1);", params: {} });
    await k.began();
    const second = k.render({ scad: "cube(2);", params: {} });
    const third = await k.render({ scad: "cube(3);", params: {} });
    assert.equal(third.status, 429);
    assert.equal(third.body?.error, "busy");
    assert.equal((await k.calls()).length, 1, "the waiting one hasn't started");
    assert.equal((await readdir(k.scratch)).length, 1, "and has no folder of its own yet");
    t.mock.timers.tick(1500);
    assert.equal((await first).body?.error, "too slow");
    assert.equal((await second).status, 200);
    assert.equal((await k.calls()).length, 2);
  } finally {
    await k.close();
  }
  const moved = await kit({ renderMs: 1500 });
  try {
    const first = moved.render({ scad: "// slow\ncube(1);", params: {} });
    await moved.began();
    const left = new AbortController();
    const second = moved.render({ scad: "cube(2);", params: {} }, left.signal);
    left.abort();
    assert.equal((await second).status, 499, "a caller that leaves while waiting is let go at once");
    const third = moved.render({ scad: "cube(3);", params: {} });
    t.mock.timers.tick(1500);
    assert.equal((await first).body?.error, "too slow");
    assert.equal((await third).status, 200, "and its place goes to the next one instead of a busy answer");
    assert.equal((await moved.calls()).length, 2, "the one that left never started");
  } finally {
    await moved.close();
  }
  const none = await kit({ renderMs: 800, waiting: 0 });
  try {
    const first = none.render({ scad: "// slow\ncube(1);", params: {} });
    await none.began();
    assert.equal((await none.render({ scad: "cube(2);", params: {} })).status, 429);
    t.mock.timers.tick(800);
    assert.equal((await first).body?.error, "too slow");
  } finally {
    await none.close();
  }
});

test("over HTTP: health, a render, and what isn't a render", async () => {
  const k = await kit();
  await new Promise<void>((resolve) => k.designer.server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(k.designer.server.address() as AddressInfo).port}`;
  const json = { "content-type": "application/json" };
  try {
    const health = await fetch(`${base}/health`);
    assert.deepEqual([health.status, await health.json()], [200, { ok: true }]);
    const made = await fetch(`${base}/render`, { method: "POST", headers: json, body: JSON.stringify({ scad: "cube(1);", params: { a: 2 } }) });
    assert.equal(made.status, 200);
    assert.equal(made.headers.get("content-type"), "application/octet-stream");
    assert.equal(lib.isBinaryStl(Buffer.from(await made.arrayBuffer())), true);
    const refused = await fetch(`${base}/render`, { method: "POST", headers: json, body: JSON.stringify({ scad: "include <a.scad>", params: {} }) });
    assert.deepEqual([refused.status, await refused.json()], [400, { error: "refused", log: lib.refusedWords }]);
    assert.equal((await fetch(`${base}/render`, { method: "POST", headers: json, body: "{" })).status, 400);
    assert.equal((await fetch(`${base}/render`, { method: "POST", headers: { "content-type": "text/plain" }, body: "cube(1);" })).status, 415);
    assert.equal((await fetch(`${base}/render`, { method: "POST", headers: json, body: JSON.stringify({ scad: "x".repeat(lib.limits.bodyBytes), params: {} }) })).status, 413);
    assert.equal((await fetch(`${base}/render`)).status, 404);
    assert.equal((await fetch(`${base}/../etc/passwd`)).status, 404);
    assert.equal((await fetch(`${base}/health`, { method: "POST" })).status, 404);
  } finally {
    await new Promise((resolve) => k.designer.server.close(resolve));
    await k.close();
  }
});
