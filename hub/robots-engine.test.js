// @ts-check
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { engineApart, engineFile } from "./robots-engine.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url));
const folder = realpathSync(mkdtempSync(join(tmpdir(), "robots-engine-")));
after(() => rmSync(folder, { recursive: true }));
await build({ entryPoints: ["src/robots.tsx", "src/robots-worker.tsx"], bundle: true, splitting: true, format: "esm", target: "es2020", minify: true, legalComments: "none", chunkNames: "chunk-[hash]", outdir: folder, logLevel: "silent", absWorkingDir: here });
const chunks = () => readdirSync(folder).filter((name) => name.endsWith(".js")).map((name) => ({ name, text: readFileSync(join(folder, name), "utf8") }));
const engine = chunks().filter((one) => one.text.includes("AGFzb"))[0];

test("the build's last step takes the physics out of the script into a file of its own, byte for byte", () => {
  const { scripts } = JSON.parse(String(read("./package.json")));
  assert.match(scripts.postbuild, / && node robots-engine\.mjs dist\/$/);
  assert.ok(engine.text.length > 4_000_000);
  execFileSync(process.execPath, ["robots-engine.mjs", folder], { cwd: here });
  assert.deepEqual(readFileSync(join(folder, engineFile)), read("./node_modules/@dimforge/rapier3d-compat/dist/rapier_wasm3d_bg.wasm"));
  assert.ok(chunks().every((one) => !one.text.includes("AGFzb") && one.text.length < 1_000_000));
  assert.equal(engineApart(folder), 0, "a second go changes nothing");
});

test("the physics starts from its file, and one that can't be fetched fails, then starts on the next try", async () => {
  let there = false;
  const server = createServer((request, response) => {
    response.writeHead(there ? 200 : 404, { "content-type": "application/wasm" });
    response.end(there ? readFileSync(join(folder, engineFile)) : "");
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", () => done(null)));
  server.unref();
  const address = /** @type {import("node:net").AddressInfo} */ (server.address());
  const entry = chunks().find((one) => one.name === engine.name)?.text ?? "";
  writeFileSync(join(folder, "served.mjs"), entry.replace("import.meta.url", JSON.stringify(`http://127.0.0.1:${address.port}/`)));
  const loaded = Object.values(await import(join(folder, "served.mjs"))).filter((one) => typeof one === "function" && /\.init\(\)\.catch\(/.test(String(one)));
  assert.equal(loaded.length, 1);
  const ready = /** @type {() => Promise<void>} */ (loaded[0]);
  await assert.rejects(ready(), /failed to fetch Wasm: 404/);
  there = true;
  await ready();
  server.close();
});

test("a build with no physics in it, or in a shape this doesn't know, is left as it is", () => {
  const other = mkdtempSync(join(folder, "other-"));
  const text = 'start("AGFzbQEAAAA=")';
  writeFileSync(join(other, "chunk-A.js"), text);
  assert.equal(engineApart(other), 0);
  assert.equal(readFileSync(join(other, "chunk-A.js"), "utf8"), text);
  assert.equal(existsSync(join(other, engineFile)), false);
});
