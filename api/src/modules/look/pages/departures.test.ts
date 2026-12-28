import assert from "node:assert/strict";
import test from "node:test";
import { createStationBoards, type StationBoard, type StationDeparture } from "../../stations/board.js";
import type { StationFavouritesView } from "../../stations/favourites.js";
import type { StationBoardSettings } from "../../stations/settings.js";
import type { LookAsk, LookPage } from "../types.js";
import { anyBody, askedWords, boardBody, departuresLook, hourWords, howItRuns, lastTrainFrom, lateMinutes, minutesAhead, stateOf, unreadBody } from "./departures.js";

const now = new Date("2026-05-12T17:24:00Z");
const settings: StationBoardSettings = { key: "test-rail-key", boardUrl: "https://api1.raildata.org.uk/test-board", names: [{ name: "Ashby Vale", crs: "ASH" }], home: "HOM" };
const own = { from: "HOM", change: null, to: "WRK" };
const placeNames: Record<string, string> = { HOM: "Elmfield", WRK: "Stonebridge", LAK: "Lakeside", ASH: "Ashby Vale" };
const train = (due: string, destination: string, more: Partial<StationDeparture> = {}): StationDeparture => ({ due, expected: "On time", platform: "3", destination, via: null, operator: null, cancelled: false, reason: null, ...more });
const board = (departures: StationDeparture[], more: Partial<StationBoard> = {}): StationBoard => ({ station: "WRK", name: "Stonebridge", at: now.toISOString(), departures, buses: 0, messages: [], platforms: true, ...more });
const evening = [train("18:27", "Port Example"), train("18:30", "Northfield", { platform: "11" }), train("18:34", "Elmfield", { platform: "6" }), train("18:41", "Ashby Vale", { platform: "2", expected: "18:47" }), train("18:49", "Elmfield", { platform: "6" }), train("18:52", "Castle Hill", { platform: "9", expected: "Cancelled", cancelled: true }), train("19:00", "Port Example"), train("19:20", "Northfield"), train("19:40", "Castle Hill")];

test("late is worked out from when it's due and when it's expected, over midnight too, and no time is never called on time", () => {
  assert.deepEqual([lateMinutes(train("18:41", "x", { expected: "18:47" })), lateMinutes(train("23:58", "x", { expected: "00:06" })), lateMinutes(train("18:41", "x")), lateMinutes(train("18:41", "x", { expected: "Delayed" })), lateMinutes(train("18:41", "x", { cancelled: true }))], [6, 8, 0, null, null]);
  assert.deepEqual([stateOf(train("18:41", "x", { expected: "18:47" })), stateOf(train("18:41", "x", { expected: "Delayed" })), stateOf(train("18:41", "x", { cancelled: true }))], [{ words: "6 min late", tone: "next" }, { words: "Delayed", tone: "next" }, { words: "Cancelled", tone: "bad" }]);
  assert.deepEqual([minutesAhead("18:30", 18 * 60 + 24), minutesAhead("00:10", 23 * 60 + 50), minutesAhead("18:20", 18 * 60 + 24)], [6, 20, -4]);
});

test("a favourite says the next train home, lights that row, and counts only what's on the board", () => {
  const body = boardBody("Stonebridge", board(evening), now, { to: "home", trains: [evening[2], evening[4]], last: "23:14" });
  assert.deepEqual([body.kick, body.big, body.sub, body.tone, body.state], ["Stonebridge", "18:34 home", "Platform 6, on time. Then the 18:49.", "watch", "ok"]);
  assert.deepEqual(body.rows, [["On time now", "5 of 7"], ["Cancelled", "1"], ["Last one home", "23:14"]]);
  const draw = body.draw as { lines: unknown[]; lit: number };
  assert.equal(draw.lines.length, 7);
  assert.equal(draw.lit, 2);
  assert.deepEqual(draw.lines[3], { time: "18:41", to: "Ashby Vale", plat: "2", state: "6 min late", tone: "next" });
});

