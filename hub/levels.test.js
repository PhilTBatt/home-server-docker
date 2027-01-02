// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { pageEvent } from "./page-dom.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { cardRules, isTab, pages, tabIds as tabs } from "./sections.js";

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @returns {string}
 */
function where(page) {
  return page.page.querySelectorAll("#dashboard > .tab").filter((/** @type {any} */ one) => !one.hidden).map((/** @type {any} */ one) => one.id.replace("page-", "")).join(" ");
}

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @returns {string[]}
 */
function tiles(page) {
  return [...new Set(page.page.querySelectorAll("[data-doors] > :not(.is-away)").map((/** @type {any} */ one) => one.dataset.page))];
}

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 */
async function openTalkBox(page) {
  for (const type of ["pointerdown", "pointerup"]) page.byId("talk").dispatchEvent(pageEvent(type, { pointerId: 1 }));
  await page.settle();
  assert.equal(page.byId("talk-sheet").hidden, false);
}

test("the row is the same nine places and the bar has the talk button whatever is switched on, and a tab shows its page and marks its button", async () => {
  for (const how of /** @type {const} */ (["none", "few", "all"])) {
    const page = await openPage({ features: featuresOf(how), replies: pageReplies() });
    assert.deepEqual(page.page.querySelectorAll("#places button[data-tab]").filter((/** @type {any} */ one) => !one.hidden).map((/** @type {any} */ one) => one.dataset.tab), tabs, how);
    assert.equal(page.byId("talk").hidden, how === "none");
    for (const tab of tabs) {
      await page.click(`tab-button-${tab}`);
      assert.equal(where(page), tab);
      assert.deepEqual(page.page.querySelectorAll('#places [aria-current="page"]').map((/** @type {any} */ one) => one.id), [`tab-button-${tab}`]);
      assert.equal(page.view.location.hash, tab === "home" ? "" : `#${tab}`);
      assert.equal(page.view.history.length, 1, "tabs take each other's place, so back leaves the app from any of them");
    }
  }
});

test("each old tab's hash, and each section's, opens its page as the app opens", async () => {
  const lands = { "": "home", "#media": "media", "#deals": "deals", "#server": "more", "#wand": "wall", "#deck": "wall", "#projects": "projects", "#notebook": "workshop", "#nowhere": "home" };
  for (const [hash, at] of Object.entries(lands)) {
    const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash });
    assert.equal(where(page), at, hash);
  }
});

test("a tile opens its section with Android's back going up to where it was, scrolled as it was, and so does the header's back", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  for (const way of ["back", "header"]) {
    page.view.scrollTo(0, 640);
    await page.click(page.page.querySelector('#home-tiles [data-page="lists"]'));
    assert.equal(where(page), "lists");
    assert.equal(page.view.location.hash, "#lists");
    assert.equal(page.view.scrolled, 0);
    assert.equal(page.byId("tab-button-day").getAttribute("aria-current"), "page");
    if (way === "back") await page.back();
    else {
      await page.click(page.page.querySelector("#page-lists .page-back"));
      await page.pass(5);
    }
    assert.equal(where(page), "home", way);
    assert.equal(page.view.location.hash, "");
    assert.equal(page.view.scrolled, 640);
  }
});

test("a section opened by a link has its own tab under it, so back goes up to the tab and not out of the app", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash: "#deals" });
  assert.equal(page.view.history.length, 2);
  await page.back();
  assert.equal(where(page), "room");
  const again = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash: "#deals" });
  again.view.history.replaceState({ level: 1 }, "", "#deals");
  await again.click(again.page.querySelector("#page-deals .page-back"));
  await again.pass(5);
  assert.equal(where(again), "room");
});

test("choosing a tab from inside a section leaves nothing behind: back from there leaves the app", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  for (let turn = 0; turn < 3; turn++) {
    await page.click(page.page.querySelector('#home-tiles [data-page="lists"]'));
    await page.click("tab-button-media");
    assert.equal(where(page), "media", "the tab shows at once");
    await page.pass(5);
    assert.equal(page.view.location.hash, "#media");
    assert.equal(page.view.history.at, 0);
    await page.click("tab-button-home");
    await page.pass(5);
  }
  assert.ok(page.view.history.length <= 2);
});

