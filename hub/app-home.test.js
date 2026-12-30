// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { diaryOf, flatOnes, inLeads, lampOf, lifted, skyOf, todayOf } from "./app-home.js";
import { lookHome, lookPlaces } from "./app-look-replies.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied, silent } from "./page-rig.js";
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

test("Today's tile has the next to start and how many more, then what's on, and is only quiet when nothing's left and all of it could be read", () => {
  const event = { account: "a", kind: "event", tentative: false, location: null, allDay: false };
  const at = (/** @type {string} */ title, /** @type {string} */ from, /** @type {string} */ to) => ({ ...event, title, start: `2026-12-14T${from}:00Z`, end: `2026-12-14T${to}:00Z` });
  const all = { ...event, title: "Holiday", allDay: true, start: "2026-12-14", end: "2026-12-15" };
  const seen = (/** @type {any[]} */ events, more = 0, why = /** @type {string | null} */ (null)) => /** @type {any} */ ({ read: { today: "2026-12-14", source: { state: "ok", why }, accounts: [], days: [{ date: "2026-12-14", more, events }] } });
  const said = (/** @type {any} */ given) => {
    const { name, line, more, waiting, quiet } = todayOf(given, now);
    return [name, line, more, waiting, quiet?.chip ?? null];
  };
  const on = at("Early shift", "07:00", "09:00");
  const over = at("Early one", "06:00", "07:00");
  assert.deepEqual(said(seen([all, over, on, at("Review", "14:00", "15:00"), at("Tea", "17:00", "18:00")], 1)), ["14:00", "Review", "+4 more", false, null]);
  assert.deepEqual(said(seen([all, on])), ["Now", "Early shift", "+1 more", false, null]);
  assert.deepEqual(said(seen([all])), ["Today", "Holiday", "", false, null]);
  assert.deepEqual(said(seen([])), ["Today", "Nothing on", "", false, "No plans"]);
  assert.deepEqual(said(seen([over])), ["Today", "All done", "", false, "Plans done"]);
  assert.deepEqual(said(seen([over], 2)), ["Today", "3 things on", "", false, null], "there are some it can't list");
  assert.deepEqual(said(seen([], 0, "signed out")), ["Today", "Signed out", "", false, null]);
  const failing = (/** @type {any[]} */ events, /** @type {any} */ source = { state: "ok", why: null }, accounts = [{ id: "a", label: "Home", state: "ok", why: null }, { id: "b", label: "Work", state: "failed", why: "Google said no" }]) => ({ read: { ...seen(events).read, source, accounts } });
  const tea = at("Tea", "17:00", "18:00");
  assert.deepEqual([said(failing([over, tea])), todayOf(failing([over, tea]), now).trouble], [["17:00", "Tea", "", false, null], "Couldn't read Work"], "one account failing doesn't take today away");
  assert.equal(todayOf(failing([tea], { state: "failed", why: "Google said no" }), now).trouble, "Couldn't read every calendar");
  assert.equal(todayOf(failing([tea], undefined, [{ id: "a", label: /** @type {any} */ (null), state: "failed", why: "Google said no" }]), now).trouble, "Couldn't read every calendar");
  for (const events of [[], [over]]) assert.deepEqual([said(failing(events)), todayOf(failing(events), now).trouble], [["Today", "Google said no", "", false, null], ""], "never quiet while there's trouble");
  assert.equal(todayOf(seen([tea]), now).trouble, "");
  assert.deepEqual([said(null), said(undefined)], [["Today", "Couldn't read the hub", "", false, null], ["Today", "Loading...", "", true, null]]);
});