test("a cancelled train home is passed over, one that's further on than the board shows lights nothing, and no platform says so", () => {
  const gone = { ...evening[2], cancelled: true, expected: "Cancelled" };
  const next = boardBody("Stonebridge", board(evening.map((one) => (one.due === "18:34" ? gone : one))), now, { to: "home", trains: [gone, { ...evening[4], platform: null, expected: "18:55" }], last: null });
  assert.equal(next.big, "18:49 home");
  assert.equal(next.sub, "No platform yet, 6 min late.");
  assert.equal(next.tone, "next");
  assert.equal((next.draw as { lit: number }).lit, 4);
  const later = boardBody("Stonebridge", board(evening), now, { to: "home", trains: [train("19:20", "Northfield")], last: null });
  assert.equal((later.draw as { lit: number }).lit, -1);
});

test("a train that's gone isn't shown, and one running late still is", () => {
  const body = boardBody("Stonebridge", board([train("18:20", "Gone"), train("18:21", "Late", { expected: "18:30" }), ...evening]), now, null);
  assert.deepEqual((body.draw as { lines: { to: string }[] }).lines.slice(0, 2).map((one) => one.to), ["Late", "Port Example"]);
});

test("anywhere else says how it's running: well, one late, mostly late, or cancelled", () => {
  const all = [train("18:27", "a"), train("18:30", "b"), train("18:34", "c")];
  assert.deepEqual(howItRuns(all), { big: "Running well", sub: "The next three are all on time.", tone: "civic" });
  assert.deepEqual(howItRuns([...all, train("18:40", "d", { expected: "18:45" })]), { big: "Running well", sub: "One’s late, nothing’s cancelled.", tone: "civic" });
  assert.deepEqual(howItRuns([all[0], train("18:40", "d", { expected: "18:45" }), train("18:41", "e", { expected: "Delayed" })]), { big: "Running late", sub: "Two of the next three are late.", tone: "next" });
  assert.deepEqual(howItRuns([...all, train("18:40", "d", { cancelled: true })]), { big: "1 cancelled", sub: "The rest are on time.", tone: "bad" });
  assert.deepEqual(howItRuns(all.map((one) => ({ ...one, cancelled: true }))), { big: "All cancelled", sub: "None of the next three are running.", tone: "bad" });
  assert.equal(howItRuns([train("18:40", "d", { cancelled: true })]).sub, "It’s the only one on the board.");
  assert.equal(howItRuns([train("18:40", "d", { expected: "18:45" })]).sub, "The next one’s late.");
});

test("the next hour is counted, and says at least when the board stops short of it", () => {
  const minutes = 18 * 60 + 24;
  assert.equal(hourWords(evening, minutes), "7");
  assert.equal(hourWords(evening.slice(0, 7), minutes), "at least 6");
});

test("nothing on the board is one useful thing, with the buses if there are any, and never a zero", () => {
  const body = boardBody("Stonebridge", board([], { buses: 2 }), now, { to: "home", trains: [], last: "23:14" });
  assert.deepEqual([body.state, body.big, body.sub], ["empty", "No trains", "None in the next two hours. There are 2 replacement buses, though."]);
  assert.deepEqual(body.rows, [["Last one home", "23:14"]]);
});

test("a board that can't be read says who didn't answer and when it last worked, and a full hour says when it's back", () => {
  const failed = unreadBody("Lakeside", "failed", Date.parse("2026-05-12T17:05:00Z"), null, new Date("2026-05-12T17:30:00Z"));
  assert.deepEqual([failed.state, failed.kick, failed.big, failed.sub, failed.draw], ["failed", "No answer for Lakeside", "From National Rail", "It last worked at 18:05. I’ll keep trying.", null]);
  assert.equal(unreadBody("Lakeside", "busy", null, Date.parse("2026-05-12T17:40:00Z"), now).big, "Back at 18:40");
});

