import assert from "node:assert/strict";
import test from "node:test";
import { brainKeptMs, brainPage, createBrainMaps, isBrainPath, latestNotesShown, mostBrainNotes, mostFoldersShown, readBrainMap, type BrainMap, type BrainNote } from "./brain.js";

const now = new Date("2026-11-28T12:00:00Z");
const note = (path: string, changedAt: string, title = path.split("/").at(-1)?.replace(".md", "") ?? "x", about: string | null = null): BrainNote => ({ path, title, about, reviewed: null, changedAt });

function sample(): BrainMap {
  return {
    builtAt: "2026-11-28T11:59:00.000Z",
    notes: [
      note("me/about.md", "2026-11-27T10:00:00.000Z", "About me", "background and setup"),
      note("me/people.md", "2026-10-01T10:00:00.000Z", "People"),
      note("projects/garden/README.md", "2026-11-28T09:00:00.000Z", "The garden", "why and decisions"),
      note("projects/garden/ideas.md", "2026-11-20T09:00:00.000Z", "Plants to try"),
      note("knowledge/gotchas.md", "2026-11-25T09:00:00.000Z", "Gotchas"),
      note("work/notes.md", "2026-09-01T09:00:00.000Z", "Work notes"),
      note("ideas/one.md", "2026-11-26T09:00:00.000Z", "One idea"),
      note("archive/old.md", "2025-01-01T09:00:00.000Z", "Old"),
    ],
    links: [
      { from: "me", to: "projects", count: 3 },
      { from: "knowledge", to: "me", count: 1 },
      { from: "archive", to: "me", count: 1 },
    ],
    inbox: [
      { title: "Second thing", day: "2026-11-28" },
      { title: "First thing", day: "2026-11-27" },
      { title: "Third", day: "2026-11-26" },
      { title: "Fourth", day: "2026-11-25" },
    ],
    skipped: 1,
  };
}

test("a brain path is a note in a folder, at most three folders deep, of plain names", () => {
  for (const good of ["me/about.md", "projects/garden/README.md", "work/a/b/deep.md"]) assert.equal(isBrainPath(good), true, good);
  for (const bad of ["about.md", "work/a/b/c/too-deep.md", "me/odd name.md", "me/../x.md", "../me/x.md", "me/.x.md", "me/x.txt", 3, null, `me/${"x".repeat(130)}.md`]) assert.equal(isBrainPath(bad), false, String(bad));
});

test("the summary is taken only in its exact shape, with plain text, real dates and within its limits", () => {
  assert.deepEqual(readBrainMap({ brain: sample() }), sample());
  const good = sample();
  const bads: unknown[] = [
    null,
    sample(),
    { brain: sample(), extra: 1 },
    { brain: { ...good, extra: 1 } },
    { brain: { ...good, builtAt: "soon" } },
    { brain: { ...good, notes: [{ ...good.notes[0], title: "" }] } },
    { brain: { ...good, notes: [{ ...good.notes[0], title: "x".repeat(81) }] } },
    { brain: { ...good, notes: [{ ...good.notes[0], title: " padded" }] } },
    { brain: { ...good, notes: [{ ...good.notes[0], title: "bad\u202eturn" }] } },
    { brain: { ...good, notes: [{ ...good.notes[0], about: "line\nbreak" }] } },
    { brain: { ...good, notes: [{ ...good.notes[0], about: "x".repeat(161) }] } },
    { brain: { ...good, notes: [{ ...good.notes[0], reviewed: "2 Nov" }] } },
    { brain: { ...good, notes: [{ ...good.notes[0], reviewed: "2026-02-30" }] } },
    { brain: { ...good, notes: [{ ...good.notes[0], title: "isolated\u2067turn" }] } },
    { brain: { ...good, notes: [{ ...good.notes[0], title: "arabic\u061cmark" }] } },
    { brain: { ...good, inbox: [{ title: "x", day: "2026-13-01" }] } },
    { brain: { ...good, notes: [{ ...good.notes[0], changedAt: "yesterday" }] } },
    { brain: { ...good, notes: [{ ...good.notes[0], path: "../escape.md" }] } },
    { brain: { ...good, notes: [{ ...good.notes[0], text: "the note itself" }] } },
    { brain: { ...good, notes: [good.notes[0], good.notes[0]] } },
    { brain: { ...good, notes: Array.from({ length: mostBrainNotes + 1 }, (_, i) => note(`me/n${i}.md`, good.builtAt)) } },
    { brain: { ...good, links: [{ from: "me", to: "me", count: 1 }] } },
    { brain: { ...good, links: [{ from: "me", to: "projects", count: 0 }] } },
    { brain: { ...good, links: [{ from: "me/x", to: "projects", count: 1 }] } },
    { brain: { ...good, inbox: [{ title: "x", day: "today" }] } },
    { brain: { ...good, inbox: [{ title: "x\u0007", day: "2026-11-28" }] } },
    { brain: { ...good, skipped: -1 } },
  ];
  for (const bad of bads) assert.equal(readBrainMap(bad), null, JSON.stringify(bad)?.slice(0, 120));
});

