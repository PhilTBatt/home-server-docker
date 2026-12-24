// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

/**
 * @typedef {typeof import("./src/circuits/ratings.js")} Ratings
 * @typedef {typeof import("./src/circuits/model.js")} Model
 * @typedef {typeof import("./src/circuits/units.js")} Units
 */

const here = new URL(".", import.meta.url).pathname;

/**
 * @param {string} entry
 * @returns {Promise<any>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/** @type {Ratings} */
const { ratings, ledLimit, pinLevel } = await bundled("./src/circuits/ratings.ts");
/** @type {Model} */
const model = await bundled("./src/circuits/model.ts");
/** @type {Units} */
const units = await bundled("./src/circuits/units.ts");
const runnerSource = readFileSync(new URL("./src/circuits/runner.ts", import.meta.url), "utf8");
const ratingsSource = readFileSync(new URL("./src/circuits/ratings.ts", import.meta.url), "utf8");
const notes = readFileSync(new URL("../docs/circuits.md", import.meta.url), "utf8");
const ids = Object.keys(ratings);

test("there is a rating for every limit the studio enforces", () => {
  for (const id of ["ledMaxAmps", "ledWarnAmps", "resistorWatts", "pinMaxAmps", "pinsTotalAmps", "pico3v3Amps", "npnMaxAmps", "capReverseVolts", "buzzerMaxAmps", "motorStallAmps", "breadboardAmps", "usbAmps"]) {
    assert.ok(ids.includes(id), id);
  }
  assert.ok(ids.length >= 20);
});

