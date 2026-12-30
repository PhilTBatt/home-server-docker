import assert from "node:assert/strict";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { leftTitle } from "../privacy/stores.js";
import { londonClockOf } from "../rtt/clock.js";
import { createOnBoard } from "../trains/change-watch.js";

const off = Object.fromEntries(["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "MODES", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "WALL", "LOGIN_GUARD", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES"].map((name) => [name, "off"]));
const env = { ...off, API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", NTFY_TOPIC: "test-topic-0123456789", TRAINS: "on", RAIL_DATA_KEY: "not-a-key", RAIL_ARRIVALS_KEY: "not-a-key", TRAINS_FROM: "XAC", TRAINS_TO: "XGL", TRAINS_CHANGE_AT: "XEB", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/example/GetDepBoardWithDetails", TRAINS_ARRIVALS_URL: "https://api1.raildata.org.uk/example/GetArrBoardWithDetails", TRAINS_CHANGE_MINUTES: "3", TRAIN_ALERT_DAYS: "mon", TRAIN_ALERT_WINDOW: "07:00-08:30", TRAIN_ALERT_REMINDER: "06:45", TRAIN_ALERTS: "on", TRAINS_CHANGE_WATCH: "on", PRIVACY: "on", PRIVACY_FORGET: "on", TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on" };
const phone = { hub_token: env.API_TOKEN };

test("a train he says he's on is waiting to be his last journey, is on What the hub knows with a Forget, and is still listed once the trains are off", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "last-app-"));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));
  const file = join(dir, "last-train.json");
  const made = async (more: Record<string, string>) => {
    const app = await buildApp({ logger: false, config: readConfig({ ...env, ...more }), onBoard: createOnBoard(), opensFile: join(dir, "app-opens.json"), lastTrainFile: file });
    t.after(() => app.close());
    return { app, row: async () => (await app.inject({ url: "/privacy", cookies: phone })).json().stores.find((one: { id: string }) => one.id === "last-train") };
  };
  const { app, row } = await made({});
  const last = async () => (await app.inject({ url: "/train-lines/phone?mine=last", cookies: phone })).json();
  assert.deepEqual([(await last()).journey, (await last()).on, (await row()).items, (await row()).forget], [null, null, 0, "yes"]);
  const leaves = londonClockOf(Date.now());
  assert.equal((await app.inject({ method: "POST", url: "/trains/on-board", cookies: phone, payload: { leaves } })).statusCode, 200);
  assert.deepEqual([(await last()).journey, (await last()).on, (await row()).items], [null, leaves, 1]);
  const old = await made({ TRAIN_EXPLORER: "off", TRAIN_EXPLORER_STANDIN: "off", TRAINS: "off", TRAIN_ALERTS: "off", TRAINS_CHANGE_WATCH: "off" });
  assert.equal((await old.row()).title, leftTitle("Your last train journey"));
  assert.equal((await app.inject({ method: "POST", url: "/privacy/last-train/forget", cookies: phone, payload: { yes: "last-train" } })).statusCode, 200);
  await assert.rejects(stat(file), /ENOENT/);
  assert.deepEqual([(await last()).on, (await row()).items, await old.row()], [null, 0, undefined]);
});
