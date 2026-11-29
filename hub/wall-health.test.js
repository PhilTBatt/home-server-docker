// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { beatBase, beatPoints, beatWidth, healthNote, healthNoteFor, healthView, isHealthPage, upWords } from "./wall-health.js";

/** @returns {import("./wall-health.js").HealthPage} */
function page() {
  return {
    kind: "health",
    state: "ok",
    headline: "Everything's healthy",
    unchecked: 17,
    groups: ["front", "media", "watching", "jarvis"].map((id) => ({ id, title: id, note: "a note", tiles: [{ id: `${id}-one`, state: "ok", line: "Answering", note: "" }, { id: `${id}-two`, state: "unchecked", line: "Not checked", note: "runs when used" }] })),
    cards: ["kuma", "heartbeat", "backups"].map((id) => ({ id, title: id, state: "ok", value: "OK", note: "Fine." })),
    others: [{ name: "Wi-Fi", state: "ok" }],
    memory: { used: 5222, total: 7987 },
    disk: { used: 50, total: 230 },
    memoryState: "ok",
    diskState: "warn",
    upSeconds: 4 * 86400 + 3 * 3600,
    beat: true,
    beszel: "off",
    beszelWhy: null,
    cpu: null,
    heat: null,
    cpuState: "unchecked",
    heatState: "unchecked",
  };
}

/** @returns {import("./wall-health.js").HealthPage} */
function read() {
  return { ...page(), beszel: "ok", cpu: 12, heat: { sensor: "k10temp", celsius: 54.4 }, cpuState: "ok", heatState: "ok" };
}

test("the hub's health page is checked before it's drawn", () => {
  assert.equal(isHealthPage(page()), true);
  const good = page();
  for (const bad of [
    null,
    { ...good, kind: "server" },
    { ...good, state: "fine" },
    { ...good, beat: "yes" },
    { ...good, memory: { used: 9, total: 8 } },
    { ...good, disk: { used: 1, total: 0 } },
    { ...good, upSeconds: -1 },
    { ...good, diskState: "full" },
    { ...good, memoryState: undefined },
    { ...good, groups: good.groups.slice(1) },
    { ...good, groups: [good.groups[1], good.groups[0], ...good.groups.slice(2)] },
    { ...good, groups: good.groups.map((group) => ({ ...group, tiles: [{ ...group.tiles[0], state: "fine" }] })) },
    { ...good, groups: good.groups.map((group) => ({ ...group, tiles: [{ ...group.tiles[0], line: "x".repeat(41) }] })) },
    { ...good, groups: good.groups.map((group) => ({ ...group, tiles: Array.from({ length: 8 }, () => group.tiles[0]) })) },
    { ...good, cards: good.cards.slice(0, 2) },
    { ...good, cards: good.cards.map((card) => ({ ...card, note: "x".repeat(81) })) },
    { ...good, others: Array.from({ length: 13 }, () => good.others[0]) },
  ]) assert.equal(isHealthPage(bad), false, JSON.stringify(bad)?.slice(0, 100));
  assert.equal(isHealthPage({ ...good, memory: null, disk: null, upSeconds: null }), true);
});

test("Beszel's fields on the health page are checked too", () => {
  const good = read();
  assert.equal(isHealthPage(good), true);
  assert.equal(isHealthPage({ ...good, cpu: null, heat: null, cpuState: "unchecked", heatState: "unchecked" }), true);
  assert.equal(isHealthPage({ ...good, beszel: "failed", beszelWhy: "x".repeat(80), cpu: null, heat: null }), true);
  assert.equal(isHealthPage({ ...good, cpu: 0, heat: { sensor: "", celsius: -50 } }), true);
  assert.equal(isHealthPage({ ...good, cpu: 100, heat: { sensor: "s".repeat(40), celsius: 150 } }), true);
  const { beszel, ...withoutBeszel } = good;
  assert.equal(beszel, "ok");
  for (const bad of [
    withoutBeszel,
    { ...good, beszel: "on" },
    { ...good, beszel: null },
    { ...good, beszelWhy: "x".repeat(81) },
    { ...good, beszelWhy: "" },
    { ...good, beszelWhy: 3 },
    { ...good, beszelWhy: undefined },
    { ...good, cpu: 101 },
    { ...good, cpu: -1 },
    { ...good, cpu: Number.NaN },
    { ...good, cpu: "12" },
    { ...good, cpu: undefined },
    { ...good, heat: { sensor: "k10temp", celsius: 151 } },
    { ...good, heat: { sensor: "k10temp", celsius: -51 } },
    { ...good, heat: { sensor: "k10temp", celsius: Number.POSITIVE_INFINITY } },
    { ...good, heat: { sensor: "s".repeat(41), celsius: 54 } },
    { ...good, heat: { sensor: 1, celsius: 54 } },
    { ...good, heat: { celsius: 54 } },
    { ...good, heat: [54] },
    { ...good, heat: undefined },
    { ...good, cpuState: "busy" },
    { ...good, heatState: "hot" },
    { ...good, cpuState: undefined },
  ]) assert.equal(isHealthPage(bad), false, JSON.stringify(bad)?.slice(-160));
});

