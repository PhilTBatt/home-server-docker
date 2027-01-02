import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { home } from "../week/house.mjs";
import * as fs from "./node/fs.mjs";
import { binDays, createDemoHouse } from "./house.mjs";
import { jpegOf, pictureFor, sceneNames } from "./house-pictures.mjs";
import { plansFrom } from "./house-google.mjs";
import { layerAt, printerPicture } from "./house-printer.mjs";
import { containers } from "./house-server.mjs";
import { settings } from "./settings.mjs";

const modules = join(dirname(fileURLToPath(import.meta.url)), "../../api/dist/modules");
const load = (name) => import(join(modules, name));
const minuteMs = 60_000;
const hourMs = 60 * minuteMs;
const dayMs = 24 * hourMs;
const times = { "a winter morning": "2027-01-04T07:40:00Z", "just after midnight": "2027-03-10T00:10:00Z", "a summer Saturday": "2027-07-17T14:30:00Z", "the clocks go back": "2027-10-31T00:30:00Z", "New Year's Eve": "2027-12-31T23:50:00Z", "a leap day": "2028-02-29T15:00:00Z", "years from now": "2031-08-19T19:20:00Z" };
const isJpeg = (body) => body[0] === 0xff && body[1] === 0xd8 && body.at(-2) === 0xff && body.at(-1) === 0xd9;

