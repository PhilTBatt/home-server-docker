// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chainLines, changeLine, columnOf, dayAcross, disruptionLine, diagramBody, diagramShowPath, getOff, isJourneysReply, isSoonReply, journeyAskOf, journeysView, mostChain, soonText, startChain, takeTrain } from "./train-journeys-card.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage } from "./page-rig.js";

/**
 * @param {string} code
 * @param {string} name
 * @param {string} booked
 * @param {string | null} expected
 * @returns {import("./train-journeys-card.js").LegEnd}
 */
function end(code, name, booked, expected) {
  return { code, name, booked, expected, late: 0, platform: "2", confirmed: false };
}

/** @returns {import("./train-journeys-card.js").JourneysReply} */
function sample() {
  return {
    day: "2026-03-10",
    mode: "after",
    time: "08:00",
    from: { code: "XAC", name: "Alpha Central" },
    to: { code: "XGL", name: "Golf Lane" },
    via: null,
    changeMinutes: 5,
    options: [
      {
        departs: "08:19",
        arrives: "08:51",
        minutes: 32,
        changes: 1,
        legs: [
          { identity: "SA0818", date: "2026-03-10", headcode: "2A12", operator: "Stand-in Railways", origin: "Alpha Central", destination: "Hotel Halt", from: end("XAC", "Alpha Central", "08:18", "08:19"), to: end("XBJ", "Bravo Junction", "08:27", "08:28"), minutes: 9 },
          { identity: "SC0835", date: "2026-03-10", headcode: "1C40", operator: "Stand-in Railways", origin: "Bravo Junction", destination: "Echo Bridge", from: end("XBJ", "Bravo Junction", "08:35", "08:38"), to: end("XGL", "Golf Lane", "08:48", "08:51"), minutes: 13 },
        ],
        checks: [{ at: { code: "XBJ", name: "Bravo Junction" }, arrives: "08:28", departs: "08:38", minutes: 10, need: 5, ok: true, spare: 5, tight: false, bookedMinutes: 8, bookedOk: true, platforms: { off: "2", on: "5" } }],
        fastest: true,
        fewest: false,
        tight: false,
        gone: false,
      },
    ],
    searched: { note: "Searched 4 stations (Alpha Central, Golf Lane, Bravo Junction, Echo Bridge) with 5 reads of Realtime Trains, at most 6 a search" },
    misses: ["One change at most: journeys needing two changes aren't searched", "No walks between different stations, and no trams yet"],
    standIn: true,
    credit: "Made-up trains from the hub's stand-in for Realtime Trains",
  };
}

/** @returns {import("./train-journeys-card.js").SoonTrain} */
function soonTrain(fields = {}) {
  return { departs: "08:35", expected: "08:38", late: 3, platform: "5", confirmed: false, headcode: "1C40", origin: "Bravo Junction", destination: "Echo Bridge", gap: 10, ok: true, tight: false, ...fields };
}

test("a journeys reply is checked strictly before it's drawn", () => {
  assert.ok(isJourneysReply(sample()));
  assert.ok(isJourneysReply({ ...sample(), options: [] }), "no options is still a reply");
  const bad = [{ ...sample(), mode: "soon" }, { ...sample(), from: { code: "xac", name: "Alpha Central" } }, { ...sample(), options: [{ ...sample().options[0], checks: [] }] }, { ...sample(), options: [{ ...sample().options[0], departs: "8:19" }] }, { ...sample(), misses: [1] }, null, []];
  for (const one of bad) assert.equal(isJourneysReply(one), false, JSON.stringify(one)?.slice(0, 60));
});

test("each option is a column: leaving and arriving, minutes and changes, then each train between its two stops, with the change checked between them", () => {
  const column = columnOf(sample().options[0]);
  assert.equal(column.title, "08:19 to 08:51");
  assert.equal(column.sub, "32 min · 1 change");
  assert.deepEqual(column.tags, ["fastest"]);
  assert.deepEqual(column.lines.map((line) => line.kind), ["stop", "train", "stop", "change", "stop", "train", "stop"]);
  assert.deepEqual(column.lines[0], { kind: "stop", place: { code: "XAC", name: "Alpha Central" }, time: "08:18 (08:19)", after: "08:19", platform: "2", side: "on" });
  assert.deepEqual(column.lines[1], { kind: "train", text: "2A12 · to Hotel Halt · 9 min" });
  assert.deepEqual(column.lines[3], { kind: "change", text: "Change at Bravo Junction: 10 min (you need 5, 8 on the timetable), enough", tone: "ok" });
  assert.equal(columnOf({ ...sample().options[0], changes: 0, gone: true, tight: true, fastest: false, fewest: true }).sub, "32 min · direct");
  assert.deepEqual(columnOf({ ...sample().options[0], gone: true, tight: true, fastest: false, fewest: true }).tags, ["fewest changes", "tight change", "already left"]);
});

