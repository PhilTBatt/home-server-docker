import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openPageNames, openPages } from "./ids.js";
import { createOpens } from "./opens.js";
import { usedLine } from "./used.js";
import { wallTitles } from "./wall.js";

test("the line names the app's page and the wall's page opened most, with how often; Home, tiles, views and sheets don't count, and nothing opened is no line", () => {
  assert.equal(usedLine({ home: 90, "tile:train": 40, travel: 23, "travel/now": 23, lists: 5, "wall:train": 9, "wall:server": 2 }, wallTitles), "What you used most: Travel in the app, 23 times, and Your trains on the wall, 9 times.");
  assert.equal(usedLine({ lists: 2, deals: 2 }, wallTitles), "What you used most: Deals in the app, twice.", "a tie goes to the name first in the alphabet");
  assert.equal(usedLine({ "wall:explorer": 1 }, wallTitles), "What you used most: What's out there on the wall, once.");
  for (const none of [{}, { home: 4, "tile:bins": 2, "sheet:find-sheet": 1, "wall:nowhere": 3 }] as Record<string, number>[]) assert.equal(usedLine(none, wallTitles), null);
  assert.deepEqual(Object.keys(openPageNames).sort(), Object.keys(openPages).sort());
});

test("a week's counts add up the days from Monday to today and no others", async () => {
  const opens = createOpens({ file: join(await mkdtemp(join(tmpdir(), "opens-")), "app-opens.json") });
  await opens.add({ travel: 2, "wall:train": 1 }, new Date("2026-11-22T12:00:00.000Z"));
  await opens.add({ travel: 3 }, new Date("2026-11-23T12:00:00.000Z"));
  await opens.add({ travel: 1, "wall:train": 4 }, new Date("2026-11-29T12:00:00.000Z"));
  assert.deepEqual(await opens.between("2026-11-23", "2026-11-29"), { travel: 4, "wall:train": 4 });
  assert.deepEqual(await opens.between("2026-12-01", "2026-12-07"), {});
});
