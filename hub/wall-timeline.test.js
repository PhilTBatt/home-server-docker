// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { dayOf, isTimelinePage, pathEnd, pathStart, pathY, timelineView, trailDots } from "./wall-timeline.js";

/** @returns {import("./wall-timeline.js").TimelinePage} */
function page() {
  return {
    kind: "timeline",
    records: 99,
    steps: [
      { title: "The server", note: "Ubuntu, Docker, Tailscale, AdGuard, Caddy", date: null, record: null },
      { title: "Home Hub API", note: "and the phone page at hub.home", date: null, record: null },
      { title: "Jarvis", note: "a chat that reads the brain", date: "2026-11-16", record: "0006" },
      { title: "The wall", note: "on the TV, through the Xbox", date: "2026-11-27", record: "0080" },
    ],
    now: { number: "0098", title: "The brain page, from a summary Jarvis builds", date: "2026-11-28" },
    tests: { api: 1843, jarvis: 1959, at: "2026-11-28T09:05:00Z" },
    repos: 2,
  };
}

test("the newest record's long title is cut by whole characters, never through an emoji", () => {
  for (const start of ["", "a"]) {
    const made = page();
    const note = timelineView({ ...made, now: { number: "0098", title: `${start}${"\u{1F389}".repeat(80)}`, date: null } }).marks.find((mark) => mark.kind === "now")?.note ?? "";
    assert.equal(note, note.toWellFormed());
    assert.ok(note.endsWith("\u2026") && [...note].length <= 64);
  }
});

test("the timeline page is checked before it's drawn", () => {
  assert.equal(isTimelinePage(page()), true);
  const good = page();
  for (const bad of [
    null,
    { ...good, kind: "code" },
    { ...good, records: -1 },
    { ...good, steps: [] },
    { ...good, steps: [{ ...good.steps[0], title: "" }] },
    { ...good, steps: [{ ...good.steps[2], date: "17 Nov" }] },
    { ...good, steps: [{ ...good.steps[2], record: "7" }] },
    { ...good, now: { ...good.now, number: "98" } },
    { ...good, now: { ...good.now, title: "x".repeat(121) } },
    { ...good, tests: { api: 1, jarvis: null, at: "soon" } },
    { ...good, repos: 1.5 },
    { ...good, steps: Array.from({ length: 21 }, () => good.steps[2]) },
  ]) assert.equal(isTimelinePage(bad), false, JSON.stringify(bad)?.slice(0, 100));
  assert.equal(isTimelinePage({ ...good, records: null, now: null, tests: null, repos: null }), true);
});

test("each step is a mark on the path, dated by its record, the ones before the records say so, then now, then a dotted next", () => {
  const view = timelineView(page());
  assert.deepEqual(view.marks.map((mark) => [mark.when, mark.title, mark.kind, mark.above]), [
    ["Before the records", "The server", "done", true],
    ["Before the records", "Home Hub API", "done", false],
    ["16 Nov", "Jarvis", "done", true],
    ["27 Nov", "The wall", "done", false],
    ["Now · 28 Nov", "Record 0098", "now", true],
    ["Next", "", "next", false],
  ]);
  assert.equal(view.marks[5].note, "", "the page doesn't know what's queued, so it doesn't say");
  assert.equal(view.marks[4].note, "The brain page, from a summary Jarvis builds");
  assert.deepEqual([view.marks[0].x, view.marks.at(-1)?.x], [pathStart, pathEnd]);
  assert.ok(view.marks.every((mark) => mark.y === pathY(mark.x)));
  assert.deepEqual(view.marks.map((mark) => mark.d), [13, 13, 13, 13, 18, 12]);
});

test("a step whose record has gone says which, and with no newer record the last step is now", () => {
  const view = timelineView({ ...page(), steps: [...page().steps.slice(0, 2), { ...page().steps[2], date: null }, page().steps[3]], now: null });
  assert.equal(view.marks[2].when, "Record 0006");
  assert.deepEqual(view.marks.map((mark) => mark.kind), ["done", "done", "done", "now", "next"]);
  assert.equal(timelineView({ ...page(), now: { number: "0098", date: null, title: "x".repeat(100) } }).marks[4].when, "Now");
  assert.equal(timelineView({ ...page(), now: { number: "0099", date: null, title: "x".repeat(100) } }).marks[4].note.length, 64);
});

test("the path is solid up to now and dotted after, and the dots that flow follow the solid part", () => {
  const view = timelineView(page());
  const nowX = view.marks[4].x;
  assert.equal(view.trail.length, trailDots);
  assert.ok(view.trail.every((dot) => dot.done === dot.x <= nowX && dot.y === pathY(dot.x)));
  assert.ok(view.trail.some((dot) => !dot.done));
  assert.ok(view.line.startsWith(`${pathStart},${pathY(pathStart)}`) && view.line.endsWith(`${nowX},${pathY(nowX)}`));
  assert.ok(view.flowPath.startsWith(`M${pathStart},${pathY(pathStart)} L`));
});

test("the pills count the records, the tests the last run passed and the repos catch-up reads, leaving out what isn't known", () => {
  assert.deepEqual(timelineView(page()).pills.map((pill) => pill.text), ["99 decision records", "1,843 API tests", "1,959 Jarvis tests", "Tests last run 28 Nov", "2 repos"]);
  assert.equal(timelineView({ ...page(), tests: { api: 1, jarvis: 2, at: "2026-11-28T23:30:00Z" } }).pills[3].text, "Tests last run 28 Nov", "the day in London");
  assert.equal(timelineView({ ...page(), tests: { api: 1, jarvis: 2, at: "2026-06-30T23:30:00Z" } }).pills[3].text, "Tests last run 1 Jul", "the day in London, in summer time");
  assert.deepEqual(timelineView({ ...page(), tests: { api: null, jarvis: null, at: "2026-11-28T09:05:00Z" }, repos: 0 }).pills.map((pill) => pill.text), ["99 decision records"], "no test pill without a count, and no repos pill for none");
  const unknown = timelineView({ ...page(), records: null, tests: null, repos: null });
  assert.deepEqual(unknown.pills, [{ text: "The records couldn't be read", tone: "warn" }]);
  assert.equal(unknown.note, "The decision records couldn't be read, so the steps have no dates.");
  assert.deepEqual(timelineView({ ...page(), records: 1, tests: { api: 1, jarvis: null, at: "2026-11-28T09:05:00Z" }, repos: 1 }).pills.map((pill) => pill.text), ["1 decision record", "1 API test", "Tests last run 28 Nov", "1 repo"]);
  assert.match(timelineView(page()).note, /^The main steps so far, as one path from the first server to now\. Each step after the first two is dated by its decision record\. The dotted end is what comes next\.$/);
});

test("days read as the day and month, whatever the server's time zone", () => {
  assert.deepEqual([dayOf("2026-11-17"), dayOf("2026-03-29"), dayOf(null)], ["17 Nov", "29 Mar", ""]);
});

test("every mark's label stays on the wall, above or below the path, clear of the title and the note", () => {
  for (let count = 3; count <= 20; count++) {
    const steps = Array.from({ length: count }, (_, i) => ({ title: `Step ${i}`, note: "a note", date: "2026-11-17", record: "0007" }));
    const view = timelineView({ ...page(), steps });
    for (const mark of view.marks) {
      assert.ok(mark.x - 64 >= 0 && mark.x + 64 <= 1280, `${count}: ${mark.x}`);
      assert.ok(mark.above ? mark.y - 18 - 70 >= 80 : mark.y + 18 + 70 <= 660, `${count}: ${mark.y}`);
    }
  }
});
