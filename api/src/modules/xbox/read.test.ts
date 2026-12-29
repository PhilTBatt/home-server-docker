import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBudget } from "./budget.js";
import { xboxWhys } from "./ask.js";
import { createXbox, homeTitleId, readAchievements, readPresence, readTitles, readXuid, type XboxFacts } from "./read.js";

const key = "test-xbox-key-0123456789abcdef";
const xuid = "2533274800000001";
const gameA = { id: "1111111111", name: "Test Racer" };
const gameB = { id: "2222222222", name: "Test Quest" };

const account = { profileUsers: [{ id: xuid, hostId: xuid, settings: [{ id: "Gamertag", value: "TestTag" }] }] };

function presence(playing: { id: string; name: string } | null, state = "Online") {
  const titles = [{ id: homeTitleId, name: "Home", placement: "Background", state: "Active", lastModified: "2026-11-29T18:00:00.0000000Z" }];
  if (playing !== null) titles.push({ id: playing.id, name: playing.name, placement: "Full", state: "Active", lastModified: "2026-11-29T18:00:00.0000000Z", activity: { richPresence: "Lap 2 of 3" } } as (typeof titles)[number]);
  return [{ xuid, state, devices: state === "Offline" ? [] : [{ type: "Scarlett", titles }] }];
}

function history(unlockedA: number) {
  return {
    xuid,
    titles: [
      { titleId: gameB.id, name: gameB.name, type: "Game", devices: ["XboxSeries"], achievement: { currentAchievements: 3, totalAchievements: 40, currentGamerscore: 60, totalGamerscore: 1000, progressPercentage: 6 }, titleHistory: { lastTimePlayed: "2026-11-27T20:00:00.000Z", visible: true } },
      { titleId: gameA.id, name: gameA.name, type: "Game", devices: ["XboxSeries"], achievement: { currentAchievements: unlockedA, totalAchievements: 50, currentGamerscore: unlockedA * 10, totalGamerscore: 1000, progressPercentage: 10 }, titleHistory: { lastTimePlayed: "2026-11-29T18:00:00.000Z", visible: true } },
      { titleId: "3333333333", name: "A Video App", type: "App", achievement: { currentAchievements: 0, totalAchievements: 0, currentGamerscore: 0, totalGamerscore: 0 }, titleHistory: { lastTimePlayed: "2026-11-29T19:00:00.000Z" } },
    ],
  };
}

function achievements(count: number) {
  return {
    achievements: [
      ...Array.from({ length: count }, (_, at) => ({ id: String(at + 1), name: `Got ${at + 1}`, progressState: "Achieved", progression: { timeUnlocked: `2026-11-${String(10 + at).padStart(2, "0")}T20:00:00.0000000Z` }, rewards: [{ value: "10", type: "Gamerscore" }], description: "secret words" })),
      { id: "99", name: "Not yet", progressState: "NotStarted", progression: { timeUnlocked: "0001-01-01T00:00:00Z" } },
    ],
    pagingInfo: { continuationToken: null, totalRecords: count + 1 },
  };
}

function standIn(start: { playing?: { id: string; name: string } | null; unlockedA?: number } = {}) {
  const state = { playing: start.playing === undefined ? gameA : start.playing, unlockedA: start.unlockedA ?? 5, presenceState: "Online", fail: null as number | null, failPath: null as string | null };
  const asked: string[] = [];
  const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
    const full = new URL(String(url)).pathname;
    asked.push(`${init?.method ?? "?"} ${full}`);
    const path = full.replace(/^\/api\/v2(?=\/)/, "");
    assert.equal((init?.headers as Record<string, string>)["x-authorization"], key);
    if (state.fail !== null) return new Response(`oops ${key}`, { status: state.fail });
    if (path === state.failPath) return new Response("oops", { status: 502 });
    if (path === "/account") return Response.json(account);
    if (path === `/${xuid}/presence`) return Response.json(presence(state.playing, state.presenceState));
    if (path === "/player/titleHistory") return Response.json(history(state.unlockedA));
    if (path === `/achievements/player/${xuid}/${gameA.id}`) return Response.json(achievements(state.unlockedA));
    if (path === `/achievements/player/${xuid}/${gameB.id}`) return Response.json(achievements(3));
    return new Response("no", { status: 404 });
  }) as typeof fetch;
  return { state, asked, fetcher };
}