test("a change is enough, tight with two spare minutes or fewer, or too short", () => {
  const check = sample().options[0].checks[0];
  assert.equal(changeLine({ ...check, minutes: 7, spare: 2, tight: true, bookedMinutes: 7 }).text, "Change at Bravo Junction: 7 min (you need 5), tight");
  assert.equal(changeLine({ ...check, minutes: 3, ok: false, spare: -2 }).tone, "short");
});

test("the head says where, when and which day, what was searched, what wasn't, and the credit", () => {
  const view = journeysView(sample(), "today");
  assert.equal(view.head, "Alpha Central to Golf Lane, leaving after 08:00 today · stand-in trains");
  assert.equal(journeysView({ ...sample(), mode: "by", time: "07:00", via: { code: "XEB", name: "Echo Bridge" }, standIn: false }, "tomorrow").head, "Alpha Central to Golf Lane, arriving by 07:00 tomorrow, changing at Echo Bridge");
  assert.match(view.searched, /^Searched 4 stations .*\. Changes need 5 min\.$/);
  assert.equal(view.misses, "Not searched: one change at most: journeys needing two changes aren't searched; no walks between different stations, and no trams yet.");
  assert.equal(journeysView({ ...sample(), options: [] }, "today").empty, "No journeys found in the three hours searched.");
});

test("what else calls there soon: each train with its time, platform and the minutes you'd have, checked against your change time", () => {
  const reply = { day: "2026-03-10", station: { code: "XBJ", name: "Bravo Junction" }, after: "08:28", changeMinutes: 5, trains: [soonTrain(), soonTrain({ departs: "08:30", expected: "08:30", gap: 2, ok: false, platform: null })], credit: "c" };
  assert.ok(isSoonReply(reply));
  assert.equal(isSoonReply({ ...reply, trains: [{ ...soonTrain(), gap: 1.5 }] }), false);
  assert.equal(soonText(reply.trains[0], 5), "08:35 (08:38) to Echo Bridge · plat 5 · 10 min, enough");
  assert.equal(soonText(reply.trains[1], 5), "08:30 to Echo Bridge · 2 min, too soon to change, you need 5");
  assert.equal(soonText(soonTrain({ tight: true }), 5), "08:35 (08:38) to Echo Bridge · plat 5 · 10 min, tight");
});

test("chaining trains by hand: start at a stop, take a train, get off, and each change after the first is checked", () => {
  const bravo = { code: "XBJ", name: "Bravo Junction" };
  const golf = { code: "XGL", name: "Golf Lane" };
  let chain = startChain(bravo, "08:28", true);
  assert.deepEqual(chainLines(chain), [{ text: "Off at Bravo Junction at 08:28: pick the next train", tone: "plain" }]);
  chain = takeTrain(chain, soonTrain(), 5);
  assert.equal(takeTrain(chain, soonTrain(), 5), chain, "one train at a time until you get off");
  chain = getOff(chain, golf, "08:51");
  assert.equal(getOff(chain, golf, "08:51"), chain, "nothing to get off until a train is taken");
  chain = takeTrain(chain, soonTrain({ departs: "08:53", destination: "Echo Bridge", gap: 2, ok: false }), 5);
  assert.deepEqual(chainLines(chain), [
    { text: "Change at Bravo Junction: 10 min (you need 5), enough", tone: "ok" },
    { text: "08:35 from Bravo Junction to Echo Bridge, off at Golf Lane at 08:51", tone: "plain" },
    { text: "Change at Golf Lane: 2 min (you need 5), too short", tone: "short" },
    { text: "08:53 from Golf Lane to Echo Bridge: tap where you'd get off", tone: "plain" },
  ]);
  const fresh = takeTrain(startChain(bravo, "08:20", false), soonTrain(), 5);
  assert.deepEqual([fresh[0].train?.gap, fresh[0].train?.ok], [null, null]);
  assert.deepEqual(chainLines(fresh), [{ text: "08:35 from Bravo Junction to Echo Bridge: tap where you'd get off", tone: "plain" }], "starting where you get on isn't a change");
  let long = startChain(bravo, "08:00", false);
  for (let i = 0; i < 10; i += 1) long = getOff(takeTrain(long, soonTrain(), 5), golf, "09:00");
  assert.ok(long.length <= mostChain);
});

