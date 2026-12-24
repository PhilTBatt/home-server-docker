import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtemp, readFile, readdir, rm, stat, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createNotebook, mostEntries, mostPhotosEach, NotebookFileBad, NotebookRefused, readEntry, readNotebookFile, readNotes, readTitle, searchEntries, searchWords, type NotebookEntry } from "./book.js";
import { notebookNote } from "./brain.js";
import { notebookNoForget, personalStores } from "../privacy/setup.js";
import { madeJpeg } from "./stand-in.js";

const made: string[] = [];
after(async () => {
  for (const dir of made) await rm(dir, { recursive: true, force: true });
});

async function folder() {
  const dir = await mkdtemp(join(tmpdir(), "notebook-"));
  made.push(dir);
  return dir;
}

const at = new Date("2026-11-30T21:14:00.000Z");

function entry(over: Partial<NotebookEntry> = {}): NotebookEntry {
  return { id: "0123456789ab", kind: "board", title: "Blink board", notes: "", at: at.toISOString(), photos: [], sentAt: null, ...over };
}

test("titles are one plain line of 1 to 80 characters; notes are up to 4000 characters with new lines", () => {
  assert.equal(readTitle("  LED matrix  "), "LED matrix");
  for (const bad of ["", "   ", "a".repeat(81), "two\nlines", "tab\there", "bidi \u202e trick", 5, null]) assert.equal(readTitle(bad), null, JSON.stringify(bad));
  assert.equal(readTitle("a".repeat(80))?.length, 80);
  assert.equal(readNotes("line one\r\nline two\r"), "line one\nline two");
  assert.equal(readNotes("tabs\tare fine"), "tabs\tare fine");
  assert.equal(readNotes(""), "");
  for (const bad of ["a".repeat(4001), "bell \u0007", "escape \u001b[31m", "isolate \u2066x", 1]) assert.equal(readNotes(bad), null, JSON.stringify(bad));
});

test("the file is read strictly: one bad entry, a repeated id or too many entries and the whole file is refused", () => {
  const good = entry({ photos: ["0123456789abcdef"] });
  assert.deepEqual(readNotebookFile(JSON.stringify({ entries: [good] })), [good]);
  assert.deepEqual(readEntry(good), good);
  for (const bad of [{ ...good, extra: 1 }, { ...good, id: "ZZ" }, { ...good, kind: "song" }, { ...good, at: "yesterday" }, { ...good, photos: ["../../etc/passwd"] }, { ...good, photos: Array(7).fill("0123456789abcdef") }, { ...good, sentAt: "soon" }, { ...good, title: "" }]) {
    assert.equal(readNotebookFile(JSON.stringify({ entries: [bad] })), null, JSON.stringify(bad));
  }
  assert.equal(readNotebookFile(JSON.stringify({ entries: [good, good] })), null, "a repeated id");
  assert.equal(readNotebookFile(JSON.stringify({ entries: Array.from({ length: mostEntries + 1 }, (_, i) => entry({ id: i.toString(16).padStart(12, "0") })) })), null);
  assert.equal(readNotebookFile("not json"), null);
  assert.equal(readNotebookFile(JSON.stringify({ entries: [], more: 1 })), null);
});

test("search matches every word in the kind, title or notes, ignoring case and accents, newest first, at most 20", () => {
  const entries = [
    entry({ id: "000000000001", title: "Blink board", notes: "Resistor too small, LED dim", at: "2026-11-01T10:00:00.000Z" }),
    entry({ id: "000000000002", kind: "print", title: "Case for the Pico", notes: "PLA, 0.2 mm layers, warped corner", at: "2026-11-02T10:00:00.000Z" }),
    entry({ id: "000000000003", kind: "simulation", title: "Résistor ladder", notes: "", at: "2026-11-03T10:00:00.000Z" }),
  ];
  assert.deepEqual(searchWords("  Resistor, LED!! resistor "), ["resistor", "led"]);
  assert.deepEqual(searchWords("!!!"), []);
  assert.deepEqual(searchEntries(entries, "resistor").matches.map((one) => one.id), ["000000000003", "000000000001"]);
  assert.deepEqual(searchEntries(entries, "resistor led").matches.map((one) => one.id), ["000000000001"]);
  assert.deepEqual(searchEntries(entries, "print").matches.map((one) => one.id), ["000000000002"], "the kind is searched too");
  assert.deepEqual(searchEntries(entries, "resistor", "board").matches.map((one) => one.id), ["000000000001"]);
  assert.deepEqual(searchEntries(entries, "warped CORNER").matches.map((one) => one.id), ["000000000002"]);
  const many = Array.from({ length: 25 }, (_, i) => entry({ id: i.toString(16).padStart(12, "0"), at: new Date(at.getTime() + i * 1000).toISOString() }));
  const found = searchEntries(many, "blink");
  assert.deepEqual([found.matches.length, found.more, found.matches[0]?.id], [20, 5, "000000000018"]);
});

