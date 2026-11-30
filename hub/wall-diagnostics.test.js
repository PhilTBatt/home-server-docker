// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { detailEvery, detailEveryMs, detailPages, detailsDue } from "./wall-cards.js";
import { diagnosticsEveryMs, diagnosticsRunning, diagnosticsView, isDiagnosticsPage, needsShown, readDiagnosticsPage, ringDash, ringLength, timeText } from "./wall-diagnostics.js";
import { pageGroups } from "./wall-pages.js";

const runningFixture = JSON.parse("{\"kind\":\"diagnostics\",\"guest\":false,\"startedAt\":\"2026-11-30T09:00:00.000Z\",\"endedAt\":null,\"running\":true,\"state\":\"running\",\"summary\":\"Reading the last test run: 4 of 5 done\",\"needCount\":2,\"needs\":[\"Jellyfin: Not answering\",\"Tailscale needs a look: a limit nearly used or a key near expiry\"],\"offer\":null,\"steps\":[{\"id\":\"doctor\",\"name\":\"Server doctor\",\"doing\":\"Asking the server doctor\",\"state\":\"problem\",\"detail\":\"12 of 13 checks fine\",\"ms\":1840},{\"id\":\"connections\",\"name\":\"Connections\",\"doing\":\"Checking every outside connection\",\"state\":\"warn\",\"detail\":\"11 of 12 working\",\"ms\":12},{\"id\":\"backup\",\"name\":\"Backups\",\"doing\":\"Reading the last backup\",\"state\":\"ok\",\"detail\":\"Last backup 30 Nov at 03:00\",\"ms\":3},{\"id\":\"security\",\"name\":\"Security\",\"doing\":\"Going through the security checks\",\"state\":\"ok\",\"detail\":\"6 of 6 areas fine\",\"ms\":25},{\"id\":\"suites\",\"name\":\"Test suites\",\"doing\":\"Reading the last test run\",\"state\":\"running\",\"detail\":\"\",\"ms\":null}]}");
const doneFixture = JSON.parse("{\"kind\":\"diagnostics\",\"guest\":false,\"startedAt\":\"2026-11-30T09:00:00.000Z\",\"endedAt\":\"2026-11-30T09:00:01.886Z\",\"running\":false,\"state\":\"problem\",\"summary\":\"All done. 2 things need you.\",\"needCount\":2,\"needs\":[\"Jellyfin: Not answering\",\"Tailscale needs a look: a limit nearly used or a key near expiry\"],\"offer\":\"Want the suites run now? Say run the suites, and I'll ask for your yes before starting them.\",\"steps\":[{\"id\":\"doctor\",\"name\":\"Server doctor\",\"doing\":\"Asking the server doctor\",\"state\":\"problem\",\"detail\":\"12 of 13 checks fine\",\"ms\":1840},{\"id\":\"connections\",\"name\":\"Connections\",\"doing\":\"Checking every outside connection\",\"state\":\"warn\",\"detail\":\"11 of 12 working\",\"ms\":12},{\"id\":\"backup\",\"name\":\"Backups\",\"doing\":\"Reading the last backup\",\"state\":\"ok\",\"detail\":\"Last backup 30 Nov at 03:00\",\"ms\":3},{\"id\":\"security\",\"name\":\"Security\",\"doing\":\"Going through the security checks\",\"state\":\"ok\",\"detail\":\"6 of 6 areas fine\",\"ms\":25},{\"id\":\"suites\",\"name\":\"Test suites\",\"doing\":\"Reading the last test run\",\"state\":\"ok\",\"detail\":\"\",\"ms\":6}]}");
/** @type {import("./wall-diagnostics.js").DiagnosticsPage} */
const guestPage = { kind: "diagnostics", guest: true, startedAt: null, endedAt: null, running: false, state: null, summary: "", needCount: 0, needs: [], offer: null, steps: [] };

test("the page reads the hub's run as it is, and refuses anything that isn't one", () => {
  assert.equal(readDiagnosticsPage(runningFixture), runningFixture);
  assert.equal(readDiagnosticsPage(doneFixture), doneFixture);
  assert.equal(readDiagnosticsPage(guestPage), guestPage);
  const bad = [
    null,
    [],
    { ...doneFixture, kind: "connections" },
    { ...doneFixture, state: "great" },
    { ...doneFixture, state: null },
    { ...doneFixture, steps: [] },
    { ...doneFixture, running: "no" },
    { ...doneFixture, startedAt: "soon" },
    { ...doneFixture, summary: "x".repeat(201) },
    { ...doneFixture, summary: "hid\u200bden" },
    { ...doneFixture, needCount: 13, needs: Array.from({ length: 13 }, () => "x") },
    { ...doneFixture, needs: [1] },
    { ...doneFixture, needCount: 1 },
    { ...doneFixture, needCount: 2.5 },
    { ...doneFixture, needCount: 101, needs: [] },
    { ...guestPage, needCount: 1 },
    { ...doneFixture, offer: 3 },
    { ...doneFixture, steps: [...doneFixture.steps, doneFixture.steps[0]] },
    { ...doneFixture, steps: [{ ...doneFixture.steps[0], state: "fine" }] },
    { ...doneFixture, steps: [{ ...doneFixture.steps[0], id: "Doctor" }] },
    { ...doneFixture, steps: [{ ...doneFixture.steps[0], name: "" }] },
    { ...doneFixture, steps: [{ ...doneFixture.steps[0], ms: -1 }] },
    { ...doneFixture, steps: [{ ...doneFixture.steps[0], ms: 1.5 }] },
    { ...guestPage, steps: doneFixture.steps },
    { ...guestPage, needs: ["x"] },
  ];
  for (const one of bad) assert.equal(isDiagnosticsPage(one), false, JSON.stringify(one).slice(0, 80));
});

