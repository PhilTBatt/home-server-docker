// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { clock, isPartyPage, musicView, partyView } from "./wall-party.js";

const now = Date.parse("2026-11-28T20:22:00.000Z");
/** @type {import("./wall-party.js").PartyPage} */
const page = {
  kind: "party",
  at: "2026-11-28T20:21:50.000Z",
  on: true,
  since: "2026-11-28T19:30:00.000Z",
  guests: 4,
  food: { at: "2026-11-28T20:40:00.000Z", minutes: 18 },
  playing: { name: "Rocket League", since: "2026-11-28T20:00:00.000Z" },
  tonight: [
    { name: "Rocket League", plays: 2, minutes: 40 },
    { name: "Mario Kart", plays: 1, minutes: 1 },
  ],
  bracket: {
    game: "00000001",
    name: "Rocket League",
    players: 4,
    rounds: 2,
    matches: [
      { round: 1, match: 1, a: "Sam", b: "Priya", winner: "Priya", next: false, final: false },
      { round: 1, match: 2, a: "Jo", b: "Dan", winner: null, next: true, final: false },
      { round: 2, match: 1, a: "Priya", b: null, winner: null, next: false, final: true },
    ],
    champion: null,
  },
  mostPlayed: [{ name: "Rocket League", plays: 7 }, { name: "Mario Kart", plays: 1 }],
  games: 3,
  votes: { count: 1, needed: 2 },
  songs: 12,
  skipped: 1,
  music: { playing: { song: "Neon Harbour", by: "Paper Satellites", playing: true, progressMs: 134_000, durationMs: 220_000 }, next: [{ song: "Two", by: "Someone" }], problem: null },
};

test("the hub's real party page is taken, and anything off its shape is refused", () => {
  assert.ok(isPartyPage(page));
  assert.ok(isPartyPage({ ...page, on: false, since: null, food: null, playing: null, bracket: null, music: null, tonight: [] }));
  for (const bad of [null, [], { ...page, kind: "parties" }, { ...page, at: "soon" }, { ...page, guests: 31 }, { ...page, guests: 1.5 }, { ...page, food: { at: "x", minutes: 1 } }, { ...page, tonight: Array(7).fill(page.tonight[0]) }, { ...page, votes: { count: -1, needed: 2 } }, { ...page, music: { ...page.music, next: [1] } }, { ...page, playing: { name: "", since: page.since } }, { ...page, bracket: { ...page.bracket, matches: Array(8).fill(page.bracket?.matches[0]) } }, { ...page, mostPlayed: Array(6).fill({ name: "x", plays: 1 }) }])
    assert.equal(isPartyPage(bad), false, JSON.stringify(bad).slice(0, 80));
});

test("the view says the day, time and who's in, the game and how long, tonight's and most played, the food countdown and the bracket", () => {
  const view = partyView(page, now);
  assert.equal(view.pill, "Saturday · 20:22 · 4 in");
  assert.deepEqual(view.game, { title: "Rocket League", detail: "since 20:00 · 22 min" });
  assert.deepEqual(view.tonight, [{ name: "Rocket League", detail: "2 times · 40 min" }, { name: "Mario Kart", detail: "1 time · 1 min" }]);
  assert.deepEqual(view.most, [{ name: "Rocket League", detail: "7 times" }, { name: "Mario Kart", detail: "1 time" }]);
  assert.deepEqual(view.food, { title: "Food arrives 20:40", minutes: "18", unit: "min to go" });
  assert.deepEqual(view.bracket?.matches.map((match) => [match.round, match.a, match.b, match.won, match.next]), [["Semi", "Sam", "Priya", "b", false], ["Semi", "Jo", "Dan", null, true], ["Final", "Priya", "To come", null, false]]);
  assert.equal(view.moving, 2, "the record's pulse while playing and the next match's glow");
  assert.equal(partyView({ ...page, food: { at: "2026-11-28T20:20:00.000Z", minutes: 0 } }, now).food?.minutes, "Now");
});

test("the song's time moves on between reads in 5 second steps while it plays, and stops at its end", () => {
  const view = musicView(page.music, page.votes, true, 12_000);
  assert.deepEqual([view.state, view.label, view.time, view.share, view.votes], ["playing", "Music · now playing", "2:24 / 3:40", 0.65, "1 of 2 to skip"]);
  assert.equal(musicView(page.music, page.votes, true, 1_000_000).time, "3:40 / 3:40");
  assert.equal(musicView(page.music, { count: 0, needed: 3 }, true, 0).votes, "3 votes skip it");
  assert.equal(musicView(page.music, page.votes, false, 0).votes, "", "no votes without a party");
  assert.equal(clock(61_999), "1:01");
});

test("music says plainly when Spotify is off, failed or quiet", () => {
  assert.deepEqual([musicView(null, page.votes, true, 0).state, musicView(null, page.votes, true, 0).note], ["off", "Spotify is switched off on the hub"]);
  assert.equal(musicView({ playing: null, next: [], problem: "Spotify isn't signed in" }, page.votes, true, 0).note, "Spotify isn't signed in");
  assert.equal(musicView({ playing: null, next: [], problem: null }, page.votes, true, 0).note, "Nothing's playing on Spotify");
  const paused = musicView({ ...page.music, playing: { ...page.music.playing, playing: false } }, page.votes, true, 60_000);
  assert.deepEqual([paused.state, paused.time], ["paused", "2:14 / 3:40"]);
});

test("with no party on, the page still shows the music and the games list, and says to start one on the phone", () => {
  const view = partyView({ ...page, on: false, since: null, playing: null, tonight: [], bracket: null, food: null }, now);
  assert.equal(view.pill, "Saturday · 20:22");
  assert.deepEqual(view.game, { title: "Games", detail: "3 games on the list" });
  assert.equal(view.start, "No party on yet: start one on the phone's Party card.");
  assert.equal(view.bracketEmpty, "");
  assert.equal(view.moving, 1);
  assert.equal(partyView({ ...page, on: false, playing: null, games: 0 }, now).game.detail, "None on the list yet: add them on the phone");
});

test("the page is a full page, off targets(), and its CSS is prefixed pz- with text at 14px or more and its moves stopped for reduced motion", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /^fullPages\.push\("pz-shown"\);$/m);
  const css = readFileSync(new URL("./wall-party.css", import.meta.url), "utf8");
  const classes = [...css.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((match) => match[1]).filter((name) => !["stage", "system", "jarvis", "top", "clock", "middle", "morning", "quiet"].includes(name));
  assert.ok(classes.every((name) => name.startsWith("pz-")), classes.filter((name) => !name.startsWith("pz-")).join(" "));
  const others = ["wall.css", "style.css", ...["city", "devices", "football", "growth", "low-power", "morning", "pong", "room", "touch", "window", "dealwatch", "diagnostics", "gaming", "house", "mission", "mum", "projects", "sky", "train"].map((name) => `wall-${name}.css`)].map((file) => readFileSync(new URL(`./${file}`, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(others, /\.pz-/, "no other stylesheet uses the prefix");
  for (const size of css.matchAll(/font-size: (\d+)px/g)) assert.ok(Number(size[1]) >= 14, size[0]);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n {2}\.pz-page,\n {2}\.pz-page \* \{\n {4}animation: none !important;/);
  assert.match(readFileSync(new URL("./wall.html", import.meta.url), "utf8"), /<link rel="stylesheet" href="wall-party\.css">/);
});
