// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");

/**
 * @param {string} call
 * @returns {string[]}
 */
function bareCalls(call) {
  return app.split("\n").filter((line) => line.trim() === `${call};`);
}

test("the phone asks for GET /devices only when the features list says devices", () => {
  assert.match(app, /async function loadHomeDevices\(\) \{\n  if \(knownFeatures\?\.devices !== true\) return;\n/);
  assert.match(app, /@property \{boolean\} \[devices\]/);
});
