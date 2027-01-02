// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { asideWords } from "./load-line.js";
import { featuresOf, fixture, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { pages } from "./sections.js";

const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");

/** @type {Record<string, string[]>} */
const routes = {
  "train-card": ["/api/office-days", "/api/trains", "/api/trains/leave"],
  "board-card": ["/api/stations"],
  "lpl-card": ["/api/leave-plan"],
  "commute-card": ["/api/commute"],
  "reminders-card": ["/api/reminders"],
  "countdowns-card": ["/api/countdowns"],
  "lists-section": ["/api/lists"],
  "watchers": ["/api/watchers"],
  "calendar-card": ["/api/calendar"],
  "mail-card": ["/api/mail"],
  "here-card": ["/api/forecast/here"],
  "bins-card": ["/api/bins"],
  "deliveries-card": ["/api/deliveries"],
  "inbox-card": ["/api/inbox"],
  "shared-card": ["/api/shared"],
  "phrases-card": ["/api/phrases"],
  "routines-card": ["/api/routines"],
  "changes-card": ["/api/changes"],
  "cantdo-card": ["/api/cant-do"],
  "patches-card": ["/api/roadmap/apply", "/api/roadmap/waiting"],
  "faults-card": ["/api/faults"],
  "canvas-card": ["/api/canvas", "/api/canvas/pages"],
  "daymap-card": ["/api/daymap"],
  "today-card": ["/api/events/today"],
  "playtime-card": ["/api/playtime"],
  "wrapped-card": ["/api/wrapped"],
  "deals-hunt": ["/api/deals/matches", "/api/deals/scan", "/api/deals/searches", "/api/deals/status"],
  "deals-ideas": ["/api/deals/ideas"],
  "deals": ["/api/deals/matches", "/api/deals/searches", "/api/deals/status"],
  "deals-types": ["/api/deals/matches", "/api/deals/searches", "/api/deals/status"],
  "deals-watching": ["/api/deals/matches", "/api/deals/searches", "/api/deals/status"],
  "deals-worth": ["/api/deals/page"],
  "projects-card": ["/api/projects"],
  "deckbuilder-card": ["/api/deckbuilder"],
  "catch-up": ["/api/catch-up"],
  "parts-card": ["/api/parts"],
  "lights-card": ["/api/lights"],
  "wake-card": ["/api/wake-light"],
  "scenes-card": ["/api/scenes"],
  "door-card": ["/api/door"],
  "sensors-card": ["/api/sensors"],
  "guide-card": ["/api/guides"],
  "gadgets-card": ["/api/controls/order", "/api/gadgets", "/api/gadgets/bluetooth", "/api/gadgets/moves", "/api/gadgets/pico", "/api/sensors"],
  "doctor-card": ["/api/system/doctor"],
  "explain-card": ["/api/explain/latest"],
  "alerts-card": ["/api/system/alerts"],
  "status-card": ["/api/system/status"],
  "backup-card": ["/api/system/backup"],
  "wifi-card": ["/api/system/wifi-reconnects"],
  "speed-card": ["/api/diagnostics/speed"],
  "home-devices": ["/api/devices"],
  "home-explorer": ["/api/explorer"],
  "house-map": ["/api/house-map"],
  "lockdown-card": ["/api/lockdown"],
  "devices": ["/api/auth/sessions"],
  "expiry": ["/api/expiry"],
  "privacy": ["/api/privacy"],
  "uses-card": ["/api/opens"],
  "printlist-card": ["/api/print-list"],
  "printer-card": ["/api/printer", "/api/printer/files", "/api/printer/prints", "/api/printer/watch"],
  "models-card": ["/api/models"],
  "modellib-card": ["/api/model-library"],
  "upkeep-card": ["/api/printer/upkeep"],
  "filament-card": ["/api/filament"],
  "worklog-card": ["/api/workshop-log/all"],
  "make-card": ["/api/projects/making"],
  "studios-card": ["/api/projects/last"],
  "making-card": ["/api/projects/making"],
  "image-updates": ["/api/image-updates"],
  "lib-card": ["/api/library", "/api/library/youtube"],
  "library-card": ["/api/media/library"],
  "spotify-card": ["/api/spotify/playing", "/api/spotify/status"],
  "downloads-card": ["/api/media/downloads"],
  "tvs-card": ["/api/projector/tvs"],
  "projector-card": ["/api/projector"],
  "cast-card": ["/api/explorer"],
  "pair-screen": ["/api/wall/pair/open"],
};
const without = {
  "ring": "each of its four has its own card on Health",
  "morning-card": "it isn't there unless the morning's running",
  "mode": "its button is in the mode's sheet",
  "trackpad-card": "it reads nothing",
  "txc-card": "it asks only what he types",
  "jny-card": "it asks only what he types",
  "tsh-card": "it asks only when he taps",
  "room-twin-card": "it's a link",
  "needs-card": "the app asks for what needs him every 25 seconds by itself, whatever page he's on",
  "wand-card": "it asks every second or two by itself",
  "nunchuk-card": "it asks every second or two by itself",
  "health-card": "it's drawn from Health's cards",
  "switches-card": "the page asks for the switches again by itself",
};
const background = ["/api/talk/status", "/api/talk/answers", "/api/wand/state", "/api/wall/pages"];

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @param {string} id
 * @returns {any}
 */
function button(page, id) {
  return page.byId(id).querySelector(".try-again");
}

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @returns {string[]}
 */
function asked(page) {
  return page.asks.map((one) => one.path.split("?")[0]).filter((path) => !background.includes(path)).sort();
}

test("every card on the map either has a Try again when it can't be read, or a reason here for having none", () => {
  const cards = pages.flatMap((page) => page.views.flatMap((view) => view.cards));
  assert.deepEqual([...Object.keys(routes), ...Object.keys(without)].sort(), [...cards].sort());
});

for (const [how, fails] of /** @type {[string, () => unknown][]} */ ([["the hub answers 500", () => replied(500, { error: "starting" })], ["the hub can't be reached", () => offline]])) {
  test(`when ${how}, each card shows Try again, which asks that card's routes once and goes once it's read`, async () => {
    const good = { ...pageReplies(), "/api/wall/pair/open": { open: false, seconds: 0, refused: 0 } };
    const failing = new Set(Object.values(routes).flat());
    const answer = (/** @type {string} */ path) => (/** @type {any} */ one) => (failing.has(path) ? fails() : typeof good[path] === "function" ? good[path](one) : good[path]);
    const page = await openPage({ features: { ...featuresOf("all"), projects: false, emailReader: false }, replies: { ...good, ...Object.fromEntries([...failing].map((path) => [path, answer(path)])) } });
    let tried = 0;
    for (const one of pages) {
      for (const view of one.views) {
        for (const card of view.cards) {
          if (!(card in routes) || card === "projects-card") continue;
          await page.pass(6 * 60_000, 60_000);
          await page.open(one.views.length < 2 ? one.id : `${one.id}/${view.id}`);
          await page.settle();
          const again = button(page, card);
          assert.ok(again !== null && page.shown(again), `${card} has no Try again`);
          assert.equal(again.disabled, false, card);
          assert.ok(page.byId(card).classList.contains("unread"));
          page.forget();
          again.click();
          again.click();
          assert.equal(again.disabled, true, `${card}: it waits for its answer`);
          await page.settle();
          assert.deepEqual(asked(page).filter((path) => !(card === "train-card" && path !== "/api/office-days")), card === "train-card" ? ["/api/office-days"] : routes[card], `${card} asks its own routes, once`);
          assert.equal(button(page, card)?.disabled, false, `${card} can be tried again`);
          for (const path of routes[card]) failing.delete(path);
          page.forget();
          button(page, card)?.click();
          await page.settle();
          assert.deepEqual(asked(page), card === "board-card" ? [...routes[card], "/api/stations/board"] : routes[card], card);
          assert.equal(button(page, card), null, `${card} is read, so the button goes`);
          assert.equal(page.byId(card).classList.contains("unread"), false, card);
          for (const path of routes[card]) failing.add(path);
          tried += 1;
        }
      }
    }
    assert.equal(tried, Object.keys(routes).length - 1);
  });
}

test("a card that reads has no Try again, nor has one that's off at the hub, and a refresh that works takes the button away by itself", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.tour(() => assert.deepEqual(page.page.querySelectorAll(".try-again").map((one) => one.parentElement?.id), []));
  const off = await openPage({ features: { calendar: true, mail: true }, replies: { ...pageReplies(), "/api/calendar": () => replied(404, { error: "switched off" }), "/api/mail": offline } });
  await off.open("calendar/email");
  assert.equal(button(off, "calendar-card"), null);
  assert.ok(button(off, "mail-card") !== null);
  off.replies["/api/mail"] = pageReplies()["/api/mail"];
  await off.pass(31_000);
  assert.equal(button(off, "mail-card"), null);
});