test("entries and photos are saved with only the owner able to read them, photos without their Exif, and come back after a restart", async () => {
  const dir = await folder();
  let n = 0;
  const book = createNotebook({ folder: dir, makeId: (bytes) => (n++).toString(16).padStart(bytes * 2, "0") });
  const added = await book.add({ kind: "board", title: "Blink board", notes: "First try" }, at);
  assert.deepEqual(added, entry({ id: "000000000000", notes: "First try" }));
  const photo = await book.addPhoto(added.id, madeJpeg());
  assert.equal(photo.photo, "0000000000000001");
  assert.equal(photo.dropped, 1);
  assert.deepEqual(photo.entry.photos, ["0000000000000001"]);
  const saved = await readFile(join(dir, "photos", "0000000000000001.jpg"));
  assert.doesNotMatch(saved.toString("latin1"), /Exif|GPS/);
  assert.equal((await stat(join(dir, "entries.json"))).mode & 0o777, 0o600);
  assert.equal((await stat(join(dir, "photos", "0000000000000001.jpg"))).mode & 0o777, 0o600);
  assert.equal((await stat(join(dir, "photos"))).mode & 0o777, 0o700);
  const again = createNotebook({ folder: dir });
  assert.deepEqual((await again.list()).map((one) => [one.id, one.photos.length]), [["000000000000", 1]]);
  assert.ok((await again.photo("0000000000000001"))?.equals(saved));
  assert.equal(await again.photo("00000000000000ff"), null, "a photo no entry holds");
  await writeFile(join(dir, "photos", "00000000000000ee.jpg"), madeJpeg());
  assert.equal(await again.photo("00000000000000ee"), null, "a file in the folder that no entry holds is never served");
  assert.equal(await again.photo("../entries.json"), null);
});

test("an entry takes at most 6 photos, only JPEGs, and only for an entry that exists; a full notebook takes no more", async () => {
  const dir = await folder();
  const book = createNotebook({ folder: dir });
  const one = await book.add({ kind: "print", title: "Case", notes: "" }, at);
  await assert.rejects(book.addPhoto(one.id, Buffer.from("not a jpeg")), (error) => error instanceof NotebookRefused && error.why === "not a photo");
  await assert.rejects(book.addPhoto("ffffffffffff", madeJpeg()), (error) => error instanceof NotebookRefused && error.why === "no entry");
  for (let i = 0; i < mostPhotosEach; i++) await book.addPhoto(one.id, madeJpeg());
  await assert.rejects(book.addPhoto(one.id, madeJpeg()), (error) => error instanceof NotebookRefused && error.why === "too many photos");
  assert.equal((await readdir(join(dir, "photos"))).length, mostPhotosEach);
  const full = await folder();
  await writeFile(join(full, "entries.json"), JSON.stringify({ entries: Array.from({ length: mostEntries }, (_, i) => entry({ id: i.toString(16).padStart(12, "0") })) }));
  await assert.rejects(createNotebook({ folder: full }).add({ kind: "board", title: "One more", notes: "" }, at), (error) => error instanceof NotebookRefused && error.why === "full");
});

test("removing an entry removes its photos too; sent marks when it went to the brain", async () => {
  const dir = await folder();
  const book = createNotebook({ folder: dir });
  const one = await book.add({ kind: "experiment", title: "Servo jitter", notes: "" }, at);
  const { photo } = await book.addPhoto(one.id, madeJpeg());
  const marked = await book.sent(one.id, new Date("2026-11-30T22:00:00.000Z"));
  assert.equal(marked.sentAt, "2026-11-30T22:00:00.000Z");
  assert.equal(await book.remove(one.id), true);
  assert.equal(await book.remove(one.id), false);
  assert.deepEqual(await readdir(join(dir, "photos")), []);
  assert.equal(await book.photo(photo), null);
});

