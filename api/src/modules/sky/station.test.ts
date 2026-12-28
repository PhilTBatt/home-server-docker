import assert from "node:assert/strict";
import test from "node:test";
import { KM_PER_AU, Observer, ObserverVector } from "astronomy-engine";
import { dayOfYearEpoch, madeUpOrbit, madeUpPlace, madeUpStationFile } from "./made-up-orbit.js";
import { brightness, nextPass, passLowest, passOf, passSun, stationEye, sunlit } from "./passes.js";
import { createSpaceStation, fetchStationPath, fileIsFresh, mostStationBytes, stationEveryMs, stationFileUrl, stationRetryMs, stationStaleMs } from "./station.js";
import { skyTonight } from "./tonight.js";
import { placeAt, readEpoch, readStationFile, StationFileBad, unverifiedShapes } from "./station-file.js";

const home = { latitude: 48.5, longitude: 20.5 };
const start = madeUpOrbit.start;
const file = madeUpStationFile();
const path = readStationFile(file);

function reply(text: string, status = 200): typeof fetch {
  return (async () => new Response(text, { status })) as typeof fetch;
}

test("the file's times are read by month and day or by day of the year, and nothing else is taken for a time", () => {
  assert.equal(readEpoch("2026-12-23T12:00:00.000"), Date.parse("2026-12-23T12:00:00Z"));
  assert.equal(readEpoch("2026-357T12:00:00.000"), Date.parse("2026-12-23T12:00:00Z"));
  assert.equal(readEpoch("2028-366T23:59:59.5Z"), Date.parse("2028-12-31T23:59:59.500Z"));
  for (const wrong of ["2026-366T00:00:00", "2026-000T00:00:00", "2026-02-30T00:00:00", "2026-12-23 12:00:00", "2026-12-23T24:00:00", "soon", ""]) assert.equal(readEpoch(wrong), null, wrong);
});

test("a whole made-up file is read: when it was made, every place, and either way of writing the date", () => {
  assert.equal(path.created, start);
  assert.equal(path.points.length, 15 * 360 + 1);
  const plain = readStationFile(madeUpStationFile({ epoch: (at) => new Date(at).toISOString().slice(0, 23) }));
  assert.deepEqual(plain.points[100], path.points[100]);
  assert.equal(readStationFile(file.replaceAll("\n", "\r\n")).points.length, path.points.length);
});

