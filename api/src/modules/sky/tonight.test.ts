import assert from "node:assert/strict";
import test from "node:test";
import { Constellation } from "astronomy-engine";
import starList from "./stars.json" with { type: "json" };
import { closestOfItsYear, moonEdge, moonFace, moonNow, screenAngle } from "./moon.js";
import { apart, brightNames, constellationOf, easyOnes, figures, middleOf, namedStars } from "./names.js";
import type { StationPass } from "./passes.js";
import { skyPage } from "./sky.js";
import { clockAt, cloudsOf, darknessOf, halfHourWord, hourWord, londonNoon, nightOf, sideWords, skyEye, skyTonight, type SkyHour } from "./tonight.js";

const sea = { latitude: 54, longitude: 3 };
const hourMs = 3_600_000;
const at = (text: string) => new Date(text);
const hoursFrom = (start: string, skies: readonly SkyHour["sky"][]): SkyHour[] => skies.map((sky, i) => ({ at: new Date(Date.parse(start) + i * hourMs).toISOString(), sky }));
const many = (sky: SkyHour["sky"], count: number) => Array.from({ length: count }, () => sky);

test("the 150 lines make the 88 constellations, each line named by where most of it is", () => {
  const all = figures();
  assert.equal(all.length, 88);
  assert.equal(all.reduce((sum, one) => sum + one.lines.length, 0), 150);
  for (const easy of easyOnes) assert.equal(all.find((one) => one.id === easy.id)?.name, easy.name, easy.id);
  assert.equal(constellationOf([[88.793, 7.407], [78.634, -8.202], [68.98, 16.509]]), "Orion");
  const [ra, dec] = all.find((one) => one.id === "Orion")?.middle ?? [0, 0];
  assert.equal(Constellation(ra / 15, dec).name, "Orion");
  const [across] = middleOf([[350, 0], [10, 0]]);
  assert.ok(across < 0.001 || across > 359.999);
});

test("every named star is a real one from the list, within 0.3 degrees, and no two names share a star", () => {
  const named = namedStars();
  assert.deepEqual(named.map((one) => one.name), brightNames.map((one) => one.name));
  assert.equal(new Set(named.map((one) => one.at.join())).size, named.length);
  for (const { name, at: star } of named) assert.ok((starList as unknown as number[][]).some(([ra, dec]) => ra === star[0] && dec === star[1]), name);
  assert.ok(apart([0, 0], [0, 1]) > 0.999 && apart([0, 0], [0, 1]) < 1.001);
});

test("hours are said in words, by London's clock", () => {
  assert.deepEqual(["2026-12-24T01:00:00Z", "2026-12-24T00:10:00Z", "2026-12-23T12:05:00Z", "2026-12-23T21:40:00Z", "2027-07-01T00:00:00Z"].map((one) => hourWord(Date.parse(one))), ["one", "midnight", "noon", "ten", "one"]);
  assert.deepEqual(["2026-12-23T18:12:00Z", "2026-12-23T18:16:00Z", "2026-12-23T18:46:00Z", "2026-12-23T23:50:00Z", "2026-12-23T00:31:00Z"].map((one) => halfHourWord(Date.parse(one))), ["six", "half six", "seven", "midnight", "half twelve"]);
  assert.equal(clockAt(Date.parse("2027-07-01T21:05:00Z")), "22:05");
  assert.equal(londonNoon("2027-07-01"), Date.parse("2027-07-01T11:00:00Z"));
});

test("tonight is the night it is now until it's light, and after that the one coming", () => {
  const eye = skyEye(sea);
  const noons = ["2026-12-23T21:40:00Z", "2026-12-24T03:00:00Z", "2026-12-24T07:30:00Z", "2026-12-24T11:00:00Z", "2026-12-24T13:00:00Z"].map((one) => new Date(nightOf(at(one), eye.sunAlt).noon).toISOString().slice(0, 10));
  assert.deepEqual(noons, ["2026-12-23", "2026-12-23", "2026-12-24", "2026-12-24", "2026-12-24"]);
});

