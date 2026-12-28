import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("README's Jarvis test line sends every file his tests name outside jarvis/, so they pass on the server", () => {
  const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
  const line = readme.split("\n").find((one) => one.startsWith("git ls-files -z jarvis "));
  assert.ok(line !== undefined, "README has his suite's git ls-files line");
  const sent = line.slice(0, line.indexOf("|")).trim().split(" ").slice(3);
  const folder = new URL("../src/", import.meta.url);
  const named = readdirSync(folder).filter((file) => file.endsWith(".test.ts")).flatMap((file) => [...readFileSync(new URL(file, folder), "utf8").matchAll(/"\.\.\/\.\.\/((?:api|mcp|ears|lab|docs|host|\.claude)\/[^"]+)"/g)].map((found) => found[1] ?? ""));
  assert.ok(named.length > 20 && sent.length > 20);
  const unsent = [...new Set(named)].filter((path) => !sent.some((one) => path === one || path.startsWith(`${one}/`)));
  assert.deepEqual(unsent, [], `add ${unsent.join(" ")} to Jarvis's git ls-files line in README's "Running the tests on the server"`);
});
