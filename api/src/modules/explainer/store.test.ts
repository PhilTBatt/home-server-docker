import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { most, type Explanation } from "./format.js";
import { explainerPersonal } from "./privacy.js";
import { copyName, createExplanationStore, designNeeded, ExplainerFileBad, explainerFileMostBytes, ExplainerFull, mostExplanations, readExplanationsFile, readHeld, Stale, type Saved } from "./store.js";
import { example, exampleDesign, ids, moment } from "./test-kit.js";

const at = new Date("2026-12-28T12:00:00.000Z");
const later = new Date("2026-12-28T12:05:00.000Z");

async function made(options: { file?: string; save?: (file: string, text: string) => Promise<void> } = {}) {
  const file = options.file ?? join(await mkdtemp(join(tmpdir(), "explainer-store-")), "deep", "explainer.json");
  const notes: string[] = [];
  const store = createExplanationStore({ file, newId: ids(), save: options.save, note: (facts, line) => void notes.push(`${JSON.stringify(facts)} ${line}`) });
  return { file, store, notes };
}

test("an explanation is kept in one private file, written whole, and read back the same after a restart", async () => {
  const { file, store } = await made();
  const saved = await store.add(example(), at);
  assert.deepEqual(saved, { id: "00000001", name: "Example film", rev: 1, changed: "2026-12-28T12:00:00.000Z", by: "phone", explanation: example() });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal((await stat(dirname(file))).mode & 0o777, 0o700);
  assert.deepEqual(await readdir(dirname(file)), ["explainer.json"], "nothing half-written is left beside it");
  const again = createExplanationStore({ file });
  assert.deepEqual(await again.get("00000001"), saved);
  assert.deepEqual(await again.list(), [{ id: "00000001", name: "Example film", rev: 1, changed: "2026-12-28T12:00:00.000Z", moments: 2 }]);
});

test("a save with an old rev is refused with the copy that's there, and saves sent at once are done one at a time", async () => {
  const { store } = await made();
  await store.add(example(), at);
  const both = await Promise.allSettled([store.save("00000001", example("Example two"), 1, later), store.save("00000001", example("Example three"), 1, later)]);
  assert.deepEqual(both.map((one) => one.status), ["fulfilled", "rejected"]);
  const stale = (both[1] as PromiseRejectedResult).reason as Stale;
  assert.ok(stale instanceof Stale);
  assert.deepEqual([stale.current.rev, stale.current.name], [2, "Example two"]);
  assert.equal(await store.save("0000000f", example(), 1, later), null);
});

test("a save sent twice makes one, a late second one never undoes what's been changed since, and words changed before it was answered are kept", async () => {
  const { store } = await made();
  const first = await store.add(example(), at, "aaaaaaaa");
  assert.deepEqual(await store.add(example(), later, "aaaaaaaa"), first);
  const edited = await store.add(example("Example edited"), later, "aaaaaaaa");
  assert.deepEqual([edited.id, edited.rev, edited.name], ["aaaaaaaa", 2, "Example edited"]);
  assert.equal((await store.add(example(), later, "aaaaaaaa")).name, "Example edited", "the first one, sent again late, changes nothing");
  assert.equal((await store.list()).length, 1);
});

function nearMost(left: number): Explanation {
  const outline = Array.from({ length: 220 }, (_, k): [number, number] => [10 + Math.cos((k / 110) * Math.PI) * 9.123456, 10 + Math.sin((k / 110) * Math.PI) * 9.123456]);
  const design = exampleDesign();
  while (JSON.stringify(design).length < 91_000) design.parts.push({ ...design.parts[0], id: `p${design.parts.length}`, shape: { kind: "extrude", outline, h: 2 } });
  const spot: [number, number, number] = [123.45678901234567, 123.45678901234567, 123.45678901234567];
  const film: Explanation = { ...example("Example big"), from: { design }, moments: Array.from({ length: most.moments }, (_, n) => ({ ...moment(`m${n}`, "y".repeat(100)), labels: Array.from({ length: most.labels }, () => ({ on: "arm", text: "l".repeat(most.label), at: spot })), arrows: [] })) };
  const room = () => most.jsonBytes - JSON.stringify(film).length;
  for (let n = 0; room() > 400; n += 1) film.moments[n % most.moments].arrows?.push({ on: "arm", at: spot, push: spot });
  film.sources.push({ title: "Example", url: `https://example.com/${"z".repeat(room() - 160)}` });
  film.about = "a".repeat(room() - left);
  return film;
}