test("the ask: two different stations, leave or arrive with a time, tomorrow needs one, change minutes 1 to 30", () => {
  const base = { from: " Alpha  Central ", to: "XGL", mode: "leave", time: "08:00", day: "today", change: "" };
  assert.deepEqual(journeyAskOf(base), { from: "Alpha Central", to: "XGL", leave: "08:00" });
  assert.deepEqual(journeyAskOf({ ...base, mode: "arrive", time: "07:00", day: "tomorrow", change: "04" }), { from: "Alpha Central", to: "XGL", day: "tomorrow", arrive: "07:00", change: "4" });
  assert.deepEqual(journeyAskOf({ ...base, time: "" }), { from: "Alpha Central", to: "XGL" }, "today with no time leaves now");
  for (const bad of [{ ...base, from: "" }, { ...base, to: "alpha central" }, { ...base, time: "", day: "tomorrow" }, { ...base, change: "0" }, { ...base, change: "31" }, { ...base, change: "x" }, { ...base, to: "<b>" }]) assert.equal(typeof journeyAskOf(bad), "string", JSON.stringify(bad));
});

test("the card is in the page, hidden until the hub offers it, its classes are its own, and app.js shows it from the features", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  for (const id of ["jny-card", "jny-form", "jny-from", "jny-to", "jny-mode", "jny-time", "jny-tomorrow", "jny-change", "jny-wall", "jny-status", "jny-found", "jny-head", "jny-empty", "jny-options", "jny-searched", "jny-misses", "jny-credit", "jny-chain", "jny-chain-list", "jny-run", "jny-chain-clear", "jny-soon", "jny-soon-title", "jny-soon-note", "jny-soon-list", "jny-soon-close"]) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /<section id="jny-card" class="stack" aria-labelledby="jny-heading" hidden>/);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(app.includes("showTrainJourneys(features.trainJourneys === true);"));
  for (const file of ["wall.css", "wall-trainrun.css"]) assert.ok(!readFileSync(new URL(`./${file}`, import.meta.url), "utf8").includes(".jny-"), file);
});

test("a journey's disruption line is shown as given, marked when it warns, and left out when it's missing or odd", () => {
  assert.deepEqual(disruptionLine({ state: "warn", line: "Engineering works: Line closed" }), { disruption: "Engineering works: Line closed", warn: true });
  assert.deepEqual(disruptionLine({ state: "clear", line: "No disruption found on this journey's stations." }), { disruption: "No disruption found on this journey's stations.", warn: false });
  assert.deepEqual(disruptionLine(undefined), { disruption: "", warn: false });
  assert.deepEqual(disruptionLine({ state: "warn", line: 4 }), { disruption: "", warn: false });
  assert.deepEqual(disruptionLine({ state: "warn", line: "x".repeat(241) }), { disruption: "", warn: false });
});

test("On the diagram is hidden unless the hub offers the train diagram, and sends the same ask to the diagram's show route by words, nothing else", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(html, /<button id="jny-diagram" type="button" hidden>On the diagram<\/button>/);
  const ask = journeyAskOf({ from: "XAC", to: "Golf Lane", mode: "arrive", time: "09:00", day: "tomorrow", change: "6" });
  assert.ok(typeof ask !== "string");
  assert.equal(diagramShowPath, "/api/train-lines/show");
  assert.deepEqual(diagramBody(ask), { view: "diagram", by: "words", journeys: { from: "XAC", to: "Golf Lane", day: "tomorrow", arrive: "09:00", change: "6" } });
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(app.includes("showJourneysDiagram(features.trainJourneys === true && features.trainDiagram === true);"));
});

test("the journeys on the screen are the last ones asked for, under the day they're for, and a search that's lost changes neither", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const page = await openPage({ features: { trainExplorer: true, trainJourneys: true }, replies: { ...pageReplies(), "/api/train-explorer/journeys": () => new Promise((done) => waiting.push(done)), "/api/train-explorer/journeys/soon": offline } });
  await page.open("travel");
  page.byId("jny-from").value = "Alpha Central";
  page.byId("jny-to").value = "Golf Lane";
  page.byId("jny-time").value = "08:00";
  const find = async (/** @type {boolean} */ tomorrow) => {
    page.byId("jny-tomorrow").checked = tomorrow;
    page.byId("jny-form").requestSubmit();
    await page.settle();
  };
  await find(false);
  await find(true);
  waiting[0](sample());
  await page.settle();
  assert.equal(page.shown("jny-found"), false, "today's answer landing late isn't tomorrow's");
  waiting[1](sample());
  await page.settle();
  assert.match(page.text("jny-head"), /leaving after 08:00 tomorrow/);
  page.replies["/api/train-explorer/journeys"] = offline;
  await find(false);
  assert.deepEqual([page.text("jny-status"), page.shown("jny-found")], ["The hub didn't answer.", true]);
  assert.equal(page.shown("jny-tap"), true);
  await page.click(page.byId("jny-options").querySelector("button"));
  assert.match(page.asks.at(-1)?.path ?? "", /soon\?.*day=tomorrow/, "what's on the screen is still tomorrow's");
});