test("a winter night is properly dark, midsummer only just gets dark, and far enough north it doesn't", () => {
  const winter = darknessOf(Date.parse("2026-12-23T12:00:00Z"), skyEye(sea).sunAlt);
  assert.equal(winter?.proper, true);
  const summer = darknessOf(Date.parse("2027-06-20T11:00:00Z"), skyEye(sea).sunAlt);
  assert.equal(summer?.proper, false);
  assert.ok(summer !== null && summer.to - summer.from > 2 * hourMs);
  assert.equal(darknessOf(Date.parse("2027-06-20T11:00:00Z"), skyEye({ latitude: 68, longitude: 3 }).sunAlt), null);
  const light = skyTonight({ latitude: 68, longitude: 3 }, at("2027-06-20T20:00:00Z"), null);
  assert.deepEqual([light.dark, light.pick, light.planets, light.darkNow], [null, null, null, false]);
  assert.equal(light.moon.nights.length, 7);
});

test("the clear part of the night comes from the forecast's words: after the rain, all night, now, never, or not known", () => {
  const dark = { from: Date.parse("2026-12-23T17:15:00Z"), to: Date.parse("2026-12-24T06:30:00Z"), proper: true };
  const now = Date.parse("2026-12-23T21:40:00Z");
  const later = cloudsOf(hoursFrom("2026-12-23T21:00:00Z", [...many("cloudy", 2), ...many("rain", 2), ...many("clear", 3), ...many("cloudy", 6)]), dark, now);
  assert.deepEqual(later, { state: "clear", from: Date.parse("2026-12-24T01:00:00Z"), to: Date.parse("2026-12-24T04:00:00Z"), now: false, allNight: false, gone: "the rain’s gone" });
  const blink = cloudsOf(hoursFrom("2026-12-23T21:00:00Z", ["cloudy", "clear", "cloudy", "partly", "clear", ...many("cloudy", 6)]), dark, now);
  assert.equal(blink.state === "clear" && blink.from, Date.parse("2026-12-24T00:00:00Z"), "one clear hour isn't enough");
  assert.equal(blink.state === "clear" && blink.gone, "the cloud’s gone");
  const all = cloudsOf(hoursFrom("2026-12-23T21:00:00Z", many("partly", 12)), dark, now);
  assert.deepEqual(all, { state: "clear", from: now, to: dark.to + 15 * 60_000, now: true, allNight: true, gone: null });
  assert.deepEqual(cloudsOf(hoursFrom("2026-12-23T21:00:00Z", many("cloudy", 12)), dark, now), { state: "cloudy" });
  assert.deepEqual(cloudsOf(null, dark, now), { state: "unknown" });
  assert.deepEqual(cloudsOf([], dark, now), { state: "unknown" });
  assert.deepEqual(cloudsOf(hoursFrom("2026-12-23T21:00:00Z", many("cloudy", 3)), dark, now), { state: "unknown" }, "three hours don't say what the night does");
  assert.deepEqual(cloudsOf(hoursFrom("2026-12-23T21:00:00Z", many("unknown", 12)), dark, now), { state: "unknown" });
  const byDay = cloudsOf(hoursFrom("2026-12-23T10:00:00Z", [...many("rain", 6), ...many("clear", 15)]), dark, Date.parse("2026-12-23T10:00:00Z"));
  assert.equal(byDay.state === "clear" && !byDay.now && byDay.allNight && byDay.from === dark.from && byDay.gone === null, true);
});

test("the pick is one easy constellation for the whole evening, at its highest while it's dark, and later when that's when it clears", () => {
  const picks = ["2026-12-23T13:00:00Z", "2026-12-23T18:00:00Z", "2026-12-23T21:40:00Z"].map((one) => skyTonight(sea, at(one), null).pick);
  for (const pick of picks) assert.equal(pick?.name, "Orion");
  assert.equal(new Set(picks.map((pick) => pick?.best)).size, 1);
  assert.equal(picks[0]?.direction, "south");
  const eye = skyEye(sea);
  const [ra, dec] = figures().find((one) => one.id === "Orion")?.middle ?? [0, 0];
  const best = picks[0]?.best ?? 0;
  assert.ok(eye.place(ra, dec, best).alt >= eye.place(ra, dec, best - 2 * hourMs).alt && eye.place(ra, dec, best).alt >= eye.place(ra, dec, best + 2 * hourMs).alt);
  const wet = skyTonight(sea, at("2026-12-23T21:40:00Z"), hoursFrom("2026-12-23T21:00:00Z", [...many("rain", 4), ...many("clear", 8)]));
  assert.equal(wet.pick?.name, "Orion");
  assert.equal(new Date(wet.pick?.best ?? 0).toISOString(), "2026-12-24T01:00:00.000Z");
  assert.equal(wet.scene.at, "2026-12-24T01:00:00.000Z");
  const tooLate = skyTonight(sea, at("2026-12-23T21:40:00Z"), hoursFrom("2026-12-23T21:00:00Z", [...many("rain", 7), ...many("clear", 5)]));
  assert.notEqual(tooLate.pick?.name, "Orion", "he's nearly set by four, so it's one that's up");
  assert.ok((tooLate.pick?.alt ?? 0) >= 20);
});