test("a tap that comes before the browser has gone back isn't lost: the last tab or section tapped is where it ends", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  page.page.querySelector('#home-tiles [data-page="lists"]')?.click();
  page.byId("tab-button-media").click();
  page.byId("tab-button-home").click();
  page.page.querySelector('#home-tiles [data-page="lists"]')?.click();
  await page.pass(5);
  assert.equal(where(page), "lists");
  assert.equal(page.view.location.hash, "#lists");
  await page.back();
  assert.equal(where(page), "home");
});

test("if the browser never goes back, the address is put right anyway", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.click(page.page.querySelector('#home-tiles [data-page="lists"]'));
  page.view.history.go = () => {};
  await page.click("tab-button-media");
  assert.equal(page.view.location.hash, "#lists");
  await page.pass(1_000);
  assert.equal(page.view.location.hash, "#media");
  await page.click("tab-button-travel");
  assert.equal(page.view.location.hash, "#travel");
});

test("a link to somewhere else opens it while the app is open, as a notification does, and back returns", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  page.view.location.hash = "#server";
  await page.settle();
  assert.equal(where(page), "more");
  await page.back();
  assert.equal(where(page), "home");
});

test("the leave nudge's link says he's on his way once, whether the app was open, opening or waiting for a login, and lands on Home", async () => {
  const replies = { ...pageReplies(), "/api/trains/on-board": { ok: true }, "/api/auth/login": { ok: true } };
  const opening = await openPage({ features: featuresOf("most"), replies, hash: "#on-my-way" });
  assert.equal(opening.asked("/api/trains/on-board", "POST"), 1);
  assert.equal(where(opening), "home");
  assert.equal(opening.view.location.hash, "");
  await opening.pass(60_000);
  assert.equal(opening.asked("/api/trains/on-board", "POST"), 1);
  const open = await openPage({ features: featuresOf("most"), replies });
  open.view.location.hash = "#on-my-way";
  await open.settle();
  assert.equal(open.asked("/api/trains/on-board", "POST"), 1);
  assert.equal(open.view.location.hash, "");
  const out = await openPage({ features: featuresOf("most"), replies: { ...replies, "/api/health": () => replied(401, {}) } });
  out.view.location.hash = "#on-my-way";
  await out.settle();
  assert.equal(out.asked("/api/trains/on-board", "POST"), 0);
  out.byId("login-form").requestSubmit();
  await out.settle();
  assert.equal(out.asked("/api/trains/on-board", "POST"), 1);
});

test("a section's tile and page are there exactly while one of its cards is on, and a link to one that's off lands on its tab", async () => {
  const sections = pages.filter((one) => !isTab(one.id));
  const always = ["benchcam", "circuits", "drive", "explainer", "flights", "forge", "gadgets", "gadgetstudio", "health", "pc", "projects", "robots", "security", "studios", "uses", "wall"];
  const none = await openPage({ features: featuresOf("none"), replies: pageReplies() });
  assert.deepEqual(tiles(none).sort(), always);
  const all = await openPage({ features: { ...featuresOf("all"), benchCamera: true }, replies: pageReplies() });
  assert.deepEqual(tiles(all).sort(), sections.map((one) => one.id).sort());
  for (const section of sections.filter((one) => !always.includes(one.id))) {
    const off = await openPage({ features: featuresOf("none"), replies: pageReplies(), hash: `#${section.id}` });
    assert.equal(where(off), section.tab, section.id);
    await off.pass(5);
    assert.equal(off.view.location.hash.replace("#", ""), section.tab === "home" ? "" : section.tab);
  }
});

