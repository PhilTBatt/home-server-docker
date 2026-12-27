// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = fileURLToPath(new URL("./", import.meta.url));
const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");
const wasmFiles = ["vision_wasm_module_internal.js", "vision_wasm_module_internal.wasm"];
const copy = `mkdir -p dist/hands-wasm && cp ${wasmFiles.map((file) => `node_modules/@mediapipe/tasks-vision/wasm/${file}`).join(" ")} dist/hands-wasm/`;

test("the hub pins the one hand-tracking package exactly, and the build copies only the WebAssembly pair the worker loads", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.devDependencies["@mediapipe/tasks-vision"], "1.4.0");
  const lock = JSON.parse(read("package-lock.json"));
  const locked = lock.packages["node_modules/@mediapipe/tasks-vision"];
  assert.deepEqual([locked.version, locked.license, locked.dev, locked.resolved], ["1.4.0", "Apache-2.0", true, "https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-1.4.0.tgz"]);
  assert.match(locked.integrity, /^sha512-/);
  assert.equal(locked.dependencies, undefined, "it brings nothing else with it");
  assert.equal(locked.hasInstallScript, undefined, "and runs nothing on install");
  assert.ok(pkg.scripts.build.includes(` --log-level=warning && ${copy} && cp node_modules/maplibre-gl/`), "after the bundle, since the build empties dist first");
  assert.ok(pkg.scripts.watch.includes(` dist/ && ${copy} && esbuild 'src/*.tsx' `), "and before the watch starts, which never ends");
  assert.equal(pkg.scripts.build.split("esbuild ").length, 2, "one esbuild call still builds everything");
  assert.doesNotMatch(pkg.scripts.build + pkg.scripts.watch, /vision_wasm_internal|vision_bundle|curl|wget|https?:/, "the other pair isn't shipped and nothing is downloaded");
  const core = read("src/hands-core.ts");
  assert.match(core, new RegExp(`export const wasmLoaderName = "${wasmFiles[0].replaceAll(".", "\\.")}";\nexport const wasmBinaryName = "${wasmFiles[1].replaceAll(".", "\\.")}";`));
  const sizes = wasmFiles.map((file) => statSync(new URL(`./node_modules/@mediapipe/tasks-vision/wasm/${file}`, import.meta.url)).size);
  assert.ok(sizes[0] > 100_000 && sizes[0] < 1_000_000 && sizes[1] > 10_000_000 && sizes[1] < 20_000_000, sizes.join(" "));
  const tracker = read("src/hands-tracker.tsx");
  assert.match(tracker, /export const workerFile = "hands-worker\.js";\nexport const wasmFolderName = "hands-wasm";\nexport const modelPath = "\.\.\/hands-model\/hand_landmarker\.task";/);
});

