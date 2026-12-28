// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const copied = ["format"];

for (const name of copied) {
  test(`the hub's and the API's explainer/${name}.ts are the same file, byte for byte`, () => {
    const hub = readFileSync(new URL(`./src/explainer/${name}.ts`, import.meta.url));
    const api = readFileSync(new URL(`../api/src/modules/explainer/${name}.ts`, import.meta.url));
    assert.ok(hub.length > 0, `hub/src/explainer/${name}.ts is empty`);
    assert.ok(hub.equals(api), `hub/src/explainer/${name}.ts and api/src/modules/explainer/${name}.ts differ: copy the hub's over the API's`);
  });
}

test("the format imports the design's own reader and nothing else, and uses no DOM or Node API, so the phone and the API read an explanation the same way", () => {
  const source = readFileSync(new URL("./src/explainer/format.ts", import.meta.url), "utf8");
  assert.deepEqual([...source.matchAll(/^import .* from "(.*)";$/gm)].map((one) => one[1]), ["../forge/model.js"]);
  assert.equal([...source.matchAll(/^import /gm)].length, 1);
  assert.doesNotMatch(source, /\b(document|window|process|Buffer|require|globalThis|fetch|localStorage|eval|Function)\b/);
});
