import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { SpotifyProblem } from "../spotify/auth.js";
import type { Item, Playing, SpotifyClient } from "../spotify/client.js";
import { createParty } from "./party.js";
import { bracketShape, foodShape, gameShape, guestsShape, noParty, noSongs, nothingPlaying, partyMusic, partyOff, partyRoutes, playlistName, playShape, spotifyOff, winnerShape } from "./routes.js";

const at = new Date(Date.UTC(2026, 10, 28, 20, 0));
const trackA = "spotify:track:0123456789abcdefghijkl";
const trackB = "spotify:track:abcdefghijkl0123456789";

function item(uri: string, name: string): Item {
  return { kind: "track", name, by: ["Paper Satellites", "Guest"], album: null, uri, durationMs: 220_000 };
}

function fakeSpotify(over: Partial<SpotifyClient> = {}) {
  const calls: string[] = [];
  let current: Item | null = item(trackA, "Neon Harbour");
  const client = {
    async playing(): Promise<Playing> {
      calls.push("playing");
      return { active: true, playing: current !== null, item: current, progressMs: 134_000, device: null, shuffle: null, repeat: null, context: null };
    },
    async queue() {
      calls.push("queue");
      return { current, next: [item(trackB, "Two"), item(trackB, "Three"), item(trackB, "Four"), item(trackB, "Five")] };
    },
    async next() {
      calls.push("next");
      current = item(trackB, "Two");
      return { done: true as const };
    },
    async createPlaylist(name: string, description: string) {
      calls.push(`create ${name} ${description}`);
      return { id: "abcdefghijklmnopqrstuv", name };
    },
    async addToPlaylist(id: string, uris: string[]) {
      calls.push(`add ${id} ${uris.join(" ")}`);
      return { added: uris.length, playlist: "Party" };
    },
    ...over,
  } as unknown as SpotifyClient;
  return { client, calls, stop: () => (current = null) };
}

async function appWith(spotify?: SpotifyClient, on = true) {
  const dir = await mkdtemp(join(tmpdir(), "p146-routes-"));
  let n = 0;
  const party = on ? createParty({ file: join(dir, "party.json"), newId: () => (++n).toString(16).padStart(8, "0") }) : undefined;
  const logs: string[] = [];
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => logs.push(line) } } });
  await app.register(partyRoutes, { prefix: "/party", party, spotify, now: () => at });
  return { app, party, logs };
}

test("with party mode off every route is a 404 that says how to switch it on", async () => {
  const { app } = await appWith(undefined, false);
  for (const [method, url] of [["GET", "/party"], ["POST", "/party/start"], ["POST", "/party/games"], ["POST", "/party/skip"], ["DELETE", "/party/bracket"]] as const) {
    const reply = await app.inject({ method, url, payload: method === "GET" ? undefined : {} });
    assert.deepEqual([reply.statusCode, reply.json()], [404, partyOff], url);
  }
});

test("GET /party gives the night, the games and the music: what's playing, the next 3 and no problem", async () => {
  const { client, calls } = fakeSpotify();
  const { app } = await appWith(client);
  const reply = await app.inject({ method: "GET", url: "/party" });
  assert.equal(reply.statusCode, 200);
  assert.equal(reply.headers["cache-control"], "no-store");
  const page = reply.json();
  assert.equal(page.on, false);
  assert.deepEqual(page.music, { playing: { song: "Neon Harbour", by: "Paper Satellites, Guest", playing: true, progressMs: 134_000, durationMs: 220_000 }, next: [{ song: "Two", by: "Paper Satellites, Guest" }, { song: "Three", by: "Paper Satellites, Guest" }, { song: "Four", by: "Paper Satellites, Guest" }], problem: null });
  assert.deepEqual(calls.sort(), ["playing", "queue"]);
});

test("a song with a very long list of artists is cut to what the wall's party page takes, between names or letters and never through an emoji", async () => {
  const long = { ...item(trackA, `${"n".repeat(199)}\u{1F389}${"n".repeat(40)}`), by: Array.from({ length: 30 }, (_unused, i) => `Paper Satellite ${i}`) };
  const { client } = fakeSpotify({ playing: async () => ({ active: true, playing: true, item: long, progressMs: 0, device: null, shuffle: null, repeat: null, context: null }) as Playing, queue: async () => ({ current: long, next: [long] }) });
  const music = await partyMusic(client);
  assert.equal(music?.playing?.song, "n".repeat(199));
  for (const song of [music?.playing, music?.next[0]]) {
    assert.ok(song !== null && song !== undefined && song.by.length <= 200 && song.by.length > 150);
    assert.match(song.by, /^Paper Satellite 0, .*[^, ]$/);
  }
});

