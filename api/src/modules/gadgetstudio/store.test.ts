import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { measures, most, partIds, readGadget } from "./format.js";
import { gadgetStudioPersonal } from "./privacy.js";
import { createGadgetStudioStore, GadgetsFileBad, gadgetsFileMostBytes, GadgetsFull, mostGadgets, readGadgetsFile, Stale } from "./store.js";
import { example, ids } from "./test-kit.js";

const at = new Date("2026-12-28T12:00:00.000Z");
const later = new Date("2026-12-28T12:05:00.000Z");

async function made(options: { save?: (file: string, text: string) => Promise<void> } = {}) {
  const file = join(await mkdtemp(join(tmpdir(), "gadget-studio-")), "deep", "gadget-studio.json");
  const notes: string[] = [];
  const store = createGadgetStudioStore({ file, newId: ids(), save: options.save, note: (facts, line) => void notes.push(`${JSON.stringify(facts)} ${line}`) });
  return { file, store, notes };
}

test("a gadget is kept in one private file, written whole, and read back the same after a restart", async () => {
  const { file, store } = await made();
  const saved = await store.add(example(), at);
  assert.deepEqual(saved, { id: "00000001", name: "Example pad", rev: 1, changed: "2026-12-28T12:00:00.000Z", by: "phone", gadget: example() });
  assert.deepEqual([(await stat(file)).mode & 0o777, (await stat(dirname(file))).mode & 0o777], [0o600, 0o700]);
  assert.deepEqual(await readdir(dirname(file)), ["gadget-studio.json"]);
  const again = createGadgetStudioStore({ file });
  assert.deepEqual(await again.get("00000001"), saved);
  assert.deepEqual(await again.list(), [{ id: "00000001", name: "Example pad", rev: 1, changed: "2026-12-28T12:00:00.000Z", parts: 2 }]);
});

test("a save with an old rev is refused with the copy that's there, and saves sent at once are done one at a time", async () => {
  const { store } = await made();
  await store.add(example(), at);
  const both = await Promise.allSettled([store.save("00000001", example("Example two"), 1, later), store.save("00000001", example("Example three"), 1, later)]);
  assert.deepEqual(both.map((one) => one.status), ["fulfilled", "rejected"]);
  const stale = (both[1] as PromiseRejectedResult).reason as Stale;
  assert.deepEqual([stale instanceof Stale, stale.current.rev, stale.current.name], [true, 2, "Example two"]);
  assert.equal(await store.save("0000000f", example(), 1, later), null);
});

test("a save sent twice makes one, and a late second one never undoes what's been changed since", async () => {
  const { store } = await made();
  const first = await store.add(example(), at, "aaaaaaaa");
  assert.deepEqual(await store.add(example(), later, "aaaaaaaa"), first);
  assert.equal((await store.add(example("Example edited"), later, "aaaaaaaa")).rev, 2);
  assert.equal((await store.add(example(), later, "aaaaaaaa")).name, "Example edited");
  assert.equal((await store.list()).length, 1);
});

test("the list takes 30 and no more, and 30 of the biggest gadgets there can be still make a file that reads", async () => {
  const { store, file } = await made();
  const biggest = { ...example("E".repeat(most.name)), parts: partIds.filter((id) => id !== "door"), sizes: Object.fromEntries(partIds.map((id) => [id, Object.fromEntries(measures[id].map((one) => [one.size, one.most - 0.1]))])), copies: { circuit: { id: "0000000a", rev: 999999 }, design: { id: "0000000b", rev: 999999 } } };
  const read = readGadget(biggest);
  if ("problem" in read) return assert.fail(read.problem);
  assert.ok(JSON.stringify(read.gadget).length <= most.jsonBytes);
  for (let n = 0; n < mostGadgets; n += 1) await store.add(read.gadget, at);
  await assert.rejects(store.add(example("Example over"), at), GadgetsFull);
  const text = await readFile(file, "utf8");
  assert.ok(Buffer.byteLength(text) < gadgetsFileMostBytes);
  assert.equal(readGadgetsFile(text)?.gadgets.length, mostGadgets);
});

test("a file with anything wrong in it isn't read in part, shows empty, refuses every change and is never written over until it's forgotten", async () => {
  const good = { id: "0000000a", name: "Example pad", rev: 3, changed: "2026-12-28T12:00:00.000Z", by: "phone", gadget: example() };
  assert.equal(readGadgetsFile(JSON.stringify({ v: 1, gadgets: [good] }))?.gadgets.length, 1);
  for (const wrong of [{ v: 2, gadgets: [] }, { v: 1, gadgets: [good, good] }, { v: 1, gadgets: [{ ...good, name: "Another" }] }, { v: 1, gadgets: [{ ...good, rev: 0 }] }, { v: 1, gadgets: [{ ...good, gadget: { ...example(), more: 1 } }] }, { v: 1, gadgets: [], more: 1 }]) assert.equal(readGadgetsFile(JSON.stringify(wrong)), null, JSON.stringify(wrong).slice(0, 80));
  const { file, store, notes } = await made();
  await store.add(example(), at);
  await writeFile(file, "{ not json");
  const broken = createGadgetStudioStore({ file, note: (_facts, line) => void notes.push(line) });
  assert.deepEqual([await broken.list(), await broken.get("00000001")], [[], null]);
  for (const change of [() => broken.add(example(), at), () => broken.save("00000001", example(), 1, at), () => broken.remove("00000001"), () => broken.all()]) await assert.rejects(change(), GadgetsFileBad);
  assert.deepEqual([await readFile(file, "utf8"), notes.length], ["{ not json", 1]);
  assert.deepEqual({ ...(await gadgetStudioPersonal(broken, file).count(at)) }, { items: null, unit: "gadgets", bytes: 10, oldest: null });
  await broken.forget();
  assert.deepEqual(await broken.all(), []);
});

test("a change that can't be saved is thrown and nothing in memory changes", async () => {
  let fails = false;
  const { store } = await made({ save: async () => { if (fails) throw new Error("disk full"); } });
  await store.add(example(), at);
  fails = true;
  await assert.rejects(store.save("00000001", example("Example two"), 1, later), /disk full/);
  await assert.rejects(store.remove("00000001"), /disk full/);
  await assert.rejects(store.forget(), /disk full/);
  assert.deepEqual((await store.list()).map((one) => [one.name, one.rev]), [["Example pad", 1]]);
});

test("Forget lists what's held in plain words, counts it and empties it through the store itself", async () => {
  const { file, store, notes } = await made();
  await store.add(example(), later);
  await store.add(example("Example two"), at);
  const row = gadgetStudioPersonal(store, file);
  const count = await row.count(at);
  assert.deepEqual([row.id, count.items, count.unit, count.oldest, count.bytes], ["gadget-studio", 2, "gadgets", "2026-12-28T12:00:00.000Z", (await stat(file)).size]);
  assert.equal(await row.forget?.(at), "forgot");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { v: 1, gadgets: [] });
  assert.doesNotMatch(notes.join("\n"), /Example/);
});