for (const id of ids) {
  const rating = /** @type {Record<string, import("./src/circuits/ratings.js").Rating>} */ (ratings)[id];
  test(`rating ${id} is well formed, sourced and used by the runner`, () => {
    assert.equal(rating.id, id);
    assert.ok(Number.isFinite(rating.value) && rating.value > 0);
    assert.ok(rating.unit.length > 0);
    assert.match(rating.words, /^[A-Z0-9].*\.$/);
    assert.doesNotMatch(rating.words, /!/);
    if (rating.confirmed) {
      assert.ok(rating.source !== null);
      assert.doesNotMatch(rating.words, /typical/i);
    } else {
      assert.match(rating.words, /typical/i);
    }
    if (rating.source !== null) {
      assert.match(rating.source.url, /^https:\/\/[a-z0-9.-]+\//);
      assert.ok(rating.source.title.length > 5);
      assert.ok(notes.includes(rating.source.url), `docs/circuits.md links ${rating.source.url}`);
    }
    const direct = runnerSource.includes(`ratings.${id}.`) || runnerSource.includes(`"${id}"`);
    const throughHelper = ratingsSource.split("export function").slice(1).some((body) => body.includes(`ratings.${id}`) && runnerSource.includes(`${body.trim().split("(")[0]}(`));
    assert.ok(direct || throughHelper, `${id} is used by runner.ts`);
    assert.ok(notes.includes(`\`${id}\``), `docs/circuits.md lists ${id}`);
  });
}

test("unconfirmed ratings have no source or one that is not a maker's datasheet", () => {
  const loose = ids.map((id) => /** @type {Record<string, import("./src/circuits/ratings.js").Rating>} */ (ratings)[id]).filter((rating) => !rating.confirmed);
  assert.deepEqual(loose.map((rating) => rating.id).sort(), ["breadboardAmps", "capReverseVolts", "lcdMinVolts", "shortOhms", "stripMinVolts"]);
  assert.equal(ratings.shortOhms.source, null);
  for (const rating of loose) if (rating.source !== null) assert.match(rating.source.url, /wikipedia\.org|sparkfun\.com|adafruit\.com/);
});

test("the values are the ones the sources give", () => {
  assert.equal(ratings.ledMaxAmps.value, 0.03);
  assert.equal(ratings.ledMaxAmpsWhite.value, 0.025);
  assert.equal(ratings.ledWarnAmps.value, 0.02);
  assert.equal(ratings.resistorWatts.value, 0.25);
  assert.equal(ratings.pinMaxAmps.value, 0.012);
  assert.equal(ratings.pinsTotalAmps.value, 0.05);
  assert.equal(ratings.pinMaxVolts.value, 3.8);
  assert.equal(ratings.pinBelowGroundVolts.value, 0.5);
  assert.equal(ratings.pico3v3Amps.value, 0.3);
  assert.equal(ratings.usbAmps.value, 0.5);
  assert.equal(ratings.npnMaxAmps.value, 0.5);
  assert.equal(ratings.npnMaxWatts.value, 0.625);
  assert.equal(ratings.nmosMaxAmps.value, 47);
  assert.equal(ratings.diodeMaxAmps.value, 0.3);
  assert.equal(ratings.buzzerMaxAmps.value, 0.03);
  assert.equal(ratings.buzzerMaxVolts.value, 7);
  assert.equal(ratings.breadboardAmps.value, 1);
});

test("the ratings agree with the model's own electrics", () => {
  assert.equal(ratings.stripAmpsEach.value, model.stripElectrics.fullAmpsEach);
  assert.equal(ratings.pico3v3Amps.value, model.picoElectrics.out3v3.limit);
  assert.equal(ratings.usbAmps.value, model.picoElectrics.vbus.limit);
  assert.ok(model.picoElectrics.pinVolts < ratings.pinMaxVolts.value);
  assert.ok(model.buzzer.soundsAbove < ratings.buzzerMaxVolts.value);
  assert.ok(Math.abs(6 / model.models.motor.ohms - ratings.motorStallAmps.value) < 0.01);
  assert.ok(model.stripElectrics.volts > ratings.stripMinVolts.value);
});

test("a white LED has its own lower limit", () => {
  assert.equal(ledLimit("white").id, "ledMaxAmpsWhite");
  assert.equal(ledLimit("red").id, "ledMaxAmps");
  assert.equal(ledLimit(undefined).id, "ledMaxAmps");
});

test("a pin reads high at 2 V, low at 0.8 V and keeps its last answer in between", () => {
  assert.equal(pinLevel(3.3, 0), 1);
  assert.equal(pinLevel(2, 0), 1);
  assert.equal(pinLevel(1.99, 0), 0);
  assert.equal(pinLevel(1.99, 1), 1);
  assert.equal(pinLevel(0.81, 1), 1);
  assert.equal(pinLevel(0.8, 1), 0);
  assert.equal(pinLevel(0, 1), 0);
  assert.equal(pinLevel(1.4, 0), 0);
  assert.equal(pinLevel(1.4, 1), 1);
});

test("numbers are said in friendly units", () => {
  assert.equal(units.ampsWords(0.014), "14 mA");
  assert.equal(units.ampsWords(0.0211), "21 mA");
  assert.equal(units.ampsWords(1.2), "1.2 A");
  assert.equal(units.ampsWords(0.00003), "0.03 mA");
  assert.equal(units.ampsWords(0.0000075), "7.5 µA");
  assert.equal(units.ampsWords(0), "0 mA");
  assert.equal(units.ampsWords(Number.NaN), "0 mA");
  assert.equal(units.ampsWords(-0.3), "-300 mA");
  assert.equal(units.voltsWords(2.1), "2.1 V");
  assert.equal(units.voltsWords(3.3), "3.3 V");
  assert.equal(units.voltsWords(9), "9 V");
  assert.equal(units.voltsWords(0.0001), "0 V");
  assert.equal(units.voltsWords(0.021), "21 mV");
  assert.equal(units.voltsWords(-0.0086), "-8.6 mV");
  assert.equal(units.voltsWords(0.1047), "0.1 V");
  assert.equal(units.ampsWords(0.0000000034), "0 mA");
  assert.equal(units.wattsWords(0.0000081), "8.1 µW");
  assert.equal(units.wattsWords(0.3), "0.3 W");
  assert.equal(units.wattsWords(0.25), "0.25 W");
  assert.equal(units.wattsWords(0.042), "42 mW");
  assert.equal(units.wattsWords(8.4), "8.4 W");
  assert.equal(units.wattsWords(0), "0 W");
  assert.equal(units.ohmsWords(4700), "4.7 kΩ");
  assert.equal(units.ohmsWords(330), "330 Ω");
  assert.equal(units.percentWords(0.256), "26%");
  assert.equal(units.tidy(123.6), "124");
});
