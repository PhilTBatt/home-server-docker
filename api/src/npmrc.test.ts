import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("npm is told not to print its notice that a newer npm exists, and the file holds nothing else", async () => {
  assert.equal(await readFile(new URL("../.npmrc", import.meta.url), "utf8"), "update-notifier=false\n");
});

test("the types are checked by one checker, not four at once with a copy each, and every file still is", async () => {
  const { compilerOptions, include } = JSON.parse(await readFile(new URL("../tsconfig.json", import.meta.url), "utf8")) as { compilerOptions: Record<string, unknown>; include: string[] };
  assert.deepEqual([compilerOptions.checkers, compilerOptions.strict, compilerOptions.noCheck, include], [1, true, undefined, ["src"]]);
});
