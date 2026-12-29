import assert from "node:assert/strict";
import { test } from "node:test";
import { achievementsOf, createSteam, newAchievements, nothingYet, playingOf, recentOf, steamHost, steamPaths, steamUrl, steamWhys, summaryOf, type SteamFacts } from "./read.js";
import type { SteamRead } from "./types.js";

const settings = { on: true, key: "FEDCBA9876543210FEDCBA9876543210", id: "76561190000000042" };
const at = Date.parse("2026-11-29T20:00:00.000Z");

function summary(extra: Record<string, unknown> = {}) {
  return { response: { players: [{ steamid: settings.id, communityvisibilitystate: 3, profilestate: 1, personaname: "made-up-persona", personastate: 1, realname: "Made Up", loccountrycode: "ZZ", ...extra }] } };
}

const recentBody = { response: { total_count: 3, games: [
  { appid: 20, name: "Second Made-up Game", playtime_2weeks: 30, playtime_forever: 400, img_icon_url: "x" },
  { appid: 10, name: "First Made-up Game", playtime_2weeks: 300, playtime_forever: 9000 },
  { appid: 30, name: "Quiet Made-up Game", playtime_forever: 50 },
] } };

function achievementBody(appid: number, unlocked: [string, number][], locked: string[] = []) {
  return { playerstats: { steamID: settings.id, gameName: appid === 10 ? "First Made-up Game" : "Second Made-up Game", success: true, achievements: [
    ...unlocked.map(([apiname, seconds]) => ({ apiname, achieved: 1, unlocktime: seconds, name: `Name of ${apiname}`, description: "made-up words" })),
    ...locked.map((apiname) => ({ apiname, achieved: 0, unlocktime: 0, name: `Name of ${apiname}`, description: "made-up words" })),
  ] } };
}

type Seen = { url: URL; method: string };

function standIn(answer: (url: URL) => Response | Promise<Response>) {
  const seen: Seen[] = [];
  const fetcher = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    seen.push({ url, method: init?.method ?? "GET" });
    return answer(url);
  }) as typeof fetch;
  return { seen, fetcher };
}

function happy(achievements: Record<number, unknown> = {}, playing: Record<string, unknown> = {}) {
  return (url: URL) => {
    if (url.pathname === steamPaths.summary) return Response.json(summary(playing));
    if (url.pathname === steamPaths.recent) return Response.json(recentBody);
    if (url.pathname === steamPaths.achievements) {
      const body = achievements[Number(url.searchParams.get("appid"))];
      return body === undefined ? Response.json({ playerstats: { error: "Requested app has no stats", success: false } }, { status: 400 }) : Response.json(body);
    }
    return new Response("", { status: 404 });
  };
}

test("every call is a GET to Steam's own host over https, with the key, the id and json, at the three documented paths", async () => {
  const { seen, fetcher } = standIn(happy({ 10: achievementBody(10, [["A1", 1_700_000_000]]) }));
  const steam = createSteam(settings, { fetcher, now: () => at });
  await steam.refresh();
  assert.deepEqual(seen.map((one) => one.url.pathname), [steamPaths.summary, steamPaths.recent, steamPaths.achievements, steamPaths.achievements]);
  for (const one of seen) {
    assert.equal(one.method, "GET");
    assert.equal(one.url.protocol, "https:");
    assert.equal(one.url.host, steamHost);
    assert.equal(one.url.searchParams.get("key"), settings.key);
    assert.equal(one.url.searchParams.get("format"), "json");
  }
  assert.equal(seen[0].url.searchParams.get("steamids"), settings.id);
  assert.equal(seen[1].url.searchParams.get("steamid"), settings.id);
  assert.deepEqual(seen.slice(2).map((one) => [one.url.searchParams.get("appid"), one.url.searchParams.get("l")]), [["10", "english"], ["20", "english"]]);
  assert.equal(steamUrl(settings, steamPaths.summary, { steamids: settings.id }), `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${settings.key}&steamids=${settings.id}&format=json`);
});

