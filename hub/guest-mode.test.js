// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { away, featuresOf, pageReplies } from "./page-replies.js";
import { pageEvent } from "./page-dom.js";
import { offline, openPage, replied } from "./page-rig.js";
import { isPrinterReply } from "./printer-card.js";
import { cardRules, guestCards, pages, tiles } from "./sections.js";

/** @typedef {Awaited<ReturnType<typeof openPage>>} Page */

const api = readFileSync(new URL("../api/src/app.ts", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
const hiddenWords = "Hidden while the hub's in guest mode.";

/** @param {string} mode */
const mode = (mode) => ({ ...pageReplies()["/api/mode"], mode });

/** @returns {Record<string, any>} */
function guestReplies() {
  const good = pageReplies();
  return {
    "/api/mode": mode("guest"),
    "/api/inbox": { ...good["/api/inbox"], items: [], guest: true },
    "/api/deliveries": { ...good["/api/deliveries"], guest: true, count: 0, todayCount: 0, deliveries: [] },
    "/api/bins": { at: away(0), guest: true, next: [], tomorrow: null, note: null, credit: "Bin days" },
    "/api/lists": { ...good["/api/lists"], lists: [], guest: true },
    "/api/print-list": { ...good["/api/print-list"], items: [], guest: true },
    "/api/printer/files": { ...good["/api/printer/files"], files: [], guest: true },
    "/api/printer": { at: good["/api/printer"].at, guest: true, live: false, why: null, trust: "none", named: null, printer: null, can: good["/api/printer"].can, plate: null, camera: null, endedClock: null, power: null, upkeep: null, quiet: null },
    "/api/models": { guest: true, thingiverse: false, found: null },
    "/api/model-library": { guest: true, models: [], room: null, mostFileBytes: 104857600 },
    "/api/workshop-log/all": { ...good["/api/workshop-log/all"], guest: true, count: 0, counts: { boards: 0, prints: 0, simulations: 0, experiments: 0 }, rows: [], brain: false, best: { fewest: 3, filaments: [], kinds: [], builds: null, picks: [], unmarked: 0 } },
    "/api/filament": { ...good["/api/filament"], guest: true, spools: [], positions: [], box: null, types: [], deals: false },
    "/api/shared": { ...good["/api/shared"], items: [], guest: true },
    "/api/changes": { ...good["/api/changes"], changes: [], guest: true },
    "/api/cant-do": { ...good["/api/cant-do"], lines: [], guest: true },
    "/api/daymap": { kind: "daymap", guest: true, day: "today" },
    "/api/projects/last": { guest: true, last: null },
    "/api/projects/making": { ...good["/api/projects/making"], guest: true, projects: [] },
    "/api/routines": () => replied(403, { error: "Routines can't be seen or changed in guest mode" }),
    "/api/privacy": () => replied(409, { error: "Not in guest mode" }),
    "/api/email": () => replied(409, { error: "The hub's in guest mode, so no email is shown until that's off" }),
  };
}

/** @param {Page} page */
const hushed = (page) => guestCards.filter((card) => page.byId(card).classList.contains("hushed"));
/** @param {Page} page @param {string} tile */
const tile = (page, tile) => page.page.querySelector(`[data-tile="${tile}"] .tile-body`)?.textContent.trim().replace(/\s+/g, " ") ?? "";
/** @param {Page} page @param {string} path */
function holding(page, path) {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  page.replies[path] = () => new Promise((done) => waiting.push(done));
  return async (/** @type {number} */ which, /** @type {unknown} */ reply) => {
    waiting[which](reply);
    await page.settle();
  };
}

test("each card whose routes the hub answers differently with guests here is on the list, and a new one goes on it or gets a reason here", () => {
  const told = {
    "/email": null, "/mail": null,
    "/inbox": "inbox-card", "/shared": "shared-card", "/changes": "changes-card", "/lists": "lists-section", "/library": "lib-card", "/print-list": "printlist-card", "/printer": "printer-card", "/models": "models-card", "/model-library": "modellib-card", "/deliveries": "deliveries-card", "/wrapped": "wrapped-card", "/routines": "routines-card", "/notebook": null, "/projects": "projects-card", "/projects/making": "making-card", "/devices": "home-devices", "/explorer": "home-explorer", "/house-map": "house-map", "/privacy": "privacy", "/canvas/pages": "canvas-card", "/cant-do": "cantdo-card", "/wake-light": "wake-card", "/scenes": "scenes-card", "/sensors": "sensors-card", "/filament": "filament-card", "/workshop-log": "worklog-card",
    "/bench": null, "/benchcam": null, "/circuits": null, "/diagnostics/speed": null, "/door": null, "/drive": null, "/design": null, "/five-a-side": null, "/forge": null, "/forge/ideas": null, "/gadgets": "gadgets-card", "/google": null, "/guides": null, "/opens": "uses-card", "/page-review": null, "/parts/box": null, "/pc/photo-check": null, "/pieces": null, "/restart": null, "/roadmap": null, "/robots": null, "/room-twin": null, "/system": null, "/playtime": "playtime-card", "/expiry": "expiry", "/catch-up": "catch-up", "/events": "today-card", "/search": null, "/settings": null, "/shapes": null, "/spotify": null, "/talk": null, "/train-explorer": null, "/train-lines": null, "/train-share": null, "/voice": null, "/wall": null, "/wall/claudepage": null, "/wall/favourites": null, "/wall/look": null, "/wall/map/marks": null, "/wall/opened": null, "/wall/speed": null,
  };
  const found = new Set([...api.matchAll(/prefix: "(\/[a-z/-]+)".*\bguest(?:Now)?(?::|,)/g)].map((one) => one[1]));
  assert.deepEqual([...found].sort(), Object.keys(told).sort(), "a route with no card here only refuses a change, answers what he types, or is another page's");
  const bySetting = ["bins-card", "here-card", "daymap-card", "mail-card"];
  const shares = ["make-card"];
  assert.deepEqual([...guestCards].sort(), [...Object.values(told).filter((card) => card !== null), ...bySetting, ...shares].sort());
  for (const card of guestCards) assert.ok(card in cardRules && pages.some((page) => page.views.some((view) => view.cards.includes(card))), card);
});

test("the README names the tiles on Home that stay up with guests here", () => {
  const says = readme.split("\n").find((line) => line.startsWith("- Guest mode hides the tiles and cards")) ?? "";
  const named = / (Calendar[\w, ]+) aren't hidden/.exec(says)?.[1].split(/, | and /).sort();
  const staying = tiles.filter((tile) => ["calendar-card", "mail-card", "reminders-card", "countdowns-card"].includes(tile.cards[0]) && !guestCards.includes(tile.cards[0]));
  assert.deepEqual(named, staying.map((tile) => tile.name).sort());
});

test("switching guest mode on from this phone hides every private card and tile before the hub has said another word, and reads them all again at once", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("workshop/log");
  await page.open("jarvis/routines");
  await page.click("tab-button-home");
  assert.match(tile(page, "deliveries"), /today|way/);
  const gives = Object.fromEntries(["/api/inbox", "/api/deliveries", "/api/bins", "/api/forecast/here", "/api/email"].map((path) => [path, holding(page, path)]));
  page.replies["/api/mode"] = mode("guest");
  page.forget();
  await page.click("mode-pill");
  await page.click(page.byId("mode-buttons").children[1]);
  assert.deepEqual(hushed(page), guestCards.filter((card) => card !== "canvas-card"), "the cards on every page, not only the one that's showing");
  for (const one of ["inbox", "deliveries", "bins", "weather", "email"]) assert.equal(tile(page, one), "Loading...", one);
  for (const path of ["/api/inbox", "/api/deliveries", "/api/bins", "/api/forecast/here", "/api/calendar", "/api/reminders"]) assert.equal(page.asked(path), 1, `${path} is asked for again straight away`);
  const guest = guestReplies();
  await gives["/api/inbox"](0, guest["/api/inbox"]);
  await gives["/api/deliveries"](0, guest["/api/deliveries"]);
  await gives["/api/bins"](0, replied(500, { error: "starting" }));
  assert.deepEqual([tile(page, "inbox"), tile(page, "deliveries"), tile(page, "bins")], [hiddenWords, "Hidden while guests are here.", "Couldn't read the hub"]);
  assert.deepEqual(["inbox-card", "deliveries-card", "bins-card", "lists-section"].map((card) => hushed(page).includes(card)), [false, false, true, true], "one that couldn't be read, or hasn't been yet, stays hidden");
  Object.assign(page.replies, guest);
  await page.open("lists/lists");
  assert.deepEqual([hushed(page).includes("lists-section"), page.shown("lists-guest")], [false, true]);
  await page.open("workshop/log");
  assert.deepEqual([hushed(page).includes("worklog-card"), page.byId("worklog-rows").children.length], [false, 0], "what it showed before isn't behind the hub's refusal");
  await page.open("jarvis/routines");
  assert.deepEqual([hushed(page).includes("routines-card"), page.byId("routines-list").children.length, page.byId("routines-card").querySelector(".try-again")], [false, 0, null]);
  await page.open("workshop/print");
  assert.equal(isPrinterReply(guest["/api/printer"]), true, "the guest reply here is one the card takes, as the hub sends it");
  assert.deepEqual([hushed(page).includes("printer-card"), page.shown("printer-guest"), page.shown("printer-now"), page.shown("printer-start"), page.text("printer-status")], [false, true, false, false, ""]);
});

test("once guests have gone, a card that can't be read says why instead of that they're here", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("workshop/log");
  await page.click("tab-button-home");
  page.replies["/api/mode"] = mode("guest");
  await page.click(page.byId("mode-buttons").children[1]);
  page.replies["/api/workshop-log/all"] = replied(500, { error: "starting" });
  await page.open("workshop/log");
  assert.equal(hushed(page).includes("worklog-card"), true, "with guests here it stays hidden");
  page.replies["/api/mode"] = mode("normal");
  await page.click(page.byId("mode-buttons").children[0]);
  await page.pass(1_000);
  assert.deepEqual([hushed(page).includes("worklog-card"), page.text("worklog-status")], [false, "Couldn't load the workshop log: starting."]);
});

