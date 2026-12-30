// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { phoneLayers, phoneStyle, smallerText } from "./phone-geo.js";
import { awayWords, dayOffWords, lastDamagedWords, lastWords, lookingWords, mapAddress, mapEveryMs, mapHook, mapRoom, mapSideMost, namedStops, noLastWords, noNextWords, nothingWords, readLastPage, staleWords, unbuiltWords, unreadNextWords } from "./train-map-sheet.js";
import { mapStyle, mapTones, overlayLayers } from "./wall-geo.js";
import { readTrainMapPage } from "./wall-trainlines.js";

/**
 * @typedef {import("./wall-trainlines.js").TrainMapPage} TrainMapPage
 * @typedef {import("./wall-trainlines.js").MapTrain} MapTrain
 * @typedef {Awaited<ReturnType<typeof openPage>>} Page
 */

/** @type {MapTrain} */
const asked = { source: "shown", label: "08:33 from Alpha Central", tone: "accent", path: [[[3, 55], [3.2, 55.2], [3.6, 55.4]]], gaps: [], stops: [{ at: [3, 55], name: "Alpha Central", end: true }, { at: [3.2, 55.2], name: "Bravo Junction", end: false }, { at: [3.6, 55.4], name: "Echo Bridge", end: true }], dot: { at: [3.1, 55.1], kind: "between", reported: true, asOf: "08:40" }, known: 3, total: 3 };
/** @type {MapTrain} */
const watched = { ...asked, source: "watch", label: "08:20 from Echo Bridge", tone: "mint", stops: [asked.stops[2], { at: [4, 55.8], name: "Golf Lane", end: true }], path: [[[3.6, 55.4], [4, 55.8]]], dot: { at: [3.6, 55.4], kind: "waiting", reported: false, asOf: "08:38" }, known: 2, total: 4 };
/** @type {TrainMapPage} */
const good = { kind: "trainmap", state: "ok", why: null, standIn: false, at: 1_798_000_000_000, trains: [asked], places: 8, credit: "Train times from Realtime Trains" };
const run = { standIn: false, train: { headcode: "2A10", operator: null, departs: "08:33", from: "Alpha Central", to: "Echo Bridge", destination: "Echo Bridge", cancelled: false, late: 0 }, stops: [{ name: "Alpha Central", code: "XAC", arrive: null, depart: { booked: "08:33", expected: "08:33", actual: true, late: 0 }, platform: { now: null, booked: null, confirmed: false, changed: false, usual: null }, cancelled: false, status: null, asked: "from" }], where: { kind: "at", stop: 0, next: null, fraction: 0, reported: true, words: "At Alpha Central" }, weather: null, reasons: [], credit: "x", left: { minute: 1, hour: 1, day: 1 } };
const address = "/api/train-lines/phone?from=XAC&at=08%3A33&day=today";

/**
 * @param {{ features?: Record<string, unknown>, replies?: Record<string, any>, built?: boolean, caches?: unknown }} [more]
 */
async function phone(more = {}) {
  /** @type {any[]} */
  const maps = [];
  const createGeoMap = (/** @type {any} */ box, /** @type {any} */ options) => {
    const made = { box: box.id, options, shown: /** @type {Record<string, any[]>} */ ({}), fits: /** @type {any[]} */ ([]), gone: false };
    maps.push(made);
    return { show: (/** @type {string} */ name, /** @type {any[]} */ shapes) => (made.shown[name] = shapes).length, fit: (/** @type {any} */ to, /** @type {any} */ room) => made.fits.push([to, room]), remove: () => (made.gone = true) };
  };
  let loads = 0;
  const page = await openPage({
    features: { trains: true, trainExplorer: true, trainMap: true, modes: true, ...more.features },
    replies: { ...pageReplies(), "/api/train-explorer/run": run, [address]: good, ...more.replies },
    around: { ...(more.caches === undefined ? {} : { caches: more.caches }), [mapHook]: async () => {
      loads += 1;
      if (more.built === false) throw new Error("not built");
      return { createGeoMap };
    } },
  });
  return {
    page,
    maps,
    loads: () => loads,
    trains: () => page.byId("txm-trains").querySelectorAll("button").map((/** @type {any} */ one) => [...one.children].map((line) => line.textContent)),
    find: async () => {
      await page.open("travel/plan");
      page.byId("txc-from").value = "XAC";
      page.byId("txc-at").value = "08:33";
      page.byId("txc-form").requestSubmit();
      await page.settle();
    },
    map: async () => {
      await page.click("txm-asked");
      await page.settle();
    },
  };
}

