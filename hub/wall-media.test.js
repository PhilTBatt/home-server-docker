// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { activeFirst, agoWords, chipView, columns, dayAfter, downloadView, episodeTag, etaWords, isMediaPage, isPoster, lettersOf, londonClockOf, londonDay, mediaNote, mediaView, most, moreWords, newView, percentOf, playingView, posterUrl, posterView, readMediaPage, requestView, requestWords, shareRows, sizes, sizeWords, sourceOf, sourceWord, stage, toneOf, tones, weekStrip } from "./wall-media.js";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";

const now = Date.parse("2026-11-28T19:00:00Z");
const hex = "0123456789abcdef0123456789abcdef";
const ok = () => ({ state: /** @type {const} */ ("ok"), why: null });

/**
 * @param {number} i
 * @returns {import("./wall-media.js").NewItem}
 */
function newItem(i) {
  return { title: i % 2 === 0 ? `Northern Lights ${i}` : `Episode ${i}`, kind: i % 2 === 0 ? "film" : "episode", series: i % 2 === 0 ? null : "Field Notes", season: i % 2 === 0 ? null : 2, episode: i % 2 === 0 ? null : i, year: i % 2 === 0 ? 2025 : null, addedAt: new Date(now - (i + 1) * 3_600_000).toISOString(), poster: i % 3 === 0 ? `jellyfin-item-${hex}` : null };
}

/**
 * @param {number} i
 * @returns {import("./wall-media.js").Coming}
 */
function coming(i) {
  return { title: `Chapter ${i}`, kind: i % 3 === 0 ? "film" : "episode", series: i % 3 === 0 ? null : "Paper Moons", season: 1, episode: i + 1, at: new Date(now + (i * 11 + 2) * 3_600_000).toISOString(), hasFile: i % 4 === 0, poster: `sonarr-series-${i + 1}` };
}

/**
 * @param {number} i
 * @returns {import("./wall-media.js").Download}
 */
function download(i) {
  return { name: `Glass Coast part ${i}`, progress: (i * 13) % 100 / 100, state: /** @type {const} */ (["downloading", "paused", "seeding", "stalled", "queued", "done", "other"])[i % 7], etaSeconds: 600 + i * 60, sizeBytes: 4_200_000_000 + i };
}

/**
 * @param {number} i
 * @returns {import("./wall-media.js").Request}
 */
function request(i) {
  return { title: `Quiet Orbit ${i}`, kind: i % 2 === 0 ? "film" : "series", status: /** @type {const} */ (["pending", "approved", "available", "partly available", "declined", "processing", "other"])[i % 7], requestedAt: new Date(now - i * 86_400_000).toISOString(), by: i % 2 === 0 ? "Sam" : null };
}

/**
 * @param {number} i
 * @returns {import("./wall-media.js").Playing}
 */
function playing(i) {
  return { title: `The Long Harbour ${i}`, series: i === 0 ? null : "Small Hours", who: "Sam", device: "Living room TV", progress: i === 2 ? null : 0.42, paused: i === 1, poster: i === 0 ? "radarr-movie-45" : null };
}

/**
 * @param {Partial<import("./wall-media.js").MediaPage>} [extra]
 * @param {{ playing?: number, newest?: number, coming?: number, downloads?: number, requests?: number }} [counts]
 * @returns {import("./wall-media.js").MediaPage}
 */
function page(extra = {}, counts = {}) {
  const n = { playing: 2, newest: 12, coming: 14, downloads: 8, requests: 8, ...counts };
  return {
    kind: "media",
    sources: { jellyfin: ok(), sonarr: ok(), radarr: ok(), qbit: ok(), seerr: ok() },
    playing: Array.from({ length: n.playing }, (_, i) => playing(i)),
    newest: Array.from({ length: n.newest }, (_, i) => newItem(i)),
    coming: Array.from({ length: n.coming }, (_, i) => coming(i)),
    downloads: Array.from({ length: n.downloads }, (_, i) => download(i)),
    requests: Array.from({ length: n.requests }, (_, i) => request(i)),
    requestsOn: true,
    ...extra,
  };
}

/**
 * @param {import("./wall-media.js").Box} a
 * @param {import("./wall-media.js").Box} b
 */
function overlaps(a, b) {
  return a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
}

/**
 * @param {import("./wall-media.js").MediaView} view
 */