test("a copy gets a name of its own that fits, and one too near the most to take a longer name keeps the name it has", async () => {
  assert.equal(copyName("Example", ["Copy of Example"]), "Copy of Example 2");
  assert.equal(copyName("E".repeat(most.name), []).length, most.name);
  const { store, file } = await made();
  const held = readHeld(nearMost(3));
  if ("problem" in held) return assert.fail(held.problem);
  const saved = await store.add(held.explanation, at);
  assert.equal((await store.copy(saved.id, at))?.name, "Example big");
  assert.equal(readExplanationsFile(await readFile(file, "utf8"))?.explanations.length, 2, "the file still reads");
});

test("only an explanation with its design in it is held, and one that's only too big once what it left out is filled in is refused, or the file would never read again", () => {
  assert.deepEqual(readHeld({ ...example(), from: { ready: "example" } }), { problem: designNeeded });
  assert.match((readHeld({ ...example(), more: 1 }) as { problem: string }).problem, /has 'more'/);
  const { surfaces: _surfaces, coils: _coils, marks: _marks, trails: _trails, faces: _faces, runs: _runs, notes: _notes, sources: _sources, ...short } = example();
  assert.deepEqual(readHeld(short), { explanation: example() }, "what was left out is filled in");
  const { coils: _none, marks: _nor, trails: _yet, ...over } = nearMost(-5);
  assert.ok(JSON.stringify(over).length <= most.jsonBytes);
  assert.match((readHeld(over) as { problem: string }).problem, /too big/);
});

test("the list takes 30 and no more, and a file over 6 MB isn't written, counted in bytes", async () => {
  const { store } = await made();
  for (let n = 0; n < mostExplanations; n += 1) await store.add(example(`Example ${n}`), at);
  await assert.rejects(store.add(example("Example over"), at), ExplainerFull);
  await assert.rejects(store.copy("00000001", at), ExplainerFull);
  assert.equal((await store.list()).length, mostExplanations);
  const saves: number[] = [];
  const { store: heavy } = await made({ save: async (_file, text) => void saves.push(Buffer.byteLength(text)) });
  const wide = example("Example wide");
  wide.moments = Array.from({ length: most.moments }, (_, n) => moment(`m${n}`, "𝒜".repeat(most.say / 2)));
  wide.notes = Array.from({ length: most.notes }, () => "𝒜".repeat(most.note / 2));
  wide.about = "x".repeat(explainerFileMostBytes / 2);
  await heavy.add(wide, at);
  await assert.rejects(heavy.add({ ...wide, name: "Example wide two" }, at), ExplainerFull);
  assert.equal((await heavy.list()).length, 1, "the one that didn't fit isn't kept in memory either");
  assert.ok(saves.length === 1 && saves[0] <= explainerFileMostBytes);
});

