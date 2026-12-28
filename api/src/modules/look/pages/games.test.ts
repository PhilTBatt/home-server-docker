import assert from "node:assert/strict";
import { test } from "node:test";
import type { GameNow } from "../../games/now.js";
import type { PlaySession } from "../../playtime/log.js";
import { steamWhys } from "../../steam/read.js";
import type { SteamRead } from "../../steam/types.js";
import type { XboxRead } from "../../xbox/types.js";
import type { LookAsk, LookPage } from "../types.js";
import { bedOf, comparedWith, gamesLook, shareWords, usually, type GamesParts } from "./games.js";

const now = new Date("2026-05-12T19:32:00Z");
const plain = (value: unknown) => JSON.parse(JSON.stringify(value).replaceAll("\u00a0", " "));
const played = (id: string, name: string, start: string, end: string, platform: PlaySession["platform"] = "xbox"): PlaySession => ({ platform, id, name, start: `2026-${start}:00.000Z`, end: `2026-${end}:00.000Z` });
const week = [
  played("1", "Star Hollow", "03-30T20:00", "03-30T21:00"),
  played("1", "Star Hollow", "05-04T19:00", "05-04T23:00"),
  played("2", "Kart Clash", "05-05T18:00", "05-05T19:00", "steam"),
  played("1", "Star Hollow", "05-11T19:00", "05-11T21:00"),
  played("2", "Kart Clash", "05-11T21:00", "05-11T21:30", "steam"),
  played("1", "Star Hollow", "05-12T18:44", "05-12T19:30"),
];
const steam = (more: Partial<SteamRead> = {}): SteamRead => ({ source: { state: "ok", why: null }, now: null, recent: { totalCount: 1, minutes2Weeks: 90, games: [{ appid: 2, name: "Kart Clash", minutes2Weeks: 90, minutesForever: 2470 }], at: now.toISOString() }, achievements: [{ appid: 2, name: "Kart Clash", unlocked: 12, total: 40, latest: [], at: now.toISOString() }], noStats: 0, privateGames: 0, failedGames: 0, achievementsWhy: null, ...more });
const xbox = (more: Partial<XboxRead> = {}): XboxRead => ({ platform: "xbox", source: { state: "ok", why: null }, at: now.toISOString(), online: "online", playing: null, recent: [{ id: "1", name: "Star Hollow", lastPlayedAt: null, achievements: { unlocked: 9, total: 30 }, gamerscore: null }], achievements: ["18:50", "19:10", "10:00"].map((clock, i) => ({ gameId: "1", game: "Star Hollow", id: String(i), name: "Something", unlockedAt: `2026-05-12T${clock}:00.000Z`, gamerscore: null })), budget: { perHour: 120, usedLastHour: 1 }, ...more });
const star: GameNow = { platform: "xbox", id: "1", name: "Star Hollow", since: "2026-05-12T18:44:00.000Z" };
const read = async (sessions: PlaySession[], more: Partial<GamesParts> & { playing?: GameNow | null } = {}, ask: Partial<LookAsk> = {}): Promise<LookPage> => {
  const { playing = null, ...parts } = more;
  return plain(await (gamesLook({ sessions: async () => ({ sessions, playing }), steam, xbox, ...parts }) as NonNullable<ReturnType<typeof gamesLook>>)({ tab: null, guest: false, now, picked: null, ...ask }));
};
const body = (page: LookPage, id: string) => page.tabs.find((tab) => tab.id === id)?.body;

test("with neither Steam nor Xbox there's no page, and guests get no tabs at all", async () => {
  assert.equal(gamesLook({}), undefined);
  assert.deepEqual((await read(week, { playing: star }, { guest: true })).tabs, []);
});

