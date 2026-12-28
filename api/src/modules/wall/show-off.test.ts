import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeszelRead } from "../beszel/types.js";
import type { NetworkPage } from "../network/network.js";
import { createSky } from "../sky/sky.js";
import type { BoardRead } from "../stations/board.js";
import type { BrainView } from "./brain.js";
import type { CodeCounts } from "./code-counts.js";
import { cityNow, cityStages } from "./growth.js";
import type { MonthView } from "./month-tally.js";
import { clustersOf, dayNumber, framesOf, keptShowOff, lateLiveMs, partOf, showOffPage, showOffRows, showOffSay, showOffSeconds, showOffStation, showOffStops, showOffWaitMs, steadied, tilesOf, type ShowOffSources } from "./show-off.js";
import { showOffShownMs } from "./pages.js";
import { handOverWords } from "./show-mum.js";
import { listing } from "./test-list.js";
import type { DecisionRecord } from "./timeline.js";

const now = new Date("2026-12-18T21:00:00Z");
const note = (path: string, changedAt: string) => ({ path, title: "A very private title", about: "and what it's about", reviewed: null, changedAt });
const brain: BrainView = { ageMs: 0, map: { builtAt: "2026-12-18T20:00:00Z", notes: [note("projects/a.md", "2026-12-17T10:00:00Z"), note("projects/b.md", "2026-10-01T10:00:00Z"), note("projects/c.md", "2026-10-01T10:00:00Z"), note("health-things/a.md", "2026-12-12T10:00:00Z")], links: [], inbox: [{ title: "Another private title", day: "2026-12-18" }], skipped: 0 } };
const container = (name: string, health: "none" | "unhealthy" = "none") => ({ name, health, status: "Up", cpu: 4, memoryMB: 100, image: "example/image:1", seenAt: "2026-12-01T09:00:00.000Z" });
const beszel: BeszelRead = { source: { state: "ok", why: null }, host: null, containers: [container("docker-secret-1"), container("docker-other-1"), container("docker-sick-1", "unhealthy")], dropped: 0, stale: 0 };
const network: NetworkPage = { kind: "network", guest: true, adguard: { state: "ok", why: null, queries: 40000, blocked: 11284, statsHours: 24, logCapped: false }, tailscale: { state: "ok", why: null }, devices: [{ name: "Laptop of someone", addresses: ["192.168.1.20"], adguard: true, tailscale: false, online: true, lastSeen: null, os: null, kind: "computer", queries: 10, blocked: 2, topBlocked: ["ads.example.com"] }] };
const code: CodeCounts = { at: "2026-12-18T10:00:00Z", commits: 723, patches: 345, tests: 11574, days: [["2026-08-25", 1, 0], ["2026-11-14", 71, 2], ["2026-11-21", 247, 40], ["2026-12-18", 723, 345]] };
const month: MonthView = { since: "2026-11-19", whole: true, counts: { mornings: 21, trains: 34, reminders: 87, bins: 4 } };
const records = (count: number): DecisionRecord[] => Array.from({ length: count }, (_, i) => ({ file: `${i}`, number: "0001", date: null, title: "A record's title" }));
const departure = (due: string, destination: string | null) => ({ due, expected: "On time", platform: "4", destination, via: "Somewhere", operator: "A company", cancelled: false, reason: "a private reason" });
const board: BoardRead = { board: { station: "KGX", name: "London Kings Cross", at: "2026-12-18T21:00:00Z", departures: [departure("21:03", "Edinburgh"), departure("21:04", null), ...["21:06", "21:10", "21:12", "21:15", "21:20"].map((due) => departure(due, "Cambridge"))], buses: 0, messages: ["a notice"], platforms: true } };

function sources(fields: Partial<ShowOffSources> = {}): ShowOffSources {
  return { brain: () => brain, sky: () => createSky({ latitude: 52, longitude: -1 }, () => now.getTime()).page(), containers: async () => beszel, records: async () => records(270), code: async () => code, month: async () => month, answers: () => 1284, network: async () => network, boards: { read: async () => board }, pagesOn: () => true, ...fields };
}

test("the tour is three parts in order, back to back, about two minutes, and the page stays up long enough for over to you", async () => {
  const page = await showOffPage(sources(), now);
  assert.equal(page.kind, "showoff");
  assert.deepEqual(page.stops.map((stop) => stop.id), [...showOffStops]);
  assert.deepEqual(page.stops.map((stop) => stop.part), ["looks", "looks", "looks", "looks", "built", "use", "use"]);
  let from = 0;
  for (const stop of page.stops) {
    assert.deepEqual([stop.from, stop.to, stop.part], [from, from + showOffSeconds[stop.id], partOf[stop.id]]);
    assert.ok(stop.line.length <= 110, "short enough to say and to read");
    from = stop.to;
  }
  assert.equal(page.seconds, from);
  assert.ok(page.seconds >= 90 && page.seconds <= 125, String(page.seconds));
  assert.ok(showOffShownMs / 1000 - page.seconds >= 30);
});