/**
 * @param {Page} page
 * @param {string} path
 */
const askedFor = (page, path) => page.asks.filter((one) => one.path === path).length;

test("a train looked up in Any train opens on the map with its stops, where it is and as of when, and the map's own code isn't fetched before that", async () => {
  const { page, maps, loads, trains, find, map } = await phone();
  await page.open("travel/plan");
  assert.equal(page.shown("txm-asked"), false);
  await find();
  assert.deepEqual([page.shown("txm-asked"), loads(), askedFor(page, address)], [true, 0, 0]);
  await map();
  assert.equal(page.byId("trainmap-sheet").open, true);
  assert.deepEqual([loads(), askedFor(page, address), trains()], [1, 1, [["The 08:33 from Alpha Central", "moving, by the railway's reports, as of 08:40"]]]);
  assert.deepEqual([maps[0].box, maps[0].options.interactive, maps[0].options.phone], ["txm-canvas", true, true]);
  assert.deepEqual(maps[0].shown["tln-stops"].map((/** @type {any} */ one) => one.label), ["Alpha Central", "Echo Bridge", "Bravo Junction"], "every stop is named, the two ends first");
  assert.deepEqual(maps[0].shown["tln-dots"].map((/** @type {any} */ one) => [one.at, one.label]), [[[3.1, 55.1], "08:33"]]);
  assert.equal(maps[0].shown["tln-lines"].length, 1);
  assert.equal(page.asks.filter((one) => /\/show$/.test(one.path)).length, 0, "nothing goes to the wall");
  assert.deepEqual([page.text("txm-credit"), page.text("txm-note"), page.shown("txm-fit")], [good.credit, "Opening the map", false]);
  maps[0].options.onStatus("drawn");
  assert.deepEqual([page.text("txm-note"), page.shown("txm-fit")], ["", true]);
});

test("it keeps up while it's open without moving the map he's moved, Fit the train brings it back, and Back returns to the train he looked up", async () => {
  const { page, maps, trains, find, map } = await phone();
  await find();
  await map();
  maps[0].options.onStatus("drawn");
  assert.equal(maps[0].fits.length, 1);
  page.replies[address] = { ...good, trains: [{ ...asked, dot: { at: [3.4, 55.3], kind: "between", reported: false, asOf: "08:44" } }] };
  await page.pass(mapEveryMs + 10, 1_000);
  assert.deepEqual([askedFor(page, address), maps[0].shown["tln-dots"][0].at, maps[0].fits.length], [2, [3.4, 55.3], 1]);
  assert.deepEqual(trains()[0][1], "moving, by the timetable, as of 08:44");
  await page.click("txm-fit");
  assert.deepEqual([maps[0].fits.length, maps[0].fits[1][0].length], [2, 4], "its three stops and the train");
  page.view.history.back();
  await page.settle();
  await page.pass(5);
  assert.deepEqual([page.byId("trainmap-sheet").open, page.view.location.hash, page.text("txc-title"), page.byId("txc-from").value], [false, "#travel/plan", "The 08:33 from Alpha Central", "XAC"]);
  assert.deepEqual([maps[0].gone, trains()], [true, []]);
  await page.pass(3 * mapEveryMs, 1_000);
  assert.equal(askedFor(page, address), 2, "nothing's asked once it's shut");
});

