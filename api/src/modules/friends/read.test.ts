import assert from "node:assert/strict";
import { test } from "node:test";
import { createBudget } from "../xbox/budget.js";
import { listedPath } from "../xbox/ask.js";
import { steamHost, steamPaths } from "../steam/read.js";
import { XboxAskFailed } from "../xbox/ask.js";
import type { GameNow } from "../games/now.js";
import { createFriends, friendsKeepMs, friendsOrder, friendsWhys, steamFriendIds, steamOnline, xboxFriendsPath, xboxOnline, xboxReserve } from "./read.js";
import type { FriendsFacts, FriendsOptions } from "./types.js";

const steam = { on: true, key: "AAAABBBBCCCCDDDDEEEEFFFF00001111", id: "76561190000000077" };
const mineSteam: GameNow = { platform: "steam", id: "440", name: "Test Fortress", since: null };
const mineXbox: GameNow = { platform: "xbox", id: "1111111111", name: "Test Racer", since: null };
const id = (n: number) => `765611900000${String(n).padStart(5, "0")}`;
const friendList = (count: number) => ({ friendslist: { friends: Array.from({ length: count }, (_, n) => ({ steamid: id(n + 1), relationship: "friend", friend_since: 1_600_000_000 })) } });
const players = [
  { steamid: id(1), personaname: "Player One", personastate: 1, gameid: "440", gameextrainfo: "Test Fortress" },
  { steamid: id(2), personaname: "Player Two", personastate: 3 },
  { steamid: id(3), personaname: "Player Three", personastate: 0, communityvisibilitystate: 1 },
  { steamid: id(4), personaname: "Player Four", personastate: 2, gameid: "570", gameextrainfo: "Made-up Arena" },
  { steamid: id(5), personaname: "Player Five", personastate: 4 },
  { steamid: id(6), personaname: "Player Six", personastate: 6, gameid: "12345" },
];
const people = {
  people: [
    { xuid: "2535400000000001", gamertag: "Player Seven", presenceState: "Online", presenceText: "Test Racer", presenceDetails: [{ IsGame: true, IsPrimary: true, TitleId: "1111111111", PresenceText: "Test Racer", State: "Active" }] },
    { xuid: "2535400000000002", gamertag: "Player Eight", presenceState: "Offline", presenceText: "Last seen 2h ago" },
    { xuid: "2535400000000003", gamertag: "", modernGamertag: "Player Nine", presenceState: "Away" },
    { xuid: "2535400000000004", gamertag: "Player Ten", presenceState: "Online", presenceDetails: [{ IsGame: false, IsPrimary: true, TitleId: "750323071", PresenceText: "Home", State: "Active" }] },
    { xuid: "2535400000000005", gamertag: "Player Eleven", presenceState: "Online", presenceDetails: [{ IsGame: true, TitleId: "2222222222", PresenceText: "Test Fortress", State: "Inactive" }] },
  ],
};

function steamFetcher(list: unknown = friendList(6), summaries: unknown = { response: { players } }, status = 200) {
  const asked: URL[] = [];
  const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    asked.push(u);
    assert.equal(init?.method, "GET");
    assert.equal(init?.redirect, "error");
    if (status !== 200) return new Response("", { status });
    return Response.json(u.pathname === steamPaths.friends ? list : summaries);
  }) as typeof fetch;
  return { fetcher, asked };
}

function xboxStandIn(reply: unknown = people, left = 90) {
  const asked: string[] = [];
  return {
    asked,
    xbox: {
      budget: { perHour: 120, take: () => true, used: () => 120 - left, left: () => left, load: async () => undefined },
      get: async (path: string) => {
        asked.push(path);
        if (reply instanceof Error) throw reply;
        return reply;
      },
    },
  };
}

test("Steam: the friends list and then one summary call for up to 100 of them, GET only to Steam's own host, with the key in the query as for patch 101", async () => {
  const { fetcher, asked } = steamFetcher();
  const read = await createFriends({ steam, fetcher }).fresh();
  assert.deepEqual(asked.map((u) => [u.host, u.pathname]), [[steamHost, "/ISteamUser/GetFriendList/v1/"], [steamHost, "/ISteamUser/GetPlayerSummaries/v2/"]]);
  assert.equal(asked[0].searchParams.get("steamid"), steam.id);
  assert.equal(asked[0].searchParams.get("relationship"), "friend");
  assert.equal(asked[1].searchParams.get("steamids"), [1, 2, 3, 4, 5, 6].map(id).join(","));
  assert.deepEqual(read.accounts, [{ platform: "steam", state: "ok", why: null, online: 5, friends: 6, checked: 6 }]);
  assert.deepEqual(read.online.map((one) => one.name), ["Player One", "Player Six", "Player Four", "Player Five", "Player Two"]);
});