test("the pick goes round with the year, and it's always one from the list that's well up", () => {
  const seen = new Set<string>();
  for (let month = 0; month < 12; month++) {
    const pick = skyTonight(sea, new Date(Date.UTC(2027, month, 12, 15)), null).pick;
    assert.ok(pick !== null && pick.alt >= 20 && easyOnes.some((one) => one.name === pick.name), String(month));
    seen.add(pick.name);
  }
  assert.ok(seen.size >= 4 && seen.has("Orion") && seen.has("Leo") && seen.has("Cygnus"), [...seen].join());
});

test("the sky it draws is the night sky page's own at that time, all the way round, with names on what's whole", () => {
  const tonight = skyTonight(sea, at("2026-12-23T21:40:00Z"), null);
  const page = skyPage(sea, new Date(tonight.scene.at));
  assert.equal(tonight.scene.stars.length, page.stars.length, "every way, so the wall can turn to fit the moon in");
  for (const star of tonight.scene.stars) assert.ok(page.stars.some((one) => one.join() === star.join()));
  const orion = tonight.scene.figures.find((one) => one.name === "Orion");
  assert.equal(orion?.known, true);
  const drawn = new Set(tonight.scene.figures.flatMap((one) => one.lines.map((line) => line.join())));
  for (const line of drawn) assert.ok(page.lines.some((one) => one.join() === line), line);
  const rigel = tonight.scene.names.find((one) => one.name === "Rigel");
  assert.ok(tonight.scene.stars.some(([az, alt]) => Math.abs(az - (rigel?.az ?? 0)) < 0.11 && Math.abs(alt - (rigel?.alt ?? 0)) < 0.11));
  assert.deepEqual([tonight.scene.moon?.az, tonight.scene.moon?.alt], [page.moon.az, page.moon.alt]);
  assert.ok(!tonight.scene.figures.some((one) => one.known && !easyOnes.some((easy) => easy.id === one.id)));
});

test("the planets are the ones up in the dark: the brightest before half one is the one to look for, and the rest say when", () => {
  const { planets } = skyTonight(sea, at("2026-12-23T21:40:00Z"), null);
  assert.equal(planets?.main.name, "Jupiter");
  const words = (name: string) => planets?.others.find((one) => one.name === name)?.words;
  assert.equal(words("Saturn"), "gone by midnight");
  assert.equal(words("Venus"), "up after five", "brighter, but nobody's up for it");
  const spring = skyTonight(sea, at("2027-03-10T20:00:00Z"), null).planets;
  assert.deepEqual([spring?.main.name, spring?.others.map((one) => [one.name, one.words])], ["Jupiter", [["Mars", "in the south"]]]);
  const cleared = skyTonight(sea, at("2026-12-23T21:40:00Z"), hoursFrom("2026-12-23T21:00:00Z", [...many("rain", 4), ...many("clear", 8)])).planets;
  assert.ok(cleared !== null && cleared.main.from >= Date.parse("2026-12-24T01:00:00Z"), "not before it clears");
});

test("the planet to look for is one that's up while it's clear, at its highest before the cloud comes back", () => {
  const until = (now: string, start: string, clear: number) => skyTonight(sea, at(now), hoursFrom(start, [...many("clear", clear), ...many("cloudy", 12)])).planets;
  const jupiter = until("2026-12-23T21:40:00Z", "2026-12-23T21:00:00Z", 2);
  assert.deepEqual([jupiter?.main.name, new Date(jupiter?.main.best ?? 0).toISOString()], ["Jupiter", "2026-12-23T23:00:00.000Z"], "he's highest at half three, behind the cloud");
  const early = until("2026-12-23T18:00:00Z", "2026-12-23T18:00:00Z", 2);
  assert.equal(early?.main.name, "Saturn", "Jupiter isn't up until it's clouded over");
  assert.ok(early !== null && early.main.best <= Date.parse("2026-12-23T20:00:00Z"));
  assert.equal(early.others.find((one) => one.name === "Jupiter")?.words, "up after ten");
  const allNight = until("2026-12-23T21:40:00Z", "2026-12-23T21:00:00Z", 12);
  assert.deepEqual(allNight?.main, skyTonight(sea, at("2026-12-23T21:40:00Z"), null).planets?.main);
});

