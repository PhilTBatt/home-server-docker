import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const modules = join(repo, "api/dist/modules");
const load = (name) => import(pathToFileURL(join(modules, name)).href);
const { build } = createRequire(join(repo, "hub/package.json"))("esbuild");
const bundled = async (contents) => {
  const made = await build({ stdin: { contents, resolveDir: here, loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent" });
  return import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
};
const kit = await bundled(`export { makingFiles } from "./files-making.mjs"; export { partMade } from "./files-making-parts.mjs";`);
const day = 86_400_000;

async function filled(now = Date.now()) {
  const files = new Map();
  const began = performance.now();
  await kit.makingFiles({ now, load, put: (path, value) => void files.set(path, typeof value === "string" || value instanceof Uint8Array ? value : `${JSON.stringify(value)}\n`) });
  return { files, took: performance.now() - began };
}

const readers = [
  ["/data/circuits.json", "circuits/store.js", "readCircuitsFile", (read) => read.circuits.length],
  ["/data/bench-builds.json", "guides/builds.js", "readBuildsFile", (read) => read.length],
  ["/data/pc.json", "pc/store.js", "readPcFile", (read) => read.builds.length],
  ["/data/forge.json", "forge/store.js", "readForgeFile", (read) => read.designs.length],
  ["/data/robots.json", "robots/store.js", "readRobotsFile", (read) => read.robots.length],
  ["/data/gadget-studio.json", "gadgetstudio/store.js", "readGadgetsFile", (read) => read.gadgets.length],
  ["/data/gadget-robots.json", "gadgetstudio/store.js", "readGadgetsFile", (read) => read.gadgets.length],
  ["/data/explainer.json", "explainer/store.js", "readExplanationsFile", (read) => read.explanations.length],
  ["/data/models/library.json", "modellibrary/library.js", "readLibraryFile", (read) => read.length],
  ["/data/models/designs.json", "design/store.js", "readDesignsFile", (read) => read.size],
  ["/data/printer/prints.json", "printer/history.js", "readHistory", (read) => read.prints.length],
  ["/data/workshop-log.json", "workshoplog/log.js", "readLog", (read) => read.entries.length],
  ["/data/workshop-log-marks.json", "workshoplog/marks.js", "readMarks", (read) => Object.keys(read.sent).length],
  ["/data/print-list.json", "printlist/printlist.js", "readPrintListFile", (read) => (read.items ?? read).length],
  ["/data/filament.json", "filament/stock.js", "readStock", (read) => read.spools.length],
  ["/data/projects/making.json", "projects/making.js", "readMakings", (read) => read.length],
];

test("each of the workshop's files is what the hub's own reader takes", async () => {
  const { files } = await filled();
  for (const [path, module, name, count] of readers) {
    const read = (await load(module))[name](files.get(path));
    assert.ok(read !== null && read !== undefined, path);
    assert.ok(count(read) > 0, path);
  }
  const parsed = (path) => JSON.parse(files.get(path));
  assert.ok((await load("forge/ideas.js")).readTree(parsed("/data/forge-ideas.json")) !== null, "the ideas tree");
  assert.ok((await load("projects/next.js")).keptSteps(parsed("/data/projects/next.json")) !== null, "the projects' next steps");
  assert.ok((await load("maze/kept.js")).readBest(parsed("/data/maze.json")) !== null, "the marble maze's best time");
  const [pages, runs, drives] = await Promise.all([load("canvas/claude-pages.js"), load("robots/runs.js"), load("drive/log-store.js")]);
  const inside = (folder) => [...files.keys()].filter((path) => path.startsWith(folder));
  for (const path of inside("/data/canvas/pages/")) assert.ok(pages.readStored(files.get(path), path.split("/").at(-1)) !== null, path);
  for (const path of inside("/data/robots-runs/")) assert.ok(runs.readRecord(parsed(path)) !== null, path);
  assert.equal(inside("/data/drive-logs/").length, 4);
  for (const path of inside("/data/drive-logs/")) {
    const [head, body] = files.get(path).trim().split("\n").map((line) => JSON.parse(line));
    assert.ok(drives.readHead(head) !== null && drives.readBody(body) !== null, path);
    assert.ok(head.guessed.distanceMm > 800, `${path} went somewhere`);
    assert.ok(head.pretend);
  }
});

test("everything is dated before now, on any day, and the newest is never old", async () => {
  for (const now of [Date.now(), Date.parse("2031-02-28T00:04:00.000Z"), Date.parse("2029-06-30T23:58:00.000Z")]) {
    const { files } = await filled(now);
    const times = [...files].filter(([path]) => path.endsWith(".json")).flatMap(([path, text]) => [...text.matchAll(/"(\d{4}-\d\d-\d\dT[\d:.]+Z)"/g)].map((found) => [path, Date.parse(found[1])]));
    assert.ok(times.length > 100);
    for (const [path, at] of times) assert.ok(at <= now && at > now - 130 * day, `${path} says ${new Date(at).toISOString()}`);
  }
});

test("whatever links to something links to something that's there, by the same name", async () => {
  const { files } = await filled();
  const parsed = (path) => JSON.parse(files.get(path));
  const held = {
    circuit: parsed("/data/circuits.json").circuits,
    pc: parsed("/data/pc.json").builds,
    design: parsed("/data/forge.json").designs,
    robot: parsed("/data/robots.json").robots,
    model: parsed("/data/models/library.json").models.map((one) => ({ id: one.id, name: one.title })),
    print: parsed("/data/printer/prints.json").prints.map((one) => ({ id: one.id, name: one.title })),
    log: parsed("/data/workshop-log.json").entries.map((one) => ({ id: one.id, name: one.title })),
  };
  for (const link of parsed("/data/projects/making.json").projects.flatMap((one) => one.links)) assert.equal(held[link.kind].find((one) => one.id === link.id)?.name, link.name, `${link.kind} ${link.name}`);
  for (const one of parsed("/data/print-list.json").items) if (one.model !== null) assert.ok(held.model.some((model) => model.id === one.model.id && model.name === one.model.title), one.text);
  for (const one of parsed("/data/workshop-log.json").entries) if (one.print !== null) assert.ok(held.print.some((print) => print.id === one.print.id), one.title);
  for (const spool of parsed("/data/filament.json").spools) assert.ok(spool.gramsLeft > 0 && spool.uses.every((use) => held.print.some((print) => print.id === use.print)), spool.colour.name);
  for (const path of files.keys()) if (path.startsWith("/data/robots-runs/")) assert.ok(held.robot.some((one) => one.id === parsed(path).robot), path);
});

test("the models are whole solids: every edge is shared by two faces, the right way round", async () => {
  const { models } = await bundled(`export { models } from "./files-making-models.mjs";`);
  for (const one of models()) {
    const edges = new Map();
    const key = (point) => point.map((value) => Math.round(value * 1000) + 0).join(",");
    let inside = 0;
    for (const [a, b, c] of one.faces) {
      for (const [from, to] of [[a, b], [b, c], [c, a]]) if (key(from) !== key(to)) edges.set(`${key(from)}|${key(to)}`, (edges.get(`${key(from)}|${key(to)}`) ?? 0) + 1);
      inside += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    const open = [...edges].filter(([edge, count]) => edges.get(edge.split("|").reverse().join("|")) !== count);
    assert.equal(open.length, 0, `${one.title} has ${open.length} open edges`);
    assert.ok(inside > 1000, `${one.title} holds ${Math.round(inside)} cubic mm`);
  }
});

test("one PC passes its checks and starts, and the other is missing exactly one lead", async () => {
  const pc = await bundled(`export { checkBuild } from "../../hub/src/pc/check.ts";
export * as boot from "../../hub/src/pc/boot.ts";
export { starters } from "../../hub/src/pc/starters.ts";`);
  const { files } = await filled();
  const [good, bad] = JSON.parse(files.get("/data/pc.json")).builds;
  assert.deepEqual(pc.checkBuild(good.build).filter((one) => one.result === "no"), []);
  assert.ok(pc.boot.bootRun(good.build).through, pc.boot.bootRun(good.build).summary);
  assert.equal(pc.boot.bootRun(bad.build).through, false);
  const starter = pc.starters.find((one) => one.id === "graphics").build;
  assert.equal(bad.build.plugs.length, starter.plugs.length - 1);
});

test("the recorded drives are what the pretend robot still does", async () => {
  const { drivesFile, pretendDrives } = await import("./files-making-drives.mjs");
  assert.deepEqual(JSON.parse(readFileSync(drivesFile, "utf8")), JSON.parse(JSON.stringify(await pretendDrives())), "run node lab/demo/files-making-drives.mjs");
});

test("it all takes little time", async () => {
  await filled();
  const { took } = await filled();
  assert.ok(took < 800, `it took ${Math.round(took)} ms`);
});

test("every part the hub knows by heart comes back in its own shape, and a size it can't make says so", async () => {
  const { draftOf, knownParts } = await load("design/known.js");
  const { stlTriangles } = await load("modellibrary/mesh.js");
  const seen = new Set();
  for (const part of knownParts) {
    const draft = draftOf(part);
    const params = Object.fromEntries(draft.params.map((one) => [one.name, one.value]));
    const made = kit.partMade(JSON.stringify({ scad: draft.scad, params }));
    assert.equal(made.status, 200, `${part.id} needs baking: node lab/demo/files-making-parts-bake.mjs`);
    assert.ok(stlTriangles(Buffer.from(made.bytes.subarray(0, 84)), made.bytes.length) > 20, part.id);
    seen.add(Buffer.from(made.bytes).toString("base64"));
    const wider = kit.partMade({ scad: draft.scad, params: { ...params, [draft.params[0].name]: draft.params[0].value + draft.params[0].step } });
    assert.equal(wider.status, 422);
    assert.match(wider.body.log, /sizes they start with/);
  }
  assert.equal(seen.size, knownParts.length);
  assert.equal(kit.partMade({ scad: "cube(3);", params: {} }).status, 422);
});
