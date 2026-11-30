import assert from "node:assert/strict";
import { test } from "node:test";
import type { TrainSettings } from "./board.js";
import { homeTitle, readTrainWatch } from "./watch-settings.js";

const journey = { at: "CCC", walk: 3, arrivalsKey: "test-arrivals-key", arrivalsUrl: "https://api1.raildata.org.uk/test-arrivals/GetArrBoardWithDetails", detailsUrl: "https://api1.raildata.org.uk/test-board/GetDepBoardWithDetails" };
const trains: TrainSettings = { key: "test-rail-key", from: "AAA", to: "BBB", boardUrl: "https://api1.raildata.org.uk/test-board/GetDepartureBoard", journey };
const alerts = { days: ["tue", "thu"], start: 7 * 60, end: 8 * 60 + 30, reminder: 6 * 60 + 45 };
const base = { trainAlerts: true, trains, alerts };
const evening = { TRAINS_HOME: "on", TRAINS_HOME_WINDOW: "17:00-18:30", TRAINS_HOME_REMINDER: "16:45" };

test("all off, nothing is read and nothing changes", () => {
  assert.deepEqual(readTrainWatch({}, base), { settings: { change: false, home: null }, missing: [], notOnOrOff: [], notAllowed: [] });
  assert.deepEqual(readTrainWatch({ TRAINS_CHANGE_WATCH: "off", TRAINS_HOME: "off", TRAINS_HOME_WINDOW: "nonsense" }, base).notAllowed, []);
  assert.deepEqual(readTrainWatch({ TRAINS_CHANGE_WATCH: "yes", TRAINS_HOME: "1" }, base).notOnOrOff, ["TRAINS_CHANGE_WATCH", "TRAINS_HOME"]);
});

test("the change watch needs the train alerts and a change station", () => {
  assert.equal(readTrainWatch({ TRAINS_CHANGE_WATCH: "on" }, base).settings.change, true);
  assert.deepEqual(readTrainWatch({ TRAINS_CHANGE_WATCH: "on" }, { ...base, trainAlerts: false }).notAllowed, ["TRAINS_CHANGE_WATCH (on needs TRAIN_ALERTS=on too)"]);
  assert.deepEqual(readTrainWatch({ TRAINS_CHANGE_WATCH: "on" }, { ...base, trains: { ...trains, journey: undefined } }).notAllowed, ["TRAINS_CHANGE_WATCH (on needs TRAINS_CHANGE_AT and the journey's settings too)"]);
});

test("the way home runs the morning journey backwards by default, with its own window, reminder and title", () => {
  const read = readTrainWatch(evening, base);
  assert.deepEqual(read.settings.home, { trains: { ...trains, from: "BBB", to: "AAA" }, alerts: { days: ["tue", "thu"], start: 17 * 60, end: 18 * 60 + 30, reminder: 16 * 60 + 45, title: homeTitle } });
  const own = readTrainWatch({ ...evening, TRAINS_HOME_FROM: "DDD", TRAINS_HOME_TO: "EEE", TRAINS_HOME_CHANGE_AT: "FFF", TRAINS_HOME_CHANGE_MINUTES: "7" }, base).settings.home?.trains;
  assert.deepEqual(own, { ...trains, from: "DDD", to: "EEE", journey: { ...journey, at: "FFF", walk: 7 } });
  const direct = readTrainWatch({ ...evening, TRAINS_HOME_CHANGE_AT: "none" }, base).settings.home?.trains;
  assert.deepEqual(direct, { key: "test-rail-key", from: "BBB", to: "AAA", boardUrl: trains.boardUrl });
  assert.equal(readTrainWatch(evening, { ...base, trains: { ...trains, journey: undefined } }).settings.home?.trains.journey, undefined);
});

test("the way home refuses what it can't use, never naming a station", () => {
  assert.deepEqual(readTrainWatch({ TRAINS_HOME: "on" }, base).missing, ["TRAINS_HOME_WINDOW", "TRAINS_HOME_REMINDER"]);
  assert.deepEqual(readTrainWatch(evening, { ...base, trainAlerts: false }).notAllowed, ["TRAINS_HOME (on needs TRAIN_ALERTS=on too)"]);
  const bad = readTrainWatch({ TRAINS_HOME: "on", TRAINS_HOME_FROM: "aaa", TRAINS_HOME_TO: "AAA", TRAINS_HOME_CHANGE_AT: "AAA", TRAINS_HOME_CHANGE_MINUTES: "45", TRAINS_HOME_WINDOW: "08:00-08:20", TRAINS_HOME_REMINDER: "25:00" }, base);
  assert.deepEqual(bad.notAllowed, [
    "TRAINS_HOME_FROM (a station's three-letter code in capitals, like KGX)",
    "TRAINS_HOME_CHANGE_AT (a different station from TRAINS_HOME_FROM and TRAINS_HOME_TO)",
    "TRAINS_HOME_CHANGE_MINUTES (a whole number of minutes from 1 to 30, like 3)",
    "TRAINS_HOME_WINDOW (a window starting after TRAIN_ALERT_WINDOW ends)",
    "TRAINS_HOME_REMINDER (a 24-hour time, like 16:45)",
  ]);
  assert.equal(bad.settings.home, null);
  assert.deepEqual(readTrainWatch({ ...evening, TRAINS_HOME_TO: "BBB" }, base).notAllowed, ["TRAINS_HOME_TO (a different station from TRAINS_HOME_FROM)"]);
  assert.deepEqual(readTrainWatch({ ...evening, TRAINS_HOME_REMINDER: "14:00" }, base).notAllowed, ["TRAINS_HOME_REMINDER (no more than 2 hours before TRAINS_HOME_WINDOW ends, since the board only looks about that far ahead)"]);
  assert.deepEqual(readTrainWatch({ ...evening, TRAINS_HOME_REMINDER: "18:30" }, base).notAllowed, ["TRAINS_HOME_REMINDER (a time before TRAINS_HOME_WINDOW ends)"]);
  assert.deepEqual(readTrainWatch({ ...evening, TRAINS_HOME_CHANGE_AT: "FFF" }, { ...base, trains: { ...trains, journey: undefined } }).notAllowed, ["TRAINS_HOME_CHANGE_AT (a change on the way home needs TRAINS_CHANGE_AT and the journey's settings too, or none)"]);
  assert.deepEqual(readTrainWatch({ ...evening, TRAINS_HOME_WINDOW: "17-18" }, base).notAllowed, ["TRAINS_HOME_WINDOW (two 24-hour times with a dash between, the first earlier and the second no later than 22:59, like 17:00-18:30)"]);
});