test("This week adds up the days by game, compares with the same point last week, and says which day, which days not, and when", async () => {
  const page = await read(week);
  assert.deepEqual(page.tabs.map((tab) => tab.id), ["games", "whichgames"], "Playing now is only there while playing");
  const games = body(page, "games");
  assert.deepEqual([games?.big, games?.sub], ["3½ hours", "1½ hours less than by now last week. Mostly Monday."]);
  assert.deepEqual(games?.rows, [["Best day", "Monday, 2½ h"], ["Usually", "after eight"]]);
  const draw = games?.draw as { games: { name: string; tone: string }[]; days: { name: string; label: string; parts: number[]; best: boolean; ahead: boolean }[] };
  assert.deepEqual(draw.games, [{ name: "Star Hollow", tone: "media" }, { name: "Kart Clash", tone: "jarvis" }]);
  assert.deepEqual(draw.days.map((day) => [day.name, day.label, day.ahead]), [["Mon", "2½ h", false], ["Tue", "1 h", false], ["Wed", "", true], ["Thu", "", true], ["Fri", "", true], ["Sat", "", true], ["Sun", "", true]]);
  assert.deepEqual(draw.days[0].parts, [2, 0.5, 0]);
  assert.equal(draw.days[0].best, true);
});

test("a day off is only one that's over and was watched, and a short time counting is said instead of a comparison", async () => {
  const friday = { now: new Date("2026-05-15T19:00:00Z") };
  assert.deepEqual(body(await read(week, {}, friday), "games")?.rows[1], ["None at all", "Wednesday and Thursday"]);
  const newHere = body(await read(week.slice(3), {}, friday), "games");
  assert.equal(newHere?.sub, "I’ve only been counting since Monday. Mostly Monday.");
  assert.equal(body(await read(week.slice(2), {}, friday), "games")?.sub, "Mostly Monday.", "last week wasn't all watched, so nothing's compared with it");
});

test("the same time on two games counts once in the day, and never makes the rest go below nothing", async () => {
  const both = [played("1", "Star Hollow", "05-11T19:00", "05-11T21:00"), played("2", "Kart Clash", "05-11T19:00", "05-11T21:00", "steam")];
  const page = await read(both);
  const days = (body(page, "games")?.draw as { days: { label: string; parts: number[] }[] }).days;
  assert.deepEqual([days[0].label, days[0].parts.reduce((sum, one) => sum + one, 0)], ["2 h", 2]);
  assert.deepEqual((body(page, "whichgames")?.draw as { rows: { name: string }[] }).rows.map((row) => row.name).sort(), ["Kart Clash", "Star Hollow"]);
});

test("nothing this week says what came last, or how to start it off, and Which games isn't there", async () => {
  const page = await read(week.slice(0, 1));
  assert.deepEqual(page.tabs.map((tab) => tab.id), ["games"]);
  assert.deepEqual([body(page, "games")?.state, body(page, "games")?.big, body(page, "games")?.sub], ["empty", "Nothing played yet", "Last was Star Hollow, on 30 March."]);
  assert.match(body(await read([]), "games")?.sub ?? "", /^Play something on Steam or the Xbox/);
});

test("Which games gives each game's hours, its share, a total that says where it's from, and never that it's finished", async () => {
  const which = body(await read(week), "whichgames");
  assert.deepEqual([which?.kick, which?.big, which?.sub], ["Where it went", "Star Hollow", "Most of your week."]);
  assert.deepEqual(which?.rows, [["Total so far", "8 h since 30 March"], ["First seen", "30 March"], ["Achievements", "9 of 30"]]);
  const onSteam = body(await read([week[2], played("2", "Kart Clash", "05-11T19:00", "05-11T21:00", "steam")]), "whichgames");
  assert.deepEqual([onSteam?.sub, onSteam?.rows], ["The only one this week.", [["Total so far", "41 hours"], ["First seen", "5 May"], ["Achievements", "12 of 40"]]], "Steam says its own real total");
  const many = Array.from({ length: 40 }, (_, i) => played(String(i), `Game ${i}`, `05-11T${String(6 + Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`, `05-11T${String(6 + Math.floor((i + 1) / 4)).padStart(2, "0")}:${String(((i + 1) % 4) * 15).padStart(2, "0")}`));
  const lots = body(await read(many), "whichgames");
  const rows = (lots?.draw as { rows: { name: string; label: string }[] }).rows;
  assert.deepEqual([rows.length, rows.at(-1)], [4, { name: "The rest", share: 555, label: "9½ hours", tone: "stone" }]);
  assert.equal(lots?.sub, "The most of 40 games.");
});