test("the moon is always in the picture: where it is, or where it comes up or went down and when, and only left out when there's nothing of it to see", () => {
  const moonOf = (when: string) => skyTonight(sea, at(when), null).scene.moon;
  assert.equal(moonOf("2026-12-22T21:40:00Z")?.away, undefined);
  const later = moonOf("2026-12-30T19:00:00Z");
  assert.match(later?.away ?? "", /^up at 00:\d\d$/);
  assert.ok(later !== null && later.alt === 0 && later.az > 80 && later.az < 120, "in the east, where it comes up");
  const early = moonOf("2027-03-10T20:00:00Z");
  assert.match(early?.away ?? "", /^gone at 20:\d\d$/);
  assert.ok(early !== null && early.alt === 0 && early.az > 270, "in the west, where it went down");
  assert.equal(moonOf("2027-10-02T19:00:00Z")?.away, "not up tonight");
  assert.equal(moonOf("2027-04-06T21:00:00Z"), null, "a new moon");
  const minutes = Array.from({ length: 90 }, (_, i) => moonOf(new Date(Date.parse("2027-01-13T22:00:00Z") + i * 60_000).toISOString())?.away);
  assert.ok(minutes[0] === undefined && minutes[89]?.startsWith("gone at 22:"));
  assert.ok(!minutes.includes("not up tonight"), "nor for the few minutes its edge is still over the horizon and its middle isn't");
  const night = { from: Date.parse("2027-03-10T19:00:00Z"), to: Date.parse("2027-03-11T05:00:00Z") };
  assert.equal(moonEdge(sea, Date.parse("2027-03-10T23:00:00Z"), night)?.way, "gone");
  assert.equal(moonEdge(sea, Date.parse("2027-03-10T23:00:00Z"), null)?.way, "up");
});

test("a pass of the space station is in tonight's picture, takes it over ten minutes before, and goes as it ends", () => {
  const pass: StationPass = { starts: "2027-01-10T18:12:00.000Z", ends: "2027-01-10T18:17:00.000Z", minutes: 5, from: "west", to: "east", highest: 40, facing: 190, bright: "very", path: [[270, 10], [190, 40], [100, 10]] };
  const seen = (when: string) => skyTonight(sea, at(when), null, pass);
  assert.equal(seen("2027-01-10T16:40:00Z").station?.leads, false);
  assert.equal(seen("2027-01-10T18:01:59Z").station?.leads, false);
  const soon = seen("2027-01-10T18:02:00Z");
  assert.deepEqual([soon.station?.leads, soon.scene.at], [true, pass.starts], "and the stars are where they'll be then");
  assert.equal(seen("2027-01-10T18:16:59Z").station?.leads, true);
  assert.equal(seen("2027-01-10T18:17:00Z").station, null);
  assert.equal(seen("2027-01-09T21:00:00Z").station, null, "tomorrow night's isn't in tonight's");
  const dawn: StationPass = { ...pass, starts: "2027-01-10T07:15:00.000Z", ends: "2027-01-10T07:20:00.000Z" };
  assert.equal(skyTonight(sea, at("2027-01-10T06:55:00Z"), null, dawn).station, null, "the picture's of the evening by then");
  assert.equal(skyTonight(sea, at("2027-01-10T07:06:00Z"), null, dawn).station?.leads, true);
});

test("where one thing is from another is said the way it looks: right is further round clockwise", () => {
  const here = { az: 180, alt: 40 };
  assert.equal(sideWords(here, { az: 220, alt: 41 }), "to the right");
  assert.equal(sideWords(here, { az: 140, alt: 60 }), "above left");
  assert.equal(sideWords(here, { az: 182, alt: 20 }), "just below");
  assert.equal(sideWords(here, { az: 181, alt: 41 }), "right beside it");
  assert.equal(sideWords({ az: 350, alt: 30 }, { az: 20, alt: 30 }), "to the right");
});