test("a full read gives playing now, two weeks of minutes per game, and achievements for the games played in those two weeks", async () => {
  const { fetcher } = standIn(happy({ 10: achievementBody(10, [["A1", 1_700_000_000], ["A2", 1_700_000_500]], ["A3"]) }, { gameid: "10", gameextrainfo: "First Made-up Game" }));
  const read = await createSteam(settings, { fetcher, now: () => at }).refresh();
  assert.deepEqual(read, {
    source: { state: "ok", why: null },
    now: { presence: "online", public: true, playing: { appid: 10, name: "First Made-up Game", since: "2026-11-29T20:00:00.000Z" }, at: "2026-11-29T20:00:00.000Z" },
    recent: { totalCount: 3, minutes2Weeks: 330, games: [
      { appid: 10, name: "First Made-up Game", minutes2Weeks: 300, minutesForever: 9000 },
      { appid: 20, name: "Second Made-up Game", minutes2Weeks: 30, minutesForever: 400 },
      { appid: 30, name: "Quiet Made-up Game", minutes2Weeks: 0, minutesForever: 50 },
    ], at: "2026-11-29T20:00:00.000Z" },
    achievements: [{ appid: 10, name: "First Made-up Game", unlocked: 2, total: 3, latest: [
      { apiname: "A2", name: "Name of A2", unlockedAt: new Date(1_700_000_500_000).toISOString() },
      { apiname: "A1", name: "Name of A1", unlockedAt: new Date(1_700_000_000_000).toISOString() },
    ], at: "2026-11-29T20:00:00.000Z" }],
    noStats: 1,
    privateGames: 0,
    failedGames: 0,
    achievementsWhy: "1 recent game has no achievements on Steam",
  });
  const text = JSON.stringify(read);
  for (const hidden of [settings.id, settings.key, "made-up-persona", "Made Up", "ZZ", "made-up words"]) assert.ok(!text.includes(hidden), hidden);
});

test("the key never reaches a log, a why or the read, whatever goes wrong, even when the error itself carries the address", async () => {
  const failures: ((url: URL) => Response | Promise<Response>)[] = [
    (url) => { throw new TypeError(`fetch failed for ${url.href}`, { cause: new Error(`connect ECONNREFUSED ${url.href}`) }); },
    (url) => { throw Object.assign(new Error(`timed out ${url.href}`), { name: "TimeoutError" }); },
    (url) => new Response(`<html>Forbidden ${url.href}</html>`, { status: 403 }),
    (url) => new Response(`bad key ${url.href}`, { status: 401 }),
    (url) => new Response(`slow down ${url.href}`, { status: 429 }),
    (url) => new Response(`oops ${url.href}`, { status: 500 }),
    (url) => new Response(`not json ${url.href}`, { status: 200 }),
    (url) => Response.json({ response: { players: [{ gameextrainfo: url.href.slice(0, 20) }] }, echoed: url.href }),
    (url) => Response.json({ echoed: url.href }),
  ];
  for (const failure of failures) {
    const logged: SteamFacts[] = [];
    const { fetcher } = standIn(failure);
    const read = await createSteam(settings, { fetcher, now: () => at, log: (facts) => logged.push(facts) }).refresh();
    const all = JSON.stringify([read, logged]);
    assert.ok(!all.includes(settings.key), all);
    assert.ok(!all.includes("key="), all);
    assert.ok(!all.includes(settings.id), all);
    assert.equal(logged.length, 1);
    assert.deepEqual(Object.keys(logged[0]), ["calls", "games", "achievementGames", "noStats", "privateGames", "failedGames", "playing", "ms", "state"]);
    assert.ok(Object.values(logged[0]).every((value) => typeof value === "number" || value === "ok" || value === "failed"));
  }
});

