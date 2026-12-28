// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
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

/** @returns {Record<string, Record<string, string>>} */
function films() {
  const folder = new URL("./explainer/", import.meta.url);
  return Object.fromEntries(readdirSync(folder)
    .filter((name) => name.endsWith(".json") && !name.endsWith(".kept.json"))
    .map((name) => /** @type {const} */ ([name.slice(0, -".json".length), JSON.parse(readFileSync(new URL(name, folder), "utf8"))]))
    .filter(([, film]) => Array.isArray(film.moments))
    .map(([name, film]) => [name, Object.fromEntries(film.moments.map((/** @type {{ id: string, say: string }} */ one) => [one.id, one.say]))]));
}

test("the words the hub gives Jarvis for the ready-made films are the ones the films show, moment for moment", async () => {
  const { builtInLines } = await import(new URL("../api/src/modules/explainer/lines.ts", import.meta.url).href);
  const shown = films();
  assert.ok(Object.keys(shown).length > 0);
  assert.deepEqual(builtInLines, shown, "api/src/modules/explainer/lines.ts is behind hub/explainer/: write its words again");
});

test("a ready-made film's name can't be taken for a saved one's id or for a route", () => {
  for (const name of Object.keys(films())) {
    assert.match(name, /^[a-z][a-z0-9-]{0,23}$/);
    assert.doesNotMatch(name, /^[0-9a-f]{8}$/);
    assert.notEqual(name, "next");
  }
});