test("nothing but counts, fixed words and one public station reaches a guest", async () => {
  const seen: string[] = [];
  const page = await showOffPage(sources({ boards: { read: async (crs) => (seen.push(crs), board) } }), now);
  assert.deepEqual(seen, [showOffStation], "one fixed station, never his own");
  const text = JSON.stringify(page);
  for (const never of ["private", "health-things", "projects", "docker-", "secret", "someone", "192.168", "ads.example", "record's title", "Somewhere", "A company", "notice", "2026-12-17"]) assert.ok(!text.includes(never), never);
});

test("the galaxy is each folder's count and how many changed this week, biggest first", async () => {
  assert.deepEqual(clustersOf(brain, now), [{ count: 3, recent: 1 }, { count: 1, recent: 1 }]);
  const galaxy = (await showOffPage(sources(), now)).stops.find((stop) => stop.id === "galaxy");
  assert.deepEqual([galaxy?.big, galaxy?.small, galaxy?.clusters], ["4", "notes in my memory", [{ count: 3, recent: 1 }, { count: 1, recent: 1 }]]);
  assert.match(galaxy?.line ?? "", /bright ones changed in the last week/);
  const old = { ...brain, map: { ...brain.map, notes: [note("me/a.md", "2026-01-01T10:00:00Z")] } };
  const quiet = (await showOffPage(sources({ brain: () => old }), now)).stops.find((stop) => stop.id === "galaxy");
  assert.deepEqual([quiet?.small, /bright/.test(quiet?.line ?? "")], ["note in my memory", false]);
});

test("the notes he couldn't fit in his summary are counted too, and containers nobody's heard of lately aren't said to be running", async () => {
  const big = { ...brain, map: { ...brain.map, skipped: 320 } };
  const stale = { ...beszel, containers: [], stale: 18 };
  const page = await showOffPage(sources({ brain: () => big, containers: async () => stale }), now);
  assert.equal(page.stops.find((stop) => stop.id === "galaxy")?.big, "324");
  const old = page.stops.find((stop) => stop.id === "city");
  assert.deepEqual([old?.big, old?.small], [String(cityNow().length), "buildings"]);
  const odd = { ...stale, containers: [container("docker-old-1")] };
  assert.equal((await showOffPage(sources({ containers: async () => odd }), now)).stops.find((stop) => stop.id === "city")?.small, "buildings", "only rows with none of the hub's own containers means Beszel's agent has gone quiet");
});

test("how he was built starts on the first day and ends today, with each number read and never made up", () => {
  const frames = framesOf(records(270), code, now);
  assert.equal(frames.length, cityStages.length + 1);
  assert.deepEqual(frames.map((frame) => frame.days), [1, 14, 28, 82, 89, 116]);
  assert.deepEqual(frames.map((frame) => frame.commits), [1, 8, 12, 71, 247, 723]);
  assert.deepEqual(frames.map((frame) => frame.patches), [0, 0, 0, 2, 40, 345], "the patches there were by each day");
  assert.deepEqual(frames.map((frame) => frame.tests), [null, null, null, null, null, 11574], "nobody counted the tests back then, so it isn't said");
  assert.deepEqual(frames.map((frame) => frame.records), [0, 0, 0, 3, 40, 270]);
  assert.deepEqual([frames[0].buildings.length, frames[5].buildings.length, frames[5].title], [2, cityNow().length, "Today"]);
  for (const frame of framesOf(null, null, now)) assert.deepEqual([frame.commits, frame.patches, frame.tests, frame.records], [null, null, null, null]);
  assert.equal(dayNumber("2026-08-25", "2026-08-25"), 1);
});

test("the month is only what's kept, with nothing for a nought, and says since when until it's a whole month", async () => {
  assert.deepEqual(tilesOf(month, 1284, network).map((tile) => [tile.id, tile.value, tile.label, tile.when]), [["answers", 1284, "questions answered", "in the last month"], ["mornings", 21, "mornings started", "in the last month"], ["trains", 34, "train changes spotted", "in the last month"], ["reminders", 87, "reminders and timers", "in the last month"], ["bins", 4, "bin nights remembered", "in the last month"], ["blocked", 11284, "ads and trackers blocked", "in the last day"]]);
  const young: MonthView = { since: "2026-12-18", whole: false, counts: { mornings: 1, trains: 0, reminders: 0, bins: 0 } };
  assert.deepEqual(tilesOf(young, null, null), [{ id: "mornings", value: 1, label: "morning started", when: "since 18 December" }]);
  assert.deepEqual(tilesOf(young, 0, { ...network, adguard: { ...network.adguard, state: "failed" } }).map((tile) => tile.id), ["mornings"]);
  assert.ok(!(await showOffPage(sources({ month: async () => young, answers: () => 0, network: undefined }), now)).stops.some((stop) => stop.id === "month"), "one lonely number isn't a stop");
  assert.deepEqual(tilesOf(null, null, { ...network, adguard: { ...network.adguard, statsHours: 720 } }).map((tile) => tile.when), ["in the last 30 days"]);
});