test("the most linked note is taken when an up to date Jarvis sends it, left out when an older one doesn't, and refused in the wrong shape", () => {
  const given = { ...sample(), mostLinked: { title: "The garden", count: 4 } };
  assert.deepEqual(readBrainMap({ brain: given }), given);
  assert.deepEqual(readBrainMap({ brain: { ...sample(), mostLinked: null } }), sample());
  const maps = createBrainMaps();
  maps.tell({ brain: given }, 0);
  assert.deepEqual(brainPage(maps.view(1), now).mostLinked, { title: "The garden", count: 4 });
  maps.tell({ brain: sample() }, 0);
  assert.equal("mostLinked" in brainPage(maps.view(1), now), false);
  for (const bad of ["The garden", { title: "The garden" }, { title: "", count: 1 }, { title: "x".repeat(81), count: 1 }, { title: "bad\u202eturn", count: 1 }, { title: "The garden", count: 0 }, { title: "The garden", count: 1.5 }, { title: "The garden", count: 4, path: "me/a.md" }]) assert.equal(readBrainMap({ brain: { ...sample(), mostLinked: bad } }), null, JSON.stringify(bad));
});

test("the hub keeps the last summary in memory for half an hour, says when it changed, and refuses one in the wrong shape without losing the last", () => {
  const maps = createBrainMaps();
  assert.equal(maps.view(0), null);
  assert.deepEqual(maps.tell({ brain: sample() }, 1000), { notes: 8, inbox: 4, changed: true });
  assert.deepEqual(maps.tell({ brain: { ...sample(), builtAt: "2026-11-28T11:59:30.000Z" } }, 2000), { notes: 8, inbox: 4, changed: false }, "built again but the same");
  assert.equal("refused" in maps.tell({ brain: { nope: true } }, 3000), true);
  assert.deepEqual(maps.view(2000 + 60_000)?.ageMs, 60_000);
  assert.equal(maps.view(2000 + brainKeptMs + 1), null);
  assert.deepEqual(maps.tell({ brain: { ...sample(), notes: sample().notes.slice(1) } }, 5000), { notes: 7, inbox: 4, changed: true });
});

test("before Jarvis gives it, the page says so and draws nothing", () => {
  assert.deepEqual(brainPage(null, now), { kind: "brain", told: false, ageMs: null, builtAt: null, notes: 0, lastChange: null, folders: [], more: 0, links: [], latest: [], inbox: { count: 0, notes: [] } });
});

test("the page has each folder in the brain's order with its count, notes changed this week and newest note, the links between them, the latest notes and the inbox's first titles", () => {
  const page = brainPage({ map: sample(), ageMs: 90_000 }, now);
  assert.deepEqual([page.kind, page.told, page.ageMs, page.builtAt, page.notes, page.lastChange], ["brain", true, 90_000, "2026-11-28T11:59:00.000Z", 8, "2026-11-28T09:00:00.000Z"]);
  assert.deepEqual(page.folders, [
    { name: "me", count: 2, recent: 1, newest: { title: "About me", changedAt: "2026-11-27T10:00:00.000Z" } },
    { name: "projects", count: 2, recent: 1, newest: { title: "The garden", changedAt: "2026-11-28T09:00:00.000Z" } },
    { name: "knowledge", count: 1, recent: 1, newest: { title: "Gotchas", changedAt: "2026-11-25T09:00:00.000Z" } },
    { name: "ideas", count: 1, recent: 1, newest: { title: "One idea", changedAt: "2026-11-26T09:00:00.000Z" } },
    { name: "work", count: 1, recent: 0, newest: { title: "Work notes", changedAt: "2026-09-01T09:00:00.000Z" } },
    { name: "archive", count: 1, recent: 0, newest: { title: "Old", changedAt: "2025-01-01T09:00:00.000Z" } },
  ]);
  assert.equal(page.more, 0);
  assert.deepEqual(page.links, [{ a: "me", b: "projects", count: 3 }, { a: "knowledge", b: "me", count: 1 }, { a: "archive", b: "me", count: 1 }]);
  assert.deepEqual(page.latest.map((one) => [one.title, one.folder]), [["The garden", "projects"], ["About me", "me"], ["One idea", "ideas"], ["Gotchas", "knowledge"], ["Plants to try", "projects"], ["People", "me"]]);
  assert.equal(page.latest.length, latestNotesShown);
  assert.deepEqual(page.latest[0], { title: "The garden", about: "why and decisions", folder: "projects", changedAt: "2026-11-28T09:00:00.000Z" });
  assert.deepEqual(page.inbox, { count: 4, notes: [{ title: "Second thing", day: "2026-11-28" }, { title: "First thing", day: "2026-11-27" }, { title: "Third", day: "2026-11-26" }] });
  assert.ok(!JSON.stringify(page).includes("path"), "no note's path reaches the page");
});

test("past eight folders the biggest are drawn and the rest counted, with only the links between drawn folders", () => {
  const notes = Array.from({ length: 11 }, (_, i) => Array.from({ length: i + 1 }, (_, k) => note(`f${String.fromCharCode(97 + i)}/n${k}.md`, "2026-11-01T00:00:00.000Z"))).flat();
  const page = brainPage({ map: { ...sample(), notes, links: [{ from: "fa", to: "fk", count: 2 }, { from: "fj", to: "fk", count: 1 }] }, ageMs: 0 }, now);
  assert.equal(page.folders.length, mostFoldersShown);
  assert.deepEqual(page.folders.map((folder) => folder.name), ["fk", "fj", "fi", "fh", "fg", "ff", "fe", "fd"]);
  assert.equal(page.more, 3);
  assert.deepEqual(page.links, [{ a: "fj", b: "fk", count: 1 }]);
});