test("a link to his code waits for the hub's projects, and goes to what he's making if the hub has none after all", async () => {
  const page = await openPage({ features: { projects: true }, replies: pageReplies(), hash: "#projects/list" });
  assert.equal(where(page), "projects");
  assert.ok(page.byId("projects-list").children.length > 0);
  const none = await openPage({ features: { projects: true }, replies: { ...pageReplies(), "/api/projects": () => replied(404, { error: "switched off" }) }, hash: "#projects/list" });
  await none.pass(5);
  assert.deepEqual([where(none), none.shown("view-projects-making"), none.shown("projects-card")], ["projects", true, false]);
});

test("opening the app asks for each thing once, and so does opening a page", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.settle();
  const twice = () => [...new Set(page.asks.map((one) => `${one.method} ${one.path}`).filter((one, at, all) => all.indexOf(one) !== at))];
  assert.deepEqual(twice(), []);
  for (const where of ["travel", "health", "security", "house"]) {
    await page.open(where);
    await page.click("tab-button-home");
    await page.pass(6 * 60_000, 60_000);
    page.forget();
    await page.open(where);
    assert.deepEqual(twice().filter((one) => !/spotify|talk/.test(one)), [], where);
  }
});

test("each page asks only for its own cards when it opens and on the 30 second timer, and nothing while the phone's screen is off", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  const anywhere = ["/api/spotify/playing", "/api/talk/status", "/api/opens", "/api/mode", "/api/lockdown", "/api/wall/look/places", "/api/wall/look/home"];
  const quiet = (/** @type {string[]} */ own) => page.asks.map((one) => one.path.split("?")[0]).filter((path) => !anywhere.includes(path) && !own.includes(path));
  page.forget();
  await page.open("workshop/log");
  await page.pass(6 * 60_000, 30_000);
  assert.ok(page.asked("/api/workshop-log/all") >= 2, "it's asked again while it's open");
  page.forget();
  await page.pass(6 * 60_000, 30_000);
  assert.deepEqual(quiet(["/api/workshop-log/all", "/api/model-library"]), []);
  page.forget();
  await page.click("tab-button-media");
  await page.pass(6 * 60_000, 10_000);
  assert.deepEqual(quiet(["/api/media/downloads", "/api/media/library", "/api/library", "/api/library/youtube"]), []);
  await page.hide(true);
  page.forget();
  await page.pass(6 * 60_000, 30_000);
  assert.deepEqual(page.asks, []);
  await page.hide(false);
  assert.ok(page.asks.length > 0, "coming back asks straight away");
});

test("the ring's four answers are asked for once for Home and More together, again after a minute, and when the app comes back", async () => {
  const page = await openPage({ features: featuresOf("none"), replies: pageReplies() });
  const routes = ["/api/system/doctor", "/api/system/alerts", "/api/system/backup", "/api/system/status"];
  for (const route of routes) assert.equal(page.asked(route), 1, route);
  await page.click("tab-button-more");
  for (const route of routes) assert.equal(page.asked(route), 1, `${route}: More uses what Home read`);
  await page.click("tab-button-home");
  page.replies["/api/system/doctor"] = { state: "ok", summary: "All fine.", checkedAt: "2026-12-14T08:06:00.000Z", checks: [{ name: "Caddy", state: "ok", detail: "fine", next: null }] };
  page.replies["/api/system/alerts"] = { ok: true, problems: [] };
  assert.equal(page.text("ring-title"), "Needs a look: Jellyfin");
  await page.pass(61_000);
  for (const route of routes) assert.equal(page.asked(route), 2, route);
  assert.equal(page.text("ring-title"), "All good");
  await page.hide(true);
  await page.pass(10 * 60_000, 60_000);
  page.replies["/api/system/alerts"] = () => replied(500, { error: "starting" });
  await page.hide(false);
  assert.equal(page.text("ring-title"), "Couldn't check everything", "an answer it can't get isn't all good");
  page.replies["/api/system/alerts"] = { ok: true, problems: [] };
  await page.pass(30_000);
  assert.equal(page.text("ring-title"), "All good", "one that failed is asked for again at the next refresh");
  page.replies["/api/system/backup"] = { lastRun: null, lastSuccess: null };
  await page.pass(61_000);
  assert.equal(page.text("ring-title"), "All good", "backups that haven't started yet don't leave it checking for ever");
});