test("Steam states: offline (and private profiles, which Steam shows as offline) are left out; snooze is away, trade and play are online; a game with no name is 'A Steam game'", () => {
  const online = steamOnline({ response: { players } }, mineSteam);
  assert.deepEqual(online.find((one) => one.name === "Player Five")?.state, "away");
  assert.deepEqual(online.find((one) => one.name === "Player Six"), { platform: "steam", name: "Player Six", state: "online", game: "A Steam game", sameGame: false });
  assert.equal(online.some((one) => one.name === "Player Three"), false);
  assert.deepEqual(online.find((one) => one.name === "Player One"), { platform: "steam", name: "Player One", state: "online", game: "Test Fortress", sameGame: true });
});

test("Steam's friends list refused with 401 means it's private, said plainly without asking him to make it public; other refusals say what patch 101 says", async () => {
  const privateRead = await createFriends({ steam, fetcher: steamFetcher(undefined, undefined, 401).fetcher }).fresh();
  assert.deepEqual(privateRead.accounts[0], { platform: "steam", state: "failed", why: friendsWhys.steamPrivate, online: 0, friends: 0, checked: 0 });
  assert.match(friendsWhys.steamPrivate, /while it's private/);
  assert.doesNotMatch(friendsWhys.steamPrivate, /public/i);
  const keyRead = await createFriends({ steam, fetcher: steamFetcher(undefined, undefined, 403).fetcher }).fresh();
  assert.match(keyRead.accounts[0].why ?? "", /refused the key \(403\)/);
});

test("Steam: only 100 friends are looked at, odd ids are dropped, and odd replies fail in plain words", async () => {
  const { fetcher, asked } = steamFetcher(friendList(130));
  const read = await createFriends({ steam, fetcher }).fresh();
  assert.equal(asked[1].searchParams.get("steamids")?.split(",").length, 100);
  assert.deepEqual([read.accounts[0].friends, read.accounts[0].checked], [130, 100]);
  assert.deepEqual(steamFriendIds({ friendslist: { friends: [{ steamid: "123" }, { steamid: id(1) }, { steamid: id(1) }, "x"] } }), [id(1)]);
  assert.throws(() => steamFriendIds({}), { message: friendsWhys.oddSteam });
  assert.throws(() => steamOnline({ response: {} }, null), { message: friendsWhys.oddSteam });
  const none = await createFriends({ steam, fetcher: steamFetcher({ friendslist: { friends: [] } }).fetcher }).fresh();
  assert.deepEqual(none.accounts[0], { platform: "steam", state: "ok", why: null, online: 0, friends: 0, checked: 0 });
});

test("Xbox: one call to /friends through the Xbox reader (so it's on the listed paths and counts against the shared budget); online and away kept, the home screen isn't a game, an inactive title isn't playing", async () => {
  const { xbox, asked } = xboxStandIn();
  const read = await createFriends({ xbox, mine: () => mineXbox }).fresh();
  assert.deepEqual(asked, [xboxFriendsPath]);
  assert.ok(listedPath(xboxFriendsPath));
  assert.deepEqual(read.accounts, [{ platform: "xbox", state: "ok", why: null, online: 4, friends: 5, checked: 5 }]);
  assert.deepEqual(read.online, [
    { platform: "xbox", name: "Player Seven", state: "online", game: "Test Racer", sameGame: true },
    { platform: "xbox", name: "Player Eleven", state: "online", game: null, sameGame: false },
    { platform: "xbox", name: "Player Ten", state: "online", game: null, sameGame: false },
    { platform: "xbox", name: "Player Nine", state: "away", game: null, sameGame: false },
  ]);
  assert.throws(() => xboxOnline({ friends: [] }, null), { message: friendsWhys.oddXbox });
});

test("Xbox: with the shared budget low the hub doesn't ask about friends, so Phil's own games keep their calls; a refusal says OpenXBL's plain words", async () => {
  const low = xboxStandIn(people, xboxReserve);
  const read = await createFriends({ xbox: low.xbox }).fresh();
  assert.deepEqual(low.asked, []);
  assert.deepEqual(read.accounts[0], { platform: "xbox", state: "failed", why: friendsWhys.xboxSaving, online: 0, friends: 0, checked: 0 });
  const refused = xboxStandIn(new XboxAskFailed("OpenXBL refused the key (401 or 403): check XBOX_API_KEY on xbl.io", 401));
  assert.equal((await createFriends({ xbox: refused.xbox }).fresh()).accounts[0].why, "OpenXBL refused the key (401 or 403): check XBOX_API_KEY on xbl.io");
  const broken = xboxStandIn(new Error("anything"));
  assert.equal((await createFriends({ xbox: broken.xbox }).fresh()).accounts[0].why, friendsWhys.xboxUnknown);
});

test("the real Xbox budget is shared: the friends call takes one of its 120 an hour", async () => {
  const budget = createBudget({ now: () => 1_000_000 });
  const xbox = { budget, get: async (path: string) => (budget.take() ? (path === xboxFriendsPath ? people : {}) : Promise.reject(new XboxAskFailed("budget"))) };
  await createFriends({ xbox }).fresh();
  assert.equal(budget.used(), 1);
});

test("same game: by id on the same platform, or by name across platforms; ordered same game first, then playing, online, busy, away", () => {
  const steamSide = steamOnline({ response: { players: [{ personaname: "Player Twelve", personastate: 1, gameid: "999", gameextrainfo: "test racer" }] } }, mineXbox);
  assert.equal(steamSide[0].sameGame, true, "a Steam friend in the game Phil plays on Xbox");
  assert.equal(steamOnline({ response: { players } }, null).some((one) => one.sameGame), false, "nothing is the same game while Phil plays nothing");
  const order = friendsOrder([
    { platform: "steam", name: "B", state: "away", game: null, sameGame: false },
    { platform: "steam", name: "C", state: "busy", game: null, sameGame: false },
    { platform: "xbox", name: "D", state: "online", game: "X", sameGame: false },
    { platform: "xbox", name: "E", state: "online", game: "Y", sameGame: true },
    { platform: "steam", name: "A", state: "online", game: null, sameGame: false },
  ]);
  assert.deepEqual(order.map((one) => one.name), ["E", "D", "A", "C", "B"]);
});

test("kept 5 minutes: a second ask within that reads nothing, two at once share one read, and after 5 minutes it reads again", async () => {
  let clock = 1_000_000;
  const { fetcher, asked } = steamFetcher();
  const friends = createFriends({ steam, fetcher, now: () => clock });
  const [one, two] = await Promise.all([friends.fresh(), friends.fresh()]);
  assert.equal(one, two);
  assert.equal(asked.length, 2);
  clock += friendsKeepMs - 1;
  await friends.fresh();
  assert.equal(asked.length, 2);
  clock += 1;
  await friends.fresh();
  assert.equal(asked.length, 4);
  clock -= 60 * 60_000;
  await friends.fresh();
  assert.equal(asked.length, 6, "a clock that went back reads again rather than trusting an old answer");
});

test("nothing is read until asked, and read() alone never asks", () => {
  const { fetcher, asked } = steamFetcher();
  const friends = createFriends({ steam, fetcher });
  assert.deepEqual(friends.read(), { at: null, accounts: [], online: [], more: 0 });
  assert.equal(asked.length, 0);
});

test("the log holds only numbers: never a friend's name, a game, a key or an id", async () => {
  const facts: FriendsFacts[] = [];
  const { fetcher } = steamFetcher();
  await createFriends({ steam, fetcher, xbox: xboxStandIn().xbox, mine: () => mineSteam, log: (one) => facts.push(one) }).fresh();
  assert.equal(facts.length, 1);
  for (const value of Object.values(facts[0])) assert.equal(typeof value, "number");
  const text = JSON.stringify(facts);
  for (const word of ["Player", "Fortress", "Racer", steam.key, steam.id, "2535400000000001"]) assert.ok(!text.includes(word), word);
  assert.deepEqual(Object.keys(facts[0]), ["steamCalls", "xboxCalls", "steamOnline", "xboxOnline", "failed", "ms"]);
});

test("at most 30 friends are listed, the rest counted, and names and games are tidied and cut", async () => {
  const many = { people: Array.from({ length: 40 }, (_, n) => ({ gamertag: `Player\u202e ${n}${"x".repeat(60)}`, presenceState: "Online", presenceDetails: [{ IsGame: true, TitleId: "3", PresenceText: `Game\n${"y".repeat(200)}` }] })) };
  const read = await createFriends({ xbox: xboxStandIn(many).xbox }).fresh();
  assert.equal(read.online.length, 30);
  assert.equal(read.more, 10);
  for (const one of read.online) {
    assert.ok(one.name.length <= 40 && !/[\u202e\n]/.test(one.name));
    assert.ok((one.game ?? "").length <= 80 && !(one.game ?? "").includes("\n"));
  }
});

test("Steam and Xbox together: each account says how it went, a failure on one keeps the other", async () => {
  const options: FriendsOptions = { steam, fetcher: steamFetcher(undefined, undefined, 401).fetcher, xbox: xboxStandIn().xbox };
  const read = await createFriends(options).fresh();
  assert.deepEqual(read.accounts.map((one) => [one.platform, one.state]), [["steam", "failed"], ["xbox", "ok"]]);
  assert.equal(read.online.length, 4);
});
