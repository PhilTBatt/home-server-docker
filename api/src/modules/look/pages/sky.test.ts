import assert from "node:assert/strict";
import test from "node:test";
import type { ForecastRead, Sky as Weather } from "../../forecast/types.js";
import type { StationPass } from "../../sky/passes.js";
import type { SpaceStation, StationView } from "../../sky/station.js";
import { skyTonight, type SkyHour } from "../../sky/tonight.js";
import { bigMost, kickMost, rowNameMost, rowValueMost, subMost } from "../parts.js";
import type { LookBody } from "../types.js";
import { clearAt, hoursOf, moonBody, passBody, passKick, planetWords, skyLook, tonightBody, whenWords } from "./sky.js";

const sea = { latitude: 54, longitude: 3 };
const evening = "2026-12-22T21:40:00Z";
const hoursFrom = (start: string, skies: readonly Weather[]): SkyHour[] => skies.map((sky, i) => ({ at: new Date(Date.parse(start) + i * 3_600_000).toISOString(), sky }));
const many = (sky: Weather, count: number) => Array.from({ length: count }, () => sky);
const at = (when: string, hours: SkyHour[] | null = null) => skyTonight(sea, new Date(when), hours);
const pass: StationPass = { starts: "2026-12-23T18:12:00.000Z", ends: "2026-12-23T18:16:00.000Z", minutes: 4, from: "west", to: "east", highest: 61, facing: 190, bright: "very", path: [[270, 10], [190, 61], [90, 10]] };
const view = (one: StationPass | null): StationView => ({ pass: one, fileFrom: "2026-12-22T00:00:00.000Z" });
const forecast = (more: Partial<ForecastRead["sources"][number]> = {}, on = true): ForecastRead => ({ on, chosen: "openmeteo", summary: null, credit: "", sources: [{ source: "openmeteo", state: "ok", why: null, fetchedAt: null, stale: false, now: null, days: [], hours: hoursFrom("2026-12-22T21:00:00Z", many("clear", 12)).map((one) => ({ ...one, temp: 1, feels: null, rainChance: null, rainMm: null, windMph: null, gustMph: null, day: false })), ...more }] });

test("tonight says who to look for, and when it clears if it isn't yet", () => {
  const wet = tonightBody(at(evening, hoursFrom("2026-12-22T21:00:00Z", [...many("rain", 4), ...many("clear", 8)])));
  assert.deepEqual([wet.kick, wet.big, wet.sub, wet.tone], ["Tonight at 01:00, south-west", "Orion", "You’ll see him after one, once the rain’s gone. Jupiter is the very bright one in the south-east, Venus is up after five.", "civic"]);
  assert.deepEqual(wet.rows.map((row) => row[0]), ["The moon", "Clouds"]);
  assert.equal(wet.rows[1][1], "clear by one");
  assert.match(wet.rows[0][1], /%$/);
  assert.equal(tonightBody(at(evening, hoursFrom("2026-12-22T21:00:00Z", many("clear", 12)))).rows[1][1], "clear all night");
  assert.equal(tonightBody(at(evening, hoursFrom("2026-12-22T21:00:00Z", [...many("clear", 4), ...many("rain", 8)]))).rows[1][1], "clear until one");
  assert.ok(wet.credit?.includes("Yale Bright Star Catalogue"));
});

test("cloudy all night says so, the forecast off leaves the clouds out, and by day it says when it gets dark", () => {
  const cloudy = tonightBody(at(evening, hoursFrom("2026-12-22T21:00:00Z", many("cloudy", 12))));
  assert.match(cloudy.sub, /^Cloudy all night, so nothing to see\. Here’s what’s behind it at 23:\d\d\.$/);
  assert.deepEqual([cloudy.kick, cloudy.rows[1]], ["Tonight, looking south", ["Clouds", "cloudy all night"]]);
  const unknown = tonightBody(at(evening));
  assert.ok(!unknown.rows.some((row) => row[0] === "Clouds"));
  assert.doesNotMatch(unknown.sub, /cloud|clear|rain/i);
  assert.match(tonightBody(at("2026-12-22T13:00:00Z")).sub, /^Dark from about 17:15\. /);
});

