// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { firstShown, isJourneysWall, isTrainRunPage, journeyColumn, lateWords, mostRows, platformOf, rowHeight, rowTop, trainRunView } from "./wall-trainrun.js";

/**
 * @param {string} name
 * @param {Partial<import("./wall-trainrun.js").PageStop>} [fields]
 * @returns {import("./wall-trainrun.js").PageStop}
 */
function stop(name, fields = {}) {
  return { name, arrive: "08:40", depart: "08:41", expected: "08:41", late: 0, actual: false, platform: "1", confirmed: false, changed: false, usual: null, cancelled: false, asked: null, ...fields };
}

/**
 * @param {Partial<import("./wall-trainrun.js").TrainRunPage>} [fields]
 * @returns {import("./wall-trainrun.js").TrainRunPage}
 */
function samplePage(fields = {}) {
  return {
    kind: "trainrun",
    state: "ok",
    why: null,
    standIn: true,
    train: { headcode: "2A57", departs: "08:33", from: "Alpha Central", to: "Echo Bridge", destination: "Hotel Halt", cancelled: false, late: 1 },
    stops: [
      stop("Alpha Central", { arrive: null, depart: "08:33", expected: "08:34", late: 1, actual: true, confirmed: true, asked: "from" }),
      stop("Bravo Junction", { arrive: "08:42", depart: "08:43", expected: "08:44", late: 1, actual: true, platform: "2", confirmed: true }),
      stop("Charlie Parkway", { arrive: "08:50", depart: "08:51", expected: "08:52", late: 1 }),
      stop("Delta Road", { arrive: "08:57", depart: "08:58", expected: "08:59", late: 1, usual: "2" }),
      stop("Echo Bridge", { arrive: "09:06", depart: "09:07", expected: "09:07", late: 1, platform: "3", asked: "to" }),
      stop("Hotel Halt", { arrive: "09:14", depart: null, expected: null, late: null, cancelled: true }),
    ],
    where: { kind: "between", stop: 1, next: 2, fraction: 0.5, reported: true, words: "Between Bravo Junction and Charlie Parkway" },
    weather: { text: "Raining when you get in at 09:07, 7°C", note: "From home's forecast: the hub doesn't know where stations are yet", wet: true, credit: "Weather data by Open-Meteo.com" },
    reasons: 1,
    credit: "Made-up trains from the hub's stand-in for Realtime Trains",
    ...fields,
  };
}

test("the page's details are checked strictly before anything is drawn", () => {
  assert.equal(isTrainRunPage(samplePage()), true);
  assert.equal(isTrainRunPage(samplePage({ state: "none", train: null, stops: [], where: null, weather: null, reasons: 0, credit: null })), true);
  const broken = [
    null,
    { ...samplePage(), kind: "train" },
    { ...samplePage(), state: "maybe" },
    { ...samplePage(), train: null },
    { ...samplePage(), stops: samplePage().stops.map((one, i) => (i === 0 ? { ...one, platform: "<b>" } : one)) },
    { ...samplePage(), stops: samplePage().stops.map((one, i) => (i === 0 ? { ...one, expected: "8:34" } : one)) },
    { ...samplePage(), stops: samplePage().stops.map((one, i) => (i === 0 ? { ...one, name: "" } : one)) },
    { ...samplePage(), stops: samplePage().stops.map((one, i) => (i === 0 ? { ...one, asked: "via" } : one)) },
    { ...samplePage(), stops: Array.from({ length: 61 }, () => samplePage().stops[0]) },
    { ...samplePage(), where: { kind: "between", stop: 9, next: 2, fraction: 0.5, reported: true, words: "x" } },
    { ...samplePage(), where: { kind: "flying", stop: 1, next: 2, fraction: 0.5, reported: true, words: "x" } },
    { ...samplePage(), where: { kind: "between", stop: 1, next: 2, fraction: 1.5, reported: true, words: "x" } },
    { ...samplePage(), reasons: "1" },
    { ...samplePage(), weather: { text: 5 } },
    { ...samplePage(), train: { ...samplePage().train, late: "1" } },
  ];
  for (const one of broken) assert.equal(isTrainRunPage(one), false, JSON.stringify(one)?.slice(0, 80));
});

