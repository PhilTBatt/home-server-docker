import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";
import { isRoadmapPage, numberAbove, roadmapItemsShown, roadmapView } from "./wall-roadmap.js";
import { wideOf, wrapped } from "./wall-wrap.js";

const pasted = {"kind":"roadmap","state":"ok","why":null,"file":"roadmap.md","changedAt":"2026-12-05T09:30:00.000Z","sections":[{"id":"planned","title":"Planned","items":[{"number":"241","title":"Page folders","note":"next up"},{"number":"242","title":"The circuit kit","note":null},{"number":null,"title":"Whisper hint words","note":null}],"more":0},{"id":"progress","title":"In progress","items":[{"number":"240","title":"Tap to answer","note":"on the phone first"}],"more":0},{"id":"built","title":"Built","items":[{"number":"239","title":"Snooze anything","note":"in the zip"}],"more":0},{"id":"applied","title":"Applied","items":[{"number":"238","title":"Cheaper rebases","note":null},{"number":"237","title":"The hub test command sends the backup script","note":null}],"more":0}],"next":{"number":"240","title":"Tap to answer","note":"on the phone first","section":"progress"},"skipped":0,"cut":false,"patches":{"seenAt":null,"next":null,"waiting":[],"went":[],"trouble":null,"asked":[]}};
const missing = {"kind":"roadmap","state":"missing","why":"There's no roadmap.md at the top of the brain yet","file":"roadmap.md","changedAt":null,"sections":[{"id":"planned","title":"Planned","items":[],"more":0},{"id":"progress","title":"In progress","items":[],"more":0},{"id":"built","title":"Built","items":[],"more":0},{"id":"applied","title":"Applied","items":[],"more":0}],"next":null,"skipped":0,"cut":false,"patches":{"seenAt":null,"next":null,"waiting":[],"went":[],"trouble":null,"asked":[]}};

test("the API's real roadmap page, pasted from roadmapPage(), is taken as it is, and so are a missing and a failed one", () => {
  assert.equal(isRoadmapPage(pasted), true);
  assert.equal(isRoadmapPage(missing), true);
  assert.equal(isRoadmapPage({ ...missing, state: "failed", why: "roadmap.md in the brain isn't text" }), true);
});

test("the wall refuses a page with a key too many or too few, odd sections, markup, invisible characters or items while it failed", () => {
  const planned = pasted.sections[0];
  const withPlanned = (/** @type {unknown} */ section) => ({ ...pasted, sections: [section, ...pasted.sections.slice(1)] });
  const bad = [
    null, [], "roadmap",
    { ...pasted, kind: "timeline" },
    { ...pasted, extra: 1 },
    (({ cut, ...rest }) => rest)(pasted),
    { ...pasted, state: "half" },
    { ...pasted, why: "a reason while ok" },
    { ...missing, why: null },
    { ...pasted, file: "other.md" },
    { ...pasted, changedAt: "yesterday" },
    { ...pasted, skipped: -1 },
    { ...pasted, sections: pasted.sections.slice(1) },
    { ...pasted, sections: [...pasted.sections].reverse() },
    withPlanned({ ...planned, title: "Ideas" }),
    withPlanned({ ...planned, items: [{ number: "1", title: "<b>bold</b>", note: null }] }),
    withPlanned({ ...planned, items: [{ number: "1", title: `a${String.fromCharCode(0x200b)}b`, note: null }] }),
    withPlanned({ ...planned, items: [{ number: "1", title: "x".repeat(101), note: null }] }),
    withPlanned({ ...planned, items: [{ number: "one", title: "x", note: null }] }),
    withPlanned({ ...planned, items: [{ number: null, title: "", note: null }] }),
    withPlanned({ ...planned, items: Array.from({ length: 41 }, () => ({ number: null, title: "x", note: null })) }),
    { ...pasted, next: { ...pasted.next, section: "built" } },
    { ...missing, state: "failed", why: "x", sections: pasted.sections },
  ];
  for (const [i, page] of bad.entries()) assert.equal(isRoadmapPage(page), false, `case ${i}`);
});

