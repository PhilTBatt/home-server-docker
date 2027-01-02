import assert from "node:assert/strict";
import { test } from "node:test";
import { SourceFailed } from "./ask.js";
import { comingDays, comingWindow, couldntCheck, createMedia, keptMs, mediaPage, mostComing, mostDownloads, mostNewest, mostPlaying, mostRequests, quickMs, quickOldMs, requestAnswer, safeWhy, type Media, type MediaFacts, type MediaReaders, type MediaReads } from "./page.js";
import { mediaOff, type MediaSettings } from "./settings.js";
import { readConfig } from "../../config.js";
import type { Coming, Download, NewItem, Playing, Request, Torrent } from "./types.js";

const keys = { jellyfin: "jellyfin-key-0123456789", qbit: "qbit-key-0123456789" };
const allOn: MediaSettings = { ...mediaOff, jellyfin: true, sonarr: true, sonarrKey: "sonarr-key-0123456789", radarr: true, radarrKey: "radarr-key-0123456789", qbit: true, seerr: true, seerrKey: "seerr-key-0123456789", requests: true };
const now = new Date("2026-11-28T18:00:00Z");
const hour = 60 * 60 * 1000;

const newItem = (n: number, extra: Partial<NewItem> = {}): NewItem => ({ title: `Northern Lights ${n}`, kind: "episode", series: "Northern Lights", season: 1, episode: n, year: 2026, addedAt: new Date(now.getTime() - n * hour).toISOString(), poster: `jellyfin-item-${"a".repeat(31)}${n % 10}`, minutes: 24, tmdb: null, ...extra });
const playing = (n: number, extra: Partial<Playing> = {}): Playing => ({ title: `The Glass Orchard ${n}`, series: null, who: "Guest One", device: "Living Room", progress: 0.5, paused: false, poster: null, ...extra });
const coming = (hours: number, title: string, extra: Partial<Coming> = {}): Coming => ({ title, kind: "episode", series: "Harbour Watch", season: 2, episode: 3, at: new Date(now.getTime() + hours * hour).toISOString(), hasFile: false, poster: "sonarr-series-12", ...extra });
const download = (name: string, state: Download["state"], extra: Partial<Torrent> = {}): Torrent => ({ name, progress: 0.25, state, etaSeconds: 60, sizeBytes: 1000, speed: 500, seeds: 3, doneAt: null, hash: null, ...extra });
const request = (n: number, extra: Partial<Request> = {}): Request => ({ title: `Paper Moons ${n}`, kind: "film", status: "pending", requestedAt: new Date(now.getTime() - n * hour).toISOString(), by: "Housemate", tmdb: 1000 + n, owner: false, ...extra });

function stand(overrides: Partial<MediaReaders> = {}) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const note = (name: string, args: unknown) => calls.push({ name, args: args as Record<string, unknown> });
  const readers: MediaReaders = {
    readJellyfin: async (o) => (note("readJellyfin", o), { newest: [newItem(1)], playing: [playing(1)] }),
    jellyfinPoster: async (o) => (note("jellyfinPoster", o), { type: "image/jpeg", body: new Uint8Array([1]) }),
    readSonarr: async (o) => (note("readSonarr", o), [coming(5, "Sonarr one")]),
    readQueue: async (o, who) => (note("readQueue", { ...o, who }), []),
    readRadarr: async (o) => (note("readRadarr", o), [coming(2, "Radarr one", { kind: "film", series: null, season: null, episode: null, poster: "radarr-movie-4" })]),
    arrPoster: async (o) => (note("arrPoster", o), { type: "image/png", body: new Uint8Array([2]) }),
    readQbit: async (o) => (note("readQbit", o), [download("Item A", "downloading")]),
    readSeerrRequests: async (o) => (note("readSeerrRequests", o), [request(1)]),
    searchSeerr: async (o) => (note("searchSeerr", o), [{ mediaId: 7, kind: "film", title: "Paper Moons", year: 2025, status: "none" }]),
    requestSeerr: async (o) => (note("requestSeerr", o), { ok: true, status: "pending" }),
    ...overrides,
  };
  return { readers, calls };
}

const okReads = (parts: Partial<MediaReads>): MediaReads => ({ jellyfin: { state: "off" }, sonarr: { state: "off" }, radarr: { state: "off" }, qbit: { state: "off" }, seerr: { state: "off" }, ...parts });