test("the account gives the XUID, from profileUsers or a plain xuid, and anything else is refused", () => {
  assert.equal(readXuid(account), xuid);
  assert.equal(readXuid({ xuid }), xuid);
  for (const odd of [null, [], {}, { profileUsers: [] }, { profileUsers: [{ id: "abc" }] }, { xuid: "1".repeat(21) }]) assert.throws(() => readXuid(odd), { message: xboxWhys.oddAccount });
});

test("presence finds the game in full view, never the Home screen, and nothing while offline", () => {
  assert.deepEqual(readPresence(presence(gameA), xuid), { online: "online", playing: { id: gameA.id, name: gameA.name, detail: "Lap 2 of 3" } });
  assert.deepEqual(readPresence(presence(null), xuid), { online: "online", playing: null });
  assert.deepEqual(readPresence(presence(null, "Offline"), xuid), { online: "offline", playing: null });
  assert.deepEqual(readPresence(presence(gameA)[0], xuid).playing?.id, gameA.id);
  assert.deepEqual(readPresence({ xuid, state: "Weird" }, xuid), { online: null, playing: null });
  assert.throws(() => readPresence([], xuid), { message: xboxWhys.oddReply });
});

test("title history keeps games only, newest first, with their achievement and gamerscore counts", () => {
  const titles = readTitles(history(5));
  assert.deepEqual(titles.map((title) => title.id), [gameA.id, gameB.id]);
  assert.deepEqual(titles[0], { id: gameA.id, name: gameA.name, lastPlayedAt: "2026-11-29T18:00:00.000Z", achievements: { unlocked: 5, total: 50 }, gamerscore: { earned: 50, total: 1000 } });
  assert.throws(() => readTitles({}), { message: xboxWhys.oddReply });
  const many = { titles: Array.from({ length: 30 }, (_, at) => ({ titleId: String(1000 + at), name: `Game ${at}`, type: "Game", titleHistory: { lastTimePlayed: `2026-10-${String(at + 1).padStart(2, "0")}T10:00:00Z` } })) };
  assert.equal(readTitles(many).length, 10);
});

test("names from OpenXBL are tidied and cut, and hidden or control characters taken out", () => {
  const odd = { titles: [{ titleId: "1234", name: `Bad\u0000\u202eName${"x".repeat(200)}`, type: "Game", titleHistory: {} }] };
  const [title] = readTitles(odd);
  assert.ok(title.name.length <= 80);
  assert.ok(!/[\u0000-\u001f\u202e]/.test(title.name));
  assert.equal(title.lastPlayedAt, null);
});

test("achievements keep only unlocked ones, newest first, at most 10 a game, with their gamerscore", () => {
  const got = readAchievements(achievements(12), gameA);
  assert.equal(got.length, 10);
  assert.deepEqual(got[0], { gameId: gameA.id, game: gameA.name, id: "12", name: "Got 12", unlockedAt: "2026-11-21T20:00:00.000Z", gamerscore: 10 });
  assert.ok(!JSON.stringify(got).includes("secret words"), "descriptions aren't kept");
  assert.ok(!got.some((one) => one.name === "Not yet"));
});

