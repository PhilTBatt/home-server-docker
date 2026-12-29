import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { measures, most, partIds, readGadget } from "./format.js";
import { gadgetStudioPersonal } from "./privacy.js";
import { createGadgetStudioStore, GadgetsFileBad, gadgetsFileMostBytes, GadgetsFull, mostGadgets, readGadgetsFile, robotsFileOf, Stale } from "./store.js";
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
  const biggest = { ...example("E".repeat(most.name)), parts: partIds.filter((id) => !["door", "wheels", "phone"].includes(id)), sizes: Object.fromEntries(partIds.map((id) => [id, Object.fromEntries(measures[id].map((one) => [one.size, one.most - 0.1]))])), copies: { circuit: { id: "0000000a", rev: 999999 }, design: { id: "0000000b", rev: 999999 } } };
  const read = readGadget(biggest);
  if ("problem" in read) return assert.fail(read.problem);
  assert.ok(JSON.stringify(read.gadget).length <= most.jsonBytes);
  for (let n = 0; n < mostGadgets; n += 1) await store.add(read.gadget, at);
  await assert.rejects(store.add(example("Example over"), at), GadgetsFull);
  const text = await readFile(robotsFileOf(file), "utf8");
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

const robot = (name = "Example robot") => example(name, ["wheels", "phone"]);
const namesIn = async (file: string) => readGadgetsFile(await readFile(file, "utf8"))?.gadgets.map((one) => one.name);

test("a robot is kept in a file of its own, so an older hub that can't read one still reads every other gadget", async () => {
  const { file, store } = await made();
  await store.add(example(), at);
  const before = await readFile(file, "utf8");
  await store.add(robot(), at);
  assert.equal(await readFile(file, "utf8"), before);
  assert.deepEqual(await namesIn(robotsFileOf(file)), ["Example robot"]);
  assert.equal((await stat(robotsFileOf(file))).mode & 0o777, 0o600);
  await store.save("00000002", robot("Example rover"), 1, later);
  assert.equal(await readFile(file, "utf8"), before);
  await store.save("00000001", example("Example two"), 1, later);
  assert.deepEqual([await namesIn(file), await namesIn(robotsFileOf(file))], [["Example two"], ["Example rover"]]);
  assert.deepEqual((await createGadgetStudioStore({ file }).list()).map((one) => one.name), ["Example rover", "Example two"]);
});

test("a robot is still there after an older hub has changed the other gadgets, and the 30 counts both files", async () => {
  const { file, store } = await made();
  await store.add(robot(), at);
  await assert.rejects(readFile(file, "utf8"), { code: "ENOENT" });
  const older = Array.from({ length: mostGadgets }, (_, n) => ({ id: (n + 256).toString(16).padStart(8, "0"), name: `Example ${n}`, rev: 1, changed: at.toISOString(), by: "phone", gadget: example(`Example ${n}`) }));
  await writeFile(file, JSON.stringify({ v: 1, gadgets: older }));
  const again = createGadgetStudioStore({ file });
  assert.equal((await again.list()).length, mostGadgets + 1);
  await assert.rejects(again.add(example("Example over"), at), GadgetsFull);
  assert.equal(await again.remove("00000001"), true);
  assert.deepEqual([await namesIn(robotsFileOf(file)), (await again.list()).length], [[], mostGadgets]);
});

test("a gadget that turns into a robot, or back, moves file without being lost or doubled, even if the hub stops half way", async () => {
  const { file, store } = await made();
  await store.add(example(), at);
  await store.save("00000001", robot(), 1, later);
  assert.deepEqual([await namesIn(file), await namesIn(robotsFileOf(file))], [[], ["Example robot"]]);
  await store.save("00000001", example(), 2, later);
  assert.deepEqual([await namesIn(file), await namesIn(robotsFileOf(file))], [["Example pad"], []]);
  let left = 1;
  const stops = createGadgetStudioStore({ file, save: async (path, text) => {
    if (left-- <= 0) throw new Error("stopped");
    await writeFile(path, text);
  } });
  await assert.rejects(stops.save("00000001", robot(), 3, later), /stopped/);
  const again = createGadgetStudioStore({ file });
  assert.deepEqual((await again.list()).map((one) => [one.name, one.rev]), [["Example robot", 4]]);
  assert.equal(await again.remove("00000001"), true);
  assert.deepEqual([await namesIn(file), await namesIn(robotsFileOf(file))], [[], []]);
});

test("a robot's file that's damaged is never written over, and Forget counts and empties both files", async () => {
  const { file, store } = await made();
  await store.add(example(), at);
  await store.add(robot(), later);
  assert.deepEqual({ ...(await gadgetStudioPersonal(store, file).count(at)) }, { items: 2, unit: "gadgets", bytes: (await stat(file)).size + (await stat(robotsFileOf(file))).size, oldest: at.toISOString() });
  await writeFile(robotsFileOf(file), "{ not json");
  const notes: string[] = [];
  const broken = createGadgetStudioStore({ file, note: (facts) => void notes.push(JSON.stringify(facts)) });
  assert.deepEqual(await broken.list(), []);
  await assert.rejects(broken.add(example(), at), GadgetsFileBad);
  assert.deepEqual([await readFile(robotsFileOf(file), "utf8"), await namesIn(file), notes], ["{ not json", ["Example pad"], ['{"event":"bad file","file":"gadget-robots.json"}']]);
  await broken.forget();
  assert.deepEqual([await namesIn(file), await namesIn(robotsFileOf(file)), await broken.all()], [[], [], []]);
});

test("a gadget that still has a robot's sizes stays out of the older hub's file, though its wheels are gone", async () => {
  const { file, store } = await made();
  await store.add({ ...robot(), sizes: { wheels: { wheel: 65 } } }, at);
  await store.save("00000001", { ...example(), sizes: { wheels: { wheel: 65 } } }, 1, later);
  await store.add({ ...example("Example two"), sizes: { phone: { long: 150 } } }, at);
  assert.deepEqual(await namesIn(robotsFileOf(file)), ["Example pad", "Example two"]);
  await assert.rejects(readFile(file, "utf8"), { code: "ENOENT" });
});

test("a gadget can't move into a file that already holds 30, so neither file ever grows too long to read", async () => {
  for (const [full, one] of [[example, robot], [robot, example]] as const) {
    const { file, store } = await made();
    await store.add(one(), at);
    const [from, to] = one === robot ? [robotsFileOf(file), file] : [file, robotsFileOf(file)];
    const others = Array.from({ length: mostGadgets }, (_, n) => ({ id: (n + 256).toString(16).padStart(8, "0"), name: `Example ${n}`, rev: 1, changed: at.toISOString(), by: "phone", gadget: full(`Example ${n}`) }));
    await writeFile(to, JSON.stringify({ v: 1, gadgets: others }));
    const again = createGadgetStudioStore({ file });
    await assert.rejects(again.save("00000001", full("Example moved"), 1, later), GadgetsFull);
    assert.deepEqual([(await namesIn(to))?.length, (await namesIn(from))?.length, (await again.list()).length], [mostGadgets, 1, mostGadgets + 1]);
  }
});
