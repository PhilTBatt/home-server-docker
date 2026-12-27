// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import test from "node:test";
import { source } from "./forge-rig.js";

const pkg = JSON.parse(source("./package.json"));
const lock = JSON.parse(source("./package-lock.json"));
const copy = "cp node_modules/manifold-3d/manifold.js dist/forge-manifold.js && cp node_modules/manifold-3d/manifold.wasm dist/forge-manifold.wasm";

test("manifold-3d is pinned to one exact version from npm, with its licence and nothing it depends on", () => {
  assert.equal(pkg.devDependencies["manifold-3d"], "4.0.0");
  const locked = lock.packages["node_modules/manifold-3d"];
  assert.deepEqual([locked.version, locked.license, locked.dev, locked.resolved], ["4.0.0", "Apache-2.0", true, "https://registry.npmjs.org/manifold-3d/-/manifold-3d-4.0.0.tgz"]);
  assert.match(locked.integrity, /^sha512-/);
  assert.equal(locked.dependencies, undefined);
});

test("the build copies the engine's two files into dist after the bundle, under names of the studio's own", () => {
  assert.ok(pkg.scripts.postbuild.startsWith(`${copy} && `), "after the bundle, since the build empties dist first: npm runs postbuild after build by itself");
  assert.equal(pkg.scripts.prewatch, pkg.scripts.postbuild, "and before the watch starts, which never ends");
  assert.ok(!pkg.scripts.build.includes("manifold") && !pkg.scripts.watch.includes("manifold"), "the build and watch lines themselves are as they were");
  for (const file of ["manifold.js", "manifold.wasm"]) assert.ok(statSync(new URL(`./node_modules/manifold-3d/${file}`, import.meta.url)).size > 50_000, file);
  assert.ok(statSync(new URL("./node_modules/manifold-3d/manifold.wasm", import.meta.url)).size < 1_500_000, "the engine is well under 1.5 MB");
  const protocol = source("./src/forge/protocol.ts");
  assert.match(protocol, /export const workerFile = "dist\/forge-worker\.js";\nexport const engineFile = "forge-manifold\.js";\nexport const wasmFile = "forge-manifold\.wasm";/);
});

test("only the worker starts the engine, by its address, so no page's own file holds it or needs WebAssembly", () => {
  const worker = source("./src/forge-worker.tsx");
  assert.match(worker, /import\(from\)/);
  assert.match(worker, /new URL\(engineFile, scope\.location\.href\)/);
  assert.match(worker, /locateFile: \(\) => new URL\(wasmFile, scope\.location\.href\)\.href/);
  /** @param {string} dir @returns {string[]} */
  const files = (dir) => readdirSync(new URL(dir, import.meta.url), { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? files(`${dir}${one.name}/`) : [`${dir}${one.name}`]));
  for (const name of files("./src/").filter((one) => /\.tsx?$/.test(one))) {
    const text = readFileSync(new URL(name, import.meta.url), "utf8");
    assert.doesNotMatch(text, /from "manifold-3d|import\("manifold-3d|WebAssembly\./, `${name} must not pull the engine in`);
    if (name.startsWith("./src/forge/") && name !== "./src/forge/view3d.ts") assert.doesNotMatch(text, /from "three"/, `${name}: only view3d.ts imports three`);
  }
  assert.match(source("./src/forge/worker-client.ts"), /new Worker\(workerFile, \{ type: "module" \}\)/);
});
