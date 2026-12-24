import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../../app.js";
import { readConfig } from "../../../config.js";
import type { Forecast } from "../../forecast/types.js";
import { standInSettings } from "../../google/stand-in.js";
import type { Modes } from "../../modes/modes.js";
import type { GoogleParts } from "../../google/setup.js";
import { byDay, londonDay, monthStart, type CalendarEvent } from "../../google/calendar.js";
import type { LookPage } from "../types.js";

const settings = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const hub = { authorization: `Bearer ${settings.API_TOKEN}` };
const wall = { wall_token: settings.WALL_TOKEN };
const forecast: Forecast = { read: () => ({ on: true, chosen: "openmeteo", sources: [], summary: null, credit: "Weather data by Open-Meteo.com" }), compare: async () => ({ note: "", since: null, hoursCompared: 0, leads: [] }), refresh: async () => undefined, start: () => () => undefined };

function google(): GoogleParts {
  const read = () => {
    const today = londonDay(new Date());
    const event: CalendarEvent = { account: "a", title: "Dentist", start: `${today}T00:00:00.000Z`, end: `${today}T23:58:00.000Z`, allDay: false, kind: "event", tentative: false, location: null };
    return { source: { state: "ok" as const, why: null }, at: new Date().toISOString(), today, timeZone: "Europe/London" as const, accounts: [], events: [event] };
  };
  const calendar = {
    read: async () => ({ ...read(), days: byDay(read().events, read().today, 7) }),
    month: async () => ({ ...read(), month: read().today.slice(0, 7), days: byDay(read().events, monthStart(read().today), 42) }),
  };
  return { auth: { accounts: async () => [] }, calendar } as unknown as GoogleParts;
}

test("weather, the calendar and your trains answer the wall once they're open, and a guest gets no titles and no trains", async () => {
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const config = readConfig({ ...settings, TRAINS: "on", RAIL_DATA_KEY: "not-a-key", TRAINS_FROM: "XAA", TRAINS_TO: "XBB", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/example/GetDepartureBoard", FORECAST_LATITUDE: "10.00", FORECAST_LONGITUDE: "20.00" });
  const app = await buildApp({ logger: false, modes, config: { ...config, google: standInSettings, trains: { ...config.trains, boardUrl: "http://127.0.0.1:9/board" } }, forecast, google: google() });
  const ask = async (page: string, tab?: string) => app.inject({ method: "GET", url: `/wall/look/${page}${tab === undefined ? "" : `?tab=${tab}`}`, cookies: wall });
  const open = async (page: string) => assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page, by: "words" } })).statusCode, 200, page);
  await open("weather");
  assert.deepEqual((await ask("weather")).json<LookPage>().tabs.map((tab) => tab.id), ["weather"]);
  await open("calendar");
  const mine = await ask("calendar", "month");
  assert.match(mine.body, /Dentist/);
  assert.deepEqual(mine.json<LookPage>().tabs.filter((tab) => tab.of === undefined).map((tab) => tab.id), ["calendar", "month"]);
  await open("train");
  const failed = (await ask("train")).json<LookPage>();
  assert.deepEqual(failed.tabs.map((tab) => [tab.id, tab.body?.state]), [["train", "failed"], ["nexttrains", "failed"]]);
  mode = "guest";
  assert.notEqual((await ask("train")).statusCode, 200);
  await open("calendar");
  for (const tab of ["calendar", "month"]) {
    const guest = await ask("calendar", tab);
    assert.equal(guest.statusCode, 200);
    assert.doesNotMatch(guest.body, /Dentist/);
    assert.match(guest.body, /Busy/);
  }
  await app.close();
});