test("the live stop is the next few trains with somewhere to go, and no reasons or notices", async () => {
  const live = (await showOffPage(sources(), now)).stops.find((stop) => stop.id === "live");
  assert.equal(live?.line, "And this is live: the next trains out of London Kings Cross.");
  assert.equal(live?.board?.rows.length, showOffRows);
  assert.deepEqual(live?.board?.rows[0], { due: "21:03", destination: "Edinburgh", platform: "4", expected: "On time", cancelled: false });
});

test("a stop that's off, failing or empty is left out and the rest close up; hello, the city and how he was built are always there", async () => {
  const failing = async () => Promise.reject(new Error("no"));
  const bare = await showOffPage(sources({ brain: () => null, sky: undefined, containers: failing, records: failing, code: failing, month: failing, answers: () => null, network: failing, boards: { read: failing } }), now);
  assert.deepEqual(bare.stops.map((stop) => [stop.id, stop.from]), [["hello", 0], ["city", 7], ["built", 19]]);
  assert.deepEqual([bare.stops[1].big, bare.stops[1].small], [String(cityNow().length), "buildings"], "with nothing to say what's running, the buildings are counted");
  assert.equal(bare.credit, null);
  const throwing = () => {
    throw new Error("no");
  };
  const odd = await showOffPage(sources({ brain: throwing, sky: throwing, answers: throwing, boards: { read: async () => ({ why: "busy", error: "later" }) } }), now);
  assert.deepEqual(odd.stops.map((stop) => stop.id), ["hello", "city", "built", "month"]);
  assert.deepEqual([odd.stops[1].big, odd.stops[1].small], ["2", "programs running now"], "an unhealthy one isn't counted as running");
});

test("the sky and the departures aren't shown when their own pages are private or off", async () => {
  const asked: string[] = [];
  const page = await showOffPage(sources({ pagesOn: (id) => id !== "sky" && id !== "departures", boards: { read: async (crs) => (asked.push(crs), board) } }), now);
  assert.deepEqual(page.stops.map((stop) => stop.id), ["hello", "galaxy", "city", "built", "month"]);
  assert.deepEqual(asked, [], "and the board isn't even asked for");
  assert.equal(page.credit, null);
  assert.ok(!page.say.includes("show me the stars"));
});

test("over to you offers only words that open a page that's on", async () => {
  for (const one of [...showOffSay, ...handOverWords]) assert.ok(listing(one.page, false).say.includes(one.say), one.say);
  assert.deepEqual((await showOffPage(sources(), now)).say, showOffSay.slice(0, 4).map((one) => one.say));
  assert.deepEqual((await showOffPage(sources({ pagesOn: (id) => id === "weather" }), now)).say, ["show me the weather"]);
});

test("once it's up no stop moves: later reads change only the board, and a board that was slow joins the end in time", async () => {
  const whole = await showOffPage(sources(), now);
  const bare = await showOffPage(sources({ brain: () => null, network: undefined, month: async () => Promise.reject(new Error("no")) }), now);
  const moved = { ...bare, stops: bare.stops.map((stop) => (stop.board === undefined ? stop : { ...stop, board: { ...stop.board, name: "Newer" } })) };
  let next = whole;
  const at = { opens: 1, ageMs: 0 };
  const read = keptShowOff(async () => next, () => at);
  assert.deepEqual(await read(), whole);
  next = moved;
  const later = await read();
  assert.deepEqual(later.stops.map((stop) => [stop.id, stop.from, stop.to]), whole.stops.map((stop) => [stop.id, stop.from, stop.to]));
  assert.equal(later.stops.at(-1)?.board?.name, "Newer");
  assert.equal(later.seconds, whole.seconds);
  at.opens = 2;
  assert.deepEqual(await read(), moved, "opened again, it's made again");
  const without = await showOffPage(sources({ boards: undefined }), now);
  const joined = steadied(without, whole, 30_000);
  assert.deepEqual([joined.stops.at(-1)?.id, joined.stops.at(-1)?.from, joined.seconds], ["live", without.seconds, without.seconds + showOffSeconds.live]);
  assert.equal(steadied(without, whole, without.seconds * 1000 - lateLiveMs + 1), without, "too late: it's nearly over to you");
  assert.equal(steadied(whole, without, 0), whole, "a board that's gone keeps what it had");
});

test("something slow is left out rather than holding the tour up", { timeout: 10_000 }, async () => {
  const never = () => new Promise<never>(() => {});
  const started = Date.now();
  const page = await showOffPage(sources({ boards: { read: never }, containers: never }), now);
  assert.ok(Date.now() - started < showOffWaitMs * 3);
  assert.deepEqual(page.stops.map((stop) => stop.id), ["hello", "galaxy", "sky", "city", "built", "month"]);
});
