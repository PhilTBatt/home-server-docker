import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { createStationBoards, mostAsksAnHour, shownKeptMs, stationTowardsUrl, towardsKeptMs, wholeRestMs } from "./board.js";
import { createStationFavourites, favouritesNow, ownStations, readFavouritesAsk, readFavouritesFile, type StationFavourites } from "./favourites.js";
import { stationRoutes } from "./routes.js";
import type { StationBoardSettings } from "./settings.js";

const settings: StationBoardSettings = { key: "test-rail-key", boardUrl: "https://api1.raildata.org.uk/test-board", names: [{ name: "Alpha", crs: "AAA" }], home: "HOM" };
const own = { from: "HOM", change: "MID", to: "WRK" };
const placeNames: Record<string, string> = { HOM: "Elmfield", MID: "Millbank", WRK: "Stonebridge", LAK: "Lakeside", AAA: "Alpha Central" };

function standIn(asked: string[] = [], options: { fails?: (url: string) => boolean; times?: string[] } = {}): typeof fetch {
  return (async (url: string) => {
    asked.push(url);
    if (options.fails?.(url) === true) return new Response("{}", { status: 500 });
    const crs = /\/([A-Z]{3})\?/.exec(url)?.[1] ?? "";
    return new Response(JSON.stringify({ crs, locationName: placeNames[crs] ?? crs, generatedAt: "2026-05-12T17:24:00.000Z", trainServices: (options.times ?? ["18:27", "18:34"]).map((std) => ({ std, etd: "On time", destination: [{ locationName: "City" }] })) }));
  }) as typeof fetch;
}

async function folder(t: TestContext): Promise<string> {
  const made = await mkdtemp(join(tmpdir(), "favourites-"));
  t.after(() => rm(made, { recursive: true, force: true }));
  return join(made, "data", "station-favourites.json");
}

async function serve(favourites: StationFavourites | undefined, caller: Caller, asked: string[] = [], options: Parameters<typeof standIn>[1] = {}) {
  const app = Fastify();
  app.addHook("onRequest", async (request) => {
    request.caller = caller;
  });
  await app.register(stationRoutes, { prefix: "/stations", boards: createStationBoards(settings, { fetcher: standIn(asked, options), clock: () => 1_000 }), favourites, own });
  return app;
}

test("the file is read strictly: four at most, each station once, a code and a plain name, and nothing else in it", () => {
  const one = { crs: "LAK", name: "Lakeside" };
  assert.deepEqual(readFavouritesFile(JSON.stringify({ favourites: [one] })), [one]);
  assert.deepEqual(readFavouritesFile('{"favourites":[]}'), []);
  const five = ["AAA", "BBB", "CCC", "DDD", "EEE"].map((crs) => ({ crs, name: crs }));
  for (const bad of ["", "[]", "{}", JSON.stringify({ favourites: [one, one] }), JSON.stringify({ favourites: five }), JSON.stringify({ favourites: [one], more: 1 }), JSON.stringify({ favourites: [{ ...one, crs: "lak" }] }), JSON.stringify({ favourites: [{ ...one, name: "<b>Lakeside</b>" }] }), JSON.stringify({ favourites: [{ ...one, name: "" }] }), JSON.stringify({ favourites: [{ ...one, name: "x".repeat(41) }] }), JSON.stringify({ favourites: [{ ...one, at: 1 }] }), " ".repeat(5000)]) assert.equal(readFavouritesFile(bad), null, bad.slice(0, 60));
});

test("what's sent is the whole list of codes, in order", () => {
  assert.deepEqual(readFavouritesAsk({ stations: ["LAK", "HOM"] }), ["LAK", "HOM"]);
  assert.deepEqual(readFavouritesAsk({ stations: [] }), []);
  assert.equal(readFavouritesAsk({ stations: ["AAA", "BBB", "CCC", "DDD", "EEE"] }), "too many");
  for (const bad of [null, [], {}, { stations: "LAK" }, { stations: ["lak"] }, { stations: ["LAK", "LAK"] }, { stations: [{ crs: "LAK" }] }, { stations: ["LAK"], by: "me" }]) assert.equal(readFavouritesAsk(bad), null, JSON.stringify(bad));
});

