import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";
import { isMissionPage, missionView, shortPatch } from "./wall-mission.js";

const pasted = {"kind":"mission","guest":false,"source":{"state":"ok","why":null},"pulled":{"at":"2026-12-01T07:20:00.000Z","ok":true},"slept":{"from":"2026-11-30T18:00:00.000Z","to":"2026-12-01T07:30:00.000Z","tries":1,"patchesTested":2,"patchesApplied":2,"suites":2,"suitesPassed":1,"nights":1,"tasks":2,"patchesMade":1,"needsYou":6},"needsYou":[{"kind":"invisible","words":"132.patch adds 2 lines with invisible characters."},{"kind":"suite-failed","words":"The hub suite failed 2 of 610 tests in the lab."},{"kind":"page-errors","words":"The page rehearsals had 1 policy error."},{"kind":"patch-to-review","words":"Patch 151 is ready to review: 1 commit, 12 files."},{"kind":"task-failed","words":"Task 152 ran out of time."},{"kind":"tasks-waiting","words":"1 task still waiting in the overnight queue."}],"moreNeeds":0,"latest":{"id":"20261201T011500Z","startedAt":"2026-12-01T01:15:00.000Z","ok":false,"base":"4295f2d","head":"aa11bb2","stoppedAt":null,"patches":2,"applied":2,"suites":[{"name":"api","ok":true,"pass":3163,"tests":3170},{"name":"hub","ok":false,"pass":608,"tests":610}],"pages":{"ran":true,"pages":2,"errors":1}},"tries":[{"id":"20261201T011500Z","startedAt":"2026-12-01T01:15:00.000Z","ok":false,"patches":2}],"night":{"night":"2026-12-01","result":"ran","tasks":[{"task":"151","result":"patch"},{"task":"152","result":"timed-out"}],"waiting":1},"at":"2026-12-01T07:30:00.000Z"};
const empty = {"kind":"mission","guest":false,"source":{"state":"empty","why":null},"pulled":null,"slept":{"from":"2026-11-30T18:00:00.000Z","to":"2026-12-01T07:30:00.000Z","tries":0,"patchesTested":0,"patchesApplied":0,"suites":0,"suitesPassed":0,"nights":0,"tasks":0,"patchesMade":0,"needsYou":0},"needsYou":[],"moreNeeds":0,"latest":null,"tries":[],"night":null,"at":"2026-12-01T07:30:00.000Z"};

test("the API's real mission control page, pasted from missionPage(), is taken as it is, and so is the one with no lab yet", () => {
  assert.equal(isMissionPage(pasted), true);
  assert.equal(isMissionPage(empty), true);
  assert.equal(isMissionPage({ ...empty, guest: true }), true);
  assert.equal(isMissionPage({ ...empty, source: { state: "failed", why: "The hub couldn't read the lab's copied reports" } }), true);
});

test("the wall refuses a page with a key too many or too few, odd ids, words it doesn't know, markup or hidden characters", () => {
  const latest = /** @type {Record<string, unknown>} */ (pasted.latest);
  const night = /** @type {Record<string, unknown>} */ (pasted.night);
  const bad = [
    null, [], "mission",
    { ...pasted, kind: "memory" },
    { ...pasted, extra: 1 },
    (({ at, ...rest }) => rest)(pasted),
    { ...pasted, guest: "no" },
    { ...pasted, source: { state: "off", why: null } },
    { ...pasted, pulled: { at: "now", ok: true } },
    { ...pasted, slept: { ...pasted.slept, suitesPassed: 3 } },
    { ...pasted, slept: { ...pasted.slept, tries: -1 } },
    { ...pasted, needsYou: [{ kind: "secret", words: "x" }] },
    { ...pasted, needsYou: [{ kind: "invisible", words: "a\u200bb" }] },
    { ...pasted, needsYou: [{ kind: "invisible", words: "x".repeat(161) }] },
    { ...pasted, needsYou: [...pasted.needsYou, ...pasted.needsYou] },
    { ...pasted, latest: { ...latest, id: "../x" } },
    { ...pasted, latest: { ...latest, base: "<b>main" } },
    { ...pasted, latest: { ...latest, stoppedAt: "a sentence" } },
    { ...pasted, latest: { ...latest, applied: 3 } },
    { ...pasted, latest: { ...latest, suites: [{ name: "API Suite", ok: true, pass: 1, tests: 1 }] } },
    { ...pasted, latest: { ...latest, pages: { ran: true, pages: 1 } } },
    { ...pasted, night: { ...night, result: "pushed" } },
    { ...pasted, night: { ...night, tasks: [{ task: "tidy up", result: "patch" }] } },
    { ...pasted, night: { ...night, tasks: [{ task: "151", result: "pushed" }] } },
    { ...pasted, tries: [{ id: "20261201T011500Z", startedAt: "2026-12-01T01:15:00.000Z", ok: false }] },
  ];
  for (const [i, page] of bad.entries()) assert.equal(isMissionPage(page), false, `case ${i}`);
});

