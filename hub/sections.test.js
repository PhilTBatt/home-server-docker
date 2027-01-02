// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PageDocument } from "./page-dom.js";
import { featuresOf } from "./page-replies.js";
import { cardOn, cardRules, hashOf, inside, isTab, movedHashes, pageOf, pages, routeFrom, sectionsOn, settled, tabIds, viewsOn, wayTo } from "./sections.js";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const page = new PageDocument(html, {});
const all = featuresOf("all");

test("every card on the map is in the page, once, inside the page the map puts it on, and every card in the page is on the map", () => {
  const placed = pages.flatMap((one) => one.views.flatMap((view) => view.cards.map((card) => ({ card, page: one.id }))));
  assert.deepEqual([...new Set(placed.map((one) => one.card))].length, placed.length, "no card is in two places");
  assert.deepEqual(placed.map((one) => one.card).sort(), Object.keys(cardRules).sort());
  for (const one of placed) assert.equal(page.getElementById(one.card)?.closest(".tab")?.id, `page-${one.page}`, one.card);
  const known = new Set(Object.keys(cardRules));
  const inside = (/** @type {import("./page-dom.js").PageElement} */ card) => {
    for (let at = /** @type {import("./page-dom.js").PageElement | null} */ (card); at !== null; at = at.parentElement) if (known.has(at.id)) return true;
    return false;
  };
  for (const card of page.querySelectorAll(".tab .card")) assert.ok(inside(card), `#${card.id || card.textContent.trim().slice(0, 40)} isn't on the map`);
});

test("every page on the map is in index.html with its name at the top, and a section has a back button where a tab has none", () => {
  const inApp = pages.filter((one) => one.file === undefined);
  assert.deepEqual(page.querySelectorAll("#dashboard > .tab").map((one) => one.id), inApp.map((one) => `page-${one.id}`));
  assert.deepEqual(pages.filter((one) => isTab(one.id)).map((one) => one.id).sort(), [...tabIds].sort());
  for (const one of inApp) {
    const found = page.getElementById(`page-${one.id}`);
    if (one.id !== "home") assert.equal(found?.querySelector("h1")?.textContent, one.name, one.id);
    assert.equal(found?.querySelectorAll(".page-back").length, isTab(one.id) ? 0 : 1, one.id);
    assert.ok(tabIds.includes(one.tab), one.id);
    assert.equal(new Set(one.views.map((view) => view.id)).size, one.views.length, one.id);
  }
});

test("a section is there only while one of its cards is on, and a tab always is", () => {
  assert.deepEqual(sectionsOn({}).map((one) => one.id), ["wall", "studios", "projects", "circuits", "forge", "robots", "pc", "gadgetstudio", "explainer", "drive", "benchcam", "flights", "gadgets", "health", "security", "uses"]);
  for (const one of pages.filter((each) => !isTab(each.id) && each.file === undefined)) {
    const cards = [one, ...inside(one.id)].flatMap((each) => each.views.flatMap((view) => view.cards));
    assert.ok(sectionsOn(all).includes(one), one.id);
    assert.equal(sectionsOn(all, new Set(cards)).includes(one), false, `${one.id} goes when all its cards have`);
    for (const card of cards) assert.ok(sectionsOn(all, new Set(cards.filter((other) => other !== card))).includes(one), `${one.id} stays for ${card}`);
  }
  assert.equal(cardOn("not-a-card", all), false);
});

test("a hash is read as a page and a view the map has, the old tabs' hashes land where their cards went, and anything else is Home", () => {
  for (const one of pages) {
    assert.deepEqual(routeFrom(`#${one.id}`), { page: one.id, view: null });
    for (const view of one.views) assert.deepEqual(routeFrom(`#${one.id}/${view.id}`), { page: one.id, view: view.id });
    assert.deepEqual(routeFrom(`#${one.id}/nowhere`), { page: one.id, view: null });
  }
  assert.deepEqual(["#media", "#deals", "#server", "#wand", "#deck", "#projects", "#notebook"].map((hash) => routeFrom(hash).page), ["media", "deals", "more", "wall", "wall", "projects", "workshop"]);
  assert.deepEqual([routeFrom("#notebook"), routeFrom("#notebook/all"), routeFrom("#server/anything")], [{ page: "workshop", view: "log" }, { page: "workshop", view: "log" }, { page: "more", view: null }]);
  for (const to of Object.values(movedHashes)) assert.notEqual(pageOf(to.split("/")[0]), null);
  for (const odd of ["", "#", "#on-my-way", "#nowhere", "#constructor", "#__proto__", "#deals/../more"]) assert.equal(routeFrom(odd).page, odd.startsWith("#deals") ? "deals" : "home", odd);
});

