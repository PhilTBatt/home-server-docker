import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");

test("the Wall page asks for GET /wand/state only when the features list says wand, and waits for the list", () => {
  assert.match(app, /async function loadWandState\(\) \{\n  clearTimeout\(wand\.stateTimer\);\n  wand\.stateTimer = undefined;\n  if \(!wand\.shown \|\| knownFeatures === null\) return;\n  if \(knownFeatures\.wand !== true\) \{\n    showWandOn\(false\);\n    return;\n  \}\n/);
  assert.match(app, /@property \{boolean\} \[wand\]/);
  assert.match(app, /function showHome\(features\) \{\n  knownFeatures = features;\n[^]*?  if \(wand\.shown\) loadWandState\(\);\n  if \(!moved\) refreshHome\(\);\n\}/);
});

test("the mode pill, its six choices and Home's tiles are at least 44px tall", () => {
  for (const name of ["mode-pill", "option", "tile", "tile-wide", "status-tile"]) {
    const rule = new RegExp(`\\n\\.${name} \\{([^}]*)\\}`).exec(style)?.[1] ?? "";
    const height = Number(/min-height: (\d+)px;/.exec(rule)?.[1]);
    assert.ok(height >= 44, `.${name} is ${height}px`);
  }
});