test("a damaged file shows an empty notebook and refuses every change until it's fixed, saying so once", async () => {
  const dir = await folder();
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "entries.json"), "{ broken");
  const notes: unknown[] = [];
  const book = createNotebook({ folder: dir, note: (facts) => void notes.push(facts) });
  assert.deepEqual(await book.list(), []);
  await assert.rejects(book.add({ kind: "board", title: "x", notes: "" }, at), NotebookFileBad);
  await assert.rejects(book.remove("000000000000"), NotebookFileBad);
  assert.deepEqual(notes, [{ event: "bad file" }]);
  assert.equal(await readFile(join(dir, "entries.json"), "utf8"), "{ broken", "the file is left for Phil to look at");
});

test("the brain's note has the title, kind, London time, photo count and notes, and no photo itself", () => {
  const note = notebookNote(entry({ title: "Blink board", notes: "Dim LED.\nTry 220 ohm.", photos: ["0123456789abcdef", "fedcba9876543210"] }));
  assert.equal(note.title, "Lab notebook Blink board");
  assert.equal(note.text, "# Lab notebook: Blink board\n\n- Kind: Board\n- Logged: 2026-11-30 21:14 (London)\n- Photos: 2, kept on the hub (lab notebook entry 0123456789ab)\n\nDim LED.\nTry 220 ohm.\n");
  assert.doesNotMatch(note.text, /0123456789abcdef/, "never a photo's id, which would open it");
  assert.match(notebookNote(entry({ at: "2026-07-01T23:30:00.000Z" })).text, /Logged: 2026-07-02 00:30 \(London\)\n- Photos: none\n$/);
});

test("the notebook is a personal store: counted with the oldest entry and its bytes, and never forgotten from the privacy card", async () => {
  const folder = await mkdtemp(join(tmpdir(), "notebook-privacy-"));
  const book = createNotebook({ folder });
  await book.add({ kind: "board", title: "Example board", notes: "" }, new Date("2026-11-29T10:00:00.000Z"));
  await book.add({ kind: "print", title: "Example print", notes: "two" }, new Date("2026-11-30T10:00:00.000Z"));
  const [row] = personalStores({ notebook: book, files: { notebook: folder } });
  assert.deepEqual([row.id, row.place, row.forget, row.noForget], ["notebook", "disk", undefined, notebookNoForget]);
  const counted = await row.count(new Date("2026-11-30T12:00:00.000Z"));
  assert.deepEqual([counted.items, counted.unit, counted.oldest], [2, "entries", "2026-11-29T10:00:00.000Z"]);
  assert.ok((counted.bytes ?? 0) > 0);
});

test("an entry's title and notes can be changed and a photo taken off, with everything else about it kept", async () => {
  const folder = await mkdtemp(join(tmpdir(), "notebook-edit-"));
  const notebook = createNotebook({ folder });
  const entry = await notebook.add({ kind: "experiment", title: "Servo jitter", notes: "one" }, new Date("2026-12-24T10:00:00.000Z"));
  const { photo } = await notebook.addPhoto(entry.id, madeJpeg());
  await notebook.sent(entry.id, new Date("2026-12-24T11:00:00.000Z"));
  const changed = await notebook.edit(entry.id, { notes: "two\n  indented" });
  assert.deepEqual(changed, { ...entry, notes: "two\n  indented", photos: [photo], sentAt: "2026-12-24T11:00:00.000Z" });
  assert.deepEqual((await notebook.removePhoto(entry.id, photo)).photos, []);
  assert.equal(await notebook.photo(photo), null);
  await assert.rejects(notebook.removePhoto(entry.id, photo), NotebookRefused);
  await assert.rejects(notebook.edit("000000000000", { title: "x" }), NotebookRefused);
  assert.deepEqual([(await createNotebook({ folder }).get(entry.id))?.notes, await notebook.damaged()], ["two\n  indented", false]);
});
