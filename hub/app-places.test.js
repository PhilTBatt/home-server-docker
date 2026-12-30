// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { readLeads } from "./app-leads.js";
import { lookHome, lookPlaces } from "./app-look-replies.js";
import { briefOf, countWords } from "./app-places.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";
import { pagesIn } from "./place-map.js";
import { pageOf, tabIds } from "./sections.js";

const looks = () => ({ ...pageReplies(), "/api/wall/look/places": lookPlaces, "/api/wall/look/home": lookHome });
const cell = (/** @type {any} */ page, /** @type {string} */ id) => page.page.querySelector(`#menu-places [data-page="${id}"]`);

test("a tile says what's live before what the page is for, and something wrong before anything", () => {
  const read = readLeads(lookPlaces, lookHome);
  assert.deepEqual(briefOf("home", read), { says: "Next train 08:31", bad: false });
  assert.deepEqual(briefOf("day", read), { says: "Next 09:30", bad: false });
  assert.deepEqual(briefOf("more", read, { text: "All fine", look: false }), { says: "1 stopped", bad: true });
  assert.deepEqual(briefOf("security", read, { text: "Locked down \u00b7 1 login", look: true }), { says: "Locked down", bad: true });
  assert.deepEqual(briefOf("bins", read), { says: "Which, and when", bad: false });
  assert.deepEqual([countWords(0), countWords(3), countWords(0, false)], ["Inbox, nothing needs you", "Inbox, 3 for you", "Inbox"]);
});

test("the Menu has all nine places, each opening with a press, and Back shuts it", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: looks() });
  const sheet = page.byId("menu-sheet");
  await page.click("bar-menu");
  assert.equal(sheet.open, true);
  assert.deepEqual(page.byId("menu-places").querySelectorAll(".pic-tile").map((one) => one.dataset.page), tabIds);
  assert.equal(cell(page, "home").classList.contains("is-picked"), true);
  assert.equal(cell(page, "more").classList.contains("is-bad"), true);
  await page.back();
  assert.deepEqual([sheet.open, page.shown("page-home")], [false, true]);
  await page.click("bar-menu");
  await page.click(cell(page, "travel"));
  await page.pass(5);
  assert.deepEqual([sheet.open, page.shown("page-travel")], [false, true]);
});

test("the arrow on a place in the Menu shows its views and every page in it, and each opens", async () => {
  const flags = featuresOf("all");
  for (const id of tabIds) {
    const page = await openPage({ features: flags, replies: looks() });
    await page.click("bar-menu");
    const more = cell(page, id).closest(".menu-cell").querySelector(".menu-more");
    const under = pagesIn(id, flags);
    const views = pageOf(id)?.views ?? [];
    assert.equal(more.hidden, under.length === 0 && views.length < 2, id);
    if (more.hidden) continue;
    await page.click(more);
    assert.equal(page.text("menu-title"), pageOf(id)?.name);
    assert.deepEqual(page.byId("menu-pages").children.map((one) => one.dataset.page), under.map((one) => one.id));
    assert.deepEqual(page.byId("menu-views").children.map((one) => one.textContent), views.length < 2 ? [] : views.map((one) => one.name));
    await page.click("menu-back");
    assert.equal(page.shown("menu-places"), true);
    await page.click(more);
    const last = page.byId("menu-views").children.at(-1);
    if (last !== undefined) {
      await page.click(last);
      await page.pass(5);
      assert.deepEqual([page.byId("menu-sheet").open, page.view.location.hash], [false, `#${id}/${views.at(-1)?.id}`]);
    }
  }
});

test("the Inbox tile is on Jarvis's other views and never on the inbox itself", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: looks() });
  const there = () => page.page.querySelector('[data-doors="jarvis"] > .is-away') !== null;
  await page.click("bar-inbox");
  assert.equal(there(), false);
  await page.click(page.byId("segments-jarvis").children.find((/** @type {any} */ one) => one.dataset.view === "say"));
  assert.equal(there(), true);
  await page.click("bar-inbox");
  assert.equal(there(), false);
});

test("nothing shows through the two bars at the bottom, and the Menu's tiles in a row are as tall as each other", () => {
  const look = readFileSync(new URL("./app-look.css", import.meta.url), "utf8");
  assert.match(look, /\n  --ground: #[0-9a-f]{6};/);
  assert.match(look, /\n\.tabs \{[^}]*\n  background: var\(--ground\);/);
  assert.match(look, /\n\.now-playing \{[^}]*\n  background: #[0-9a-f]{6};/);
  assert.match(look, /\n\.menu-cell \{[^}]*\n  display: grid;/);
});

test("the talk box has a button to hold as well as the bar's, and only holding one listens", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), talk: true }, replies: looks() });
  const { pageEvent } = await import("./page-dom.js");
  for (const id of ["talk", "talk-hold"]) {
    const button = page.byId(id);
    button.dispatchEvent(pageEvent("pointerdown", { pointerId: 1 }));
    await page.settle();
    assert.equal(page.shown("talk-sheet"), true, id);
    button.dispatchEvent(pageEvent("pointerup", { pointerId: 1 }));
    await page.settle();
    assert.deepEqual(["talk", "talk-hold"].map((one) => page.byId(one).classList.contains("recording")), [false, false], "nothing listens once it's let go");
  }
  assert.notEqual(page.byId("talk-hold").closest("[data-finger]"), null, "the Nunchuk can't press it");
});

test("the inbox opens from the bar with only the wall on, and says nothing about it until it's been read", async () => {
  const page = await openPage({ features: { wall: true }, replies: looks() });
  await page.click("bar-inbox");
  assert.equal(page.shown("needs-list"), true);
  const off = await openPage({ features: featuresOf("none"), replies: pageReplies() });
  assert.equal(off.byId("bar-inbox").getAttribute("aria-label"), "Inbox");
});
