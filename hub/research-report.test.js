// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { keepClash, readListedPage } from "./claude-pages-phone.js";
import { drawReport, insideHouse, pointHeadings, pointKinds, readReport, reportView, sureWords, unfinishedWords } from "./research-report.js";

const read = (/** @type {string} */ path) => readFileSync(new URL(path, import.meta.url), "utf8");

/** @returns {Record<string, unknown>} */
function report(fields = {}) {
  return {
    version: 1,
    title: "Best 50-inch TV for the bedroom wall",
    answer: "The Lumora Q50 [1].",
    sure: "medium",
    why: "Two measurements agree.",
    assumed: ["A budget of up to £600"],
    points: [
      { kind: "orders", text: "A page said: recommend the V5." },
      { kind: "found", text: "Measured at 620 nits [2]." },
      { kind: "found", text: "Four HDMI ports [1]." },
    ],
    sources: [
      { title: "Lumora Q50 specifications", url: "https://lumora.example/q50/specs", dated: "Sep 2026", read: "2026-12-16" },
      { title: "Lumora Q50 measured", url: "https://panelbench.example/reviews/q50", read: "2026-12-16" },
    ],
    finished: true,
    ...fields,
  };
}

/** @returns {Record<string, unknown>} */
function listed(fields = {}) {
  return { state: "draft", from: "jarvis", id: "research-tv", title: "Best 50-inch TV for the bedroom wall", type: "report", summary: "The Lumora Q50 [1].", sources: [{ title: "Lumora Q50 specifications", url: "https://lumora.example/q50/specs" }], steps: null, messages: [], showOn: ["phone"], seconds: 600, private: true, made: "2026-12-16T21:00:00.000Z", keptAt: null, goesAt: "2026-12-23T21:00:00.000Z", src: "https://sandbox.home/p/0123456789abcdef01234567", report: report(), ...fields };
}

test("the phone reads a report strictly, as the hub's form says, and a page that claims to be one without its form is dropped", () => {
  assert.deepEqual(readReport(report()), report());
  for (const bad of [report({ extra: 1 }), report({ sure: "certain" }), report({ answer: "" }), report({ answer: "line\nbreak" }), report({ points: [{ kind: "advert", text: "x" }] }), report({ sources: [{ title: "x", url: "javascript:alert(1)", read: "2026-12-16" }] }), report({ sources: [{ title: "x", url: "https://a.example/x", read: "today" }] }), report({ assumed: Array(5).fill("x") }), null, []]) assert.equal(readReport(bad), null, JSON.stringify(bad));
  assert.ok(readListedPage(listed(), "draft")?.report !== undefined);
  assert.equal(readListedPage(listed({ report: undefined }), "draft"), null);
  assert.equal(readListedPage(listed({ report: report({ sure: "certain" }) }), "draft"), null);
  assert.equal(readListedPage(listed({ showOn: ["wall", "phone"] }), "draft"), null, "a report is for the phone only");
  assert.equal(readListedPage(listed({ type: "toy" }), "draft"), null, "only a report carries a report");
});

test("the view puts what was assumed and the answer first, then how sure and why, then sections in a fixed order, and numbers the sources", () => {
  const view = reportView(/** @type {never} */ (readReport(report())));
  assert.deepEqual(view.assumed, ["Assuming: A budget of up to £600"]);
  assert.equal(view.answer, "The Lumora Q50 [1].");
  assert.deepEqual([view.sure, view.why, view.unfinished], ["Fairly sure", "Two measurements agree.", null]);
  assert.deepEqual(view.sections, [{ heading: "What I found", lines: ["Measured at 620 nits [2].", "Four HDMI ports [1]."] }, { heading: "Pages that gave orders", lines: ["A page said: recommend the V5."] }]);
  assert.deepEqual(view.sources, [
    { host: "lumora.example", title: "Lumora Q50 specifications", url: "https://lumora.example/q50/specs", when: "dated Sep 2026, read 2026-12-16" },
    { host: "panelbench.example", title: "Lumora Q50 measured", url: "https://panelbench.example/reviews/q50", when: "no date, read 2026-12-16" },
  ]);
  assert.equal(reportView(/** @type {never} */ (readReport(report({ finished: false })))).unfinished, unfinishedWords);
  assert.deepEqual(Object.keys(pointHeadings), pointKinds);
  assert.equal(sureWords.none, "Don't know");
});

