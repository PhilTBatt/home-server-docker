// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} contents
 * @returns {Promise<any>}
 */
async function together(contents) {
  const built = await build({ stdin: { contents, resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact" });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const { cornersOf } = await together('export { cornersOf } from "./src/benchcam/session.js";');
const { markCorners, markDots, markSpots } = await together('export { markCorners, markDots, markSpots } from "./src/benchcam/marks.js";');
const { flatRows } = await together('export { flatRows } from "./src/benchcam/flat.js";');
const { rowNames } = await together('export { rowNames } from "./src/circuits/geometry.js";');
const { findBoard } = await together('export { findBoard } from "./src/benchcam/board-find.js";');
const { boardOf, spotIn } = await import("./benchcam-draw.js");

test("the camera's flat picture lists the board's rows in the order the studio draws them, top to bottom", () => {
  assert.deepEqual([...flatRows].filter((/** @type {string} */ row) => /^[a-j]$/.test(row)), [...rowNames].filter((/** @type {string} */ row) => /^[a-j]$/.test(row)));
  assert.equal([...flatRows].find((/** @type {string} */ row) => /^[a-j]$/.test(row)), "j");
});

test("the tray's marks and the four taps go round the board the way they're drawn, starting top left at j1", () => {
  assert.deepEqual(cornersOf("half"), ["j1", "j30", "a30", "a1"]);
  assert.deepEqual(markCorners, ["j1", "j-end", "a-end", "a1"]);
  for (const board of ["half", "full"]) {
    const [topLeft, topRight, bottomRight, bottomLeft] = markSpots[board];
    assert.ok(topLeft.x < topRight.x && bottomLeft.x < bottomRight.x && topLeft.y < bottomLeft.y && topRight.y < bottomRight.y);
    assert.ok(Math.abs(markDots[board][0].y - topLeft.y) < Math.abs(markDots[board][0].y - bottomLeft.y), "the small hole is on row j's side");
  }
});

test("four taps that would make the board a mirror image are refused: no camera sees one", () => {
  const [width, height, pitch] = [960, 540, 24];
  const colour = boardOf({ columns: 30 });
  const grey = new Uint8Array(width * height);
  /** @type {[number, number, number]} */
  const into = [0, 0, 0];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      colour((x - 130) / pitch, (y - 70) / pitch, into);
      grey[y * width + x] = (into[0] + 2 * into[1] + into[2]) / 4;
    }
  }
  const tapped = (/** @type {string} */ hole) => ({ x: 130 + spotIn({ columns: 30 }, hole).x * pitch, y: 70 + spotIn({ columns: 30 }, hole).y * pitch });
  const right = Object.fromEntries(cornersOf("half").map((/** @type {string} */ hole) => [hole, tapped(hole)]));
  assert.ok(findBoard(grey, width, height, right, "half") !== null);
  const mirrored = { j1: right.a1, a1: right.j1, j30: right.a30, a30: right.j30 };
  assert.equal(findBoard(grey, width, height, mirrored, "half"), null);
});