test("midsummer says it won't get properly dark, and no dark at all is one plain line", () => {
  assert.match(tonightBody(at("2027-06-20T20:00:00Z")).sub, /It won’t get properly dark\.$/);
  const light = tonightBody(skyTonight({ latitude: 68, longitude: 3 }, new Date("2027-06-20T20:00:00Z"), null));
  assert.deepEqual([light.state, light.big], ["empty", "Too light for stars"]);
  assert.ok((light.draw as { moon: unknown }).moon !== null, "the moon's still in the picture");
});

test("the moon: how much is lit, when it's full, and its times with the day when that isn't today", () => {
  const body = moonBody(at(evening));
  assert.deepEqual([body.kick, body.big, body.sub], ["Tonight’s moon", "98% lit", "Getting bigger. Full tomorrow night, and the closest of the year."]);
  assert.match(moonBody(at("2026-12-23T06:30:00Z")).sub, /Full on Wednesday night/, "after midnight tomorrow night would be a night late");
  assert.deepEqual(body.rows, [["Up since", "13:17"], ["Sets", "08:02 tomorrow"], ["Highest", "22:35"]]);
  const draw = body.draw as { nights: { day: string; full: boolean }[]; lit: number };
  assert.deepEqual(draw.nights.map((one) => one.day), ["Tonight", "Wed", "Thu", "Fri", "Sat", "Sun", "Mon"]);
  assert.deepEqual(draw.nights.findIndex((one) => one.full), 1);
  assert.equal(moonBody(at("2026-12-23T21:40:00Z")).sub, "Full tonight, and the closest of the year.");
  const autumn = moonBody(at("2027-10-10T20:00:00Z"));
  assert.equal(autumn.sub, "Getting bigger. Full on Friday night.");
  const none = moonBody(at("2027-04-06T21:00:00Z"));
  assert.equal(none.big, "New moon");
  assert.deepEqual(moonBody(at("2027-04-20T12:00:00Z")).rows.map((row) => row[0]), ["Rises", "Highest", "Sets"]);
  assert.equal(whenWords(Date.parse("2026-12-25T10:00:00Z"), Date.parse(evening)), "10:00 on Fri");
});

test("one picture has it all: the constellation, the moon, the planets and tonight's pass, and the words say which planet's which", () => {
  const with1 = { ...pass, starts: "2026-12-23T05:12:00.000Z", ends: "2026-12-23T05:16:00.000Z" };
  const sky = skyTonight(sea, new Date(evening), null, with1);
  const body = tonightBody(sky, view(with1));
  const draw = body.draw as { main: string; moon: object; planets: { name: string }[]; pass: object };
  assert.deepEqual([draw.main, draw.planets.map((one) => one.name).includes("Jupiter")], ["Orion", true]);
  assert.ok(draw.moon !== null);
  assert.deepEqual(draw.pass, { path: pass.path, starts: "05:12", ends: "05:16", leads: false });
  assert.deepEqual(body.rows[1], ["Space station", "05:12 tomorrow, west"]);
  assert.ok(body.credit?.startsWith("Space station: NASA"));
  assert.deepEqual(tonightBody(at(evening), view(null)).rows[1], ["Space station", "none in the next few days"]);
  assert.equal((tonightBody(at(evening), view(pass)).draw as { pass?: unknown }).pass, undefined, "tomorrow's isn't drawn tonight");
  assert.match(body.sub, / Jupiter is the very bright one in the [a-z-]+, Venus is up after five\.$/);
  assert.match(tonightBody(at("2026-12-23T18:00:00Z", hoursFrom("2026-12-23T18:00:00Z", [...many("clear", 2), ...many("cloudy", 14)]))).sub, / Saturn is the steady one that isn’t twinkling in the south/);
  assert.match(tonightBody(at("2026-12-30T19:00:00Z")).rows[0][1], /^up at 00:/, "a moon that isn't up yet says when");
});

