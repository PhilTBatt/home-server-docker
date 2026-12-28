import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { createStationBoards, mostAsksAnHour, mostStationsKept, readStationBoard, resolveStation, shownKeptMs, stationBoardRows, stationBoardUrl, stationKeptMs, type StationBoards } from "./board.js";
import { departuresPage, departuresRows, departuresWallPage } from "./page.js";
import { readStationShow, stationRoutes, stationWallOff, type StationShowBy } from "./routes.js";
import { readStationBoards, readStationNames, type StationBoardSettings } from "./settings.js";

const settings: StationBoardSettings = { key: "test-rail-key", boardUrl: "https://api1.raildata.org.uk/test-board", names: [{ name: "Alpha", crs: "AAA" }, { name: "Beta Town", crs: "BBB" }], home: "HOM" };

const sample = {
  generatedAt: "2026-11-22T07:50:12.000Z",
  locationName: "Gamma",
  crs: "GGG",
  platformAvailable: true,
  nrccMessages: [{ Value: "Disruption between <a href=\"x\">Gamma &amp; Delta</a>." }],
  trainServices: [
    { std: "08:14", etd: "On time", platform: "16", operator: "Made Up Rail", isCancelled: false, destination: [{ locationName: "Delta", crs: "DDD", via: "via Epsilon" }] },
    { std: "08:20", etd: "08:31", platform: null, isCancelled: false, delayReason: "a fault", destination: [{ locationName: "Zeta", crs: "ZZZ" }, { locationName: "Eta", crs: "EEE" }] },
    { std: "08:25", etd: "Cancelled", isCancelled: true, cancelReason: "a shortage of staff", destination: { location: [{ locationName: "Theta" }] } },
    { std: "08:30", etd: "Ontime", platform: "2" },
    { std: "x", etd: "On time" },
  ],
  busServices: [{}, {}],
};

function fetcherOf(body: unknown, asked: string[] = [], status = 200): typeof fetch {
  return (async (url: string) => (asked.push(url), new Response(JSON.stringify(body), { status }))) as typeof fetch;
}