const busy = { ...pasted, patches: { seenAt: "2026-12-18T14:00:00Z", next: 519, waiting: [{ name: "heating-first", patches: 2, why: "clashes" }, { name: "lights", patches: 1, why: "ready" }], went: [{ name: "review-highs", others: 2, first: 506, last: 515, at: "2026-12-18T13:30:00Z" }, { name: null, others: 0, first: 505, last: 505, at: "2026-12-18T01:22:00Z" }], trouble: null, asked: [{ on: "2026-12-17", words: "a light for the desk" }, { on: "2026-12-18", words: "bin day on the wall" }] } };

test("the view leads with what's waiting to go in and whether it needs a chat, then what's asked for, the plan and what went in", () => {
  assert.ok(isRoadmapPage(busy));
  const view = roadmapView(busy);
  assert.deepEqual([view.headline, view.sub, view.tone], ["2 batches waiting to go in", "One needs a chat \u00b7 Last in: 506 to 515, 18 Dec \u00b7 In progress: 240 \u00b7 Tap to answer", "warn"]);
  assert.deepEqual(view.columns.map((column) => [column.id, column.title, column.count]), [["waiting", "Waiting to go in", "2"], ["asked", "Asked for", "2"], ["planned", "Planned", "3"], ["progress", "In progress", "1"], ["built", "Built", "1"], ["went", "Went in", "2"]]);
  assert.deepEqual(view.columns[0].items, [{ number: "2", title: "Heating first", note: "clashes, needs a chat" }, { number: "1", title: "Lights", note: "ready to go in" }]);
  assert.deepEqual(view.columns[1].items[0], { number: "", title: "bin day on the wall", note: "18 Dec" }, "the newest first");
  assert.deepEqual(view.columns[5].items, [{ number: "506 to 515", title: "Review highs and 2 more", note: "18 Dec" }, { number: "505", title: "A batch", note: "18 Dec" }]);
  const one = roadmapView({ ...busy, next: null, patches: { ...busy.patches, waiting: [busy.patches.waiting[1]] } });
  assert.deepEqual([one.headline, one.sub, one.tone], ["One batch waiting to go in", "Last in: 506 to 515, 18 Dec", "ok"]);
});

test("with nothing waiting it's the plan's next, and with no plan either it says what went in last, or why the last run stopped", () => {
  const quiet = { ...busy, patches: { ...busy.patches, waiting: [] } };
  assert.deepEqual([roadmapView(quiet).headline, roadmapView(quiet).sub], ["Next: 240 \u00b7 Tap to answer", "In progress \u00b7 on the phone first \u00b7 Last in: 506 to 515, 18 Dec"]);
  assert.match(roadmapView(quiet).note, /^From what the patch script did on the server \u00b7 last looked 18 Dec at 14:00 \u00b7 the plan changed 5 Dec$/);
  assert.match(roadmapView({ ...quiet, skipped: 2, cut: true }).note, /2 lines not read \u00b7 only the start of a long file$/);
  const off = { ...missing, state: "off", why: "The planning chat's list in the brain isn't switched on", patches: quiet.patches };
  assert.ok(isRoadmapPage(off));
  const view = roadmapView(off);
  assert.deepEqual([view.headline, view.sub, view.tone, view.note], ["Nothing waiting to go in", "Last in: 506 to 515, 18 Dec", "quiet", "From what the patch script did on the server \u00b7 last looked 18 Dec at 14:00"]);
  assert.deepEqual(view.columns.map((column) => column.id), ["waiting", "asked", "went"], "no empty plan columns while the plan isn't read");
  const stopped = roadmapView({ ...off, patches: { ...quiet.patches, trouble: { result: "tests failed", at: "2026-12-18T15:00:00Z" } } });
  assert.deepEqual([stopped.sub, stopped.tone], ["The last run stopped: a test failed, 18 Dec \u00b7 Last in: 506 to 515, 18 Dec", "warn"]);
  const dropped = { ...off, patches: { ...quiet.patches, trouble: { result: "download failed", at: "2026-12-25T15:00:00Z" } } };
  assert.ok(isRoadmapPage(dropped), "a run a dropped download stopped doesn't blank the page");
  assert.equal(roadmapView(dropped).sub, "The last run stopped: a download failed, 25 Dec \u00b7 Last in: 506 to 515, 18 Dec");
  const many = roadmapView({ ...busy, patches: { ...busy.patches, asked: Array.from({ length: 12 }, (_, at) => ({ on: "2026-12-18", words: `thing ${at}` })) } });
  assert.deepEqual([many.columns[1].count, many.columns[1].items.length, many.columns[1].more], ["12", roadmapItemsShown, `and ${12 - roadmapItemsShown} more`]);
});