function assertLaidOut(view) {
  const boxes = [view.playing.box, view.newest.box, view.coming.box, view.downloads.box, view.requests.box];
  boxes.forEach((box, i) => {
    assert.ok(box.left >= 0 && box.top >= 70 && box.left + box.width <= stage.width - 32 && box.top + box.height <= columns.bottom, `section ${i} inside: ${JSON.stringify(box)}`);
    assert.ok(box.height >= sizes.head, `section ${i} has room for its heading`);
    boxes.forEach((other, j) => assert.ok(j <= i || !overlaps(box, other), `sections ${i} and ${j} apart`));
  });
  const d = view.downloads;
  assert.ok(sizes.head + (d.rows.length === 0 ? sizes.message : d.rows.length * sizes.downloadRow) <= d.box.height);
  const r = view.requests;
  assert.ok(sizes.head + (r.rows.length === 0 ? sizes.message : r.rows.length * sizes.requestRow) + (r.hint === "" ? 0 : sizes.hint) <= r.box.height);
  const chipRoom = view.coming.box.height - sizes.head - sizes.day.head;
  for (const day of view.coming.days) {
    const used = (day.chips.length + (day.more === "" ? 0 : 1)) * (sizes.day.chip + sizes.day.gap) - sizes.day.gap;
    assert.ok(used <= chipRoom, `${day.key}'s chips fit: ${used} in ${chipRoom}`);
    assert.ok(day.left + day.width <= columns.left.left + columns.left.width);
  }
  const across = view.newest.items.length;
  assert.ok(across * sizes.poster.width + Math.max(0, across - 1) * sizes.poster.gap <= columns.left.width);
}

test("a full page is read as it is, and every list stays within the contract's limits", () => {
  const read = readMediaPage(page());
  assert.ok(read !== null);
  assert.equal(read.dropped, 0);
  assert.deepEqual(read.page, page());
  assert.equal(isMediaPage(page({}, { playing: 0, newest: 0, coming: 0, downloads: 0, requests: 0 })), true);
  assert.deepEqual(most, { playing: 4, newest: 12, coming: 14, downloads: 8, requests: 8 });
});

test("the page's top level is checked strictly: a wrong shape isn't drawn at all", () => {
  const good = page();
  for (const bad of [
    null,
    [],
    "media",
    { ...good, kind: "network" },
    { ...good, requestsOn: "yes" },
    { ...good, requestsOn: undefined },
    { ...good, sources: null },
    { ...good, sources: [] },
    { ...good, sources: { ...good.sources, seerr: undefined } },
    { ...good, sources: { ...good.sources, qbit: { state: "fine", why: null } } },
    { ...good, sources: { ...good.sources, jellyfin: "ok" } },
    { ...good, playing: null },
    { ...good, newest: {} },
    { ...good, coming: "soon" },
    { ...good, downloads: undefined },
    { ...good, requests: 3 },
  ]) assert.equal(readMediaPage(bad), null, JSON.stringify(bad)?.slice(0, 120));
});

test("a bad why never shows: the source says couldn't check in fixed words", () => {
  for (const why of [5, "", " ", "x".repeat(81), "key\u0000abc", "a\u202eb", "\ud83d lone", ["no"]]) {
    assert.deepEqual(sourceOf({ state: "failed", why }), { state: "failed", why: null }, String(why));
    assert.deepEqual(sourceOf({ state: "off", why }), { state: "off", why: null }, "an off source with a bad why stays off");
    assert.deepEqual(sourceOf({ state: "ok", why }), { state: "ok", why: null });
  }
  assert.deepEqual(sourceOf({ state: "failed", why: "Sonarr didn't answer in time" }), { state: "failed", why: "Sonarr didn't answer in time" });
  assert.deepEqual(sourceOf({ state: "failed", why: "x".repeat(80) })?.why, "x".repeat(80));
  assert.deepEqual([sourceWord({ state: "ok", why: null }), sourceWord({ state: "off", why: null }), sourceWord({ state: "failed", why: null })], ["ok", "off", "couldn't check"]);
  const failed = page({ sources: { ...page().sources, sonarr: { state: "failed", why: "Sonarr didn't answer in time" }, seerr: /** @type {any} */ ({ state: "failed", why: 7 }) } });
  const read = readMediaPage(failed);
  assert.ok(read !== null);
  const view = mediaView(read.page, { now });
  assert.equal(view.whys, "Sonarr: Sonarr didn't answer in time \u00b7 Seerr: couldn't check");
});