test("the projects, which are only there once they've been read, have it when a later read fails", async () => {
  const page = await openPage({ features: { projects: true }, replies: pageReplies() });
  await page.open("projects/list");
  page.replies["/api/projects"] = offline;
  await page.pass(6 * 60_000, 60_000);
  page.forget();
  page.replies["/api/projects"] = pageReplies()["/api/projects"];
  await page.click(button(page, "projects-card"));
  assert.deepEqual([asked(page), button(page, "projects-card")], [routes["projects-card"], null]);
});

test("guest mode is as it was: what's hidden there says so, with no Try again", async () => {
  const good = pageReplies();
  const guest = { ...good, "/api/inbox": { ...good["/api/inbox"], items: [], guest: true }, "/api/deliveries": { ...good["/api/deliveries"], guest: true, count: 0, todayCount: 0, deliveries: [] }, "/api/bins": { at: "2026-12-14T08:05:00.000Z", guest: true, next: [], tomorrow: null, note: null, credit: "Bin days" }, "/api/privacy": () => replied(409, { error: "Not in guest mode" }) };
  const page = await openPage({ features: featuresOf("all"), replies: guest });
  for (const [where, card] of [["jarvis/inbox", "inbox-card"], ["deliveries", "deliveries-card"], ["bins", "bins-card"], ["privacy", "privacy"]]) {
    await page.open(where);
    assert.equal(button(page, card), null, card);
  }
  assert.equal(page.byId("privacy").querySelector(".privacy-summary").textContent, "Hidden in guest mode.");
});