test("mode and lockdown keep up too, and a refresh never wipes a refusal's reason, a half-typed PIN or a question that's open", async () => {
  const page = await openPage({ features: { modes: true }, replies: { ...pageReplies(), "POST /api/mode": () => replied(409, { error: "the hub is locked down" }) } });
  await page.click(page.byId("mode-buttons").children[3]);
  page.replies["/api/mode"] = { ...pageReplies()["/api/mode"], mode: "bedtime" };
  await page.pass(31_000);
  assert.match(page.text("mode-now"), /^Bedtime/);
  assert.match(page.text("mode-refused"), /the hub is locked down/);

  await page.open("security");
  const open = pageReplies()["/api/lockdown"];
  page.replies["/api/lockdown"] = { ...open, locked: true, since: "2026-12-14T08:00:00.000Z", by: "voice" };
  await page.pass(31_000);
  assert.match(page.text("lockdown-text"), /^Locked down\./);
  await page.click("lockdown-undo");
  page.byId("lockdown-pin").value = "24";
  await page.pass(61_000);
  assert.equal(page.byId("lockdown-pin").value, "24");
  assert.equal(page.shown("lockdown-yes"), true);
  page.replies["/api/lockdown/undo/ask"] = () => replied(403, { error: "wait a minute" });
  await page.click("lockdown-yes");
  page.byId("lockdown-pin").value = "";
  await page.pass(61_000);
  assert.equal(page.text("lockdown-text"), "Couldn't undo it: wait a minute.");
  assert.equal(page.shown("lockdown-undo"), true);
  page.replies["/api/lockdown"] = open;
  await page.pass(31_000);
  assert.match(page.text("lockdown-text"), /^If a key leaks/, "once the hub's state changes the old reason goes");
});

test("a refresh leaves a device's half-typed name alone", async () => {
  const page = await openPage({ features: { devices: true }, replies: pageReplies() });
  await page.open("house");
  await page.click(page.page.querySelector(".dva-row"));
  await page.click(page.page.querySelector(".dva-wide"));
  const box = page.byId("dva-name");
  box.value = "Telly in the";
  await page.pass(3 * 60_000, 30_000);
  assert.equal(page.byId("dva-name").value, "Telly in the");
});

test("with everything on, every card is on some page to see, but the morning's, which waits for a morning, and what needs him, which waits for something that does", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  const shown = new Set();
  await page.tour(() => {
    for (const card of Object.keys(cardRules)) if (page.shown(card)) shown.add(card);
  });
  assert.deepEqual(Object.keys(cardRules).filter((card) => !shown.has(card)), ["morning-card", "needs-card"]);
});

test("switching one thing off takes its card away and stops what only it asks for, and everything else stays", async () => {
  const flags = featuresOf("all");
  const round = async (/** @type {Record<string, boolean>} */ features) => {
    const page = await openPage({ features, replies: pageReplies() });
    const shown = new Set();
    await page.tour(() => {
      for (const card of Object.keys(cardRules)) if (page.shown(card)) shown.add(card);
    });
    return { shown, asked: new Set(page.asks.map((one) => one.path.split("?")[0])) };
  };
  const all = await round(flags);
  for (const flag of Object.keys(flags).filter((one) => Object.values(cardRules).some((rule) => rule({ [one]: true }) && !rule({})))) {
    const without = await round({ ...flags, [flag]: false });
    const mine = Object.entries(cardRules).filter(([, rule]) => rule({ [flag]: true }) && !rule({})).map(([card]) => card);
    const gone = [...all.shown].filter((card) => !without.shown.has(card));
    for (const card of gone) assert.ok(mine.includes(card), `${flag} off took ${card} away too`);
    for (const card of mine) if (all.shown.has(card) && card !== "reminders-card") assert.ok(gone.includes(card), `${flag} off left ${card}`);
    for (const path of without.asked) assert.ok(all.asked.has(path), `${flag} off made it ask ${path}`);
  }
});