test("any station's board is there once the train times' key and board address are, whatever a line left for STATION_BOARDS says, and takes a short list of names", () => {
  const rail = { key: "k", boardUrl: "https://api1.raildata.org.uk/b", home: "HOM" };
  for (const env of [{}, { RAIL_DATA_KEY: "k" }, { TRAINS_BOARD_URL: "https://api1.raildata.org.uk/b" }, { RAIL_DATA_KEY: "k", TRAINS_BOARD_URL: "" }] as Record<string, string>[]) for (const left of ["on", "off", "yes"]) assert.deepEqual(readStationBoards({ ...env, STATION_BOARDS: left }, rail), { settings: null, notAllowed: [] }, "off, and never an error, until both are set");
  for (const left of ["on", "off", "yes", undefined]) assert.equal(readStationBoards({ RAIL_DATA_KEY: "k", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/b", STATION_BOARDS: left }, rail).settings?.key, "k", `${left}`);
  const on = readStationBoards({ RAIL_DATA_KEY: "k", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/b", STATION_BOARD_NAMES: "Alpha:AAA, Beta  Town :BBB" }, rail);
  assert.deepEqual(on, { settings: { key: "k", boardUrl: "https://api1.raildata.org.uk/b", names: [{ name: "Alpha", crs: "AAA" }, { name: "Beta Town", crs: "BBB" }], home: "HOM" }, notAllowed: [] });
  assert.equal(readStationBoards({ RAIL_DATA_KEY: "k", TRAINS_BOARD_URL: "x" }, { ...rail, home: "" }).settings?.home, "");
  assert.equal(readStationBoards({ RAIL_DATA_KEY: "k", TRAINS_BOARD_URL: "x" }, { ...rail, boardUrl: "" }).settings, null, "a board address the train settings refused gives no boards");
  assert.equal(readStationBoards({ STATION_BOARD_NAMES: "nope" }, rail).notAllowed.length, 1, "a bad list is refused even while off");
});

test("station names are name:CODE pairs, each name once, with a strict code and plain words", () => {
  assert.deepEqual(readStationNames(""), []);
  assert.deepEqual(readStationNames("Alpha:AAA"), [{ name: "Alpha", crs: "AAA" }]);
  for (const bad of ["Alpha", "Alpha:aaa", "Alpha:AAAA", "Alpha:AA1", "Alpha:AAA:BBB", ":AAA", "1st:AAA", "Al<b>:AAA", "Alpha:AAA,alpha:BBB", `${"A".repeat(41)}:AAA`, Array.from({ length: 31 }, (_unused, i) => `Place ${i}:AAA`).join(",")]) assert.equal(readStationNames(bad), null, bad);
  assert.deepEqual(readStationNames("St. Alpha's (Low Level) & Co-op:AAA"), [{ name: "St. Alpha's (Low Level) & Co-op", crs: "AAA" }]);
});

test("a station is asked for by its three-letter code in any case, or by a listed name, and nothing else", () => {
  assert.deepEqual(resolveStation("ggg", settings.names), { crs: "GGG" });
  assert.deepEqual(resolveStation(" GGG ", settings.names), { crs: "GGG" });
  assert.deepEqual(resolveStation("beta   town", settings.names), { crs: "BBB" });
  assert.deepEqual(resolveStation("Alpha station", settings.names), { crs: "AAA" });
  for (const bad of ["GG", "GGGG", "G1G", "../", "G G", "Gamma", "", "AAA?x", "\u0410AA", "a\u00df", "\u00dfa"]) assert.deepEqual(resolveStation(bad, settings.names), { why: "unknown", names: ["Alpha", "Beta Town"] }, bad);
  assert.deepEqual(resolveStation("a".repeat(61), settings.names), { why: "unknown", names: ["Alpha", "Beta Town"] });
});

test("the board's address is the train times' address and the code, with only the rows asked: no new address", () => {
  assert.equal(stationBoardUrl("https://api1.raildata.org.uk/test-board", "GGG"), "https://api1.raildata.org.uk/test-board/GGG?numRows=10");
  assert.equal(stationBoardRows, 10);
  for (const bad of ["ggg", "GG", "GGGG", "G/G", "../"]) assert.throws(() => stationBoardUrl("https://api1.raildata.org.uk/test-board", bad), { message: "a station code is three capital letters" });
});

test("a station's board gives its name, each train's times, platform, where it's going and by where, and the messages as plain text", () => {
  const board = readStationBoard(sample, "GGG", new Date("2026-11-22T07:51:00.000Z"));
  assert.deepEqual(board, {
    station: "GGG",
    name: "Gamma",
    at: "2026-11-22T07:50:12.000Z",
    departures: [
      { due: "08:14", expected: "On time", platform: "16", destination: "Delta", via: "via Epsilon", operator: "Made Up Rail", cancelled: false, reason: null },
      { due: "08:20", expected: "08:31", platform: null, destination: "Zeta & Eta", via: null, operator: null, cancelled: false, reason: "a fault" },
      { due: "08:25", expected: "Cancelled", platform: null, destination: "Theta", via: null, operator: null, cancelled: true, reason: "a shortage of staff" },
      { due: "08:30", expected: "On time", platform: "2", destination: null, via: null, operator: null, cancelled: false, reason: null },
    ],
    buses: 2,
    messages: ["Disruption between Gamma & Delta."],
    platforms: true,
  });
  assert.equal(readStationBoard({ crs: "GGG" }, "GGG", new Date("2026-11-22T07:51:00.000Z")).at, "2026-11-22T07:51:00.000Z");
  assert.equal(readStationBoard({ crs: "GGG", trainServices: Array.from({ length: 14 }, () => ({ std: "09:00", etd: "On time" })) }, "GGG", new Date()).departures.length, 10);
});

test("a reply that isn't that station's board is an error, so a board never shows under the wrong name", () => {
  for (const body of [null, [], "x", {}, { generatedAt: "2026-11-22T07:50:12Z" }, { crs: "AAA", trainServices: [] }]) assert.throws(() => readStationBoard(body, "GGG", new Date()), JSON.stringify(body));
  assert.throws(() => readStationBoard({ crs: "GGG", trainServices: "lots" }, "GGG", new Date()), { message: "the reply's trains weren't a list" });
});

test("boards are asked with the key in its header, kept 30 seconds per station and shared, and the log holds numbers and outcome words only", async () => {
  const asked: string[] = [];
  const lines: Record<string, unknown>[] = [];
  let at = 1_000_000;
  const headers: unknown[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => (asked.push(url), headers.push(init?.headers), new Response(JSON.stringify(sample), { status: 200 }))) as typeof fetch;
  const boards = createStationBoards(settings, { fetcher, clock: () => at, log: (facts) => lines.push(facts) });
  const [one, two] = await Promise.all([boards.read("GGG"), boards.read("GGG")]);
  assert.ok("board" in one && "board" in two);
  assert.deepEqual(asked, ["https://api1.raildata.org.uk/test-board/GGG?numRows=10"]);
  assert.deepEqual(headers[0], { "x-apikey": "test-rail-key", accept: "application/json" });
  at += stationKeptMs - 1;
  await boards.read("GGG");
  assert.equal(asked.length, 1);
  at += 1;
  await boards.read("GGG");
  assert.equal(asked.length, 2);
  const words = JSON.stringify(lines);
  for (const secret of ["GGG", "Gamma", "Delta", "test-rail-key", "raildata"]) assert.ok(!words.includes(secret), secret);
  assert.deepEqual(Object.keys(lines[0]).sort(), ["asksThisHour", "kept", "messages", "ms", "outcome", "trains"]);
});

test("a failed board says why without the key, and is kept as briefly as an answer", async () => {
  const lines: Record<string, unknown>[] = [];
  const boards = createStationBoards(settings, { fetcher: fetcherOf({ fault: "x" }, [], 401), clock: () => 5, log: (facts) => lines.push(facts) });
  const read = await boards.read("GGG");
  assert.ok(!("board" in read));
  assert.equal(read.why, "failed");
  assert.match(read.error, /refused the key/);
  assert.ok(!read.error.includes("test-rail-key"));
  assert.equal(lines[0].outcome, "failed");
  const wrong = await createStationBoards(settings, { fetcher: fetcherOf(sample), clock: () => 5 }).read("AAA");
  assert.ok(!("board" in wrong) && /that station's/.test(wrong.error));
  assert.deepEqual(await boards.read("ggg"), { why: "failed", error: "a station code is three capital letters" });
});

test("at most 240 boards are asked in an hour, whoever asks, and the newest stations are kept", async () => {
  const asked: string[] = [];
  let at = 10_000_000;
  const boards = createStationBoards(settings, { fetcher: fetcherOf(sample, asked), clock: () => at });
  const code = (n: number) => String.fromCharCode(65 + (n % 26), 65 + (Math.floor(n / 26) % 26), 65 + Math.floor(n / 676));
  for (let n = 0; n < mostAsksAnHour; n += 1) await boards.read(code(n));
  assert.equal(asked.length, mostAsksAnHour);
  const refused = await boards.read("ZZZ");
  assert.deepEqual(refused, { why: "busy", error: "the hub has already asked for 240 boards in the last hour, so try again later" });
  assert.equal(asked.length, mostAsksAnHour);
  await boards.read(code(mostAsksAnHour - 1));
  assert.equal(asked.length, mostAsksAnHour, "a kept board is still given");
  await boards.read(code(0));
  assert.equal(asked.length, mostAsksAnHour, "an older one isn't asked again while the hour is full");
  at += 3_600_000;
  await boards.read("ZZZ");
  assert.equal(asked.length, mostAsksAnHour + 1);
  assert.equal(mostStationsKept, 8);
});

test("only the newest few stations' boards are kept in memory", async () => {
  const asked: string[] = [];
  const boards = createStationBoards(settings, { fetcher: fetcherOf(sample, asked), clock: () => 50 });
  for (const crs of ["AAA", "BBB", "CCC", "DDD", "EEE", "FFF", "GGG", "HHH", "III"]) await boards.read(crs);
  await boards.read("III");
  assert.equal(asked.length, 9);
  await boards.read("AAA");
  assert.equal(asked.length, 10, "the oldest of nine was let go");
});

test("the board shown on the wall is the one last asked for, for 15 minutes, then home's, and never home's in guest mode", () => {
  let at = 0;
  const boards = createStationBoards(settings, { fetcher: fetcherOf(sample), clock: () => at });
  assert.equal(boards.shown(false), "HOM");
  assert.equal(boards.shown(true), null);
  boards.show("GGG");
  boards.show("nope");
  assert.equal(boards.shown(true), "GGG");
  at += shownKeptMs - 1;
  assert.equal(boards.shown(false), "GGG");
  at += 1;
  assert.equal(boards.shown(false), "HOM");
  assert.equal(createStationBoards({ ...settings, home: "" }).shown(false), null);
  assert.equal(createStationBoards({ ...settings, home: "" }).home(), null);
});

test("the wall's page has the station's name and up to eight rows, with no reasons or messages, only their count", () => {
  const board = readStationBoard({ ...sample, trainServices: Array.from({ length: 10 }, (_unused, i) => ({ ...sample.trainServices[1], std: `09:0${i}` })) }, "GGG", new Date());
  const page = departuresPage("GGG", { board }, new Date("2026-11-22T08:00:00.000Z"));
  assert.equal(page.state, "ok");
  assert.equal(page.name, "Gamma");
  assert.equal(page.rows.length, departuresRows);
  assert.deepEqual(page.rows[0], { due: "09:00", destination: "Zeta & Eta", via: null, platform: null, expected: "08:31", cancelled: false });
  assert.equal(page.messages, 1);
  assert.ok(!JSON.stringify(page).includes("fault"));
  assert.ok(!JSON.stringify(page).includes("Disruption"));
  const now = new Date("2026-11-22T08:00:00.000Z");
  assert.deepEqual(departuresPage(null, null, now), { kind: "departures", state: "none", station: null, name: null, at: now.toISOString(), rows: [], buses: 0, messages: 0 });
  assert.equal(departuresPage("GGG", { why: "busy", error: "x" }, now).state, "busy");
  assert.deepEqual(departuresPage("GGG", { why: "failed", error: "secret words" }, now), { kind: "departures", state: "failed", station: "GGG", name: null, at: now.toISOString(), rows: [], buses: 0, messages: 0 });
  assert.equal(departuresPage("GGG", { board: { ...board, departures: [{ ...board.departures[0], destination: null }] } }, now).rows[0].destination, "See the station's board");
});

test("the wall's page reads only the station shown, and nothing in guest mode with none shown", async () => {
  const asked: string[] = [];
  const boards = createStationBoards(settings, { fetcher: fetcherOf({ ...sample, crs: "HOM" }, asked), clock: () => 1 });
  assert.equal((await departuresWallPage(boards, true, new Date())).state, "none");
  assert.equal(asked.length, 0);
  assert.equal((await departuresWallPage(boards, false, new Date())).state, "ok");
  assert.deepEqual(asked, ["https://api1.raildata.org.uk/test-board/HOM?numRows=10"]);
});

test("a show asks for a station and an optional by, strictly", () => {
  assert.deepEqual(readStationShow({ station: "GGG" }), { station: "GGG", by: "words" });
  assert.deepEqual(readStationShow({ station: "Alpha", by: "jarvis" }), { station: "Alpha", by: "jarvis" });
  for (const bad of [null, [], "GGG", {}, { station: "" }, { station: " " }, { station: 5 }, { station: "GGG", by: "wand" }, { station: "GGG", extra: 1 }, { station: "a".repeat(61) }]) assert.equal(readStationShow(bad), null, JSON.stringify(bad));
});

async function appWith(boards: StationBoards | undefined, openWall?: (by: StationShowBy, tab: string) => "opened" | "private", own?: { from: string; to: string; change: string | null }) {
  const app = Fastify();
  await app.register(stationRoutes, { prefix: "/stations", boards, openWall, own });
  return app;
}

test("with the switch off every route is a 404 saying which switch", async () => {
  const app = await appWith(undefined);
  for (const [method, url] of [["GET", "/stations"], ["GET", "/stations/board?station=GGG"], ["POST", "/stations/show"]] as const) {
    const reply = await app.inject({ method, url, ...(method === "POST" ? { payload: { station: "GGG" } } : {}) });
    assert.equal(reply.statusCode, 404);
    assert.match(reply.json().error, /switched off: they need RAIL_DATA_KEY and TRAINS_BOARD_URL/);
  }
});

test("GET /stations/board gives any station's board by code or listed name, and refuses anything else", async () => {
  const asked: string[] = [];
  const app = await appWith(createStationBoards(settings, { fetcher: fetcherOf(sample, asked) }));
  const reply = await app.inject({ method: "GET", url: "/stations/board?station=ggg" });
  assert.equal(reply.statusCode, 200);
  assert.equal(reply.json().name, "Gamma");
  assert.equal(reply.headers["cache-control"], "no-store");
  assert.equal((await app.inject({ method: "GET", url: "/stations/board?station=Nowhere" })).statusCode, 400);
  assert.deepEqual((await app.inject({ method: "GET", url: "/stations/board?station=Nowhere" })).json().names, ["Alpha", "Beta Town"]);
  assert.equal((await app.inject({ method: "GET", url: "/stations/board" })).statusCode, 400);
  assert.equal((await app.inject({ method: "GET", url: "/stations/board?station=G%2FG" })).statusCode, 400);
  assert.equal((await app.inject({ method: "GET", url: "/stations/board?station=Beta%20Town" })).statusCode, 502, "the stand-in answers GGG's board, which isn't BBB's");
  assert.deepEqual(asked, ["https://api1.raildata.org.uk/test-board/GGG?numRows=10", "https://api1.raildata.org.uk/test-board/BBB?numRows=10"]);
  const list = await app.inject({ method: "GET", url: "/stations" });
  assert.deepEqual(list.json(), { names: [{ name: "Alpha", crs: "AAA" }, { name: "Beta Town", crs: "BBB" }], home: true, wall: false, favourites: { chosen: false, most: 4, list: [] } });
});

test("a failed or refused board is a 502 or a 429 with the reason in plain words", async () => {
  const failing = await appWith(createStationBoards(settings, { fetcher: fetcherOf({}, [], 500) }));
  const failed = await failing.inject({ method: "GET", url: "/stations/board?station=GGG" });
  assert.equal(failed.statusCode, 502);
  assert.equal(failed.json().error, "Couldn't get the departure board: the board replied 500");
  const busy: StationBoards = { ...createStationBoards(settings), read: async () => ({ why: "busy", error: "too many" }) };
  assert.equal((await (await appWith(busy)).inject({ method: "GET", url: "/stations/board?station=GGG" })).statusCode, 429);
});

test("POST /stations/show reads the board first, then opens the departures page as whoever asked, and refuses while private", async () => {
  const opened: StationShowBy[] = [];
  let mode: "opened" | "private" = "opened";
  const boards = createStationBoards(settings, { fetcher: fetcherOf(sample) });
  const app = await appWith(boards, (by) => (opened.push(by), mode));
  const reply = await app.inject({ method: "POST", url: "/stations/show", payload: { station: "GGG", by: "jarvis" } });
  assert.equal(reply.statusCode, 200);
  assert.deepEqual(reply.json(), { shown: "GGG", name: "Gamma", trains: 4, seconds: 120 });
  assert.deepEqual(opened, ["jarvis"]);
  assert.equal(boards.shown(true), "GGG");
  mode = "private";
  assert.equal((await app.inject({ method: "POST", url: "/stations/show", payload: { station: "GGG" } })).statusCode, 403);
  assert.deepEqual(opened, ["jarvis", "words"]);
  assert.equal((await app.inject({ method: "POST", url: "/stations/show", payload: { station: "GGG", by: "phone" } })).statusCode, 400);
  assert.equal((await app.inject({ method: "POST", url: "/stations/show", payload: { station: "Nowhere" } })).statusCode, 400);
  assert.equal(opened.length, 2, "nothing opened for a station that isn't one");
  const noWall = await appWith(boards);
  const off = await noWall.inject({ method: "POST", url: "/stations/show", payload: { station: "GGG" } });
  assert.equal(off.statusCode, 404);
  assert.deepEqual(off.json(), stationWallOff);
  const failing = await appWith(createStationBoards(settings, { fetcher: fetcherOf({}, [], 500) }), (by) => (opened.push(by), "opened"));
  assert.equal((await failing.inject({ method: "POST", url: "/stations/show", payload: { station: "GGG" } })).statusCode, 502);
  assert.equal(opened.length, 2, "a board that can't be read isn't put up");
});

test("the request log never holds the station asked for, since it's in the address, and the read's own line holds numbers and words only", async () => {
  const lines: string[] = [];
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => void lines.push(line) } } });
  const boards = createStationBoards(settings, { fetcher: fetcherOf(sample), log: (facts, line) => app.log.info({ stations: facts }, line) });
  await app.register(stationRoutes, { prefix: "/stations", boards, openWall: () => "opened" });
  await app.inject({ method: "GET", url: "/stations/board?station=GGG" });
  await app.inject({ method: "GET", url: "/stations/board?station=Beta%20Town" });
  await app.inject({ method: "POST", url: "/stations/show", payload: { station: "GGG", by: "jarvis" } });
  const logged = lines.join("\n");
  assert.ok(lines.length >= 3, "the reads and the show are logged");
  for (const words of ["GGG", "Beta", "Gamma", "station=", "test-rail-key"]) assert.ok(!logged.includes(words), words);
  assert.match(logged, /"outcome":"ok"/);
  assert.match(logged, /"by":"jarvis","opened":"opened"/);
});

test("a replacement bus says it is one, with no platform, whether it's listed with the trains or beside them", () => {
  const read = readStationBoard({ ...sample, trainServices: [{ std: "08:14", etd: "On time", platform: "BUS", destination: [{ locationName: "Delta" }] }, { std: "08:20", etd: "On time", platform: "2" }], busServices: [{ std: "08:30", etd: "08:35", platform: "1", serviceType: "bus", destination: [{ locationName: "Zeta" }] }] }, "GGG", new Date());
  assert.deepEqual(read.departures.map((one) => [one.due, one.platform, one.bus]), [["08:14", null, true], ["08:20", "2", undefined]]);
  assert.deepEqual(read.busDepartures?.map((one) => [one.due, one.expected, one.platform, one.destination, one.bus]), [["08:30", "08:35", null, "Zeta", true]]);
  assert.equal(read.buses, 1);
  assert.equal(readStationBoard(sample, "GGG", new Date()).busDepartures, undefined);
});

test("a station asked for opens on its own tab when it's one of his, and on Another station when it isn't", async () => {
  const tabs: string[] = [];
  const boards = createStationBoards(settings, { fetcher: (async (url: string) => new Response(JSON.stringify({ ...sample, crs: /\/([A-Z]{3})\?/.exec(url)?.[1] }))) as typeof fetch });
  const app = await appWith(boards, (_by, tab) => (tabs.push(tab), "opened"), { from: "AAA", change: "BBB", to: "GGG" });
  for (const station of ["AAA", "BBB", "GGG", "ZZZ"]) assert.equal((await app.inject({ method: "POST", url: "/stations/show", payload: { station } })).statusCode, 200);
  assert.deepEqual(tabs, ["departures", "stationtwo", "stationthree", "anystation"]);
});
