import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../../app.js";
import { readConfig } from "../../../config.js";
import type { Modes } from "../../modes/modes.js";
import { createStationBoards } from "../../stations/board.js";
import type { LookPage } from "../types.js";

const settings = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const hub = { authorization: `Bearer ${settings.API_TOKEN}` };
const wall = { wall_token: settings.WALL_TOKEN };

test("Night sky and Departures answer the wall once they're open, his favourites come from the phone, and guests get no station of his", async () => {
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const config = readConfig({ ...settings, TRAINS: "on", RAIL_DATA_KEY: "not-a-key", TRAINS_FROM: "XAA", TRAINS_TO: "XBB", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/example/GetDepartureBoard", FORECAST_LATITUDE: "10.00", FORECAST_LONGITUDE: "20.00" });
  const names: Record<string, string> = { XAA: "Elmfield", XBB: "Stonebridge", XCC: "Lakeside" };
  const fetcher = (async (url: string) => {
    const crs = /\/([A-Z]{3})\?/.exec(url)?.[1] ?? "";
    return new Response(JSON.stringify({ crs, locationName: names[crs], trainServices: [] }));
  }) as typeof fetch;
  let kept: { crs: string; name: string }[] = [];
  const app = await buildApp({ logger: false, modes, config, spaceStation: { view: () => null, ready: async () => null }, stationBoards: createStationBoards(config.stationBoards as NonNullable<typeof config.stationBoards>, { fetcher }), stationFavourites: { list: async () => kept, set: async (list) => void (kept = [...list]) } });
  const ask = async (page: string) => app.inject({ method: "GET", url: `/wall/look/${page}`, cookies: wall });
  const open = async (page: string) => assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page, by: "words" } })).statusCode, 200, page);
  await open("sky");
  assert.deepEqual((await ask("sky")).json<LookPage>().tabs.map((tab) => tab.id), ["sky", "moon", "planets"], "no space station until a real file has been read");
  await open("departures");
  assert.deepEqual((await ask("departures")).json<LookPage>().tabs.map((tab) => tab.name), ["Elmfield", "Stonebridge", "Another station"], "his own train's until he picks");
  const picked = await app.inject({ method: "PUT", url: "/stations/favourites", headers: hub, payload: { stations: ["XCC"] } });
  assert.equal(picked.statusCode, 200);
  assert.equal((await app.inject({ method: "PUT", url: "/stations/favourites", cookies: wall, payload: { stations: ["XAA"] } })).statusCode, 401, "never the wall");
  assert.deepEqual((await ask("departures")).json<LookPage>().tabs.map((tab) => [tab.id, tab.name]), [["departures", "Lakeside"], ["anystation", "Another station"]]);
  mode = "guest";
  await open("departures");
  const guest = await ask("departures");
  assert.equal(guest.statusCode, 200);
  assert.deepEqual(guest.json<LookPage>().tabs.map((tab) => tab.id), ["anystation"]);
  assert.doesNotMatch(guest.body, /Lakeside|Elmfield|Stonebridge/);
  await open("sky");
  assert.equal((await ask("sky")).statusCode, 200);
  await app.close();
});
