// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { diaryOf, inLeads, lampOf, lifted, skyOf } from "./app-home.js";
import { lookHome, lookPlaces } from "./app-look-replies.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { tiles } from "./sections.js";

/** @typedef {Awaited<ReturnType<typeof openPage>>} Page */

const now = Date.parse("2026-12-14T08:05:00Z");
const looks = () => ({ ...pageReplies(), "/api/wall/look/places": lookPlaces, "/api/wall/look/home": lookHome });
const open = (replies = looks()) => openPage({ features: featuresOf("all"), replies });
const said = (/** @type {Page} */ page, /** @type {string} */ tile) => ["name", "line"].map((part) => page.page.querySelector(`.now-${tile} .pic-${part}`)?.textContent);
const needs = (/** @type {any} */ list) => list.children.map((/** @type {any} */ one) => [one.querySelector(".need-name").textContent, one.querySelector(".need-act")?.textContent ?? ""]);

test("today's list has each thing with its time and place, and says which are over", () => {
  const event = { account: "a", kind: "event", tentative: false, location: null, allDay: false };
  const reply = /** @type {any} */ ({ today: "2026-12-14", source: { state: "ok", why: null }, accounts: [], days: [{ date: "2026-12-14", more: 1, events: [
    { ...event, title: "Early one", start: "2026-12-14T07:00:00Z", end: "2026-12-14T07:30:00Z" },
    { ...event, title: "Review", start: "2026-12-14T14:00:00Z", end: "2026-12-14T15:00:00Z", location: "Room 4" },
    { ...event, title: null, allDay: true, start: "2026-12-14", end: "2026-12-15" },
  ] }] });
  assert.deepEqual(diaryOf(reply, now), { rows: [{ time: "07:00", name: "Early one", more: "until 07:30", past: true }, { time: "14:00", name: "Review", more: "Room 4", past: false }, { time: "All day", name: "(No title)", more: "", past: false }], line: "4 things on", trouble: "" });
  assert.equal(diaryOf({ ...reply, days: [] }, now).line, "Nothing on");
});

test("the weather's tile says how warm it is and when the rain starts or stops, from now on", () => {
  const hour = (/** @type {number} */ at, /** @type {number} */ rainChance) => ({ at: new Date(Date.parse("2026-12-14T08:00:00Z") + at * 3_600_000).toISOString(), temp: 5, rainChance });
  const sky = (/** @type {string} */ name, /** @type {any[]} */ hours, day = true) => skyOf({ forecast: { now: { temp: 7.4, sky: name, day }, hours } }, now);
  assert.deepEqual(sky("drizzle", [hour(-1, 0), hour(0, 80), hour(1, 70), hour(2, 5)]), { name: "7\u00b0", line: "Rain till 10:00", art: "rain" });
  assert.deepEqual(sky("clear", [hour(0, 0), hour(3, 90)]), { name: "7\u00b0", line: "Rain at 11:00", art: "sun" });
  assert.deepEqual(sky("clear", [hour(0, 0)], false), { name: "7\u00b0", line: "Staying dry", art: "cloud" });
  assert.equal(sky("snow", [hour(0, 90)])?.line, "Snow for hours yet");
  for (const none of [null, undefined, {}, { forecast: null }, { forecast: { hours: [] } }]) assert.equal(skyOf(none, now), null);
});

test("the lamp's tile is for a lamp before the big light", () => {
  const light = { id: "big", role: "ceiling" };
  assert.equal(lampOf({ lights: [light, { id: "desk", role: "lamp" }] })?.id, "desk");
  assert.equal(lampOf({ lights: [light] })?.id, "big");
  assert.equal(lampOf(null), null);
});

test("what needs him is one slim row that opens in place, with bins and parcels in it and not on Home twice", async () => {
  const page = await open();
  assert.deepEqual([page.shown("for-you"), page.text("for-you-count"), page.text("for-you-said"), page.shown("for-you-list")], [true, "2", "for you: Jellyfin's stopped, Bins go out tonight", false]);
  for (const gone of [...lifted, ...inLeads]) assert.equal(page.page.querySelector(`#home-tiles [data-tile="${gone}"]`), null, gone);
  assert.equal(page.byId("home-tiles").children.length, tiles.length - lifted.length - inLeads.length);
  await page.click("for-you");
  assert.deepEqual([page.shown("for-you-list"), page.byId("for-you").getAttribute("aria-expanded"), needs(page.byId("for-you-list"))], [true, "true", [["Jellyfin's stopped", "See why"], ["Bins go out tonight", "The bins"]]]);
  page.forget();
  await page.click(page.byId("for-you-list").querySelectorAll(".need-act")[1]);
  assert.equal(page.shown("page-bins"), true);
  assert.deepEqual(page.asks.filter((one) => one.method !== "GET" && one.path !== "/api/opens"), [], "a row opens a page and does nothing itself");
});

test("the inbox has the same rows, then what's only good to know, and the bar counts what needs him", async () => {
  const page = await open();
  assert.deepEqual([page.shown("bar-count"), page.text("bar-count"), page.byId("bar-inbox").getAttribute("aria-label")], [true, "2", "Inbox, 2 for you"]);
  await page.click("bar-inbox");
  assert.deepEqual([page.view.location.hash, page.byId("bar-inbox").getAttribute("aria-current")], ["#jarvis/inbox", "page"]);
  assert.deepEqual([needs(page.byId("needs-list")).length, needs(page.byId("known-list"))], [2, [["The lab open day", "Countdowns"]]]);
  await page.back();
  assert.equal(page.shown("page-home"), true);
});

