// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const cases = await import(new URL("../api/src/modules/bench/cases.ts", import.meta.url).href);
const names = await import(new URL("../api/src/modules/bench/names.ts", import.meta.url).href);

test("the workbench draws each board's case from the numbers at the top of the case's own file", () => {
  const folder = new URL("./circuits/boards/cases/", import.meta.url);
  const listed = JSON.parse(readFileSync(new URL("index.json", folder), "utf8"));
  assert.deepEqual([...cases.cases.map((/** @type {{ file: string }} */ one) => one.file), "board-tray.scad", "controller.scad", "light-dome.scad", "phone-stand-arm.scad", "phone-stand-foot.scad", "phone-stand-post.scad", "room-box.scad", "shortcut-pad.scad"].sort(), listed.map((/** @type {{ file: string }} */ one) => one.file).sort());
  for (const one of cases.cases) {
    const text = readFileSync(new URL(one.file, folder), "utf8");
    for (const [name, value] of Object.entries(one.sizes)) assert.equal(Number(new RegExp(`^${name} = ([0-9.]+);$`, "m").exec(text)?.[1]), value, `${one.file} ${name}`);
  }
});

test("the workbench names a circuit's parts as the studio does", () => {
  const words = readFileSync(new URL("./src/circuits/words.ts", import.meta.url), "utf8");
  const block = /export const labelNames[^{]*\{([^}]*)\}/.exec(words)?.[1] ?? "";
  assert.deepEqual(Object.fromEntries([...block.matchAll(/(\w+): "([^"]+)"/g)].map((one) => [one[1], one[2]])), names.labelNames);
});
