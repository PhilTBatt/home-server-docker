import assert from "node:assert/strict";
import { test } from "node:test";
import type { NotebookEntry } from "../notebook/book.js";
import { cutNotes, notebookPage, wallNotebookMost } from "./notebook.js";

function entry(i: number, over: Partial<NotebookEntry> = {}): NotebookEntry {
  return { id: i.toString(16).padStart(12, "0"), kind: "board", title: `Board ${i}`, notes: "", at: new Date(Date.UTC(2026, 10, 30, 12, i)).toISOString(), photos: [], sentAt: null, ...over };
}

test("the wall's page has the newest 8 entries, each with its first photo and notes cut to one short line", () => {
  const newestFirst = Array.from({ length: 10 }, (_, i) => entry(10 - i, i === 0 ? { kind: "print", notes: "Line one\nline two", photos: ["0123456789abcdef", "fedcba9876543210"] } : {}));
  const page = notebookPage(newestFirst, false);
  assert.deepEqual([page.kind, page.guest, page.count, page.photos, page.entries.length], ["notebook", false, 10, 2, wallNotebookMost]);
  assert.deepEqual(page.kinds, { board: 9, print: 1, simulation: 0, experiment: 0 });
  assert.deepEqual(page.entries[0], { id: "00000000000a", kind: "print", title: "Board 10", notes: "Line one line two", at: newestFirst[0]?.at, photo: "0123456789abcdef", photos: 2 });
  assert.equal(page.entries[1]?.photo, null);
  assert.ok(!("sentAt" in (page.entries[0] ?? {})));
});

test("in guest mode the page keeps the counts only: no titles, notes or photos", () => {
  const page = notebookPage([entry(1, { title: "A private project", notes: "secret", photos: ["0123456789abcdef"] })], true);
  assert.deepEqual(page, { kind: "notebook", guest: true, count: 1, photos: 1, kinds: { board: 1, print: 0, simulation: 0, experiment: 0 }, entries: [] });
});

test("long notes are cut at a word with an ellipsis", () => {
  assert.equal(cutNotes("short"), "short");
  const cut = cutNotes(`${"word ".repeat(40)}end`);
  assert.ok(cut.length <= 140 && cut.endsWith("…") && !cut.includes("  "));
  assert.equal(cutNotes("a".repeat(200)).length, 140);
});