test("while a run is going, each finished step shows its mark, words and time, the running one says what it's doing, and the ring counts what's done", () => {
  const view = diagnosticsView(runningFixture);
  assert.deepEqual(view.rows.map((row) => [row.index, row.mark, row.stateWords, row.time]), [["01", "cross", "Problem", "1.8 s"], ["02", "bang", "Needs a look", "12 ms"], ["03", "tick", "Passed", "3 ms"], ["04", "tick", "Passed", "25 ms"], ["05", "spin", "Reading the last test run", ""]]);
  assert.deepEqual([view.running, view.tone, view.count, view.countLabel, view.dash], [true, "running", "4/5", "checked", ringDash(4, 5)]);
  assert.equal(view.needsTitle, "Needs you so far");
  assert.equal(view.offer, "");
  assert.equal(view.note, "Every tick is a real answer, as it arrives.");
});

test("once it's done the report says what needs him, the offer to run the suites, and how long it all took", () => {
  const view = diagnosticsView(doneFixture);
  assert.deepEqual([view.running, view.tone, view.count, view.countLabel], [false, "problem", "5/5", "done"]);
  assert.equal(view.summary, "All done. 2 things need you.");
  assert.equal(view.needsTitle, "2 things need you");
  assert.deepEqual(view.needs, ["Jellyfin: Not answering", "Tailscale needs a look: a limit nearly used or a key near expiry"]);
  assert.equal(view.offer, "Want the suites run now? Say run the suites, and I'll ask for your yes before starting them.");
  assert.equal(view.note, "Every check ran just now, in 1.9 s. Nothing was changed.");
  assert.equal(view.more, "");
  assert.equal(diagnosticsView({ ...doneFixture, needCount: 0, needs: [], state: "ok" }).needsTitle, "Nothing needs you");
  assert.equal(diagnosticsView({ ...doneFixture, needCount: 1, needs: ["one"] }).needsTitle, "One thing needs you");
  assert.equal(diagnosticsView({ ...runningFixture, needCount: 0, needs: [] }).needsTitle, "Nothing needs you so far");
  const many = diagnosticsView({ ...doneFixture, needCount: 15, needs: Array.from({ length: 12 }, (_, i) => `need ${i + 1}`) });
  assert.equal(many.needsTitle, "15 things need you", "the title counts them all");
  assert.deepEqual(many.needs, ["need 1", "need 2", "need 3", "need 4", "need 5"], `the wall shows the first ${needsShown}, so they fit`);
  assert.equal(many.more, "And 10 more: ask me what needs you for the rest.");
});

test("in guest mode it says it's private and shows nothing else", () => {
  const view = diagnosticsView(guestPage);
  assert.deepEqual([view.rows, view.needs, view.summary, view.offer, view.guest], [[], [], "", "", "Private while guests are here"]);
});

test("times read as milliseconds under a second, then seconds, and the ring's dash is the share done", () => {
  assert.deepEqual([timeText(null), timeText(0), timeText(999), timeText(1840), timeText(12_345)], ["", "0 ms", "999 ms", "1.8 s", "12.3 s"]);
  assert.equal(ringDash(0, 5), `0.0 ${ringLength.toFixed(1)}`);
  assert.equal(ringDash(5, 5), `${ringLength.toFixed(1)} ${ringLength.toFixed(1)}`);
  assert.equal(ringDash(1, 0), `0.0 ${ringLength.toFixed(1)}`);
});

test("the wall asks every second while a run is going, then every 30 seconds as other pages do", () => {
  assert.ok(detailPages.includes("diagnostics"));
  assert.equal(diagnosticsEveryMs, 1_000);
  assert.equal(detailEvery("diagnostics", runningFixture), diagnosticsEveryMs);
  assert.equal(detailEvery("diagnostics", doneFixture), detailEveryMs);
  assert.equal(detailEvery("diagnostics"), detailEveryMs);
  assert.equal(detailEvery("connections", runningFixture), detailEveryMs, "only this page");
  assert.equal(diagnosticsRunning({ ...runningFixture, kind: "x" }), false);
  const held = { id: "diagnostics", fetchedAt: 10_000, mode: null, details: runningFixture };
  assert.equal(detailsDue(held, "diagnostics", 10_999, null), false);
  assert.equal(detailsDue(held, "diagnostics", 11_000, null), true);
  assert.equal(detailsDue({ ...held, details: doneFixture }, "diagnostics", 11_000, null), false);
});