test("a train whose stops the hub can't get isn't shown with another's, and starting again clears the stops of the last one", async () => {
  const soon = { day: "2026-03-10", station: { code: "XBJ", name: "Bravo Junction" }, after: "08:28", changeMinutes: 5, trains: [soonTrain()], credit: "c" };
  const stop = (/** @type {string} */ name, /** @type {string} */ code, /** @type {string | null} */ asked) => ({ name, code, arrive: { booked: "08:42", expected: "08:43", actual: false, late: 1 }, depart: { booked: "08:43", expected: "08:44", actual: false, late: 1 }, platform: { now: "2", booked: "2", confirmed: false, changed: false, usual: null }, cancelled: false, asked });
  const run = (/** @type {string} */ headcode, /** @type {string} */ destination) => ({ standIn: true, credit: "c", where: { kind: "between", stop: 0, next: 1, fraction: 0.4, reported: true, words: "w" }, weather: null, reasons: [], left: {}, train: { headcode, operator: "Stand-in Railways", departs: "08:35", from: "Bravo Junction", to: destination, destination, cancelled: false, late: 0 }, stops: [stop("Bravo Junction", "XBJ", "from"), stop(destination, "XEB", null)] });
  const page = await openPage({ features: { trainExplorer: true, trainJourneys: true }, replies: { ...pageReplies(), "/api/train-explorer/journeys": sample(), "/api/train-explorer/journeys/soon": soon, "/api/train-explorer/run": run("9Z99", "Hotel Halt") } });
  await page.open("travel");
  page.byId("jny-from").value = "Alpha Central";
  page.byId("jny-to").value = "Golf Lane";
  page.byId("jny-form").requestSubmit();
  await page.settle();
  await page.click(page.byId("jny-options").querySelector("button"));
  await page.click(page.byId("jny-soon-list").querySelector("button"));
  assert.match(page.text("jny-status"), /Two trains leave Alpha Central at 08:35.*Hotel Halt/);
  assert.deepEqual([page.text("jny-run"), page.shown("jny-soon")], ["", true]);
  page.replies["/api/train-explorer/run"] = run(soonTrain().headcode ?? "", "Echo Bridge");
  await page.click(page.byId("jny-soon-list").querySelector("button"));
  assert.match(page.text("jny-run"), /Echo Bridge/);
  await page.click(page.byId("jny-options").querySelector("button"));
  assert.equal(page.text("jny-run"), "");
});

/**
 * @param {string} name
 * @param {string} code
 * @param {string | null} asked
 * @param {string} arrives
 */
function call(name, code, asked, arrives) {
  const times = { booked: arrives, expected: arrives, actual: false, late: 0 };
  return { name, code, arrive: times, depart: times, platform: { now: "2", booked: "2", confirmed: false, changed: false, usual: null }, cancelled: false, asked };
}

test("a time past midnight is the next day's, and one just before it is the day before's", () => {
  assert.deepEqual([dayAcross("2026-03-10", "23:50", "00:15"), dayAcross("2026-03-10", "08:00", "09:30"), dayAcross("2026-03-10", "00:01", "23:58"), dayAcross("2026-02-28", "23:59", "00:00"), dayAcross("today", "23:50", "00:15")], ["2026-03-11", "2026-03-10", "2026-03-09", "2026-03-01", "today"]);
});