test("a plan that's missing or can't be read says so underneath, and everything else still shows", () => {
  for (const [state, why] of [["missing", missing.why], ["failed", "roadmap.md in the brain isn't text"]]) {
    const view = roadmapView({ ...missing, state, why, patches: busy.patches });
    assert.equal(view.headline, "2 batches waiting to go in");
    assert.equal(view.note, `From what the patch script did on the server \u00b7 last looked 18 Dec at 14:00 \u00b7 ${why}`);
  }
});

test("what the script left is refused when it isn't in the shape the hub sends", () => {
  const bad = [null, {}, { ...busy.patches, more: 1 }, { ...busy.patches, seenAt: "then" }, { ...busy.patches, next: -1 }, { ...busy.patches, waiting: [{ name: "x", patches: 1, why: "because" }] }, { ...busy.patches, waiting: [{ name: "<b>", patches: 1, why: "ready" }] }, { ...busy.patches, went: [{ name: "x", others: 0, first: 1, last: 2, at: "no" }] }, { ...busy.patches, trouble: { result: "ok", at: "2026-12-18T15:00:00Z" } }, { ...busy.patches, asked: [{ on: "today", words: "x" }] }, { ...busy.patches, asked: [{ on: "2026-12-18", words: "<i>" }] }, { ...busy.patches, waiting: [{ name: "x", patches: 1, why: "constructor" }] }];
  for (const patches of bad) assert.equal(isRoadmapPage({ ...busy, patches }), false, JSON.stringify(patches));
});

test("before the script has left its list the page can't tell what's waiting, and a list that's only the last few says so", () => {
  const never = roadmapView({ ...missing, patches: { ...busy.patches, seenAt: null, waiting: [] } });
  assert.deepEqual([never.headline, never.columns[0].count, never.note], ["Can\u2019t tell what\u2019s waiting", "\u2013", `From what the patch script did on the server \u00b7 ${missing.why}`]);
  assert.match(never.sub, /^The patch script hasn\u2019t left a list yet/);
  const went = Array.from({ length: 8 }, (_, i) => ({ name: "a-batch", first: 900 - i, last: 900 - i, at: "2026-12-18T13:30:00Z" }));
  const last = roadmapView({ ...missing, patches: { ...busy.patches, went } }).columns.at(-1);
  assert.deepEqual([last?.count, last?.more], ["8+", "and more before"], "the hub sends the last eight, not all there've been");
  assert.equal(roadmapView({ ...busy, patches: { ...busy.patches, waiting: [], trouble: { result: "tests failed", at: "2026-12-18T15:00:00Z" } } }).sub.startsWith("The last run stopped: a test failed, 18 Dec"), true, "with a plan to show too");
});