test("Steam's refusals and failures get fixed words", async () => {
  const whyFor = async (answer: (url: URL) => Response | Promise<Response>) => (await createSteam(settings, { fetcher: standIn(answer).fetcher, now: () => at }).refresh()).source;
  assert.deepEqual(await whyFor(() => new Response("", { status: 403 })), { state: "failed", why: "Steam refused the key (403): check STEAM_API_KEY" });
  assert.deepEqual(await whyFor(() => new Response("", { status: 401 })), { state: "failed", why: "Steam refused the key (401): check STEAM_API_KEY" });
  assert.deepEqual(await whyFor(() => new Response("", { status: 429 })), { state: "failed", why: steamWhys.tooOften });
  assert.deepEqual(await whyFor(() => new Response("", { status: 503 })), { state: "failed", why: "Steam replied 503" });
  assert.deepEqual(await whyFor(() => Response.json({ response: { players: [] } })), { state: "failed", why: steamWhys.noPlayer });
  assert.deepEqual(await whyFor(() => Response.json({ nothing: true })), { state: "failed", why: steamWhys.oddSummary });
  assert.deepEqual(await whyFor(() => { throw new TypeError("fetch failed"); }), { state: "failed", why: "couldn't reach Steam" });
  assert.deepEqual(await whyFor(() => new Response(null, { status: 302, headers: { location: "https://example.org/" } })), { state: "failed", why: "Steam replied 302" });
});

test("a 429 makes the hub wait 10 minutes before asking Steam again", async () => {
  let clock = at;
  let calls = 0;
  const { fetcher } = standIn(() => (calls++, new Response("", { status: 429 })));
  const steam = createSteam(settings, { fetcher, now: () => clock });
  await steam.refresh();
  assert.equal(calls, 1);
  clock += 9 * 60_000;
  assert.deepEqual((await steam.refresh()).source, { state: "failed", why: steamWhys.waiting });
  assert.equal(calls, 1);
  clock += 2 * 60_000;
  await steam.refresh();
  assert.equal(calls, 2);
});

test("private game details are said plainly, and nothing that would be private is guessed", async () => {
  const { fetcher } = standIn((url) => (url.pathname === steamPaths.summary ? Response.json(summary({ communityvisibilitystate: 1, personastate: 0 })) : url.pathname === steamPaths.recent ? Response.json({ response: {} }) : Response.json({ playerstats: { error: "Profile is not public", success: false } }, { status: 403 })));
  const read = await createSteam(settings, { fetcher, now: () => at }).refresh();
  assert.deepEqual(read.source, { state: "failed", why: steamWhys.private });
  assert.deepEqual([read.now?.public, read.now?.presence, read.now?.playing, read.recent?.games, read.recent?.totalCount], [false, "offline", null, [], 0]);
});

test("the key's own Steam ID still reads games while the profile isn't public, so a private profile with games is ok", async () => {
  const { fetcher } = standIn((url) => (url.pathname === steamPaths.summary ? Response.json(summary({ communityvisibilitystate: 1 })) : happy()(url)));
  const read = await createSteam(settings, { fetcher, now: () => at }).refresh();
  assert.deepEqual(read.source, { state: "ok", why: null });
  assert.equal(read.now?.public, false);
  assert.equal(read.recent?.games.length, 3);
});

test("an empty answer for recent games while the profile isn't public says it may be private; a public profile with none is ok", async () => {
  assert.match(steamWhys.private, /may be private/);
  const empty = (visibility: number) => standIn((url) => (url.pathname === steamPaths.summary ? Response.json(summary({ communityvisibilitystate: visibility })) : url.pathname === steamPaths.recent ? Response.json({ response: {} }) : happy()(url)));
  assert.deepEqual((await createSteam(settings, { fetcher: empty(1).fetcher, now: () => at }).refresh()).source, { state: "failed", why: steamWhys.private });
  assert.deepEqual((await createSteam(settings, { fetcher: empty(3).fetcher, now: () => at }).refresh()).source, { state: "ok", why: null });
});