test("music is null with Spotify off and says Spotify's problem in plain words when it fails", async () => {
  assert.equal(await partyMusic(undefined), null);
  const { client } = fakeSpotify({ playing: async () => Promise.reject(new SpotifyProblem(401, "Spotify isn't signed in")) });
  assert.deepEqual(await partyMusic(client), { playing: null, next: [], problem: "Spotify isn't signed in" });
  const { client: broken } = fakeSpotify({ queue: async () => Promise.reject(new Error("secret detail")) });
  assert.deepEqual(await partyMusic(broken), { playing: null, next: [], problem: "Spotify didn't answer" });
});

test("starting, guests, food and ending check their shapes and need a party", async () => {
  const { app } = await appWith();
  for (const [url, payload, shape] of [
    ["/party/guests", { guests: 3 }, noParty],
    ["/party/food", { minutes: 20 }, noParty],
    ["/party/end", {}, noParty],
  ] as const) {
    const reply = await app.inject({ method: "POST", url, payload });
    assert.deepEqual([reply.statusCode, reply.json()], [409, shape], url);
  }
  for (const payload of [{ guests: -1 }, { guests: 31 }, { guests: 1.5 }, { guests: "4" }, { people: 4 }]) assert.deepEqual((await app.inject({ method: "POST", url: "/party/start", payload })).json(), guestsShape, JSON.stringify(payload));
  const started = await app.inject({ method: "POST", url: "/party/start", payload: { guests: 4 } });
  assert.deepEqual([started.statusCode, started.json().on, started.json().guests], [200, true, 4]);
  assert.equal((await app.inject({ method: "POST", url: "/party/start" })).json().guests, 0, "an empty body starts with nobody counted");
  assert.equal((await app.inject({ method: "POST", url: "/party/guests", payload: { guests: 6 } })).json().votes.needed, 3);
  assert.deepEqual((await app.inject({ method: "POST", url: "/party/guests", payload: {} })).json(), guestsShape);
  for (const payload of [{}, { minutes: 0 }, { minutes: 241 }, { minutes: "20" }, { minutes: 20, label: "pizza" }]) assert.deepEqual((await app.inject({ method: "POST", url: "/party/food", payload })).json(), foodShape, JSON.stringify(payload));
  assert.deepEqual((await app.inject({ method: "POST", url: "/party/food", payload: { minutes: 18 } })).json().food, { at: new Date(at.getTime() + 18 * 60_000).toISOString(), minutes: 18 });
  assert.equal((await app.inject({ method: "POST", url: "/party/food", payload: { minutes: null } })).json().food, null);
  assert.equal((await app.inject({ method: "POST", url: "/party/end" })).json().on, false);
});

test("games are added with their shape checked, listed once, and removed by id", async () => {
  const { app, logs } = await appWith();
  for (const payload of [{}, { name: "" }, { name: "<script>" }, { name: "x".repeat(41) }, { name: "Chess", players: 0 }, { name: "Chess", players: 17 }, { name: "Chess", rules: "x".repeat(61) }, { name: "Chess", extra: 1 }]) assert.deepEqual((await app.inject({ method: "POST", url: "/party/games", payload })).json(), gameShape, JSON.stringify(payload));
  const added = await app.inject({ method: "POST", url: "/party/games", payload: { name: "  Rocket   League ", players: 2, rules: "First to 3 goals" } });
  assert.equal(added.statusCode, 201);
  assert.deepEqual(added.json().games, [{ id: "00000001", name: "Rocket League", players: 2, rules: "First to 3 goals", added: at.toISOString(), plays: 0, last: null }]);
  assert.deepEqual([(await app.inject({ method: "POST", url: "/party/games", payload: { name: "rocket league" } })).statusCode], [409]);
  assert.equal((await app.inject({ method: "DELETE", url: "/party/games/../x" })).statusCode, 404);
  assert.equal((await app.inject({ method: "DELETE", url: "/party/games/0000000f" })).statusCode, 404);
  assert.deepEqual((await app.inject({ method: "DELETE", url: "/party/games/00000001" })).json().games, []);
  assert.ok(!logs.join("").includes("Rocket"), "logs hold ids, never a game's name");
});