test("one odd item is dropped and counted, and everything else is still drawn", () => {
  const good = page();
  /** @type {Array<[keyof import("./wall-media.js").MediaPage, Record<string, unknown>]>} */
  const changes = [
    ["playing", { title: "" }],
    ["playing", { title: "x".repeat(81) }],
    ["playing", { title: "a\u0007bell" }],
    ["playing", { series: "right\u202eleft" }],
    ["playing", { who: "x".repeat(41) }],
    ["playing", { device: "\u200bTV" }],
    ["playing", { progress: 1.2 }],
    ["playing", { progress: -0.1 }],
    ["playing", { progress: Number.NaN }],
    ["playing", { progress: "half" }],
    ["playing", { paused: "no" }],
    ["newest", { title: null }],
    ["newest", { kind: "documentary" }],
    ["newest", { season: -1 }],
    ["newest", { episode: 1.5 }],
    ["newest", { year: 12 }],
    ["newest", { addedAt: "yesterday" }],
    ["newest", { addedAt: "2026-13-45T00:00:00Z" }],
    ["newest", { series: `${"x".repeat(79)}\ud83d` }],
    ["coming", { at: null }],
    ["coming", { at: "soon" }],
    ["coming", { kind: "series" }],
    ["coming", { hasFile: 1 }],
    ["coming", { title: "\ude00 lone" }],
    ["downloads", { name: "" }],
    ["downloads", { progress: null }],
    ["downloads", { progress: 2 }],
    ["downloads", { state: "checking" }],
    ["downloads", { etaSeconds: -5 }],
    ["downloads", { sizeBytes: "4 GB" }],
    ["requests", { status: "lost" }],
    ["requests", { kind: "music" }],
    ["requests", { by: "x".repeat(41) }],
    ["requests", { requestedAt: 5 }],
  ];
  for (const [list, change] of changes) {
    const items = /** @type {unknown[]} */ (good[list]);
    const odd = { ...page(), [list]: [{ .../** @type {object} */ (items[0]), ...change }, ...items.slice(1)] };
    const read = readMediaPage(odd);
    assert.ok(read !== null, `${list} ${JSON.stringify(change)} still draws the page`);
    assert.equal(read.dropped, 1, `${list} ${JSON.stringify(change)} is dropped`);
    assert.equal(/** @type {unknown[]} */ (read.page[list]).length, items.length - 1);
  }
  const junk = { ...page(), playing: [null, 5, "x", playing(0)], requests: [{}, request(0)] };
  const read = readMediaPage(junk);
  assert.equal(read?.dropped, 4);
  assert.equal(read?.page.playing.length, 1);
  assert.equal(mediaView(/** @type {any} */ (read).page, { now, dropped: read?.dropped }).dropped, "4 items couldn't be shown.");
  assert.equal(mediaView(page(), { now, dropped: 1 }).dropped, "1 item couldn't be shown.");
  assert.equal(mediaView(page(), { now }).dropped, "");
});

test("lists longer than the contract's limits keep the first ones and count the rest", () => {
  const long = page({}, { playing: 6, newest: 15, coming: 20, downloads: 9, requests: 10 });
  const read = readMediaPage(long);
  assert.ok(read !== null);
  assert.deepEqual([read.page.playing.length, read.page.newest.length, read.page.coming.length, read.page.downloads.length, read.page.requests.length], [4, 12, 14, 8, 8]);
  assert.equal(read.dropped, 2 + 3 + 6 + 1 + 2);
  assert.equal(read.page.newest[0].title, newItem(0).title);
});

test("lengths are UTF-16 units and a split surrogate pair is refused", () => {
  const pair = "\ud83c\udfac";
  const title = `${"x".repeat(78)}${pair}`;
  assert.equal(title.length, 80);
  assert.equal(readMediaPage({ ...page(), newest: [{ ...newItem(0), title }] })?.dropped, 0);
  assert.equal(readMediaPage({ ...page(), newest: [{ ...newItem(0), title: `${title}x` }] })?.dropped, 1);
  assert.equal(readMediaPage({ ...page(), newest: [{ ...newItem(0), title: `${"x".repeat(79)}\ud83c` }] })?.dropped, 1);
  assert.equal(readMediaPage({ ...page(), requests: [{ ...request(0), by: "x".repeat(40) }] })?.dropped, 0);
  assert.equal(readMediaPage({ ...page(), playing: [{ ...playing(0), who: `${"x".repeat(38)}${pair}` }] })?.dropped, 0);
  assert.equal(lettersOf(`${pair} Story`), "S");
  assert.equal(lettersOf("\u00e9t\u00e9 Paper"), "\u00c9P");
});

