import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { logNote } from "./all.js";
import type { LogEntry } from "./log.js";
import { createLogMarks, marksFileName, readMarks } from "./marks.js";

const at = "2026-12-24T10:00:00.000Z";
const known = { notebook: new Set(["aaaaaaaaaaaa", "bbbbbbbbbbbb"]), log: new Set(["cccccccccccc"]) };

test("the marks are kept in a file only the hub can read, survive a restart, and one whose entry has gone goes with the next change", async () => {
  const dir = await mkdtemp(join(tmpdir(), "marks-"));
  const marks = createLogMarks({ dir });
  await marks.load();
  assert.deepEqual([await marks.mark("aaaaaaaaaaaa", "yes", known), await marks.mark("bbbbbbbbbbbb", "partly", known), await marks.sent("cccccccccccc", at, known)], ["kept", "kept", "kept"]);
  assert.equal((await stat(join(dir, marksFileName))).mode & 0o777, 0o600);
  const again = createLogMarks({ dir });
  await again.load();
  assert.deepEqual([again.worked("aaaaaaaaaaaa"), again.worked("bbbbbbbbbbbb"), again.sentAt("cccccccccccc"), again.worked("cccccccccccc"), again.worked("constructor")], ["yes", "partly", at, null, null]);
  await again.mark("bbbbbbbbbbbb", null, { notebook: new Set(["bbbbbbbbbbbb"]), log: known.log });
  assert.deepEqual(JSON.parse(await readFile(join(dir, marksFileName), "utf8")), { v: 1, worked: {}, sent: { cccccccccccc: at } });
  const early = createLogMarks({ dir });
  assert.deepEqual([await early.mark("aaaaaaaaaaaa", "yes", { notebook: null, log: null }), early.sentAt("cccccccccccc")], ["kept", at], "the file's read before the first change, and a book that can't be read takes nothing with it");
});

test("a marks file that isn't one is refused whole and never written over, until the log is forgotten", async () => {
  for (const bad of ["", "[]", "{}", '{"v":2,"worked":{},"sent":{}}', '{"v":1,"worked":{},"sent":{},"more":1}', '{"v":1,"worked":{"aaaaaaaaaaaa":"maybe"},"sent":{}}', '{"v":1,"worked":{"../x":"yes"},"sent":{}}', '{"v":1,"worked":{},"sent":{"aaaaaaaaaaaa":"soon"}}']) assert.equal(readMarks(bad), null, bad);
  const dir = await mkdtemp(join(tmpdir(), "marks-"));
  await writeFile(join(dir, marksFileName), "{}");
  const said: string[] = [];
  const marks = createLogMarks({ dir, log: (event) => said.push(event) });
  await marks.load();
  assert.deepEqual([marks.damaged(), await marks.mark("aaaaaaaaaaaa", "yes", known), await readFile(join(dir, marksFileName), "utf8"), said], [true, "damaged", "{}", ["marks unreadable"]]);
  await writeFile(join(dir, marksFileName), '{"v":1,"worked":{},"sent":{"cccccccccccc":"2026-12-24T10:00:00.000Z"}}');
  await marks.load();
  assert.deepEqual([marks.damaged(), marks.sentAt("cccccccccccc")], [false, at], "one that's been put right is read again");
  await writeFile(join(dir, marksFileName), "{}");
  await marks.load();
  await marks.forgetLog();
  assert.deepEqual([marks.damaged(), await marks.mark("aaaaaaaaaaaa", "yes", known)], [false, "kept"]);
});

test("a mark that couldn't be saved is never shown as kept", async () => {
  const marks = createLogMarks({ dir: await mkdtemp(join(tmpdir(), "marks-")), save: async () => { throw new Error("full"); } });
  await marks.load();
  assert.deepEqual([await marks.mark("aaaaaaaaaaaa", "yes", known), marks.worked("aaaaaaaaaaaa"), await marks.sent("cccccccccccc", at, known), marks.sentAt("cccccccccccc")], ["not kept", null, "not kept", null]);
  await assert.rejects(marks.forgetLog(), /couldn't be forgotten/);
});

test("a print's note for the brain has how it ended, its filament, its settings, whether it worked and why not, with your notes last", () => {
  const entry: LogEntry = { id: "cccccccccccc", kind: "print", at, title: "Cable clip", own: true, print: { id: "dddddddddddd", name: "clip", plate: 1, result: "failed", minutes: 14, grams: 3, filament: { type: "PETG", colour: "Black", hex: "#111111", brand: "eSun", spool: null }, settings: null, cost: null }, guide: null, model: null, tag: null, notes: "Came off the plate", worked: "no", wrong: ["didn't stick"], photos: ["cccccccccccc-00000001"] };
  assert.deepEqual(logNote(entry), { title: "Workshop log Cable clip", text: "# Workshop log: Cable clip\n\n- Kind: Print\n- Ended: 2026-12-24 10:00 (London)\n- Result: Failed, 14 min\n- Filament: Black PETG eSun\n- Settings: settings not known\n- Didn't work: didn't stick\n- Photos: 1, kept on the hub (workshop log entry cccccccccccc)\n\nCame off the plate\n" });
});
