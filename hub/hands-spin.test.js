// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { flickComfortable, flickSignal } from "./hands-send.js";
import { flickedSpeed, spinStep } from "./wall-hands.js";

test("the spin's scale: a comfortable flick turns a twelve item orbit one or two places, a hard one several, and a second flick on top of it more", () => {
  /**
   * @param {number} speed
   * @param {number} count
   * @returns {number}
   */
  const places = (speed, count) => {
    let turning = { spin: 0, speed, to: /** @type {number | null} */ (null) };
    for (let step = 0; step < 4000; step += 1) {
      const next = spinStep(turning, 1 / 120, count);
      turning = { spin: next.spin, speed: next.speed, to: next.to };
      if (next.done) break;
    }
    return Math.round(turning.spin * count);
  };
  /**
   * @param {number} vx
   * @returns {number}
   */
  const spun = (vx) => /** @type {{ kind: "spin", speed: number }} */ (flickSignal(vx, 0)).speed;
  assert.equal(places(spun(9), 12), 1, "a gentle flick");
  assert.ok([1, 2].includes(places(spun(flickComfortable), 12)), "a comfortable one");
  assert.ok([1, 2].includes(places(spun(flickComfortable), 10)));
  assert.ok(places(spun(22), 12) >= 4 && places(spun(22), 12) <= 6, `a hard one: ${places(spun(22), 12)}`);
  assert.ok(places(spun(24), 12) <= 7, "the engine's hardest flick is still only half a turn or so");
  assert.ok(places(flickedSpeed(spun(flickComfortable), spun(flickComfortable)), 12) >= 3, "the wall adds a second flick to a turning orbit");
});
