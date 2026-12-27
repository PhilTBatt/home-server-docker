// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { ahead, beamWide, bounced, hear, hit } from "./drive-pretend-ears.js";
import { room, things } from "./drive-pretend-room.js";

const even = () => 0.5;
const thing = (/** @type {string} */ id) => /** @type {import("./drive-pretend-room.js").Thing} */ (things.find((one) => one.id === id));

test("a wall square on is heard at its distance from the sensor, not from the middle of the robot", () => {
  const mm = hear({ x: -900, y: -900, turn: 180 }, 0, even);
  assert.ok(Math.abs(Number(mm) - (400 - ahead)) <= 2, String(mm));
});

test("it's a cone: something off to one side is heard as if it were ahead", () => {
  const leg = thing("bed-leg-2");
  const at = { x: leg.x - 75, y: leg.y - 420, turn: 0 };
  assert.ok(hit(at.x, at.y + ahead, 0, 1).far > 1000, "straight ahead there's nothing near");
  const mm = Number(hear(at, 0, even));
  assert.ok(mm > 300 && mm < 360, String(mm));
  assert.ok(Number(hear({ ...at, x: leg.x - 330 }, 0, even)) > 600, "but not from well outside it");
  assert.ok(beamWide >= 15);
});

test("the blanket and the cushion give nothing back, and the rucksack only from close by", () => {
  const blanket = thing("blanket");
  assert.equal(bounced(blanket.x + 300, blanket.y, 270), null);
  const near = hear({ x: 0, y: 860, turn: 270 }, 0, even);
  assert.ok(near === null || near > 700, `it hears past the blanket: ${near}`);
  const bag = thing("rucksack");
  const close = hear({ x: bag.x + 40, y: bag.y - 330, turn: -12 }, 0, even);
  assert.ok(Number(close) > 100 && Number(close) < 260, String(close));
  const away = hear({ x: bag.x + 10, y: bag.y - 900, turn: 0 }, 0, even);
  assert.ok(away === null || away > 800, `from further off it's missed: ${away}`);
});

test("a wall at a slant isn't heard where it is", () => {
  const drawers = thing("drawers");
  const x = drawers.x - drawers.w / 2 - 320;
  const straight = Number(hear({ x, y: drawers.y, turn: 90 }, 0, even));
  assert.ok(Math.abs(straight - (320 - ahead)) <= 3, String(straight));
  const face = hit(x + ahead * Math.sin((140 * Math.PI) / 180), drawers.y + 100 + ahead * Math.cos((140 * Math.PI) / 180), Math.sin((140 * Math.PI) / 180), Math.cos((140 * Math.PI) / 180)).far;
  const slant = hear({ x, y: drawers.y + 100, turn: 140 }, 0, even);
  assert.ok(slant === null || Math.abs(slant - face) > 60, `heard ${slant}, really ${Math.round(face)}`);
  let round = 0;
  for (let turn = 0; turn < 360; turn += 2) {
    const angle = (turn * Math.PI) / 180;
    const echo = bounced(0, 0, turn);
    if (echo !== null && echo.loud > 0 && echo.far > hit(0, 0, Math.sin(angle), Math.cos(angle)).far + 100) round += 1;
  }
  assert.ok(round >= 5 && round < 120, `${round} of 180 ways come back by way of something else, so they sound too far`);
});

test("a missed ping says nothing, and nothing's ever said past four metres or as a fraction", () => {
  assert.equal(hear({ x: 0, y: 0, turn: 0 }, 0, () => 0), null);
  let nothing = 0;
  for (let turn = 0; turn < 360; turn += 5) {
    for (const a of [-45, 0, 45]) {
      const mm = hear({ x: 0, y: 0, turn }, a, even);
      if (mm === null) nothing += 1;
      else assert.ok(Number.isInteger(mm) && mm >= 20 && mm <= 4000, String(mm));
    }
  }
  assert.ok(nothing > 0 && nothing < 108, `${nothing} of 216 silent`);
  assert.ok(room.front - room.back < 4000);
});