test("a timed round asks only who's playing; the recent games and all achievements are asked every 30 minutes, the game being played every 10 and once more when it stops", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let clock = at;
  let playing: Record<string, unknown> = { gameid: "20" };
  const { seen, fetcher } = standIn((url) => happy({ 10: achievementBody(10, [["A1", 1]]), 20: achievementBody(20, [["B1", 1]]) }, playing)(url));
  const steam = createSteam(settings, { fetcher, now: () => clock });
  const settle = async () => {
    for (let i = 0; i < 50; i++) await new Promise((done) => setImmediate(done));
  };
  const paths = () => seen.splice(0).map((one) => `${one.url.pathname.split("/")[2]}${one.url.searchParams.get("appid") ?? ""}`);
  const tick = async (minutes: number) => {
    for (let i = 0; i < minutes / 2; i++) {
      clock += 2 * 60_000;
      t.mock.timers.tick(2 * 60_000);
      await settle();
    }
    return paths();
  };
  steam.start();
  await settle();
  assert.deepEqual(paths(), ["GetPlayerSummaries", "GetRecentlyPlayedGames", "GetPlayerAchievements10", "GetPlayerAchievements20"]);
  assert.deepEqual(await tick(2), ["GetPlayerSummaries"]);
  assert.deepEqual(await tick(8), ["GetPlayerSummaries", "GetPlayerSummaries", "GetPlayerSummaries", "GetPlayerSummaries", "GetPlayerAchievements20"]);
  playing = {};
  assert.deepEqual(await tick(2), ["GetPlayerSummaries", "GetPlayerAchievements20"]);
  assert.deepEqual(await tick(2), ["GetPlayerSummaries"]);
  assert.equal(steam.read().now?.playing, null);
  assert.deepEqual(await tick(16), [...new Array<string>(7).fill("GetPlayerSummaries"), "GetPlayerSummaries", "GetRecentlyPlayedGames", "GetPlayerAchievements10", "GetPlayerAchievements20"]);
  steam.stop();
  assert.deepEqual(await tick(10), []);
});

test("a game that isn't in the recent list yet keeps its achievements after he stops, until the recent games are read again", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let clock = at;
  let playing: Record<string, unknown> = {};
  const { fetcher } = standIn((url) => happy({ 10: achievementBody(10, [["A1", 1]]), 40: achievementBody(40, [["LAST", at / 1000 + 200]]) }, playing)(url));
  const steam = createSteam(settings, { fetcher, now: () => clock });
  const tick = async (minutes: number) => {
    for (let i = 0; i < minutes / 2; i++) {
      clock += 2 * 60_000;
      t.mock.timers.tick(2 * 60_000);
      for (let j = 0; j < 50; j++) await new Promise((done) => setImmediate(done));
    }
    return steam.read().achievements.map((game) => game.appid);
  };
  steam.start();
  playing = { gameid: "40", gameextrainfo: "New Made-up Game" };
  assert.deepEqual(await tick(4), [40, 10]);
  playing = {};
  assert.deepEqual(await tick(2), [40, 10]);
  assert.equal(steam.read().now?.playing, null);
  assert.deepEqual(await tick(20), [40, 10]);
  assert.deepEqual(await tick(6), [10], "the next recent list says what's kept");
  steam.stop();
});

test("when Steam doesn't answer for the game he's just stopped, it's asked again each round until it does", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let clock = at;
  let playing: Record<string, unknown> = { gameid: "20" };
  let down = false;
  const { seen, fetcher } = standIn((url) => (down && url.pathname === steamPaths.achievements ? new Response("", { status: 503 }) : happy({ 10: achievementBody(10, [["A1", 1]]), 20: achievementBody(20, [["B1", 1]]) }, playing)(url)));
  const steam = createSteam(settings, { fetcher, now: () => clock });
  const tick = async (minutes: number) => {
    for (let i = 0; i < minutes / 2; i++) {
      clock += 2 * 60_000;
      t.mock.timers.tick(2 * 60_000);
      for (let j = 0; j < 50; j++) await new Promise((done) => setImmediate(done));
    }
    return seen.splice(0).flatMap((one) => one.url.searchParams.get("appid") ?? []);
  };
  await steam.refresh();
  seen.splice(0);
  steam.start();
  await tick(2);
  playing = {};
  down = true;
  assert.deepEqual(await tick(4), ["20", "20"]);
  down = false;
  assert.deepEqual(await tick(2), ["20"]);
  assert.equal(steam.read().failedGames, 0);
  assert.deepEqual(await tick(6), []);
  steam.stop();
});