test("with nothing needing him the row says so and opens the inbox, and where the wall can't be read there's no row and the old tiles stay", async () => {
  const clear = await open({ ...looks(), "/api/wall/look/home": { ...lookHome, notes: [] } });
  assert.deepEqual([clear.text("for-you-said"), clear.shown("bar-count")], ["Nothing needs you", false]);
  await clear.click("for-you");
  assert.equal(clear.view.location.hash, "#jarvis/inbox");
  const none = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  assert.equal(none.shown("for-you"), false);
  for (const tile of inLeads) assert.notEqual(none.page.querySelector(`#home-tiles [data-tile="${tile}"]`), null, tile);
});

test("guests arriving, and a lockdown, take all of it off Home, the inbox and the bar at once", async () => {
  for (const how of ["guest", "locked"]) {
    const page = await open();
    await page.click("for-you");
    if (how === "guest") page.replies["/api/mode"] = { .../** @type {any} */ (page.replies["/api/mode"]), mode: "guest" };
    else page.replies["/api/lockdown"] = { .../** @type {any} */ (page.replies["/api/lockdown"]), locked: true };
    page.replies["/api/wall/look/home"] = page.replies["/api/wall/look/places"] = () => replied(423, { error: "locked" });
    await page.pass(31_000, 1_000);
    assert.deepEqual([page.shown("for-you"), page.shown("for-you-list"), page.shown("bar-count")], [false, false, false], how);
    for (const list of ["for-you-list", "needs-list", "known-list"]) assert.equal(page.byId(list).children.length, 0, `${how} ${list}`);
    assert.doesNotMatch(page.byId("dashboard").textContent, /Jellyfin's stopped|lab open day/, how);
  }
});

test("once guests have gone, the inbox says nothing about messages until it has read them again", async () => {
  const page = await open();
  await page.click("bar-inbox");
  const mode = /** @type {any} */ (page.replies["/api/mode"]);
  page.replies["/api/mode"] = { ...mode, mode: "guest" };
  await page.pass(31_000, 1_000);
  page.replies["/api/mode"] = mode;
  page.replies["/api/inbox"] = offline;
  page.replies["/api/wall/look/home"] = { ...lookHome, notes: [] };
  await page.pass(31_000, 1_000);
  await page.click("bar-inbox");
  await page.settle();
  assert.equal(page.page.querySelector('[data-top="jarvis"] .top-big')?.textContent, "All clear");
  assert.equal(page.page.querySelector('[data-top="jarvis"] .top-sub')?.textContent, "");
});

test("the lamp turns off with one press, sent once however often it's pressed, and goes back if it couldn't", async () => {
  const lights = structuredClone(/** @type {any} */ (pageReplies()["/api/lights"]));
  const desk = lampOf(lights);
  Object.assign(/** @type {any} */ (desk), { answering: true, on: true, brightness: 40 });
  const page = await open({ ...looks(), "/api/lights": lights });
  const lamp = /** @type {any} */ (page.page.querySelector(".now-lamp"));
  assert.equal(lamp.getAttribute("aria-pressed"), String(desk?.on));
  /** @type {(value: unknown) => void} */
  let answer = () => {};
  page.replies["POST /api/lights/set"] = () => new Promise((done) => (answer = done));
  page.forget();
  lamp.click();
  lamp.click();
  await page.settle();
  assert.equal(lamp.getAttribute("aria-pressed"), String(!desk?.on), "it shows at once");
  assert.deepEqual(page.asks.filter((one) => one.method === "POST" && one.path === "/api/lights/set").map((one) => (typeof one.body === "string" ? JSON.parse(one.body) : one.body)), [{ target: desk?.id, on: !desk?.on }]);
  answer(replied(500, { error: "no" }));
  await page.settle();
  await page.settle();
  assert.equal(lamp.getAttribute("aria-pressed"), String(desk?.on));
  assert.match(page.byId("home-status").textContent, /Couldn't set it: no/);
});

test("what's playing has its own play button beside the tile that opens it, and goes when nothing is", async () => {
  const page = await open();
  assert.deepEqual(said(page, "tune"), ["A song title", "An artist"]);
  const play = /** @type {any} */ (page.page.querySelector(".now-play"));
  assert.equal(play.getAttribute("aria-label"), "Pause");
  page.replies["POST /api/spotify/pause"] = {};
  page.replies["/api/spotify/playing"] = { .../** @type {any} */ (pageReplies()["/api/spotify/playing"]), playing: false, progressMs: 1000 };
  await page.click(play);
  await page.pass(1_000);
  assert.equal(page.asked("/api/spotify/pause", "POST"), 1);
  assert.deepEqual([said(page, "tune")[1], play.getAttribute("aria-label")], ["Paused", "Play"]);
  page.replies["/api/spotify/playing"] = { playing: false, item: null, device: null };
  await page.pass(31_000);
  assert.equal(page.page.querySelector(".now-song")?.hidden, true);
});

test("the print's tile is there only while the wall has a print to say something about", async () => {
  const page = await open();
  assert.equal(page.page.querySelector(".now-job")?.hidden, true);
  const print = { id: "print", name: "Print", body: { state: "ok", tone: "next", rows: [], draw: {}, kick: "Twisted lampshade", big: "64%", sub: "Done at 10:10." } };
  const on = await open({ ...looks(), "/api/wall/look/home": { ...lookHome, home: { ...lookHome.home, tabs: [print] } } });
  assert.deepEqual([on.page.querySelector(".now-job")?.hidden, said(on, "job")], [false, ["64%", "Done at 10:10."]]);
});