test("only a poster id matching the contract's pattern becomes an address on the hub, anything else a plain tile", () => {
  for (const id of [`jellyfin-item-${hex}`, "sonarr-series-1", "sonarr-series-123456789", "radarr-movie-45"]) {
    assert.equal(isPoster(id), true, id);
    assert.equal(posterUrl(id), `/api/media/poster/${id}`);
  }
  for (const id of [null, 5, "", `jellyfin-item-${hex.toUpperCase()}`, `jellyfin-item-${hex}0`, `jellyfin-item-${hex.slice(1)}`, "sonarr-series-1234567890", "sonarr-movie-1", "radarr-series-1", "radarr-movie-", "radarr-movie-1/../../wall", "../radarr-movie-1", "radarr-movie-1?x=1", "https://example.org/a.jpg", "radarr-movie-1\n", " radarr-movie-1", "jellyfin-item-g123456789abcdef0123456789abcdef"]) {
    assert.equal(isPoster(id), false, String(id));
    assert.equal(posterUrl(id), null);
  }
  const read = readMediaPage({ ...page(), newest: [{ ...newItem(0), poster: "https://example.org/x.jpg" }, { ...newItem(1), poster: 7 }] });
  assert.equal(read?.dropped, 0, "an odd poster only loses the poster, not the item");
  assert.deepEqual(read?.page.newest.map((one) => one.poster), [null, null]);
  const tile = posterView("The Long Harbour", null);
  assert.deepEqual(tile, { url: null, tone: toneOf("The Long Harbour"), letters: "LH" });
  assert.ok(tones.includes(tile.tone));
  assert.equal(toneOf("Northern Lights"), toneOf("Northern Lights"));
  assert.equal(lettersOf("!!!"), "?");
});

test("the week strip is seven London days from London's today, through the clocks changing", () => {
  assert.equal(londonDay(Date.parse("2026-07-01T23:30:00Z")), "2026-07-02");
  assert.equal(londonDay(Date.parse("2026-11-28T23:30:00Z")), "2026-11-28");
  const summer = weekStrip(Date.parse("2026-07-01T23:30:00Z"));
  assert.equal(summer[0].key, "2026-07-02");
  assert.deepEqual(summer.slice(0, 3).map((day) => day.name), ["Today", "Fri", "Sat"]);
  const autumn = weekStrip(Date.parse("2026-10-22T12:00:00Z"));
  assert.deepEqual(autumn.map((day) => day.key), ["2026-10-22", "2026-10-23", "2026-10-24", "2026-10-25", "2026-10-26", "2026-10-27", "2026-10-28"]);
  assert.equal(new Set(autumn.map((day) => day.key)).size, 7);
  assert.equal(autumn[3].date, "25 Oct");
  assert.equal(dayAfter("2026-12-31", 1), "2027-01-01");
  assert.deepEqual(autumn.map((day) => day.today), [true, false, false, false, false, false, false]);
  assert.equal(londonClockOf("2026-07-01T20:00:00Z"), "21:00");
  assert.equal(londonClockOf("2026-11-28T20:00:00Z"), "20:00");
});

test("what's coming goes under its London day, soonest first, with more than fits counted", () => {
  const at = (/** @type {string} */ iso, /** @type {Partial<import("./wall-media.js").Coming>} */ extra = {}) => ({ ...coming(1), at: iso, ...extra });
  const items = [at("2026-11-29T21:00:00Z", { title: "Later" }), at("2026-11-29T20:00:00Z", { title: "Sooner" }), at("2026-11-28T23:30:00Z"), at("2026-11-27T10:00:00Z"), at("2026-12-05T10:00:00Z")];
  const view = mediaView(page({ coming: items }), { now });
  assert.deepEqual(view.coming.days.map((day) => day.chips.length), [1, 2, 0, 0, 0, 0, 0]);
  assert.deepEqual(view.coming.days[1].chips.map((chip) => chip.sub), ["S1 E2 \u00b7 20:00", "S1 E2 \u00b7 21:00"]);
  assert.equal(view.coming.label, "Coming up \u00b7 next 7 days, London time");
  assert.equal(view.coming.message, "");
  const crowded = mediaView(page({ coming: Array.from({ length: 14 }, (_, i) => at(`2026-11-30T${String(8 + i).padStart(2, "0")}:00:00Z`)) }), { now });
  const day = crowded.coming.days[2];
  assert.ok(day.chips.length >= 1 && day.chips.length < 14);
  assert.equal(day.more, `+${14 - day.chips.length} more`);
  assert.equal(crowded.coming.aside, `${14 - day.chips.length} more not shown`);
  assertLaidOut(crowded);
  assert.equal(mediaView(page({ coming: [] }), { now }).coming.message, "Nothing due in the next 7 days.");
  assert.equal(mediaView(page({ coming: [] }), { now }).coming.days.length, 7);
});

test("a coming film, an episode, and one already downloaded each read honestly", () => {
  assert.deepEqual(chipView({ ...coming(0) }), { title: "Chapter 0", sub: "Film", got: true, film: true });
  assert.deepEqual(chipView({ ...coming(1), at: "2026-11-29T21:00:00Z" }), { title: "Paper Moons", sub: "S1 E2 \u00b7 21:00", got: false, film: false });
  assert.deepEqual(chipView({ ...coming(1), series: null, season: null, episode: null, at: "2026-11-29T21:00:00Z" }), { title: "Chapter 1", sub: "21:00", got: false, film: false });
});