test("the parsers drop odd entries, cap names, and keep shortcuts and games with no stats apart", () => {
  assert.deepEqual(summaryOf(summary({ personastate: 6, gameid: "12345678901234567890", gameextrainfo: "A non-Steam \u0007shortcut" })), { presence: "play", public: true, gameId: "12345678901234567890", gameName: "A non-Steam shortcut" });
  assert.deepEqual(summaryOf(summary({ personastate: 99 })).presence, "other");
  assert.deepEqual(playingOf(summaryOf(summary({ gameid: "12345678901234567890", gameextrainfo: "Shortcut" })), null, null, at), { appid: null, name: "Shortcut", since: new Date(at).toISOString() });
  assert.equal(playingOf(summaryOf(summary()), null, null, at), null);
  const recent = recentOf({ response: { total_count: 2, games: [{ appid: 0, name: "zero" }, { appid: "x" }, { appid: 5, name: "n".repeat(300), playtime_2weeks: -1 }, { appid: 6, name: "m".repeat(300), playtime_2weeks: 5, playtime_forever: 1 }, "odd"] } }, at);
  assert.deepEqual(recent.games, [{ appid: 6, name: "m".repeat(80), minutes2Weeks: 5, minutesForever: 5 }]);
  assert.throws(() => recentOf({ response: { games: "no" } }, at), { message: steamWhys.oddRecent });
  assert.equal(achievementsOf({ playerstats: { success: true } }, 1, "x", at), null);
  assert.equal(achievementsOf({ playerstats: { success: false, error: "Requested app has no stats" } }, 1, "x", at), null);
  const odd = achievementsOf({ playerstats: { success: true, achievements: [{ apiname: "has space", achieved: 1 }, { apiname: "OK", achieved: 2 }, { apiname: "GOOD", achieved: 1, unlocktime: 0 }] } }, 7, "Fallback", at);
  assert.deepEqual(odd, { appid: 7, name: "Fallback", unlocked: 1, total: 1, latest: [{ apiname: "GOOD", name: "GOOD", unlockedAt: null }], at: new Date(at).toISOString() });
});

test("a session keeps when it started while the same game is played, and starts again for another game", () => {
  const first = playingOf(summaryOf(summary({ gameid: "10" })), null, recentOf(recentBody, at), at);
  assert.deepEqual(first, { appid: 10, name: "First Made-up Game", since: new Date(at).toISOString() });
  assert.deepEqual(playingOf(summaryOf(summary({ gameid: "10" })), first, null, at + 60_000), { appid: 10, name: "", since: new Date(at).toISOString() });
  assert.deepEqual(playingOf(summaryOf(summary({ gameid: "20" })), first, null, at + 60_000)?.since, new Date(at + 60_000).toISOString());
});

test("newAchievements gives only what's newly unlocked since the last read, and nothing on the first read", () => {
  const game = (latest: [string, number][], when = at) => ({ appid: 10, name: "First Made-up Game", unlocked: latest.length, total: 9, latest: latest.map(([apiname, seconds]) => ({ apiname, name: apiname, unlockedAt: new Date(seconds * 1000).toISOString() })), at: new Date(when).toISOString() });
  const readOf = (achievements: ReturnType<typeof game>[], recentAt: string | null = new Date(at).toISOString()): SteamRead => ({ ...nothingYet, recent: recentAt === null ? null : { totalCount: 1, minutes2Weeks: 1, games: [], at: recentAt }, achievements });
  const after = readOf([game([["NEW", at / 1000 + 60], ["OLD", at / 1000 - 600]])]);
  assert.deepEqual(newAchievements(readOf([], null), after), []);
  assert.deepEqual(newAchievements(readOf([game([["OLD", at / 1000 - 600]])]), after).map((one) => [one.appid, one.game, one.achievement.apiname]), [[10, "First Made-up Game", "NEW"]]);
  assert.deepEqual(newAchievements(readOf([]), after).map((one) => one.achievement.apiname), ["NEW"]);
  assert.deepEqual(newAchievements(after, after), []);
});

