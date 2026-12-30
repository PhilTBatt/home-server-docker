import assert from "node:assert/strict";
import fs from "node:fs";
import { mkdir, mkdtemp, rm, stat, utimes, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { milestones, mostRecordTitle, readRecord, readRecords, timelinePage, type DecisionRecord } from "./timeline.js";

const record = (file: string, date: string | null, title = file.slice(5)): DecisionRecord => ({ file, number: file.slice(0, 4), date, title });

test("a record gives its number, title and date from its own heading and date line", () => {
  assert.deepEqual(readRecord("0098-the-brain-page.md", "# 0098. The brain page, from a summary\n\n- Date: 2026-11-28\n- Status: accepted\n"), { file: "0098-the-brain-page", number: "0098", date: "2026-11-28", title: "The brain page, from a summary" });
  assert.deepEqual(readRecord("0001-x.md", "no heading\n- Date: soon\n"), { file: "0001-x", number: "0001", date: null, title: "Record 0001" });
  assert.equal(readRecord("0002-y.md", "# 0002. Odd\u202e `marks`\u0007 here\n- Date: 2026-13-45\n")?.title, "Odd marks here");
  assert.equal(readRecord("0002-y.md", "# 0002. x\n- Date: 2026-13-45\n")?.date, null, "not a real day");
  assert.equal(readRecord("0002-y.md", "# 0002. Odd\u2066 isolates\u2069 and\u061c marks\n")?.title, "Odd isolates and marks");
  assert.equal(readRecord("0003-z.md", `# 0003. ${"t".repeat(200)}\n`)?.title.length, mostRecordTitle);
  for (const name of ["template.md", "README.md", "98-short.md", "0098-Capitals.md", "0098-x.txt", "0098-.md"]) assert.equal(readRecord(name, "# 0098. x\n"), null, name);
});

test("records are read from the folder in order, only those named like records, and a folder that can't be read gives nothing", async () => {
  const dir = await mkdtemp(join(tmpdir(), "decisions-"));
  try {
    await writeFile(join(dir, "0002-second.md"), "# 0002. Second\n\n- Date: 2026-11-14\n");
    await writeFile(join(dir, "0001-first.md"), "# 0001. First\n\n- Date: 2026-11-13\n");
    await writeFile(join(dir, "template.md"), "# <NNNN>. <title>\n");
    await writeFile(join(dir, "README.md"), "# Decision records\n");
    await mkdir(join(dir, "0003-a-folder.md"));
    assert.deepEqual(await readRecords(dir), [record("0001-first", "2026-11-13", "First"), record("0002-second", "2026-11-14", "Second")]);
    assert.equal(await readRecords(join(dir, "missing")), null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("each milestone is dated by its own record, the two before the records have no date, and the newest record is now", () => {
  const records = [record("0020-claude-can-read-the-deal-watchers-listings", "2026-11-19"), ...milestones.flatMap((one) => (one.record === undefined ? [] : [record(one.record, `2026-11-${10 + Number(one.record.slice(2, 4)) % 18}`)])), record("0098-the-brain-page", "2026-11-28", "The brain page")];
  const page = timelinePage(records, { none: "chores-off" }, null);
  assert.equal(page.kind, "timeline");
  assert.equal(page.records, records.length);
  assert.deepEqual(page.steps.map((step) => step.title), milestones.map((one) => one.title));
  assert.deepEqual(page.steps.slice(0, 2).map((step) => [step.date, step.record]), [[null, null], [null, null]]);
  const voice = page.steps.find((step) => step.title === "His voice");
  assert.deepEqual([voice?.record, voice?.date], ["0020", records.find((one) => one.file.startsWith("0020-jarvis"))?.date], "the right 0020, of the two");
  assert.ok(page.steps.slice(2).every((step) => step.date !== null && step.record !== null));
  assert.deepEqual(page.now, { number: "0098", title: "The brain page", date: "2026-11-28" });
  assert.deepEqual([page.tests, page.repos], [null, null]);
});

test("with two records of the newest number, the later file name is now, and Jarvis is dated by the first record about him", () => {
  const page = timelinePage([record("0099-a-first", "2026-11-28", "A first"), record("0099-b-second", "2026-11-29", "B second"), record("0098-the-brain-page", "2026-11-28")], { none: "chores-off" }, null);
  assert.deepEqual(page.now, { number: "0099", title: "B second", date: "2026-11-29" });
  const flipped = timelinePage([record("0099-b-second", "2026-11-29", "B second"), record("0099-a-first", "2026-11-28", "A first")], { none: "chores-off" }, null);
  assert.equal(flipped.now?.title, "B second", "whatever order the folder gives them");
  assert.equal(milestones.find((one) => one.title === "Jarvis")?.record, "0006-jarvis-uses-the-engines-own-ripgrep");
});

test("a milestone whose record has gone is drawn without a date, the newest record isn't repeated when it's the last milestone, and no folder means no count", () => {
  const last = milestones.at(-1)?.record ?? "";
  const page = timelinePage([record(last, "2026-11-28")], { none: "not-run" }, 2);
  assert.ok(page.steps.slice(2, -1).every((step) => step.date === null));
  assert.equal(page.steps.at(-1)?.date, "2026-11-28");
  assert.equal(page.now, null);
  assert.equal(page.repos, 2);
  const none = timelinePage(null, { none: "chores-off" }, null);
  assert.deepEqual([none.records, none.now, none.steps.every((step) => step.date === null)], [null, null, true]);
});

test("the tests counted are the last run-tests chore's passes for the API and Jarvis", () => {
  const tests = { at: "2026-11-28T09:05:00Z", ok: true, timedOut: false, suites: [{ id: "api", name: "The API", tests: 1845, pass: 1843, fail: 2 }, { id: "mcp", name: "The hub's tools", tests: 186, pass: 186, fail: 0 }] };
  assert.deepEqual(timelinePage([], tests, null).tests, { api: 1843, jarvis: null, at: "2026-11-28T09:05:00Z" });
});

test("the records are read once and then only the ones that changed, however the change was made, and never an old one", async () => {
  const dir = await mkdtemp(join(tmpdir(), "records-"));
  const real = fs.promises.readFile;
  const read: string[] = [];
  fs.promises.readFile = ((path: string, ...more: unknown[]) => {
    read.push(String(path).slice(dir.length + 1));
    return (real as (...given: unknown[]) => unknown)(path, ...more);
  }) as typeof real;
  syncBuiltinESMExports();
  const later = () => Date.now() + 10_000;
  const titles = async (now = later) => (await readRecords(dir, now))?.map((one) => one.title);
  const taken = () => read.splice(0);
  try {
    for (const [file, title] of [["0001-a.md", "One"], ["0002-b.md", "Two"], ["0003-c.md", "Six"]]) await writeFile(join(dir, file), `# ${file.slice(0, 4)}. ${title}\n`);
    assert.deepEqual([await titles(), taken()], [["One", "Two", "Six"], ["0001-a.md", "0002-b.md", "0003-c.md"]]);
    assert.deepEqual([await titles(), taken()], [["One", "Two", "Six"], []]);
    const was = await stat(join(dir, "0002-b.md"));
    await writeFile(join(dir, "0002-b.md"), "# 0002. Ten\n");
    await utimes(join(dir, "0002-b.md"), was.atime, was.mtime);
    assert.deepEqual([await titles(), taken()], [["One", "Ten", "Six"], ["0002-b.md"]], "the same length and the same time on it is still seen");
    await rm(join(dir, "0001-a.md"));
    await writeFile(join(dir, "0004-d.md"), "# 0004. New\n");
    assert.deepEqual([await titles(), taken()], [["Ten", "Six", "New"], ["0004-d.md"]]);
    await rm(dir, { recursive: true });
    assert.equal(await readRecords(dir, later), null);
    await mkdir(dir);
    await writeFile(join(dir, "0004-d.md"), "# 0004. Old\n");
    taken();
    assert.deepEqual([await titles(Date.now), taken()], [["Old"], ["0004-d.md"]]);
    assert.deepEqual([await titles(Date.now), taken()], [["Old"], ["0004-d.md"]], "one that's only just changed is read again until it's settled");
  } finally {
    fs.promises.readFile = real;
    syncBuiltinESMExports();
    await rm(dir, { recursive: true, force: true });
  }
});
