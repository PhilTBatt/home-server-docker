import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGuideBook, guideStepsKept, londonDayOf, noteGuides, readGuides, writeGuides, guideSearchesKept } from "./guides.js";
import { readSearches, type Search } from "./searches.js";

const made: string[] = [];
after(async () => {
  for (const dir of made) await rm(dir, { recursive: true, force: true });
});

async function folder(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "deal-guides-"));
  made.push(dir);
  return dir;
}

function search(id: string, guidePrice: number | null, guideDate: string | null = null): Search {
  const raw: Record<string, unknown> = { id, name: id, switch: "on", query: "example words" };
  if (guidePrice !== null) raw.guidePrice = guidePrice;
  if (guideDate !== null) raw.guideDate = guideDate;
  return readSearches(JSON.stringify({ searches: [raw] }), ["ebay"]).searches[0];
}

const day1 = new Date("2026-11-20T12:00:00Z");
const day2 = new Date("2026-11-25T12:00:00Z");
const day3 = new Date("2026-11-30T23:30:00Z");

test("a guide price is noted once, from the day I said I set it, and again only when I change it", () => {
  const first = noteGuides({}, [search("ram", 40, "2026-11-19"), search("case", null)], day1);
  assert.deepEqual(first, { ram: [{ pence: 4000, from: "2026-11-19" }] });
  assert.equal(noteGuides(first ?? {}, [search("ram", 40, "2026-11-19"), search("case", null)], day2), null, "nothing changed, nothing to write");
  const second = noteGuides(first ?? {}, [search("ram", 35, "2026-11-25")], day2);
  assert.deepEqual(second, { ram: [{ pence: 4000, from: "2026-11-19" }, { pence: 3500, from: "2026-11-25" }] });
  const undated = noteGuides(second ?? {}, [search("ram", 30)], day3);
  assert.deepEqual(undated?.ram.at(-1), { pence: 3000, from: "2026-11-30" }, "with no guideDate, today by London's clock");
  assert.equal(londonDayOf(new Date("2026-06-30T23:30:00Z")), "2026-07-01", "London's day, in summer time too");
});

test("a guideDate in the future, or older than the last step, counts as today; two changes on one day keep the last", () => {
  assert.deepEqual(noteGuides({}, [search("ram", 40, "2027-01-01")], day1), { ram: [{ pence: 4000, from: "2026-11-20" }] });
  const book = { ram: [{ pence: 4000, from: "2026-11-25" }] };
  assert.deepEqual(noteGuides(book, [search("ram", 45, "2026-11-01")], day3), { ram: [{ pence: 4000, from: "2026-11-25" }, { pence: 4500, from: "2026-11-30" }] });
  assert.deepEqual(noteGuides(book, [search("ram", 45)], day2), { ram: [{ pence: 4500, from: "2026-11-25" }] });
});

test("only the latest steps are kept, and a search taken out of the list is forgotten", () => {
  let book = {};
  for (let i = 0; i < guideStepsKept + 5; i++) book = noteGuides(book, [search("ram", 20 + i)], new Date(Date.UTC(2026, 9, 1 + i, 12))) ?? book;
  const steps = (book as Record<string, { pence: number }[]>).ram;
  assert.equal(steps.length, guideStepsKept);
  assert.equal(steps.at(-1)?.pence, (20 + guideStepsKept + 4) * 100);
  assert.deepEqual(noteGuides({ ram: [{ pence: 4000, from: "2026-11-19" }], gone: [{ pence: 100, from: "2026-11-19" }] }, [search("ram", 40)], day2), { ram: [{ pence: 4000, from: "2026-11-19" }] });
});

test("the file is read back exactly, and anything else in it is refused", () => {
  const book = { ram: [{ pence: 4000, from: "2026-11-19" }] };
  assert.deepEqual(readGuides(writeGuides(book)), book);
  for (const bad of ["", "[]", "{}", '{"version":2,"searches":{}}', '{"version":1,"searches":{"RAM":[{"pence":1,"from":"2026-11-19"}]}}', '{"version":1,"searches":{"ram":[]}}', '{"version":1,"searches":{"ram":[{"pence":1.5,"from":"2026-11-19"}]}}', '{"version":1,"searches":{"ram":[{"pence":100,"from":"19 Nov"}]}}', '{"version":1,"searches":{"ram":[{"pence":100,"from":"2026-11-19","title":"Dell"}]}}']) {
    assert.equal(readGuides(bad), null, bad);
  }
});

test("the book saves through a copy renamed over the file, mode 600, and reads back after a restart", async () => {
  const dir = await folder();
  const file = join(dir, "guides.json");
  const book = createGuideBook(file);
  assert.deepEqual(await book.read(), {});
  await book.note([search("ram", 40, "2026-11-19")], day1);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { version: 1, searches: { ram: [{ pence: 4000, from: "2026-11-19" }] } });
  assert.deepEqual(await createGuideBook(file).read(), { ram: [{ pence: 4000, from: "2026-11-19" }] });
});

test("a damaged file is never written over: the history is kept in memory only and the log says so, with no words from the file", async () => {
  const dir = await folder();
  const file = join(dir, "guides.json");
  await writeFile(file, "not json, Dell OptiPlex");
  const lines: string[] = [];
  const book = createGuideBook(file, (facts, line) => lines.push(`${JSON.stringify(facts)} ${line}`));
  await book.note([search("ram", 40)], day1);
  assert.equal(await readFile(file, "utf8"), "not json, Dell OptiPlex");
  assert.deepEqual(await book.read(), { ram: [{ pence: 4000, from: "2026-11-20" }] });
  assert.equal(lines.length, 1);
  assert.ok(!lines[0].includes("Dell"));
});

test("with no file the book lives in memory only", async () => {
  const book = createGuideBook(null);
  await book.note([search("ram", 40)], day1);
  assert.deepEqual(await book.read(), { ram: [{ pence: 4000, from: "2026-11-20" }] });
});

test("a full guide book, every search with the most steps at the highest price, is read back after a restart", async () => {
  const file = join(await folder(), "guides.json");
  const book = createGuideBook(file);
  const list = (pence: number) => readSearches(JSON.stringify({ searches: Array.from({ length: guideSearchesKept }, (_, i) => ({ id: `${"a".repeat(36)}-${String(i).padStart(3, "0")}`, name: `s${i}`, switch: "on", query: "example words", guidePrice: pence / 100 })) }), ["ebay"]).searches;
  for (let day = 0; day < guideStepsKept + 2; day++) await book.note(list(9_999_999 - day), new Date(Date.UTC(2026, 10, 1 + day, 12)));
  const kept = await book.read();
  assert.deepEqual([Object.keys(kept).length, new Set(Object.values(kept).map((steps) => steps.length))], [guideSearchesKept, new Set([guideStepsKept])]);
  assert.deepEqual(await createGuideBook(file).read(), kept);
});