test("the view lists every stop with booked and expected times and platforms, marks where he gets on and off, and puts the dot between stops by the fraction", () => {
  const view = trainRunView(samplePage());
  assert.equal(view.kicker, "The 08:33 from Alpha Central");
  assert.equal(view.title, "to Hotel Halt");
  assert.deepEqual(view.chips, [{ text: "2A57", tone: "plain" }, { text: "1 min late", tone: "mint" }, { text: "1 reason given", tone: "yellow" }, { text: "Stand-in trains", tone: "accent" }]);
  assert.deepEqual(view.rows.map((row) => [row.name, row.booked, row.expected, row.platform, row.platformNote, row.tone, row.asked]), [
    ["Alpha Central", "08:33", "08:34", "1", "", "past", "from"],
    ["Bravo Junction", "08:43", "08:44", "2", "", "past", null],
    ["Charlie Parkway", "08:51", "08:52", "1", "not yet confirmed", "later", null],
    ["Delta Road", "08:58", "08:59", "1", "usually 2", "later", null],
    ["Echo Bridge", "09:06", "09:07", "3", "not yet confirmed", "later", "to"],
    ["Hotel Halt", "09:14", "cancelled", "1", "not yet confirmed", "later", null],
  ]);
  assert.deepEqual(view.rows.map((row) => row.y), [0, 1, 2, 3, 4, 5].map((k) => rowTop + k * rowHeight));
  assert.deepEqual(view.dot, { y: rowTop + rowHeight + rowHeight / 2 + rowHeight / 2, kind: "between" });
  assert.deepEqual(view.line, { top: rowTop + rowHeight / 2, bottom: rowTop + 5 * rowHeight + rowHeight / 2 });
  assert.deepEqual([view.where, view.whereNote], ["Between Bravo Junction and Charlie Parkway", "From the railway's reports"]);
  assert.deepEqual([view.platform, view.platformNote], ["1", "at Alpha Central"]);
  assert.deepEqual([view.arrive, view.arriveNote], ["09:07", "at Echo Bridge, booked 09:06"]);
  assert.equal(view.weather, "Raining when you get in at 09:07, 7°C");
  assert.equal(view.wet, true);
  assert.deepEqual(view.credits, ["Made-up trains from the hub's stand-in for Realtime Trains", "Weather data by Open-Meteo.com"]);
  assert.equal(trainRunView(samplePage()).key, view.key, "the same details draw the same key, so nothing is redrawn");
  assert.notEqual(trainRunView(samplePage({ where: { kind: "between", stop: 1, next: 2, fraction: 0.6, reported: true, words: "Between Bravo Junction and Charlie Parkway" } })).key, view.key, "the dot moving redraws");
});

test("a long run shows twelve stops around the dot, and says how many are above and below", () => {
  const stops = Array.from({ length: 22 }, (_, i) => stop(`Stop ${i}`, { asked: i === 2 ? "from" : null }));
  const page = samplePage({ stops, where: { kind: "at", stop: 10, next: null, fraction: 0, reported: true, words: "At Stop 10" } });
  const view = trainRunView(page);
  assert.equal(view.rows.length, mostRows);
  assert.deepEqual([view.rows[0].name, view.earlier, view.later], ["Stop 7", 7, 3]);
  assert.equal(view.rows.find((row) => row.name === "Stop 10")?.tone, "here");
  assert.equal(view.dot?.y, rowTop + 3 * rowHeight + rowHeight / 2);
  assert.equal(firstShown(22, null, 2), 0);
  assert.equal(firstShown(22, { kind: "at", stop: 21, next: null, fraction: 0, reported: true, words: "" }, 0), 10);
  assert.equal(firstShown(8, { kind: "at", stop: 7, next: null, fraction: 0, reported: true, words: "" }, 0), 0);
  const outside = trainRunView(samplePage({ stops, where: { kind: "waiting", stop: 0, next: null, fraction: 0, reported: false, words: "Not left Stop 0 yet" } }));
  assert.ok(outside.dot !== null && outside.dot.y === rowTop + rowHeight / 2);
});