test("with one calendar unread, Home keeps today's next thing with what's wrong under it, and says all of what's wrong when there's nothing next", async () => {
  const reply = /** @type {any} */ (pageReplies()["/api/calendar"]);
  const why = "That Google account isn't signed in: open google.html on the hub and sign in";
  const accounts = [reply.accounts[0], { ...reply.accounts[1], state: "failed", why }];
  const page = await open({ ...looks(), "/api/calendar": { ...reply, accounts } });
  const diary = () => page.page.querySelector(".now-diary");
  assert.deepEqual([said(page, "diary"), diary().querySelector(".now-unread").textContent, page.shown(diary().querySelector(".now-unread")), diary().classList.contains("now-wrong")], [["09:30", "Stand-up"], "Couldn't read Work", true, false]);
  assert.match(diary().getAttribute("aria-label"), /Stand-up.*Couldn't read Work$/);
  assert.deepEqual([page.text("day-diary-wrong"), page.text("day-diary-next")], [why, "09:30 Stand-up"]);
  const none = await open({ ...looks(), "/api/calendar": { ...reply, accounts, days: [] } });
  const bare = none.page.querySelector(".now-diary");
  assert.deepEqual([said(none, "diary"), bare.hidden, bare.querySelector(".now-unread").hidden, bare.classList.contains("now-wrong")], [["Today", why], false, true, true]);
  assert.match(readFileSync(new URL("./app-look.css", import.meta.url), "utf8"), /\n\.now-wrong \.pic-line \{\n {2}display: block;/, "all of it, not its first two lines");
});

test("however many tiles there are at the top, each row of them is full", () => {
  const css = readFileSync(new URL("./app-look.css", import.meta.url), "utf8");
  assert.match(css, /\n\.home-now \{\n {2}display: grid;\n {2}grid-template-columns: repeat\(6, minmax\(0, 1fr\)\);/);
  assert.match(css, /\n\.home-now > \* \{\n {2}grid-column: span 2;/);
  assert.match(css, /\n\.home-now\[data-many="2"\] > \*,\n\.home-now > \.is-flat \{\n {2}grid-column: span 3;/);
  assert.match(css, /\n\.home-now\[data-many="1"\] > \.is-flat \{\n {2}grid-column: span 6;/);
  for (let many = 1; many <= 5; many++) {
    let row = 0;
    for (const flat of flatOnes(many)) {
      row += many === 1 ? 6 : flat || many === 2 ? 3 : 2;
      assert.ok(row <= 6, String(many));
      if (row === 6) row = 0;
    }
    assert.equal(row, 0, `${many} tiles leave a hole`);
  }
});

test("a tile with nothing to say is a small word under the tiles that still opens its page, once everything has been read, and comes back when it has something", async () => {
  const empty = { ...looks(), "/api/reminders": { reminders: [] }, "/api/countdowns": { .../** @type {any} */ (pageReplies()["/api/countdowns"]), countdowns: [] }, "/api/inbox": { .../** @type {any} */ (pageReplies()["/api/inbox"]), items: [] }, "/api/calendar": { .../** @type {any} */ (pageReplies()["/api/calendar"]), days: [] } };
  const chips = (/** @type {Page} */ page) => page.byId("home-quiet").children.map((/** @type {any} */ one) => one.textContent);
  const on = (/** @type {Page} */ page, /** @type {string} */ id) => page.page.querySelector(`#home-tiles [data-tile="${id}"]`) !== null;
  const page = await open(empty);
  assert.deepEqual([page.shown("home-quiet"), chips(page)], [true, ["No reminders", "No plans", "No messages", "No countdowns"]]);
  assert.deepEqual([["reminders", "inbox", "countdowns", "email"].map((id) => on(page, id)), page.page.querySelector(".now-diary")?.hidden], [[false, false, false, true], true]);
  await page.click(page.byId("home-quiet").children[1]);
  assert.equal(page.view.location.hash, "#calendar");
  await page.back();
  page.replies["/api/reminders"] = pageReplies()["/api/reminders"];
  page.replies["/api/countdowns"] = offline;
  page.replies["/api/calendar"] = pageReplies()["/api/calendar"];
  await page.pass(6 * 60_000, 30_000);
  assert.deepEqual([chips(page), on(page, "reminders"), on(page, "countdowns"), page.page.querySelector(".now-diary")?.hidden], [["No messages"], true, true, false], "one it can't read is a tile, never nothing");
  const waiting = await open({ ...empty, "/api/countdowns": silent });
  assert.deepEqual([waiting.shown("home-quiet"), on(waiting, "reminders"), on(waiting, "countdowns"), waiting.page.querySelector(".now-diary")?.hidden], [false, true, true, false], "nothing moves until the last one's in");
  const full = await open();
  assert.deepEqual([full.shown("home-quiet"), chips(full)], [false, []]);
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

test("with nothing needing him there's no row, only a tick in the ring's when everything else is well too, and where the wall can't be read there's no row and the old tiles stay", async () => {
  const clear = await open({ ...looks(), "/api/wall/look/home": { ...lookHome, notes: [] } });
  assert.deepEqual([clear.shown("for-you"), clear.shown("bar-count"), clear.text("ring-title"), clear.shown("ring-clear")], [false, false, "Needs a look: Jellyfin", false], "never a tick beside something that needs a look");
  const doctor = /** @type {any} */ (pageReplies()["/api/system/doctor"]);
  const well = { ...looks(), "/api/system/alerts": { ok: true, problems: [] }, "/api/system/doctor": { ...doctor, overall: "ok", checks: doctor.checks.map((/** @type {any} */ one) => ({ ...one, state: "ok" })) } };
  const good = await open({ ...well, "/api/wall/look/home": { ...lookHome, notes: [] } });
  assert.deepEqual([good.text("ring-title"), good.shown("ring-clear"), good.text("ring-clear"), good.shown("for-you")], ["All good", true, "Nothing needs you", false]);
  const wanted = await open(well);
  assert.deepEqual([wanted.shown("for-you"), wanted.shown("ring-clear")], [true, false]);
  const unread = await open({ ...well, "/api/wall/look/home": () => replied(500, null), "/api/wall/look/places": () => replied(500, null) });
  assert.deepEqual([unread.text("ring-title"), unread.shown("ring-clear")], ["All good", false], "a list that couldn't be read is never nothing");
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

test("the inbox's rows get their pictures drawn once they're on show, not a gap", async () => {
  const page = await open();
  await page.open("jarvis/inbox");
  await page.settle();
  const list = page.byId("needs-list");
  assert.ok(page.shown("needs-card") && list.children.length > 0);
  const real = list.querySelectorAll.bind(list);
  let asked = 0;
  const card = page.byId("needs-card");
  const every = card.querySelectorAll.bind(card);
  card.querySelectorAll = (/** @type {string} */ what) => {
    if (what === "canvas.pic") asked += 1;
    return every(what);
  };
  const glass = /** @type {any} */ (globalThis);
  const had = glass.requestAnimationFrame;
  glass.requestAnimationFrame = () => 0;
  try {
    await page.pass(31_000);
    await page.settle();
  } finally {
    if (had === undefined) delete glass.requestAnimationFrame;
    else glass.requestAnimationFrame = had;
  }
  assert.ok(real("canvas.pic").length > 0);
  assert.ok(asked > 0);
});
