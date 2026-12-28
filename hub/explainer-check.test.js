// @ts-check
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { check, partsOf, travelsOf } from "./explainer-check.mjs";
import { draw } from "./explainer-stills.mjs";

const tool = fileURLToPath(new URL("./explainer-check.mjs", import.meta.url));
const film = (/** @type {any} */ more = {}, /** @type {any} */ moment = {}) => ({ v: 1, name: "Example gears", from: { ready: "gears" }, moments: [{ id: "a", title: "Example", say: "One gear turns the other.", look: "technical", view: { on: ["everything"], from: [-80, 60] }, ...moment }], ...more });
const words = (/** @type {any} */ done) => done.found.map((/** @type {any} */ one) => one.words).join(" ");

test("the parts of a design are listed with what a film needs to name them: ids, boxes, joints, what drives it and how far that goes", async () => {
  const { lines } = /** @type {any} */ (await partsOf("escapement"));
  const all = lines.join("\n");
  for (const wanted of [/clock-base +Plate, grey: from -30, -26, 0 to 30, 78, 10/, /anchor-turn +turns 'anchor' on 'clock-base' about z, at 0, 34, 0/, /wheel-turn .*sprung towards less/, /0 to 1: \{"joint":"anchor-turn"/, /anchor-turn goes from 4 to 4, by way of -4 and 4/, /wheel-turn goes from -9\.\d+ to -8\d\.\d+/]) assert.match(all, wanted);
  assert.match(/** @type {any} */ (await partsOf("toaster")).problem, /^There's no ready-made thing called 'toaster'\. There's .*gears/);
  assert.match(/** @type {any} */ (await partsOf({ v: 1 })).problem, /^There's no 'from' in it/);
  assert.match(/** @type {any} */ (await partsOf({ from: { ready: "toaster" } })).problem, /^There's no ready-made thing called 'toaster'\./);
  assert.match(/** @type {any} */ (await partsOf({ from: { design: { v: 1 } } })).problem, /^The design: /);
  assert.match(/** @type {any} */ (await partsOf({ from: { ready: "gears" }, sources: [{ title: "Example", url: "not yet" }] })).lines.join("\n"), /gear-a /, "a design can be looked at before the rest of the film is right");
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

test("a part that's fixed to another is said to be fixed, not to turn", async () => {
  const { lines } = /** @type {any} */ (await partsOf({ ...film(), from: { design: held } }));
  assert.match(lines.join("\n"), /knob-held +fixes 'knob' to 'post', at 0, 0, 20\n|knob-held +fixes 'knob' to 'post', at 0, 0, 20$/);
});

const part = (/** @type {string} */ id, /** @type {number[]} */ at, /** @type {number[]} */ size, more = {}) => ({ id, name: `Example ${id}`, colour: "grey", at, turn: [0, 0, 0], shape: { kind: "box", size }, does: "", ...more });
const held = {
  v: 1, sizes: [], gap: 0.3, links: [], drive: [], back: false, ends: "runs", note: "", sure: "mine",
  parts: [part("wall", [0, -30, 0], [80, 4, 60]), part("post", [0, 0, 0], [10, 10, 20]), part("knob", [0, 0, 20], [14, 14, 14])],
  joints: [{ id: "knob-held", part: "knob", on: "post", kind: "fixed", at: [0, 0, 20], axis: "z", min: null, max: null, spring: "none", free: false }],
};
const behind = (/** @type {any} */ moment) => check({ ...film({ from: { design: held } }), moments: [{ id: "a", title: "Example", say: "Here it is.", look: "technical", view: { on: ["everything"], from: [-90, 10] }, ...moment }] });

test("a label on something that's behind something else is pointed out with what it lands on, and so is a part that's lit where nobody can see it", async () => {
  const label = { labels: [{ on: "post", text: "Post", at: [0, 0, 10] }] };
  assert.match(words(await behind(label)), /The label 'Post' lands on 'Example wall', not 'Example post'/);
  assert.match(words(await behind({ light: ["post"] })), /'Example post' is lit, and it can't be seen from there\./);
  assert.match(words(await behind({ labels: [{ on: "post", text: "Post", at: [0, 0, 55] }], hide: ["wall"] })), /The label 'Post' points past 'Example post', at nothing\./);
  for (const clear of [{ glass: ["wall"] }, { hide: ["wall"] }, { cut: { across: "y", at: 0, keep: "more" } }, { view: { on: ["everything"], from: [90, 10] } }]) assert.doesNotMatch(words(await behind({ ...label, light: ["post"], ...clear })), /lands on|points past|can't be seen/, JSON.stringify(clear));
});

test("a label on one of two parts that are fixed together may land on the other", async () => {
  assert.doesNotMatch(words(await behind({ hide: ["wall"], labels: [{ on: "post", text: "Post", at: [0, 0, 27] }] })), /lands on|points past/);
});

test("the pictures it draws are real ones: every moment on a sheet, with its labels numbered, a cut shown solid and what's glass seen through", async () => {
  const folder = mkdtempSync(join(tmpdir(), "explainer-stills-"));
  try {
    const moments = Array.from({ length: 7 }, (_, k) => ({ id: `m${k}`, title: "Example", say: "Here it is.", look: "technical", view: { on: ["everything"], from: [-90, 10] }, ...(k === 1 ? { glass: ["wall"], labels: [{ on: "knob", text: "Knob", at: [0, 0, 27] }] } : {}) }));
    writeFileSync(join(folder, "film.json"), JSON.stringify({ ...film({ from: { design: held } }), moments }));
    const said = execFileSync(process.execPath, [tool, join(folder, "film.json"), "--stills", join(folder, "stills"), "--still", "m1@0.5", "--still", "m9"], { encoding: "utf8" });
    assert.match(said, /sheet-1\.png, two across: m0; m1 \(1 Knob\); m2; m3; m4; m5\n.*sheet-2\.png, two across: m6\n/);
    const { rgb, width, height } = unpng(readFileSync(join(folder, "stills", "sheet-1.png")));
    assert.deepEqual([width, height], [1286, 957]);
    const one = unpng(readFileSync(join(folder, "stills", "m1-0.5.png")));
    assert.deepEqual([one.width, one.height], [1280, 630]);
    assert.match(said, /LOOK: --still m9: say a moment's id/);
    const colours = (/** @type {number} */ left) => new Set(Array.from({ length: 315 * 640 }, (_, k) => rgb.readUIntBE(((k / 640) | 0) * (width * 3 + 1) + 1 + (left + (k % 640)) * 3, 3))).size;
    assert.ok(colours(646) > colours(0), "the wall that's glass shows what's behind it");
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("a cut face is drawn solid, so what's inside a solid is never its back wall", () => {
  const scene = cube({ axis: 1, at: 0, keep: 1, whole: new Set() });
  const shot = draw(scene, 0, 64, 32);
  const middle = 16 * 64 + 32;
  assert.deepEqual([shot.which[middle], shot.capped[middle]], [0, 1]);
  assert.equal(draw(cube(null), 0, 64, 32).capped[middle], 0);
});

function cube(/** @type {any} */ slice) {
  const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].flatMap((z) => [x, y, z])));
  const faces = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
  const shape = { positions: corners, indices: faces.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]) };
  const state = { pose: null, slice, parts: [{ id: "cube", shape: "cube", seen: 1, glass: 0, lit: 0, pose: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }], coils: [] };
  return { film: { at: () => state }, loaded: { shapes: new Map([["cube", shape]]), coils: [] }, basisOf: () => ({ eye: [0, -9, 0], forward: [0, 1, 0], right: [1, 0, 0], up: [0, 0, 1] }), tan: 0.25 };
}

function unpng(/** @type {Buffer} */ file) {
  const [width, height] = [file.readUInt32BE(16), file.readUInt32BE(20)];
  const size = file.readUInt32BE(33);
  assert.equal(file.toString("latin1", 37, 41), "IDAT");
  return { width, height, rgb: inflateSync(file.subarray(41, 41 + size)) };
}