test("the view gives four tiles for the night, what needs him with a tone each, the newest try's suites and last night's tasks", () => {
  const view = missionView(/** @type {any} */ (pasted));
  assert.equal(view.empty, "");
  assert.equal(view.window, "While you slept · since Mon 30 Nov, 18:00");
  assert.deepEqual(view.tiles, [
    { label: "Patches tested", value: "2", sub: "2 applied · 1 try", tone: "ok" },
    { label: "Suites passed", value: "1/2", sub: "1 failed", tone: "bad" },
    { label: "Patches made", value: "1", sub: "2 tasks overnight", tone: "review" },
    { label: "Needs you", value: "6", sub: "listed here", tone: "warn" },
  ]);
  assert.deepEqual(view.needs.map((need) => need.tone), ["bad", "bad", "warn", "review", "warn", "calm"]);
  assert.equal(view.needs[3]?.words, "Patch 151 is ready to review: 1 commit, 12 files.");
  assert.deepEqual(view.latest, { title: "Lab try · Tue 1 Dec, 01:15", line: "4295f2d → aa11bb2 · 2/2 applied · 2 pages, 1 error", chips: [{ name: "api", value: "3163/3170", tone: "ok" }, { name: "hub", value: "608/610", tone: "bad" }], tone: "bad" });
  assert.deepEqual(view.night, { title: "Overnight · Tue 1 Dec", line: "2 tasks, 1 patch made · 1 waiting", chips: [{ name: "151", value: "patch made", tone: "ok" }, { name: "152", value: "out of time", tone: "warn" }], tone: "warn" });
  assert.equal(view.note, "Copied from the lab at 07:20");
  assert.equal(view.calm, "");
});

test("with no lab yet, guests here, a failed read, a stopped try or a refused night, it says so plainly", () => {
  const none = missionView(/** @type {any} */ (empty));
  assert.deepEqual([none.empty, none.tiles.length, none.latest, none.night, none.note], ["Nothing from the lab yet", 0, null, null, ""]);
  assert.match(none.emptySub, /copies its reports/);
  assert.equal(missionView(/** @type {any} */ ({ ...empty, pulled: { at: "2026-12-01T07:20:00.000Z", ok: false } })).note, "The last copy from the lab failed at 07:20");
  assert.equal(missionView(/** @type {any} */ ({ ...pasted, guest: true })).empty, "Hidden while guests are here");
  assert.equal(missionView(/** @type {any} */ ({ ...empty, source: { state: "failed", why: "The hub couldn't read the lab's copied reports" } })).emptySub, "The hub couldn't read the lab's copied reports");
  const stopped = missionView(/** @type {any} */ ({ ...pasted, needsYou: [], latest: { ...pasted.latest, stoppedAt: "132.patch", applied: 1, suites: [], pages: { ran: false, pages: 0, errors: 0 } }, night: { night: "2026-12-01", result: "refused", tasks: [], waiting: 0 } }));
  assert.equal(stopped.latest?.line, "4295f2d → aa11bb2 · stopped at 132.patch");
  assert.deepEqual([stopped.night?.line, stopped.night?.tone], ["Refused to start: see what needs you", "bad"]);
  assert.equal(stopped.calm, "Nothing needs you from the lab.");
  assert.equal(missionView(/** @type {any} */ ({ ...pasted, moreNeeds: 4 })).more, "and 4 more: ask Jarvis");
});

const hubFolder = existsSync("hub/wall.js") ? "hub" : ".";