test("what's playing is a listed game's id or a name, needs a party, and ends with DELETE", async () => {
  const { app, logs } = await appWith();
  await app.inject({ method: "POST", url: "/party/games", payload: { name: "Rocket League" } });
  assert.deepEqual((await app.inject({ method: "POST", url: "/party/playing", payload: { game: "00000001" } })).json(), noParty);
  await app.inject({ method: "POST", url: "/party/start", payload: { guests: 2 } });
  for (const payload of [{}, { game: "nope" }, { name: "<b>" }, { game: "00000001", name: "Chess" }, { name: "Chess", by: "console" }]) assert.deepEqual((await app.inject({ method: "POST", url: "/party/playing", payload })).json(), playShape, JSON.stringify(payload));
  assert.equal((await app.inject({ method: "POST", url: "/party/playing", payload: { game: "0000000f" } })).statusCode, 404);
  assert.deepEqual((await app.inject({ method: "POST", url: "/party/playing", payload: { game: "00000001" } })).json().playing, { name: "Rocket League", game: "00000001", since: at.toISOString(), by: "phone" });
  assert.deepEqual((await app.inject({ method: "POST", url: "/party/playing", payload: { name: "Mario Kart", by: "jarvis" } })).json().playing.by, "jarvis");
  assert.equal((await app.inject({ method: "DELETE", url: "/party/playing" })).json().playing, null);
  assert.ok(!logs.join("").includes("Mario"));
});

test("a bracket takes 2 to 8 different names and a listed game, and its winners are set and cleared", async () => {
  const { app, logs } = await appWith();
  await app.inject({ method: "POST", url: "/party/start", payload: { guests: 4 } });
  for (const payload of [{}, { players: ["Sam"] }, { players: Array.from({ length: 9 }, (_, i) => `P${"abcdefghi"[i]}`) }, { players: ["Sam", "sam"] }, { players: ["Sam", "J0"] }, { players: ["Sam", "Jo"], game: "x" }, { players: "Sam,Jo" }]) assert.deepEqual((await app.inject({ method: "POST", url: "/party/bracket", payload })).json(), bracketShape, JSON.stringify(payload));
  assert.equal((await app.inject({ method: "POST", url: "/party/bracket", payload: { players: ["Sam", "Jo"], game: "0000000f" } })).statusCode, 404);
  const drawn = (await app.inject({ method: "POST", url: "/party/bracket", payload: { players: ["Sam", "Jo", "Dan", "Priya"] } })).json().bracket;
  assert.deepEqual(drawn.matches.map((match: { a: string; b: string }) => `${match.a} v ${match.b}`), ["Sam v Priya", "Jo v Dan", "null v null"]);
  for (const payload of [{}, { round: 0, match: 1, side: "a" }, { round: 1, match: 5, side: "a" }, { round: 1, match: 1, side: "c" }, { round: 1, match: 1 }]) assert.deepEqual((await app.inject({ method: "POST", url: "/party/bracket/winner", payload })).json(), winnerShape, JSON.stringify(payload));
  assert.deepEqual((await app.inject({ method: "POST", url: "/party/bracket/winner", payload: { round: 2, match: 1, side: "a" } })).json(), { error: "That match doesn't have both players yet" });
  assert.equal((await app.inject({ method: "POST", url: "/party/bracket/winner", payload: { round: 1, match: 1, side: "b" } })).json().bracket.matches[2].a, "Priya");
  assert.equal((await app.inject({ method: "DELETE", url: "/party/bracket" })).json().bracket, null);
  assert.ok(!logs.join("").includes("Priya"), "logs never hold a player's name");
});

test("a vote to skip needs a party, Spotify and something playing; enough votes skip once and start again", async () => {
  const off = await appWith(undefined);
  await off.app.inject({ method: "POST", url: "/party/start", payload: { guests: 4 } });
  assert.deepEqual((await off.app.inject({ method: "POST", url: "/party/skip" })).json(), spotifyOff);
  const { client, calls, stop } = fakeSpotify();
  const { app } = await appWith(client);
  assert.deepEqual((await app.inject({ method: "POST", url: "/party/skip" })).json(), noParty);
  await app.inject({ method: "POST", url: "/party/start", payload: { guests: 4 } });
  for (const payload of [{ by: "guest" }, { by: "phone", extra: 1 }]) assert.equal((await app.inject({ method: "POST", url: "/party/skip", payload })).statusCode, 400);
  assert.deepEqual((await app.inject({ method: "POST", url: "/party/skip", payload: { by: "jarvis" } })).json(), { skipped: false, votes: { count: 1, needed: 2 } });
  assert.deepEqual((await app.inject({ method: "POST", url: "/party/skip" })).json(), { skipped: true, votes: { count: 0, needed: 2 } });
  assert.equal(calls.filter((call) => call === "next").length, 1);
  assert.deepEqual((await app.inject({ method: "POST", url: "/party/skip" })).json(), { skipped: false, votes: { count: 1, needed: 2 } }, "the next song starts with no votes");
  stop();
  assert.deepEqual((await app.inject({ method: "POST", url: "/party/skip" })).json(), nothingPlaying);
  const page = (await app.inject({ method: "GET", url: "/party" })).json();
  assert.equal(page.skipped, 1);
});