test("a route settles on a view that's on: its own, else its page's first, else its section's tab, and its hash reads back as itself", () => {
  for (const one of pages.filter((each) => each.file === undefined)) {
    for (const view of one.views) {
      const route = settled({ page: one.id, view: view.id }, all);
      assert.deepEqual(route, { page: one.id, view: view.id });
      assert.deepEqual(settled(routeFrom(hashOf(route, all)), all), route);
    }
    const none = settled({ page: one.id, view: null }, {}, new Set(Object.keys(cardRules)));
    assert.deepEqual(none, { page: isTab(one.id) ? one.id : one.tab, view: null });
    assert.equal(settled({ page: one.id, view: null }, all).view, viewsOn(one, all)[0].id);
  }
  assert.equal(hashOf({ page: "home", view: null }, all), "");
});

test("a page that opens on its own goes back to the page of the app its door is on", () => {
  const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");
  const doors = new Map(page.querySelectorAll("a").map((one) => [(one.getAttribute("href") ?? "").replace(/^\//, ""), one]));
  const backs = { "hands.html": "./hands.html", "wall.html?touch=1": "./wall.html", "page-review.html": "./page-review.html", "room.html": "./room.html", "switches.html": "./switches.html", "settings.html": "./settings.html", "google.html": "./google.html", "scan.html?from=app": "./src/scan/ui/top-bar.tsx" };
  assert.deepEqual([...doors.keys()].filter((href) => /^[a-z-]+\.html/.test(href)).sort(), Object.keys(backs).sort(), "a new one goes in this list, with the file that holds its link back");
  for (const [name, file] of Object.entries(backs)) {
    const links = [...read(file).matchAll(/href="\/(#[a-z/-]*)?"/g)].map((one) => one[1] ?? "");
    assert.equal(links.length, 1, name);
    const route = routeFrom(links[0]);
    assert.notEqual(route.page, "home", name);
    assert.ok(doors.get(name)?.closest(route.view === null ? `#page-${route.page}` : `#view-${route.page}-${route.view}`) != null, `${name} goes back to ${links[0]}`);
  }
});

test("a page whose tile opens a file has no page of its own in the app, and that file goes back to the page its tile is on", () => {
  const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");
  const backs = { "circuits.html": "./src/circuits/ui/top-bar.tsx", "forge.html": "./src/forge/ui/top-bar.tsx", "robots.html": "./src/robots/ui/top-bar.tsx", "pc.html": "./src/pc/ui/top-bar.tsx", "gadget.html": "./src/gadget/ui/studio.tsx", "explainer.html": "./src/explainer/ui/top-bar.tsx", "drive.html": "./drive.html", "benchcam.html": "./src/benchcam/ui/top-bar.tsx", "bench-light.html": "./src/benchlight/ui/top-bar.tsx", "flight.html": "./src/flight/ui/flight-page.tsx" };
  const away = pages.filter((one) => one.file !== undefined);
  assert.deepEqual(away.map((one) => one.file), Object.keys(backs), "a new one goes in this list, with the file that holds its link back");
  for (const one of away) {
    assert.ok(read(`./${one.file}`).includes("<main"), one.id);
    assert.equal(page.getElementById(`page-${one.id}`), null);
    assert.deepEqual([one.views, page.querySelectorAll("a").filter((link) => (link.getAttribute("href") ?? "").includes(String(one.file)))], [[], []], "its tile is the only way in");
    assert.deepEqual([settled({ page: one.id, view: null }, { benchCamera: true }), hashOf({ page: one.id, view: null }, all)], [{ page: one.id, view: null }, `#${one.id}`]);
    const back = [...read(Object.entries(backs).find(([file]) => file === one.file)?.[1] ?? "").matchAll(/href="\/(#[a-z/-]*)?"/g)].map((link) => routeFrom(link[1] ?? ""));
    assert.deepEqual(back, [{ page: one.place, view: null }], "a link to its own page would open it again");
  }
  assert.match(read("./src/circuits/api.ts"), /^export const loginDoor = "\/#circuits";$/m, "the studio's Log in link comes straight back once you're in");
  assert.match(read("./src/circuits/ui/studio.tsx"), /href=\{loginDoor\}/);
  assert.deepEqual([...read("./src/pc/ui/studio.tsx").matchAll(/href="\/(#[a-z/-]*)?"/g)].map((one) => one[1]), ["#pc"], "the PC studio's Log in link comes straight back once you're in");
  assert.deepEqual([...read("./src/forge/ui/studio.tsx").matchAll(/href="\/(#[a-z/-]*)?"/g)].map((one) => one[1]), ["#forge"], "the Design studio's Log in link comes straight back once you're in");
  assert.deepEqual([...read("./src/robots/ui/bits.tsx").matchAll(/href="\/(#[a-z/-]*)?"/g)].map((one) => one[1]), ["#robots"], "the Robotics studio's Log in link comes straight back once you're in");
  assert.deepEqual([...read("./drive.js").matchAll(/"\/(#[a-z/-]*)"/g)].map((one) => one[1]), ["#drive", "#workshop"], "and so does drive mode's");
});