test("platforms: a confirmed one stands alone or says changed, an unconfirmed one says so or names the usual one, and none at all shows the usual one", () => {
  assert.deepEqual(platformOf(stop("x", { confirmed: true })), { platform: "1", note: "" });
  assert.deepEqual(platformOf(stop("x", { confirmed: true, changed: true })), { platform: "1", note: "changed" });
  assert.deepEqual(platformOf(stop("x", { usual: "4" })), { platform: "1", note: "usually 4" });
  assert.deepEqual(platformOf(stop("x", { usual: "1" })), { platform: "1", note: "not yet confirmed" });
  assert.deepEqual(platformOf(stop("x", { platform: null, usual: "4" })), { platform: "4", note: "usually" });
  assert.deepEqual(platformOf(stop("x", { platform: null })), { platform: "–", note: "" });
  assert.equal(lateWords(null), "no live time");
  assert.equal(lateWords(0), "on time");
  assert.equal(lateWords(-1), "1 min early");
  assert.equal(lateWords(12), "12 min late");
});

test("nothing asked yet gives a hint, a failure its short reason, and a cancelled or late train says so", () => {
  const none = trainRunView(samplePage({ state: "none", train: null, stops: [], where: null, weather: null, reasons: 0, credit: null }));
  assert.equal(none.state, "none");
  assert.match(none.hint, /show me the 08:33 from/);
  assert.equal(none.rows.length, 0);
  const failed = trainRunView(samplePage({ state: "failed", why: "No train leaves there at 08:34", train: null, stops: [], where: null, weather: null, reasons: 0, credit: null, standIn: false }));
  assert.deepEqual([failed.state, failed.title, failed.hint, failed.chips], ["failed", "Couldn't show that train", "No train leaves there at 08:34", []]);
  const train = /** @type {import("./wall-trainrun.js").PageTrain} */ (samplePage().train);
  assert.deepEqual(trainRunView(samplePage({ train: { ...train, cancelled: true } })).chips[1], { text: "cancelled", tone: "warm" });
  assert.deepEqual(trainRunView(samplePage({ train: { ...train, late: 9 } })).chips[1], { text: "9 min late", tone: "warm" });
  assert.equal(trainRunView(samplePage({ weather: null })).weather, "");
});

/** @returns {import("./wall-trainrun.js").JourneysWall} */
function sampleJourneys() {
  /**
   * @param {string} departs
   * @param {string} arrives
   * @param {Partial<import("./wall-trainrun.js").WallOption>} [fields]
   * @returns {import("./wall-trainrun.js").WallOption}
   */
  const option = (departs, arrives, fields = {}) => ({
    departs,
    arrives,
    minutes: 32,
    changes: 1,
    legs: [
      { headcode: "2A12", from: "Alpha Central", to: "Bravo Junction", departs, arrives: "08:27", expectedDeparts: "08:19", expectedArrives: "08:28", platform: "1", destination: "Hotel Halt" },
      { headcode: "1C40", from: "Bravo Junction", to: "Golf Lane", departs: "08:35", arrives, expectedDeparts: "08:38", expectedArrives: null, platform: "5", destination: "Echo Bridge" },
    ],
    checks: [{ at: "Bravo Junction", minutes: 10, need: 5, ok: true, tight: false }],
    fastest: false,
    fewest: false,
    tight: false,
    gone: false,
    ...fields,
  });
  return { mode: "after", time: "08:00", day: "today", from: "Alpha Central", to: "Golf Lane", changeMinutes: 5, options: [option("08:18", "08:48", { fastest: true }), option("08:48", "09:18", { checks: [{ at: "Bravo Junction", minutes: 6, need: 5, ok: true, tight: true }], tight: true }), option("09:18", "09:48")], more: 1, searched: "Searched 4 stations (Alpha Central, Golf Lane, Bravo Junction, Echo Bridge) with 5 reads of Realtime Trains, at most 6 a search" };
}

