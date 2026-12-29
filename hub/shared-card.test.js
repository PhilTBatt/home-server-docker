// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { hostWords, isSharedItem, isSharedList, safeLink, sharedEmptyWords, sharedError, sharedFrom, sharedLine, sharedPreview, sharedWallSeconds, sharingStops, withoutTail } from "./shared-card.js";
import { wiringProblems } from "./card-wiring.js";

const item = { id: "0123abcd", title: "A clip", text: "for the printer", link: "https://www.example.com/reel/1?x=2", print: true, at: "2026-12-08T14:05:00.000Z" };

test("the phone takes only shared things of the hub's own shape, and a link only when it's a plain http or https address", () => {
  assert.equal(isSharedItem(item), true);
  assert.equal(isSharedItem({ ...item, title: null, text: null }), true);
  for (const odd of [null, [], { ...item, id: "nothex" }, { ...item, print: "yes" }, { ...item, at: "soon" }, { ...item, title: "" }, { ...item, title: "t".repeat(121) }, { ...item, link: "javascript:alert(1)" }, { ...item, link: "https://user:pass@example.com/" }, { ...item, title: null, text: null, link: null }]) assert.equal(isSharedItem(odd), false, JSON.stringify(odd).slice(0, 70));
  assert.equal(isSharedList({ most: 100, items: [item] }), true);
  assert.equal(isSharedList({ most: 100, items: [], guest: true }), true);
  assert.equal(isSharedList({ most: 100, items: [{ ...item, link: "data:text/html,x" }] }), false);
  assert.equal(safeLink("https://example.com/a"), "https://example.com/a");
  for (const odd of ["javascript:alert(1)", "data:text/html,x", "intent://x#Intent;end", "file:///etc/passwd", "example.com", "", null, 5, `https://example.com/${"a".repeat(2000)}`]) assert.equal(safeLink(odd), null, String(odd).slice(0, 30));
  assert.equal(hostWords("https://www.example.com/reel/1"), "example.com");
  assert.equal(hostWords("javascript:alert(1)"), "");
});

test("a row is its title, or its words or site when it has none, with the site and when under it", () => {
  assert.deepEqual(sharedLine(item), { heading: "A clip", words: "for the printer", meta: "example.com · 8 Dec, 14:05" });
  assert.deepEqual(sharedLine({ ...item, title: null }), { heading: "for the printer", words: "", meta: "example.com · 8 Dec, 14:05" });
  assert.deepEqual(sharedLine({ ...item, title: null, text: null }), { heading: "example.com", words: "", meta: "8 Dec, 14:05" });
  assert.match(sharedEmptyWords({ most: 100, items: [] }), /tap Share and pick Home Hub/);
  assert.equal(sharedEmptyWords({ most: 100, items: [], guest: true }), "Hidden while the hub's in guest mode.");
  assert.equal(sharedError({ error: "The hub's in guest mode" }, 403), "The hub's in guest mode");
  assert.equal(sharedError({ error: "It isn't opened on the wall. Un-bin it." }, 409), "It isn't opened on the wall. Un-bin it", "the page's own line ends it");
  assert.equal(sharedError(null, 500), "the API replied 500");
  assert.equal(sharedError({ error: "Unauthorized" }, 401), "you're not logged in to the hub");
});

test("what another app shares is read from the address: the title, the words and the link, each cut to a length, and nothing at all is nothing", () => {
  assert.deepEqual(sharedFrom("?title=A+clip&text=Look+https%3A%2F%2Fexample.com%2Fr%2F1&url="), { title: "A clip", text: "Look https://example.com/r/1", url: "" });
  assert.deepEqual(sharedFrom("?url=https%3A%2F%2Fexample.com%2F&other=1"), { title: "", text: "", url: "https://example.com/" });
  assert.equal(sharedFrom(""), null);
  assert.equal(sharedFrom("?title=+&text="), null);
  assert.equal(sharedFrom(`?text=${"x".repeat(9000)}`)?.text.length, 8000);
  assert.deepEqual(sharedPreview({ title: "A clip", text: "Look https://www.example.com/r/1 at this", url: "" }), { title: "A clip", text: "Look at this", url: "https://www.example.com/r/1", host: "example.com" }, "the share page shows it the way the hub will keep it: Android puts the link in the words");
  assert.deepEqual(sharedPreview({ title: "Same", text: "Same", url: "https://example.org/x" }), { title: "Same", text: "", url: "https://example.org/x", host: "example.org" });
  assert.deepEqual(sharedPreview({ title: "", text: "javascript:alert(1) hello", url: "javascript:alert(1)" }), { title: "", text: "javascript:alert(1) hello", url: "", host: "" });
  assert.deepEqual(sharedPreview({ title: "", text: "See (https://example.com/x). Nice", url: "" }), { title: "", text: "See Nice", url: "https://example.com/x", host: "example.com" }, "punctuation after a link isn't part of it, and the bracket that opened round it goes too");
  assert.equal(sharedPreview({ title: "", text: "https://en.wikipedia.org/wiki/Mercury_(planet)", url: "" }).url, "https://en.wikipedia.org/wiki/Mercury_(planet)", "a bracket that closes one inside the link is part of the link");
  assert.equal(sharedPreview({ title: "", text: "(see https://en.wikipedia.org/wiki/Mercury_(planet)).", url: "" }).url, "https://en.wikipedia.org/wiki/Mercury_(planet)");
  assert.equal(withoutTail("https://example.com/tag]"), "https://example.com/tag");
  assert.equal(safeLink("https://www.-a.com/x"), null, "a site whose name without www isn't one the wall takes isn't a link here either");
  const long = sharedPreview({ title: "t".repeat(500), text: "w".repeat(2000), url: "" });
  assert.deepEqual([[...long.title].length, [...long.text].length], [120, 500], "and it's cut to what the hub keeps, so what's shown is what's sent");
  assert.equal(safeLink("http://[::1]:8080/x"), null);
});