test("a card that waits for its first answer shows its line when there isn't one, comes right by itself, and one the hub says is off stays away", async () => {
  const lines = { "calendar-card": "/api/calendar", "mail-card": "/api/mail", "here-card": "/api/forecast/here", "wrapped-card": "/api/wrapped", "home-devices": "/api/devices", "home-explorer": "/api/explorer" };
  const good = pageReplies();
  const broken = Object.fromEntries(Object.values(lines).map((path) => [path, offline]));
  const page = await openPage({ features: featuresOf("most"), replies: { ...good, ...broken } });
  const look = async () => {
    const shown = [];
    for (const [card, path] of Object.entries(lines)) {
      const home = pages.find((one) => one.views.some((view) => view.cards.includes(card)));
      const view = home?.views.find((one) => one.cards.includes(card));
      if (home === undefined || !cardRules[card](featuresOf("most"))) continue;
      await page.open(home.views.length === 1 ? home.id : `${home.id}/${view?.id}`);
      shown.push({ card, on: page.shown(card), says: /^Couldn't/.test([...page.byId(card).querySelectorAll("p, li")].map((/** @type {any} */ one) => one.textContent).find((/** @type {string} */ text) => text.startsWith("Couldn't")) ?? ""), path });
    }
    return shown;
  };
  const first = await look();
  assert.ok(first.length >= 5);
  for (const one of first) assert.deepEqual([one.on, one.says], [true, true], one.card);
  for (const path of Object.values(lines)) page.replies[path] = good[path];
  await page.pass(31 * 60_000, 60_000);
  for (const one of await look()) assert.deepEqual([one.on, one.says], [true, false], one.card);
  const off = await openPage({ features: featuresOf("most"), replies: { ...good, "/api/calendar": () => replied(404, { error: "switched off" }) } });
  assert.equal(off.shown("calendar-card"), false);
  off.replies["/api/calendar"] = offline;
  await off.pass(31 * 60_000, 60_000);
  assert.equal(off.shown("calendar-card"), false);
});

test("back shuts the talk box before it leaves the page under it, and never leaves the app with it open", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), talk: true }, replies: pageReplies() });
  const talk = () => openTalkBox(page);
  const at = () => [page.view.location.hash, page.byId("talk-sheet").hidden, page.view.history.at];
  await talk();
  assert.deepEqual(at(), ["", false, 1]);
  await page.back();
  assert.deepEqual(at(), ["", true, 0], "on Home it shuts, and the app's still there");
  await talk();
  await page.click("talk-close");
  await page.pass(5);
  assert.deepEqual(at(), ["", true, 0], "Close leaves nothing behind in the phone's history");

  await talk();
  await page.open("calendar");
  await page.click(page.page.querySelector('#segments-calendar [data-view="email"]'));
  await page.pass(5);
  assert.deepEqual(at(), ["#calendar/email", false, 2], "it stays up while he looks round");
  await page.back();
  assert.deepEqual(at(), ["#calendar/email", true, 1]);
  await page.back();
  assert.deepEqual(at(), ["", true, 0]);

  await page.open("calendar");
  await talk();
  await page.click(page.page.querySelector("#page-calendar .page-back"));
  for (let step = 0; step < 4; step++) await page.pass(5);
  assert.deepEqual(at(), ["", false, 1], "the page's own back goes up with the box still open");
  await page.open("media");
  await page.pass(5);
  assert.deepEqual(at(), ["#media", false, 1]);
  await page.back();
  assert.deepEqual(at(), ["#media", true, 0]);
});

test("a sheet over the talk box, or one that's open when Jarvis asks something, shuts first, and each back shuts one thing", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), talk: true }, replies: pageReplies() });
  const open = () => [page.byId("talk-sheet").hidden, page.byId("mode-sheet").open, page.view.history.at];
  await openTalkBox(page);
  await page.click("mode-pill");
  assert.deepEqual(open(), [false, true, 2]);
  await page.back();
  assert.deepEqual(open(), [false, false, 1]);
  await page.back();
  assert.deepEqual(open(), [true, false, 0]);
  await page.click("mode-pill");
  await openTalkBox(page);
  assert.deepEqual(open(), [false, true, 2]);
  await page.back();
  assert.deepEqual(open(), [false, false, 1], "the sheet he can see goes first, not the box under it");
  await page.click("mode-pill");
  await page.click("talk-close");
  await page.pass(5);
  assert.deepEqual(open(), [true, true, 1], "shutting the box leaves the sheet up");
  await page.back();
  assert.deepEqual(open(), [true, false, 0]);
});

