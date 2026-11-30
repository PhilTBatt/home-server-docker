import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";
import { isMemoryPage, memoryView, sizeWords } from "./wall-memory.js";

const pasted = {"kind":"memory","source":{"state":"ok","why":null},"memoryPct":71.3,"swap":{"totalMB":4096,"usedMB":3500,"pct":85.4},"swapState":"high","top":[{"name":"jellyfin","memoryMB":1240.6,"pct":53.5},{"name":"speech","memoryMB":900,"pct":38.8},{"name":"api","memoryMB":140.4,"pct":6},{"name":"caddy","memoryMB":40,"pct":1.7}],"containers":4,"containersMB":2321,"seenAt":"2026-11-28T11:59:40.000Z"};
const failed = { kind: "memory", source: { state: "failed", why: "couldn't reach Beszel" }, memoryPct: null, swap: null, swapState: "unknown", top: [], containers: 0, containersMB: 0, seenAt: null };

test("the API's real memory page, pasted from memoryPage(), is taken as it is, and so is a failed one", () => {
  assert.equal(isMemoryPage(pasted), true);
  assert.equal(isMemoryPage(failed), true);
  assert.equal(isMemoryPage({ ...failed, source: { state: "failed", why: null } }), true);
  assert.equal(isMemoryPage({ ...pasted, swap: null, swapState: "none" }), true);
});

test("the wall refuses a page with a key too many or too few, odd numbers, odd names or a mismatched swap", () => {
  const bad = [
    null, [], "memory",
    { ...pasted, kind: "health" },
    { ...pasted, extra: 1 },
    (({ seenAt, ...rest }) => rest)(pasted),
    { ...pasted, memoryPct: 101 },
    { ...pasted, memoryPct: Number.NaN },
    { ...pasted, swap: { ...pasted.swap, usedMB: 5000 } },
    { ...pasted, swap: { ...pasted.swap, totalMB: 0, usedMB: 0 } },
    { ...pasted, swap: { ...pasted.swap, extra: 1 } },
    { ...pasted, swapState: "lots" },
    { ...pasted, swapState: "none" },
    { ...pasted, swap: null, swapState: "high" },
    { ...pasted, top: [...pasted.top, ...pasted.top, ...pasted.top] },
    { ...pasted, top: [{ name: "<b>x</b>", memoryMB: 1, pct: 1 }] },
    { ...pasted, top: [{ name: "a\u200bb", memoryMB: 1, pct: 1 }] },
    { ...pasted, top: [{ name: "x".repeat(41), memoryMB: 1, pct: 1 }] },
    { ...pasted, top: [{ name: "api", memoryMB: -1, pct: 1 }] },
    { ...pasted, containers: 2 },
    { ...pasted, containers: 1.5 },
    { ...pasted, seenAt: "yesterday" },
    { ...pasted, source: { state: "off", why: null } },
    { ...pasted, source: { state: "failed", why: "x".repeat(81) } },
    { ...failed, top: pasted.top, containers: 4 },
  ];
  for (const [i, page] of bad.entries()) assert.equal(isMemoryPage(page), false, `case ${i}`);
});

test("the view names the biggest container, the two meters and a row per container, bars against the biggest", () => {
  const view = memoryView(pasted);
  assert.equal(view.headline, "jellyfin uses the most");
  assert.equal(view.sub, "1.2 GB, 54% of what the containers use \u00b7 4 containers running");
  assert.equal(view.tone, "warn");
  assert.deepEqual(view.meters, [
    { label: "Memory", value: "71% in use", sub: "The containers use 2.3 GB of it", pct: 71, tone: "ok" },
    { label: "Swap", value: "85% full", sub: "3.4 GB of 4.0 GB \u00b7 over 75%", pct: 85, tone: "warn" },
  ]);
  assert.deepEqual(view.rows.map((row) => [row.name, row.value, row.share, row.width, row.top]), [["jellyfin", "1.2 GB", "54%", 100, true], ["speech", "900 MB", "39%", 73, false], ["api", "140 MB", "6%", 11, false], ["caddy", "40 MB", "2%", 3, false]]);
  assert.equal(view.empty, "");
});

test("no swap, an unread swap, no containers and a failed read each say so plainly", () => {
  assert.deepEqual(memoryView({ ...pasted, swap: null, swapState: "none" }).meters[1], { label: "Swap", value: "None set up", sub: "The server has no swap to fall back on", pct: null, tone: "quiet" });
  assert.equal(memoryView({ ...pasted, swap: null, swapState: "unknown" }).meters[1].value, "Couldn't read it");
  const empty = memoryView({ ...pasted, top: [], containers: 0, containersMB: 0, swap: { totalMB: 4096, usedMB: 10, pct: 0.2 }, swapState: "ok" });
  assert.deepEqual([empty.headline, empty.sub, empty.tone, empty.rows.length], ["No containers to rank", "0 containers running", "ok", 0]);
  assert.notEqual(empty.empty, "");
  const down = memoryView(failed);
  assert.deepEqual([down.headline, down.sub, down.meters.length, down.rows.length], ["Couldn't read Beszel", "couldn't reach Beszel", 0, 0]);
  assert.equal(memoryView({ ...failed, source: { state: "failed", why: null } }).sub, "The hub couldn't read the server's memory just now");
  assert.deepEqual([sizeWords(0), sizeWords(1023.4), sizeWords(1536)], ["0 MB", "1023 MB", "1.5 GB"]);
});

const hubFolder = existsSync("hub/wall.js") ? "hub" : ".";

test("the page is wired into the wall: details read, on the map of maps after GitHub, its own stage word among the full pages, mem- classes only, still, and paused for reduced motion", () => {
  assert.ok(detailPages.includes("memory"));
  assert.ok(pageGroups.find((group) => group.name === "The server")?.ids.includes("memory"));
  const js = readFileSync(`${hubFolder}/wall.js`, "utf8");
  const css = readFileSync(`${hubFolder}/wall.css`, "utf8");
  const html = readFileSync(`${hubFolder}/wall.html`, "utf8");
  assert.match(js, /export const fullPages = \[[^\]]*"mem-shown"/);
  assert.match(js, /stage\.classList\.toggle\("mem-shown", shown\)/);
  const section = html.slice(html.indexOf('<section id="memory"'), html.indexOf('<section id="github"'));
  assert.ok(section.includes('id="mem-rows"') && section.includes('id="mem-left"'));
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^mem-/, one);
  const shown = js.slice(js.indexOf("function showMemory"), js.indexOf("function showGithub"));
  assert.doesNotMatch(shown, /innerHTML|srcdoc|https?:/);
  const classes = [...shown.matchAll(/(?:made\("[a-z]+", |line\()[`"]([^`"$]*)/g)].flatMap((one) => one[1].split(" ").filter((word) => word !== ""));
  assert.ok(classes.length >= 10);
  for (const one of classes) assert.match(one, /^mem-/, one);
  const memFrom = css.indexOf(".mem-page {");
  const memAfter = css.slice(memFrom).search(/\n\.(?!mem-|stage\.mem-)[^\n]*\{/);
  const memCss = memAfter === -1 ? css.slice(memFrom) : css.slice(memFrom, memFrom + memAfter);
  assert.doesNotMatch(css.slice(0, css.indexOf(".mem-page {")), /\.mem-|mem-shown/, "nothing else in wall.css uses the mem- prefix");
  assert.equal((memCss.match(/@keyframes/g) ?? []).length, 0, "no animation of its own");
  assert.match(memCss, /@media \(prefers-reduced-motion: reduce\) \{\n  \.mem-page \{\n    animation: none;/);
});