test("a round reads the account once, presence every time, history on its own clock or a change of game, and achievements only when a count moved", async () => {
  const { state, asked, fetcher } = standIn();
  let now = Date.parse("2026-11-29T18:05:00.000Z");
  const logs: XboxFacts[] = [];
  const xbox = createXbox({ on: true, key }, { fetcher, now: () => now, folder: null, log: (facts) => logs.push(facts) });
  const first = await xbox.refresh();
  assert.deepEqual(asked, ["GET /api/v2/account", `GET /api/v2/${xuid}/presence`, "GET /api/v2/player/titleHistory", `GET /api/v2/achievements/player/${xuid}/${gameA.id}`, `GET /api/v2/achievements/player/${xuid}/${gameB.id}`]);
  assert.deepEqual(Object.keys(first), ["platform", "source", "at", "online", "playing", "recent", "achievements", "budget"]);
  assert.deepEqual([first.platform, first.source, first.online, first.playing], ["xbox", { state: "ok", why: null }, "online", { id: gameA.id, name: gameA.name, detail: "Lap 2 of 3", since: "2026-11-29T18:05:00.000Z" }]);
  assert.equal(first.recent.length, 2);
  assert.equal(first.achievements.length, 8);
  assert.equal(first.achievements[0].unlockedAt, "2026-11-14T20:00:00.000Z");
  assert.deepEqual(first.budget, { perHour: 120, usedLastHour: 5 });
  asked.length = 0;
  now += 5 * 60_000;
  const second = await xbox.refresh();
  assert.deepEqual(asked, [`GET /api/v2/${xuid}/presence`], "nothing changed, so only presence");
  assert.equal(second.playing?.since, "2026-11-29T18:05:00.000Z", "the session started when the hub first saw the game");
  asked.length = 0;
  now += 30 * 60_000;
  state.unlockedA = 6;
  await xbox.refresh();
  assert.deepEqual(asked, [`GET /api/v2/${xuid}/presence`, "GET /api/v2/player/titleHistory", `GET /api/v2/achievements/player/${xuid}/${gameA.id}`]);
  asked.length = 0;
  now += 5 * 60_000;
  state.playing = null;
  const stopped = await xbox.refresh();
  assert.deepEqual(asked, [`GET /api/v2/${xuid}/presence`, "GET /api/v2/player/titleHistory"], "stopping a game reads the history again");
  assert.equal(stopped.playing, null);
  asked.length = 0;
  now += 5 * 60_000;
  state.playing = gameB;
  const next = await xbox.refresh();
  assert.equal(next.playing?.since, new Date(now).toISOString());
  for (const facts of logs) {
    for (const value of Object.values(facts)) assert.ok(typeof value === "number" || ["ok", "failed"].includes(value), String(value));
    const text = JSON.stringify(facts);
    for (const secret of [key, xuid, gameA.name, "TestTag", "Lap 2"]) assert.ok(!text.includes(secret), secret);
  }
  assert.deepEqual(Object.keys(logs[0]), ["calls", "usedLastHour", "recent", "achievements", "games", "failedParts", "playing", "ms", "state"]);
  assert.equal(logs[0].calls, 5);
});

test("a title history that fails as the game changes is asked for again the next round, not half an hour later", async () => {
  const { state, asked, fetcher } = standIn();
  let now = Date.parse("2026-11-29T18:05:00.000Z");
  const xbox = createXbox({ on: true, key }, { fetcher, now: () => now, folder: null });
  await xbox.refresh();
  state.playing = null;
  state.unlockedA = 6;
  state.failPath = "/player/titleHistory";
  now += 5 * 60_000;
  assert.equal((await xbox.refresh()).recent[0].achievements?.unlocked, 5);
  state.failPath = null;
  asked.length = 0;
  now += 5 * 60_000;
  const read = await xbox.refresh();
  assert.deepEqual(asked, [`GET /api/v2/${xuid}/presence`, "GET /api/v2/player/titleHistory", `GET /api/v2/achievements/player/${xuid}/${gameA.id}`]);
  assert.equal(read.recent[0].achievements?.unlocked, 6);
  asked.length = 0;
  now += 5 * 60_000;
  await xbox.refresh();
  assert.deepEqual(asked, [`GET /api/v2/${xuid}/presence`]);
});

test("a game whose achievements can't be read goes behind the others, so theirs are read the next round, and it's still tried again", async () => {
  const { state, asked, fetcher } = standIn();
  let now = Date.parse("2026-11-29T18:05:00.000Z");
  const xbox = createXbox({ on: true, key }, { fetcher, now: () => now, folder: null });
  const askedA = `GET /api/v2/achievements/player/${xuid}/${gameA.id}`;
  const askedB = `GET /api/v2/achievements/player/${xuid}/${gameB.id}`;
  state.failPath = `/achievements/player/${xuid}/${gameA.id}`;
  await xbox.refresh();
  assert.deepEqual(asked.slice(3), [askedA]);
  asked.length = 0;
  now += 5 * 60_000;
  const next = await xbox.refresh();
  assert.deepEqual(asked.slice(1), [askedB, askedA]);
  assert.deepEqual([...new Set(next.achievements.map((one) => one.gameId))], [gameB.id]);
  state.failPath = null;
  asked.length = 0;
  now += 5 * 60_000;
  assert.equal((await xbox.refresh()).achievements.length, 8);
  assert.deepEqual(asked.slice(1), [askedA]);
});

