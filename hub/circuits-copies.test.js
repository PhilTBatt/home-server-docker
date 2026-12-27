// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const copied = ["model", "solver", "starters", "board-files", "words", "owned", "geometry", "ratings"];

test("every starter can be built by its name: a board by the walk-through's own words, any other by Jarvis's list of them", () => {
  const read = (/** @type {string} */ path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const names = ["starters", "gadget-starters"].flatMap((file) => [...read(`./src/circuits/${file}.ts`).matchAll(/^ {4}name: "([^"]+)",$/gm)].map((found) => String(found[1]).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()));
  const listed = /starterNames: readonly string\[\] = \[([^\]]+)\]/.exec(read("../jarvis/src/guide-names.ts"))?.[1] ?? "";
  assert.ok(names.length >= 27, `${names.length} starters read`);
  for (const name of names) assert.ok(name.endsWith(" board") || listed.includes(`"${name}"`), `${name} isn't in jarvis/src/guide-names.ts`);
});

test("the hub's guides warn about the kit's parts and the gadgets' boards at the studio's own numbers", () => {
  const read = (/** @type {string} */ path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const numbers = (/** @type {string} */ text, /** @type {string} */ name) => Object.fromEntries([...(new RegExp(`export const ${name} = \\{([^}]+)\\}`).exec(text)?.[1] ?? "").matchAll(/(\w+): (-?[\d.e]+)/g)].map((found) => [found[1], Number(found[2])]));
  const own = read("../api/src/modules/guides/kit-faults.ts");
  for (const [mine, file, theirs] of [["kitLimits", "kit", "kitRules"], ["servoLimits", "kit-types", "servoFacts"], ["gadgetLimits", "gadget-parts", "gadgetRules"]]) {
    const [here, there] = [numbers(own, mine), numbers(read(`./src/circuits/${file}.ts`), theirs)];
    assert.ok(Object.keys(here).length >= 2, mine);
    for (const [name, value] of Object.entries(here)) assert.equal(value, there[name], `${mine}.${name} isn't ${theirs}.${name}`);
  }
});

for (const name of copied) {
  test(`the hub's and the API's ${name}.ts are the same file, byte for byte`, () => {
    const hub = readFileSync(new URL(`./src/circuits/${name}.ts`, import.meta.url));
    const api = readFileSync(new URL(`../api/src/modules/circuits/${name}.ts`, import.meta.url));
    assert.ok(hub.length > 0, `hub/src/circuits/${name}.ts is empty`);
    assert.ok(hub.equals(api), `hub/src/circuits/${name}.ts and api/src/modules/circuits/${name}.ts differ: copy the hub's over the API's`);
  });
}

for (const name of ["flat", "types", "words"]) {
  test(`the bench's ${name}.ts is the same file in the hub and the API, byte for byte`, () => {
    const hub = readFileSync(new URL(`./src/benchcam/${name}.ts`, import.meta.url));
    const api = readFileSync(new URL(`../api/src/modules/benchcam/${name}.ts`, import.meta.url));
    assert.ok(hub.length > 0, `hub/src/benchcam/${name}.ts is empty`);
    assert.ok(hub.equals(api), `hub/src/benchcam/${name}.ts and api/src/modules/benchcam/${name}.ts differ: copy the hub's over the API's`);
  });
}