test("anything that isn't the station's path, or isn't whole, is refused", () => {
  const swap = (from: string | RegExp, to: string) => file.replace(from, to);
  const lines = file.trimEnd().split("\n");
  const last = lines.at(-1) as string;
  const wrong: Record<string, string> = {
    empty: "",
    "a web page": "<!DOCTYPE html><html></html>",
    "another object": swap("= ISS", "= HUBBLE"),
    "another id": swap("1998-067-A", "1998-067-B"),
    "round the moon": swap("= EARTH", "= MOON"),
    "a turning frame": swap("EME2000", "ITRF2000"),
    "another clock": swap("= UTC", "= TAI"),
    "no time it was made": swap(/CREATION_DATE.*\n/, ""),
    "never made": swap("META_STOP", "META_ST"),
    "a word for a number": `${file}${last.replace(/\S+$/, "NaN")}\n`,
    "a column short": `${file}${last.replace(/ \S+$/, "")}\n`,
    "metres, not kilometres": file.replace(/^(\d{4}-\d{3}T\S+) (\S+) (\S+) (\S+)/gm, (_, at: string, ...xyz: string[]) => `${at} ${xyz.slice(0, 3).map((one) => (Number(one) * 1000).toFixed(3)).join(" ")}`),
    "out of order": `${file}${lines[20]}\n`,
    "cut short": lines.slice(0, 40).join("\n"),
    "a line too long": `${file}COMMENT ${"x".repeat(300)}\n`,
  };
  for (const [name, text] of Object.entries(wrong)) assert.throws(() => readStationFile(text), StationFileBad, name);
  const still = lines.map((line) => (/^\d/.test(line) ? line.replace(/ (\S+) (\S+) (\S+)$/, (_, x: string, y: string, z: string) => ` ${-Number(x)} ${-Number(y)} ${-Number(z)}`) : line)).join("\n");
  assert.throws(() => readStationFile(still), /don't agree/, "speeds the wrong way round");
});

test("a covariance block at the end and headings it doesn't know are passed over, and a repeated time keeps the later line", () => {
  const more = file.replace("META_STOP", "INTERPOLATION = HERMITE\nMETA_STOP") + "COVARIANCE_START\nEPOCH = 2026-357T12:00:00.000\n1.0\n0.1 1.0\nCOVARIANCE_STOP\n";
  assert.equal(readStationFile(more).points.length, path.points.length);
  const lines = file.trimEnd().split("\n");
  const twice = [...lines.slice(0, 60), lines[59], ...lines.slice(60)].join("\n");
  assert.equal(readStationFile(twice).points.length, path.points.length);
});

test("between two points the curve is within 200 metres of the real orbit, and outside the file, or over a gap, there's no answer", () => {
  let worst = 0;
  for (let at = start + 60_000; at < start + 86_400_000; at += 137_000) {
    const own = placeAt(path, at);
    assert.ok(own !== null);
    const real = madeUpPlace(madeUpOrbit, at).place;
    worst = Math.max(worst, Math.hypot(...own.map((one, n) => one - real[n])));
  }
  assert.ok(worst > 0 && worst < 0.2, String(worst));
  assert.equal(placeAt(path, start - 1), null);
  assert.equal(placeAt(path, start + 16 * 86_400_000), null);
  const gap = { created: start, points: [...path.points.slice(0, 50), ...path.points.slice(60)] };
  assert.equal(placeAt(gap, start + 52 * 240_000), null);
  assert.ok(placeAt(gap, start + 30 * 240_000) !== null);
});

test("straight up is straight up: a station right over home is at 90 degrees, and one towards the pole is north", () => {
  const eye = stationEye(home);
  const at = Date.parse("2026-12-21T01:00:00Z");
  const own = ObserverVector(new Date(at), new Observer(home.latitude, home.longitude, 0), false);
  const km = [own.x, own.y, own.z].map((one) => one * KM_PER_AU);
  const over = km.map((one) => one * (6_790 / Math.hypot(...km)));
  assert.ok(eye.look(over, at).alt > 88);
  assert.ok(eye.near(over, at) > 89.9);
  const north = eye.look([over[0] * 0.9, over[1] * 0.9, over[2] * 1.15], at);
  assert.ok(north.az < 5 || north.az > 355, String(north.az));
});

test("the station is in sunlight on the day side and out past the earth's shadow, and dark inside it", () => {
  const sun = [1, 0, 0];
  assert.equal(sunlit([6_790, 0, 0], sun), true);
  assert.equal(sunlit([-6_790, 0, 0], sun), false);
  assert.equal(sunlit([-2_000, 6_488, 0], sun), true);
  assert.equal(sunlit([-2_400, 6_351, 0], sun), false);
});

test("the next pass is over 10 degrees, after dark, with the station lit the whole way, and none earlier was missed", () => {
  const eye = stationEye(home);
  const pass = nextPass(path, eye, start);
  assert.ok(pass !== null);
  const visible = (at: number) => {
    const { place } = madeUpPlace(madeUpOrbit, at);
    return eye.sunAlt(at) < passSun && eye.lit(place, at) && eye.look(place, at).alt >= passLowest;
  };
  for (let at = Date.parse(pass.starts) + 60_000; at < Date.parse(pass.ends) - 60_000; at += 15_000) assert.ok(visible(at), new Date(at).toISOString());
  let run = 0;
  for (let at = start; at < Date.parse(pass.starts) - 60_000; at += 10_000) {
    run = visible(at) ? run + 10 : 0;
    assert.ok(run < 60, `missed one at ${new Date(at).toISOString()}`);
  }
  assert.equal(pass.minutes >= 1 && pass.minutes <= 7, true);
  assert.ok(pass.highest >= passLowest && pass.highest <= 90);
  const middle = nextPass(path, eye, Date.parse(pass.starts) + 60_000);
  assert.equal(middle?.starts, pass.starts, "one that's on now is still the next one");
  const after = nextPass(path, eye, Date.parse(pass.ends) + 60_000);
  assert.ok(after !== null && Date.parse(after.starts) > Date.parse(pass.ends));
});

test("a pass that begins in twilight counts only from when it's dark, and one that ends in it only until then", () => {
  const eye = stationEye(home);
  const evening = readStationFile(madeUpStationFile({ orbit: { ...madeUpOrbit, node: 240 }, days: 2 }));
  const whole = nextPass(evening, eye, start);
  assert.ok(whole !== null && whole.minutes >= 6);
  const before = Date.parse(whole.starts) - 120_000;
  const middle = Math.round((Date.parse(whole.starts) + Date.parse(whole.ends)) / 2 / 60_000) * 60_000;
  const dusk = nextPass(evening, { ...eye, sunAlt: (at) => (at < middle ? passSun : passSun - 0.1) }, before);
  assert.equal(dusk?.starts, new Date(middle).toISOString());
  const dawn = nextPass(evening, { ...eye, sunAlt: (at) => (at < middle ? passSun - 0.1 : passSun) }, before);
  assert.equal(dawn?.ends, new Date(middle).toISOString());
});

test("what comes out of a pass is whole degrees and whole minutes, and the place isn't in it", () => {
  const pass = nextPass(path, stationEye({ latitude: 48.12, longitude: 20.34 }), start);
  assert.ok(pass !== null);
  assert.ok(pass.path.length >= 2 && pass.path.length <= 82);
  for (const [az, alt] of pass.path) assert.ok(Number.isInteger(az) && az >= 0 && az < 360 && Number.isInteger(alt) && alt >= passLowest && alt <= 90);
  for (const at of [pass.starts, pass.ends]) assert.match(at, /:00\.000Z$/);
  assert.ok(Number.isInteger(pass.highest) && Number.isInteger(pass.facing));
  assert.doesNotMatch(JSON.stringify(pass), /48\.12|20\.34|latitude|longitude/);
});

test("how bright it is comes from how high it goes, and less than a minute isn't a pass", () => {
  assert.deepEqual([61, 41, 40, 20, 19, 10].map(brightness), ["very", "very", "bright enough", "bright enough", "low and faint", "low and faint"]);
  assert.equal(passOf([]), null);
  assert.equal(passOf([{ at: 0, az: 1, alt: 12 }, { at: 55_000, az: 3, alt: 12 }]), null);
  assert.equal(passOf([{ at: 0, az: 359.8, alt: 12 }, { at: 60_000, az: 3, alt: 12 }])?.path[0][0], 0);
});

test("the file is asked for at NASA's one address, with nothing about home, no redirects, and a size it stops at", async () => {
  const asked: [string, RequestInit][] = [];
  const read = await fetchStationPath((async (url: string, init: RequestInit) => {
    asked.push([url, init]);
    return new Response(file);
  }) as unknown as typeof fetch);
  assert.equal(read.points.length, path.points.length);
  assert.equal(asked.length, 1);
  assert.equal(asked[0][0], stationFileUrl);
  assert.equal(asked[0][1].redirect, "error");
  assert.deepEqual(asked[0][1].headers, { accept: "text/plain" });
  assert.equal(asked[0][1].body, undefined);
  await assert.rejects(fetchStationPath(reply("x".repeat(mostStationBytes + 1))), /over 4 MB/);
  await assert.rejects(fetchStationPath(reply("", 503)), /503/);
});

test("it's read once a day, only when it's asked for, and once an hour while it doesn't answer", async () => {
  let asks = 0;
  let works = false;
  const station = createSpaceStation(home, {
    fetcher: (async () => {
      asks += 1;
      return new Response(works ? file : "", { status: works ? 200 : 500 });
    }) as typeof fetch,
  });
  assert.equal(asks, 0);
  assert.equal(await station.ready(start), null, "nothing is shown until a real file has been read");
  await station.ready(start + stationRetryMs - 1);
  assert.equal(asks, 1);
  works = true;
  const view = await station.ready(start + stationRetryMs);
  assert.equal(asks, 2);
  assert.ok(view?.pass);
  assert.equal(station.view(start + stationRetryMs + 1)?.pass?.starts, view.pass.starts);
  await station.ready(start + stationRetryMs + stationEveryMs - 1);
  assert.equal(asks, 2);
  works = false;
  assert.ok(await station.ready(start + stationRetryMs + stationEveryMs), "an old one that's still good stays when NASA doesn't answer");
  assert.equal(asks, 3);
  assert.equal(await station.ready(start + stationStaleMs + 1), null, "over three days old it goes");
});

test("a pass that's over gives way to the next one, not a minute later", async () => {
  const station = createSpaceStation(home, { fetcher: (async () => new Response(file)) as typeof fetch });
  const first = (await station.ready(start))?.pass;
  assert.ok(first);
  assert.equal(station.view(Date.parse(first.ends) - 60_000)?.pass?.starts, first.starts);
  assert.notEqual(station.view(Date.parse(first.ends) + 31_000)?.pass?.starts, first.starts);
});

test("two asks at once share one read, and a file that comes back wrong takes the old one away", async () => {
  let asks = 0;
  let text = file;
  const lines: string[] = [];
  const station = createSpaceStation(home, {
    log: (facts, line) => lines.push(`${JSON.stringify(facts)} ${line}`),
    fetcher: (async () => {
      asks += 1;
      return new Response(text);
    }) as typeof fetch,
  });
  const [one, two] = await Promise.all([station.ready(start), station.ready(start)]);
  assert.equal(asks, 1);
  assert.deepEqual(one, two);
  text = "<html>gone</html>";
  assert.equal(await station.ready(start + stationEveryMs), null);
  assert.equal(lines.length, 2);
  assert.match(lines[1], /unreadable/);
  assert.doesNotMatch(lines.join(), /48\.5|20\.5|gone|https/);
});

test("a file made in the future, or that has run out, isn't fresh", () => {
  assert.equal(fileIsFresh(path, start), true);
  assert.equal(fileIsFresh(path, start - 25 * 3_600_000), false);
  assert.equal(fileIsFresh({ created: start, points: path.points.slice(0, 100) }, start + 2 * 86_400_000), false);
});

test("the shape is marked as not yet seen for real, with why", () => {
  assert.ok(unverifiedShapes.length >= 3);
  for (const one of unverifiedShapes) assert.ok(one.what.length > 0 && one.why.length > 20, one.what);
  assert.equal(dayOfYearEpoch(Date.parse("2026-01-01T00:00:00Z")), "2026-001T00:00:00.000");
});

test("the place is rounded to 2 decimal places before the station or tonight's sky is worked out", () => {
  const near = { latitude: 48.504, longitude: 20.504 };
  const at = Date.parse("2026-12-22T21:00:00Z");
  assert.equal(stationEye(near).sunAlt(at), stationEye(home).sunAlt(at));
  assert.deepEqual(stationEye(near).look([7000, 0, 0], at), stationEye(home).look([7000, 0, 0], at));
  assert.deepEqual(skyTonight(near, new Date(at), null), skyTonight(home, new Date(at), null));
  assert.notEqual(stationEye({ latitude: 48.52, longitude: 20.5 }).sunAlt(at), stationEye(home).sunAlt(at));
});