test("with every source off nothing is asked and each source says off", async () => {
  const { readers, calls } = stand();
  const media = createMedia(mediaOff, keys, { readers, now: () => now });
  const page = await media.page();
  assert.deepEqual(page, { kind: "media", sources: { jellyfin: { state: "off", why: null }, sonarr: { state: "off", why: null }, radarr: { state: "off", why: null }, qbit: { state: "off", why: null }, seerr: { state: "off", why: null } }, playing: [], newest: [], coming: [], downloads: [], downloadTotals: { coming: 0, stuck: 0, speed: null }, requests: [], requestsOn: false });
  assert.equal(await media.poster("sonarr-series-1"), null);
  assert.equal(await media.poster(`jellyfin-item-${"b".repeat(32)}`), null);
  assert.equal(await media.poster("radarr-movie-1"), null);
  assert.deepEqual(calls, []);
});

test("each reader is asked with its own address and key, London's today and the 6 days after, and the same fetcher", async () => {
  const { readers, calls } = stand();
  const fetcher = (async () => Response.json({})) as typeof fetch;
  const page = await createMedia(allOn, keys, { readers, now: () => now, fetcher }).page();
  const byName = Object.fromEntries(calls.map((call) => [call.name, call.args]));
  assert.deepEqual(Object.keys(byName).sort(), ["readJellyfin", "readQbit", "readQueue", "readRadarr", "readSeerrRequests", "readSonarr"]);
  assert.deepEqual([byName.readJellyfin.url, byName.readJellyfin.key], ["http://jellyfin:8096", keys.jellyfin]);
  assert.deepEqual([byName.readQbit.url, byName.readQbit.key], ["http://qbittorrent:8081", keys.qbit]);
  assert.deepEqual([byName.readSonarr.url, byName.readSonarr.key], ["http://sonarr:8989", allOn.sonarrKey]);
  assert.deepEqual([byName.readRadarr.url, byName.readRadarr.key], ["http://radarr:7878", allOn.radarrKey]);
  assert.deepEqual([byName.readSeerrRequests.url, byName.readSeerrRequests.key], ["http://seerr:5055", allOn.seerrKey]);
  for (const name of ["readSonarr", "readRadarr"]) {
    assert.equal((byName[name].from as Date).toISOString(), "2026-11-28T00:00:00.000Z", "from the start of London's today");
    assert.equal((byName[name].to as Date).toISOString(), "2026-12-05T00:00:00.000Z", "to the start of the eighth London day");
  }
  for (const args of Object.values(byName)) assert.equal(args.fetcher, fetcher);
  assert.equal(comingDays, 7);
  assert.deepEqual(page.coming.map((item) => item.title), ["Radarr one", "Sonarr one"], "Sonarr and Radarr are merged, soonest first");
  assert.equal(page.requestsOn, true);
  assert.deepEqual(Object.values(page.sources).map((source) => source.state), ["ok", "ok", "ok", "ok", "ok"]);
});

test("of more downloads than fit, the ones kept are the soonest ready, and of the finished ones the latest", () => {
  const coming = Array.from({ length: 12 }, (_, n) => download(`D${n}`, "downloading", { etaSeconds: n === 3 ? null : 6000 - n * 300 }));
  const listed = (value: Torrent[]) => mediaPage(okReads({ qbit: { state: "ok", value } }), false, now).page.downloads.map((one) => one.name);
  assert.deepEqual(listed(coming), ["D11", "D10", "D9", "D8", "D7", "D6", "D5", "D4"]);
  const done = Array.from({ length: 10 }, (_, n) => download(`S${n}`, "seeding", { progress: 1, etaSeconds: null, doneAt: new Date(now.getTime() - (10 - n) * 60_000).toISOString() }));
  assert.deepEqual(listed(done), ["S9", "S8", "S7", "S6", "S5", "S4", "S3", "S2"]);
});

test("each list is cut to its size and put in its order", () => {
  const newest = [3, 1, 14, 2, 9, 4, 6, 5, 8, 7, 13, 10, 12, 11, 15].map((n) => newItem(n));
  newest.push(newItem(99, { addedAt: null }));
  const sonarr = [30, 1, 8, 3, 20, 40, 2, 4, 7, 6, 5, 9, 10, 11, 12, 13, 14, 15].map((h) => coming(h, `S${h}`));
  const radarr = [0.5, -1, 7 * 24 + 1, 7 * 24].map((h) => coming(h, `R${h}`, { kind: "film" }));
  const states: Download["state"][] = ["done", "seeding", "other", "paused", "queued", "stalled", "downloading", "done", "downloading", "seeding"];
  const { page, dropped } = mediaPage(okReads({
    jellyfin: { state: "ok", value: { newest, playing: [1, 2, 3, 4, 5, 6].map((n) => playing(n)) } },
    sonarr: { state: "ok", value: sonarr },
    radarr: { state: "ok", value: radarr },
    qbit: { state: "ok", value: states.map((state, n) => download(`D${n}-${state}`, state)) },
    seerr: { state: "ok", value: [5, 2, 9, 1, 3, 4, 8, 7, 6, 10].map((n) => request(n)).concat(request(0, { requestedAt: null })) },
  }), false, now);
  assert.equal(dropped, 0);
  assert.deepEqual([mostPlaying, mostNewest, mostComing, mostDownloads, mostRequests], [4, 12, 14, 8, 8]);
  assert.deepEqual(page.playing.map((item) => item.title), ["The Glass Orchard 1", "The Glass Orchard 2", "The Glass Orchard 3", "The Glass Orchard 4"]);
  assert.deepEqual(page.newest.map((item) => item.episode), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "newest first, ones with no date last");
  assert.deepEqual(page.coming.map((item) => item.title), ["R-1", "R0.5", "S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9", "S10", "S11", "S12"], "London's today, earlier today included, and the 6 days after, soonest first");
  assert.ok(!page.coming.some((item) => item.title === "R168" || item.title === "R169"));
  assert.deepEqual(page.downloads.map((item) => item.name), ["D6-downloading", "D8-downloading", "D5-stalled", "D4-queued", "D3-paused", "D1-seeding", "D9-seeding", "D0-done"], "active first");
  assert.deepEqual(page.requests.map((item) => item.title), [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `Paper Moons ${n}`), "newest first");
  assert.equal(page.requestsOn, false);
});