test("trains he's watching are drawn too, each fitted by a tap on its line, and a train not started, stops with no known place and none to show all say so", async () => {
  const { page, maps, trains, find, map } = await phone({ replies: { [address]: { ...good, trains: [asked, watched] } } });
  await find();
  await map();
  assert.deepEqual(trains()[1], ["Watching the 08:20 from Echo Bridge", "not left yet, by the timetable, as of 08:38 · 2 of 4 stops have no known place, so that part isn't drawn"]);
  const pressed = () => page.byId("txm-trains").querySelectorAll("button").map((/** @type {any} */ one) => one.getAttribute("aria-pressed"));
  assert.deepEqual(pressed(), ["true", "false"]);
  await page.click(page.byId("txm-trains").querySelectorAll("button")[1]);
  assert.deepEqual([pressed(), maps[0].fits[1][0][0].at], [["false", "true"], [3.6, 55.4]]);
  page.replies[address] = { ...good, trains: [{ ...asked, dot: { ...asked.dot, kind: "arrived" } }] };
  await page.pass(mapEveryMs + 10, 1_000);
  assert.match(trains()[0][1], /^arrived, /);
  const nowhere = await phone({ replies: { [address]: { ...good, trains: [{ ...asked, path: [], stops: [], dot: null, known: 0 }] } } });
  await nowhere.find();
  await nowhere.map();
  assert.deepEqual([nowhere.trains()[0][1], nowhere.loads(), nowhere.page.shown("txm-frame")], ["where it runs isn't on the map · 3 of 3 stops have no known place, so that part isn't drawn", 0, false]);
  const none = await phone({ replies: { [address]: { ...good, state: "none", trains: [] } } });
  await none.find();
  await none.map();
  assert.deepEqual([none.page.text("txm-status"), none.page.shown("txm-frame"), none.page.shown("txm-again")], [nothingWords, false, false]);
});

test("a hub that's away says so, keeps the last it had with its time, and Try again asks at once; no map file and no built map each say what to do, with where the train is still there", async () => {
  const { page, maps, trains, find, map } = await phone({ replies: { [address]: offline } });
  await find();
  await map();
  assert.deepEqual([page.text("txm-status"), page.shown("txm-again"), page.shown("txm-frame")], [awayWords, true, false]);
  page.replies[address] = good;
  await page.click("txm-again");
  await page.settle();
  assert.deepEqual([page.text("txm-status"), page.shown("txm-again"), page.shown("txm-frame"), maps.length], ["", false, true, 1]);
  maps[0].options.onStatus("no-file");
  assert.match(page.text("txm-note"), /no map file yet/);
  assert.equal(page.shown("txm-fit"), false);
  page.replies[address] = replied(502, "");
  await page.pass(mapEveryMs + 10, 1_000);
  assert.deepEqual([page.text("txm-status"), trains()[0][1], maps[0].gone], [staleWords, "moving, by the railway's reports, as of 08:40", false]);
  page.replies[address] = { ...good, why: "Couldn't get the train from Realtime Trains: no connection" };
  await page.pass(mapEveryMs + 10, 1_000);
  assert.equal(page.text("txm-status"), "Couldn't get the train from Realtime Trains: no connection.");
  page.replies[address] = replied(423, { error: "The hub's locked down" });
  await page.pass(mapEveryMs + 10, 1_000);
  assert.deepEqual([page.text("txm-status"), trains(), maps[0].gone], ["The hub's locked down.", [], true]);
  const unbuilt = await phone({ built: false });
  await unbuilt.find();
  await unbuilt.map();
  assert.deepEqual([unbuilt.page.text("txm-note"), unbuilt.trains().length], [unbuiltWords, 1]);
});

test("an answer that lands after it's shut, or for the train before, is dropped", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const { page, maps, trains, find, map } = await phone({ replies: { [address]: () => new Promise((done) => waiting.push(done)) } });
  await find();
  await map();
  assert.equal(page.text("txm-status"), lookingWords);
  page.byId("trainmap-sheet").close();
  await page.settle();
  await page.pass(5);
  waiting[0](good);
  await page.settle();
  assert.deepEqual([maps.length, trains(), page.text("txm-status")], [0, [], ""]);
});