test("with Beszel read, CPU and heat join memory and disk as vitals", () => {
  assert.deepEqual(healthView(read()).vitals.slice(2), [{ label: "CPU", value: "12% busy", pct: 12, state: "ok" }, { label: "Heat", value: "54\u00b0C, k10temp", pct: 54, state: "ok" }]);
  assert.deepEqual(healthView(read()).vitals.map((vital) => vital.label), ["Memory", "Disk", "CPU", "Heat"]);
  const hot = healthView({ ...read(), cpu: 93.6, cpuState: "warn", heat: { sensor: "", celsius: 112 }, heatState: "problem" }).vitals.slice(2);
  assert.deepEqual(hot, [{ label: "CPU", value: "94% busy", pct: 94, state: "warn" }, { label: "Heat", value: "112\u00b0C", pct: 100, state: "problem" }], "the bar stops at full and a sensor with no name is left out");
  assert.equal(healthView({ ...read(), heat: { sensor: "acpitz", celsius: -5 } }).vitals[3].pct, 0);
  assert.deepEqual(healthView({ ...read(), cpu: null, heat: null, cpuState: "unchecked", heatState: "unchecked" }).vitals.slice(2).map((vital) => [vital.label, vital.value, vital.pct, vital.state]), [["CPU", "Couldn't read it", null, "unchecked"], ["Heat", "Couldn't read it", null, "unchecked"]]);
  assert.deepEqual(healthView(page()).vitals.map((vital) => vital.label), ["Memory", "Disk"], "with Beszel off there are only the two, as before");
  assert.deepEqual(healthView({ ...read(), beszel: "failed", beszelWhy: "Beszel can't reach its agent just now" }).vitals.map((vital) => vital.label), ["Memory", "Disk"], "and when it failed, its old numbers aren't shown");
});

test("the note under the vitals says where the numbers come from", () => {
  assert.equal(healthNoteFor(page()), healthNote);
  assert.equal(healthNote, "Only what the hub already checks. It has no Docker access, so a container it doesn't check says so, and the CPU and heat aren't read.");
  assert.equal(healthNoteFor(read()), "Container states, CPU and heat come from Beszel, read every 30 seconds. The hub itself has no Docker access.");
  assert.equal(healthNoteFor({ ...read(), beszel: "failed", beszelWhy: "Beszel's user for the hub must be read-only" }), "Beszel couldn't be read just now (Beszel's user for the hub must be read-only), so containers show as not checked.");
  assert.equal(healthNoteFor({ ...read(), beszel: "failed", beszelWhy: null }), "Beszel couldn't be read just now, so containers show as not checked.");
});

test("memory and disk are shown as used of total with a bar, and say so when they couldn't be read", () => {
  const view = healthView(page());
  assert.deepEqual(view.vitals, [{ label: "Memory", value: "5.1 of 7.8 GB in use", pct: 65, state: "ok" }, { label: "Disk", value: "50 of 230 GB in use", pct: 22, state: "warn" }], "each carries the server check's state for it, so a warning shows on its row");
  assert.deepEqual(healthView({ ...page(), memory: null, disk: null, upSeconds: null }).vitals.map((vital) => [vital.value, vital.pct]), [["Couldn't read it", null], ["Couldn't read it", null]]);
  assert.equal(healthView({ ...page(), upSeconds: null }).up, "Up time unknown");
  assert.equal(view.sub, "· 17 not checked by the hub");
  assert.equal(healthView({ ...page(), unchecked: 0 }).sub, "");
  assert.deepEqual(["ok", "warn", "problem", "unknown"].map((state) => healthView({ ...page(), state }).dot), ["ok", "warn", "problem", "unknown"]);
});