test("one odd field drops only that item and is counted, never blanking the page", () => {
  const good = newItem(1);
  const odd: unknown[] = [
    { ...good, title: 5 }, { ...good, title: "   " }, { ...good, kind: "movie" }, { ...good, season: -1 }, { ...good, season: 1.5 }, { ...good, year: 3000 },
    { ...good, addedAt: "not a date" }, { ...good, series: 4 }, null, "text", [good], { ...good, episode: "2" },
  ];
  const oddPlaying: unknown[] = [{ ...playing(1), progress: 1.5 }, { ...playing(1), progress: Number.NaN }, { ...playing(1), paused: "no" }, { ...playing(1), who: 3 }];
  const oddComing: unknown[] = [{ ...coming(1, "x"), at: null }, { ...coming(1, "x"), hasFile: 1 }, { ...coming(1, "x"), kind: "series" }];
  const oddDownloads: unknown[] = [{ ...download("x", "downloading"), progress: null }, { ...download("x", "downloading"), state: "checking" }, { ...download("x", "downloading"), etaSeconds: -5 }, { ...download("x", "downloading"), sizeBytes: 1.5 }];
  const oddRequests: unknown[] = [{ ...request(1), status: "lost" }, { ...request(1), kind: "tv" }, { ...request(1), by: {} }];
  const { page, dropped } = mediaPage(okReads({
    jellyfin: { state: "ok", value: { newest: [...odd, good], playing: [...oddPlaying, playing(2)] } },
    sonarr: { state: "ok", value: [...oddComing, coming(1, "fine")] },
    qbit: { state: "ok", value: [...oddDownloads, download("fine", "paused")] },
    seerr: { state: "ok", value: [...oddRequests, request(2)] },
  }), true, now);
  assert.deepEqual(page.newest, [good]);
  assert.deepEqual(page.playing.map((item) => item.title), ["The Glass Orchard 2"]);
  assert.deepEqual(page.coming.map((item) => item.title), ["fine"]);
  assert.deepEqual(page.downloads.map((item) => item.name), ["fine"]);
  assert.deepEqual(page.requests.map((item) => item.title), ["Paper Moons 2"]);
  assert.equal(dropped, odd.length + oddPlaying.length + oddComing.length + oddDownloads.length + oddRequests.length);
  const notLists = mediaPage(okReads({ jellyfin: { state: "ok", value: { newest: "x", playing: {} } }, sonarr: { state: "ok", value: null }, qbit: { state: "ok", value: 3 } }), false, now);
  assert.deepEqual([notLists.page.newest, notLists.page.playing, notLists.page.coming, notLists.page.downloads], [[], [], [], []]);
  assert.equal(mediaPage(okReads({ jellyfin: { state: "ok", value: null as never } }), false, now).page.newest.length, 0);
});