test("sharing while the hub's starting again says it isn't answering, and only a hub without sharing says it can't be shared to", () => {
  assert.equal(sharingStops(200, { shared: true }), "");
  assert.equal(sharingStops(200, { shared: false }), "This hub can't be shared to yet, so nothing was kept. It can once the hub is up to date.");
  assert.equal(sharingStops(200, {}), "This hub can't be shared to yet, so nothing was kept. It can once the hub is up to date.");
  assert.equal(sharingStops(401, { error: "Unauthorized" }), "Log in to Home Hub first, then share it again.");
  for (const status of [500, 502, 503, 504]) assert.equal(sharingStops(status, null), "The hub isn't answering just now. It wasn't kept: share it again in a minute.", String(status));
});

test("the installed app is a share target that posts to the share page so files can come too, the app's worker hands the words on in the address, and the page takes them out of the address at once", () => {
  const manifest = JSON.parse(readFileSync(new URL("./manifest.webmanifest", import.meta.url), "utf8"));
  assert.deepEqual({ ...manifest.share_target, params: { title: manifest.share_target.params.title, text: manifest.share_target.params.text, url: manifest.share_target.params.url } }, { action: "/share.html", method: "POST", enctype: "multipart/form-data", params: { title: "title", text: "text", url: "url" } });
  assert.deepEqual(Object.keys(manifest.share_target.params), ["title", "text", "url", "files"]);
  const page = readFileSync(new URL("./share.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./share.html", import.meta.url), "utf8");
  assert.match(page, /const asked = sharedFrom\(window\.location\.search\);\nwindow\.history\.replaceState\(null, "", window\.location\.pathname\);\n/);
  assert.match(page, /body: JSON\.stringify\(\{ title: preview\.title, text: preview\.text, url: preview\.url, print: print\.checked \}\)/, "what's sent is what was shown");
  assert.doesNotMatch(page, /Reload the page/, "the address was emptied, so a reload would lose what was shared");
  assert.match(page, /const stops = sharingStops\(response\.status, await response\.json\(\)\.catch\(\(\) => null\)\);\n  if \(stops !== ""\) \{\n    message\.textContent = stops;\n    return;\n  \}/);
  assert.doesNotMatch(page, /innerHTML|document\.write|eval\(|\.href = /, "what was shared is only ever put on the page as text");
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /<script type="module" src="share\.js"><\/script>/);
  assert.doesNotMatch(html, /<script(?![^>]* src=)|<style|style=|\son[a-z]+=/, "nothing written inside the page that the hub's policy would block");
  for (const id of ["share-message", "share-form", "share-title", "share-text", "share-site", "share-print", "share-keep", "share-wall"]) assert.ok(html.includes(`id="${id}"`) && page.includes(`byId("${id}")`), id);
  assert.equal(sharedWallSeconds, 60);
});

test("the phone page shows the card only when the features list says shared, opens a link in a new tab that can't reach back, and draws everything as text", () => {
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const card = readFileSync(new URL("./shared-card.js", import.meta.url), "utf8");
  assert.match(app, /  showSharedCard\(features\.shared === true\);\n/);
  assert.deepEqual(wiringProblems("shared-card", "shared", "loadShared"), []);
  assert.match(app, /@property \{boolean\} \[shared\]/);
  assert.match(html, /<section id="shared-card" class="card" aria-labelledby="shared-heading" hidden>/);
  for (const id of ["shared-list", "shared-empty", "shared-wall", "shared-status"]) assert.ok(html.includes(`id="${id}"`) && card.includes(`part("${id}")`), id);
  assert.match(card, /open\.href = safe;\n    open\.target = "_blank";\n    open\.rel = "noopener noreferrer";/);
  assert.doesNotMatch(card, /innerHTML|insertAdjacentHTML|document\.write/);
  assert.match(card, /body: JSON\.stringify\(\{ page: "shared", by: "wand", seconds: sharedWallSeconds \}\)/);
});
