// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { hold, most, near, taps } from "./drive-nunchuk-rig.js";

const everything = `
def move(now):
    fore = lean(now, 2, 25) + lean(now, 3, -60)
    x = 1 if between(now, 5.2, 5.6) else 0
    y = 1 if between(now, 8.1, 8.3) else -1 if between(now, 8.5, 8.7) else 0
    c = between(now, 6.15, 6.35) or between(now, 6.5, 7.7) or between(now, 7.9, 8.9)
    return fore, lean(now, 4, 25), 0, x, y, c, now > 1.5 and not between(now, 5.7, 5.9)
bus, pad = play(move, 9.1`;

for (const [name, more] of Object.entries({ "a real one held upright": "", "a copy held flat, with its own middle and reach, that answers slowly": ", copy=True, grip=wires.FLAT" })) {
  test(`${name}: pushing drives, leaning slides, the thumb stick turns, Z is held to go, and C taps, holds and changes the speed`, () => {
    const run = hold(`${everything}${more})\nprint([data for address, data in bus.log[:3]])`);
    assert.equal(run.error, null, run.error ?? "");
    const { seen } = run;
    assert.equal(run.said[0], "[b'\\xf0U', b'\\xfb\\x00', b'\\xf0U']", "started without the encryption");
    assert.equal(seen.some((one) => one.go && one.at < 1.5), false);
    assert.deepEqual([near(seen, 1.7).go, near(seen, 5.8).go, near(seen, 6.1).go], [true, false, true]);
    assert.ok(near(seen, 2.5).drive > 0.35 && near(seen, 2.5).drive < 0.6, `push ${near(seen, 2.5).drive}`);
    assert.equal(near(seen, 3.5).drive, -1);
    assert.ok(near(seen, 4.5).slide > 0.35 && near(seen, 4.5).slide < 0.6, `lean ${near(seen, 4.5).slide}`);
    assert.ok(Math.abs(most(seen, "slide", 1.5, 3.9)) < 0.05 && Math.abs(most(seen, "drive", 4.05, 9)) < 0.05, "one doesn't leak into the other");
    assert.equal(near(seen, 5.4).spin, 1);
    assert.equal(most(seen, "spin", 1.5, 5), 0);
    assert.deepEqual(taps(seen), [1, 2, 8, 4]);
  });
}

const crooked = `
def move(now):
    fore = lean(now, 2, 25) + lean(now, 4, -20) + lean(now, 5, 20)
    side = lean(now, 3, 25) + lean(now, 5.5, -20)
    return fore, side, 90 * ease(now, 7, 7.8) - 90 * ease(now, 8.4, 9.2) + 90 * ease(now, 9.7, 10.5), 0, 0, False, now > 1.5 and not between(now, 9.4, 10.8)
mount = wires.times(wires.turn(0, 40), wires.turn(2, 70))
bus, pad = play(move, 10.8, mount=mount`;

for (const [name, more] of Object.entries({ "a MotionPlus in its lead": "plus=True", "an MPU-6050 on its wires": "gyro=True" })) {
  test(`${name}, held against it crooked: twisting it turns the robot the same way, and leaning it doesn't`, () => {
    const run = hold(`${crooked}, ${more})\nprint(pad.plus, pad.gyro, [data for address, data in bus.log if address == 0x53])`);
    assert.equal(run.error, null, run.error ?? "");
    assert.equal(run.said[0], more === "plus=True" ? "True None [b'\\xf0U', b'\\xfe\\x05']" : "False 104 [b'\\xf0U']");
    assert.ok(most(run.seen, "spin", 7, 8) > 0.4, `clockwise ${most(run.seen, "spin", 7, 8)}`);
    assert.ok(most(run.seen, "spin", 8.4, 9.3) < -0.4, `the other way ${most(run.seen, "spin", 8.4, 9.3)}`);
    assert.equal(most(run.seen, "spin", 9.6, 10.8), 0, "only while Z is held");
    assert.ok(Math.abs(most(run.seen, "spin", 1.5, 6.8)) < 0.08, `leaning only ${most(run.seen, "spin", 1.5, 6.8)}`);
    assert.ok(near(run.seen, 2.5).drive > 0.35 && near(run.seen, 3.5).slide > 0.35);
  });
}