test("Playing now says where, what and how long, with bed, today and what's been unlocked since it started", async () => {
  const page = await read(week, { playing: star, bedtimeFrom: 0 });
  const one = body(page, "gamenow");
  assert.deepEqual([one?.kick, one?.big, one?.sub], ["On the Xbox", "Star Hollow", "Playing for 48 minutes."]);
  assert.deepEqual(one?.rows, [["Bed in", "3 h 28"], ["Today", "48 min"], ["Achievements", "2 tonight"]]);
  assert.deepEqual(one?.draw, { look: "now", value: "48", unit: "minutes", share: 48 / 256, label: "Bed in 3 h 28" });
  const plainOne = body(await read(week, { playing: { ...star, platform: "steam", id: "9", since: null }, alertsHeld: () => 2 }), "gamenow");
  assert.deepEqual([plainOne?.kick, plainOne?.sub, plainOne?.rows], ["On Steam", "Just started. 2 alerts saved for the next summary.", [["Today", "46 min"]]]);
  assert.deepEqual([(plainOne?.draw as { share: unknown }).share, (plainOne?.draw as { label: unknown }).label], [null, ""]);
  const long = body(await read(week, { playing: { ...star, since: "2026-05-12T18:27:00.000Z" } }), "gamenow");
  assert.deepEqual([long?.sub, (long?.draw as { value: string }).value, (long?.draw as { unit: string }).unit], ["Playing for 1 h 5.", "1:05", "hours"]);
});

test("a console that's only known to be on is something on the Xbox, never a game by name", async () => {
  const one = body(await read(week, { playing: { platform: "console", id: "console", name: "Living room box", since: star.since } }), "gamenow");
  assert.deepEqual([one?.kick, one?.big, one?.sub], ["Playing now", "Something on the Xbox", "It’s been on for 48 minutes. I can’t see which game."]);
  assert.ok(!JSON.stringify(one).includes("Living room"));
  assert.ok(!one?.rows.some(([name]) => name === "Achievements"));
});

test("bedtime counts down from the setting, is left out when it's off, and once it's gone by says so", () => {
  assert.equal(bedOf(now, null), null);
  assert.deepEqual(plain(bedOf(new Date("2026-05-12T23:30:00Z"), 30)), { left: "it’s past bedtime", label: "Past bedtime", ms: 0 });
  assert.equal(plain(bedOf(now, 90))?.left, "4 h 58");
});

test("when he usually plays is the middle start of eight weeks, only once there's enough to say so", () => {
  const nights = (clocks: string[]) => clocks.map((clock, i) => played(String(i), "x", `05-0${i + 1}T${clock}`, `05-0${i + 1}T23:59`));
  assert.equal(usually(nights(["20:10", "20:40", "21:00", "09:00"]), now.getTime()), null);
  assert.equal(usually(nights(["20:10", "20:40", "21:00", "09:00", "20:05"]), now.getTime()), "after nine");
  assert.equal(usually(nights(["12:10", "13:10", "13:10", "13:10", "14:10"]), now.getTime()), "after two in the afternoon");
  assert.equal(usually(nights(["23:10", "23:10", "22:10", "23:10", "20:10"]), now.getTime()), "after midnight");
});

test("comparisons and shares are said in halves of an hour and plain fractions", () => {
  assert.deepEqual([[100, 100], [100, 130], [160, 100], [700, 940], [0, 90], [2000, 200]].map(([a, b]) => plain(comparedWith(a, b))), ["About the same as by now last week.", "Half an hour less than by now last week.", "One hour more than by now last week.", "Four hours less than by now last week.", "1½ hours less than by now last week.", "30 hours more than by now last week."]);
  assert.deepEqual([[0.95, 2], [0.6, 3], [0.5, 3], [0.45, 3], [0.33, 4], [0.2, 9]].map(([share, games]) => shareWords(share, games)), ["Nearly your whole week.", "Most of your week.", "Half your week.", "Nearly half your week.", "About a third of your week.", "The most of nine games."]);
});

