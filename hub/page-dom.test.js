// @ts-check
import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { mock, test } from "node:test";
import { PageDocument, PageElement, pageEvent } from "./page-dom.js";
import { openPage } from "./page-rig.js";

const list = `<html><body><main id="top">${Array.from({ length: 200 }, (_, at) => `<p id="p${at}" class="row  wide"><b class="${at === 3 ? "found" : "plain"}">${at}</b></p>`).join("")}</main></body></html>`;

/** @param {string} html */
function pageOf(html) {
  return new PageDocument(html, {});
}

test("an id is found wherever it's gone, by the name it has now, and not once it's off the page", () => {
  const page = pageOf('<html><body><div id="one"><i id="in"></i></div><div id="two"></div></body></html>');
  const inside = /** @type {PageElement} */ (page.getElementById("in"));
  /** @type {any} */ (page.getElementById("two")).append(inside);
  assert.equal(page.getElementById("in"), inside);
  inside.id = "renamed";
  assert.deepEqual([page.getElementById("in"), page.getElementById("renamed")], [null, inside]);
  inside.setAttribute("id", "again");
  assert.deepEqual([page.getElementById("renamed"), page.getElementById("again")], [null, inside]);
  inside.remove();
  assert.equal(page.getElementById("again"), null);
  page.body.append(inside);
  assert.equal(page.getElementById("again"), inside);
  inside.removeAttribute("id");
  assert.equal(page.getElementById("again"), null);
});

test("an element made with an id is found only once it's on the page, and a copy of one is found too", () => {
  const page = pageOf('<html><body><div id="one"></div></body></html>');
  const made = page.createElement("p");
  made.id = "made";
  assert.equal(page.getElementById("made"), null);
  page.body.append(made);
  assert.equal(page.getElementById("made"), made);
  const copy = made.cloneNode(true);
  made.remove();
  page.body.append(copy);
  assert.equal(page.getElementById("made"), copy);
});

test("two with the same id give the first down the page, whichever was made first", () => {
  const page = pageOf('<html><body><div id="one"></div></body></html>');
  const later = page.createElement("p");
  const sooner = page.createElement("p");
  later.id = "same";
  sooner.id = "same";
  page.body.append(later);
  page.body.prepend(sooner);
  assert.equal(page.getElementById("same"), sooner);
});

test("asking for an id, there or not, doesn't look at every element on the page", () => {
  const page = pageOf(list);
  const looked = mock.method(PageElement.prototype, "everyOf");
  const walked = mock.method(PageElement.prototype, "withId");
  assert.equal(page.getElementById("p150")?.textContent, "150");
  assert.equal(page.getElementById("nowhere"), null);
  assert.deepEqual([looked.mock.callCount(), walked.mock.callCount()], [0, 0]);
  mock.restoreAll();
});

test("the first that fits is the first of all that fit, and looking stops there", () => {
  const page = pageOf(list);
  for (const selector of ["b", ".found", "#top > p", "p.row.wide b:not(.plain)", '[id="p7"] b', "nothing", "b.found, #p1"]) assert.equal(page.querySelector(selector), page.querySelectorAll(selector)[0] ?? null, selector);
  const fitted = mock.method(PageElement.prototype, "fitsChain");
  assert.equal(page.querySelector(".found")?.textContent, "3");
  assert.ok(fitted.mock.callCount() < 20, `it looked at ${fitted.mock.callCount()}`);
  mock.restoreAll();
});

test("an element's classes, styles and data are its own, and follow its attributes", () => {
  const page = pageOf('<html><body><p id="one" class="a  b"></p><p id="two" class="a  b"></p></body></html>');
  const [one, two] = /** @type {any[]} */ ([page.getElementById("one"), page.getElementById("two")]);
  one.classList.add("c", "a");
  one.classList.remove("b");
  assert.deepEqual([one.className, two.className, two.classList.names()], ["a c", "a  b", ["a", "b"]]);
  assert.deepEqual([one.classList.toggle("a"), one.classList.toggle("d", true), one.className], [false, true, "c d"]);
  one.className = "e";
  assert.deepEqual([one.classList.contains("e"), one.classList.contains("c")], [true, false]);
  one.style.setProperty("--size", "3");
  one.dataset.someName = "4";
  assert.deepEqual([one.style["--size"], two.style["--size"], one.getAttribute("data-some-name"), two.dataset.someName, "someName" in one.dataset], ["3", undefined, "4", undefined, true]);
});

