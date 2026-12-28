// @ts-check
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { bundled, bundledText } from "./forge-rig.js";

const { readyMade } = await bundledText('export { readyMade } from "./src/explainer/ready.ts";');

test("the shape worker works a run out in as many steps as it's asked for, and in the usual ones when it isn't", async () => {
  const world = /** @type {any} */ (globalThis);
  const was = world.self;
  const home = mkdtempSync(join(tmpdir(), "explainer-worker-"));
  copyFileSync(new URL("./node_modules/manifold-3d/manifold.js", import.meta.url), join(home, "forge-manifold.js"));
  copyFileSync(new URL("./node_modules/manifold-3d/manifold.wasm", import.meta.url), join(home, "forge-manifold.wasm"));
  writeFileSync(join(home, "package.json"), '{ "type": "module" }');
  /** @type {((message: any) => void)[]} */
  const waiting = [];
  world.self = { onmessage: null, location: { href: pathToFileURL(join(home, "forge-worker.js")).href }, postMessage: (/** @type {any} */ message) => waiting.shift()?.(message.body) };
  try {
    await bundled("./src/forge-worker.tsx");
    const run = (/** @type {any} */ more) => new Promise((done) => {
      waiting.push(done);
      world.self.onmessage({ data: { id: 1, body: { kind: "run", design: readyMade("gears"), ...more } } });
    });
    const usual = /** @type {any} */ (await run({}));
    const finer = /** @type {any} */ (await run({ fine: 3 }));
    assert.deepEqual([usual.kind, usual.tape.stop, finer.tape.stop], ["ran", null, null]);
    assert.ok(Math.abs(finer.tape.frames.length / usual.tape.frames.length - 3) < 0.1, `${finer.tape.frames.length} against ${usual.tape.frames.length}`);
    for (const [k, value] of usual.tape.frames.at(-1).entries()) assert.ok(Math.abs(value - finer.tape.frames.at(-1)[k]) < 0.01, "and it ends up in the same place");
  } finally {
    world.self = was;
    rmSync(home, { recursive: true });
  }
});
