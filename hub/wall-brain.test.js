// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { brainView, clusterSlots, isBrainPage, starsDrawn, starsFor } from "./wall-brain.js";

const now = new Date("2026-11-28T12:00:00Z");

/** @returns {import("./wall-brain.js").BrainPage} */
function page() {
  return {
    kind: "brain",
    told: true,
    ageMs: 60_000,
    builtAt: "2026-11-28T11:59:00.000Z",
    notes: 6,
    lastChange: "2026-11-28T09:00:00.000Z",
    folders: [
      { name: "me", count: 2, recent: 1, newest: { title: "About me", changedAt: "2026-11-27T10:00:00.000Z" } },
      { name: "projects", count: 2, recent: 2, newest: { title: "The garden", changedAt: "2026-11-28T09:00:00.000Z" } },
      { name: "knowledge", count: 1, recent: 0, newest: { title: "Gotchas", changedAt: "2026-10-25T09:00:00.000Z" } },
      { name: "archive", count: 1, recent: 0, newest: null },
    ],
    more: 0,
    links: [{ a: "me", b: "projects", count: 3 }, { a: "knowledge", b: "me", count: 1 }, { a: "archive", b: "me", count: 7 }],
    latest: [
      { title: "The garden", about: "why and decisions", folder: "projects", changedAt: "2026-11-28T09:00:00.000Z" },
      { title: "About me", about: null, folder: "me", changedAt: "2026-11-27T10:00:00.000Z" },
    ],
    inbox: { count: 4, notes: [{ title: "Second thing", day: "2026-11-28" }, { title: "First thing", day: "2026-11-27" }] },
  };
}

test("the brain page is checked before it's drawn", () => {
  assert.equal(isBrainPage(page()), true);
  assert.equal(isBrainPage({ ...page(), ageMs: 9 * 3_600_000 }), true, "Jarvis off for hours is an old page, not a broken one");
  assert.equal(isBrainPage({ ...page(), ageMs: -1 }), false);
  const good = page();
  for (const bad of [
    null,
    { ...good, kind: "code" },
    { ...good, told: "yes" },
    { ...good, notes: -1 },
    { ...good, lastChange: "soon" },
    { ...good, folders: [...good.folders, ...good.folders, ...good.folders] },
    { ...good, folders: Array.from({ length: 9 }, (_, i) => ({ ...good.folders[0], name: `f${i}` })), links: [] },
    { ...good, folders: [{ ...good.folders[0], name: "../me" }], links: [], latest: [] },
    { ...good, folders: [{ ...good.folders[0], name: "" }], links: [], latest: [] },
    { ...good, folders: [{ ...good.folders[0], newest: { title: "x".repeat(81), changedAt: good.builtAt } }] },
    { ...good, links: [{ a: "me", b: "nowhere", count: 1 }] },
    { ...good, links: [{ a: "me", b: "me", count: 1 }] },
    { ...good, latest: [{ ...good.latest[0], about: "x".repeat(161) }] },
    { ...good, latest: Array.from({ length: 7 }, () => good.latest[0]) },
    { ...good, inbox: { count: 1, notes: [{ title: "x", day: "today" }] } },
    { ...good, inbox: { count: 1, notes: Array.from({ length: 4 }, () => good.inbox.notes[0]) } },
  ]) assert.equal(isBrainPage(bad), false, JSON.stringify(bad)?.slice(0, 100));
  assert.equal(isBrainPage({ kind: "brain", told: false, ageMs: null, builtAt: null, notes: 0, lastChange: null, folders: [], more: 0, links: [], latest: [], inbox: { count: 0, notes: [] } }), true);
});

test("each folder is a cluster in its own place and colour, a star for each note, the ones changed this week brighter, labelled with its count and newest note", () => {
  const view = brainView(page(), now);
  assert.deepEqual(view.clusters.map((one) => [one.label, one.tone, one.x, one.y, one.stars.length, one.stars.filter((star) => star.bright).length]), [
    ["me/", "purple", clusterSlots[0].x, clusterSlots[0].y, 2, 1],
    ["projects/", "accent", clusterSlots[1].x, clusterSlots[1].y, 2, 2],
    ["knowledge/", "mint", clusterSlots[2].x, clusterSlots[2].y, 1, 0],
    ["archive/", "blue", clusterSlots[3].x, clusterSlots[3].y, 1, 0],
  ]);
  assert.deepEqual(view.clusters.map((one) => one.note), ["2 notes, 1 this week · newest: About me", "2 notes, 2 this week · newest: The garden", "1 note · newest: Gotchas", "1 note"]);
  assert.ok(new Set(view.clusters.map((one) => one.spin)).size > 1, "the clusters turn at different speeds");
});

