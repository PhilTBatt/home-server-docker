import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Playing } from "../spotify/client.js";
import { bracketView, cleanName, createParty, mostGames, mostPlays, NoParty, neededVotes, newBracket, PartyFileBad, PartyFull, readPartyFile, seedOrder, setWinner } from "./party.js";

const at = (minute: number) => new Date(Date.UTC(2026, 10, 28, 20, minute));

async function fresh(name = "party.json") {
  const dir = await mkdtemp(join(tmpdir(), "p146-"));
  let n = 0;
  const notes: Record<string, string | number>[] = [];
  const party = createParty({ file: join(dir, name), newId: () => (++n).toString(16).padStart(8, "0"), note: (facts) => notes.push(facts) });
  return { party, file: join(dir, name), notes };
}

function playing(uri: string, name = "Neon Harbour", on = true): Playing {
  return { active: true, playing: on, item: { kind: "track", name, by: ["Paper Satellites"], album: null, uri, durationMs: 220_000 }, progressMs: 1000, device: null, shuffle: null, repeat: null, context: null };
}

const trackA = "spotify:track:0123456789abcdefghijkl";
const trackB = "spotify:track:abcdefghijkl0123456789";

test("with no party on, the view has the games and what's been played but nothing for tonight", async () => {
  const { party } = await fresh();
  const view = await party.view(at(0));
  assert.deepEqual(view, { on: false, since: null, guests: 0, food: null, playing: null, tonight: [], bracket: null, games: [], mostPlayed: [], plays: 0, votes: { count: 0, needed: 2 }, songs: { count: 0, last: [] }, skipped: 0 });
  assert.equal(party.on(), false);
  await assert.rejects(party.play({ name: "Rocket League" }, "phone", at(1)), NoParty);
  assert.throws(() => party.guests(3), NoParty);
  assert.throws(() => party.food(20, at(0)), NoParty);
  assert.throws(() => party.vote(trackA), NoParty);
});

test("games are added and removed, saved to the file with mode 600, and a name can't be listed twice in any case", async () => {
  const { party, file } = await fresh();
  const game = await party.addGame({ name: "Rocket League", players: 2, rules: "first to 3 goals" }, at(0));
  assert.deepEqual(game, { id: "00000001", name: "Rocket League", players: 2, rules: "first to 3 goals", added: at(0).toISOString() });
  await assert.rejects(party.addGame({ name: "rocket league", players: null, rules: null }, at(1)), (error: unknown) => error instanceof PartyFull && error.what === "name");
  assert.equal(((await stat(file)).mode & 0o777).toString(8), "600");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { games: [game], played: [] });
  assert.equal(await party.removeGame("00000009"), false);
  assert.equal(await party.removeGame("00000001"), true);
  assert.deepEqual((await party.view(at(2))).games, []);
});

test("the games list holds 50 at most", async () => {
  const { party } = await fresh();
  for (let i = 0; i < mostGames; i++) await party.addGame({ name: `Game ${i}`, players: null, rules: null }, at(0));
  await assert.rejects(party.addGame({ name: "One more", players: null, rules: null }, at(0)), (error: unknown) => error instanceof PartyFull && error.what === "games");
});

test("a party tracks what's played: each new game closes the last, tonight and most played add them up, and ending closes the last", async () => {
  const { party, file, notes } = await fresh();
  await party.addGame({ name: "Rocket League", players: 2, rules: null }, at(0));
  const started = await party.start(4, at(0));
  assert.deepEqual([started.on, started.since, started.guests, started.votes.needed], [true, at(0).toISOString(), 4, 2]);
  await party.play({ game: "00000001" }, "phone", at(5));
  await party.play({ name: "Mario Kart" }, "jarvis", at(35));
  await party.play({ name: "rocket league" }, "phone", at(50));
  const view = await party.view(at(60));
  assert.deepEqual(view.playing, { name: "Rocket League", game: "00000001", since: at(50).toISOString(), by: "phone" });
  assert.deepEqual(view.tonight, [
    { name: "Rocket League", plays: 2, minutes: 40, last: at(50).toISOString() },
    { name: "Mario Kart", plays: 1, minutes: 15, last: at(35).toISOString() },
  ]);
  assert.deepEqual(view.games.map((game) => [game.name, game.plays]), [["Rocket League", 2]]);
  assert.deepEqual(view.mostPlayed.map((one) => one.name), ["Rocket League", "Mario Kart"]);
  assert.equal(await party.play({ game: "0000000f" }, "phone", at(61)), null, "an unknown id plays nothing");
  assert.equal(await party.end(at(70)), true);
  assert.equal(await party.end(at(71)), false);
  const saved = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual(saved.played.map((play: { name: string; to: string | null; by: string }) => [play.name, play.to, play.by]), [
    ["Rocket League", at(35).toISOString(), "phone"],
    ["Mario Kart", at(50).toISOString(), "jarvis"],
    ["Rocket League", at(70).toISOString(), "phone"],
  ]);
  const after = await party.view(at(80));
  assert.deepEqual([after.on, after.tonight, after.playing, after.plays], [false, [], null, 3]);
  assert.ok(notes.every((facts) => Object.values(facts).every((value) => typeof value === "number" || /^[a-z ]+$/.test(value))), "notes hold steps and counts, never a game's name");
});