const lastAddress = "/api/train-lines/phone?mine=last";
/** @type {any} */
const lastJourney = { way: "home", day: "2026-12-29", today: "2026-12-30", leaves: "17:14", from: "Alpha Central", to: "Echo Bridge", left: { at: "17:16", late: 2, seen: true }, gotIn: { at: "18:52", late: 4, seen: true }, ends: false, sure: true, changed: false };
/** @type {any} */
const lastPage = { kind: "lasttrain", journey: lastJourney, on: null, damaged: false, map: { ...good, trains: [{ ...asked, label: "17:14 from Alpha Central", dot: null }] } };

/**
 * @param {Page} page
 */
const switched = (page) => ["txm-next", "txm-last"].map((id) => page.byId(id).getAttribute("aria-pressed"));

test("Travel's Now has one Map button: it opens on the train home, else the card's next train, with Last journey a tap away; guests shut it at once", async () => {
  const home = { trains: [{ leaves: "17:14", expected: "17:14", late: 0, delayed: false, bus: false, platform: null, getsIn: "18:02" }], on: "17:14" };
  const { page, trains, maps } = await phone({ features: featuresOf("all"), replies: { "/api/trains/home": home, "/api/train-lines/phone?mine=home&at=17%3A14": good, [lastAddress]: lastPage } });
  await page.open("travel");
  await page.settle();
  assert.equal(page.byId("view-travel-now").querySelectorAll("button").filter((/** @type {any} */ one) => one.textContent.trim() === "Map").length, 1);
  assert.equal(page.shown("txm-now"), true);
  await page.click("txm-now");
  await page.settle();
  assert.deepEqual([askedFor(page, "/api/train-lines/phone?mine=home&at=17%3A14"), askedFor(page, lastAddress), switched(page), page.shown("txm-ways")], [1, 0, ["true", "false"], true]);
  await page.click("txm-last");
  await page.settle();
  assert.deepEqual([askedFor(page, lastAddress), switched(page), maps[0].gone, maps.length], [1, ["false", "true"], true, 2]);
  assert.deepEqual(trains(), [["The 17:14 from Alpha Central", "Yesterday, to Echo Bridge", "Left 17:16. Got in 18:52, 4 min late", "You said you were on it."]]);
  assert.deepEqual([maps[1].shown["tln-dots"], maps[1].shown["tln-stops"].length, page.text("txm-status")], [[], 3, ""]);
  await page.click("txm-next");
  await page.settle();
  assert.deepEqual([trains()[0][0], switched(page)], ["The 08:33 from Alpha Central", ["true", "false"]]);
  Object.assign(page.replies, { "/api/trains/home": { trains: [], on: null }, "/api/mode": { ...pageReplies()["/api/mode"], mode: "guest" } });
  await page.pass(11_000, 1_000);
  assert.deepEqual([page.byId("trainmap-sheet").open, trains()], [false, []]);
  const own = mapAddress({ mine: "out", at: page.text("train-time") });
  page.replies[own] = good;
  await page.click("txm-now");
  await page.settle();
  assert.equal(askedFor(page, own), 1, "the card's next train when there's none home");
});

test("with no train of his known the Map button opens on his last journey, and Next says they weren't read", async () => {
  const { page, trains } = await phone({ features: { trains: false }, replies: { [lastAddress]: lastPage } });
  await page.open("travel/plan");
  assert.equal(page.shown("train-card"), false);
  await page.click("txm-now");
  await page.settle();
  assert.deepEqual([switched(page), trains()[0][0]], [["false", "true"], "The 17:14 from Alpha Central"]);
  await page.click("txm-next");
  await page.settle();
  assert.deepEqual([switched(page), trains(), page.text("txm-status"), page.shown("txm-frame")], [["true", "false"], [], unreadNextWords, false]);
  page.replies[lastAddress] = { ...lastPage, journey: null, map: { ...good, state: "none", trains: [] } };
  const say = async () => {
    await page.click("txm-last");
    await page.settle();
    return [page.text("txm-status"), page.shown("txm-frame"), trains().length];
  };
  assert.deepEqual(await say(), [noLastWords, false, 0]);
  page.replies[lastAddress] = { ...page.replies[lastAddress], on: "08:33" };
  assert.deepEqual(await say(), ["The 08:33 you set off on will be here once it's in.", false, 0]);
  page.replies[lastAddress] = { ...page.replies[lastAddress], on: null, damaged: true };
  assert.deepEqual(await say(), [lastDamagedWords, false, 0]);
  page.replies[lastAddress] = replied(409, { error: "Your last journey is hidden while guests are here" });
  assert.deepEqual(await say(), ["Your last journey is hidden while guests are here.", false, 0]);
});