test("another station offers his own words to say, what he asked for today, and guests get no names", () => {
  const recent = [{ crs: "LAK", name: "Lakeside", at: Date.parse("2026-05-12T16:40:00Z"), next: "18:25" }, { crs: "NOR", name: "Northfield", at: Date.parse("2026-05-12T08:00:00Z"), next: null }, { crs: "ASH", name: "Ashby Vale", at: null, next: null }];
  const favourites = { chosen: true, most: 4, list: [{ crs: "WRK", name: "Stonebridge" }, { crs: "HOM", name: "Elmfield" }] };
  const body = anyBody(recent, favourites, now, false);
  assert.deepEqual(body.rows, [["Try", "“Trains from Lakeside”"], ["Favourites", "2 of 4"], ["To keep one", "star on your phone"]]);
  assert.deepEqual(body.draw, { kind: "ask", quote: "“Show me the board at Lakeside”", list: [{ name: "Lakeside", said: "You asked at 17:40", next: "Next: 18:25" }, { name: "Northfield", said: "You asked this morning", next: null }, { name: "Ashby Vale", said: "One of yours", next: null }] });
  const guest = JSON.stringify(anyBody(recent, favourites, now, true));
  assert.doesNotMatch(guest, /Lakeside|Northfield|Ashby|Stonebridge|Favourites|phone/);
  assert.equal(askedWords(Date.parse("2026-05-12T12:30:00Z"), now), "You asked this afternoon");
});

test("when he can't look stations up, nothing is quoted to say and the phone's way is given", () => {
  const recent = [{ crs: "LAK", name: "Lakeside", at: null, next: null }];
  const body = anyBody(recent, null, now, false, false);
  assert.equal(body.big, "On your phone");
  assert.doesNotMatch(JSON.stringify(body), /“/);
  assert.equal((body.draw as { quote: null }).quote, null);
  assert.equal(anyBody(recent, null, now, false, true).big, "Say its name");
});

test("the last train is looked up once a day per station, the early hours count as last night, and a miss is tried again in half an hour", async () => {
  const asked: string[] = [];
  let found: { departs: string; departsMs: number }[] = [];
  const last = lastTrainFrom(async (ask) => (asked.push(`${ask.day} ${ask.by}`), { options: ask.by === "23:59" ? found : [] }));
  assert.equal(await last?.("WRK", "HOM", now), null);
  assert.deepEqual(asked, ["2026-05-13 01:30", "2026-05-12 23:59"]);
  await last?.("WRK", "HOM", new Date(now.getTime() + 29 * 60_000));
  assert.equal(asked.length, 2);
  found = [{ departs: "22:50", departsMs: 1 }, { departs: "23:14", departsMs: 2 }];
  assert.equal(await last?.("WRK", "HOM", new Date(now.getTime() + 31 * 60_000)), "23:14");
  assert.equal(await last?.("WRK", "HOM", new Date("2026-05-12T23:30:00Z")), "23:14");
  assert.equal(asked.length, 4);
  assert.equal(lastTrainFrom(undefined), undefined);
});

function reader(asked: string[], view: StationFavouritesView, options: { guest?: boolean; down?: boolean } = {}) {
  const fetcher = (async (url: string) => {
    asked.push(url.slice(url.lastIndexOf("/") + 1));
    if (options.down === true) return new Response("{}", { status: 500 });
    const crs = /\/([A-Z]{3})\?/.exec(url)?.[1] ?? "";
    const list = url.includes("filterCrs") ? evening.filter((one) => one.destination === "Elmfield") : evening;
    return new Response(JSON.stringify({ crs, locationName: placeNames[crs], trainServices: list.map((one) => ({ std: one.due, etd: one.expected, platform: one.platform, isCancelled: one.cancelled, destination: [{ locationName: one.destination }] })) }));
  }) as typeof fetch;
  const boards = createStationBoards(settings, { fetcher, clock: () => now.getTime() });
  const look = departuresLook({ boards, favourites: async () => view, own, search: async () => ({ options: [{ departs: "23:14", departsMs: 1 }] }) });
  const ask = (more: Partial<LookAsk> = {}): Promise<LookPage> => (look as NonNullable<typeof look>)({ tab: null, guest: options.guest ?? false, now, picked: null, ...more });
  return { boards, ask };
}
const two: StationFavouritesView = { chosen: true, most: 4, list: [{ crs: "WRK", name: "Stonebridge" }, { crs: "LAK", name: "Lakeside" }] };