test("a stop or a train after midnight is asked about on the day it's really on", async () => {
  const late = sample();
  Object.assign(late.options[0].legs[0], { departsMs: Date.parse("2026-03-10T23:30:00Z"), arrivesMs: Date.parse("2026-03-11T00:05:00Z") });
  const soon = { day: "2026-03-10", station: { code: "XAC", name: "Alpha Central" }, after: "23:30", changeMinutes: 5, trains: [soonTrain({ departs: "23:40", expected: "23:40" }), soonTrain({ departs: "00:10", expected: "00:10" })], credit: "c" };
  const run = { day: "2026-03-10", standIn: true, credit: "c", where: { kind: "waiting", stop: 0, next: null, fraction: 0, reported: false, words: "w" }, weather: null, reasons: [], left: {}, train: { headcode: "1C40", operator: null, departs: "23:40", from: "Alpha Central", to: "Echo Bridge", destination: "Echo Bridge", cancelled: false, late: 0 }, stops: [call("Alpha Central", "XAC", "from", "23:40"), call("Bravo Junction", "XBJ", null, "23:55"), call("Echo Bridge", "XEB", null, "00:20")] };
  const page = await openPage({ features: { trainExplorer: true, trainJourneys: true }, replies: { ...pageReplies(), "/api/train-explorer/journeys": late, "/api/train-explorer/journeys/soon": soon, "/api/train-explorer/run": run } });
  await page.open("travel");
  page.byId("jny-from").value = "Alpha Central";
  page.byId("jny-to").value = "Golf Lane";
  page.byId("jny-form").requestSubmit();
  await page.settle();
  const dayAsked = () => new URLSearchParams((page.asks.at(-1)?.path ?? "").split("?")[1]).get("day");
  const stops = page.byId("jny-options").querySelectorAll("button");
  await page.click(stops[1]);
  assert.equal(dayAsked(), "2026-03-11", "where you'd get off, five past midnight");
  await page.click(stops[0]);
  assert.equal(dayAsked(), "2026-03-10");
  const trains = page.byId("jny-soon-list").querySelectorAll("button");
  await page.click(trains[0]);
  assert.equal(dayAsked(), "2026-03-10");
  await page.click(page.byId("jny-run").querySelectorAll("button")[1]);
  assert.deepEqual([page.asks.at(-1)?.path.includes("station=XEB"), dayAsked()], [true, "2026-03-11"]);
  await page.click(stops[0]);
  await page.click(page.byId("jny-soon-list").querySelectorAll("button")[1]);
  assert.deepEqual([page.asks.at(-1)?.path.includes("/run?"), dayAsked()], [true, "2026-03-11"]);
});

test("only the last stop or train tapped is drawn, whatever order the answers come in, and Clear drops what's on its way", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const soon = (/** @type {string} */ code, /** @type {string} */ name) => ({ day: "2026-03-10", station: { code, name }, after: "08:28", changeMinutes: 5, trains: [soonTrain()], credit: "c" });
  const hung = () => new Promise((done) => waiting.push(done));
  const page = await openPage({ features: { trainExplorer: true, trainJourneys: true }, replies: { ...pageReplies(), "/api/train-explorer/journeys": sample(), "/api/train-explorer/journeys/soon": hung, "/api/train-explorer/run": hung } });
  await page.open("travel");
  page.byId("jny-from").value = "Alpha Central";
  page.byId("jny-to").value = "Golf Lane";
  page.byId("jny-form").requestSubmit();
  await page.settle();
  const stops = page.byId("jny-options").querySelectorAll("button");
  await page.click(stops[0]);
  await page.click(stops[1]);
  waiting[1](soon("XBJ", "Bravo Junction"));
  await page.settle();
  waiting[0](soon("XAC", "Alpha Central"));
  await page.settle();
  assert.match(page.text("jny-soon-title"), /^Leaving Bravo Junction/);
  await page.click(page.byId("jny-soon-list").querySelector("button"));
  await page.click("jny-chain-clear");
  assert.equal(page.text("jny-status"), "");
  waiting[2]({ standIn: true, credit: "c", where: { kind: "waiting", stop: 0, next: null, fraction: 0, reported: false, words: "w" }, weather: null, reasons: [], left: {}, train: { headcode: "1C40", operator: null, departs: "08:35", from: "Bravo Junction", to: "Echo Bridge", destination: "Echo Bridge", cancelled: false, late: 0 }, stops: [call("Bravo Junction", "XBJ", "from", "08:35"), call("Echo Bridge", "XEB", null, "08:50")] });
  await page.settle();
  assert.deepEqual([page.text("jny-run"), page.shown("jny-chain")], ["", false]);
});

test("with no journeys found there's no stop to tap, so it doesn't say to", async () => {
  const page = await openPage({ features: { trainExplorer: true, trainJourneys: true }, replies: { ...pageReplies(), "/api/train-explorer/journeys": { ...sample(), options: [] } } });
  await page.open("travel");
  page.byId("jny-from").value = "Alpha Central";
  page.byId("jny-to").value = "Golf Lane";
  page.byId("jny-form").requestSubmit();
  await page.settle();
  assert.deepEqual([page.text("jny-empty"), page.shown("jny-tap")], ["No journeys found in the three hours searched.", false]);
});