test("every text from a source is tidied and cut in UTF-16 units without splitting a surrogate pair", () => {
  const hidden = "A\u0000B\u200bC\u202eD\u2066E\ufeffF\u00adG\nH\tI";
  const long = "x".repeat(79) + "\u{1F3AC}";
  const { page } = mediaPage(okReads({
    jellyfin: { state: "ok", value: { newest: [newItem(1, { title: hidden, series: long })], playing: [playing(1, { who: "w".repeat(39) + "\u{1F600}", device: " Living\u200d Room " })] } },
    qbit: { state: "ok", value: [download("y".repeat(200), "downloading")] },
    seerr: { state: "ok", value: [request(1, { by: "\u202eHousemate\u202c" })] },
  }), false, now);
  assert.equal(page.newest[0].title, "A B C D E F G H I");
  assert.equal(page.newest[0].series, "x".repeat(79));
  assert.equal(page.playing[0].who, "w".repeat(39));
  assert.equal(page.playing[0].device, "Living Room");
  assert.equal(page.downloads[0].name.length, 80);
  assert.equal(page.requests[0].by, "Housemate");
  const json = JSON.stringify(page);
  assert.ok(!/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/.test(json.replace(/\\[nt"\\]/g, "")));
});

test("a poster is kept only when it matches the pattern, and the item stays either way", () => {
  const posters = [`jellyfin-item-${"0".repeat(32)}`, "sonarr-series-1", "radarr-movie-999999999", `jellyfin-item-${"A".repeat(32)}`, "sonarr-series-1234567890", "radarr-movie-x", "../etc", "http://example.org/a.jpg", 5, null];
  const { page } = mediaPage(okReads({ jellyfin: { state: "ok", value: { newest: posters.map((poster, n) => ({ ...newItem(n), poster })), playing: [] } } }), false, now);
  assert.equal(page.newest.length, posters.length);
  assert.deepEqual(page.newest.map((item) => item.poster).sort(), [`jellyfin-item-${"0".repeat(32)}`, "radarr-movie-999999999", "sonarr-series-1", null, null, null, null, null, null, null].sort());
});

test("every why is at most 80 characters of fixed wording, and never a key, a raw body or an odd character", async () => {
  const failing = (error: unknown) => async () => {
    throw error;
  };
  const cases: [unknown, string][] = [
    [new SourceFailed("Sonarr didn't answer within 5 seconds"), "Sonarr didn't answer within 5 seconds"],
    [new SourceFailed("Sonarr refused the key (401)", 401), "Sonarr refused the key (401)"],
    [new Error(`boom ${allOn.sonarrKey}`), "couldn't read Sonarr"],
    [new SourceFailed(`refused ${allOn.sonarrKey}`), couldntCheck],
    [new SourceFailed("x".repeat(81)), couldntCheck],
    [new SourceFailed("caf\u00e9 failed"), couldntCheck],
    [new SourceFailed("line\nbreak"), couldntCheck],
    [new SourceFailed(""), couldntCheck],
    ["a string", "couldn't read Sonarr"],
  ];
  for (const [error, why] of cases) {
    const { readers } = stand({ readSonarr: failing(error) });
    const page = await createMedia({ ...mediaOff, sonarr: true, sonarrKey: allOn.sonarrKey }, keys, { readers, now: () => now }).page();
    assert.deepEqual(page.sources.sonarr, { state: "failed", why }, String(error));
  }
  const { readers } = stand({ readJellyfin: failing(new SourceFailed(`no ${keys.jellyfin}`)), readQbit: failing(new SourceFailed(`no ${keys.qbit}`)), readRadarr: failing(new Error("raw <html> body")), readSeerrRequests: failing(new SourceFailed(`no ${allOn.seerrKey}`)) });
  const page = await createMedia(allOn, keys, { readers, now: () => now }).page();
  const whys = Object.values(page.sources).map((source) => source.why);
  assert.deepEqual(whys, [couldntCheck, null, "couldn't read Radarr", couldntCheck, couldntCheck]);
  assert.deepEqual(page.coming.map((item) => item.title), ["Sonarr one"], "one source failing never breaks another");
  for (const why of whys) assert.ok(why === null || (why.length <= 80 && /^[\x20-\x7E]+$/.test(why)));
  assert.equal(safeWhy(42, []), couldntCheck);
});

test("the page is read once a minute for every screen, and again when the clock goes back", async () => {
  const { readers, calls } = stand();
  const clock = { at: now.getTime() };
  const media = createMedia(allOn, keys, { readers, now: () => new Date(clock.at) });
  await Promise.all([media.page(), media.page(), media.page()]);
  assert.equal(calls.length, 7);
  clock.at += keptMs - 1;
  await media.page();
  assert.equal(calls.length, 7);
  clock.at += 1;
  await media.page();
  assert.equal(calls.length, 14);
  clock.at -= 1000;
  await media.page();
  assert.equal(calls.length, 21);
  assert.equal(keptMs, 60_000);
});

test("the log gets each source's state and counts only, never a title, name or key", async () => {
  const facts: MediaFacts[] = [];
  const { readers } = stand({ readQbit: async () => [download("Secret Download", "downloading"), { bad: true } as unknown as Torrent] });
  await createMedia(allOn, keys, { readers, now: () => now, log: (one) => facts.push(one) }).page();
  assert.deepEqual(facts, [{ jellyfin: "ok", sonarr: "ok", radarr: "ok", qbit: "ok", seerr: "ok", shown: 6, dropped: 1 }]);
});

test("a search keeps only well-formed finds, at most 10, and says a failure in fixed words", async () => {
  const good = { mediaId: 7, kind: "film", title: "Paper\u200b Moons", year: 2025, status: "none" };
  const many = Array.from({ length: 12 }, (_, n) => ({ ...good, mediaId: n + 1 }));
  const odd = [{ ...good, mediaId: 0 }, { ...good, mediaId: 1.5 }, { ...good, kind: "tv" }, { ...good, status: "gone" }, { ...good, title: "" }, { ...good, year: "2025" }];
  const { readers, calls } = stand({ searchSeerr: async (o) => (calls.push({ name: "searchSeerr", args: o as never }), [...odd, ...many] as never) });
  const media = createMedia(allOn, keys, { readers, now: () => now });
  const answer = await media.search("paper moons");
  assert.ok("found" in answer);
  assert.equal(answer.found.length, 10);
  assert.equal(answer.dropped, odd.length);
  assert.deepEqual(answer.found[0], { mediaId: 1, kind: "film", title: "Paper Moons", year: 2025, status: "none" });
  assert.deepEqual([calls[0].args.query, calls[0].args.url, calls[0].args.key], ["paper moons", "http://seerr:5055", allOn.seerrKey]);
  const failed = createMedia(allOn, keys, { readers: stand({ searchSeerr: async () => { throw new SourceFailed(`key ${allOn.seerrKey}`); } }).readers });
  assert.deepEqual(await failed.search("x"), { why: couldntCheck });
  const thrown = createMedia(allOn, keys, { readers: stand({ searchSeerr: async () => { throw new Error("raw"); } }).readers });
  assert.deepEqual(await thrown.search("x"), { why: "couldn't read Seerr" });
  const notList = createMedia(allOn, keys, { readers: stand({ searchSeerr: async () => ({}) as never }).readers });
  assert.deepEqual(await notList.search("x"), { why: couldntCheck });
});

test("a request's outcome is checked, and a failure is said in fixed words without a key", async () => {
  const asked: unknown[] = [];
  const media = createMedia(allOn, keys, { readers: stand({ requestSeerr: async (o) => (asked.push([o.mediaId, o.kind, o.key]), { ok: true, status: "pending\u202e" }) }).readers });
  assert.deepEqual(await media.request(7, "series"), { ok: true, status: "pending" });
  assert.deepEqual(asked, [[7, "series", allOn.seerrKey]]);
  assert.deepEqual(requestAnswer({ ok: true }, []), { ok: true, status: "requested" });
  assert.deepEqual(requestAnswer({ ok: false, why: "Seerr already has it" }, []), { ok: false, why: "Seerr already has it" });
  assert.deepEqual(requestAnswer({ ok: false, why: `key ${allOn.seerrKey}` }, [allOn.seerrKey]), { ok: false, why: couldntCheck });
  assert.deepEqual(requestAnswer({ ok: false, why: "x".repeat(90) }, []), { ok: false, why: couldntCheck });
  for (const odd of [null, "ok", { ok: "yes" }, []]) assert.deepEqual(requestAnswer(odd, []), { ok: false, why: couldntCheck });
  const thrown = createMedia(allOn, keys, { readers: stand({ requestSeerr: async () => { throw new SourceFailed("Seerr didn't answer within 5 seconds"); } }).readers });
  assert.deepEqual(await thrown.request(1, "film"), { ok: false, why: "Seerr didn't answer within 5 seconds" });
});

test("a request shows on the page at the next read, without waiting for the minute to be up, even when its answer never came", async () => {
  let made = [request(1)];
  let answers = true;
  const { readers } = stand({
    readSeerrRequests: async () => made,
    requestSeerr: async (o) => {
      made = [request(0, { title: `Asked for ${o.mediaId}`, tmdb: o.mediaId }), ...made];
      if (!answers) throw new SourceFailed("Seerr didn't answer within 5 seconds");
      return { ok: true, status: "pending" };
    },
  });
  const media = createMedia(allOn, keys, { readers, now: () => now });
  const titles = async () => (await media.page()).requests.map((one) => one.title);
  assert.deepEqual(await titles(), ["Paper Moons 1"]);
  await media.request(7, "film");
  assert.deepEqual(await titles(), ["Asked for 7", "Paper Moons 1"]);
  answers = false;
  await media.request(8, "film");
  assert.ok((await titles()).includes("Asked for 8"), "it may have gone in, so the page asks again");
});

test("the window runs from the start of London's today to the start of the eighth London day, across a clock change too", () => {
  const cases: [string, string, string][] = [
    ["2026-11-28T18:00:00Z", "2026-11-28T00:00:00.000Z", "2026-12-05T00:00:00.000Z"],
    ["2026-07-10T23:30:00Z", "2026-07-10T23:00:00.000Z", "2026-07-17T23:00:00.000Z"],
    ["2026-07-10T22:30:00Z", "2026-07-09T23:00:00.000Z", "2026-07-16T23:00:00.000Z"],
    ["2026-03-26T12:00:00Z", "2026-03-26T00:00:00.000Z", "2026-04-01T23:00:00.000Z"],
    ["2026-10-22T12:00:00Z", "2026-10-21T23:00:00.000Z", "2026-10-29T00:00:00.000Z"],
    ["2026-12-30T09:00:00Z", "2026-12-30T00:00:00.000Z", "2027-01-06T00:00:00.000Z"],
  ];
  for (const [at, from, to] of cases) {
    const window = comingWindow(new Date(at));
    assert.deepEqual([window.from.toISOString(), window.to.toISOString()], [from, to], at);
  }
  assert.equal(comingDays, 7);
  const { page } = mediaPage(okReads({ sonarr: { state: "ok", value: [coming(-17.5, "aired this morning"), coming(-18.5, "aired yesterday"), coming(7 * 24 - 18, "eighth day"), coming(7 * 24 - 18.5, "last of the seventh")] } }), false, now);
  assert.deepEqual(page.coming.map((item) => item.title), ["aired this morning", "last of the seventh"]);
});

test("a poster is served only if the page last built showed it, and any other id is refused without asking anyone", async () => {
  const shown = `jellyfin-item-${"a".repeat(31)}1`;
  const { readers, calls } = stand();
  const media = createMedia(allOn, keys, { readers, now: () => now });
  assert.equal(await media.poster(shown), null, "before any page is built nothing is served");
  await media.page();
  const before = calls.length;
  for (const id of ["sonarr-series-99", "radarr-movie-1", `jellyfin-item-${"c".repeat(32)}`]) assert.equal(await media.poster(id), null, id);
  assert.equal(calls.length, before, "no outside call for an id the page didn't show");
  for (const id of [shown, "sonarr-series-12", "radarr-movie-4"]) assert.notEqual(await media.poster(id), null, id);
  assert.deepEqual(calls.slice(before).map((call) => call.name), ["jellyfinPoster", "arrPoster", "arrPoster"]);
});

test("MEDIA_POSTER_SIZE=small asks every source for its small poster, and unset or off asks exactly as before", async () => {
  const sizes = async (settings: MediaSettings) => {
    const { readers, calls } = stand();
    const media = createMedia(settings, keys, { readers, now: () => now });
    await media.page();
    for (const id of [`jellyfin-item-${"a".repeat(31)}1`, "sonarr-series-12", "radarr-movie-4"]) await media.poster(id);
    return calls.filter((call) => call.name.endsWith("Poster")).map((call) => ("size" in call.args ? call.args.size : "none"));
  };
  assert.deepEqual(await sizes({ ...allOn, posterSize: "small" }), ["small", "small", "small"]);
  assert.deepEqual(await sizes(allOn), ["none", "none", "none"]);
});

test("MEDIA_POSTER_SIZE is read from api/.env: small gives the small posters, unset or off leaves the media settings as they were, anything else is refused", () => {
  const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", MEDIA_JELLYFIN: "on" };
  const before = readConfig(env).media;
  assert.equal(before.posterSize, undefined);
  assert.ok(!("posterSize" in before));
  assert.deepEqual(readConfig({ ...env, MEDIA_POSTER_SIZE: "off" }).media, before);
  assert.deepEqual(readConfig({ ...env, MEDIA_POSTER_SIZE: "" }).media, before);
  assert.deepEqual(readConfig({ ...env, MEDIA_POSTER_SIZE: "small" }).media, { ...before, posterSize: "small" });
  assert.throws(() => readConfig({ ...env, MEDIA_POSTER_SIZE: "tiny" }), /MEDIA_POSTER_SIZE \(off or small\)/);
});

test("a page read that throws isn't kept, so the next ask reads again at once", async () => {
  let fail = true;
  const { readers } = stand();
  const media = createMedia(allOn, keys, { readers, now: () => now, log: () => {
    if (fail) throw new Error("the log broke");
  } });
  await assert.rejects(media.page());
  fail = false;
  assert.equal((await media.page()).kind, "media");
});

test("a download gets Sonarr's or Radarr's name and poster by its hash, keeps its own when there's no match, and the hash goes no further", async () => {
  const names = { Sonarr: [{ hash: "a".repeat(40), title: "Harbour Town", season: 2, episode: 5, poster: "sonarr-series-12" }], Radarr: [{ hash: "b".repeat(40), title: "Winter Road", season: null, episode: null, poster: "radarr-movie-4" }] };
  const { readers } = stand({ readQbit: async () => [download("Harbour.Town.S02E05", "downloading", { hash: "a".repeat(40) }), download("Winter.Road.2026", "stalled", { hash: "b".repeat(40), speed: 0, seeds: 0 }), download("Raw.Name", "queued", { hash: "c".repeat(40) })], readQueue: async (_o, who) => names[who] });
  const media = createMedia(allOn, keys, { readers, now: () => now });
  const page = await media.page();
  assert.deepEqual(page.downloads.map((one) => [one.name, one.title, one.season, one.episode, one.poster]), [["Harbour.Town.S02E05", "Harbour Town", 2, 5, "sonarr-series-12"], ["Winter.Road.2026", "Winter Road", null, null, "radarr-movie-4"], ["Raw.Name", null, null, null, null]]);
  assert.ok(!JSON.stringify(page).includes("a".repeat(40)));
  assert.deepEqual(page.downloadTotals, { coming: 3, stuck: 1, speed: 500 });
  assert.notEqual(await media.poster("radarr-movie-4"), null, "its poster can be asked for");
});

test("names that can't be read leave the downloads as they are, and with qBittorrent off nobody's asked for them", async () => {
  const { readers } = stand({ readQueue: async () => { throw new SourceFailed("couldn't reach Sonarr"); } });
  const page = await createMedia(allOn, keys, { readers, now: () => now }).page();
  assert.deepEqual([page.downloads[0].name, page.downloads[0].title, page.sources.sonarr.state], ["Item A", null, "ok"]);
  const off = stand();
  await createMedia({ ...allOn, qbit: false }, keys, { readers: off.readers, now: () => now }).page();
  assert.ok(!off.calls.some((call) => call.name === "readQueue"));
});

test("the totals count every download, not only the ones the page has room for, and leave the speed out when one can't be read", () => {
  const many = Array.from({ length: 40 }, (_, n) => download(`D${n}`, n % 10 === 0 ? "error" : "downloading"));
  const { page } = mediaPage(okReads({ qbit: { state: "ok", value: [...many, download("Old", "seeding", { progress: 1 }), download("Done", "done", { progress: 1 })] } }), false, now);
  assert.equal(page.downloads.length, mostDownloads);
  assert.deepEqual(page.downloadTotals, { coming: 40, stuck: 4, speed: 36 * 500 });
  assert.equal(mediaPage(okReads({ qbit: { state: "ok", value: [...many, download("x", "downloading", { speed: null })] } }), false, now).page.downloadTotals.speed, null);
});

const quickOf = (media: Media) => {
  assert.ok(media.quick, "the reader has a quick page");
  return media.quick();
};
const turn = () => new Promise<void>((done) => setImmediate(done));
const atOnce = async <T>(asked: Promise<T>): Promise<T | "waiting"> => Promise.race([asked, turn().then(turn).then(() => "waiting" as const)]);

test("the quick page is the page itself for four seconds, then asks only qBittorrent again, every four seconds at most, and puts the new downloads beside everything it kept", async () => {
  let coming = [download("Harbour.Town.S02E05", "downloading", { hash: "a".repeat(40), progress: 0.25 })];
  const { readers, calls } = stand({ readQueue: async (o, who) => (calls.push({ name: "readQueue", args: { ...o, who } as never }), who === "Sonarr" ? [{ hash: "a".repeat(40), title: "Harbour Town", season: 2, episode: 5, poster: "sonarr-series-12" }] : []), readQbit: async (o) => (calls.push({ name: "readQbit", args: o as never }), coming) });
  const clock = { at: now.getTime() };
  const facts: MediaFacts[] = [];
  const media = createMedia(allOn, keys, { readers, now: () => new Date(clock.at), log: (one) => facts.push(one) });
  const whole = await media.page();
  assert.equal(calls.length, 7);
  assert.equal(await quickOf(media), whole);
  clock.at += quickMs - 1;
  coming = [download("Harbour.Town.S02E05", "downloading", { hash: "a".repeat(40), progress: 0.5 }), download("Raw.Name", "queued")];
  assert.equal(await quickOf(media), whole);
  assert.equal(calls.length, 7, "nobody's asked in the first four seconds");
  clock.at += 1;
  const first = await quickOf(media);
  assert.deepEqual(calls.slice(7).map((call) => [call.name, call.args.url, call.args.key]), [["readQbit", "http://qbittorrent:8081", keys.qbit]]);
  assert.deepEqual(first.downloads.map((one) => [one.name, one.progress, one.title, one.season, one.poster]), [["Harbour.Town.S02E05", 0.5, "Harbour Town", 2, "sonarr-series-12"], ["Raw.Name", 0.25, null, null, null]]);
  assert.deepEqual(first.downloadTotals, { coming: 2, stuck: 0, speed: 500 });
  assert.deepEqual({ ...first, downloads: whole.downloads, downloadTotals: whole.downloadTotals }, whole, "the rest is what the full read found");
  assert.ok(!JSON.stringify(first).includes("a".repeat(40)));
  assert.deepEqual(facts.map((one) => one.shown), [6], "only a whole read is logged, never the quick one");
  assert.equal(await media.page(), whole, "the full page is still the full read's");
  coming = [];
  clock.at += quickMs - 1;
  assert.equal(await quickOf(media), first);
  assert.equal(calls.length, 8, "not twice in four seconds");
  clock.at += 1;
  assert.equal(await quickOf(media), first, "the one before is given while qBittorrent is asked");
  assert.deepEqual(calls.slice(8).map((call) => call.name), ["readQbit"]);
  await turn();
  assert.deepEqual((await quickOf(media)).downloads, []);
  assert.equal(calls.length, 9);
  clock.at = now.getTime() + keptMs;
  coming = [download("Late.One", "downloading")];
  const next = await quickOf(media);
  assert.deepEqual(calls.slice(9).map((call) => call.name).sort(), ["readJellyfin", "readQbit", "readQueue", "readQueue", "readRadarr", "readSeerrRequests", "readSonarr"], "a minute on everything is read again");
  assert.equal(next, await media.page());
  assert.deepEqual(next.downloads.map((one) => one.name), ["Late.One"]);
  clock.at += quickMs - 1;
  coming = [];
  assert.equal(await quickOf(media), next, "and the quick one from before is dropped with it");
  assert.equal(calls.length, 16);
  assert.deepEqual([quickMs, quickOldMs], [4_000, 12_000]);
});

test("while qBittorrent is being asked again the quick page before is given at once, unless it's twelve seconds old", async () => {
  for (const [gap, waits] of [[quickMs, false], [quickOldMs - 1, false], [quickOldMs, true]] as const) {
    let coming: Torrent[] | null = [download("First", "downloading")];
    let give: (list: Torrent[]) => void = () => undefined;
    let wanted = 0;
    const { readers } = stand({ readQbit: async () => (wanted += 1, coming ?? new Promise<Torrent[]>((resolve) => (give = resolve))) });
    const clock = { at: now.getTime() };
    const media = createMedia(allOn, keys, { readers, now: () => new Date(clock.at) });
    await media.page();
    clock.at += quickMs;
    coming = [download("Second", "downloading")];
    const before = await quickOf(media);
    assert.deepEqual(before.downloads.map((one) => one.name), ["Second"]);
    coming = null;
    clock.at += gap;
    const asked = quickOf(media);
    const got = await atOnce(asked);
    assert.equal(wanted, 3, "it's asked either way");
    assert.equal(got, waits ? "waiting" : before, `${gap} ms on`);
    give([download("Third", "downloading")]);
    if (waits) assert.deepEqual((await asked).downloads.map((one) => one.name), ["Third"]);
    await turn();
    const after = await quickOf(media);
    assert.deepEqual(after.downloads.map((one) => one.name), ["Third"], "what came in is the next one's answer");
    assert.equal(wanted, 3);
  }
});

test("a quick read qBittorrent doesn't answer never throws or loses the rest of the page, and with qBittorrent off the quick page is just the page", async () => {
  let fail = false;
  const { readers, calls } = stand({ readQbit: async () => {
    if (fail) throw new SourceFailed("qBittorrent didn't answer within 5 seconds");
    return [download("Item A", "downloading")];
  } });
  const clock = { at: now.getTime() };
  const media = createMedia(allOn, keys, { readers, now: () => new Date(clock.at) });
  const whole = await media.page();
  fail = true;
  clock.at += quickMs;
  const quick = await quickOf(media);
  assert.equal(quick, whole, "the full read's answer stands in");
  assert.deepEqual([quick.downloads.map((one) => one.name), quick.sources.qbit], [["Item A"], { state: "ok", why: null }]);
  assert.deepEqual([quick.newest, quick.coming, quick.playing, quick.requests], [whole.newest, whole.coming, whole.playing, whole.requests]);
  assert.equal(calls.length, 6, "nothing else was asked again");
  fail = false;
  clock.at += quickMs;
  await quickOf(media);
  await turn();
  assert.deepEqual((await quickOf(media)).downloads.map((one) => one.name), ["Item A"], "and it's back once qBittorrent is");

  const off = stand();
  const time = { at: now.getTime() };
  const without = createMedia({ ...allOn, qbit: false }, keys, { readers: off.readers, now: () => new Date(time.at) });
  const page = await without.page();
  const asked = off.calls.length;
  for (const ms of [quickMs, quickMs, quickOldMs]) {
    time.at += ms;
    assert.equal(await quickOf(without), page);
  }
  assert.equal(off.calls.length, asked);
  assert.ok(!off.calls.some((call) => call.name === "readQbit"));
});