test("they're kept in one private file, written whole, and read back after a restart", async (t) => {
  const file = await folder(t);
  const store = createStationFavourites({ file });
  assert.deepEqual(await store.list(), []);
  await store.set([{ crs: "LAK", name: "Lakeside" }, { crs: "HOM", name: "Elmfield" }]);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal(await readFile(file, "utf8"), '{"favourites":[{"crs":"LAK","name":"Lakeside"},{"crs":"HOM","name":"Elmfield"}]}\n');
  assert.deepEqual((await createStationFavourites({ file }).list()).map((one) => one.crs), ["LAK", "HOM"]);
});

test("a file that can't be read is never written over, and his own trains' stations show meanwhile", async (t) => {
  const file = await folder(t);
  const store = createStationFavourites({ file });
  await store.set([]);
  await writeFile(file, '{"favourites":"oops"}');
  const notes: string[] = [];
  const again = createStationFavourites({ file, note: (facts) => notes.push(String(facts.event)) });
  const app = await serve(again, "login");
  const reply = await app.inject({ method: "PUT", url: "/stations/favourites", payload: { stations: ["LAK"] } });
  assert.equal(reply.statusCode, 500);
  assert.equal(await readFile(file, "utf8"), '{"favourites":"oops"}');
  assert.deepEqual((await app.inject({ method: "GET", url: "/stations" })).json().favourites, { chosen: false, most: 4, list: [{ crs: "HOM", name: "HOM" }, { crs: "MID", name: "MID" }, { crs: "WRK", name: "WRK" }], damaged: true });
  assert.deepEqual(notes, ["bad file"]);
});

test("forgetting them takes the file away, even one that can't be read, and his own trains' stations show again", async (t) => {
  const file = await folder(t);
  const notes: string[] = [];
  const store = createStationFavourites({ file, note: (facts) => notes.push(String(facts.event)) });
  await store.forget();
  assert.deepEqual(await store.list(), [], "with nothing saved there's nothing to take away");
  await store.set([{ crs: "LAK", name: "Lakeside" }]);
  await store.forget();
  await assert.rejects(stat(file), /ENOENT/);
  assert.deepEqual(await store.list(), []);
  assert.deepEqual(await favouritesNow(createStationBoards(settings, { fetcher: standIn() }), store, own), { chosen: false, most: 4, list: [{ crs: "HOM", name: "HOM" }, { crs: "MID", name: "MID" }, { crs: "WRK", name: "WRK" }] });
  await writeFile(file, '{"favourites":"oops"}');
  const bad = createStationFavourites({ file });
  await assert.rejects(bad.list());
  await bad.forget();
  await assert.rejects(stat(file), /ENOENT/);
  assert.deepEqual(await bad.list(), []);
  await bad.set([{ crs: "HOM", name: "Elmfield" }]);
  assert.deepEqual((await createStationFavourites({ file }).list()).map((one) => one.crs), ["HOM"], "and he can pick again afterwards");
  assert.deepEqual(notes, ["forgotten", "set", "forgotten"]);
});

test("a save that fails changes nothing", async (t) => {
  const file = await folder(t);
  const store = createStationFavourites({ file, save: async () => Promise.reject(new Error("full")) });
  const reply = await (await serve(store, "login")).inject({ method: "PUT", url: "/stations/favourites", payload: { stations: ["LAK"] } });
  assert.equal(reply.statusCode, 500);
  assert.match(reply.json().error, /nothing was changed/);
  assert.deepEqual(await store.list(), []);
});