test("a station's board that couldn't be read is asked for again by the same button, and a station National Rail doesn't know isn't", async () => {
  const board = fixture("board-card", "fixture");
  const page = await openPage({ features: { stationBoards: true }, replies: { ...pageReplies(), "/api/stations/board": () => replied(502, { error: "National Rail didn't answer" }) } });
  await page.open("travel");
  await page.click("board-names");
  await page.click(page.byId("pick-options").children[0]);
  assert.equal(page.text("board-status"), "National Rail didn't answer");
  assert.ok(button(page, "board-card") !== null);
  page.replies["/api/stations/board"] = board;
  await page.pass(6_000);
  page.forget();
  await page.click(button(page, "board-card"));
  assert.deepEqual(page.asks.map((one) => one.path).filter((path) => path.startsWith("/api/stations")), ["/api/stations", "/api/stations/board?station=home"]);
  assert.deepEqual([page.shown("board-shown"), button(page, "board-card")], [true, null]);
  page.replies["/api/stations/board"] = () => replied(400, { error: "No station by that name" });
  await page.click("board-names");
  await page.click(page.byId("pick-options").children[1]);
  assert.deepEqual([page.text("board-status"), button(page, "board-card")], ["No station by that name", null]);
});

test("the mode's Try again is in its sheet, and on Home a tile that couldn't be read opens its page, which asks at once", async () => {
  const page = await openPage({ features: { modes: true, bins: true }, replies: { ...pageReplies(), "/api/mode": offline, "/api/bins": offline } });
  assert.equal(page.byId("page-home").querySelector(".try-again"), null);
  await page.click("mode-pill");
  page.replies["/api/mode"] = pageReplies()["/api/mode"];
  await page.click(button(page, "mode-sheet"));
  assert.deepEqual([page.byId("mode-buttons").children.length, button(page, "mode-sheet")], [6, null]);
  await page.back();
  page.forget();
  page.replies["/api/bins"] = pageReplies()["/api/bins"];
  await page.click(page.page.querySelector('[data-tile="bins"]'));
  assert.equal(page.asked("/api/bins"), 1);
  assert.equal(button(page, "bins-card"), null);
});

