import assert from "node:assert/strict";
import { test } from "node:test";
import type { PartyPage } from "../party/routes.js";
import { partyWallPage, wallTonightMost } from "./party.js";

const page: PartyPage = {
  on: true,
  since: "2026-11-28T19:30:00.000Z",
  guests: 4,
  food: { at: "2026-11-28T20:40:00.000Z", minutes: 18 },
  playing: { name: "Rocket League", game: "00000001", since: "2026-11-28T20:00:00.000Z", by: "console" },
  tonight: Array.from({ length: 8 }, (_, i) => ({ name: `Game ${i}`, plays: i + 1, minutes: 10, last: "2026-11-28T20:00:00.000Z" })),
  bracket: null,
  games: [{ id: "00000001", name: "Rocket League", players: 2, rules: "First to 3", added: "2026-11-28T19:00:00.000Z", plays: 3, last: "2026-11-28T20:00:00.000Z" }],
  mostPlayed: [{ name: "Rocket League", plays: 3, minutes: 50, last: "2026-11-28T20:00:00.000Z" }],
  plays: 3,
  votes: { count: 1, needed: 2 },
  songs: { count: 12, last: [{ name: "Neon Harbour", by: "Paper Satellites" }] },
  skipped: 1,
  music: { playing: { song: "Neon Harbour", by: "Paper Satellites", playing: true, progressMs: 1000, durationMs: 200_000 }, next: [], problem: null },
};

test("the wall's party page keeps what the wall draws: counts for songs and games, the first 6 of tonight, no ids, rules or song list", () => {
  const wall = partyWallPage(page, new Date("2026-11-28T20:22:00.000Z"));
  assert.deepEqual(Object.keys(wall), ["kind", "at", "on", "since", "guests", "food", "playing", "tonight", "bracket", "mostPlayed", "games", "votes", "songs", "skipped", "music"]);
  assert.equal(wall.at, "2026-11-28T20:22:00.000Z", "when it was read, so the wall moves the song's time on between reads");
  assert.deepEqual([wall.kind, wall.games, wall.songs, wall.tonight.length], ["party", 1, 12, wallTonightMost]);
  assert.deepEqual(wall.playing, { name: "Rocket League", since: "2026-11-28T20:00:00.000Z" });
  assert.deepEqual(wall.tonight[0], { name: "Game 0", plays: 1, minutes: 10 });
  assert.deepEqual(wall.mostPlayed, [{ name: "Rocket League", plays: 3 }]);
  assert.ok(!JSON.stringify(wall).includes("00000001"));
  assert.ok(!JSON.stringify(wall).includes("First to 3"));
});