test("a card read while guests were here says only what stops it once they've gone and the hub's locked down", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  const spots = { "workshop/print": ["printlist-guest"], "workshop/models": ["modellib-guest", "models-guest"], "workshop/filament": ["filament-guest", "upkeep-guest"], "workshop/log": ["worklog-guest"], "room/lights": ["scenes-guest"], "lists/lists": ["lists-guest"] };
  page.replies["/api/mode"] = mode("guest");
  await page.click(page.byId("mode-buttons").children[1]);
  Object.assign(page.replies, {
    ...guestReplies(),
    "/api/printer/upkeep": { ...page.replies["/api/printer/upkeep"], guest: true, tasks: [] },
    "/api/scenes": { guest: true, scenes: [], most: 12, tvs: [], parts: { lights: true, tv: false, music: false } },
  });
  /** @type {string[]} */
  const seen = [];
  for (const [spot, lines] of Object.entries(spots)) {
    await page.open(spot);
    seen.push(...lines.filter((id) => page.shown(id)));
  }
  assert.deepEqual(seen, Object.values(spots).flat(), "with guests here each says so");
  page.replies["/api/mode"] = mode("normal");
  await page.click(page.byId("mode-buttons").children[0]);
  for (const path of ["/api/print-list", "/api/model-library", "/api/models", "/api/filament", "/api/printer/upkeep", "/api/workshop-log/all", "/api/scenes", "/api/lists"]) page.replies[path] = () => replied(423, { error: "The hub's locked down" });
  await page.pass(6_000);
  for (const [spot, lines] of Object.entries(spots)) {
    await page.open(spot);
    assert.deepEqual(lines.filter((id) => page.shown(id)), [], spot);
  }
});