test("the Circuit studio's tile is on the Studios page and opens the studio straight away, with that page under it and the Workshop under that, and its own page in the app is gone", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.click("tab-button-more");
  assert.equal(page.page.querySelector('#page-more [data-page="circuits"]'), null);
  await page.click("tab-button-workshop");
  assert.equal(page.page.querySelector('#page-workshop [data-page="circuits"]'), null);
  await page.click(page.page.querySelector('#page-workshop [data-page="studios"]'));
  page.view.scrollTo(0, 320);
  await page.click(page.page.querySelector('#page-studios [data-page="circuits"]'));
  assert.deepEqual(page.view.left, [{ to: "circuits.html?from=app", instead: false, back: "/#studios" }]);
  assert.deepEqual([where(page), page.view.scrolled, page.view.location.hash], ["studios", 320, "#studios"], "Studios is as it was when you come back");
  await page.back();
  assert.equal(where(page), "workshop");
  await page.click(page.page.querySelector('#page-workshop [data-page="parts"]'));
  assert.deepEqual([where(page), page.view.left.length], ["parts", 1], "and it still works");
  await page.back();
  assert.equal(where(page), "workshop");
});

test("a page behind the Workshop or Security, opened by a link, has the page its tile is on under it, and that one's tab under that", async () => {
  for (const [hash, at, under] of [["#privacy", "privacy", "security"]]) {
    const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash });
    assert.deepEqual([where(page), page.view.history.length], [at, 3], hash);
    await page.back();
    assert.equal(where(page), under, hash);
    await page.back();
    assert.equal(where(page), "more", hash);
  }
  const parts = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash: "#parts" });
  await parts.back();
  assert.equal(where(parts), "workshop", "the Workshop is a place of its own");
  const uses = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash: "#uses" });
  await uses.back();
  assert.equal(where(uses), "settings");
});

test("an old link to the studio's page in the app opens the studio, with the app under it and never that link", async () => {
  const studio = "circuits.html?from=app";
  const opening = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash: "#circuits" });
  assert.deepEqual([opening.view.left, where(opening)], [[{ to: studio, instead: false, back: "/#studios" }], "studios"]);
  const open = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await open.open("travel");
  await open.click("board-names").catch(() => undefined);
  open.view.location.hash = "#circuits";
  await open.settle();
  assert.deepEqual(open.view.left, [{ to: studio, instead: true, back: "/#travel" }], "it takes the link's place, so back goes to where you were");
  const kept = await openPage({ features: featuresOf("all"), replies: pageReplies(), history: [{ state: { level: 0 }, hash: "#more" }, { state: { level: 1 }, hash: "#circuits" }] });
  assert.deepEqual([kept.view.left, where(kept)], [[{ to: studio, instead: true, back: "/#more" }], "studios"]);
  const forward = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash: "#more" });
  forward.view.history.entries.push({ state: { level: 1 }, hash: "#circuits" });
  forward.view.history.go(1);
  await forward.pass(5);
  assert.deepEqual([forward.view.left, where(forward)], [[{ to: studio, instead: true, back: "/#more" }], "more"], "nor is there a blank page where it was");
});

test("an old link to the studio waits for the login", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/health": () => replied(401, {}), "/api/auth/login": { ok: true } }, hash: "#circuits" });
  assert.deepEqual([page.view.left, page.shown("login-form")], [[], true]);
  page.byId("login-form").requestSubmit();
  await page.settle();
  assert.deepEqual(page.view.left.map((one) => one.to), ["circuits.html?from=app"]);
});
