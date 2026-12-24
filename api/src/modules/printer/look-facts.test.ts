import assert from "node:assert/strict";
import { test } from "node:test";
import type { Spool } from "../filament/stock.js";
import { cameraPicture } from "./fixtures.js";
import { bedOf, gramsLeftNow, printerFacts } from "./look-facts.js";
import { liveRig, type PrinterRig } from "./test-rig.js";
import { printerWallPage } from "./view.js";

const spool = (on: string | null): Spool => ({ id: "0000000a", type: "PLA", colour: { name: "Orange", hex: "#FF8800" }, brand: null, pricePence: null, bought: null, shop: null, gramsNew: 1000, gramsLeft: 412, boxed: false, since: "2026-12-01T10:00:00.000Z", on, toldOut: false, added: "2026-12-01T10:00:00.000Z", uses: [] });

async function printing(rig: PrinterRig, layers: number, until: number): Promise<void> {
  rig.standIn.startPrint("hook", "finish", layers);
  for (let steps = 0; steps < 90 && (rig.parts.watch.facts().link?.printer?.layer ?? 0) < until; steps++) {
    rig.standIn.step();
    rig.standIn.cameraFrame(cameraPicture(0));
    await rig.tick(1000);
  }
}

test("everything the wall shows about a print comes from one read: both temperatures always, the camera's own time, his looks and worries, and what's on the reel", async () => {
  const rig = await liveRig("developer", { watch: { everyMinutes: 5, fromLayer: 1, mostADay: 150 } });
  await printing(rig, 40, 4);
  const place = rig.parts.link?.view().printer?.external?.active === true ? "external" : "ams-0-0";
  const stock = { spools: () => [spool("external"), spool("ams-0-0"), spool("ams-0-1"), spool("ams-0-2"), spool("ams-0-3")] };
  const facts = await printerFacts({ printer: rig.parts, stock });
  assert.equal(facts.live, true);
  assert.equal(facts.now?.state, "printing");
  assert.ok(facts.now !== null && facts.now.nozzle.now !== null && facts.now.bed.now !== null, "both temperatures while nothing's heating");
  assert.deepEqual(printerWallPage(rig.parts.watch.facts(), false).temps, [], "the old page still only shows them when they're off");
  assert.ok(facts.camera?.live === true && facts.camera.at !== null && facts.camera.last === null);
  assert.equal(facts.bed, bedOf.side);
  assert.ok(facts.lapseCount >= 1 && facts.lapse === null, "pictures are counted while it prints and played only once it's over");
  assert.equal(facts.spool, null, `the print's grams aren't known, so nothing is worked out for ${place}`);
  assert.equal(facts.shape, null, "no file of the hub's is running");
  assert.deepEqual([facts.watch?.looks, facts.watch?.worried, facts.watch?.everyMinutes, facts.watch?.verdict], [0, 0, 5, null]);
  for (const judged of [{ verdict: "fine", sure: 0.9 }, { verdict: "failed", kind: "spaghetti", sure: 0.5 }, { verdict: "failed", kind: "spaghetti", sure: 0.9 }] as const) {
    let look = rig.parts.watcher?.take() ?? null;
    for (let turns = 0; turns < 400 && look === null; turns++) {
      rig.standIn.cameraFrame(cameraPicture(turns % 3));
      await rig.tick(1000);
      look = rig.parts.watcher?.take() ?? null;
    }
    assert.ok(look !== null);
    await rig.parts.watcher?.verdict(look.look, judged);
  }
  const after = (await printerFacts({ printer: rig.parts, stock })).watch;
  assert.deepEqual([after?.looks, after?.worried, after?.verdict, after?.kind, after?.since], [3, 1, "failed", "spaghetti", null], "only a worry he was sure of counts");
});

test("what's left on the reel is worked out from the slicer's grams, never from the printer's own percent", () => {
  assert.deepEqual([gramsLeftNow(412, 86, 64), gramsLeftNow(412, 86, 0), gramsLeftNow(20, 86, 100), gramsLeftNow(412, null, 64), gramsLeftNow(412, 86, null)], [357, 412, 0, null, null]);
});

test("with the line down there's no print to show, and why is one of the hub's own kinds", async () => {
  const rig = await liveRig("developer");
  rig.facts.shut = true;
  const facts = await printerFacts({ printer: rig.parts });
  assert.deepEqual([facts.live, facts.now, facts.why, facts.camera, facts.watch], [false, null, "locked", null, null]);
});
