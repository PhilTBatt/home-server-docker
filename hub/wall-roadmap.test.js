import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";
import { isRoadmapPage, roadmapItemsShown, roadmapView } from "./wall-roadmap.js";

const pasted = {"kind":"roadmap","state":"ok","why":null,"file":"roadmap.md","changedAt":"2026-12-05T09:30:00.000Z","sections":[{"id":"planned","title":"Planned","items":[{"number":"241","title":"Page folders","note":"next up"},{"number":"242","title":"The circuit kit","note":null},{"number":null,"title":"Whisper hint words","note":null}],"more":0},{"id":"progress","title":"In progress","items":[{"number":"240","title":"Tap to answer","note":"on the phone first"}],"more":0},{"id":"built","title":"Built","items":[{"number":"239","title":"Snooze anything","note":"in the zip"}],"more":0},{"id":"applied","title":"Applied","items":[{"number":"238","title":"Cheaper rebases","note":null},{"number":"237","title":"The hub test command sends the backup script","note":null}],"more":0}],"next":{"number":"240","title":"Tap to answer","note":"on the phone first","section":"progress"},"skipped":0,"cut":false};
const missing = {"kind":"roadmap","state":"missing","why":"There's no roadmap.md at the top of the brain yet","file":"roadmap.md","changedAt":null,"sections":[{"id":"planned","title":"Planned","items":[],"more":0},{"id":"progress","title":"In progress","items":[],"more":0},{"id":"built","title":"Built","items":[],"more":0},{"id":"applied","title":"Applied","items":[],"more":0}],"next":null,"skipped":0,"cut":false};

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

test("the view leads with what's next, then four columns with counts, up to the shown items each and the rest counted", () => {
  const view = roadmapView(pasted);
  assert.equal(view.headline, "Next: 240 \u00b7 Tap to answer");
  assert.equal(view.sub, "In progress \u00b7 on the phone first");
  assert.equal(view.tone, "ok");
  assert.deepEqual(view.columns.map((column) => [column.id, column.title, column.count, column.items.length, column.more, column.empty]), [["planned", "Planned", "3", 3, "", false], ["progress", "In progress", "1", 1, "", false], ["built", "Built", "1", 1, "", false], ["applied", "Applied", "2", 2, "", false]]);
  assert.deepEqual(view.columns[0].items[2], { number: "", title: "Whisper hint words", note: "" });
  assert.match(view.note, /^From roadmap\.md in the brain, kept by the planning chat \u00b7 changed 5 Dec$/);
  const many = { ...pasted, sections: pasted.sections.map((section, at) => (at === 3 ? { ...section, items: Array.from({ length: 12 }, (_, i) => ({ number: String(i + 1), title: `Item ${i + 1}`, note: null })), more: 3 } : section)) };
  assert.deepEqual([roadmapView(many).columns[3].count, roadmapView(many).columns[3].items.length, roadmapView(many).columns[3].more], ["15", roadmapItemsShown, `and ${15 - roadmapItemsShown} more`]);
  const planOnly = roadmapView({ ...pasted, next: { ...pasted.sections[0].items[2], section: "planned" }, skipped: 2, cut: true });
  assert.deepEqual([planOnly.headline, planOnly.sub], ["Next: Whisper hint words", "First on the plan"]);
  assert.match(planOnly.note, /2 lines not read \u00b7 only the start of a long file$/);
  assert.deepEqual([roadmapView({ ...pasted, next: null }).headline, roadmapView({ ...pasted, next: null }).tone], ["Nothing planned right now", "quiet"]);
});

test("a missing list says how to start one and a failed one says why, both with empty columns", () => {
  const none = roadmapView(missing);
  assert.deepEqual([none.headline, none.tone], ["No build list yet", "quiet"]);
  assert.match(none.sub, /roadmap\.md/);
  assert.ok(none.columns.every((column) => column.empty && column.items.length === 0));
  const failed = roadmapView({ ...missing, state: "failed", why: "roadmap.md in the brain isn't text" });
  assert.deepEqual([failed.headline, failed.sub, failed.tone], ["Couldn't read the build list", "roadmap.md in the brain isn't text", "warn"]);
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
