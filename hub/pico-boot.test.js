// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bootMostMs, families, flashStart, mostFlash, pageBytes, putPython, sectorBytes, sectorsOf } from "./pico-boot.js";
import { bootPico, uf2 } from "./pico-boot-rig.js";

const pages = (/** @type {number[]} */ list) => list.map((at) => ({ at: flashStart + at, bytes: new Uint8Array(pageBytes).map((_, one) => (at / pageBytes + one * 7) & 0xff) }));
const places = [0, 256, 512, sectorBytes, sectorBytes * 3 + 256, sectorBytes * 40];
const failed = { why: "failed" };

test("the file is read a sector at a time, for this chip only, and one that's cut short, for the other board, over the end or not one at all is refused", () => {
  const file = uf2("rp2040", pages(places));
  assert.deepEqual(sectorsOf(file, "rp2040").map((one) => one.at - flashStart), [0, sectorBytes, sectorBytes * 3, sectorBytes * 40]);
  const [first] = sectorsOf(file, "rp2040");
  assert.deepEqual([first.bytes[1], first.bytes[256], first.bytes[768]], [7, 1, 0xff]);
  assert.throws(() => sectorsOf(file, "rp2350"), failed);
  assert.throws(() => sectorsOf(file.slice(0, -100), "rp2040"), failed);
  assert.throws(() => sectorsOf(new ArrayBuffer(0), "rp2040"), failed);
  assert.throws(() => sectorsOf(new ArrayBuffer(1024), "rp2040"), failed);
  assert.throws(() => sectorsOf(uf2("rp2040", pages([sectorBytes])), "rp2040"), failed, "with nothing at the start it would never run");
  assert.throws(() => sectorsOf(uf2("rp2040", pages([0, mostFlash])), "rp2040"), failed);
  assert.throws(() => sectorsOf(uf2("rp2040", [{ at: flashStart - 256, bytes: new Uint8Array(256) }]), "rp2040"), failed);
  const both = Buffer.concat([Buffer.from(uf2("rp2350", pages([0]))), Buffer.from(uf2("rp2350", pages([512]), 0xe48bff57))]);
  assert.equal(sectorsOf(new Uint8Array(both).buffer, "rp2350").length, 1, "the Pico 2's extra block for its boot ROM isn't flash to write");
  assert.notEqual(families.rp2040, families.rp2350);
});

for (const chip of /** @type {const} */ (["rp2040", "rp2350"])) {
  test(`a ${chip} gets every byte, over what was there, keeps the rest of its flash, and restarts into it`, async () => {
    const pico = bootPico(chip);
    pico.flash.fill(0x5a);
    /** @type {number[]} */
    const shares = [];
    await putPython(pico.device, chip, uf2(chip, pages(places)), (share) => shares.push(share));
    for (const page of pages(places)) assert.deepEqual([...pico.flash.subarray(page.at - flashStart, page.at - flashStart + pageBytes)], [...page.bytes]);
    assert.equal(pico.flash[768], 0xff);
    assert.equal(pico.flash[sectorBytes * 2], 0x5a, "a sector the file doesn't fill is left, so files saved on it stay");
    assert.deepEqual([pico.restarted, pico.device.opened, shares], [true, false, [0.25, 0.5, 0.75, 1]]);
  });
}

test("the first sector goes first and comes back last, so a lead pulled part way leaves a Pico that still waits for a file", async () => {
  const pico = bootPico("rp2040", { goneAfter: 9 });
  pico.flash.fill(0x5a);
  await assert.rejects(putPython(pico.device, "rp2040", uf2("rp2040", pages(places))), { why: "lost" });
  assert.equal(pico.flash.subarray(0, sectorBytes).every((byte) => byte === 0xff), true);
  assert.notDeepEqual([...pico.flash.subarray(sectorBytes, sectorBytes + 4)], [0x5a, 0x5a, 0x5a, 0x5a]);
  assert.deepEqual([pico.restarted, pico.device.opened], [false, false]);
});

test("flash that doesn't read back as it was sent is said, and it isn't restarted into; one that can't be opened is said too", async () => {
  const worn = bootPico("rp2040", { stuckAt: sectorBytes + 3 });
  await assert.rejects(putPython(worn.device, "rp2040", uf2("rp2040", pages(places))), { why: "failed" });
  assert.deepEqual([worn.restarted, worn.device.opened], [false, false]);
  const taken = bootPico("rp2040", { taken: true });
  await assert.rejects(putPython(taken.device, "rp2040", uf2("rp2040", pages(places))), { why: "taken" });
  assert.equal(taken.device.opened, false);
});

test("a boot code that stops answering is given up on and let go of, not waited for", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const pico = bootPico("rp2040", { quietAfter: 5 });
  const going = assert.rejects(putPython(pico.device, "rp2040", uf2("rp2040", pages(places))), { why: "stuck" });
  for (let go = 0; go < 20; go += 1) await new Promise((done) => setImmediate(done));
  t.mock.timers.tick(bootMostMs);
  await going;
  assert.equal(pico.device.opened, false);
});