test("a page taken off the wall to this phone goes as guests come, as the cards do", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/wand/gesture": { seq: 1, kept: true }, "/api/wand/take": { id: "today", title: "What happened", details: { events: ["Dentist"] } } } });
  await page.open("wall/wand");
  await page.click("wand-take");
  assert.deepEqual([page.shown("wand-taken"), page.byId("wand-taken-lines").children.length > 0], [true, true]);
  page.replies["/api/mode"] = mode("guest");
  await page.click(page.byId("mode-buttons").children[1]);
  assert.deepEqual([page.shown("wand-taken"), page.byId("wand-taken-lines").children.length], [false, 0]);
});

test("the day map is read again too, though it was read a moment ago", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("day/map");
  assert.ok(page.byId("daymap-stops").children.length > 0);
  Object.assign(page.replies, guestReplies());
  page.forget();
  await page.click(page.byId("mode-buttons").children[1]);
  assert.deepEqual([page.asked("/api/daymap"), hushed(page).includes("daymap-card"), page.byId("daymap-stops").children.length, page.text("daymap-stats")], [1, false, 0, "Private while guests are here."]);
});

test("another phone that's open learns of it within 10 seconds, whichever page it's on, and hides and reads again as it does", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("deliveries");
  await page.pass(9_000, 1_000);
  assert.ok(page.byId("deliveries-list").children.length > 0);
  await page.pass(1_500, 500);
  Object.assign(page.replies, guestReplies());
  page.forget();
  await page.pass(10_000, 500);
  assert.equal(page.text("deliveries-summary"), "Hidden while guests are here.");
  assert.deepEqual([page.byId("deliveries-list").children.length, page.asked("/api/deliveries"), page.asked("/api/mode") >= 1], [0, 1, true]);
  await page.hide(true);
  page.forget();
  await page.pass(60_000, 10_000);
  assert.equal(page.asks.length, 0, "nothing's asked while it's put away");
  Object.assign(page.replies, pageReplies());
  await page.hide(false);
  assert.ok(page.byId("deliveries-list").children.length > 0, "and it's right as soon as it's opened again");
});

