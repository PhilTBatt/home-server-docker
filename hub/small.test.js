// @ts-check
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { makeSmall } from "./small.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const read = (/** @type {string} */ path) => readFileSync(new URL(path, import.meta.url), "utf8");

/** @param {(folder: string, out: string) => Promise<void>} use */
async function inFolder(use) {
  const folder = mkdtempSync(join(tmpdir(), "small-"));
  try {
    await use(folder, join(folder, "dist/small"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test("a small copy does the same as the file it's made from, and is only just newer, so any later change to the file beats it", async () => {
  await inFolder(async (folder, out) => {
    writeFileSync(join(folder, "one.js"), "/** @param {number} number */\nexport function twice(number) {\n  return number * 2;\n}\n");
    writeFileSync(join(folder, "one.test.js"), "never();\n");
    for (const name of ["old.js", "old.css"]) writeFileSync(join(folder, name), "\n");
    writeFileSync(join(folder, "one.css"), ".a {\n  color: red;\n}\n");
    const saved = Date.parse("2026-12-01T08:00:00.000Z") / 1000;
    for (const name of ["one.js", "one.css"]) utimesSync(join(folder, name), saved, saved);
    await makeSmall(folder, out);
    assert.deepEqual(readdirSync(out).sort(), ["one.css", "one.js"]);
    const small = await import(join(out, "one.js"));
    assert.equal(small.twice(4), 8);
    assert.equal(readFileSync(join(out, "one.css"), "utf8").trim(), ".a{color:red}");
    for (const name of ["one.js", "one.css"]) {
      const later = statSync(join(out, name)).mtimeMs - statSync(join(folder, name)).mtimeMs;
      assert.ok(later > 0 && later < 2, `${name} is ${later} ms newer`);
    }
  });
});

test("every file of the pages' own gets a copy that gives the same names and starts the same files, and the phone's code comes to under two thirds", async () => {
  await inFolder(async (_, out) => {
    const names = await makeSmall(here, out);
    const code = names.filter((name) => name.endsWith(".js"));
    const madeOf = async (/** @type {string} */ folder) => {
      const { metafile } = await build({ entryPoints: code.map((name) => join(folder, name)), absWorkingDir: folder, outdir: join(out, "none"), format: "esm", target: "esnext", metafile: true, write: false });
      return Object.values(metafile.outputs).map((one) => [one.entryPoint, one.exports.toSorted()]);
    };
    const startsOf = (/** @type {string} */ folder) => code.map((name) => [...readFileSync(join(folder, name), "utf8").matchAll(/(?:^|;)(?:import|export)\b[^"'`;()]*?\bfrom\s*"([^"]+)"|(?:^|;)import\s*"([^"]+)"/gm)].map((one) => one[1] ?? one[2]));
    assert.deepEqual(await madeOf(out), await madeOf(here));
    assert.deepEqual(startsOf(out), startsOf(here));
    assert.ok(names.includes("app.js") && names.includes("wall.js") && names.includes("style.css"));
    const bytes = (/** @type {string} */ folder) => names.filter((name) => name.endsWith(".js")).reduce((sum, name) => sum + statSync(join(folder, name)).size, 0);
    assert.ok(bytes(out) < bytes(here) * (2 / 3), `${bytes(out)} of ${bytes(here)}`);
  });
});

test("the build makes the copies once dist is empty and the rest is built", () => {
  assert.match(JSON.parse(read("package.json")).scripts.postbuild, / && node small\.mjs dist\/ && /);
});

test("Caddy serves whichever is newer, the file or its copy", () => {
  const caddy = read("../caddy/Caddyfile");
  assert.match(caddy, /\t\t@small \{\n\t\t\tpath_regexp \^\/\[A-Za-z0-9_\.-\]\+\\\.\(js\|css\)\$\n\t\t\tfile \{\n\t\t\t\ttry_files \{path\} \/dist\/small\{path\}\n\t\t\t\ttry_policy most_recently_modified\n\t\t\t\}\n\t\t\}\n\t\trewrite @small \{file_match\.relative\}\n/);
});