test("an element nothing listens to can still be told things, and one that stops listening hears no more", () => {
  const page = pageOf('<html><body><p id="one"></p></body></html>');
  const one = /** @type {any} */ (page.getElementById("one"));
  let heard = 0;
  const hear = () => void (heard += 1);
  one.removeEventListener("click", hear);
  assert.equal(one.dispatchEvent(pageEvent("click")), true);
  one.addEventListener("click", hear);
  one.dispatchEvent(pageEvent("click"));
  one.removeEventListener("click", hear);
  one.dispatchEvent(pageEvent("click"));
  assert.equal(heard, 1);
});

test("a page opened again is a fresh one, but its files are only read from the disk once", async () => {
  const read = mock.method(fs, "readFileSync");
  syncBuiltinESMExports();
  try {
    const first = await openPage();
    first.byId("dashboard").dataset.touched = "yes";
    const second = await openPage();
    assert.equal(second.byId("dashboard").dataset.touched, undefined);
    assert.notEqual(first.page, second.page);
    const names = read.mock.calls.map((one) => String(one.arguments[0])).filter((one) => one.endsWith("/hub/app.js"));
    assert.equal(names.length, 1);
  } finally {
    read.mock.restore();
    syncBuiltinESMExports();
    mock.timers.reset();
  }
});