test("a page change just before the check doesn't put it off", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.pass(9_900, 100);
  await page.open("deliveries");
  Object.assign(page.replies, guestReplies());
  await page.pass(1_000, 100);
  assert.equal(page.text("deliveries-summary"), "Hidden while guests are here.");
});

test("what the search box found goes too when guest mode comes on from another phone, and only pages are left", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.click("open-find");
  const box = /** @type {any} */ (page.byId("find-words"));
  box.value = "bins";
  box.dispatchEvent(pageEvent("input"));
  await page.pass(400);
  const found = () => page.byId("find-list").textContent;
  assert.match(found(), /Bins outReminder/);
  page.replies["/api/mode"] = mode("guest");
  page.replies["/api/search"] = () => replied(403, { error: "Searching everything is never done in guest mode" });
  await page.pass(10_500);
  assert.doesNotMatch(found(), /Reminder/);
  assert.match(found(), /Bins/);
  assert.match(page.text("find-status"), /hidden while the hub's in guest mode/);
});

test("what he was thinking out loud goes from the sheet with the cards, and comes back with them", async () => {
  const thought = { id: "00000000000000a1", startedAt: "2026-12-18T09:00:00.000Z", until: "2026-12-18T10:00:00.000Z", seconds: 60, live: false, next: 2, waiting: 0, pieces: [], version: 1, sorted: { question: null, headlines: "Paint the shed blue" } };
  const look = { thinks: true, canSend: true, shut: null, held: true, thought, sorting: false };
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/talk/status": { jarvis: true, thinks: true, thinking: true }, "/api/talk/think": look } });
  assert.equal(page.text("think-words"), "Paint the shed blue");
  const give = holding(page, "/api/talk/think");
  page.replies["/api/mode"] = mode("guest");
  page.forget();
  await page.click("mode-pill");
  await page.click(page.byId("mode-buttons").children[1]);
  assert.deepEqual([page.text("think-words"), page.asked("/api/talk/think")], ["", 1], "before the hub has answered");
  await give(0, { ...look, shut: "guest", thought: null });
  assert.match(page.text("think-line"), /guest mode/);
  page.replies["/api/talk/think"] = look;
  page.replies["/api/mode"] = mode("home");
  await page.click("mode-pill");
  await page.click(page.byId("mode-buttons").children[0]);
  assert.equal(page.text("think-words"), "Paint the shed blue");
});