test("journeys on the train page are checked strictly: three options at most, two trains each, a change check between them", () => {
  const page = { ...samplePage({ train: null, stops: [], where: null, weather: null, reasons: 0 }), journeys: sampleJourneys() };
  assert.ok(isTrainRunPage(page));
  assert.ok(isJourneysWall(sampleJourneys()));
  assert.equal(isTrainRunPage({ ...page, journeys: null }), false, "ok with no train needs journeys");
  const journeys = sampleJourneys();
  const bad = [{ ...journeys, options: [...journeys.options, journeys.options[0]] }, { ...journeys, mode: "soon" }, { ...journeys, options: [{ ...journeys.options[0], checks: [] }] }, { ...journeys, options: [{ ...journeys.options[0], legs: [...journeys.options[0].legs, journeys.options[0].legs[0]], checks: [...journeys.options[0].checks, journeys.options[0].checks[0]] }] }, { ...journeys, searched: "x".repeat(241) }, { ...journeys, options: [{ ...journeys.options[0], legs: [{ ...journeys.options[0].legs[0], headcode: "<b>" }, journeys.options[0].legs[1]] }] }];
  for (const one of bad) assert.equal(isTrainRunPage({ ...page, journeys: one }), false, JSON.stringify(one).slice(0, 80));
});

test("journeys on the wall: a column an option, each train between its stops and each change against the minutes needed, coloured enough, tight or too short", () => {
  const view = trainRunView({ ...samplePage({ train: null, stops: [], where: null, weather: null, reasons: 0 }), journeys: sampleJourneys() });
  assert.equal(view.kicker, "Alpha Central to Golf Lane");
  assert.equal(view.title, "Leaving after 08:00 today");
  assert.deepEqual(view.chips, [{ text: "changes need 5 min", tone: "plain" }, { text: "Stand-in trains", tone: "accent" }]);
  assert.equal(view.rows.length, 0);
  assert.equal(view.dot, null);
  assert.equal(view.journeys?.columns.length, 3);
  assert.equal(view.journeys?.more, "1 more on the phone");
  const column = journeyColumn(sampleJourneys().options[0]);
  assert.equal(column.title, "08:18 → 08:48");
  assert.equal(column.sub, "32 min · 1 change");
  assert.deepEqual(column.tags, [{ text: "fastest", tone: "mint" }]);
  assert.deepEqual(column.rows, [
    { kind: "stop", time: "08:18", expected: "08:19", name: "Alpha Central", platform: "Plat 1" },
    { kind: "train", text: "2A12 · to Hotel Halt" },
    { kind: "stop", time: "08:27", expected: "08:28", name: "Bravo Junction", platform: "" },
    { kind: "change", text: "Change at Bravo Junction: 10 min, need 5", tone: "mint" },
    { kind: "stop", time: "08:35", expected: "08:38", name: "Bravo Junction", platform: "Plat 5" },
    { kind: "train", text: "1C40 · to Echo Bridge" },
    { kind: "stop", time: "08:48", expected: "", name: "Golf Lane", platform: "" },
  ]);
  assert.deepEqual(journeyColumn(sampleJourneys().options[1]).rows.find((row) => row.kind === "change"), { kind: "change", text: "Change at Bravo Junction: 6 min, need 5", tone: "yellow" });
  assert.deepEqual(journeyColumn({ ...sampleJourneys().options[0], checks: [{ at: "Bravo Junction", minutes: 3, need: 5, ok: false, tight: false }] }).rows.find((row) => row.kind === "change"), { kind: "change", text: "Change at Bravo Junction: 3 min, need 5", tone: "warm" });
  const arrive = trainRunView({ ...samplePage({ train: null, stops: [] }), journeys: { ...sampleJourneys(), mode: "by", time: "07:00", day: "tomorrow", options: [] } });
  assert.equal(arrive.title, "Arriving by 07:00 tomorrow");
  assert.equal(arrive.hint, "No journeys found in the three hours searched");
  assert.notEqual(arrive.key, view.key);
  assert.equal(trainRunView(samplePage()).journeys, null, "a train's run has no journeys");
});

test("how it's known where the train is, and the weather's note and whether it's wet, each redraw on their own", () => {
  const page = samplePage();
  const { where, weather } = page;
  assert.ok(where !== null && weather !== null);
  const key = trainRunView(page).key;
  for (const change of [{ where: { ...where, reported: false } }, { weather: { ...weather, note: "Another note" } }, { weather: { ...weather, wet: false } }]) assert.notEqual(trainRunView(samplePage(change)).key, key, JSON.stringify(change));
});