test("Next says none is coming only when the boards were read and had none: not when they failed, are the copy the phone kept, or it's a day at home", async () => {
  const empty = { ...pageReplies()["/api/trains"], departures: [] };
  const next = async (/** @type {Record<string, any>} */ replies, /** @type {(page: Page) => Promise<void>} */ then = async () => {}) => {
    /** @type {Map<string, string>} */
    const store = new Map();
    const caches = { open: async () => ({ put: async (/** @type {string} */ key, /** @type {Response} */ response) => void store.set(key, await response.text()), match: async (/** @type {string} */ key) => (store.has(key) ? new Response(store.get(key)) : undefined) }), delete: async () => true, keys: async () => [] };
    const { page } = await phone({ caches, replies: { "/api/trains": empty, "/api/trains/home": { trains: [], on: null }, [lastAddress]: lastPage, ...replies } });
    await page.open("travel");
    await page.settle();
    await then(page);
    await page.click("txm-now");
    await page.settle();
    await page.click("txm-next");
    await page.settle();
    return page.text("txm-status");
  };
  assert.equal(await next({}), noNextWords);
  assert.equal(await next({ "/api/trains/home": replied(404, { error: "off" }) }), noNextWords, "trains home switched off isn't a failure");
  assert.equal(await next({ "/api/trains": offline }), unreadNextWords);
  assert.equal(await next({ "/api/trains": replied(502, { error: "no board" }) }), unreadNextWords);
  assert.equal(await next({ "/api/trains/home": offline }), unreadNextWords);
  const copied = await next({ "/api/trains": pageReplies()["/api/trains"] }, async (page) => {
    page.replies["/api/trains"] = offline;
    await page.pass(125_000, 1_000);
    assert.equal(page.shown("train-kept"), true, "the phone's copy is up");
  });
  assert.equal(copied, unreadNextWords);
  const day = { day: "2026-12-30", weekday: "wed", office: false, oneOff: false };
  assert.equal(await next({ "/api/office-days": { days: ["tue"], today: day, tomorrow: day } }), dayOffWords);
});

test("a refresh leaves the trains' buttons alone when nothing's changed, and keeps the one in hand when it has", async () => {
  const { page, find, map } = await phone({ replies: { [address]: { ...good, trains: [asked, watched] } } });
  await find();
  await map();
  const buttons = () => page.byId("txm-trains").querySelectorAll("button");
  const second = buttons()[1];
  second.focus();
  await page.pass(mapEveryMs + 10, 1_000);
  assert.deepEqual([buttons()[1] === second, page.view.document.activeElement === second], [true, true]);
  page.replies[address] = { ...good, trains: [asked, { ...watched, dot: { ...watched.dot, asOf: "08:39" } }] };
  await page.pass(mapEveryMs + 10, 1_000);
  assert.deepEqual([buttons()[1] === second, page.view.document.activeElement === buttons()[1]], [false, true]);
});

