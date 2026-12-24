import assert from "node:assert/strict";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import { leftTitle } from "../privacy/stores.js";
import { createStationBoards } from "./board.js";
import { stationPrivateNow } from "./routes.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", PRIVACY: "on", PRIVACY_FORGET: "on" };
const trains = { TRAINS: "on", RAIL_DATA_KEY: "not-a-key", TRAINS_FROM: "XAA", TRAINS_TO: "XBB", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/example/GetDepartureBoard" };
const hub = { authorization: `Bearer ${env.API_TOKEN}` };
const phone = { hub_token: env.API_TOKEN };
const names: Record<string, string> = { XAA: "Elmfield", XBB: "Stonebridge", XCC: "Lakeside" };
const fetcher = (async (url: string) => {
  const crs = /\/([A-Z]{3})\?/.exec(url)?.[1] ?? "";
  return new Response(JSON.stringify({ crs, locationName: names[crs], generatedAt: "2026-05-12T17:24:00.000Z", trainServices: [{ std: "18:27", etd: "On time", destination: [{ locationName: "Stonebridge" }] }] }));
}) as typeof fetch;

async function appWith(t: TestContext, more: Record<string, string>, file: string) {
  const config = readConfig({ ...env, ...more });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const monthTally = { add: async () => {}, view: async () => ({ since: "2026-12-18", whole: false, counts: { mornings: 0, trains: 0, reminders: 0, bins: 0 } }), kept: async () => ({ items: 0, oldest: null }), forget: async () => {} };
  const app = await buildApp({ logger: false, config, modes, monthTally, opensFile: join(dirname(file), "app-opens.json"), stationFavouritesFile: file, ...(config.stationBoards === undefined ? {} : { stationBoards: createStationBoards(config.stationBoards, { fetcher }) }) });
  t.after(() => app.close());
  return Object.assign(app, { modes });
}

async function fileIn(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "station-privacy-"));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));
  return join(dir, "station-favourites.json");
}

type Row = { id: string; title: string; holds: string; place: string; items: number | null; unit: string; bytes: number | null; forget: string };
const rowOf = async (app: Awaited<ReturnType<typeof appWith>>): Promise<Row | undefined> => (await app.inject({ url: "/privacy", headers: hub })).json().stores.find((one: Row) => one.id === "station-favourites");

test("his favourite stations are under what the hub knows about him, counted, and forgotten from his phone", async (t) => {
  const file = await fileIn(t);
  const app = await appWith(t, trains, file);
  const empty = await rowOf(app);
  assert.deepEqual([empty?.title, empty?.place, empty?.items, empty?.unit, empty?.bytes, empty?.forget], ["Your favourite stations", "disk", 0, "stations", 0, "yes"]);
  assert.match(empty?.holds ?? "", /code and its name/);
  assert.equal((await app.inject({ method: "PUT", url: "/stations/favourites", cookies: phone, payload: { stations: ["XCC", "XBB"] } })).statusCode, 200);
  const two = await rowOf(app);
  assert.deepEqual([two?.items, (two?.bytes ?? 0) > 0], [2, true]);
  const token = await app.inject({ method: "POST", url: "/privacy/station-favourites/forget", headers: hub, payload: { yes: "station-favourites" } });
  assert.equal(token.statusCode, 403, "a token never forgets");
  assert.equal((await rowOf(app))?.items, 2);
  const done = await app.inject({ method: "POST", url: "/privacy/station-favourites/forget", cookies: phone, payload: { yes: "station-favourites" } });
  assert.deepEqual([done.statusCode, done.json().done, done.json().row.items, done.json().row.bytes], [200, "forgot", 0, 0]);
  await assert.rejects(stat(file), /ENOENT/);
  const after = (await app.inject({ url: "/stations", headers: hub })).json().favourites;
  assert.deepEqual([after.chosen, after.list.map((one: { crs: string }) => one.crs)], [false, ["XAA", "XBB"]], "and the stations of his own train show again");
});

test("with departures switched off a favourites file that's still there is listed as switched off and can be forgotten", async (t) => {
  const file = await fileIn(t);
  const app = await appWith(t, {}, file);
  assert.equal(await rowOf(app), undefined, "nothing saved, nothing listed");
  await writeFile(file, '{"favourites":[{"crs":"XCC","name":"Lakeside"}]}\n');
  const row = await rowOf(app);
  assert.deepEqual([row?.title, row?.items, row?.unit], [leftTitle("Your favourite stations"), 1, "files"]);
  assert.equal((await app.inject({ method: "POST", url: "/privacy/station-favourites/forget", cookies: phone, payload: { yes: "station-favourites" } })).statusCode, 200);
  await assert.rejects(stat(file), /ENOENT/);
});

test("with departures on the private list a station's board is refused to the wall while guests are here, and nothing opens", async (t) => {
  const screen = { wall_token: env.WALL_TOKEN };
  for (const [privatePages, guest, code] of [["departures", true, 403], ["departures", false, 200], ["", true, 200]] as const) {
    const app = await appWith(t, { ...trains, WALL_PRIVATE_PAGES: privatePages }, await fileIn(t));
    if (guest) await app.modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
    const shown = await app.inject({ method: "POST", url: "/stations/show", headers: hub, payload: { station: "XCC", by: "words" } });
    assert.equal(shown.statusCode, code, `${privatePages} ${guest}: ${shown.body}`);
    if (code === 403) assert.deepEqual(shown.json(), stationPrivateNow);
    const up = (await app.inject({ url: "/wall/jarvis", cookies: screen })).json().page;
    assert.equal(up?.id ?? null, code === 200 ? "departures" : null, `${privatePages} ${guest}`);
  }
});
