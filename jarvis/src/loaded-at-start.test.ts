import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = (file: string) => readFileSync(new URL(`../src/${file}.ts`, import.meta.url), "utf8");

function loadedBy(file: string, files = new Set<string>(), packages = new Set<string>()) {
  if (files.has(file)) return { files, packages };
  files.add(file);
  for (const [, from] of source(file).matchAll(/^(?:import|export) (?!type )[^;]*?from "([^"]+)";/gm)) {
    if (from.startsWith("./")) loadedBy(from.slice(2).replace(/\.js$/, ""), files, packages);
    else if (!from.startsWith("node:")) packages.add(from);
  }
  return { files, packages };
}

test("starting him loads no package until his engine is known, so each engine leaves the other's out of memory", () => {
  const start = loadedBy("jarvis");
  assert.ok(start.files.has("chat") && start.files.has("hub-client") && start.files.size > 100, `${start.files.size} files`);
  assert.deepEqual([...start.packages], []);
  assert.deepEqual([...loadedBy("agent-parts").packages].sort(), ["@anthropic-ai/claude-agent-sdk", "zod"]);
  assert.match(source("jarvis"), /config\.engine === "api" \? \(\{\} as never\) : await import\("\.\/agent-parts\.js"\);/);
});
