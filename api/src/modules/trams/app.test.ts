import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { clockText, londonNow } from "../trains/alerts.js";
import type { LeaveNudge } from "../trains/leave.js";
import type { TramsView } from "./board.js";
import { noStops, type TramTimetable } from "./timetable.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "on", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", RAIL_DATA_KEY: "test-rail-key", TRAINS_FROM: "AAA", TRAINS_TO: "BBB", TRAINS_CHANGE_AT: "CCC", TRAINS_CHANGE_MINUTES: "3", RAIL_ARRIVALS_KEY: "test-arrivals-key", TRAINS_ARRIVALS_URL: "https://api1.raildata.org.uk/test-arrivals/GetArrBoardWithDetails", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/test-board/GetDepartureBoard" };
const trams = { TRAMS: "on", TFGM_KEY: "test-tram-key-0123456789", TRAMS_FROM: "Example Square", TRAMS_TO: "Example Quay" };
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const startedAt = londonNow(new Date()).minutes;
const later = (minutes: number) => clockText(startedAt + minutes);

function railBoards() {
  const arrivals = { crs: "CCC", locationName: "Gamma", filterLocationName: "Alpha", trainServices: [{ sta: later(30), eta: "On time", platform: "8", previousCallingPoints: [{ callingPoint: [{ locationName: "Alpha", crs: "AAA", st: later(5), et: "On time" }] }] }] };
  const departures = { crs: "CCC", filterLocationName: "Beta", trainServices: [{ std: later(40), etd: "On time", platform: "4", subsequentCallingPoints: [{ callingPoint: [{ locationName: "Beta", crs: "BBB", st: later(60), et: "On time" }] }] }] };
  return mock.method(globalThis, "fetch", async (url: string | URL | Request) => Response.json(String(url).includes("arrivals") ? arrivals : departures));
}

function tramsView(): TramsView {
  const tram = (minutes: number) => ({ leaves: later(minutes), inMinutes: minutes, destination: "Example Quay", platform: null, status: "due" as const, carriages: null });
  return { at: new Date().toISOString(), change: 8, out: { from: "Example Square", to: "Example Quay", trams: [tram(64), tram(70)], message: null, updated: null, stale: false }, home: { from: "Example Quay", to: "Example Square", trams: [], message: null, updated: null, stale: false } };
}

test("with TRAMS off, GET /trams is a 404, and the train times, the wall's train page and the leave view have no tram part at all", async () => {
  const fetchMock = railBoards();
  try {
    const config = readConfig(fewest);
    const app = await buildApp({ logger: false, config });
    assert.deepEqual([(await app.inject({ method: "GET", url: "/trams", headers: hub })).statusCode], [404]);
    const trains = (await app.inject({ method: "GET", url: "/trains", headers: hub })).json();
    assert.equal(trains.journeys.length, 1);
    assert.equal("tram" in trains.journeys[0], false);
    const page = (await app.inject({ method: "GET", url: "/wall/pages/train", cookies: { wall_token: fewest.WALL_TOKEN } })).json();
    assert.equal("tram" in page.details.rows[0], false);
  } finally {
    fetchMock.mock.restore();
  }
});

test("with TRAMS on, each journey gets the tram after the train with the minutes to change, the wall's train rows and the leave view too, and the wall's token can't read GET /trams", async () => {
  const fetchMock = railBoards();
  try {
    const config = readConfig({ ...fewest, ...trams });
    let asked = 0;
    const view = tramsView();
    const leaveView = { state: "waiting" as const, day: "2026-12-01", usual: later(5), train: later(5), expected: later(5), platform: null, usualCancelled: false, leaveAt: later(0), lastCall: null, stoppedBy: null, board: "live" as const };
    const nudge: LeaveNudge = { see: () => {}, tick: async () => "waiting", stop: () => {}, watchHome: () => {}, load: async () => {}, view: () => leaveView, timer: () => null };
    const on = { ...config, leave: { nudge: true, train: later(5), walk: 12, spare: 0, link: null }, features: { ...config.features, trainAlerts: true } };
    const app = await buildApp({ logger: false, config: on, trams: async () => (asked++, view), leave: nudge });
    const read = await app.inject({ method: "GET", url: "/trams", headers: hub });
    assert.deepEqual([read.statusCode, read.json()], [200, view]);
    for (const auth of [{ headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } }, { cookies: { wall_token: fewest.WALL_TOKEN } }, {}]) assert.equal((await app.inject({ method: "GET", url: "/trams", ...auth })).statusCode, 401);
    const trains = (await app.inject({ method: "GET", url: "/trains", headers: hub })).json();
    assert.deepEqual(trains.journeys[0].tram, { leaves: later(70), inMinutes: 70, destination: "Example Quay", platform: null, catch: 10, tight: false });
    const page = (await app.inject({ method: "GET", url: "/wall/pages/train", cookies: { wall_token: fewest.WALL_TOKEN } })).json();
    assert.deepEqual(page.details.rows[0].tram, { leaves: later(70), platform: null, minutes: 10, tight: false });
    const leave = (await app.inject({ method: "GET", url: "/trains/leave", headers: hub })).json();
    assert.deepEqual(leave, { ...leaveView, tram: trains.journeys[0].tram });
    assert.ok(asked >= 1);
  } finally {
    fetchMock.mock.restore();
  }
});

