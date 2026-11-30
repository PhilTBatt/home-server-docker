// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");

test("the phone asks for GET /devices only when the features list says devices", () => {
  assert.match(app, /async function loadHomeDevices\(\) \{\n  if \(knownFeatures\?\.devices !== true\) return;\n/);
  assert.match(app, /@property \{boolean\} \[devices\]/);
});

test("the phone asks for GET /explorer only when the features list says explorer", () => {
  assert.match(app, /async function loadHomeExplorer\(\) \{\n  if \(knownFeatures\?\.explorer !== true\) return;\n/);
  assert.match(app, /@property \{boolean\} \[explorer\]/);
});

test("the phone asks for GET /playtime only when the features list says playTime", () => {
  assert.match(app, /async function loadPlayTime\(\) \{\n  if \(knownFeatures\?\.playTime !== true\) return;\n/);
  assert.match(app, /@property \{boolean\} \[playTime\]/);
});

test("the phone asks for GET /projects only when the features list says projects, and a #projects link waits for it", () => {
  assert.match(app, /loadSwitches\(\)\.catch\(\(\) => undefined\)\.then\(\(\) => \(knownFeatures\?\.projects === true \? projectsTab\.probe\(\) : false\)\)/);
  assert.doesNotMatch(app, /^\s{4}projectsTab\.probe\(\)/m);
  assert.match(app, /if \(name === "projects" && knownFeatures\?\.projects === true\) projectsTab\.shown\(\);/);
  assert.match(app, /@property \{boolean\} \[projects\]/);
});