test("up time reads as days and hours, hours, or minutes", () => {
  assert.equal(upWords(4 * 86400 + 3 * 3600 + 59), "Up 4 days, 3 hours");
  assert.equal(upWords(86400), "Up 1 day");
  assert.equal(upWords(86400 + 3600), "Up 1 day, 1 hour");
  assert.equal(upWords(5 * 3600 + 120), "Up 5 hours");
  assert.equal(upWords(60), "Up 1 minute");
  assert.equal(upWords(0), "Up 0 minutes");
});

test("the heartbeat line beats while the heartbeat is pinging, and is flat when it isn't", () => {
  assert.equal(beatPoints(false), `0,${beatBase} ${beatWidth},${beatBase}`);
  const points = beatPoints(true).split(" ").map((point) => point.split(",").map(Number));
  assert.deepEqual(points[0], [0, beatBase]);
  assert.deepEqual(points.at(-1), [beatWidth, beatBase]);
  assert.ok(points.every(([x, y]) => x >= 0 && x <= beatWidth && y >= 0 && y <= 96), "every point is inside the line's box");
  assert.ok(points.slice(1).every(([x], i) => x >= points[i][0]), "the line only goes forward");
  assert.ok(points.some(([, y]) => y < beatBase - 30), "with a spike in each beat");
  assert.equal(healthView(page()).points, beatPoints(true));
  assert.equal(healthView({ ...page(), beat: false }).points, beatPoints(false));
});

test("every Kuma card the hub can make passes the wall's check: each state, the longest value and note, and the off card", () => {
  const long = `${"Monitor with a very long name ".repeat(3).slice(0, 79)}…`;
  /** @type {import("./wall-health.js").HealthCard[]} */
  const kuma = [
    { id: "kuma", title: "Uptime Kuma", state: "unchecked", value: "Not read by the hub", note: "Its own page, uptime.home, has every monitor" },
    { id: "kuma", title: "Uptime Kuma", state: "ok", value: "200 of 200 up", note: "24-hour uptime 99.8%" },
    { id: "kuma", title: "Uptime Kuma", state: "ok", value: "12 of 12 up", note: "199 in maintenance · 24-hour uptime 100.0%" },
    { id: "kuma", title: "Uptime Kuma", state: "ok", value: "3 of 3 up", note: "Every monitor is up" },
    { id: "kuma", title: "Uptime Kuma", state: "warn", value: "0 of 200 up", note: long },
    { id: "kuma", title: "Uptime Kuma", state: "problem", value: "199 down of 200", note: long },
    { id: "kuma", title: "Uptime Kuma", state: "problem", value: "1 down of 12", note: `Incident: ${"i".repeat(69)}…` },
    { id: "kuma", title: "Uptime Kuma", state: "unchecked", value: "Couldn't read Kuma", note: `${"w".repeat(79)}…` },
    { id: "kuma", title: "Uptime Kuma", state: "unchecked", value: "Couldn't read Kuma", note: "The hub couldn't read Kuma's status page" },
    { id: "kuma", title: "Uptime Kuma", state: "unchecked", value: "No monitors", note: "Kuma's status page shows no monitors" },
  ];
  for (const card of kuma) {
    assert.ok(card.value.length <= 30 && card.note.length <= 80);
    for (const base of [page(), read()]) assert.equal(isHealthPage({ ...base, state: "problem", headline: "12 things to look at", cards: [card, ...base.cards.slice(1)] }), true, JSON.stringify(card));
  }
  assert.equal(isHealthPage({ ...page(), cards: [{ ...kuma[5], value: "x".repeat(31) }, ...page().cards.slice(1)] }), false, "the limits are still the wall's");
  assert.equal(isHealthPage({ ...page(), cards: [{ ...kuma[5], note: "x".repeat(81) }, ...page().cards.slice(1)] }), false);
  assert.equal(isHealthPage({ ...page(), cards: [{ ...kuma[5], note: "" }, ...page().cards.slice(1)] }), false, "a card always has a note");
});