test("time words never say today or yesterday, and come from the time passed", () => {
  assert.deepEqual(
    [null, now + 3_600_000, now - 30_000, now - 5 * 60_000, now - 3 * 3_600_000, now - 26 * 3_600_000, now - 3 * 86_400_000].map((at) => agoWords(at === null ? null : new Date(at).toISOString(), now)),
    ["", "", "just now", "5 min ago", "3 h ago", "1 day ago", "3 days ago"],
  );
  for (let h = 0; h < 24 * 10; h++) assert.doesNotMatch(agoWords(new Date(now - h * 3_600_000).toISOString(), now), /today|yesterday|tonight/i);
  assert.deepEqual([null, 30, 600, 3600, 5400, 7199, 90_000, 8_640_000].map(etaWords), ["", "under a minute left", "10 min left", "1 h left", "1 h 30 min left", "2 h left", "1 day left", ""]);
  assert.deepEqual([null, 999, 52_000_000, 4_200_000_000, 1_500_000_000_000].map(sizeWords), ["", "1 KB", "52 MB", "4.2 GB", "1.5 TB"]);
  assert.deepEqual([0, 0.004, 0.42, 0.999, 1].map(percentOf), ["0%", "<1%", "42%", "99%", "100%"]);
  assert.deepEqual([episodeTag(2, 4), episodeTag(2, null), episodeTag(null, 4), episodeTag(null, null)], ["S2 E4", "Season 2", "Episode 4", ""]);
});

test("playing now: the first is the big one with its progress, the rest beside it, and who and where are shown in guest mode too", () => {
  const view = mediaView(page({}, { playing: 4 }), { now });
  assert.equal(view.playing.hero?.title, "The Long Harbour 0");
  assert.equal(view.playing.hero?.percent, "42%");
  assert.equal(view.playing.hero?.where, "Sam on Living room TV");
  assert.equal(view.playing.hero?.poster.url, "/api/media/poster/radarr-movie-45");
  assert.equal(view.playing.others.length, 3);
  assert.equal(view.playing.aside, "4 screens");
  assert.deepEqual(playingView({ ...playing(1) }), { title: "Small Hours", sub: "The Long Harbour 1", where: "Sam on Living room TV", progress: 0.42, percent: "42%", paused: true, poster: posterView("Small Hours", null) });
  assert.deepEqual(playingView({ ...playing(2), who: null, device: null }).where, "");
  assert.equal(playingView({ ...playing(2) }).percent, "");
  assert.equal(playingView({ ...playing(0), who: null }).where, "on Living room TV");
  assert.equal(mediaView.length, 2, "the view takes no mode: guests see everything, as Phil decided");
  assert.equal(mediaView(page(), { now }).requests.rows[0].sub, "Film \u00b7 asked just now \u00b7 by Sam");
});

test("the newest are a row of posters, newest first, the first one marked, with more than fits counted", () => {
  const view = mediaView(page(), { now });
  assert.equal(view.newest.items.length, 8);
  assert.equal(view.newest.aside, "newest first \u00b7 +4 more not shown");
  assert.deepEqual(view.newest.items.map((item) => item.newest), [true, false, false, false, false, false, false, false]);
  assert.deepEqual(newView(newItem(0), now, true), { title: "Northern Lights 0", sub: "Film \u00b7 2025", when: "added 1 h ago", poster: posterView("Northern Lights 0", `jellyfin-item-${hex}`), newest: true });
  assert.deepEqual(newView(newItem(1), now, false).title, "Field Notes");
  assert.deepEqual(newView(newItem(1), now, false).sub, "S2 E1");
  assert.deepEqual(newView({ ...newItem(1), kind: "series", season: null, episode: null }, now, false).sub, "Series");
  assert.deepEqual(newView({ ...newItem(1), kind: "other", year: null, addedAt: null }, now, false), { title: "Episode 1", sub: "", when: "", poster: posterView("Episode 1", null), newest: false });
  assert.equal(mediaView(page({}, { newest: 3 }), { now }).newest.aside, "newest first");
});