test("a last journey is worded in the past, and what isn't known is said: a guess, only the ends, no reported arrival, the change", () => {
  const whole = { known: 3, total: 3 };
  assert.deepEqual(lastWords({ ...lastJourney, way: "out", day: "2026-12-30", gotIn: { at: "18:48", late: 0, seen: true } }, whole), ["The 17:14 from Alpha Central", "Today, to Echo Bridge", "Left 17:16. Got in 18:48, on time", "You tapped On my way for it."]);
  assert.match(lastWords({ ...lastJourney, day: "2026-12-22", gotIn: { at: "18:46", late: -2, seen: true } }, whole).join("|"), /\|Tue,? 22 Dec, to Echo Bridge\|.*Got in 18:46, 2 min early/);
  const guess = lastWords({ ...lastJourney, sure: false, changed: true }, { known: 2, total: 3 });
  assert.deepEqual([guess[0], guess[3]], ["Most likely the 17:14 from Alpha Central", "The commute log's best match for your On my way tap. Which train you caught after Echo Bridge isn't kept. 1 of 3 stops have no known place, so that part isn't drawn."]);
  assert.match(lastWords({ ...lastJourney, ends: true, left: null, gotIn: null }, whole)[2], /^Only its two ends are known/);
  assert.equal(lastWords({ ...lastJourney, gotIn: { at: "18:48", late: 0, seen: false } }, whole)[2], "Left 17:16. Due in 18:48, but the railway never reported it");
  assert.ok(readLastPage(lastPage) !== null);
  for (const bad of [null, good, { ...lastPage, on: 3 }, { ...lastPage, journey: { ...lastJourney, day: "soon" } }, { ...lastPage, journey: { ...lastJourney, gotIn: { at: "late", late: 1, seen: true } } }, { ...lastPage, journey: { ...lastJourney, sure: undefined } }]) assert.equal(readLastPage(bad), null);
});

test("with the train explorer or the station places off there's no way in anywhere", async () => {
  const { page, find } = await phone({ features: { trainMap: undefined }, replies: { "/api/trains/home": { trains: [{ leaves: "17:14", expected: null, late: null, delayed: false, bus: false, platform: null, getsIn: null }], on: null } } });
  await page.open("travel");
  await page.settle();
  assert.deepEqual([page.shown("train-card"), page.shown("txm-now")], [true, false]);
  await find();
  assert.deepEqual([page.shown("txc-run"), page.shown("txm-asked")], [true, false]);
});

test("the map's code is only ever fetched by the sheet, its files are the hub's own, and the phone's style is the wall's with smaller names no smaller than 12 px", () => {
  assert.ok(readTrainMapPage(good) !== null && readTrainMapPage({ ...good, trains: [asked, watched] }) !== null, "the made-up replies are ones the page takes");
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.ok(!/dist\/train-map|maplibre|wall-geo/.test(html));
  const sheet = readFileSync(new URL("./train-map-sheet.js", import.meta.url), "utf8");
  assert.deepEqual([...sheet.matchAll(/^import .* from "(.+)";$/gm)].map((one) => one[1]), ["./kept.js"]);
  assert.ok(!sheet.includes("innerHTML"));
  const wall = mapStyle("https://hub.home");
  const style = phoneStyle(wall);
  assert.deepEqual([style.sources, style.glyphs, style.layers.length], [wall.sources, wall.glyphs, wall.layers.length]);
  assert.deepEqual([smallerText(18), smallerText(14), smallerText(["step", ["get", "population_rank"], 14, 11, 17, 13, 22]), smallerText(["interpolate", ["linear"], ["zoom"], 10, 14, 14, 17])], [15, 12, ["step", ["get", "population_rank"], 12, 11, 15, 13, 19], ["interpolate", ["linear"], ["zoom"], 10, 12, 14, 15]]);
  assert.deepEqual(overlayLayers("tln-stops").map((one) => one.id), phoneLayers(overlayLayers("tln-stops")).map((one) => one.id));
  assert.ok(readFileSync(new URL("./style.css", import.meta.url), "utf8").includes(`var(--txm-tone, ${mapTones.accent})`), "a line's colour beside its train");
  assert.equal(namedStops({ ...good, trains: [asked, watched] }).filter((one) => "label" in one && one.label === "Echo Bridge").length, 1);
  assert.equal(/** @type {{ left: number }} */ (mapRoom({ ...asked, stops: [{ at: [3, 55], name: "x".repeat(60), end: true }] })).left, mapSideMost);
});