test("the lit side of the moon points at the sun: down and to the right after dusk with a new moon, and to the left before dawn with an old one", () => {
  const evening = moonFace(sea, at("2027-03-10T19:00:00Z"));
  assert.ok(evening.angle > 0 && evening.angle < 90 && evening.tilt > 90 && evening.tilt < 180, JSON.stringify(evening));
  const dawn = moonFace(sea, at("2027-04-03T04:00:00Z"));
  assert.ok(dawn.angle > 270 && dawn.tilt > 180 && dawn.tilt < 270, JSON.stringify(dawn));
  assert.deepEqual([screenAngle({ az: 180, alt: 30 }, { az: 180, alt: 50 }), screenAngle({ az: 180, alt: 0 }, { az: 200, alt: 0 }), screenAngle({ az: 180, alt: 50 }, { az: 180, alt: 30 }), screenAngle({ az: 0, alt: 0 }, { az: 340, alt: 0 })], [0, 90, 180, 270]);
  const south = moonFace(sea, at("2026-12-22T22:35:00Z"));
  assert.ok(Math.min(south.face, 360 - south.face) < 30, "its north is near enough up when it's in the south");
  assert.ok(Math.abs(south.middleLat) <= 7 && Math.abs(south.middleLon) <= 8);
});

test("the moon's times go up, highest, down in order, whether it's up now or not, and nothing says where home is", () => {
  const up = moonNow(sea, at("2026-12-22T21:40:00Z"), Date.parse("2026-12-22T12:00:00Z"));
  assert.ok(up.up && up.rises === null && up.since !== null && up.highest !== null && up.sets !== null);
  assert.ok(up.since < up.at && up.since < up.highest && up.highest < up.sets && up.sets > up.at);
  const down = moonNow(sea, at("2027-04-20T12:00:00Z"), Date.parse("2027-04-20T11:00:00Z"));
  assert.ok(!down.up && down.since === null && down.rises !== null && down.highest !== null && down.sets !== null);
  assert.ok(down.at < down.rises && down.rises < down.highest && down.highest < down.sets);
  assert.ok(Number.isInteger(up.az) && Number.isInteger(up.alt));
  assert.doesNotMatch(JSON.stringify(skyTonight({ latitude: 54.12, longitude: 3.45 }, at("2026-12-22T21:40:00Z"), null)), /54\.12|3\.45\b|latitude|longitude/);
});

test("the next full moon is on the evening nearest to it, the week marks that night only, and it's the closest of the year only when it is", () => {
  const moon = moonNow(sea, at("2026-12-22T21:40:00Z"), Date.parse("2026-12-22T12:00:00Z"));
  assert.equal(moon.full?.at.slice(0, 16), "2026-12-24T01:28");
  assert.equal(moon.full?.night, 1);
  assert.equal(moon.full?.closest, true);
  assert.deepEqual(moon.nights.map((one) => one.full), [false, true, false, false, false, false, false]);
  assert.deepEqual(moon.nights.map((one) => one.growing), [true, true, false, false, false, false, false]);
  assert.equal(moonNow(sea, at("2026-12-24T03:00:00Z"), Date.parse("2026-12-23T12:00:00Z")).full?.night, 0, "still tonight's after it's passed");
  assert.equal(closestOfItsYear(at("2026-11-24T14:53:00Z")), false);
  const closest = Array.from({ length: 12 }, (_, i) => moonNow(sea, new Date(Date.UTC(2027, i, 3, 20)), Date.UTC(2027, i, 3, 12)).full).filter((one) => one?.closest === true && one.at.startsWith("2027"));
  assert.equal(new Set(closest.map((one) => one?.at.slice(0, 10))).size, 1);
});

test("a moon that's full late in the morning is that evening's, not next month's", () => {
  const seen = ["2027-03-21", "2027-03-22", "2027-03-23"].map((day) => moonNow(sea, at(`${day}T20:00:00Z`), Date.parse(`${day}T12:00:00Z`)));
  assert.deepEqual(seen.map((one) => [one.full?.at.slice(0, 16), one.full?.night]), [["2027-03-22T10:44", 1], ["2027-03-22T10:44", 0], ["2027-04-20T22:27", 28]]);
  assert.deepEqual(seen.map((one) => one.nights.findIndex((night) => night.full)), [1, 0, -1]);
  const summer = skyTonight(sea, at("2027-05-20T21:30:00Z"), null).moon;
  assert.deepEqual([summer.full?.at.slice(0, 16), summer.full?.night, summer.nights[0].full], ["2027-05-20T10:59", 0, true]);
});
