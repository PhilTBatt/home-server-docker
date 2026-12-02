import type { PartyPage } from "../party/routes.js";

export const wallTonightMost = 6;

export type PartyWallPage = {
  kind: "party";
  at: string;
  on: boolean;
  since: string | null;
  guests: number;
  food: PartyPage["food"];
  playing: { name: string; since: string } | null;
  tonight: { name: string; plays: number; minutes: number }[];
  bracket: PartyPage["bracket"];
  mostPlayed: { name: string; plays: number }[];
  games: number;
  votes: PartyPage["votes"];
  songs: number;
  skipped: number;
  music: PartyPage["music"];
};

export function partyWallPage(page: PartyPage, at: Date): PartyWallPage {
  return {
    kind: "party",
    at: at.toISOString(),
    on: page.on,
    since: page.since,
    guests: page.guests,
    food: page.food,
    playing: page.playing === null ? null : { name: page.playing.name, since: page.playing.since },
    tonight: page.tonight.slice(0, wallTonightMost).map((one) => ({ name: one.name, plays: one.plays, minutes: one.minutes })),
    bracket: page.bracket,
    mostPlayed: page.mostPlayed.map((one) => ({ name: one.name, plays: one.plays })),
    games: page.games.length,
    votes: page.votes,
    songs: page.songs.count,
    skipped: page.skipped,
    music: page.music,
  };
}