test("a planet that isn't up at the picture's time is said to be up later or gone, whatever else there is to say", () => {
  const planet = (name: "Mars" | "Saturn" | "Venus", from: string, to: string, words: string) => ({ name, from: Date.parse(from), to: Date.parse(to), words });
  const sky = at("2026-12-23T21:40:00Z");
  const main = { ...(sky.planets as NonNullable<typeof sky.planets>).main };
  const others = [planet("Mars", "2026-12-23T20:00:00Z", "2026-12-24T06:00:00Z", "in the south"), planet("Saturn", "2026-12-23T17:00:00Z", "2026-12-23T21:30:00Z", "gone by ten"), planet("Venus", "2026-12-24T05:15:00Z", "2026-12-24T06:30:00Z", "up after five")];
  const said = (from: string, to: string) => planetWords({ ...sky, scene: { ...sky.scene, at: "2026-12-23T23:00:00.000Z" }, planets: { main: { ...main, from: Date.parse(from), to: Date.parse(to) }, others } });
  assert.match(said("2026-12-23T20:00:00Z", "2026-12-24T06:00:00Z"), /^ Jupiter is the very bright one in the [a-z-]+, Saturn is gone by ten, Venus is up after five\.$/);
  assert.equal(said("2026-12-24T01:10:00Z", "2026-12-24T06:00:00Z"), " Jupiter is up after one, Saturn is gone by ten, Venus is up after five.");
  assert.equal(said("2026-12-23T18:00:00Z", "2026-12-23T22:00:00Z"), " Jupiter is up until ten, Saturn is gone by ten, Venus is up after five.");
  assert.equal(tonightBody(sky, view(null)).rows.length, 2);
});

test("what's up or best now is said to be, at any minute, and never a quarter of an hour late", () => {
  const best = (clock: string) => tonightBody(at(clock)).kick;
  assert.deepEqual([best("2027-03-30T21:20:00Z"), best("2027-03-30T22:58:00Z"), best("2027-03-30T23:01:00Z")], ["Tonight at 22:45, looking south", "Best now, south-west", "Best now, south-west"], "past its best, it's best now, not at the next quarter");
});

test("a sky that's clear when it gets dark is clear until the cloud comes, not clear by then", () => {
  const dusk = (skies: Weather[]) => tonightBody(at("2026-12-22T16:30:00Z", hoursFrom("2026-12-22T16:00:00Z", skies))).rows.find((row) => row[0] === "Clouds")?.[1];
  assert.equal(dusk([...many("clear", 6), ...many("cloudy", 12)]), "clear until ten");
  assert.equal(dusk([...many("cloudy", 6), ...many("clear", 12)]), "clear by ten");
});

test("the space station takes the words over as it's coming: when, for how long, which way, whether it'll be clear, and a reminder only when reminders are on", () => {
  const soon = skyTonight(sea, new Date("2026-12-23T18:05:00Z"), null, pass);
  const clear = hoursFrom("2026-12-23T18:00:00Z", many("clear", 3));
  const body = passBody(soon, pass, clear, true);
  assert.deepEqual([body.kick, body.big, body.sub], ["Tonight, 18:12", "Look up at\u00a018:12", "The space station’s coming over. Four minutes, west to east. It’ll be clear."]);
  assert.deepEqual(body.rows, [["Bright", "very"], ["Highest", "61°, south"], ["Remind you", "18:10? Just ask"]]);
  assert.ok(body.credit?.startsWith("Space station: NASA"));
  const plain = passBody(soon, pass, null);
  assert.equal(plain.rows.length, 2);
  assert.deepEqual((plain.draw as { pass: unknown }).pass, { path: pass.path, starts: "18:12", ends: "18:16", leads: true });
  const now = Date.parse("2026-12-23T18:13:00Z");
  assert.equal(passKick(pass, now), "Now, until 18:16");
  const over = passBody(skyTonight(sea, new Date(now), null, pass), pass, null, true);
  assert.deepEqual([over.big, over.sub], ["Look up now", "The space station’s going over. Four minutes, west to east."]);
  assert.equal(passKick(pass, Date.parse("2026-12-23T09:00:00Z")), "Tonight, 18:12");
  assert.equal(passKick(pass, Date.parse("2026-12-20T09:00:00Z")), "Wednesday, 18:12");
  assert.equal(passKick({ ...pass, starts: "2026-12-23T06:12:00.000Z" }, Date.parse("2026-12-23T01:00:00Z")), "This morning, 06:12");
  assert.deepEqual([clearAt(hoursFrom("2026-12-23T18:00:00Z", ["rain"]), Date.parse(pass.starts)), clearAt(hoursFrom("2026-12-23T18:00:00Z", ["partly"]), Date.parse(pass.starts)), clearAt(hoursFrom("2026-12-23T19:00:00Z", ["clear"]), Date.parse(pass.starts))], [" It’ll probably be cloudy.", " Some cloud about.", ""]);
});