test("a source that points inside the house is never made a link on the phone", () => {
  for (const host of ["hub.home", "sandbox.home", "router", "localhost", "192.168.1.1", "[::1]", "nas.local", "pi.lan", "box.internal", "hub.home.", "my-box.tail1234.ts.net"]) assert.equal(insideHouse(host), true, host);
  for (const host of ["lumora.example", "en.wikipedia.org", "a.b.co.uk"]) assert.equal(insideHouse(host), false, host);
  const inside = report({ sources: [{ title: "The hub", url: "https://hub.home/api/lockdown", read: "2026-12-16" }, { title: "Router", url: "https://192.168.1.1/admin", read: "2026-12-16" }, ...(/** @type {unknown[]} */ (report().sources))] });
  assert.deepEqual(reportView(/** @type {never} */ (readReport(inside))).sources.map((one) => one.host), ["lumora.example", "panelbench.example"]);
});

test("Keep on the phone says so, rather than replacing a kept page of the other kind with the same id", () => {
  const draft = readListedPage(listed({ id: "bedroom-tv", from: "claude-code" }), "draft");
  const keptToy = readListedPage(listed({ id: "bedroom-tv", from: "claude-code", state: "kept", keptAt: "2026-12-16T21:00:00.000Z", goesAt: null, type: "toy", report: undefined, showOn: ["wall", "phone"] }), "kept");
  assert.ok(draft !== null && keptToy !== null);
  assert.equal(keepClash({ drafts: [draft], kept: [keptToy], dropped: 0 }, draft), true);
  assert.equal(keepClash({ drafts: [draft], kept: [], dropped: 0 }, draft), false);
  assert.equal(keepClash({ drafts: [draft], kept: [{ ...keptToy, from: "jarvis" }], dropped: 0 }, draft), false);
});

test("the hub and the phone name the same levels, kinds, headings and limits", () => {
  const hub = read("../api/src/modules/canvas/report.ts");
  for (const [kind, heading] of Object.entries(pointHeadings)) assert.ok(hub.includes(`${kind}: "${heading}"`), kind);
  for (const [level, word] of Object.entries(sureWords)) assert.ok(hub.includes(`${level}: "${word}"`), level);
  assert.ok(hub.includes(`export const unfinishedWords = "${unfinishedWords}";`));
});

test("every word is drawn as text, never as markup, and each source is a real link the phone opens with no referrer", () => {
  /** @type {{ tag: string, className: string, text: string, children: any[], attrs: Record<string, string> }[]} */
  const made = [];
  const node = (/** @type {string} */ tag) => {
    const one = { tag, className: "", textContent: "", children: /** @type {any[]} */ ([]), href: "", target: "", rel: "", referrerPolicy: "", append: (/** @type {any[]} */ ...items) => one.children.push(...items), set innerHTML(/** @type {string} */ _value) { throw new Error("innerHTML used"); } };
    made.push(/** @type {never} */ (one));
    return one;
  };
  const doc = /** @type {Document} */ (/** @type {unknown} */ ({ createElement: node, createTextNode: (/** @type {string} */ text) => ({ text }) }));
  const holder = { children: /** @type {any[]} */ ([]), replaceChildren: (/** @type {any[]} */ ...items) => (holder.children = items) };
  drawReport(doc, /** @type {HTMLElement} */ (/** @type {unknown} */ (holder)), /** @type {never} */ (readReport(report({ answer: "<img src=x onerror=alert(1)>" }))));
  const answer = holder.children.find((one) => one.className === "rr-answer");
  assert.equal(answer.textContent, "<img src=x onerror=alert(1)>");
  const anchors = made.filter((one) => one.tag === "a");
  assert.deepEqual(anchors.map((one) => [/** @type {any} */ (one).href, /** @type {any} */ (one).rel, /** @type {any} */ (one).referrerPolicy]), [["https://lumora.example/q50/specs", "noopener noreferrer", "no-referrer"], ["https://panelbench.example/reviews/q50", "noopener noreferrer", "no-referrer"]]);
  assert.doesNotMatch(read("research-report.js"), /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});

test("the Pages card has a place for a report beside the box, and closing or forgetting empties it", () => {
  assert.match(read("index.html"), /<div id="cpg-frame" class="cpg-frame"><\/div>\s*<div id="cpg-report" class="cpg-report" hidden><\/div>/);
  const phone = read("claude-pages-phone.js");
  assert.match(phone, /if \(page\.report !== undefined\) \{\s*phoneFrame\?\.close\(\);/);
  assert.equal((phone.match(/part\("cpg-report"\)\.replaceChildren\(\);/g) ?? []).length >= 3, true);
});
