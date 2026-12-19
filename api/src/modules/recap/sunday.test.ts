import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createRecaps } from "./recap.js";
import { createSaidStore, createSunday, sundayWindow, type SaidStore } from "./sunday.js";

const at = (iso: string) => new Date(iso);
const memory = (first: string | null = null): SaidStore & { saved: string[] } => {
  const saved: string[] = [];
  let kept = first;
  return { saved, load: async () => kept, save: async (key) => void (saved.push(key), (kept = key)) };
};

test("the Sunday recap's window opens at 19:00 London on a Sunday and shuts at 22:00, in winter and summer", () => {
  assert.deepEqual(sundayWindow(at("2026-11-29T18:59:00.000Z")), { key: "2026-11-29", state: "before" });
  assert.deepEqual(sundayWindow(at("2026-11-29T19:00:00.000Z")), { key: "2026-11-29", state: "open" });
  assert.deepEqual(sundayWindow(at("2026-11-29T21:59:00.000Z")), { key: "2026-11-29", state: "open" });
  assert.deepEqual(sundayWindow(at("2026-11-29T22:00:00.000Z")), { key: "2026-11-29", state: "after" });
  assert.deepEqual(sundayWindow(at("2026-11-30T19:30:00.000Z")), { key: "2026-11-30", state: "not sunday" });
  assert.equal(sundayWindow(at("2026-07-05T18:00:00.000Z")).state, "open");
  assert.equal(sundayWindow(at("2026-07-05T17:59:00.000Z")).state, "before");
});

test("due once from 19:00 Sunday with the week's recap and its key; said once, saved, and never due again that Sunday", async () => {
  const store = memory();
  let now = at("2026-11-29T18:30:00.000Z");
  const sunday = createSunday({ recaps: createRecaps({}, { now: () => now }), store, now: () => now });
  assert.deepEqual(await sunday.view(true), { due: null, said: null, waiting: "before" });
  now = at("2026-11-29T19:00:00.000Z");
  const open = await sunday.view(true);
  assert.equal(open.due?.key, "2026-11-29");
  assert.equal(open.due?.kind, "week");
  assert.equal(open.due?.sentences.length, 3);
  assert.equal(await sunday.said("2026-11-22"), false, "an old key");
  assert.equal(await sunday.said("2026-11-29"), true);
  assert.equal(await sunday.said("2026-11-29"), false, "a second time");
  assert.deepEqual(store.saved, ["2026-11-29"]);
  assert.deepEqual(await sunday.view(true), { due: null, said: "2026-11-29", waiting: "said" });
  now = at("2026-11-29T22:30:00.000Z");
  assert.equal(await sunday.said("2026-11-29"), false);
});

test("a key said before a restart stays said, and a file that can't be read stops it rather than risk saying it twice", async () => {
  const now = at("2026-11-29T19:10:00.000Z");
  const kept = createSunday({ recaps: createRecaps({}), store: memory("2026-11-29"), now: () => now });
  assert.equal((await kept.view(true)).waiting, "said");
  const facts: Array<Record<string, string | number>> = [];
  const broken = createSunday({ recaps: createRecaps({}), store: { load: async () => Promise.reject(new Error("bad")), save: async () => {} }, now: () => now, log: (one) => facts.push(one) });
  assert.deepEqual(await broken.view(true), { due: null, said: null, waiting: "unreadable" });
  assert.equal(await broken.said("2026-11-29"), false);
  assert.deepEqual(facts, [{ event: "unreadable" }]);
});

test("guest, bedtime and away hold it back; it's due again once the mode moves on, inside the window", async () => {
  let mode = "guest";
  const now = at("2026-11-29T19:10:00.000Z");
  const sunday = createSunday({ recaps: createRecaps({}), store: memory(), mode: () => mode, now: () => now });
  for (const quiet of ["guest", "bedtime", "away"]) {
    mode = quiet;
    assert.equal((await sunday.view(true)).waiting, "quiet", quiet);
  }
  for (const loud of ["normal", "gaming", "coding"]) {
    mode = loud;
    assert.notEqual((await sunday.view(true)).due, null, loud);
  }
});

test("the said file holds the day only, mode 600 in a 700 folder, and anything else in it is refused", async () => {
  const folder = await mkdtemp(join(tmpdir(), "recap-"));
  try {
    const path = join(folder, "recap", "said.json");
    const store = createSaidStore(path);
    assert.equal(await store.load(), null);
    await store.save("2026-11-29");
    assert.deepEqual(JSON.parse(await readFile(path, "utf8")), { said: "2026-11-29" });
    assert.equal((await stat(path)).mode & 0o777, 0o600);
    assert.equal((await stat(join(folder, "recap"))).mode & 0o777, 0o700);
    assert.equal(await store.load(), "2026-11-29");
    for (const bad of ["{}", "[]", '{"said":"Sunday"}', "not json"]) {
      await writeFile(path, bad);
      await assert.rejects(store.load(), bad);
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("the recap that's due carries one line of what Phil used most that week, read for the week's own days; left out when it fails or has nothing", async () => {
  const now = at("2026-11-29T19:10:00.000Z");
  const asked: string[] = [];
  const sunday = createSunday({ recaps: createRecaps({}, { now: () => now }), store: memory(), now: () => now, used: async (from, to) => (asked.push(`${from} ${to}`), "What you used most: Travel in the app, 3 times.") });
  const due = (await sunday.view(true)).due;
  assert.equal(due?.used, "What you used most: Travel in the app, 3 times.");
  assert.deepEqual(asked, [`${due?.facts.from} 2026-11-29`]);
  assert.equal(due?.facts.from, "2026-11-23");
  for (const used of [async () => null, async () => Promise.reject(new Error("unreadable"))]) assert.equal((await createSunday({ recaps: createRecaps({}, { now: () => now }), store: memory(), now: () => now, used }).view(true)).due?.used, null);
  assert.equal((await createSunday({ recaps: createRecaps({}, { now: () => now }), store: memory(), now: () => now }).view(true)).due?.used, null);
  const guest = createSunday({ recaps: createRecaps({}, { now: () => now }), store: memory(), now: () => now, mode: () => "guest", used: async () => { throw new Error("never asked with guests here"); } });
  assert.deepEqual(await guest.view(true), { due: null, said: null, waiting: "quiet" });
});
