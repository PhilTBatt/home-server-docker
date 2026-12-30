// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bench } from "./circuits-keypad-bench.js";

test("a third key that lifts in the middle of the last look never lets its ghost through", () => {
  const b = bench().start();
  for (let brush = 0; brush < 160; brush += 1) {
    b.keys("2", "4");
    b.go(0.09 + (brush % 30) * 0.0001, undefined, 0.0001);
    b.keys("2", "4", "5");
    b.go(0.0205 + (brush % 45) * 0.0001, undefined, 0.0001);
    b.keys("2", "4");
    b.go(0.06);
    b.keys();
    b.go(0.12);
  }
  assert.deepEqual(b.said().filter((one) => one.startsWith("1 ")), [], "1 is where 2, 4 and 5 make a square, and nobody touched it");
  assert.equal(b.said().filter((one) => one === "2 down").length, 160);
});