async function houseAt(when) {
  const now = Date.parse(when);
  const house = await createDemoHouse({ now, load });
  const ask = async (address, { method = "GET", body = "", at = now, headers = {} } = {}) => {
    const url = new URL(address);
    const reply = await house.answer({ method, host: url.hostname, path: url.pathname, query: url.searchParams, body: typeof body === "string" ? body : JSON.stringify(body), headers }, at);
    return { status: reply.status, body: typeof reply.body === "string" && /^[[{]/.test(reply.body) ? JSON.parse(reply.body) : reply.body };
  };
  const good = async (address, more) => {
    const reply = await ask(address, more);
    assert.ok(reply.status < 300, `${address} gave ${reply.status}`);
    return reply.body;
  };
  return { now, house, ask, good };
}
const spotify = "https://api.spotify.com/v1";
const saved = (path) => JSON.parse(fs.readFileSync(path, "utf8"));

for (const [called, when] of Object.entries(times)) {
  test(`${called}: everything outside answers, and nothing is missed`, async () => {
    const { ask } = await houseAt(when);
    const day = when.slice(0, 10);
    const places = [
      `https://api.open-meteo.com/v1/forecast?timezone=Europe%2FLondon&forecast_days=7`, `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${when}&timeMax=${new Date(Date.parse(when) + 7 * dayMs).toISOString()}`,
      `${spotify}/me/player`, `${spotify}/me/player/queue`, `${spotify}/me/player/devices`, `${spotify}/me/playlists`, `${spotify}/search?q=lantern&type=track`, `https://api.adsb.lol/v2/point/${home.lat}/${home.lon}/25`, "https://api.tfgm.com/odata/Metrolinks",
      "https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?steamids=76561190000000001", "https://api.steampowered.com/IPlayerService/GetRecentlyPlayedGames/v1/", "https://xbl.io/api/v2/account", "https://xbl.io/api/v2/friends", "https://xbl.io/api/v2/player/titleHistory",
      "https://api.football-data.org/v4/competitions/ELC/standings", `https://api.football-data.org/v4/competitions/ELC/matches?dateFrom=${day}&dateTo=${day}`, "https://api.football-data.org/v4/teams/7001/matches",
      "http://beszel/api/collections/systems/records", "http://beszel/api/collections/containers/records", "http://beszel/api/collections/system_stats/records", "http://kuma/api/status-page/home", "http://kuma/api/status-page/heartbeat/home",
      "http://adguard/control/clients", "http://adguard/control/stats", "http://adguard/control/stats/config", "http://adguard/control/querylog?limit=100", "https://api.tailscale.com/api/v2/tailnet/-/devices",
      "https://api.github.com/user", "https://api.github.com/user/repos", "https://api.github.com/repos/example/home-hub/commits?per_page=10", "https://api.github.com/repos/example/robot/stats/commit_activity", "https://api.ebay.com/buy/browse/v1/item_summary/search?q=mini%20pc%2016gb",
      "https://api.thingiverse.com/search/phone%20stand/", "http://jellyfin/Items/Counts", "http://qbittorrent/api/v2/torrents/info", "https://nasa-public-data.s3.amazonaws.com/iss-coords/current/ISS_OEM/ISS.OEM_J2K_EPH.txt",
    ];
    for (const place of places) assert.equal((await ask(place)).status, 200, place);
  });

  test(`${called}: the hub's own readers take what the house sends`, async () => {
    const { now, good } = await houseAt(when);
    const { boardOf } = await load("trams/board.js");
    const rows = (await good("https://api.tfgm.com/odata/Metrolinks")).value;
    for (const [from, to, towards] of [[settings.TRAMS_FROM, settings.TRAMS_TO, settings.TRAMS_TOWARDS], [settings.TRAMS_TO, settings.TRAMS_FROM, settings.TRAMS_HOME_TOWARDS]]) assert.ok(boardOf(rows, { from, to, towards: towards.split(",") }, new Date(now)).trams.length > 0, `${from} has trams`);
    const { readStationFile } = await load("sky/station-file.js");
    const path = readStationFile(await good("https://nasa-public-data.s3.amazonaws.com/iss-coords/current/ISS_OEM/ISS.OEM_J2K_EPH.txt"));
    assert.ok(path.points.at(-1).at > now + 13 * dayMs);
    const { containersOf } = await load("beszel/read.js");
    const read = containersOf(await good("http://beszel/api/collections/containers/records"), "abcdefghijklmno", now);
    assert.deepEqual([read.containers.length, read.dropped, read.stale], [containers.length, 0, 0]);
    const { joined } = await load("kuma/read.js");
    assert.ok(joined(await good("http://kuma/api/status-page/home"), await good("http://kuma/api/status-page/heartbeat/home"), now).monitors.every((one) => one.state === "up"));
    const { lookupsOf } = await load("network/lookup-kinds.js");
    const lookups = lookupsOf(await good("http://adguard/control/stats"), now);
    assert.ok(lookups.today !== null && lookups.kinds.length > 3);
    const { matches } = await load("trams/timetable.js");
    const out = { from: settings.TRAMS_FROM, to: settings.TRAMS_TO };
    assert.ok(matches(saved("/data/tram-timetable/timetable.json"), { out, home: { from: out.to, to: out.from }, network: true, places: ["Harbour Steps", "Lantern Square"] }));
    const bins = saved("/data/bins/bins.json");
    assert.ok(bins.collections.length > 12 && bins.collections.every((one) => one.date >= when.slice(0, 10)));
  });

  test(`${called}: the football season fits the date`, async () => {
    const { now, good } = await houseAt(when);
    const { matches } = await good("https://api.football-data.org/v4/teams/7001/matches");
    assert.equal(matches.length, 22);
    assert.ok(matches.some((one) => one.status === "FINISHED") && matches.some((one) => Date.parse(one.utcDate) > now));
    assert.ok(matches.every((one) => (one.status === "TIMED") === Date.parse(one.utcDate) > now));
    const { standings, season } = await good("https://api.football-data.org/v4/competitions/ELC/standings");
    const [{ table }] = standings;
    assert.deepEqual(table.map((one) => one.position), Array.from({ length: 12 }, (_, index) => index + 1));
    assert.equal(table.reduce((all, one) => all + one.goalDifference, 0), 0);
    assert.ok(season.currentMatchday >= 12);
    for (const one of table) assert.equal(one.points, one.won * 3 + one.draw);
  });
}

test("a football match plays out: nobody meets twice in a round, and the score climbs to the final one", async () => {
  const { good } = await houseAt("2027-07-17T10:00:00Z");
  const { matches } = await good("https://api.football-data.org/v4/competitions/ELC/matches");
  for (let round = 1; round <= 22; round += 1) assert.equal(new Set(matches.filter((one) => one.matchday === round).flatMap((one) => [one.homeTeam.id, one.awayTeam.id])).size, 12);
  assert.equal(new Set(matches.map((one) => `${one.homeTeam.id}|${one.awayTeam.id}`)).size, 132);
  const next = matches.find((one) => one.status === "TIMED");
  const look = async (minutes) => (await good("https://api.football-data.org/v4/competitions/ELC/matches", { at: Date.parse(next.utcDate) + minutes * minuteMs })).matches.find((one) => one.id === next.id);
  assert.deepEqual([(await look(-1)).status, (await look(50)).status, (await look(120)).status], ["TIMED", "IN_PLAY", "FINISHED"]);
  assert.ok((await look(50)).score.fullTime.home <= (await look(120)).score.fullTime.home);
});

test("the music does what it's told", async () => {
  const { now, good } = await houseAt("2027-07-17T14:30:00Z");
  const player = (at = now) => good(`${spotify}/me/player`, { at });
  const put = (path, body) => good(`${spotify}/me/player${path}`, { method: "PUT", body });
  const first = await player();
  assert.equal(first.is_playing, true);
  assert.ok((await player(now + 9_000)).progress_ms - first.progress_ms === 9_000);
  await put("/pause");
  assert.equal((await player(now + 60_000)).progress_ms, first.progress_ms);
  await put("/play");
  await put("/seek?position_ms=30000");
  assert.equal((await player()).progress_ms, 30_000);
  await put("/volume?volume_percent=12");
  assert.equal((await player()).device.volume_percent, 12);
  await put("/shuffle?state=true");
  assert.equal((await player()).shuffle_state, true);
  await good(`${spotify}/me/player/next`, { method: "POST" });
  assert.notEqual((await player()).item.id, first.item.id);
  const { tracks } = await good(`${spotify}/search?q=good%20dog&type=track`);
  assert.equal(tracks.items[0].name, "Good Dog");
  await put("/play", { uris: [tracks.items[0].uri] });
  assert.equal((await player()).item.name, "Good Dog");
  assert.ok(isJpeg(await good((await player()).item.album.images[0].url)));
});

test("the weather changes through the day and the year, and agrees with itself", async () => {
  const daily = async (when) => (await (await houseAt(when)).good("https://api.open-meteo.com/v1/forecast?timezone=Europe%2FLondon&forecast_days=7")).daily;
  const mean = (list) => list.reduce((all, one) => all + one, 0) / list.length;
  const [winter, summer] = [await daily("2027-01-12T12:00:00Z"), await daily("2027-07-12T12:00:00Z")];
  assert.ok(mean(summer.temperature_2m_max) > mean(winter.temperature_2m_max) + 8);
  assert.ok(new Set(summer.temperature_2m_max).size > 3);
  for (const list of [winter, summer]) list.temperature_2m_max.forEach((most, index) => assert.ok(most >= list.temperature_2m_min[index]));
  for (const list of [winter, summer]) list.sunrise.forEach((rise, index) => assert.ok(rise < list.sunset[index]));
});

test("downloads move, stop and start, and the library plays on a screen", async () => {
  const { now, good } = await houseAt("2027-07-17T14:30:00Z");
  const all = (at = now) => good("http://qbittorrent/api/v2/torrents/info", { at });
  const [before] = await all();
  assert.ok((await all(now + 60_000))[0].progress > before.progress);
  await good("http://qbittorrent/api/v2/torrents/stop", { method: "POST", body: `hashes=${before.hash}` });
  const [held] = await all();
  assert.equal((await all(now + 10 * minuteMs))[0].progress, held.progress);
  const { Items } = await good("http://jellyfin/UserItems/Resume");
  const picture = Items[1].SeriesId ?? Items[1].Id;
  for (const item of Items) assert.match(item.Id + (item.SeriesId ?? ""), /^[0-9a-f]+$/);
  assert.ok(isJpeg(await good(`http://jellyfin/Items/${picture}/Images/Primary`)));
  const [screen] = await good("http://jellyfin/Sessions");
  await good(`http://jellyfin/Sessions/${screen.Id}/Playing?itemIds=${Items[0].Id}`, { method: "POST" });
  assert.ok((await good("http://jellyfin/Sessions")).some((one) => one.NowPlayingItem?.Id === Items[0].Id));
});

test("train boards give a believable reason, and a few minutes late counts as on time", async () => {
  const { now, good } = await houseAt("2027-07-15T08:00:00Z");
  const seen = [];
  for (let hour = 0; hour < 12; hour += 1) seen.push(...(await good("https://api1.raildata.org.uk/example/LDBWS/api/20220120/GetDepartureBoard/XAC?numRows=10", { at: now + hour * hourMs })).trainServices);
  assert.ok(seen.length > 60);
  assert.deepEqual([...new Set(seen.map((one) => one.destination[0].locationName))].sort(), ["Marlow Cross", "Tidewell"]);
  assert.ok(seen.filter((one) => one.etd === "On time").length > seen.length / 2);
  assert.ok(seen.some((one) => one.etd !== "On time"));
  assert.ok(!JSON.stringify(seen).includes("made-up"));
});

test("the commits make a year, and the list and the heat map agree", async () => {
  const { now, good } = await houseAt("2027-07-17T14:30:00Z");
  const weeks = await good("https://api.github.com/repos/example/home-hub/stats/commit_activity");
  assert.equal(weeks.length, 52);
  assert.ok(weeks.filter((one) => one.total > 0).length > 35);
  let listed = [];
  for (let page = 1; page < 20; page += 1) listed = listed.concat(await good(`https://api.github.com/repos/example/home-hub/commits?per_page=100&page=${page}&since=${new Date(weeks[0].week * 1000).toISOString()}`));
  assert.equal(listed.length, weeks.reduce((all, one) => all + one.total, 0));
  assert.ok(listed.every((one) => Date.parse(one.commit.author.date) <= now && /^[0-9a-f]{40}$/.test(one.sha)));
  assert.equal(new Set(listed.map((one) => one.sha)).size, listed.length);
});

test("the server's numbers add up and wander", async () => {
  const { now, good } = await houseAt("2027-07-17T14:30:00Z");
  const look = (at) => good("http://beszel/api/collections/containers/records", { at });
  const [one, other] = [await look(now), await look(now + 30 * minuteMs)];
  const total = one.items.reduce((all, item) => all + item.memory, 0);
  const host = (await good("http://beszel/api/collections/systems/records")).items[0];
  assert.ok(total * 1_048_576 < (host.info.mp / 100) * 8_160_000_000 * 1.08, `${total} MB in containers`);
  assert.notDeepEqual(one.items.map((item) => item.memory), other.items.map((item) => item.memory));
  const since = new Date(now - 2 * dayMs).toISOString().replace("T", " ");
  const history = await good(`http://beszel/api/collections/system_stats/records?filter=${encodeURIComponent(`(type='120m' && created>='${since}')`)}`);
  assert.ok(history.items.length >= 24);
});

test("bin days are on a Thursday, two weeks apart", () => {
  const dayAfter = (day, count) => new Date(Date.parse(`${day}T12:00:00Z`) + count * dayMs).toISOString().slice(0, 10);
  for (let index = 0; index < 14; index += 1) {
    const today = dayAfter("2027-02-22", index);
    const days = binDays(today, { dayAfter });
    assert.ok(days.every((one) => one.date >= today && new Date(`${one.date}T12:00:00Z`).getUTCDay() === 4));
    assert.deepEqual([...new Set(days.map((one) => one.bin))].sort(), ["BLACK", "BROWN", "FOOD", "GREEN"]);
  }
});

test("the dentist is never on a Sunday, and the weekend away is on a weekend", () => {
  for (let weekday = 0; weekday < 7; weekday += 1) {
    const found = Object.entries(plansFrom(weekday)).flatMap(([count, list]) => list.map(([name]) => [name, (((weekday + Number(count)) % 7) + 7) % 7]));
    assert.equal(found.length, 14);
    for (const [name, day] of found) if (/Dentist|Boiler|Vet|MOT|Haircut/.test(name)) assert.ok(day >= 1 && day <= 5, `${name} on ${day}`);
    assert.equal(found.find(([name]) => name === "Weekend by the sea")[1], 6);
  }
});

test("the printer's camera follows the print up", () => {
  assert.deepEqual([0, 30, 119, 121, 580, 700, 721, 821].map((seconds) => layerAt(seconds * 1000)), [0, 0, 0, 1, 24, 24, 0, 1]);
  for (const layer of [0, 1, 12, 24]) assert.ok(isJpeg(printerPicture(layer, 3)));
});

test("every drawn picture is a whole JPEG, and the same name draws the same one", () => {
  for (const scene of sceneNames) assert.ok(isJpeg(pictureFor(`a ${scene}`, { width: 64, height: 96, scene, paint: 2 })));
  assert.deepEqual(pictureFor("one", { width: 40 }), pictureFor("one", { width: 40 }));
  assert.ok(isJpeg(jpegOf(9, 7, new Float32Array(9 * 7 * 3).fill(120))));
});

test("nothing real is named", async () => {
  const { good, now } = await houseAt("2027-07-15T08:00:00Z");
  const words = [JSON.stringify(settings)];
  for (const place of [`https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${new Date(now - 30 * dayMs).toISOString()}&timeMax=${new Date(now + 30 * dayMs).toISOString()}`, "https://api.football-data.org/v4/competitions/ELC/standings", "https://api.tfgm.com/odata/Metrolinks", "https://api.github.com/user/repos", "http://jellyfin/Items?IncludeItemTypes=Movie,Series", `${spotify}/me/playlists`]) words.push(JSON.stringify(await good(place)));
  assert.doesNotMatch(words.join("\n"), /Leeds|Manchester|Salford|Sheffield|\bYork\b|London(?!")|Phil\b/);
});