test("a file with anything wrong in it isn't read in part, shows empty, refuses every change and is never written over until it's forgotten", async () => {
  const good: Saved = { id: "0000000a", name: "Example film", rev: 3, changed: "2026-12-28T12:00:00.000Z", by: "phone", explanation: example() };
  assert.equal(readExplanationsFile(JSON.stringify({ v: 1, explanations: [good] }))?.explanations.length, 1);
  for (const wrong of [{ v: 2, explanations: [] }, { v: 1, explanations: [good, good] }, { v: 1, explanations: [{ ...good, name: "Another" }] }, { v: 1, explanations: [{ ...good, by: "jarvis" }] }, { v: 1, explanations: [{ ...good, rev: 0 }] }, { v: 1, explanations: [{ ...good, id: "../../etc" }] }, { v: 1, explanations: [{ ...good, changed: "today" }] }, { v: 1, explanations: [{ ...good, more: 1 }] }, { v: 1, explanations: [{ ...good, explanation: { ...good.explanation, from: { ready: "lock" } } }] }, { v: 1, explanations: Array.from({ length: mostExplanations + 1 }, (_, n) => ({ ...good, id: n.toString(16).padStart(8, "0") })) }, { v: 1, explanations: [], more: 1 }, []]) assert.equal(readExplanationsFile(JSON.stringify(wrong)), null, JSON.stringify(wrong).slice(0, 90));
  const { file, store, notes } = await made();
  await store.add(example(), at);
  await writeFile(file, "{ not json");
  const broken = createExplanationStore({ file, note: (facts, line) => void notes.push(`${JSON.stringify(facts)} ${line}`) });
  assert.deepEqual([await broken.list(), await broken.get("00000001")], [[], null]);
  for (const change of [() => broken.add(example(), at), () => broken.save("00000001", example(), 1, at), () => broken.copy("00000001", at), () => broken.remove("00000001"), () => broken.all()]) await assert.rejects(change(), ExplainerFileBad);
  assert.equal(await readFile(file, "utf8"), "{ not json");
  assert.equal(notes.length, 1, "said once, not every time it's asked");
  assert.deepEqual({ ...(await explainerPersonal(broken, file).count(at)) }, { items: null, unit: "explanations", bytes: 10, oldest: null }, "how many there are isn't known, and it doesn't say none");
  await writeFile(file, JSON.stringify({ v: 1, explanations: [good] }));
  assert.equal((await broken.list()).length, 1, "once it's fixed it's read, with no restart");
  await writeFile(file, "{ not json");
  const forgotten = createExplanationStore({ file });
  await assert.rejects(forgotten.all(), ExplainerFileBad);
  await forgotten.forget();
  assert.deepEqual(await forgotten.all(), []);
  assert.equal((await forgotten.add(example(), at)).rev, 1);
});

test("a change that can't be saved is thrown and nothing in memory changes", async () => {
  let fails = false;
  const { store } = await made({ save: async () => { if (fails) throw new Error("disk full"); } });
  await store.add(example(), at);
  fails = true;
  await assert.rejects(store.save("00000001", example("Example two"), 1, later), /disk full/);
  await assert.rejects(store.remove("00000001"), /disk full/);
  await assert.rejects(store.forget(), /disk full/);
  assert.deepEqual((await store.list()).map((one) => [one.name, one.rev]), [["Example film", 1]]);
});

test("whoever asked to be told is told after each change is on disk and before it's answered, never after a refused one, and may read the store", async () => {
  const { store } = await made();
  const told: string[][] = [];
  store.whenChanged(async () => void told.push((await store.all()).map((one) => one.name)));
  store.whenChanged(async () => { throw new Error("a listener's own trouble"); });
  await store.add(example(), at);
  await store.save("00000001", example("Example two"), 1, later);
  await store.copy("00000001", later);
  await store.remove("00000001");
  await assert.rejects(store.save("00000002", example(), 9, later), Stale);
  await store.forget();
  assert.deepEqual(told, [["Example film"], ["Example two"], ["Example two", "Copy of Example two"], ["Copy of Example two"], []]);
});

test("Forget lists what's held in plain words, counts it and empties it through the store itself", async () => {
  const { file, store, notes } = await made();
  await store.add(example(), later);
  await store.add(example("Example two"), at);
  const row = explainerPersonal(store, file);
  assert.deepEqual([row.id, row.title, row.place], ["explainer", "Your saved explanations", "disk"]);
  const count = await row.count(at);
  assert.deepEqual([count.items, count.unit, count.oldest], [2, "explanations", "2026-12-28T12:00:00.000Z"]);
  assert.equal(count.bytes, (await stat(file)).size);
  assert.equal(await row.forget?.(at), "forgot");
  assert.deepEqual([await store.list(), (await row.count(at)).items], [[], 0]);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { v: 1, explanations: [] });
  assert.doesNotMatch(notes.join("\n"), /Example/);
});