test("there's a tab for each favourite and one for any other, and only the one that's up is read", async () => {
  const asked: string[] = [];
  const { ask } = reader(asked, two);
  const page = await ask();
  assert.deepEqual(page.tabs.map((tab) => [tab.id, tab.name, tab.body === null]), [["departures", "Stonebridge", false], ["stationtwo", "Lakeside", true], ["anystation", "Another station", false]]);
  assert.equal(page.opens, "departures");
  assert.deepEqual(asked.sort(), ["WRK?numRows=10&filterCrs=HOM&filterType=to", "WRK?numRows=60"]);
  assert.deepEqual(page.tabs[0].body?.rows[2], ["Last one home", "23:14"]);
  asked.length = 0;
  const second = await ask({ tab: "stationtwo" });
  assert.equal(second.tabs[0].body, null);
  assert.equal(second.tabs[1].body?.big, "18:34 home");
  assert.deepEqual(second.tabs[1].body?.rows[2][0], "In the next hour", "the last one home is only for his own stations");
  assert.ok(asked.every((one) => one.startsWith("LAK")));
});

test("his own station says the next one to where he goes, never home from home", async () => {
  const asked: string[] = [];
  const { ask } = reader(asked, { ...two, list: [{ crs: "HOM", name: "Elmfield" }] });
  const page = await ask();
  assert.ok(asked.includes("HOM?numRows=10&filterCrs=WRK&filterType=to"));
  assert.match(page.tabs[0].body?.big ?? "", /^18:34 to /);
});

test("a station just asked for opens under Another station, or its own tab when it's a favourite", async () => {
  const { ask, boards } = reader([], two);
  boards.show("ASH");
  const page = await ask();
  assert.equal(page.opens, "anystation");
  assert.equal(page.tabs.at(-1)?.body?.kick, "Ashby Vale");
  assert.equal(page.tabs[0].body, null);
  boards.show("LAK");
  assert.equal((await ask()).opens, "stationtwo");
});

test("guests get Another station only, with the board someone asked for and nothing about home", async () => {
  const asked: string[] = [];
  const { ask, boards } = reader(asked, two, { guest: true });
  const quiet = await ask();
  assert.deepEqual(quiet.tabs.map((tab) => tab.id), ["anystation"]);
  assert.equal(asked.length, 0);
  assert.doesNotMatch(JSON.stringify(quiet), /Stonebridge|Lakeside|Elmfield|Ashby/);
  boards.show("ASH");
  const shown = await ask({ tab: "anystation" });
  assert.deepEqual(asked, ["ASH?numRows=60"], "no ask towards home");
  assert.equal((shown.tabs[0].body?.draw as { lit: number }).lit, -1);
  assert.doesNotMatch(JSON.stringify(shown), / home|Last one/);
  assert.deepEqual((await ask({ tab: "departures" })).tabs.map((tab) => tab.id), ["anystation"]);
});

test("with nothing answering, the tabs stay and the one that's up says so; without boards there's no page", async () => {
  const { ask } = reader([], two, { down: true });
  const page = await ask();
  assert.equal(page.tabs.length, 3);
  assert.equal(page.tabs[0].body?.state, "failed");
  assert.equal(departuresLook({}), undefined);
});

