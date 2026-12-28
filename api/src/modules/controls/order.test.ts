import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createMenuOrder, orderMostBytes, readOrder, sectionIds, sectionTitles, usualOrder } from "./order.js";

const mixed = ["timer", "favourites", "pages", "music", "lights", "scenes", "nunchuk", "jarvis"] as (typeof sectionIds)[number][];
const usual = { order: [...sectionIds], off: [] };
const said = (lines: string[]) => (line: string) => void lines.push(line);

test("an order is every section once and the ones left out, exactly, and anything else is no order at all", () => {
  assert.deepEqual(readOrder({ order: mixed, off: ["pages", "music"] }), { order: mixed, off: ["pages", "music"] });
  assert.deepEqual(readOrder({ off: [...sectionIds], order: mixed }), { order: mixed, off: [...sectionIds] }, "all of them may be off");
  for (const bad of [null, [], "x", 7, {}, { order: mixed }, { off: [] }, { order: mixed, off: [], more: 1 }, { order: "timer", off: [] }, { order: mixed, off: "pages" }, { order: mixed.slice(1), off: [] }, { order: [...mixed.slice(1), "timer", "timer"], off: [] }, { order: [...mixed, "x"], off: [] }, { order: [...mixed.slice(1), "x"], off: [] }, { order: mixed, off: ["x"] }, { order: mixed, off: ["pages", "pages"] }, { order: mixed, off: [1] }]) assert.equal(readOrder(bad), null, JSON.stringify(bad));
  const given = { order: [...mixed], off: [] };
  readOrder(given)?.order.pop();
  assert.deepEqual(given.order, mixed, "what was sent isn't what's kept");
  assert.deepEqual(Object.keys(sectionTitles), [...sectionIds]);
});

test("his order is kept in its own file, only his to read, and is there again after a restart; with none it's the usual one", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "menu-order-")), "deeper", "wall-menu.json");
  const lines: string[] = [];
  const store = createMenuOrder({ file, note: said(lines) });
  await store.load();
  assert.deepEqual([store.now(), store.readable(), lines], [usual, true, []], "no file yet is not a fault");
  assert.equal(await store.set({ order: mixed, off: ["pages"] }), "saved");
  store.now().order.pop();
  assert.deepEqual(store.now(), { order: mixed, off: ["pages"] }, "nobody can change it by changing what they were handed");
  assert.deepEqual([await readFile(file, "utf8"), (await stat(file)).mode & 0o777], [`${JSON.stringify({ order: mixed, off: ["pages"] })}\n`, 0o600]);
  const next = createMenuOrder({ file });
  await next.load();
  assert.deepEqual(next.now(), { order: mixed, off: ["pages"] });
  assert.deepEqual([usualOrder.order, usualOrder.off], [[...sectionIds], []]);
});

test("a section that came later than his saved order goes on the end of it, so a new one never costs him what he chose", async () => {
  const store = createMenuOrder({ file: "/nowhere", read: async () => JSON.stringify({ order: ["timer", "pages", "favourites"], off: ["pages"] }) });
  await store.load();
  assert.deepEqual([store.now(), store.readable()], [{ order: ["timer", "pages", "favourites", "music", "lights", "scenes", "nunchuk", "jarvis"], off: ["pages"] }, true]);
});

test("a damaged file gives the usual order, says so once in the log without a word of it, and is kept as .bad when he next chooses", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "menu-order-")), "wall-menu.json");
  for (const words of ["", "{ broken", "null", JSON.stringify({ order: mixed, off: ["secret words"] }), JSON.stringify({ order: ["timer", "timer"], off: [] }), `${JSON.stringify({ order: mixed, off: [] })}${" ".repeat(orderMostBytes)}`]) {
    await writeFile(file, words);
    const lines: string[] = [];
    const store = createMenuOrder({ file, note: said(lines) });
    await store.load();
    assert.deepEqual([store.now(), store.readable(), lines.length], [usual, false, 1], words.slice(0, 40));
    assert.doesNotMatch(lines[0], /secret|broken/);
    assert.equal(await readFile(file, "utf8"), words, "reading it changes nothing");
    assert.equal(await store.set({ order: mixed, off: [] }), "saved");
    assert.equal(store.readable(), true);
    assert.equal(await readFile(`${file}.bad`, "utf8"), words, "and the damaged one is kept beside it");
  }
  const lines: string[] = [];
  const shut = createMenuOrder({ file, note: said(lines), read: async () => Promise.reject(Object.assign(new Error("no"), { code: "EACCES" })) });
  await shut.load();
  assert.deepEqual([shut.now(), shut.readable(), lines.length], [usual, false, 1], "nor is one that can't be opened");
});

test("an order that can't be saved changes nothing, and two sent together are saved one after the other", async () => {
  const lines: string[] = [];
  const folder = await mkdtemp(join(tmpdir(), "menu-order-"));
  const failing = createMenuOrder({ file: join(folder, "a.json"), save: async () => Promise.reject(new Error("full disk")), note: said(lines) });
  assert.equal(await failing.set({ order: mixed, off: [] }), "not saved");
  assert.deepEqual([failing.now(), lines.length], [usual, 1]);
  const wrote: string[] = [];
  let first = true;
  const slow = createMenuOrder({ file: join(folder, "b.json"), save: async (_file, text) => {
    if (first) {
      first = false;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    wrote.push(text);
  } });
  const reversed = [...mixed].reverse();
  assert.deepEqual(await Promise.all([slow.set({ order: mixed, off: [] }), slow.set({ order: reversed, off: [] })]), ["saved", "saved"]);
  assert.deepEqual([wrote.map((text) => JSON.parse(text).order), slow.now().order], [[mixed, reversed], reversed]);
});