test("coming out of guest mode brings everything back at once", async () => {
  const good = pageReplies();
  const page = await openPage({ features: featuresOf("all"), replies: { ...good, ...guestReplies() } });
  assert.equal(tile(page, "inbox"), hiddenWords);
  page.forget();
  Object.assign(page.replies, good);
  await page.click("mode-pill");
  await page.click(page.byId("mode-buttons").children[0]);
  assert.deepEqual([page.asked("/api/inbox"), page.asked("/api/deliveries"), page.asked("/api/bins")], [1, 1, 1]);
  assert.deepEqual([tile(page, "inbox") === hiddenWords, /today|way/.test(tile(page, "deliveries")), hushed(page)], [false, true, []]);
  page.forget();
  await page.click("mode-pill");
  page.replies["/api/mode"] = mode("gaming");
  await page.click(page.byId("mode-buttons").children[3]);
  assert.equal(page.asked("/api/inbox"), 0, "a change between two other modes reads nothing again");
});

test("an answer the hub sent before guests came never shows after them, however late it lands", async () => {
  const good = pageReplies();
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("deliveries");
  const give = holding(page, "/api/deliveries");
  await page.pass(130_000, 10_000);
  page.replies["/api/mode"] = mode("guest");
  await page.pass(10_000, 1_000);
  assert.equal(hushed(page).includes("deliveries-card"), true);
  const guest = guestReplies()["/api/deliveries"];
  await give(1, guest);
  assert.deepEqual([hushed(page).includes("deliveries-card"), page.text("deliveries-summary")], [false, "Hidden while guests are here."]);
  await give(0, good["/api/deliveries"]);
  assert.equal(hushed(page).includes("deliveries-card"), true, "the late one is hidden as it lands");
  await give(2, guest);
  assert.deepEqual([hushed(page).includes("deliveries-card"), page.byId("deliveries-list").children.length], [false, 0], "and asked for again");
});

test("with two reads of one card on their way, it's shown only once the later one has landed", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("workshop/log");
  const list = page.byId("worklog-rows").children.length;
  assert.ok(list > 0);
  const give = holding(page, "/api/workshop-log/all");
  await page.pass(61_000, 30_000);
  page.replies["/api/mode"] = mode("guest");
  await page.pass(10_000, 1_000);
  const asked = page.asked("/api/workshop-log/all");
  const refused = guestReplies()["/api/workshop-log/all"];
  await give(0, pageReplies()["/api/workshop-log/all"]);
  assert.equal(page.asked("/api/workshop-log/all"), asked + 1, "the late one is asked for again");
  await give(1, refused);
  assert.deepEqual([hushed(page).includes("worklog-card"), page.byId("worklog-rows").children.length], [true, list], "what was there before guests came is still behind it");
  await give(2, refused);
  assert.deepEqual([hushed(page).includes("worklog-card"), page.byId("worklog-rows").children.length], [false, 0]);
});

test("an inbox item or a project that's open shuts as guests come, and a half-typed next step is kept", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("jarvis/inbox");
  await page.click(page.byId("inbox-list").querySelector("button"));
  assert.equal(page.byId("read-sheet").open, true);
  Object.assign(page.replies, guestReplies());
  await page.pass(10_000, 1_000);
  assert.equal(page.byId("read-sheet").open, false);
  Object.assign(page.replies, pageReplies());
  await page.pass(10_000, 1_000);
  await page.open("projects/list");
  await page.click(page.byId("projects-list").children[0]);
  page.byId("project-next-text").value = "Order the";
  page.replies["/api/mode"] = mode("guest");
  await page.pass(10_000, 1_000);
  assert.equal(page.shown("project-page"), false);
  page.replies["/api/mode"] = mode("normal");
  await page.pass(10_000, 1_000);
  await page.click(page.byId("projects-list").children[0]);
  assert.equal(page.byId("project-next-text").value, "Order the");
});

