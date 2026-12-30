// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { actionNote, dayMs, folderChoices, keptByFolder, listSummary, mostFolders, pageRow, phoneScale, readFolders, readListedPage, readPageList, sourceAnchor, whenLine } from "./claude-pages-phone.js";
import { sourceLinks } from "./claude-page.js";
import { wiringProblems } from "./card-wiring.js";

const read = (/** @type {string} */ name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
const made = "2026-12-01T18:00:00.000Z";
const now = Date.parse(made);

/** @returns {Record<string, unknown>} */
function listed(fields = {}) {
  return { state: "draft", from: "claude-code", id: "good-page", title: "A good page", type: "lesson", summary: "Something to poke at.", sources: [{ title: "Transistor, Wikipedia", url: "https://en.wikipedia.org/wiki/Transistor" }], steps: 3, messages: ["done"], showOn: ["wall", "phone"], seconds: 300, private: false, made, keptAt: null, goesAt: new Date(now + 7 * dayMs).toISOString(), src: "https://sandbox.home/p/0123456789abcdef01234567", ...fields };
}

test("the gallery reads the hub's list strictly, and one page it can't read drops only itself", () => {
  const list = readPageList({ drafts: [listed(), listed({ id: "odd", src: "https://evil.example/x" }), listed({ id: "kept-one", state: "kept" })], kept: [listed({ id: "kept-one", state: "kept", keptAt: made, goesAt: null })], days: 7 });
  assert.deepEqual(list?.drafts.map((one) => one.id), ["good-page"]);
  assert.deepEqual(list?.kept.map((one) => one.id), ["kept-one"]);
  assert.equal(list?.dropped, 2);
  assert.equal(readPageList({ drafts: Array.from({ length: 31 }, () => listed()), kept: [] }), null);
  assert.equal(readPageList(null), null);
  assert.equal(readPageList({ drafts: [] }), null);
  assert.equal(readListedPage(listed({ made: "yesterday" }), "draft"), null);
  assert.equal(readListedPage(listed({ showOn: ["tv"] }), "draft"), null);
  assert.equal(readListedPage(listed(), "draft")?.ageMs, 0, "opened fresh on the phone");
});

test("each row says what the page is, who made it, and when a draft goes, and the summary says nothing is kept until you keep it", () => {
  const draft = readListedPage(listed(), "draft");
  assert.ok(draft !== null);
  assert.deepEqual(pageRow(draft, now), { key: "draft.claude-code.good-page", page: draft, title: "A good page", line: "A lesson · Claude Code · goes in 7 days", summary: "Something to poke at.", links: [{ host: "en.wikipedia.org", title: "Transistor, Wikipedia", url: "https://en.wikipedia.org/wiki/Transistor" }], keep: true, show: true });
  assert.equal(whenLine(draft, now + 6.5 * dayMs), "goes within a day");
  assert.equal(whenLine(draft, now + 7 * dayMs), "going now");
  const kept = readListedPage(listed({ state: "kept", keptAt: made, goesAt: null }), "kept");
  assert.ok(kept !== null);
  assert.deepEqual([whenLine(kept, now + 400 * dayMs), pageRow(kept, now).keep], ["kept", false]);
  assert.equal(listSummary({ drafts: [], kept: [], dropped: 0 }), "No pages from Claude yet.");
  assert.equal(listSummary({ drafts: [draft], kept: [kept], dropped: 1 }), "1 draft and 1 kept. Drafts go after 7 days unless you keep them. One page couldn't be read.");
  for (const status of [0, 403, 404, 409, 500]) assert.doesNotMatch(actionNote("keep", status), /^Kept/, String(status));
  assert.equal(actionNote("keep", 200), "Kept.");
  for (const what of /** @type {const} */ (["keep", "folder", "forget"])) assert.equal(actionNote(what, 500), "The hub couldn't save that, so nothing's changed. If its disk is full, Health says so.");
  assert.equal(actionNote("keep", 503), "The hub can't read its saved pages, so nothing's changed.");
  const phoneOnly = readListedPage(listed({ showOn: ["phone"] }), "draft");
  assert.ok(phoneOnly !== null);
  assert.equal(pageRow(phoneOnly, now).show, false, "no Show on the wall for a page sent for the phone only");
  assert.equal(actionNote("show", 409), "That page was sent for the phone only, so it doesn't go on the wall.");
  assert.equal(actionNote("keep", 409), "Thirty pages are kept already: forget one first.");
});

test("a source is a real link only from the checked https address, opening in the phone's browser with no referrer, its site's name big and its title as text", () => {
  /** @type {any[]} */
  const elements = [];
  const doc = /** @type {any} */ ({ createElement: (/** @type {string} */ tag) => { const one = { tag, children: /** @type {any[]} */ ([]), append(/** @type {any[]} */ ...more) { this.children.push(...more); } }; elements.push(one); return one; } });
  const [link] = sourceLinks([{ title: "<b>Transistor</b>", url: "https://en.wikipedia.org/wiki/Transistor" }]);
  assert.ok(link !== undefined);
  const anchor = /** @type {any} */ (sourceAnchor(doc, link));
  assert.deepEqual([anchor.tag, anchor.href, anchor.target, anchor.rel, anchor.referrerPolicy, anchor.className], ["a", "https://en.wikipedia.org/wiki/Transistor", "_blank", "noopener noreferrer", "no-referrer", "cpg-source"]);
  assert.deepEqual(anchor.children.map((/** @type {any} */ one) => [one.className, one.textContent]), [["cpg-host", "en.wikipedia.org"], ["cpg-source-title", "<b>Transistor</b>"]], "words go in as text, never markup");
  assert.deepEqual(sourceLinks([{ title: "x", url: "http://example.org/" }, { title: "x", url: "https://a:b@example.org/" }, { title: "x", url: "javascript:alert(1)" }]), []);
});

test("the gallery is in the From Claude card, shown only while the features list says canvasPages, and opens pages in the same sandboxed frame", () => {
  const html = read("index.html");
  const app = read("app.js");
  const phone = read("claude-pages-phone.js");
  assert.match(html, /<div id="canvas-list" class="cv-list-phone"><\/div>\n\s+<div id="cpg" class="cpg" hidden>/);
  for (const id of ["cpg-summary", "cpg-open", "cpg-open-title", "cpg-close", "cpg-frame", "cpg-list"]) assert.match(html, new RegExp(`id="${id}"`), id);
  assert.match(app, /showClaudePages\(features\.canvasPages === true, levels\.over\);/);
  assert.deepEqual(wiringProblems("canvas-card", "canvas", "loadClaudePages", "canvasPages"), []);
  assert.match(phone, /fetch\("\/api\/canvas\/pages", \{ cache: "no-store" \}\)/);
  assert.match(phone, /fetch\(`\/api\/canvas\/pages\/\$\{what\}`/);
  assert.match(phone, /createPageFrame\(\{/, "the phone's frame is the wall's, rules and all");
  assert.match(phone, /\n {2}if \(!framesHere\(location\.origin\)\) \{\n {4}closeOpened\(false\);\n {4}gallery\.note = notHereWords;\n {4}draw\(\);\n {4}part\("cpg-summary"\)\.scrollIntoView\(\{ block: "start" \}\);\n {4}return;\n {2}\}\n {2}const frame = frameHere\(\);/, "a phone that reaches the hub by the server's own name says why instead of opening a frame");
  assert.match(phone, /\n {4}focusBack: false,\n/, "but it leaves the keyboard to the page: a phone has no remote whose Back it could take");
  assert.match(phone, /\.\.\.\(row\.show \? \[button\("Show on the wall", \(\) => void act\("show", page\)\)\] : \[\]\)/);
  assert.match(html, /<h3 class="card-label">Pages<\/h3>\n\s+<p id="cpg-summary"[^]*<div id="cpg-list" class="cpg-list"><\/div>\n\s+<details class="fold">\n\s+<summary>.*Opening one here.*<\/summary>\n\s+<p class="small">It runs in the same locked box as on the wall, even one sent for the wall only\./, "the phone says how it runs pages, in a fold under them");
  assert.match(phone, /confirm\(`Forget/, "forgetting asks first");
  assert.doesNotMatch(phone, /innerHTML|insertAdjacentHTML|outerHTML|postMessage/);
  assert.match(read("style.css"), /\.cpg-frame \.cp-frame \{[^}]*transform: scale\(var\(--cpg-scale\)\);/);
});

test("a page opens big enough to read and to press on a phone, and what doesn't fit is swiped to", () => {
  const smallestText = 18;
  const smallestButton = 56;
  for (const width of [296, 348, 416]) {
    assert.ok(smallestText * phoneScale(width) >= 12, `text at ${width}`);
    assert.ok(smallestButton * phoneScale(width) >= 44, `buttons at ${width}`);
  }
  assert.equal(phoneScale(1080), 0.9, "a screen with room shows more of it");
  assert.equal(phoneScale(2400), 1);
  const pages = readFileSync(new URL("../.claude/skills/wall/pages.md", import.meta.url), "utf8");
  assert.match(pages, /no text under \*\*18px\*\*/, "what pages are told, which the sizes above come from");
  assert.match(pages, /buttons at least 56px tall/);
  const style = read("style.css");
  assert.match(style, /\.cpg-frame \{[^}]*overflow: auto hidden;/);
  assert.match(style, /\.cpg-whole \{[^}]*width: calc\(1200px \* var\(--cpg-scale\)\);[^}]*height: calc\(540px \* var\(--cpg-scale\)\);/);
  assert.match(read("index.html"), /as wide as the wall, so swipe it sideways for the rest/);
});

const folders = [{ id: "folderday", title: "Your day" }, { id: "folderserver", title: "Server" }, { id: "folderhouse", title: "Around the house" }];

test("with folders, the list reads each draft's guess, each kept page's folder and the folders, strictly", () => {
  const list = readPageList({ drafts: [listed({ guess: "folderhouse" })], kept: [listed({ id: "kept-one", state: "kept", keptAt: made, goesAt: null, folder: "folderserver" })], days: 7, folders });
  assert.deepEqual(list?.folders, folders);
  assert.equal(list?.drafts[0].guess, "folderhouse");
  assert.equal(list?.kept[0].folder, "folderserver");
  assert.equal(readPageList({ drafts: [], kept: [] })?.folders, null, "no folders when they're off");
  for (const bad of [[], [{ id: "Folder", title: "x" }], [{ id: "folderday", title: "" }], [{ id: "folderday", title: "Your day", more: 1 }], [folders[0], folders[0]], Array.from({ length: mostFolders + 1 }, (_, i) => ({ id: `folder${"abcdefghij"[i]}`, title: "x" }))]) assert.equal(readFolders(bad), undefined, JSON.stringify(bad));
  assert.equal(readPageList({ drafts: [], kept: [], folders: "yes" }), null);
  assert.equal(readListedPage(listed({ folder: "folderday" }), "draft"), null, "a draft has a guess, never a folder");
  assert.equal(readListedPage(listed({ state: "kept", keptAt: made, goesAt: null, guess: "folderday" }), "kept"), null, "a kept page has a folder, never a guess");
  assert.equal(readListedPage(listed({ guess: "../x" }), "draft"), null);
});

test("kept pages are grouped by folder in the folders' order, and Keep offers Jarvis's guess first, then the rest", () => {
  const kept = (/** @type {string} */ id, /** @type {string | undefined} */ folder) => /** @type {import("./claude-pages-phone.js").ListedPage} */ (readListedPage(listed({ id, state: "kept", keptAt: made, goesAt: null, ...(folder === undefined ? {} : { folder }) }), "kept"));
  const list = { drafts: [], kept: [kept("a", "folderhouse"), kept("b", "folderday"), kept("c", "folderhouse"), kept("d", "foldernowhere")], dropped: 0, folders };
  assert.deepEqual(keptByFolder(list).map((group) => [group.title, group.pages.map((page) => page.id)]), [["Your day", ["b"]], ["Around the house", ["a", "c"]], ["Other", ["d"]]], "empty folders aren't shown, and a folder the list doesn't name goes under Other");
  assert.deepEqual(folderChoices(folders, "folderhouse").map((one) => [one.title, one.guess]), [["Around the house", true], ["Your day", false], ["Server", false]]);
  assert.deepEqual(folderChoices(folders, undefined).map((one) => one.guess), [false, false, false]);
  assert.equal(actionNote("folder", 200), "Moved.");
});

test("the Keep button asks which folder only with folders on, and kept pages get a Folder button to move them", () => {
  const source = read("claude-pages-phone.js");
  assert.match(source, /button\("Keep", \(\) => \(folders === null \? void act\("keep", page\) : choose\(row\.key\)\)\)/, "with folders off Keep keeps straight away, as before");
  assert.match(source, /folders !== null && !row\.keep \? \[button\("Folder", \(\) => choose\(row\.key\)\)\]/);
  assert.match(source, /folders === null \? section\("Kept", list\.kept\) : keptByFolder\(list\)/);
});