test("a big folder draws at most sixty stars inside the same space, and the count still says how many", () => {
  const big = starsFor(300, 12);
  assert.equal(big.stars.length, starsDrawn);
  assert.equal(big.stars.filter((star) => star.bright).length, 12);
  assert.ok(big.radius <= 64 && starsFor(3, 0).radius <= big.radius);
  assert.ok(big.stars.every((star) => Math.hypot(star.x, star.y) <= big.radius + 6));
  const view = brainView({ ...page(), folders: [{ name: "projects", count: 300, recent: 12, newest: null }], links: [], notes: 300 }, now);
  assert.equal(view.clusters[0].note, "300 notes, 12 this week");
  assert.deepEqual(starsFor(0, 0), { stars: [], radius: 0 });
});

test("folders that link are joined, more strongly the more notes name each other", () => {
  const view = brainView(page(), now);
  assert.deepEqual(view.links.map((link) => [link.x, link.y, link.strength]), [
    [clusterSlots[0].x, clusterSlots[0].y, 2],
    [clusterSlots[2].x, clusterSlots[2].y, 1],
    [clusterSlots[3].x, clusterSlots[3].y, 3],
  ]);
  const first = view.links[0];
  assert.equal(first.len, Math.round(Math.hypot(clusterSlots[1].x - clusterSlots[0].x, clusterSlots[1].y - clusterSlots[0].y)));
});

test("the card counts the notes, says when the brain last changed and what's in the inbox, and lists the latest notes", () => {
  const view = brainView(page(), now);
  assert.deepEqual(view.rows, [
    { label: "Notes", value: "6", tone: "plain" },
    { label: "Last change", value: "today, 09:00", tone: "plain" },
    { label: "Waiting in the inbox", value: "4 notes", tone: "warm" },
    { label: "Summary from", value: "today, 11:59", tone: "plain" },
  ]);
  assert.deepEqual(view.inbox, ["Second thing", "First thing"]);
  assert.deepEqual(view.latest, [
    { title: "The garden", about: "why and decisions", where: "projects/ · today, 09:00" },
    { title: "About me", about: "", where: "me/ · Fri 27 Nov, 10:00" },
  ]);
  assert.equal(view.comet, true, "notes waiting in the inbox come in as a comet");
  const clear = brainView({ ...page(), inbox: { count: 0, notes: [] } }, now);
  assert.deepEqual([clear.rows[2], clear.comet], [{ label: "Waiting in the inbox", value: "none", tone: "good" }, false]);
  assert.match(view.note, /^Each folder turns slowly, a star for each note, brighter if it changed this week, joined where notes name each other\. Drawn from the summary Jarvis builds when the brain changes; the notes themselves stay with him\.$/);
  assert.match(brainView({ ...page(), more: 2 }, now).note, / 2 smaller folders aren't drawn\.$/);
  assert.equal(view.empty, "");
});

test("before Jarvis gives the summary, the page says what it's waiting for and draws nothing", () => {
  const view = brainView({ kind: "brain", told: false, ageMs: null, builtAt: null, notes: 0, lastChange: null, folders: [], more: 0, links: [], latest: [], inbox: { count: 0, notes: [] } }, now);
  assert.deepEqual([view.clusters, view.links, view.rows, view.latest, view.comet], [[], [], [], [], false]);
  assert.equal(view.empty, "Waiting for Jarvis's summary of the brain.");
  assert.equal(view.note, "Jarvis gives the hub a summary of the brain while he runs with his login for the hub. Until he has, there's nothing to draw.");
  const blank = brainView({ ...page(), notes: 0, folders: [], links: [], latest: [], lastChange: null, inbox: { count: 0, notes: [] } }, now);
  assert.deepEqual([blank.empty, blank.rows[1].value], ["The brain has no notes in its folders yet.", "none yet"]);
});

test("every cluster's place, at its biggest with a two-line label, stays on the wall, clear of the card on the right, the note at the bottom, the title and the other clusters", () => {
  const most = starsFor(1000, 0).radius;
  const label = 12 + 14 + 2 * 14;
  for (const slot of clusterSlots) {
    assert.ok(slot.x - 100 >= 0 && slot.x + 100 <= 984 - 8, `sideways ${JSON.stringify(slot)}`);
    assert.ok(slot.y - most >= 64 && slot.y + most + label <= 656, `up and down ${JSON.stringify(slot)}`);
    assert.ok(slot.x > 260 || slot.y - most >= 80, `clear of the title ${JSON.stringify(slot)}`);
  }
  for (let i = 0; i < clusterSlots.length; i++) for (let k = i + 1; k < clusterSlots.length; k++) assert.ok(Math.hypot(clusterSlots[i].x - clusterSlots[k].x, clusterSlots[i].y - clusterSlots[k].y) >= 2 * most + 40, `${i} and ${k} apart`);
});