test("stopping ends the current game, and the history keeps the newest 1000 plays", async () => {
  const { party } = await fresh();
  await party.start(2, at(0));
  await party.play({ name: "Chess" }, "phone", at(1));
  assert.equal(await party.stop(at(2)), true);
  assert.equal(await party.stop(at(3)), false);
  assert.equal((await party.view(at(4))).playing, null);
  for (let i = 0; i < mostPlays + 5; i++) await party.play({ name: `Game ${i % 3}` }, "phone", at(10));
  assert.equal((await party.view(at(11))).plays, mostPlays);
});

test("a game left open by a restart, or whose end couldn't be saved, adds no minutes, while the one being played still counts", async () => {
  const { party, file } = await fresh();
  await party.start(2, at(0));
  await party.play({ name: "Chess" }, "phone", at(0));
  assert.deepEqual((await party.view(at(20))).mostPlayed, [{ name: "Chess", plays: 1, minutes: 20, last: at(0).toISOString() }]);
  const again = createParty({ file });
  assert.deepEqual((await again.view(at(600))).mostPlayed, [{ name: "Chess", plays: 1, minutes: 0, last: at(0).toISOString() }]);
  await again.start(2, at(600));
  await again.play({ name: "Mario Kart" }, "phone", at(600));
  assert.deepEqual((await again.view(at(630))).mostPlayed.map((one) => [one.name, one.minutes]), [["Mario Kart", 30], ["Chess", 0]]);
  let full = false;
  const unsaved = createParty({ file: join(tmpdir(), "p146-unsaved", "party.json"), save: async () => { if (full) throw new Error("full"); } });
  await unsaved.start(2, at(0));
  await unsaved.play({ name: "Jenga" }, "phone", at(0));
  full = true;
  await unsaved.end(at(10));
  assert.deepEqual((await unsaved.view(at(600))).mostPlayed.map((one) => [one.name, one.minutes]), [["Jenga", 0]]);
});

test("the console's game is tracked while a party's on: a new game starts a play, stopping closes it, and a game said on the phone isn't overridden", async () => {
  const { party } = await fresh();
  await party.watch({ platform: "xbox", id: "1", name: "Rocket League", since: null }, at(0));
  assert.equal((await party.view(at(0))).plays, 0, "nothing is tracked without a party");
  await party.start(3, at(0));
  await party.watch({ platform: "xbox", id: "1", name: "Rocket League", since: null }, at(1));
  await party.watch({ platform: "xbox", id: "1", name: "Rocket League", since: null }, at(2));
  assert.deepEqual((await party.view(at(3))).playing, { name: "Rocket League", game: null, since: at(1).toISOString(), by: "console" });
  await party.watch({ platform: "console", id: "x", name: "Xbox", since: null }, at(10));
  assert.equal((await party.view(at(11))).playing, null, "the console only being on isn't a game");
  await party.play({ name: "Jenga" }, "phone", at(12));
  await party.watch({ platform: "steam", id: "2", name: "Some Game", since: null }, at(13));
  assert.equal((await party.view(at(14))).playing?.name, "Jenga");
  await party.watch(null, at(15));
  assert.equal((await party.view(at(16))).playing?.name, "Jenga", "a game said on the phone runs until the phone or the next game ends it");
});

