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
  const looked = mock.method(PageElement.prototype, "everyone");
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