test("a service that isn't answering is said, and a log that can't be read blanks the page with when it last worked", async () => {
  assert.match(body(await read(week, { steam: () => steam({ source: { state: "failed", why: "no" } }) }), "games")?.sub ?? "", / Steam isn’t answering, so today may be short\.$/);
  let up = true;
  const look = gamesLook({ sessions: async () => { if (!up) throw new Error("a private thing"); return { sessions: week, playing: null }; } }) as NonNullable<ReturnType<typeof gamesLook>>;
  const ask = { tab: null, guest: false, now, picked: null };
  await look(ask);
  up = false;
  const page = await look(ask);
  assert.deepEqual([page.tabs.length, page.tabs[0].body?.state, page.tabs[0].body?.sub], [1, "failed", "It last worked at 20:32. I’ll keep trying."]);
});

test("a log that hasn't been read since yesterday says so, never just the time", async () => {
  let up = true;
  const look = gamesLook({ sessions: async () => { if (!up) throw new Error("no"); return { sessions: week, playing: null }; } }) as NonNullable<ReturnType<typeof gamesLook>>;
  await look({ tab: null, guest: false, now, picked: null });
  up = false;
  const sub = async (at: string) => (await look({ tab: null, guest: false, now: new Date(at), picked: null })).tabs[0].body?.sub;
  assert.equal(await sub("2026-05-12T23:05:00Z"), "It last worked at 20:32 yesterday. I’ll keep trying.");
  assert.equal(await sub("2026-05-15T09:00:00Z"), "It last worked at 20:32 on Tuesday. I’ll keep trying.");
});

test("a hub that restarted part way through a game still says how long he's been playing", async () => {
  const before = [...week.slice(0, 5), played("1", "Star Hollow", "05-12T17:44", "05-12T19:26")];
  const one = body(await read(before, { playing: { ...star, since: "2026-05-12T19:29:00.000Z" } }), "gamenow");
  assert.deepEqual([one?.sub, one?.rows.at(-1)], ["Playing for 1 h 48.", ["Achievements", "2 tonight"]]);
  const apart = body(await read([...week.slice(0, 5), played("1", "Star Hollow", "05-12T15:00", "05-12T17:00")], { playing: { ...star, since: "2026-05-12T19:29:00.000Z" } }), "gamenow");
  assert.equal(apart?.sub, "Playing for 3 minutes.", "but not one from earlier in the day");
});

test("achievements are only tonight's when the whole game was", async () => {
  const one = body(await read([], { playing: { ...star, since: "2026-05-12T08:00:00.000Z" } }), "gamenow");
  assert.deepEqual(one?.rows.at(-1), ["Achievements", "3 so far"]);
});

test("the first game of the week counts as soon as it's on, and a console that's only on isn't added to the log's hours", async () => {
  const monday = { now: new Date("2026-05-11T19:04:00Z") };
  const page = await read(week.slice(0, 3), { playing: { ...star, since: "2026-05-11T19:00:00.000Z" } }, monday);
  assert.deepEqual([page.tabs.map((tab) => tab.id), body(page, "games")?.big], [["games", "whichgames", "gamenow"], "4 min"]);
  const box = await read(week.slice(0, 3), { playing: { platform: "console", id: "console", name: "Xbox on", since: "2026-05-11T15:00:00.000Z" } }, monday);
  assert.equal(body(box, "games")?.big, "Nothing played yet");
});

test("a private Steam profile isn't Steam not answering, and only what's set up is named", async () => {
  const hidden = { steam: () => steam({ source: { state: "failed", why: steamWhys.private } }), xbox: undefined };
  assert.equal(body(await read([], hidden), "games")?.sub, "Play something on Steam and it’ll be here within minutes. Steam says your profile isn’t public, so I may not see what you play there.");
  assert.match(body(await read([], { steam: undefined }), "games")?.sub ?? "", /^Play something on the Xbox and/);
});

test("by now last week is the same time on the clock, also in the week the clocks change", async () => {
  const at = { now: new Date("2027-03-28T19:00:00Z") };
  const in27 = (start: string, end: string): PlaySession => ({ platform: "xbox", id: "1", name: "Star Hollow", start: `2027-${start}:00.000Z`, end: `2027-${end}:00.000Z` });
  const page = await read([in27("03-01T19:00", "03-01T19:30"), in27("03-21T19:00", "03-21T20:00"), in27("03-27T19:00", "03-27T20:00")], {}, at);
  assert.equal(body(page, "games")?.sub, "About the same as by now last week.", "at 20:00 on both Sundays, though this week has been an hour shorter");
});
