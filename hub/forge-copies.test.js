// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const copied = ["model"];

for (const name of copied) {
  test(`the hub's and the API's forge/${name}.ts are the same file, byte for byte`, () => {
    const hub = readFileSync(new URL(`./src/forge/${name}.ts`, import.meta.url));
    const api = readFileSync(new URL(`../api/src/modules/forge/${name}.ts`, import.meta.url));
    assert.ok(hub.length > 0, `hub/src/forge/${name}.ts is empty`);
    assert.ok(hub.equals(api), `hub/src/forge/${name}.ts and api/src/modules/forge/${name}.ts differ: copy the hub's over the API's`);
  });
}

test("the model imports nothing and uses no DOM or Node API, so the phone, the worker and the API read a design the same way", () => {
  const source = readFileSync(new URL("./src/forge/model.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /^import /m);
  assert.doesNotMatch(source, /\b(document|window|process|Buffer|require|globalThis|fetch|localStorage|eval|Function)\b/);
});
