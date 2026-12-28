// @ts-check
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { check, partsOf, travelsOf } from "./explainer-check.mjs";

const tool = fileURLToPath(new URL("./explainer-check.mjs", import.meta.url));
const film = (/** @type {any} */ more = {}, /** @type {any} */ moment = {}) => ({ v: 1, name: "Example gears", from: { ready: "gears" }, moments: [{ id: "a", title: "Example", say: "One gear turns the other.", look: "technical", view: { on: ["everything"], from: [-80, 60] }, ...moment }], ...more });
const words = (/** @type {any} */ done) => done.found.map((/** @type {any} */ one) => one.words).join(" ");

test("the parts of a design are listed with what a film needs to name them: ids, boxes, joints, what drives it and how far that goes", async () => {
  const { lines } = /** @type {any} */ (await partsOf("escapement"));
  const all = lines.join("\n");
  for (const wanted of [/clock-base +Plate, grey: from -30, -26, 0 to 30, 78, 10/, /anchor-turn +turns 'anchor' on 'clock-base' about z, at 0, 34, 0/, /wheel-turn .*sprung towards less/, /0 to 1: \{"joint":"anchor-turn"/, /anchor-turn goes from 4 to 4, by way of -4 and 4/, /wheel-turn goes from -9\.\d+ to -8\d\.\d+/]) assert.match(all, wanted);
  assert.match(/** @type {any} */ (await partsOf("toaster")).problem, /^There's no ready-made thing called 'toaster'\. There's .*gears/);
  assert.match(/** @type {any} */ (await partsOf({ v: 1 })).problem, /missing 'name'/);
  assert.match(/** @type {any} */ (await partsOf(film())).lines.join("\n"), /gear-a .*\n +gear-b /);
});

test("how far each joint goes is told with its biggest step, so a part that jumps is seen, and one that never moves isn't listed", () => {
  assert.deepEqual(travelsOf(["wheel", "still", "held", "anchor"], [[0, 0, 3, 4], [-12, 0, 3, -4], [-936, 0, 3, 4]]), ["  wheel goes from 0 to -936; the most in one step is 924", "  held stays at 3", "  anchor goes from 4 to 4, by way of -4 and 4; the most in one step is 8"]);
});

test("an arrow or words that end up outside the picture are pointed out, on the screens where they do, and ones inside aren't", async () => {
  const trails = (/** @type {number} */ far) => ({ trails: [{ id: "told", name: "Example words", kind: "words", through: [[0, 0, 0], [far, 0, 0]] }] });
  const good = /** @type {any} */ (await check(film(trails(10), { trails: ["told"], arrows: [{ on: "gear-a", push: [0, 0, 10] }] })));
  assert.deepEqual(good.found, []);
  const bad = words(await check(film(trails(900), { trails: ["told"], arrows: [{ on: "gear-a", push: [500, 0, 0] }] })));
  for (const wanted of [/On a wide screen, 'Example words' ends up out of the picture\./, /On a phone upright, arrow 1 runs out of the picture\./]) assert.match(bad, wanted);
});

test("from the command line it says what's wrong with a film and fails, or that nothing is", () => {
  const folder = mkdtempSync(join(tmpdir(), "explainer-check-"));
  try {
    const run = (/** @type {any} */ file, /** @type {string[]} */ ...more) => {
      writeFileSync(join(folder, "film.json"), JSON.stringify(file));
      try {
        return { code: 0, said: execFileSync(process.execPath, [tool, ...more, join(folder, "film.json")], { encoding: "utf8" }) };
      } catch (error) {
        return { code: /** @type {any} */ (error).status, said: String(/** @type {any} */ (error).stdout) };
      }
    };
    const fine = run(film());
    assert.deepEqual([fine.code, /It reads, and nothing looks wrong\./.test(fine.said)], [0, true]);
    const wrong = run(film({ stage: "moon" }));
    assert.deepEqual([wrong.code, wrong.said], [1, "WRONG: 'stage' is 'moon': it has to be one of bench, none.\n"]);
    assert.match(run(film(), "--parts").said, /^Parts, and the box each one fills/);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("a run that asks a sprung joint to be driven is pointed out with what to do, and one that's meant to stop is only noted", async () => {
  const run = (/** @type {any} */ drive, /** @type {any} */ more = {}) => check({ ...film({ from: { ready: "ratchet" }, runs: [{ name: "go", drive, ...more }] }, { run: { name: "go", to: drive.length } }) });
  const { lines } = /** @type {any} */ (await partsOf("ratchet"));
  const sprung = /^ +(\S+) .*sprung towards/m.exec(lines.join("\n"))?.[1];
  const pawl = words(await run([{ joint: sprung, by: "hand", from: 0, to: -30, rpm: 10 }]));
  assert.match(pawl, new RegExp(`Step 1 drives '${sprung}' by -[\\d.]+, and it went [-\\d.]+: a sprung joint goes where its spring sends it`));
  const back = /** @type {any} */ (await check(film({ from: { ready: "ratchet" }, runs: [{ name: "run" }] }, { run: { name: "run", to: 2 } })));
  assert.deepEqual(back.found.map((/** @type {any} */ one) => [one.asked, /It stops here: .* That's right if it's meant to be stuck\./.test(one.words)]), [[true, true]]);
});

test("a joint that jumps is told where, once the run says how far along it is", () => {
  const frames = [0, 1, 2, 3, 13, 14, 15].map((value) => [value]);
  assert.deepEqual(travelsOf(["pawl"], frames, [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1]), ["  pawl goes from 0 to 15; the most in one step is 10, and it jumps at 0.6"]);
});