test("the sheet that sets when a routine starts itself shuts as guests come, since it names the routine", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("jarvis/routines");
  await page.click(page.byId("routines-list").querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === "Set a time" || one.textContent === "Change the time"));
  assert.equal(page.byId("routines-sheet").open, true);
  page.replies["/api/mode"] = mode("guest");
  await page.pass(10_000, 1_000);
  assert.equal(page.byId("routines-sheet").open, false);
});

test("guest mode first learnt of after the mode couldn't be read hides what was read meanwhile", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/mode": offline } });
  assert.notEqual(tile(page, "inbox"), hiddenWords);
  page.replies["/api/mode"] = mode("guest");
  const give = holding(page, "/api/inbox");
  await page.pass(10_000, 1_000);
  assert.equal(tile(page, "inbox"), "Loading...");
  await give(0, guestReplies()["/api/inbox"]);
  assert.equal(tile(page, "inbox"), hiddenWords);
  const opened = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), ...guestReplies() } });
  assert.deepEqual([opened.asked("/api/inbox"), hushed(opened)], [1, []], "opened with guests already here, each thing's read once");
});

test("the mode the phone set isn't undone by an answer asked for while it was being set, and the six choices stay put between checks", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.click("mode-pill");
  const choice = page.byId("mode-buttons").children[1];
  await page.pass(20_000, 1_000);
  assert.equal(page.byId("mode-buttons").children[1], choice, "a check that finds the same mode doesn't take a button from under a finger");
  const set = holding(page, "POST /api/mode");
  const read = holding(page, "GET /api/mode");
  choice.click();
  await page.pass(10_000, 1_000);
  await set(0, mode("guest"));
  assert.equal(page.text("mode-pill"), "Guest");
  await read(0, mode("normal"));
  assert.equal(page.text("mode-pill"), "Guest");
});

test("a hidden card shows only its name, why, and Try again", () => {
  const rule = /\.tab \.hushed > :not\(h2, dialog, \.try-again\) \{\s*display: none;\s*\}/;
  assert.match(style, rule);
  assert.match(style, /\.hushed::after \{\s*content: "Hidden while guests are here\.";/);
});

test("a sheet over a private card shuts as guests come: an entry of the log, a model, a past print and a spool, and what he was logging is still typed in", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  const arrive = async (/** @type {string} */ to) => {
    page.replies["/api/mode"] = mode(to);
    await page.pass(11_000, 1_000);
  };
  for (const [where, open, sheet] of /** @type {const} */ ([["workshop/log", "#worklog-rows button", "worklog-sheet"], ["workshop/models", "#modellib-rows button", "modellib-sheet"], ["workshop/print", "#printer-past button", "printer-past-sheet"], ["workshop/log", "#notebook-new", "notebook-sheet"]])) {
    await page.open(where);
    await page.click(page.page.querySelector(open));
    await page.settle();
    assert.equal(page.byId(sheet).open, true, sheet);
    if (sheet === "notebook-sheet") page.byId("notebook-title").value = "Half typed";
    await arrive("guest");
    assert.equal(page.byId(sheet).open, false, sheet);
    await arrive("normal");
  }
  assert.equal(page.byId("notebook-title").value, "Half typed");
  await page.open("workshop/log");
  await page.click(page.page.querySelector("#worklog-rows button"));
  page.replies["/api/workshop-log/all"] = { ...pageReplies()["/api/workshop-log/all"], ...guestReplies()["/api/workshop-log/all"] };
  await page.pass(6 * 60_000, 30_000);
  assert.equal(page.byId("worklog-sheet").open, false, "the hub's own guest answer is enough");
});
