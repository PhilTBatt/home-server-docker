// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const copied = ["model", "solver", "starters", "board-files"];

for (const name of copied) {
  test(`the hub's and the API's ${name}.ts are the same file, byte for byte`, () => {
    const hub = readFileSync(new URL(`./src/circuits/${name}.ts`, import.meta.url));
    const api = readFileSync(new URL(`../api/src/modules/circuits/${name}.ts`, import.meta.url));
    assert.ok(hub.length > 0, `hub/src/circuits/${name}.ts is empty`);
    assert.ok(hub.equals(api), `hub/src/circuits/${name}.ts and api/src/modules/circuits/${name}.ts differ: copy the hub's over the API's`);
  });
}