test("before he picks any they're his own train's stations, the change only when there is one, each once", async () => {
  assert.deepEqual(ownStations(own), ["HOM", "MID", "WRK"]);
  assert.deepEqual(ownStations({ from: "HOM", change: null, to: "HOM" }), ["HOM"]);
  assert.deepEqual(ownStations({ from: "", change: null, to: "" }), []);
  const boards = createStationBoards(settings, { fetcher: standIn(), clock: () => 1 });
  await boards.read("HOM");
  assert.deepEqual((await favouritesNow(boards, undefined, own)).list[0], { crs: "HOM", name: "Elmfield" }, "a board that's been read gives its name");
  assert.deepEqual((await favouritesNow(boards, { list: async () => [{ crs: "LAK", name: "Lakeside" }], set: async () => undefined, forget: async () => undefined }, own)), { chosen: true, most: 4, list: [{ crs: "LAK", name: "Lakeside" }] });
});

test("a pick is saved with the board's own name, in his order, and a station already kept isn't asked for again", async (t) => {
  const asked: string[] = [];
  const store = createStationFavourites({ file: await folder(t) });
  const app = await serve(store, "login", asked);
  const first = await app.inject({ method: "PUT", url: "/stations/favourites", payload: { stations: ["LAK", "HOM"] } });
  assert.equal(first.statusCode, 200);
  assert.deepEqual(first.json(), { favourites: { chosen: true, most: 4, list: [{ crs: "LAK", name: "Lakeside" }, { crs: "HOM", name: "Elmfield" }] } });
  assert.equal(asked.length, 2);
  await app.inject({ method: "PUT", url: "/stations/favourites", payload: { stations: ["HOM", "LAK"] } });
  assert.equal(asked.length, 2);
  assert.deepEqual((await store.list()).map((one) => one.crs), ["HOM", "LAK"]);
  const emptied = await app.inject({ method: "PUT", url: "/stations/favourites", payload: { stations: [] } });
  assert.equal(emptied.json().favourites.chosen, false);
});

test("a station whose board doesn't answer can't be kept, a fifth is refused, and nothing changes either way", async (t) => {
  const store = createStationFavourites({ file: await folder(t) });
  const app = await serve(store, "hub", [], { fails: (url) => url.includes("ZZZ") });
  await app.inject({ method: "PUT", url: "/stations/favourites", payload: { stations: ["LAK"] } });
  const gone = await app.inject({ method: "PUT", url: "/stations/favourites", payload: { stations: ["LAK", "ZZZ"] } });
  assert.equal(gone.statusCode, 502);
  assert.match(gone.json().error, /^Nothing was changed/);
  const five = await app.inject({ method: "PUT", url: "/stations/favourites", payload: { stations: ["LAK", "AAA", "HOM", "MID", "WRK"] } });
  assert.deepEqual([five.statusCode, five.json().error], [409, "Four is the most"]);
  assert.equal((await app.inject({ method: "PUT", url: "/stations/favourites", payload: { stations: ["lak"] } })).statusCode, 400);
  assert.deepEqual((await store.list()).map((one) => one.crs), ["LAK"]);
});

test("only his phone and the hub's own token pick: Jarvis and the wall are refused before anything's read", async () => {
  for (const caller of ["jarvis", "wall", "none", "location"] as const) {
    const asked: string[] = [];
    let touched = 0;
    const app = await serve({ list: async () => (touched++, []), set: async () => void touched++, forget: async () => void touched++ }, caller, asked);
    const reply = await app.inject({ method: "PUT", url: "/stations/favourites", payload: { stations: ["LAK"] } });
    assert.equal(reply.statusCode, 403, caller);
    assert.deepEqual([asked.length, touched], [0, 0]);
  }
});

test("the whole board asks for 60 rows, and when that's refused the ten-row one is used and 60 isn't tried again for an hour", async () => {
  const asked: string[] = [];
  let at = 1_000_000;
  const good = createStationBoards(settings, { fetcher: standIn(asked, { times: Array.from({ length: 40 }, (_, i) => `18:${10 + i}`) }), clock: () => at });
  const read = await good.whole("LAK");
  assert.ok("board" in read && read.board.departures.length === 40);
  assert.deepEqual(asked, ["https://api1.raildata.org.uk/test-board/LAK?numRows=60"]);
  await good.whole("LAK");
  assert.equal(asked.length, 1);
  asked.length = 0;
  const strict = createStationBoards(settings, { fetcher: standIn(asked, { fails: (url) => url.includes("numRows=60") }), clock: () => at });
  assert.ok("board" in (await strict.whole("LAK")));
  at += 40_000;
  assert.ok("board" in (await strict.whole("LAK")));
  assert.deepEqual(asked.map((url) => url.split("?")[1]), ["numRows=60", "numRows=10", "numRows=10"]);
  at += wholeRestMs;
  await strict.whole("LAK");
  assert.equal(asked.at(-2)?.endsWith("numRows=60"), true);
  assert.deepEqual(await strict.whole("lak"), { why: "failed", error: "a station code is three capital letters" });
});