test("a console's game name is cleaned of control and hidden characters and cut to 80", () => {
  assert.equal(cleanName("Rocket\u0000 League\u200b  "), "Rocket League");
  assert.equal([...cleanName("x".repeat(100))].length, 80);
});

test("votes to skip need half the room, at least 2, and start again when the song changes", async () => {
  const { party } = await fresh();
  assert.deepEqual([neededVotes(0), neededVotes(3), neededVotes(4), neededVotes(5), neededVotes(30)], [2, 2, 2, 3, 15]);
  await party.start(5, at(0));
  assert.deepEqual(party.vote(trackA), { skip: false, uri: trackA, count: 1, needed: 3 });
  assert.deepEqual(party.vote(trackA), { skip: false, uri: trackA, count: 2, needed: 3 });
  party.heard(playing(trackB));
  assert.deepEqual(party.vote(trackB), { skip: false, uri: trackB, count: 1, needed: 3 });
  party.vote(trackB);
  assert.equal(party.vote(trackB).skip, true);
  party.skipped();
  const view = await party.view(at(1));
  assert.deepEqual([view.votes, view.skipped], [{ count: 0, needed: 3 }, 1]);
});

test("songs heard at the party are kept once each in a row, tracks only, newest 5 shown", async () => {
  const { party } = await fresh();
  party.heard(playing(trackA));
  await party.start(2, at(0));
  party.heard(playing(trackA, "One"));
  party.heard(playing(trackA, "One"));
  party.heard(playing(trackB, "Two"));
  party.heard({ ...playing(trackA), item: { kind: "episode", name: "A podcast", by: [], album: null, uri: "spotify:episode:0123456789abcdefghijkl", durationMs: 1 } });
  party.heard(null);
  assert.deepEqual(party.songs().map((song) => song.name), ["One", "Two"]);
  assert.deepEqual((await party.view(at(1))).songs, { count: 2, last: [{ name: "Two", by: "Paper Satellites" }, { name: "One", by: "Paper Satellites" }] });
  await party.end(at(2));
  assert.deepEqual(party.songs(), []);
});

test("party lights go on once when a party starts and off once when it ends, and never without a party", async () => {
  const dir = await mkdtemp(join(tmpdir(), "p146-lights-"));
  const lit: boolean[] = [];
  const party = createParty({ file: join(dir, "party.json"), lights: (on) => lit.push(on) });
  assert.equal(await party.end(at(0)), false);
  await party.start(2, at(0));
  await party.start(5, at(1));
  await party.end(at(2));
  await party.end(at(3));
  assert.deepEqual(lit, [true, false]);
  assert.equal(party.saved(), null);
});

test("food counts down in whole minutes and clears", async () => {
  const { party } = await fresh();
  await party.start(2, at(0));
  party.food(18, at(0));
  assert.deepEqual((await party.view(new Date(at(0).getTime() + 30_000))).food, { at: at(18).toISOString(), minutes: 18 });
  assert.equal((await party.view(at(30))).food?.minutes, 0);
  party.food(null, at(1));
  assert.equal((await party.view(at(1))).food, null);
});

test("a bracket seeds the top players against byes, goes round by round, and marks the next match and the champion", () => {
  const five = newBracket(["Sam", "Jo", "Dan", "Priya", "Mia"], null, "The bracket");
  const view = bracketView(five);
  assert.equal(view.rounds, 3);
  assert.deepEqual(view.matches.map((match) => [match.round, match.match, match.a, match.b, match.next]), [
    [1, 2, "Priya", "Mia", true],
    [2, 1, "Sam", null, false],
    [2, 2, "Jo", "Dan", false],
    [3, 1, null, null, false],
  ]);
  let bracket = five;
  for (const [round, match, side] of [[1, 2, "b"], [2, 1, "b"], [2, 2, "a"], [3, 1, "a"]] as const) {
    const next = setWinner(bracket, round, match, side);
    assert.equal(typeof next, "object", `${round}.${match}`);
    if (typeof next === "object") bracket = next;
  }
  const done = bracketView(bracket);
  assert.equal(done.champion, "Mia");
  assert.deepEqual(done.matches.find((match) => match.final), { round: 3, match: 1, a: "Mia", b: "Jo", winner: "Mia", next: false, final: true });
  assert.deepEqual([seedOrder(2), seedOrder(4), seedOrder(8)], [[1, 2], [1, 4, 2, 3], [1, 8, 4, 5, 2, 7, 3, 6]]);
});