test("votes that land while a skip is on its way to Spotify share it, so one song is skipped and not the ones after it", async () => {
  const answers: (() => void)[] = [];
  let asked = 0;
  let refuse = false;
  const { client } = fakeSpotify({ next: () => new Promise((done, fail) => {
    asked++;
    answers.push(() => (refuse ? fail(new SpotifyProblem(403, "It needs Spotify Premium")) : done({ done: true as const })));
  }) });
  const { app } = await appWith(client);
  await app.inject({ method: "POST", url: "/party/start", payload: { guests: 4 } });
  const vote = async (times: number) => {
    const votes = Array.from({ length: times }, () => app.inject({ method: "POST", url: "/party/skip", payload: { by: "jarvis" } }));
    for (let i = 0; i < 50; i++) await new Promise((done) => setImmediate(done));
    for (const answer of answers.splice(0)) answer();
    return (await Promise.all(votes)).map((reply) => [reply.statusCode, reply.json().skipped]);
  };
  assert.deepEqual(await vote(4), [[200, false], [200, true], [200, true], [200, true]]);
  assert.equal(asked, 1);
  assert.equal((await app.inject({ method: "GET", url: "/party" })).json().skipped, 1);
  refuse = true;
  assert.deepEqual(await vote(3), [[200, false], [403, undefined], [403, undefined]], "a skip Spotify refuses is never called done");
  refuse = false;
  assert.deepEqual(await vote(1), [[200, true]], "and the next vote tries it again");
  assert.equal(asked, 3);
});

test("Spotify refusing a skip comes back as its own plain words and status", async () => {
  const { client } = fakeSpotify({ next: async () => Promise.reject(new SpotifyProblem(403, "It needs Spotify Premium")) });
  const { app } = await appWith(client);
  await app.inject({ method: "POST", url: "/party/start", payload: { guests: 0 } });
  await app.inject({ method: "POST", url: "/party/skip" });
  const reply = await app.inject({ method: "POST", url: "/party/skip" });
  assert.deepEqual([reply.statusCode, reply.json()], [403, { error: "It needs Spotify Premium" }]);
});

test("tonight's songs are saved as one new private playlist named for the day, only from the phone's POST", async () => {
  const { client, calls } = fakeSpotify();
  const { app, party, logs } = await appWith(client);
  assert.deepEqual((await app.inject({ method: "POST", url: "/party/playlist" })).json(), noParty);
  await app.inject({ method: "POST", url: "/party/start", payload: { guests: 2 } });
  assert.deepEqual((await app.inject({ method: "POST", url: "/party/playlist" })).json(), noSongs);
  party?.heard(await client.playing());
  party?.heard({ ...(await client.playing()), item: item(trackB, "Two") });
  party?.heard({ ...(await client.playing()), item: item(trackA, "Neon Harbour") });
  assert.equal((await app.inject({ method: "POST", url: "/party/playlist", payload: { name: "x" } })).statusCode, 400);
  const reply = await app.inject({ method: "POST", url: "/party/playlist" });
  assert.deepEqual([reply.statusCode, reply.json()], [201, { playlist: "Party 28 Nov 2026", added: 2 }]);
  assert.deepEqual(calls.filter((call) => call.startsWith("create") || call.startsWith("add")), ["create Party 28 Nov 2026 Songs from a party, kept by the hub", `add abcdefghijklmnopqrstuv ${trackA} ${trackB}`]);
  assert.ok(!logs.join("").includes("Neon"));
  assert.equal(playlistName(new Date(Date.UTC(2026, 5, 30, 23, 30))), "Party 1 Jul 2026", "the day is London's");
});

