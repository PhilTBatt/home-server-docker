// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const copied = ["model", "check", "power", "costs", "boot"];

for (const name of copied) {
  test(`the hub's and the API's pc/${name}.ts are the same file, byte for byte`, () => {
    const hub = readFileSync(new URL(`./src/pc/${name}.ts`, import.meta.url));
    const api = readFileSync(new URL(`../api/src/modules/pc/${name}.ts`, import.meta.url));
    assert.ok(hub.length > 0, `hub/src/pc/${name}.ts is empty`);
    assert.ok(hub.equals(api), `hub/src/pc/${name}.ts and api/src/modules/pc/${name}.ts differ: copy the hub's over the API's`);
  });
}

test("the model imports nothing and the checker and power figures import only each other and the model, with no DOM or Node API", () => {
  /** @param {string} name */
  const source = (name) => readFileSync(new URL(`./src/pc/${name}.ts`, import.meta.url), "utf8");
  assert.doesNotMatch(source("model"), /^import /m);
  for (const name of ["check", "power", "costs"]) {
    const imports = [...source(name).matchAll(/^import .* from "(.*)";$/gm)].map((match) => match[1]);
    assert.ok(imports.every((one) => one === "./model.js" || one === "./power.js"), `${name}: ${imports.join(", ")}`);
  }
  const bootImports = [...source("boot").matchAll(/^import .* from "(.*)";$/gm)].map((match) => match[1]);
  assert.ok(bootImports.every((one) => ["./check.js", "./model.js", "./power.js"].includes(one)), `boot: ${bootImports.join(", ")}`);
  for (const name of copied) assert.doesNotMatch(source(name), /\b(document|window|process|Buffer|require|globalThis|fetch|localStorage)\b/, name);
});