test("the worker is the hub's own built file, a module, never a blob, and everything it loads comes from beside it", () => {
  const tracker = read("src/hands-tracker.tsx");
  assert.match(tracker, /return \{ worker: new URL\(`\.\/\$\{workerFile\}`, import\.meta\.url\), wasmFolder: new URL\(`\.\/\$\{wasmFolderName\}`, import\.meta\.url\)\.href, modelFile: new URL\(modelPath, import\.meta\.url\)\.href \};/);
  assert.match(tracker, /worker = new Worker\(address, \{ type: "module" \}\);/);
  assert.equal(tracker.split("new Worker(").length, 2);
  const core = read("src/hands-core.ts");
  assert.match(core, /const fileset = \{ wasmLoaderPath: "", wasmBinaryPath: `\$\{options\.wasmFolder\}\/\$\{wasmBinaryName\}` \};/, "the library is handed its loader already loaded, so it never adds a script tag or calls importScripts");
  assert.match(core, /const loaded = \(await import\(loader\)\) as \{ default: unknown \};\n    scope\.ModuleFactory = loaded\.default;/);
  assert.match(core, /const make = async \(delegate: "GPU" \| "CPU", runningMode: "IMAGE" \| "VIDEO" = "IMAGE", numHands = 2\): Promise<HandLandmarker> => \{/);
  assert.match(core, /baseOptions: \{ modelAssetPath: options\.modelFile, delegate \}, runningMode, numHands \}/);
  assert.match(core, /for \(let count = 0; count < followSlots; count \+= 1\) \{\n    const one = await make\(delegate, "VIDEO", 1\)/, "a followed hand gets its own tracker that only looks again for the hand when it loses it, all made before the first frame");
  assert.equal(core.split("await make(").length, 4, "and no tracker is made later, while hands are being followed");
  assert.match(core, /const slot = job\.track !== null && job\.alone && job\.steady \? slotFor\(job\.track\) : null;/, "a follow tracker is used only for a hand on its own that was seen last frame; anything else goes to the finder");
  for (const name of ["src/hands-tracker.tsx", "src/hands-worker.tsx", "src/hands-core.ts"]) assert.doesNotMatch(read(name), /blob:|Blob\(|createObjectURL|data:\w|cdn|googleapis|jsdelivr|unpkg|storage\.google/i, name);
  assert.match(core, /if \(!softwareDrawn\(rendererName\(\)\)\) \{\n    let quick: HandLandmarker \| null = null;\n    try \{\n      quick = await make\("GPU"\);/, "the graphics chip is tried first, unless it's only pretend");
  assert.match(core, /    \} catch \{\n      hands = null;\n    \}\n    if \(hands === null\) quick\?\.close\(\);\n  \}/, "any trouble with the graphics chip falls back to the processor, and a half-made chip tracker is closed");
  assert.match(core, /const made = hands \?\? \(await make\("CPU"\)\);/, "and the processor is the fallback");
  const page = read("hands.js");
  assert.match(page, /const trackerFile = "\.\/dist\/hands-tracker\.js";/);
  assert.match(page, /const loaded = \/\*\* @type \{TrackerModule\} \*\/ \(await import\(trackerFile\)\);/, "the page fetches the tracker only once Start is pressed");
  assert.equal(page.split("await import(").length, 2);
});

test("the build puts the hand tracker in a chunk of its own that nothing loads up front, and only the hand page and the bench camera's worker can reach it", async () => {
  const entries = readdirSync(new URL("./src/", import.meta.url)).filter((name) => name.endsWith(".tsx")).map((name) => `src/${name}`);
  assert.ok(entries.includes("src/hands-tracker.tsx") && entries.includes("src/hands-worker.tsx"));
  const built = await build({ entryPoints: entries, bundle: true, splitting: true, format: "esm", target: "es2020", minify: true, legalComments: "none", chunkNames: "chunk-[hash]", outdir: "out", write: false, logLevel: "silent", absWorkingDir: here });
  assert.deepEqual(built.warnings, []);
  const files = built.outputFiles.map((file) => ({ name: file.path.slice(file.path.lastIndexOf("/") + 1), text: file.text }));
  const library = files.filter((file) => file.text.includes("hand_landmarker.HandLandmarkerGraph"));
  assert.equal(library.length, 1, "the library is in one file");
  assert.match(library[0].name, /^chunk-/);
  assert.ok(library[0].text.length > 100_000 && library[0].text.length < 250_000, `${library[0].text.length} bytes`);
  const statics = (/** @type {{ text: string }} */ file) => files.filter((one) => file.text.includes(`from"./${one.name}"`) || file.text.includes(`import"./${one.name}"`));
  const lazies = (/** @type {{ text: string }} */ file) => files.filter((one) => file.text.includes(`import("./${one.name}")`));
  for (const file of files) assert.ok(!statics(file).includes(library[0]), `${file.name} doesn't load the library up front`);
  /**
   * @param {{ name: string, text: string }} file
   * @param {Set<string>} [seen]
   * @returns {Set<string>}
   */
  const reach = (file, seen = new Set()) => {
    if (seen.has(file.name)) return seen;
    seen.add(file.name);
    for (const next of [...statics(file), ...lazies(file)]) reach(next, seen);
    return seen;
  };
  const worker = files.find((file) => file.name === "hands-worker.js");
  const tracker = files.find((file) => file.name === "hands-tracker.js");
  assert.ok(worker !== undefined && tracker !== undefined);
  assert.ok(reach(worker).has(library[0].name) && reach(tracker).has(library[0].name), "the worker and the on-page fallback can both get it");
  const upFront = (/** @type {{ name: string, text: string }} */ file) => [file, ...statics(file)].reduce((sum, one) => sum + one.text.length, 0);
  assert.ok(upFront(tracker) < 6_000, `the page's side of the tracker is ${upFront(tracker)} bytes`);
  assert.ok(upFront(worker) < 20_000, `the worker starts with ${upFront(worker)} bytes before the library`);
  const bench = files.find((file) => file.name === "benchcam-worker.js");
  assert.ok(bench !== undefined && reach(bench).has(library[0].name), "the bench camera's worker can get it, the first time a finger's asked about");
  assert.doesNotMatch(bench.text, /blob:|createObjectURL/);
  const others = files.filter((file) => !file.name.startsWith("chunk-") && !["hands-worker.js", "hands-tracker.js", "benchcam-worker.js"].includes(file.name));
  assert.ok(others.some((file) => file.name === "benchcam.js"), "and its page is one of the ones that can't");
  assert.ok(others.length > 25);
  for (const entry of others) {
    const reached = reach(entry);
    assert.ok(!reached.has(library[0].name), `${entry.name} can't reach the library at all`);
    for (const name of reached) assert.doesNotMatch(files.find((file) => file.name === name)?.text ?? "", /hands-worker|hands-wasm|hand_landmarker/, `${entry.name} -> ${name}`);
  }
  for (const name of ["app.js", "wall.js", "index.html", "wall.html", "wall-preact.js", "sw.js"].filter((name) => readdirSync(new URL("./", import.meta.url)).includes(name))) assert.doesNotMatch(read(name), /hands-tracker|hands-worker|hands-wasm|tasks-vision/, `${name} never names the tracker`);
  assert.doesNotMatch(tracker.text + worker.text, /blob:|createObjectURL/);
  assert.match(tracker.text, /new Worker\(\w+,\{type:"module"\}\)/);
});