test("the clouds come only from a forecast that's on, answered and isn't old", () => {
  assert.equal(hoursOf(forecast())?.length, 12);
  assert.deepEqual(Object.keys(hoursOf(forecast())?.[0] ?? {}), ["at", "sky"]);
  assert.equal(hoursOf(null), null);
  assert.equal(hoursOf(forecast({}, false)), null);
  assert.equal(hoursOf(forecast({ stale: true })), null);
  assert.equal(hoursOf(forecast({ state: "failed" })), null);
});

test("two tabs, whatever's been read: the sky and the moon, and a forecast or a station that breaks takes nothing down", async () => {
  const station = (one: StationView | null): SpaceStation => ({ view: () => one, ready: async () => one });
  const read = async (parts: Parameters<typeof skyLook>[0], now = evening) => (skyLook(parts) as NonNullable<ReturnType<typeof skyLook>>)({ tab: null, guest: false, now: new Date(now), picked: null });
  const broken = { settings: sea, station: { view: () => null, ready: async () => Promise.reject(new Error("x")) }, hours: () => { throw new Error("x"); } };
  for (const parts of [{ settings: sea }, { settings: sea, station: station(null) }, { settings: sea, station: station(view(pass)) }, broken]) assert.deepEqual((await read(parts)).tabs.map((tab) => tab.id), ["sky", "moon"]);
  assert.ok(!(await read({ settings: sea, station: station(null) })).tabs[0].body?.rows.some((row) => row[0] === "Space station"), "nothing said of it until a real file's been read");
  assert.equal((await read({ settings: sea, station: station(view(pass)) }, "2026-12-23T18:05:00Z")).tabs[0].body?.big, "Look up at\u00a018:12");
  assert.equal(skyLook({}), undefined);
});

test("nothing on the page says where home is, and every word fits, whatever the night", async () => {
  const look = skyLook({ settings: { latitude: 54.12, longitude: 3.45 }, station: { view: () => null, ready: async () => view(pass) }, reminders: true }) as NonNullable<ReturnType<typeof skyLook>>;
  for (let day = 0; day < 360; day += 23) {
    const page = await look({ tab: null, guest: true, now: new Date(Date.UTC(2026, 6, 1 + day, (day * 5) % 24, 40)), picked: null });
    assert.doesNotMatch(JSON.stringify(page), /54\.12|"longitude"|"latitude"/);
    for (const tab of page.tabs) {
      const body = tab.body as LookBody;
      assert.notEqual(body.state, "failed", `${tab.id} ${day}`);
      assert.ok(body.kick.length <= kickMost && body.big.length <= bigMost && body.sub.length <= subMost, body.sub);
      for (const [name, value] of body.rows) assert.ok(name.length <= rowNameMost && value.length <= rowValueMost && !value.endsWith("…"), value);
      assert.ok(!body.big.endsWith("…") && !body.kick.endsWith("…"), body.big);
      assert.doesNotMatch(JSON.stringify([body.kick, body.big, body.sub, body.rows]), /undefined|null|NaN|Invalid/);
    }
  }
});