test("downloads show a bar, a state and honest numbers; requests show a status pill in plain words", () => {
  assert.deepEqual(downloadView({ name: "Glass Coast", progress: 0.62, state: "downloading", etaSeconds: 360, sizeBytes: 4_200_000_000 }), { name: "Glass Coast", word: "Downloading", meta: "62% \u00b7 6 min left \u00b7 4.2 GB", progress: 0.62, percent: "62%", state: "downloading" });
  assert.equal(downloadView({ name: "Glass Coast", progress: 0.62, state: "paused", etaSeconds: 360, sizeBytes: null }).meta, "62%", "a paused download has no time left");
  assert.equal(downloadView({ name: "x", progress: 0.1, state: "stalled", etaSeconds: 8_640_000, sizeBytes: null }).word, "Stalled");
  assert.deepEqual(Object.keys(requestWords).sort(), ["approved", "available", "declined", "other", "partly available", "pending", "processing"]);
  assert.deepEqual(requestView({ title: "Quiet Orbit", kind: "series", status: "partly available", requestedAt: new Date(now - 2 * 86_400_000).toISOString(), by: "Sam" }, now), { title: "Quiet Orbit", sub: "Series \u00b7 asked 2 days ago \u00b7 by Sam", pill: "Partly ready", status: "partly-available", kind: "series" });
  assert.equal(requestView({ ...request(0), status: "available", requestedAt: null, by: null }, now).sub, "Film");
});

test("the right column shares its room between downloads and requests and says how many aren't shown", () => {
  assert.deepEqual(shareRows(8, 8, 400, 44, 44), [5, 4]);
  assert.deepEqual(shareRows(1, 8, 400, 44, 44), [1, 8]);
  assert.deepEqual(shareRows(0, 0, 400, 44, 44), [0, 0]);
  assert.deepEqual(shareRows(8, 8, 10, 44, 44), [0, 0]);
  assert.deepEqual([moreWords(8, 5), moreWords(3, 3)], ["+3 more not shown", ""]);
  const view = mediaView(page(), { now });
  assert.ok(view.downloads.rows.length >= 4 && view.requests.rows.length >= 4, "both get a fair share");
  assert.equal(view.downloads.aside, `+${8 - view.downloads.rows.length} more not shown`);
  const few = mediaView(page({}, { downloads: 2, requests: 3 }), { now });
  assert.deepEqual([few.downloads.rows.length, few.requests.rows.length, few.downloads.aside, few.requests.aside], [2, 3, "", ""]);
});

test("asking by voice is offered only while Seerr reads and requests are on", () => {
  assert.match(mediaView(page(), { now }).requests.hint, /Jarvis checks with you first/);
  assert.equal(mediaView(page({ requestsOn: false }), { now }).requests.hint, "");
  assert.equal(mediaView(page({ sources: { ...page().sources, seerr: { state: "failed", why: null } } }), { now }).requests.hint, "");
});

test("every layout fits the wall with no section over another", () => {
  const off = { state: /** @type {const} */ ("off"), why: null };
  const failed = { state: /** @type {const} */ ("failed"), why: "didn't answer" };
  for (const view of [
    mediaView(page(), { now }),
    mediaView(page({}, { playing: 4 }), { now }),
    mediaView(page({}, { playing: 0, newest: 0, coming: 0, downloads: 0, requests: 0 }), { now }),
    mediaView(page({}, { playing: 1, newest: 1, coming: 1, downloads: 1, requests: 1 }), { now }),
    mediaView(page({ requestsOn: false }, { downloads: 8, requests: 0 }), { now }),
    mediaView(page({ sources: { jellyfin: off, sonarr: failed, radarr: ok(), qbit: failed, seerr: off } }), { now }),
    mediaView(page({ coming: Array.from({ length: 14 }, () => ({ ...coming(1), at: "2026-11-28T21:00:00Z" })) }), { now }),
  ])
    assertLaidOut(view);
});