const busTo = (due: string, destination: string, more: Partial<StationDeparture> = {}): StationDeparture => ({ ...train(due, destination, { platform: null, ...more }), bus: true });

test("replacement buses are on the board in the order they leave, called buses, with no platform, and his next one home can be one", () => {
  const body = boardBody("Stonebridge", board([train("18:27", "Port Example"), train("18:41", "Elmfield")], { busDepartures: [busTo("18:34", "Elmfield")], buses: 1 }), now, { to: "home", trains: [busTo("18:34", "Elmfield"), train("18:41", "Elmfield")], last: null });
  assert.deepEqual([body.big, body.sub], ["18:34 home", "Replacement bus, on time. Then the 18:41."]);
  const draw = body.draw as { lines: { time: string; plat: string | null; bus?: true }[]; lit: number };
  assert.deepEqual([draw.lines.map((one) => [one.time, one.plat, one.bus]), draw.lit], [[["18:27", "3", undefined], ["18:34", null, true], ["18:41", "3", undefined]], 1]);
  const elsewhere = (departures: StationDeparture[], busDepartures: StationDeparture[]) => boardBody("Lakeside", board(departures, { busDepartures, buses: busDepartures.length }), now, null);
  assert.equal(elsewhere([train("18:27", "a"), train("18:30", "b")], [busTo("18:34", "c")]).sub, "The next three are all on time. One’s a replacement bus.");
  const only = elsewhere([], [busTo("18:34", "c"), busTo("18:50", "c", { expected: "18:59" })]);
  assert.deepEqual([only.big, only.sub], ["Buses, no trains", "They’re replacement buses. One’s late, nothing’s cancelled."]);
});

test("a delayed train with no new time stays on the board after it was due, and one with no word at all isn't called delayed", () => {
  const body = boardBody("Stonebridge", board([train("18:19", "Northfield", { expected: "Delayed" }), train("18:20", "Gone"), train("18:30", "Port Example", { expected: "No report" })]), now, null);
  assert.deepEqual((body.draw as { lines: { time: string; state: string }[] }).lines.map((one) => [one.time, one.state]), [["18:19", "Delayed"], ["18:30", "No live time"]]);
  assert.deepEqual(howItRuns([train("18:30", "a", { expected: "No report" })]), { big: "No live times", sub: "National Rail hasn’t said how they’re running yet.", tone: "soft" });
  assert.deepEqual(howItRuns([train("18:30", "a", { expected: "No report" }), train("18:40", "b")]), { big: "Running well", sub: "One has no live time yet, the rest are on time.", tone: "civic" });
});

test("no train home is only said when the board said so: not when it couldn't be read, and a cancelled one is named", () => {
  const sub = (trains: StationDeparture[] | null) => boardBody("Stonebridge", board(evening), now, { to: "home", trains, last: "23:14" }).sub;
  assert.doesNotMatch(sub(null), /home/);
  assert.match(sub([]), /No train home on the board\.$/);
  const off = train("18:34", "Elmfield", { cancelled: true, expected: "Cancelled" });
  assert.match(sub([off]), /The 18:34 home’s cancelled\.$/);
  assert.match(sub([off, { ...off, due: "18:49" }]), /Every train home’s cancelled\.$/);
});

test("on the nights the clocks change nothing still to come is dropped, and the next hour is a real one", () => {
  const words = (at: string, departures: StationDeparture[]) => boardBody("Stonebridge", board(departures), new Date(at), null);
  const autumn = words("2026-10-25T00:50:00Z", [train("01:10", "a"), train("01:40", "b")]);
  assert.equal((autumn.draw as { lines: unknown[] }).lines.length, 2, "at the first 01:50 the 01:10 is still to come");
  assert.deepEqual(words("2027-03-28T00:50:00Z", [train("02:10", "a"), train("02:40", "b"), train("03:20", "c")]).rows[2], ["In the next hour", "2"]);
});