test("with TRAM_TIMETABLE on and no key, GET /trams, the journeys, the wall's train rows and GET /trams/stops come from the timetable, each tram marked scheduled; with it off GET /trams/stops is a 404", async () => {
  const fetchMock = railBoards();
  try {
    const off = await buildApp({ logger: false, config: readConfig({ ...fewest, ...trams }), trams: async () => tramsView() });
    assert.equal((await off.inject({ method: "GET", url: "/trams/stops", headers: hub })).statusCode, 404);
    const config = readConfig({ ...fewest, TRAM_TIMETABLE: "on", TRAMS_FROM: "Example Square", TRAMS_TO: "Example Quay" });
    assert.ok(config.trams === undefined && config.tramTimetable !== undefined);
    const plain = tramsView();
    const view: TramsView = { ...plain, out: { ...plain.out, scheduled: true }, home: { ...plain.home, scheduled: true }, scheduled: true, timetable: { built: "2026-11-30T03:00:00.000Z", runsUntil: "2026-12-31", tried: null, failed: null } };
    const timetable: TramTimetable = { refresh: async () => false, view: async () => view, stops: async () => ["Example Quay", "Example Square"] };
    const app = await buildApp({ logger: false, config, tramTimetable: timetable });
    const read = await app.inject({ method: "GET", url: "/trams", headers: hub });
    assert.deepEqual([read.statusCode, read.json()], [200, view]);
    const stops = await app.inject({ method: "GET", url: "/trams/stops", headers: hub });
    assert.deepEqual([stops.statusCode, stops.json()], [200, { stops: ["Example Quay", "Example Square"] }]);
    assert.equal((await app.inject({ method: "GET", url: "/trams/stops", cookies: { wall_token: fewest.WALL_TOKEN } })).statusCode, 401);
    const trains = (await app.inject({ method: "GET", url: "/trains", headers: hub })).json();
    assert.deepEqual(trains.journeys[0].tram, { leaves: later(70), inMinutes: 70, destination: "Example Quay", platform: null, catch: 10, tight: false, scheduled: true });
    const page = (await app.inject({ method: "GET", url: "/wall/pages/train", cookies: { wall_token: fewest.WALL_TOKEN } })).json();
    assert.deepEqual(page.details.rows[0].tram, { leaves: later(70), platform: null, minutes: 10, tight: false, scheduled: true });
    const none: TramTimetable = { ...timetable, view: async () => ({ ...view, out: { ...view.out, trams: [] } }) };
    const empty = await buildApp({ logger: false, config, tramTimetable: none });
    const emptyTrains = (await empty.inject({ method: "GET", url: "/trains", headers: hub })).json();
    assert.deepEqual([emptyTrains.journeys[0].tram, emptyTrains.journeys[0].tramScheduled], [null, true]);
    const emptyPage = (await empty.inject({ method: "GET", url: "/wall/pages/train", cookies: { wall_token: fewest.WALL_TOKEN } })).json();
    assert.deepEqual([emptyPage.details.rows[0].tram, emptyPage.details.rows[0].tramScheduled], [null, true]);
    const bare = readConfig({ ...fewest, TRAM_TIMETABLE: "on" });
    const unset: TramTimetable = { ...timetable, view: async () => Promise.reject(new Error(noStops)) };
    const listing = await buildApp({ logger: false, config: bare, tramTimetable: unset });
    const said = await listing.inject({ method: "GET", url: "/trams", headers: hub });
    assert.deepEqual([said.statusCode, said.json()], [502, { error: `Couldn't get the tram times: ${noStops}` }]);
    assert.equal((await listing.inject({ method: "GET", url: "/trams/stops", headers: hub })).statusCode, 200);
    const connections = await buildApp({ logger: false, config: { ...config, connections: { on: true } }, tramTimetable: timetable });
    const list = (await connections.inject({ method: "GET", url: "/connections", headers: hub })).json();
    const tfgm = (list.connections as { id: string; on: boolean; switches: string[] }[]).find((one) => one.id === "tfgm");
    assert.deepEqual([tfgm?.on, tfgm?.switches], [true, ["TRAMS", "TRAM_TIMETABLE"]]);
  } finally {
    fetchMock.mock.restore();
  }
});