test("the way to write a time is made once for each way of asking, and still says what it should", () => {
  const asked = /** @type {const} */ ({ timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const one = new Intl.DateTimeFormat("en-GB", asked);
  assert.equal(new Intl.DateTimeFormat("en-GB", { ...asked }), one);
  const abroad = new Intl.DateTimeFormat("en-GB", { ...asked, timeZone: "Asia/Tokyo" });
  const at = new Date("2026-07-01T12:00:00Z");
  assert.deepEqual([one.format(at), abroad.format(at)], ["13:00", "21:00"]);
  assert.ok(one instanceof Intl.DateTimeFormat);
});

test("a date's own ways of saying itself use those too, and say what they always did", () => {
  const at = new Date("2026-07-01T12:00:00Z");
  const zone = { timeZone: "Europe/London" };
  const asked = /** @type {const} */ ({ ...zone, hour: "2-digit", minute: "2-digit" });
  const made = Intl.DateTimeFormat;
  let times = 0;
  Intl.DateTimeFormat = new Proxy(made, { construct: (target, given) => ((times += 1), new target(...given)) });
  try {
    assert.deepEqual([at.toLocaleTimeString("en-GB", asked), at.toLocaleDateString("en-GB", { ...zone, weekday: "short" }), at.toLocaleString("en-GB", { ...zone, weekday: "short", hour: "2-digit" })], ["13:00", "Wed", "Wed, 13"]);
    assert.equal(times, 3);
    assert.deepEqual([at.toLocaleTimeString("en-GB", zone), at.toLocaleDateString("en-GB", zone), at.toLocaleString("en-GB", zone), at.toLocaleDateString("en-GB", asked), at.toLocaleTimeString("en-GB", { ...zone, weekday: "short" })], ["13:00:00", "01/07/2026", "01/07/2026, 13:00:00", "01/07/2026, 13:00", "Wed 13:00:00"]);
    assert.deepEqual([new Date(Number.NaN).toLocaleTimeString("en-GB", asked), times], ["Invalid Date", 3]);
  } finally {
    Intl.DateTimeFormat = made;
  }
});

test("copies and pages made from the same words change on their own", () => {
  const words = '<html><body><p id="one" class="a b" title="x &amp; y"><b>in</b></p></body></html>';
  const [first, second] = [pageOf(words), pageOf(words)];
  const [one, two] = /** @type {any[]} */ ([first.getElementById("one"), second.getElementById("one")]);
  const copy = one.cloneNode(true);
  copy.classList.add("c");
  copy.id = "copy";
  one.setAttribute("title", "changed");
  one.removeAttribute("class");
  one.querySelector("b").textContent = "out";
  assert.deepEqual([[...one.attributes], [...two.attributes], [...copy.attributes]], [
    [["id", "one"], ["title", "changed"]],
    [["id", "one"], ["class", "a b"], ["title", "x & y"]],
    [["id", "copy"], ["class", "a b c"], ["title", "x & y"]],
  ]);
  assert.deepEqual([one.textContent, two.textContent, copy.textContent, first.querySelectorAll(".a").length, second.querySelectorAll(".a").length], ["out", "in", "in", 0, 1]);
  assert.deepEqual([one.attributes.size, one.attributes.has("class"), one.attributes.get("class"), [...one.attributes.keys()], [...one.attributes.values()], one.attributes.delete("class")], [2, false, undefined, ["id", "title"], ["one", "changed"], false]);
});

test("looking for something passes over every part of the page that can't hold it", () => {
  const page = pageOf(`<html><body>${Array.from({ length: 50 }, (_, at) => `<section><div class="card"><p><b class="${at === 7 ? "rare" : "plain"}"></b></p></div></section>`).join("")}</body></html>`);
  const fitted = mock.method(PageElement.prototype, "fitsChain");
  const looking = (/** @type {string} */ selector) => {
    const before = fitted.mock.callCount();
    return [page.querySelectorAll(selector).length, fitted.mock.callCount() - before];
  };
  assert.deepEqual([looking(".rare"), looking("b"), looking("[data-late]")], [[1, 5], [50, 201], [0, 0]]);
  const cards = page.querySelectorAll(".card");
  const late = /** @type {any} */ (cards[20].querySelector("b"));
  late.dataset.late = "yes";
  assert.deepEqual([page.querySelectorAll("[data-late]"), cards[20].querySelector("[data-late]"), cards[21].querySelector("[data-late]")], [[late], late, null]);
  const made = page.createElement("i");
  late.append(made);
  made.className = "deep";
  assert.deepEqual([page.querySelectorAll(".deep"), page.querySelector("section i.deep")], [[made], made]);
  cards[30].append(cards[20]);
  assert.deepEqual([page.querySelectorAll(".card .card i"), looking(".card .card .deep")[0]], [[made], 1]);
  const fragment = page.createElement("template");
  fragment.innerHTML = '<u class="kept"></u>';
  assert.equal(fragment.content.querySelector(".kept")?.tagName, "U");
  page.body.append(fragment.content);
  assert.equal(page.querySelectorAll("body > .kept").length, 1);
  mock.restoreAll();
});

test("adding an element that's already there moves it to the end, as a browser does", () => {
  const page = pageOf('<html><body><ul id="list"><li id="a">a</li><li id="b">b</li></ul></body></html>');
  const list = /** @type {any} */ (page.getElementById("list"));
  list.append(page.getElementById("a"));
  assert.equal(list.textContent, "ba");
  list.appendChild(page.getElementById("b"));
  assert.deepEqual([list.textContent, list.children.length, list.querySelectorAll("li").length], ["ab", 2, 2]);
});

test("looking inside something with an id starts there, and finds what looking down the whole page would, wherever the id's gone", () => {
  const page = pageOf(list.replace("</main>", '</main><div id="box"><p class="row"><b class="found">in</b></p></div>'));
  const box = /** @type {PageElement} */ (page.getElementById("box"));
  const looked = mock.method(PageElement.prototype, "fits");
  const both = (/** @type {string} */ asked) => [page.querySelectorAll(asked), page.documentElement.querySelectorAll(asked), page.querySelector(asked), page.documentElement.querySelector(asked)];
  try {
    assert.equal(page.querySelectorAll("#box .row").length, 1);
    assert.ok(looked.mock.callCount() < 10, `${looked.mock.callCount()} looked at`);
    for (const change of [() => {}, () => void page.getElementById("p3")?.append(box), () => void (box.id = "moved"), () => box.remove(), () => page.body.append(box), () => void page.body.append(box.cloneNode(true))]) {
      change();
      for (const asked of ["#box .row", "#box > .row", "#box > b", "#box", "#box.wide", "#moved .found", "#moved", "#nothing b", "#top .found, #box b", "#p3 b"]) {
        const [all, slow, first, slowFirst] = both(asked);
        assert.deepEqual([all.length, all.every((one, at) => one === slow[at]), first === slowFirst], [slow.length, true, true], asked);
      }
    }
  } finally {
    looked.mock.restore();
  }
});