test("a failed read keeps the last good one with why in fixed words, never the key or the reply", async () => {
  const { state, fetcher } = standIn();
  let now = Date.parse("2026-11-29T18:05:00.000Z");
  const xbox = createXbox({ on: true, key }, { fetcher, now: () => now, folder: null });
  assert.deepEqual(xbox.read().source, { state: "failed", why: xboxWhys.notYet });
  const good = await xbox.refresh();
  state.fail = 401;
  now += 5 * 60_000;
  const failed = await xbox.refresh();
  assert.deepEqual(failed.source, { state: "failed", why: xboxWhys.keyRefused });
  assert.deepEqual([failed.at, failed.playing, failed.recent], [good.at, good.playing, good.recent]);
  assert.ok(!JSON.stringify(failed).includes(key) && !JSON.stringify(failed).includes("oops"));
  const fresh = createXbox({ on: true, key }, { fetcher, now: () => now, folder: null });
  assert.deepEqual((await fresh.refresh()).source, { state: "failed", why: xboxWhys.keyRefused });
});

test("the shared budget stops a round's calls, and get refuses an address off the list without spending any", async () => {
  const { asked, fetcher } = standIn();
  const budget = createBudget({ perHour: 3 });
  const xbox = createXbox({ on: true, key }, { fetcher, folder: null, budget });
  const read = await xbox.refresh();
  assert.equal(asked.length, 3);
  assert.equal(read.source.state, "ok");
  assert.equal(read.achievements.length, 0);
  assert.equal(xbox.budget, budget);
  await assert.rejects(xbox.refresh().then(() => xbox.get(`/${xuid}/presence`)), { message: xboxWhys.budget });
  for (const path of ["/conversations", "/friends/add", "/account?x=1"]) await assert.rejects(xbox.get(path), { message: xboxWhys.notListed });
  assert.equal(asked.length, 3);
});

test("the XUID and any wait are kept on disk (600 in 700), never the key, so a restart asks nothing it already knows", async () => {
  const folder = join(await mkdtemp(join(tmpdir(), "b102xbox-")), "xbox");
  const { asked, fetcher } = standIn();
  const now = Date.parse("2026-11-29T18:05:00.000Z");
  await createXbox({ on: true, key }, { fetcher, now: () => now, folder }).refresh();
  const kept = await readFile(join(folder, "kept.json"), "utf8");
  assert.deepEqual(JSON.parse(kept), { xuid, pausedUntil: null });
  assert.ok(!kept.includes(key));
  assert.equal((await stat(join(folder, "kept.json"))).mode & 0o777, 0o600);
  assert.equal((await stat(folder)).mode & 0o777, 0o700);
  asked.length = 0;
  await createXbox({ on: true, key }, { fetcher, now: () => now, folder }).refresh();
  assert.ok(!asked.includes("GET /api/v2/account"));
});

test("start reads at once and then every 5 minutes; stop ends it", async () => {
  const { asked, fetcher } = standIn({ playing: null, unlockedA: 0 });
  const xbox = createXbox({ on: true, key }, { fetcher, folder: null, everyMs: 20 });
  xbox.start();
  xbox.start();
  for (let tries = 0; tries < 3_000 && asked.filter((line) => line.endsWith("/presence")).length < 2; tries++) await new Promise((done) => setTimeout(done, 10));
  xbox.stop();
  const count = asked.filter((line) => line.endsWith("/presence")).length;
  assert.ok(count >= 2, String(count));
  await new Promise((done) => setTimeout(done, 50));
  assert.equal(asked.filter((line) => line.endsWith("/presence")).length, count);
});

test("a log that throws doesn't break a read: the round still returns what it read", async () => {
  const { fetcher } = standIn();
  const xbox = createXbox({ on: true, key }, { fetcher, folder: null, log: () => {
    throw new Error("log broke");
  } });
  const read = await xbox.refresh();
  assert.equal(read.source.state, "ok");
  assert.equal(xbox.read(), read);
});

test("XBOX_API_BASE's other value asks api.xbl.io/v2 instead, with the same paths", async () => {
  const asked: string[] = [];
  const fetcher = (async (url: string | URL | Request) => {
    asked.push(String(url));
    return new Response("no", { status: 404 });
  }) as typeof fetch;
  await createXbox({ on: true, key, base: "https://api.xbl.io/v2" }, { fetcher, folder: null }).refresh();
  assert.deepEqual(asked, ["https://api.xbl.io/v2/account"]);
});
