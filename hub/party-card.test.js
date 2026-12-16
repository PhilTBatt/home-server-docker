// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { errorText, isPartyReply, matchText, musicText, playersFrom, playingText, skipText, summaryText, tracksFrom } from "./party-card.js";
import { wiringProblems } from "./card-wiring.js";

const fixture = {"on":true,"since":"2026-11-28T19:30:00.000Z","guests":4,"food":{"at":"2026-11-28T20:40:00.000Z","minutes":18},"playing":{"name":"Rocket League","game":"00000001","since":"2026-11-28T20:00:00.000Z","by":"console"},"tonight":[{"name":"Rocket League","plays":2,"minutes":40,"last":"2026-11-28T20:00:00.000Z"}],"bracket":{"game":null,"name":"The bracket","players":3,"rounds":2,"matches":[{"round":1,"match":2,"a":"Jo","b":"Dan","winner":null,"next":true,"final":false},{"round":2,"match":1,"a":"Sam","b":null,"winner":null,"next":false,"final":true}],"champion":null},"games":[{"id":"00000001","name":"Rocket League","players":2,"rules":"First to 3","added":"2026-11-28T19:00:00.000Z","plays":2,"last":"2026-11-28T20:00:00.000Z"}],"mostPlayed":[{"name":"Rocket League","plays":2,"minutes":40,"last":"2026-11-28T20:00:00.000Z"}],"plays":2,"votes":{"count":1,"needed":2},"songs":{"count":3,"last":[{"name":"Neon Harbour","by":"Paper Satellites"}]},"skipped":0,"music":{"playing":{"song":"Neon Harbour","by":"Paper Satellites","playing":true,"progressMs":1000,"durationMs":200000},"next":[],"problem":null}};

test("the API's real answer to GET /party is taken, and anything else is refused", () => {
  assert.ok(isPartyReply(fixture));
  assert.ok(isPartyReply({ ...fixture, on: false, since: null, food: null, playing: null, bracket: null, music: null }));
  for (const bad of [null, [], {}, { ...fixture, guests: -1 }, { ...fixture, games: [{ ...fixture.games[0], id: "../x" }] }, { ...fixture, votes: null }, { ...fixture, music: { ...fixture.music, next: null } }, { ...fixture, bracket: { ...fixture.bracket, matches: [{ round: 1 }] } }]) assert.equal(isPartyReply(bad), false, JSON.stringify(bad).slice(0, 60));
});

test("the card's lines say the party, the game, the music and the votes in plain words", () => {
  if (!isPartyReply(fixture)) throw new Error("fixture");
  assert.equal(summaryText(fixture), "On since 19:30 · 4 in · 2 games played · 3 songs.");
  assert.equal(summaryText({ ...fixture, on: false }), "No party on. 1 game on the list, 2 games played at parties so far.");
  assert.equal(playingText(fixture), "Playing Rocket League since 20:00 (seen on the console).");
  assert.equal(playingText({ ...fixture, playing: null }), "No game logged right now.");
  assert.equal(musicText(fixture), "Playing: Neon Harbour by Paper Satellites.");
  assert.equal(musicText({ ...fixture, music: null }), "Spotify is switched off on the hub.");
  assert.equal(musicText({ ...fixture, music: { playing: null, next: [], problem: "Spotify isn't signed in" } }), "Spotify isn't signed in");
  assert.equal(skipText(fixture), "Vote to skip (1 of 2)");
  assert.equal(skipText({ ...fixture, votes: { count: 0, needed: 3 } }), "Vote to skip (3 skip it)");
  assert.deepEqual(fixture.bracket.matches.map((match) => matchText(match, 2)), ["Semi: Jo v Dan · next", "Final: Sam v to come"]);
  assert.equal(errorText({ error: "No party is on: start one first" }, 409), "No party is on: start one first");
  assert.equal(errorText(null, 502), "The hub answered 502.");
});

test("bracket names are checked on the phone as the hub checks them", () => {
  assert.deepEqual(playersFrom(" Sam,  Jo , Dan  Smith,"), ["Sam", "Jo", "Dan Smith"]);
  assert.equal(playersFrom("Sam"), "Type 2 to 8 first names with commas between.");
  assert.equal(playersFrom("a,b,c,d,e,f,g,h,i"), "Type 2 to 8 first names with commas between.");
  assert.equal(playersFrom("Sam, J0"), "Names are letters, spaces and . ' - only, up to 20 each.");
  assert.equal(playersFrom("Sam, sam"), "Each name once, please.");
});

test("search results keep only tracks with plain addresses, 5 at most", () => {
  const track = { name: "One", by: ["A", "B"], uri: "spotify:track:0123456789abcdefghijkl" };
  assert.deepEqual(tracksFrom({ tracks: [track, { ...track, uri: "https://example.invalid/track" }, { ...track, uri: "spotify:album:0123456789abcdefghijkl" }] }), [{ name: "One", by: "A, B", uri: track.uri }]);
  assert.deepEqual(tracksFrom({ tracks: Array(7).fill(track) }).length, 5);
  assert.deepEqual(tracksFrom(null), []);
});

test("the card is on the Home tab, hidden until the hub says party mode is on, and every id it uses is in the page once", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(html, /<section id="party-card" class="card" aria-labelledby="party-heading" hidden>/);
  const js = readFileSync(new URL("./party-card.js", import.meta.url), "utf8");
  const ids = new Set([...js.matchAll(/(?:part|input|select)\("(party-[a-z-]+)"\)/g)].map((match) => match[1]));
  for (const id of ids) assert.equal(html.split(`id="${id}"`).length - 1, 1, id);
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|eval\(/);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /showParty\(features\.party === true\);/);
  assert.deepEqual(wiringProblems("party-card", "party", "loadParty"), []);
});