test("the page is a full page on the wall, under The server, out of the pointer's reach, its own dg- class names in its own sheet, drawn by Preact only, light, and still with reduced motion", () => {
  assert.ok(pageGroups.find((group) => group.name === "The server")?.ids.includes("diagnostics"));
  const folder = new URL(".", import.meta.url).pathname;
  const js = readFileSync(`${folder}wall.js`, "utf8");
  const html = readFileSync(`${folder}wall.html`, "utf8");
  const css = readFileSync(`${folder}wall-diagnostics.css`, "utf8");
  const others = ["wall.css", "wall-low-power.css", "wall-pong.css", "wall-sky.css", "style.css", "pong.css"].map((name) => readFileSync(`${folder}${name}`, "utf8")).join("\n");
  const tsx = readFileSync(`${folder}src/wall-diagnostics-view.tsx`, "utf8");
  assert.match(js, /export const fullPages = \[[^\]]*"dg-shown"/, "a full page, so nothing behind it is pointable");
  assert.match(js, /stage\.classList\.toggle\("dg-shown", shown\)/);
  assert.match(html, /<link rel="stylesheet" href="wall-low-power.css">[\s\S]*<link rel="stylesheet" href="wall-diagnostics.css">/, "after the low-power sheet, whose !important rules still win");
  const section = /<section id="diagnostics"[\s\S]*?<span class="dg-time"[^\n]*\n\s*<\/section>\n/.exec(html)?.[0] ?? "";
  assert.ok(section.length > 0);
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^dg-/, one);
  for (const name of tsx.match(/class=\{?[`"][^`"]*/g) ?? []) for (const one of name.replace(/^class=\{?[`"]/, "").replace(/\$\{[^}]*\}?/g, "").split(" ").filter((word) => word !== "")) assert.match(one, /^dg-/, one);
  for (const rule of css.match(/^[^\s@}][^{]*\{/gm) ?? []) for (const name of rule.match(/\.[a-z][a-z0-9-]*/g) ?? []) assert.match(name, /^\.(dg-|stage$|system$|jarvis$|top$|clock$|middle$|morning$|quiet$|resting$)/, `${rule} uses ${name}`);
  assert.doesNotMatch(others, /\.dg-|dg-shown|@keyframes dg-/, "nothing else uses the dg- prefix");
  const madeIn = js.slice(js.indexOf("function showDiagnostics"), js.indexOf("function showMail"));
  assert.ok(madeIn.length > 0);
  assert.doesNotMatch(madeIn, /made\(|innerHTML|srcdoc|https?:|setAttribute\("style"/, "the plain code draws nothing: it's Preact's");
  assert.doesNotMatch(tsx, /dangerouslySetInnerHTML|style=["`]/);
  assert.doesNotMatch(css, /!important|(^|[\s;{])(filter|backdrop-filter|box-shadow|text-shadow|will-change)\s*:/m, "low-power's rules win, and nothing costly to draw");
  for (const size of css.matchAll(/font-size: (\d+)px/g)) assert.ok(Number(size[1]) >= 14, size[0]);
  const forever = [...css.matchAll(/animation: (dg-[a-z]+) [^;]*infinite/g)].map((one) => one[1]).sort();
  assert.deepEqual(forever, ["dg-scan", "dg-spin", "dg-sweep"], "three moving layers, each only while its check or the run is going");
  assert.match(tsx, /\{view\.running \? <circle class="dg-scan"/, "the ring's scan is drawn only while the run is going");
  assert.match(tsx, /\{row\.state === "running" \? <span class="dg-sweep"/, "the sweep only on the running row");
  assert.match(tsx, /if \(mark === "spin"\)/, "the spinner only on the running row's mark");
  assert.match(css, /\.dg-page\[hidden\] \*[^{]*\{\s*animation-play-state: paused;/, "paused while hidden");
  assert.match(css, /body\.resting \.dg-page \*/, "and while the wall rests");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n\s*\.dg-page,\n\s*\.dg-scan,\n\s*\.dg-stroke,\n\s*\.dg-mark-spin,\n\s*\.dg-sweep \{\n\s*animation: none;/);
});

test("the wall draws the run through Preact only, asks for it only for that page, and takes it down when it closes", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showDiagnostics("), wall.indexOf("function showMail("));
  assert.match(body, /const views = preactPages\.viewsFor\(state\.picture, "wall-diagnostics-view"\);/);
  assert.match(body, /const key = `\$\{drawer === null \? "plain" : "preact"\} \$\{JSON\.stringify\(view\)\}`;/);
  assert.match(body, /if \(drawer !== null\) drawer\.drawDiagnostics\(byId\("dg-body"\), view\);/);
  assert.ok(body.indexOf("loaded.forgetDiagnostics(") < body.indexOf('byId("dg-body").replaceChildren()'), "forgotten before the box is emptied");
  assert.ok(body.indexOf("viewsFor(") > body.indexOf("return false;"), "not asked for while the page is shut");
  assert.match(wall, /const diagnosticsShown = showDiagnostics\(open, now\);[\s\S]{0,400}?\n\s*if \([^)]*\bdiagnosticsShown \|\| /, "the orbit's card steps aside for it");
});
