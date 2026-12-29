// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bundled } from "./forge-rig.js";

const screws = await bundled("./src/forge/screws.ts");
const words = readFileSync(new URL("../api/src/modules/design/known-words.ts", import.meta.url), "utf8");

test("the screw holes in the parts Jarvis knows by heart are the Design studio's own clearance holes", () => {
  const listed = [...words.matchAll(/\{ name: "(M[\d.]+)", d: ([\d.]+), hole: ([\d.]+) \}/g)].map(([, name, d, hole]) => ({ name, d: Number(d), hole: Number(hole) }));
  assert.ok(listed.length >= 5);
  for (const { name, d, hole } of listed) {
    const known = screws.screws.find((/** @type {any} */ one) => one.name === name);
    assert.deepEqual({ name: known?.name, d: known?.d, hole: known?.normal }, { name, d, hole });
  }
});