test("titles, notes and what he asked for are never cut: a column takes as many as fit whole and counts the rest", () => {
  const long = Array.from({ length: 7 }, (_, i) => `${i} ${"a light over the desk which knows when somebody sits down ".repeat(3)}`.slice(0, 139));
  const plan = { ...busy, sections: busy.sections.map((section) => ({ ...section, items: long.map((title) => ({ number: "899", title: title.slice(0, 99), note: "the note that goes with it, which is long as well, nearly eighty letters" })) })), next: { number: "899", title: long[0].slice(0, 99), note: null, section: "progress" }, patches: { ...busy.patches, waiting: [], asked: long.map((one) => ({ on: "2026-12-18", words: one })) } };
  assert.ok(isRoadmapPage(plan));
  const view = roadmapView(plan);
  assert.equal(view.long, true, "a long next step is written smaller, on two lines");
  for (const column of view.columns.filter((one) => ["asked", "planned", "progress", "built"].includes(one.id))) {
    assert.ok(column.items.length >= 1 && column.items.length < 7, `${column.id} ${column.items.length}`);
    assert.equal(column.more, `and ${7 - column.items.length} more`);
    const tall = column.items.reduce((sum, item) => sum + 8 + wrapped(item.title, { px: 15, room: item.number === "" ? 186 : 186 - wideOf(item.number, 14) - 8, most: 9 }).length * 19 + wrapped(item.note, { px: 14, room: item.number === "" ? 186 : 186 - wideOf(item.number, 14) - 8, most: 9 }).length * 18, -8);
    assert.ok(tall <= 420, `${column.id} ${tall}`);
  }
  assert.equal(roadmapView(busy).long, false);
  assert.deepEqual([numberAbove("906 to 908", 6), numberAbove("906", 6), numberAbove("906 to 908", 3)], [true, false, false], "only a run of numbers in a narrow column goes over its name");
  const css = readFileSync(`${hubFolder}/wall.css`, "utf8");
  const own = css.slice(css.indexOf(".rm-page {"), css.indexOf(".rm-time {"));
  assert.doesNotMatch(own, /ellipsis|nowrap/);
  for (const size of own.match(/font-size: (\d+)px/g) ?? []) assert.ok(Number(/\d+/.exec(size)?.[0]) >= 14, size);
});

const hubFolder = existsSync("hub/wall.js") ? "hub" : ".";

test("the page is wired into the wall: details read, on the map of maps next to the code page, its own stage word among the full pages, rm- classes only, text only, and paused for reduced motion", () => {
  assert.ok(detailPages.includes("roadmap"));
  assert.ok(pageGroups.find((group) => group.name === "The server")?.ids.includes("roadmap"));
  const js = readFileSync(`${hubFolder}/wall.js`, "utf8");
  const css = readFileSync(`${hubFolder}/wall.css`, "utf8");
  const html = readFileSync(`${hubFolder}/wall.html`, "utf8");
  assert.match(js, /fullPages\.push\("rm-shown"\)/);
  assert.match(js, /stage\.classList\.toggle\("rm-shown", shown\)/);
  const from = html.indexOf('<section id="roadmap"');
  const section = html.slice(from, html.indexOf("</section>", from));
  assert.ok(section.includes('id="rm-columns"') && section.includes('id="rm-left"'));
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^rm-/, one);
  const shown = js.slice(js.indexOf("function showRoadmap"), js.indexOf("function showToday"));
  assert.doesNotMatch(shown, /innerHTML|srcdoc|https?:/);
  const classes = [...shown.matchAll(/(?:made\("[a-z]+", |line\()[`"]([^`"$]*)/g)].flatMap((one) => one[1].split(" ").filter((word) => word !== ""));
  assert.ok(classes.length >= 8);
  for (const one of classes) assert.match(one, /^rm-/, one);
  const rmFrom = css.indexOf(".rm-page {");
  const rmAfter = css.slice(rmFrom).search(/\n\.(?!rm-|stage\.rm-)[^\n]*\{/);
  const rmCss = rmAfter === -1 ? css.slice(rmFrom) : css.slice(rmFrom, rmFrom + rmAfter);
  assert.doesNotMatch(css.slice(0, rmFrom), /\.rm-|rm-shown/, "nothing earlier in wall.css uses the rm- prefix");
  assert.equal((rmCss.match(/@keyframes/g) ?? []).length, 0, "no animation of its own");
  assert.match(rmCss, /@media \(prefers-reduced-motion: reduce\) \{\n  \.rm-page \{\n    animation: none;/);
});

test("only a batch whose own line says it needs a chat is counted as needing one", () => {
  const waitingFor = (/** @type {string[]} */ whys) => roadmapView({ ...busy, next: null, patches: { ...busy.patches, waiting: whys.map((why, i) => ({ name: `batch-${i}`, patches: 1, why })) } });
  assert.deepEqual([waitingFor(["needs another", "damaged"]).sub, waitingFor(["needs another", "damaged"]).tone], ["Last in: 506 to 515, 18 Dec", "warn"]);
  assert.match(waitingFor(["needs another", "clashes", "fails a test", "part in", "damaged"]).sub, /^3 need a chat /);
});