test("a winner can't be set for a bye, a match without both players, a match that doesn't exist, or before clearing the next match's winner", () => {
  const two = newBracket(["Sam", "Jo"], null, "The bracket");
  assert.deepEqual(bracketView(two).matches.map((match) => [match.a, match.b, match.next, match.final]), [["Sam", "Jo", true, true]]);
  const three = newBracket(["Sam", "Jo", "Dan"], null, "The bracket");
  assert.equal(setWinner(three, 1, 1, "a"), "That match is a bye: its player goes through");
  assert.equal(setWinner(three, 2, 1, "a"), "That match doesn't have both players yet");
  assert.equal(setWinner(three, 4, 1, "a"), "There's no such match in the bracket");
  const played = setWinner(three, 1, 2, "a");
  if (typeof played === "string") throw new Error(played);
  const final = setWinner(played, 2, 1, "b");
  if (typeof final === "string") throw new Error(final);
  assert.equal(bracketView(final).champion, "Jo");
  assert.equal(setWinner(final, 1, 2, "b"), "The next match already has a winner: clear that first");
  const cleared = setWinner(final, 2, 1, null);
  assert.equal(typeof cleared, "object");
});

test("the store's bracket needs a party and a listed game when one is named, and clears", async () => {
  const { party } = await fresh();
  await assert.rejects(party.bracket(["Sam", "Jo"], null), NoParty);
  await party.addGame({ name: "Rocket League", players: 2, rules: null }, at(0));
  await party.start(4, at(0));
  assert.equal(await party.bracket(["Sam", "Jo"], "0000000f"), null);
  assert.equal((await party.bracket(["Sam", "Jo", "Dan", "Priya"], "00000001"))?.name, "Rocket League");
  assert.equal(party.winner(9, 1, "a"), "There's no such match in the bracket");
  const won = party.winner(1, 1, "a");
  assert.equal(typeof won === "object" ? won.matches[0]?.winner : won, "Sam");
  assert.equal(party.clearBracket(), true);
  assert.equal(party.winner(1, 1, "a"), "There's no bracket: draw one first");
});

test("a bad or unreadable file shows empty and refuses every change rather than writing over it", async () => {
  const { party, file, notes } = await fresh();
  await writeFile(file, "{ not json");
  const view = await party.view(at(0));
  assert.deepEqual([view.games, view.plays], [[], 0]);
  await assert.rejects(party.addGame({ name: "Chess", players: null, rules: null }, at(0)), PartyFileBad);
  await party.start(2, at(0));
  await assert.rejects(party.play({ name: "Chess" }, "phone", at(1)), PartyFileBad);
  await party.watch({ platform: "xbox", id: "1", name: "Chess", since: null }, at(2));
  assert.equal(await party.end(at(3)), true);
  assert.equal(await readFile(file, "utf8"), "{ not json");
  assert.deepEqual(notes.filter((facts) => "event" in facts), [{ event: "bad file" }]);
});

test("the file is read strictly", () => {
  const game = { id: "00000001", name: "Chess", players: null, rules: null, added: at(0).toISOString() };
  const play = { id: "00000002", game: null, name: "Chess", from: at(0).toISOString(), to: null, by: "phone" };
  assert.deepEqual(readPartyFile(JSON.stringify({ games: [game], played: [play] })), { games: [game], played: [play] });
  for (const bad of [
    { games: [game] },
    { games: [game, { ...game, id: "00000003", name: "chess" }], played: [] },
    { games: [{ ...game, name: "<b>" }], played: [] },
    { games: [{ ...game, players: 0 }], played: [] },
    { games: [{ ...game, extra: 1 }], played: [] },
    { games: [], played: [{ ...play, by: "wall" }] },
    { games: [], played: [{ ...play, name: "Chess\u0000" }] },
    { games: [], played: [{ ...play, to: at(-1).toISOString() }] },
    { games: [], played: [play, play] },
  ])
    assert.equal(readPartyFile(JSON.stringify(bad)), null, JSON.stringify(bad));
});