test("there's one Try again for every card, at least 44px tall, and it waits while a refresh of its own card is already asking", async () => {
  assert.equal([...app.matchAll(/offerAgain\(/g)].length, 1);
  assert.ok(Number(/\n\.try-again \{[^}]*min-height: (\d+)px;/.exec(style)?.[1]) >= 44);
  /** @type {((reply: unknown) => void) | null} */
  let give = null;
  const page = await openPage({ features: { bins: true }, replies: { ...pageReplies(), "/api/bins": offline } });
  await page.open("bins");
  assert.equal(button(page, "bins-card").disabled, false);
  page.replies["/api/bins"] = () => new Promise((done) => (give = done));
  await page.pass(31_000);
  assert.equal(button(page, "bins-card").disabled, true);
  page.forget();
  await page.click(button(page, "bins-card"));
  assert.equal(page.asked("/api/bins"), 0);
  /** @type {(reply: unknown) => void} */ (/** @type {unknown} */ (give))(pageReplies()["/api/bins"]);
  await page.settle();
  assert.equal(button(page, "bins-card"), null);
});

test("a file of his that was damaged and put to one side is said on its own page, with the day and where it's kept, and nothing's said once there's no such file", async () => {
  const aside = "2026-12-14T00:30:00.000Z";
  const said = (/** @type {string} */ what, /** @type {string} */ file) => new RegExp(`^(.* )?The hub's file of ${what} was found damaged on Monday 14 December, so .* The damaged file is kept on the server as api/data/${file}\\.bad\\.`);
  const good = pageReplies();
  for (const [hash, path, line, what, file] of /** @type {const} */ ([
    ["#lists/reminders", "/api/reminders", "reminders-status", "your reminders", "reminders.json"],
    ["#house/devices", "/api/devices", "home-devices-summary", "your devices' names", "devices/names.json"],
    ["#room/build", "/api/guides", "guide-state", "how far you'd got in each build", "bench-builds.json"],
  ])) {
    const reply = /** @type {any} */ (good[path]);
    const hurt = await openPage({ features: featuresOf("all"), replies: { ...good, [path]: { ...reply, open: null, aside } }, hash });
    assert.match(hurt.text(line), said(what, file), hash);
    const fine = await openPage({ features: featuresOf("all"), replies: { ...good, [path]: { ...reply, open: null } }, hash });
    assert.doesNotMatch(fine.text(line), /damaged/, hash);
  }
  for (const none of [null, {}, { aside: null }, { aside: "soon" }, "x"]) assert.equal(asideWords(none, "your things", "things.json", "they're gone"), "");
  assert.match(readFileSync(new URL("./page-review.js", import.meta.url), "utf8"), /message\.textContent = asideWords\(reply, "your page review", "page-review\.json", /);
});

test("a file the hub leaves alone because it's damaged is said to be, never shown as having nothing in it", async () => {
  const good = pageReplies();
  const damaged = (/** @type {string} */ path, /** @type {object} */ rest) => ({ ...good, [path]: { .../** @type {any} */ (good[path]), ...rest, damaged: true } });
  const gadgets = await openPage({ features: featuresOf("all"), replies: damaged("/api/gadgets", { gadgets: [], asking: null }), hash: "#gadgets" });
  assert.match(gadgets.text("gadgets-load"), /^The hub's file of your gadgets is damaged.*api\/data\/gadgets\.json/);
  assert.deepEqual([gadgets.shown("gadgets-empty"), gadgets.shown("gadgets-add")], [false, false]);
  const boards = await openPage({ features: featuresOf("all"), replies: damaged("/api/sensors", { boards: [] }), hash: "#room/sensors" });
  assert.match(boards.text("sensors-load"), /^The hub's file of your sensor boards is damaged.*api\/data\/sensor-boards\.json/);
  assert.equal(boards.shown("sensors-empty"), false);
  const commute = await openPage({ features: featuresOf("all"), replies: damaged("/api/commute", { journeys: [] }), hash: "#travel/stats" });
  assert.match(commute.text("commute-list"), /^The hub's file of your journeys is damaged.*api\/data\/commute\.json/);
  const menu = await openPage({ features: featuresOf("all"), replies: damaged("/api/controls/order", {}), hash: "#gadgets" });
  assert.match(menu.text("gadgets-menu-status"), /can't be read, because its file is damaged, so this is the usual one/);
});
