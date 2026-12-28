// @ts-check
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");
const core = ["model", "parts", "brain", "goals", "evolve", "rng", "shape", "challenges", "strength", "gait", "rooms"];
const evolver = existsSync(new URL("../robots/src/main.ts", import.meta.url));

test("the API's copies of the robot's rules are the hub's, byte for byte", () => {
  for (const name of core) assert.equal(read(`../api/src/modules/robots/${name}.ts`), read(`./src/robots/${name}.ts`), `${name}.ts: change the hub's and cp it over`);
});

test("what a stick may do is one file in two places, so the hub, the phone and the wall can't disagree about it", () => {
  assert.equal(read("../api/src/modules/robots/controls.ts"), read("./src/robots/controls.ts"), "controls.ts: change the hub's and cp it over");
  for (const [, from] of read("./src/robots/controls.ts").matchAll(/from "([^"]+)"/g)) assert.ok(core.some((one) => from === `./${one}.js`), from);
});

test("the evolver's copies of the rules and the physics are the hub's, byte for byte", { skip: !evolver }, () => {
  for (const name of core) assert.equal(read(`../robots/src/robots/${name}.ts`), read(`./src/robots/${name}.ts`), `${name}.ts: change the hub's and cp it over`);
  assert.equal(read("../robots/src/physics/world.ts"), read("./src/physics/world.ts"), "world.ts");
  assert.equal(read("../robots/src/physics/rolling.ts"), read("./src/physics/rolling.ts"), "rolling.ts");
  assert.deepEqual(readdirSync(new URL("../robots/src/robots/", import.meta.url)).sort(), core.map((name) => `${name}.ts`).sort(), "nothing else is copied");
});

test("the rules import nothing but each other, and no comment is in them", () => {
  for (const name of core) {
    const text = read(`./src/robots/${name}.ts`);
    for (const [, from] of text.matchAll(/from "([^"]+)"/g)) assert.ok(core.some((one) => from === `./${one}.js`), `${name}.ts imports ${from}`);
    assert.doesNotMatch(text, /document\.|window\.|process\.|require\(|"node:/, name);
    assert.doesNotMatch(text, /^\s*\/\/|\/\*/m, name);
  }
});

test("Rapier is pinned to one exact version and imported only by the physics folder", () => {
  const pack = JSON.parse(read("./package.json"));
  assert.equal(pack.devDependencies["@dimforge/rapier3d-compat"], "0.21.0");
  const lock = JSON.parse(read("./package-lock.json"));
  assert.equal(lock.packages["node_modules/@dimforge/rapier3d-compat"].version, "0.21.0");
  assert.equal(lock.packages["node_modules/@dimforge/rapier3d-compat"].license, "Apache-2.0");
  /** @param {URL} folder @returns {string[]} */
  const walk = (folder) => readdirSync(folder, { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? walk(new URL(`${one.name}/`, folder)) : /\.tsx?$/.test(one.name) ? [new URL(one.name, folder).pathname] : []));
  const users = walk(new URL("./src/", import.meta.url)).filter((file) => /from "@dimforge|import\("@dimforge/.test(readFileSync(file, "utf8")));
  assert.deepEqual(users.map((file) => file.slice(file.indexOf("/src/"))), ["/src/physics/world.ts"]);
  assert.equal(read("./src/physics/world.ts").includes(`export const version = "${pack.devDependencies["@dimforge/rapier3d-compat"]}";`), true);
  if (evolver) {
    const theirs = JSON.parse(read("../robots/package.json"));
    assert.deepEqual([theirs.dependencies, theirs.devDependencies.esbuild], [{ "@dimforge/rapier3d-compat": "0.21.0" }, pack.devDependencies.esbuild]);
  }
});
