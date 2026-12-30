import assert from "node:assert/strict";
import { test } from "node:test";
import type { LookAsk, LookPage } from "../look/types.js";
import { mazeLook, timeWords } from "./maze.js";

const ask: LookAsk = { tab: null, guest: false, now: new Date("2026-12-29T18:00:00Z"), picked: null };

test("the page says the best time and how to play, and tells a guest the Nunchuk's off", async () => {
  const page = (await mazeLook({ best: () => 83_450 })?.(ask)) as LookPage;
  const [{ body }] = page.tabs;
  assert.deepEqual([body?.kick, body?.big, body?.draw, body?.rows.map(([on]) => on)], ["Best time 1:23.4", "Marble maze", { kind: "maze" }, ["Tap Z", "Z on the other", "Tap C"]]);
  const guest = (await mazeLook({ best: () => null })?.({ ...ask, guest: true })) as LookPage;
  assert.deepEqual([guest.tabs[0].body?.kick, guest.tabs[0].body?.rows, guest.tabs[0].body?.sub.includes("off while guests are here")], ["No best time yet", [], true]);
  assert.equal(mazeLook({}), undefined);
  assert.deepEqual([0, 9_999, 60_000].map(timeWords), ["0:00.0", "0:09.9", "1:00.0"]);
});