test("the page is wired into the wall: details read, on the map of maps with the server's pages, its own stage word among the full pages, msn- classes only, in its own stylesheet, still, and paused for reduced motion", () => {
  assert.ok(detailPages.includes("mission"));
  assert.ok(pageGroups.find((group) => group.name === "The server")?.ids.includes("mission"));
  const js = readFileSync(`${hubFolder}/wall.js`, "utf8");
  const html = readFileSync(`${hubFolder}/wall.html`, "utf8");
  const css = readFileSync(`${hubFolder}/wall-mission.css`, "utf8");
  assert.match(js, /^fullPages\.push\("msn-shown"\);$/m);
  assert.match(js, /stage\.classList\.toggle\("msn-shown", on\)/);
  assert.match(html, /<link rel="stylesheet" href="wall-mission\.css">/);
  const section = html.slice(html.indexOf('<section id="mission"'), html.indexOf("</section>", html.indexOf('id="msn-note"')));
  assert.ok(section.includes('id="msn-needs"') && section.includes('id="msn-left"'));
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^msn-/, one);
  const shown = js.slice(js.indexOf("function showMission"), js.indexOf("/** @type {import(\"./wall-achievements.js\").SparkState} */"));
  assert.doesNotMatch(shown, /innerHTML|srcdoc|https?:|\.style\.(?!transform)/);
  const classes = [...shown.matchAll(/(?:made\("[a-z]+", |line\()[`"]([^`"$]*)/g)].flatMap((one) => one[1].split(" ").filter((word) => word !== ""));
  assert.ok(classes.length >= 10);
  for (const one of classes) assert.match(one, /^msn-/, one);
  for (const file of ["wall.css", "wall-sky.css", "wall-low-power.css"]) assert.doesNotMatch(readFileSync(`${hubFolder}/${file}`, "utf8"), /\.msn-|msn-shown/, `nothing in ${file} uses the msn- prefix`);
  for (const rule of css.match(/^[^\s@}][^{]*\{/gm) ?? []) for (const one of rule.replace("{", "").split(",")) assert.match(one.trim(), /^(\.stage\.msn-shown > \.[a-z]+|\.msn-[a-z-]+(\[hidden\]|::before)?( \.msn-[a-z-]+)?)$/, one);
  assert.equal((css.match(/@keyframes/g) ?? []).length, 0, "no animation of its own");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n  \.msn-page \{\n    animation: none;/);
  for (const size of css.match(/font-size: (\d+)px/g) ?? []) assert.ok(Number(size.slice(11, -2)) >= 14, size);
});

test("a copy from another day says which day, and a night that left everything waiting isn't said to have had nothing queued", () => {
  const note = (/** @type {string} */ at, ok = true) => missionView(/** @type {any} */ ({ ...pasted, pulled: { at, ok } })).note;
  assert.equal(note("2026-12-01T00:10:00.000Z"), "Copied from the lab at 00:10");
  assert.equal(note("2026-11-30T23:58:00.000Z"), "Copied from the lab on Mon 30 Nov, 23:58");
  assert.equal(note("2026-11-27T07:20:00.000Z", false), "The last copy from the lab failed on Fri 27 Nov, 07:20");
  const night = (/** @type {number} */ waiting) => missionView(/** @type {any} */ ({ ...pasted, night: { night: "2026-12-01", result: "ran", tasks: [], waiting } })).night?.line;
  assert.deepEqual([night(0), night(3)], ["Nothing was queued", "Nothing was started \u00b7 3 waiting"]);
});

test("a patch with a very long name is shortened in the middle, so what's wrong with it is still said and the card beside it keeps its width", () => {
  const long = "132-a-really-long-patch-name-that-goes-on-and-on-for-a-very-long-time.patch";
  const words = `${long} doesn't apply in the lab's try 20261201T011500Z.`;
  const view = missionView(/** @type {any} */ ({ ...pasted, needsYou: [{ kind: "patch-not-applied", words }], latest: { ...pasted.latest, stoppedAt: long } }));
  assert.equal(view.needs[0].words, "132-a-really-long-patch\u2026.patch doesn't apply in the lab's try 20261201T011500Z.");
  assert.ok(view.needs[0].words.length < 90 && view.latest?.line.includes("stopped at 132-a-really-long-patch\u2026.patch"));
  assert.equal(shortPatch("132-short-name.patch adds 2 lines"), "132-short-name.patch adds 2 lines");
  const css = readFileSync(`${hubFolder}/wall-mission.css`, "utf8");
  assert.match(css, /\n\.msn-card \{\n  min-width: 0;/);
  assert.match(css, /\n\.msn-card-line \{\n  overflow-wrap: anywhere;/, "the end of the line isn't cut off either");
});

test("with nothing from the lab yet, what needs him sits under the words that say so and not on top of them", () => {
  const css = readFileSync(`${hubFolder}/wall-mission.css`, "utf8");
  const at = (/** @type {string} */ name, /** @type {string} */ what) => Number(new RegExp(`\\n\\.${name} \\{[^}]*\\n  ${what}: (\\d+)px`).exec(css)?.[1]);
  assert.ok(at("msn-needs-low", "top") >= at("msn-empty", "top") + 34 * 1.5 + 12 + 3 * 24, "clear of the title and two lines under it");
  assert.ok(at("msn-needs-low", "top") + at("msn-needs-low", "height") <= 720 - 24 - 21, "clear of the line along the bottom");
  assert.ok(css.indexOf(".msn-needs-low {") > css.indexOf(".msn-needs-box {"), "it comes after the rule it changes");
  assert.match(readFileSync(`${hubFolder}/wall.js`, "utf8"), /classList\.toggle\("msn-needs-low", view\.empty !== ""\)/);
});
