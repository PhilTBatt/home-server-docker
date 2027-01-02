// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundled } from "./forge-rig.js";

const { offersFor, offersMost, readThings } = await bundled("./src/gadget/measured.ts");
const { edited, labelOf, mergeOf, robot, shortcutPad } = await bundled("./src/gadget/ready.ts");

/**
 * @param {string} name
 * @param {number} long
 * @param {number} wide
 * @param {number | null} [thick]
 */
const thing = (name, long, wide, thick = null) => ({ id: name, name, long, wide, thick });
const flat = thing("Battery box", 73, 62, 21);
const small = thing("3xAA box", 67, 46, 15);
const phone = thing("Old phone", 150, 74, 12);
/** @param {any[]} offers */
const names = (offers) => offers.map((one) => one.things.map((/** @type {any} */ each) => each.thing.name));

test("the hub's saved sizes are read, and ones without a length and a width aren't offered", () => {
  assert.deepEqual(readThings({ sizes: [{ id: "0000000a", name: "Battery box", long: 73, wide: 62, thick: 21, across: null }, { id: "0000000b", name: "Reel", long: 72, wide: null, thick: null, across: 200 }, null, { id: 5 }] }), [{ id: "0000000a", name: "Battery box", long: 73, wide: 62, thick: 21 }]);
  assert.deepEqual(readThings({ sizes: [{ id: "0000000c", name: "Tall", long: 46, wide: 67, thick: null }] }), [{ id: "0000000c", name: "Tall", long: 67, wide: 46, thick: null }]);
  for (const bad of [null, {}, { sizes: "x" }]) assert.equal(readThings(bad), null);
});

test("a robot's battery boxes and phone offer only what the body can take, with the likely names first", () => {
  const things = [thing("Mug mat", 70, 60), phone, flat, small, thing("Desk", 1200, 600, 30)];
  assert.deepEqual(names(offersFor({ sizes: {} }, "wheels", things)), [["Battery box", "3xAA box", "Mug mat"], ["Battery box", "3xAA box", "Mug mat"]]);
  assert.deepEqual(names(offersFor({ sizes: {} }, "phone", things)), [["Old phone"]]);
  assert.deepEqual(offersFor({ sizes: {} }, "door", things), []);
  assert.equal(offersFor({ sizes: {} }, "wheels", Array.from({ length: 9 }, (_, index) => thing(`Box ${index}`, 65, 50)))[0].things.length, offersMost);
  assert.deepEqual(names(offersFor({ sizes: {} }, "wheels", [thing("Battery box", 73, 62, 90)])), [], "one that's too thick isn't offered with its thickness dropped");
});

test("a board is only offered what's named like it, turned the way its guess lies", () => {
  const offers = offersFor({ sizes: {} }, "keypad", [thing("Keypad", 77, 69), thing("Coaster", 90, 90)]);
  assert.deepEqual(names(offers), [["Keypad"]]);
  assert.deepEqual(offers[0].things[0].sizes, { deep: 77, wide: 69 });
});

test("one tap sets a thing's sizes together, keeps the others, and is one change to undo", () => {
  const { sizes } = offersFor({ sizes: {} }, "wheels", [flat])[0].things[0];
  const edit = { do: "sizes", id: "wheels", sizes };
  const wheeled = edited(robot, { do: "size", id: "wheels", size: "wheel", mm: 65 }).gadget;
  const now = edited(wheeled, edit).gadget;
  assert.deepEqual(now.sizes.wheels, { wheel: 65, pack_long: 73, pack_wide: 62, pack_tall: 21 });
  assert.equal(offersFor(now, "wheels", [flat])[0].things[0].on, true);
  assert.equal(offersFor(now, "wheels", [flat])[1].things[0].on, false);
  assert.deepEqual([labelOf(edit), mergeOf(edit)], ["the wheels' size", null]);
  assert.match(edited(shortcutPad, { do: "sizes", id: "oled", sizes: { wide: 300 } }).problem, /20 to 45 mm/);
});