test("a public profile with private game details says so: Steam's 403 for a game's achievements counts as private, not failed, and stays said between rounds", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let clock = at;
  const { fetcher } = standIn((url) => (url.pathname === steamPaths.achievements ? Response.json({ playerstats: { error: "Profile is not public", success: false } }, { status: 403 }) : happy()(url)));
  const logged: SteamFacts[] = [];
  const steam = createSteam(settings, { fetcher, now: () => clock, log: (facts) => logged.push(facts) });
  const read = await steam.refresh();
  assert.deepEqual(read.source, { state: "ok", why: null });
  assert.equal(read.now?.public, true);
  assert.deepEqual([read.achievements, read.noStats, read.privateGames, read.failedGames], [[], 0, 2, 0]);
  assert.equal(read.achievementsWhy, "Steam refused the achievements of 2 games (403), which it does when your game details are private: set Game details to Public in Steam's privacy settings");
  assert.equal(read.achievementsWhy, steamWhys.detailsPrivate(2));
  assert.deepEqual([logged[0].privateGames, logged[0].failedGames], [2, 0]);
  steam.start();
  for (let i = 0; i < 3; i++) {
    clock += 2 * 60_000;
    t.mock.timers.tick(2 * 60_000);
    for (let j = 0; j < 50; j++) await new Promise((done) => setImmediate(done));
  }
  steam.stop();
  assert.deepEqual([steam.read().privateGames, steam.read().achievementsWhy], [2, steamWhys.detailsPrivate(2)]);
});

test("achievementsWhy tells private game details, games Steam didn't answer for and games with no stats apart, and is null when every game read", async () => {
  const readWith = async (forGame: (appid: number) => Response) => createSteam(settings, { fetcher: standIn((url) => (url.pathname === steamPaths.achievements ? forGame(Number(url.searchParams.get("appid"))) : happy()(url))).fetcher, now: () => at }).refresh();
  const noStats = () => Response.json({ playerstats: { error: "Requested app has no stats", success: false } }, { status: 400 });
  const fine = (appid: number) => Response.json(achievementBody(appid, [["A1", 1_700_000_000]]));
  const everyGame = await readWith(fine);
  assert.deepEqual([everyGame.noStats, everyGame.privateGames, everyGame.failedGames, everyGame.achievementsWhy, everyGame.achievements.length], [0, 0, 0, null, 2]);
  const oneEach = await readWith((appid) => (appid === 10 ? new Response("", { status: 500 }) : noStats()));
  assert.deepEqual([oneEach.noStats, oneEach.privateGames, oneEach.failedGames, oneEach.achievementsWhy], [1, 0, 1, "Steam didn't answer for the achievements of 1 game (Steam replied 500)"]);
  const unreachable = await readWith(() => { throw new TypeError("fetch failed"); });
  assert.deepEqual([unreachable.failedGames, unreachable.achievementsWhy], [2, "Steam didn't answer for the achievements of 2 games (couldn't reach Steam)"]);
  const privateFirst = await readWith((appid) => (appid === 10 ? new Response("", { status: 403 }) : new Response("", { status: 500 })));
  assert.deepEqual([privateFirst.privateGames, privateFirst.failedGames, privateFirst.achievementsWhy], [1, 1, steamWhys.detailsPrivate(1)]);
  const stats = await readWith(noStats);
  assert.deepEqual([stats.noStats, stats.achievementsWhy], [2, "2 recent games have no achievements on Steam"]);
  assert.equal(stats.source.state, "ok");
  for (const read of [everyGame, oneEach, unreachable, privateFirst, stats]) for (const hidden of [settings.key, settings.id, "Made-up Game", "Profile is not public"]) assert.ok(!JSON.stringify(read.achievementsWhy).includes(hidden), hidden);
});

test("a game counted private or failed is counted again as read once Steam answers for it", async () => {
  let status = 403;
  const { fetcher } = standIn((url) => (url.pathname === steamPaths.achievements ? (status === 200 ? Response.json(achievementBody(Number(url.searchParams.get("appid")), [["A1", 1]])) : new Response("", { status })) : happy()(url)));
  const steam = createSteam(settings, { fetcher, now: () => at });
  assert.equal((await steam.refresh()).privateGames, 2);
  status = 502;
  assert.deepEqual([(await steam.refresh()).privateGames, steam.read().failedGames], [0, 2]);
  status = 200;
  assert.deepEqual([(await steam.refresh()).failedGames, steam.read().achievementsWhy, steam.read().achievements.length], [0, null, 2]);
});
