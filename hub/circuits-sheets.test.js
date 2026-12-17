// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const sheet = await bundled("./src/circuits/ui/circuits-sheet.tsx");
const store = await bundled("./src/circuits/store.ts");

test("a bad name says what's wrong with it, not the whole rule", () => {
  assert.equal(sheet.nameProblem("Phil's LED!"), "'!' can't be in a name.");
  assert.equal(sheet.nameProblem("a<b>#c"), "'<', '>' and '#' can't be in a name.");
  assert.equal(sheet.nameProblem("é?!*~"), "'é', '?' and '!' can't be in a name, nor 2 more.");
  assert.equal(sheet.nameProblem("   "), "Type a name first.");
  assert.equal(sheet.nameProblem("(test) lamp"), "A name has to start with a letter or a digit, not '('.");
  assert.equal(sheet.nameProblem("x".repeat(45)), "That's 45 characters: a name can have up to 40.");
  assert.equal(sheet.nameProblem("  Night  light 2 "), null);
});

test("the sheet's check agrees with the store's on every kind of name", () => {
  const samples = ["", " ", "a", "A b", "Phil's LED", "Phil's LED!", "_x", "x_", "1", "9 V (PP3)", "a/b:c+d&e,f.g-h", "x".repeat(40), "x".repeat(41), "tab\there", "emoji 🙂", "Ünï", " lead", "trail ", "two  spaces", "'quoted'", "-dash"];
  for (const text of samples) assert.equal(sheet.nameProblem(text) === null, store.readName(text) !== null, JSON.stringify(text));
});

test("saved circuits are listed most recently changed first", () => {
  const one = (/** @type {string} */ id, /** @type {string} */ changed) => ({ id, name: id, rev: 1, changed, by: "phone", parts: 0, wires: 0 });
  const list = [one("old", "2026-12-01T10:00:00Z"), one("new", "2026-12-16T10:00:00Z"), one("mid", "2026-12-10T10:00:00Z"), one("odd", "not a date"), one("tie", "2026-12-10T10:00:00Z")];
  assert.deepEqual(sheet.savedOrder(list).map((/** @type {any} */ item) => item.id), ["new", "mid", "tie", "old", "odd"]);
  assert.deepEqual(list[0].id, "old");
});