test("a station that isn't answering is asked for once at a time, not twice", async () => {
  const asked: string[] = [];
  let at = 1_000_000;
  const down = createStationBoards(settings, { fetcher: standIn(asked, { fails: () => true }), clock: () => at });
  for (let i = 0; i < 4; i++, at += 40_000) assert.equal("why" in (await down.whole("LAK")), true);
  assert.deepEqual(asked.map((url) => url.split("?")[1]), ["numRows=60", "numRows=10", "numRows=10", "numRows=10", "numRows=10"]);
});

test("trains towards one station are asked for every two minutes at most, with both codes strict, inside the same hourly count", async () => {
  const asked: string[] = [];
  let at = 1_000_000;
  const boards = createStationBoards(settings, { fetcher: standIn(asked), clock: () => at });
  await boards.towards("LAK", "HOM");
  at += towardsKeptMs - 1;
  await boards.towards("LAK", "HOM");
  assert.deepEqual(asked, ["https://api1.raildata.org.uk/test-board/LAK?numRows=10&filterCrs=HOM&filterType=to"]);
  at += 1;
  await boards.towards("LAK", "HOM");
  assert.equal(asked.length, 2);
  for (const bad of ["hom", "HOMX", "../"]) {
    assert.throws(() => stationTowardsUrl("https://api1.raildata.org.uk/test-board", "LAK", bad));
    assert.ok("why" in (await boards.towards("LAK", bad)));
  }
  assert.equal(asked.length, 2);
  assert.equal(boards.back(), null);
  const code = (n: number) => String.fromCharCode(65 + (n % 26), 65 + (Math.floor(n / 26) % 26), 88);
  for (let n = asked.length; n < mostAsksAnHour; n += 1) await boards.read(code(n));
  assert.equal(boards.back(), 1_000_000 + 3_600_000);
  const full = await boards.towards("LAK", "WRK");
  assert.equal("why" in full && full.why, "busy");
  assert.equal(asked.length, mostAsksAnHour);
});

test("the stations asked for today are remembered for the day only, newest first, with their next train only from a board already read", async () => {
  const asked: string[] = [];
  let at = Date.parse("2026-05-12T17:24:00Z");
  const boards = createStationBoards(settings, { fetcher: standIn(asked), clock: () => at });
  assert.deepEqual(boards.recent(), [{ crs: "AAA", name: "Alpha", at: null, next: null }]);
  await boards.read("LAK");
  boards.show("LAK");
  at += 60_000;
  await boards.read("WRK");
  boards.show("WRK");
  const count = asked.length;
  assert.deepEqual(boards.recent(), [{ crs: "WRK", name: "Stonebridge", at, next: "18:27" }, { crs: "LAK", name: "Lakeside", at: at - 60_000, next: "18:27" }, { crs: "AAA", name: "Alpha", at: null, next: null }]);
  at += 4 * 60_000;
  assert.equal(boards.recent()[0].next, null, "18:27 has gone by 18:29");
  assert.equal(asked.length, count, "the list never asks for a board");
  at += shownKeptMs;
  assert.equal(boards.recent()[0].next, null);
  at += 24 * 3_600_000;
  assert.deepEqual(boards.recent().map((one) => one.crs), ["AAA"]);
  assert.equal(boards.worked("LAK"), Date.parse("2026-05-12T17:24:00Z"));
  assert.equal(boards.nameOf("LAK"), "Lakeside");
  assert.equal(boards.nameOf("QQQ"), null);
});
