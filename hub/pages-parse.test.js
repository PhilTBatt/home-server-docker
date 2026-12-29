// @ts-check
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pages = readdirSync(here).filter((name) => name.endsWith(".js") && !name.endsWith(".test.js"));
const parser = `
import { readFileSync } from "node:fs";
import { SourceTextModule } from "node:vm";
const broken = [];
const files = JSON.parse(readFileSync(0, "utf8"));
for (const [name, code] of files) {
  try {
    new SourceTextModule(code, { identifier: name });
  } catch (error) {
    broken.push(name + ": " + error);
  }
}
console.log(JSON.stringify({ read: files.length, broken }));
`;

/** @param {string[][]} files @returns {string[]} */
function brokenIn(files) {
  const { status, stdout, stderr } = spawnSync(process.execPath, ["--experimental-vm-modules", "--no-warnings", "--input-type=module", "--eval", parser], { input: JSON.stringify(files), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  assert.equal(status, 0, stderr);
  const { read, broken } = JSON.parse(stdout);
  assert.equal(read, files.length);
  return broken;
}

test("every one of the hub's plain JS files parses as a module, so no page's script is refused whole by the browser for a clash like two things with one name", () => {
  assert.ok(pages.includes("app.js") && pages.includes("wall.js"));
  assert.deepEqual(brokenIn(pages.map((name) => [name, readFileSync(join(here, name), "utf8")])), []);
  assert.deepEqual(brokenIn([["twice.js", "const one = 1;\nconst one = 2;"], ["fine.js", 'import { one } from "./twice.js"; export const two = await one;'], ["half.js", "function open() {"], ["old.js", "with ({}) {}"]]).map((line) => line.split(":")[0]), ["twice.js", "half.js", "old.js"], "and one that doesn't is caught");
});

test("every name a hub script imports from another hub script is one that script exports, since a missing one also makes the browser refuse the whole page", () => {
  const exported = (name) => {
    const code = readFileSync(join(here, name), "utf8");
    const names = new Set([...code.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)].map((match) => match[1]));
    for (const match of code.matchAll(/^export\s*\{([^}]*)\}/gm)) for (const part of match[1].split(",")) names.add(part.trim().split(/\s+as\s+/).at(-1) ?? "");
    return names;
  };
  const missing = pages.flatMap((name) => {
    const code = readFileSync(join(here, name), "utf8");
    return [...code.matchAll(/^import\s*\{([^}]*)\}\s*from\s*"\.\/([^"]+)";/gm)].flatMap((match) => {
      const from = match[2];
      if (!pages.includes(from)) return [`${name}: imports from ./${from}, which isn't a hub script`];
      const has = exported(from);
      return match[1].split(",").map((part) => part.trim().split(/\s+as\s+/)[0]).filter((wanted) => wanted !== "" && !has.has(wanted)).map((wanted) => `${name}: ${wanted} isn't exported by ${from}`);
    });
  });
  assert.deepEqual(missing, []);
});