test("saving again makes no second playlist: only songs heard since go into the same one, and with none new it says where they are", async () => {
  const { client, calls } = fakeSpotify();
  const { app, party } = await appWith(client);
  await app.inject({ method: "POST", url: "/party/start", payload: { guests: 2 } });
  party?.heard(await client.playing());
  assert.equal((await app.inject({ method: "POST", url: "/party/playlist" })).statusCode, 201);
  const again = await app.inject({ method: "POST", url: "/party/playlist" });
  assert.deepEqual([again.statusCode, again.json()], [409, { error: "Tonight's songs are already saved in Party 28 Nov 2026" }]);
  party?.heard({ ...(await client.playing()), item: item(trackB, "Two") });
  const more = await app.inject({ method: "POST", url: "/party/playlist" });
  assert.deepEqual([more.statusCode, more.json()], [200, { playlist: "Party 28 Nov 2026", added: 1 }]);
  assert.deepEqual(calls.filter((call) => call.startsWith("create") || call.startsWith("add")), ["create Party 28 Nov 2026 Songs from a party, kept by the hub", `add abcdefghijklmnopqrstuv ${trackA}`, `add abcdefghijklmnopqrstuv ${trackB}`]);
});

test("a playlist made but not filled is filled on the next try, never made twice", async () => {
  let fails = 1;
  const { client, calls } = fakeSpotify({
    async addToPlaylist(id: string, uris: string[]) {
      if (fails-- > 0) throw new SpotifyProblem(502, "Spotify didn't answer");
      calls.push(`add ${id} ${uris.join(" ")}`);
      return { added: uris.length, playlist: "Party" };
    },
  } as Partial<SpotifyClient>);
  const { app, party } = await appWith(client);
  await app.inject({ method: "POST", url: "/party/start", payload: { guests: 2 } });
  party?.heard(await client.playing());
  assert.equal((await app.inject({ method: "POST", url: "/party/playlist" })).statusCode, 502);
  const retry = await app.inject({ method: "POST", url: "/party/playlist" });
  assert.deepEqual([retry.statusCode, retry.json()], [200, { playlist: "Party 28 Nov 2026", added: 1 }]);
  assert.equal(calls.filter((call) => call.startsWith("create")).length, 1);
  await app.inject({ method: "POST", url: "/party/end" });
  await app.inject({ method: "POST", url: "/party/start", payload: { guests: 2 } });
  party?.heard(await client.playing());
  assert.equal((await app.inject({ method: "POST", url: "/party/playlist" })).statusCode, 201, "a new party makes a new playlist");
});

test("GET /party?names=off and a game logged by Jarvis give the bracket as counts and rounds only, never a mate's name; the phone's GET keeps them", async () => {
  const { app } = await appWith(fakeSpotify().client);
  await app.inject({ method: "POST", url: "/party/start", payload: { guests: 4 } });
  await app.inject({ method: "POST", url: "/party/bracket", payload: { players: ["Sam", "Jo", "Dan", "Priya"] } });
  await app.inject({ method: "POST", url: "/party/bracket/winner", payload: { round: 1, match: 1, side: "b" } });
  const full = (await app.inject({ method: "GET", url: "/party" })).json();
  assert.equal(full.bracket.matches[2].a, "Priya", "the phone still gets the names");
  const counted = { game: null, name: full.bracket.name, players: 4, rounds: 2, matches: 3, played: 1, next: { round: 1, match: 2 }, decided: false };
  const nameless = await app.inject({ method: "GET", url: "/party?names=off" });
  assert.equal(nameless.headers["cache-control"], "no-store");
  assert.deepEqual(nameless.json().bracket, counted);
  assert.deepEqual({ ...(nameless.json() as Record<string, unknown>), bracket: full.bracket }, full, "only the bracket changes");
  const logged = await app.inject({ method: "POST", url: "/party/playing", payload: { name: "Mario Kart", by: "jarvis" } });
  assert.deepEqual(logged.json().bracket, counted);
  for (const text of [nameless.body, logged.body]) for (const name of ["Sam", "Jo", "Dan", "Priya"]) assert.ok(!text.includes(`"${name}"`), name);
  assert.equal((await app.inject({ method: "POST", url: "/party/playing", payload: { name: "Mario Kart" } })).json().bracket.matches[2].a, "Priya", "a game logged from the phone keeps them");
  await app.inject({ method: "POST", url: "/party/bracket/winner", payload: { round: 1, match: 2, side: "a" } });
  await app.inject({ method: "POST", url: "/party/bracket/winner", payload: { round: 2, match: 1, side: "a" } });
  assert.deepEqual((await app.inject({ method: "GET", url: "/party?names=off" })).json().bracket, { ...counted, played: 3, next: null, decided: true });
  await app.inject({ method: "DELETE", url: "/party/bracket" });
  assert.equal((await app.inject({ method: "GET", url: "/party?names=off" })).json().bracket, null);
});