test("each section says plainly whether its source is off, failed or just has nothing", () => {
  const off = { state: /** @type {const} */ ("off"), why: null };
  const failed = { state: /** @type {const} */ ("failed"), why: null };
  const allOff = mediaView(page({ sources: { jellyfin: off, sonarr: off, radarr: off, qbit: off, seerr: off } }), { now });
  assert.equal(allOff.mode, "empty");
  assert.equal(allOff.empty, "Nothing to show: every media source is switched off.");
  const allFailed = mediaView(page({ sources: { jellyfin: failed, sonarr: failed, radarr: failed, qbit: failed, seerr: failed } }), { now });
  assert.equal(allFailed.mode, "empty");
  assert.equal(allFailed.empty, "Nothing to show: none of the media sources could be read.");
  assert.equal(allFailed.whys, "Jellyfin: couldn't check \u00b7 Sonarr: couldn't check \u00b7 Radarr: couldn't check \u00b7 qBittorrent: couldn't check \u00b7 Seerr: couldn't check");
  assert.deepEqual([allFailed.playing.message, allFailed.newest.message, allFailed.coming.message, allFailed.downloads.message, allFailed.requests.message], ["Couldn't check Jellyfin.", "Couldn't check Jellyfin.", "Couldn't check Sonarr or Radarr.", "Couldn't check qBittorrent.", "Couldn't check Seerr."]);
  assert.deepEqual([allOff.playing.message, allOff.coming.message, allOff.downloads.message, allOff.requests.message], ["Jellyfin isn't switched on for this page.", "Sonarr and Radarr aren't switched on for this page.", "qBittorrent isn't switched on for this page.", "Seerr isn't switched on for this page."]);
  assert.equal(allFailed.playing.hero, null, "a failed source's leftovers aren't drawn");
  assert.deepEqual(allFailed.coming.days, []);
  const nothing = mediaView(page({}, { playing: 0, newest: 0, coming: 0, downloads: 0, requests: 0 }), { now });
  assert.equal(nothing.mode, "full");
  assert.deepEqual([nothing.playing.message, nothing.newest.message, nothing.coming.message, nothing.downloads.message, nothing.requests.message], ["Nothing's playing on Jellyfin right now.", "Nothing new in Jellyfin yet.", "Nothing due in the next 7 days.", "Nothing downloading.", "Nothing asked for yet."]);
  const half = mediaView(page({ sources: { ...page().sources, sonarr: failed, radarr: off } }), { now });
  assert.equal(half.coming.days.length, 0);
  assert.equal(half.coming.message, "Couldn't check Sonarr, and Radarr is off.");
  assert.equal(mediaView(page({ sources: { ...page().sources, sonarr: off, radarr: failed } }), { now }).coming.message, "Couldn't check Radarr, and Sonarr is off.");
  const oneSide = mediaView(page({ sources: { ...page().sources, sonarr: failed } }), { now });
  assert.equal(oneSide.coming.days.length, 7);
  assert.match(oneSide.coming.aside, /^Sonarr couldn't check/);
  const views = [allOff, allFailed, nothing, half, oneSide, mediaView(page(), { now })];
  const words = views.flatMap((view) => [view.playing, view.newest, view.coming, view.downloads, view.requests].flatMap((section) => [section.label, section.message]).concat(view.empty));
  for (const word of words) assert.ok(word.length <= 80, word);
  assert.doesNotMatch(words.join(" "), /\btoday\b|tonight|yesterday/i);
});

test("the sources show in a fixed order with their names and words", () => {
  const view = mediaView(page({ sources: { ...page().sources, qbit: { state: "off", why: null } } }), { now });
  assert.deepEqual(view.sources.map((one) => [one.name, one.word]), [["Jellyfin", "ok"], ["Sonarr", "ok"], ["Radarr", "ok"], ["qBittorrent", "off"], ["Seerr", "ok"]]);
  assert.equal(view.whys, "");
  assert.match(mediaNote, /^Only what Jellyfin, Sonarr, Radarr, qBittorrent and Seerr tell the hub/);
  assert.ok(mediaNote.length <= 200);
});

test("the media page is wired into the wall: details read, on the map of maps, its own stage word, out of the pointer's reach", () => {
  assert.ok(detailPages.includes("media"));
  assert.ok(pageGroups.some((group) => group.ids.includes("media")));
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(js, /"networked", "watching-media"(?:, "[a-z-]+")*\];/);
  assert.match(js, /!fullPages\.some\(\(name\) => stage\.classList\.contains\(name\)\)/);
  assert.match(js, /stage\.classList\.toggle\("watching-media", shown\)/);
  const section = /<section id="media"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^md-/, one);
  const madeIn = js.slice(js.indexOf("function posterTile"), js.indexOf("function targets"));
  for (const name of madeIn.match(/made\("[a-z]+", [`"][^`"$]*/g) ?? []) for (const one of name.replace(/^made\("[a-z]+", [`"]?/, "").split(" ").filter((word) => word !== "")) assert.match(one, /^md-/, one);
  assert.equal((css.match(/\.watching-media\b/g) ?? []).length, (css.match(/\.stage\.watching-media\b/g) ?? []).length, "the stage word is used only on the stage");
  const mediaCss = css.slice(css.indexOf(".md-page {"));
  for (const block of mediaCss.split("}").filter((one) => /animation:\s*md-/.test(one))) assert.match(block, /animation-play-state: paused/, block);
  assert.match(mediaCss, /\.stage\.watching-media \.md-hero-bar \.md-fill,\n\.stage\.watching-media \.md-d-downloading \.md-fill,\n\.stage\.watching-media \.md-latest \.md-new-poster \{\n  animation-play-state: running;/);
  const sectionWords = ["playing", "newest", "coming", "downloads", "requests"].map((name) => `md-${name}`);
  const itemWords = madeIn.match(/md-[a-z-]+/g) ?? [];
  for (const word of sectionWords) assert.ok(!itemWords.includes(word), `${word} is only a section's class`);
  for (const word of sectionWords) assert.doesNotMatch(mediaCss, new RegExp(`\\.${word} \\.md-(?!label)`), `${word} only colours its label`);
  assert.doesNotMatch(js.slice(js.indexOf("function showMedia"), js.indexOf("function targets")), /innerHTML|srcdoc|https?:/);
});

test("an off source with a bad why still reads as off on the page, with no why", () => {
  const read = readMediaPage({ ...page(), sources: { ...page().sources, radarr: { state: "off", why: "\u0000" } } });
  assert.deepEqual(read?.page.sources.radarr, { state: "off", why: null });
  const view = mediaView(/** @type {NonNullable<typeof read>} */ (read).page, { now });
  assert.equal(view.sources.find((one) => one.id === "radarr")?.word, "off");
  assert.equal(view.whys, "");
});

test("the downloads section is called Downloads and shows active ones first", () => {
  const list = /** @type {import("./wall-media.js").Download[]} */ (["done", "seeding", "paused", "queued", "error", "stalled", "downloading", "other"].map((state, i) => ({ ...download(i), name: `d ${state}`, state })));
  assert.deepEqual(activeFirst(list).map((one) => one.state), ["downloading", "stalled", "error", "queued", "paused", "seeding", "done", "other"]);
  const view = mediaView(page({ downloads: list }), { now });
  assert.equal(view.downloads.label, "Downloads");
  assert.equal(view.downloads.rows[0].state, "downloading");
  const keep = [{ ...download(0), name: "first" }, { ...download(7), name: "second" }];
  assert.deepEqual(activeFirst(keep).map((one) => one.name), ["first", "second"], "same state keeps the API's order");
});

test("a download in qBittorrent's error state is read and shown as Error, in the warm colour", () => {
  const bad = { name: "Broken Lake", progress: 0.3, state: "error", etaSeconds: null, sizeBytes: 1_000_000_000 };
  const read = readMediaPage({ ...page(), downloads: [bad] });
  assert.equal(read?.dropped, 0);
  assert.deepEqual(read?.page.downloads, [bad]);
  const view = downloadView(/** @type {import("./wall-media.js").Download} */ (bad));
  assert.deepEqual([view.word, view.state, view.meta], ["Error", "error", "30% \u00b7 1.0 GB"]);
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  assert.match(css, /\.md-d-stalled,\n\.md-d-error \{\n  --md-d: var\(--warm\);/);
});

test("the strip starts with Today and keeps what was due earlier today", () => {
  const morning = Date.parse("2026-11-28T15:00:00Z");
  const early = { ...coming(1), at: "2026-11-28T00:30:00Z" };
  const later = { ...coming(2), at: "2026-11-28T21:00:00Z" };
  const lastDay = { ...coming(4), at: "2026-12-04T23:30:00Z" };
  const read = readMediaPage({ ...page(), coming: [later, early, lastDay] });
  assert.equal(read?.dropped, 0, "nothing dropped for being earlier today");
  const view = mediaView(/** @type {NonNullable<typeof read>} */ (read).page, { now: morning });
  assert.equal(view.coming.days[0].name, "Today");
  assert.equal(view.coming.days[0].today, true);
  assert.equal(view.coming.days[0].key, "2026-11-28");
  assert.deepEqual(view.coming.days[0].chips.map((chip) => chip.sub), ["S1 E2 \u00b7 00:30", "S1 E3 \u00b7 21:00"]);
  assert.equal(view.coming.days[6].chips.length, 1, "the 7th day holds up to its London midnight");
  assert.equal(view.coming.aside, "");
  assert.equal(view.coming.message, "");
  const summer = mediaView(page({ coming: [{ ...coming(1), at: "2026-07-01T23:10:00Z" }] }), { now: Date.parse("2026-07-02T10:00:00Z") });
  assert.equal(summer.coming.days[0].chips.length, 1, "00:10 London on a summer day is earlier today, not yesterday");
});

test("Jellyfin's newest, one per series, show as given with nothing merged or dropped", () => {
  const items = Array.from({ length: 6 }, (_, i) => ({ ...newItem(i), kind: /** @type {const} */ ("episode"), series: `Series ${i}` }));
  const view = mediaView(page({ newest: items }), { now });
  assert.deepEqual(view.newest.items.map((one) => one.title), items.map((one) => one.series));
  assert.equal(view.newest.aside, "newest first");
});
