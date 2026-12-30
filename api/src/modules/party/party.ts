import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import type { GameNow } from "../games/now.js";
import type { Playing } from "../spotify/client.js";

export type PartyGame = { id: string; name: string; players: number | null; rules: string | null; added: string };
export const playByKinds = ["phone", "jarvis", "console"] as const;
export type PlayBy = (typeof playByKinds)[number];
export type Play = { id: string; game: string | null; name: string; from: string; to: string | null; by: PlayBy };
export type Side = "a" | "b";
export type Bracket = { game: string | null; name: string; players: string[]; winners: (Side | null)[][] };
export type Song = { uri: string; name: string; by: string };
export type Saved = { id: string; name: string; uris: string[] };
export type Night = { startedAt: string; guests: number; foodAt: string | null; playing: string | null; bracket: Bracket | null; votes: { uri: string | null; count: number }; songs: Song[]; skipped: number; saved: Saved | null };

export type MatchView = { round: number; match: number; a: string | null; b: string | null; winner: string | null; next: boolean; final: boolean };
export type BracketView = { game: string | null; name: string; players: number; rounds: number; matches: MatchView[]; champion: string | null };
export type CountedBracket = { game: string | null; name: string; players: number; rounds: number; matches: number; played: number; next: { round: number; match: number } | null; decided: boolean };
export type GameTally = { name: string; plays: number; minutes: number; last: string };
export type ShownGame = PartyGame & { plays: number; last: string | null };
export type PartyView = {
  on: boolean;
  since: string | null;
  guests: number;
  food: { at: string; minutes: number } | null;
  playing: { name: string; game: string | null; since: string; by: PlayBy } | null;
  tonight: GameTally[];
  bracket: BracketView | null;
  games: ShownGame[];
  mostPlayed: GameTally[];
  plays: number;
  votes: { count: number; needed: number };
  songs: { count: number; last: { name: string; by: string }[] };
  skipped: number;
};

export type PartyNote = (facts: Record<string, string | number>, line: string) => void;

export const partyFile = "/data/party.json";
export const mostGames = 50;
export const mostPlays = 1000;
export const mostGuests = 30;
export const mostPlayers = 8;
export const mostFoodMinutes = 240;
export const mostSongs = 100;
export const mostPlayedShown = 5;
export const songsShown = 5;
export const partyFileMostBytes = 512 * 1024;
export const leastVotes = 2;
export const partyEveryMs = 30_000;

const idPattern = /^[0-9a-f]{8}$/;
export const gameNamePattern = /^[A-Za-z0-9][A-Za-z0-9 .,:!?+&()'/_-]*$/;
export const playerPattern = /^[A-Za-z][A-Za-z .'-]*$/;
const rulesPattern = /^[A-Za-z0-9][A-Za-z0-9 .,:!?+&()'/_-]*$/;
const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const trackPattern = /^spotify:track:[A-Za-z0-9]{22}$/;
export const playedNameChars = 80;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function tidy(value: unknown, most: number, pattern: RegExp): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().replace(/ {2,}/g, " ");
  return text.length >= 1 && text.length <= most && pattern.test(text) ? text : null;
}

export function readGameName(value: unknown): string | null {
  return tidy(value, 40, gameNamePattern);
}

export function readPlayer(value: unknown): string | null {
  return tidy(value, 20, playerPattern);
}

export function readRules(value: unknown): string | null {
  return tidy(value, 60, rulesPattern);
}

export function cleanName(text: string): string {
  const flat = text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, " ").replace(/\s+/g, " ").trim();
  const points = [...flat];
  return points.length > playedNameChars ? points.slice(0, playedNameChars).join("").trimEnd() : flat;
}

function isAt(value: unknown): value is string {
  return typeof value === "string" && atPattern.test(value) && Number.isFinite(Date.parse(value));
}

function wholeIn(value: unknown, least: number, most: number): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= most ? value : null;
}

export function readGame(value: unknown): PartyGame | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "added,id,name,players,rules") return null;
  if (typeof value.id !== "string" || !idPattern.test(value.id) || !isAt(value.added)) return null;
  const name = readGameName(value.name);
  const players = value.players === null ? null : wholeIn(value.players, 1, 16);
  const rules = value.rules === null ? null : readRules(value.rules);
  if (name === null || name !== value.name || (value.players !== null && players === null) || (value.rules !== null && rules !== value.rules)) return null;
  return { id: value.id, name, players, rules, added: value.added };
}

export function readPlay(value: unknown): Play | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "by,from,game,id,name,to") return null;
  if (typeof value.id !== "string" || !idPattern.test(value.id) || !isAt(value.from) || (value.to !== null && !isAt(value.to))) return null;
  if (value.game !== null && (typeof value.game !== "string" || !idPattern.test(value.game))) return null;
  if (typeof value.name !== "string" || value.name.length === 0 || cleanName(value.name) !== value.name) return null;
  if (typeof value.by !== "string" || !(playByKinds as readonly string[]).includes(value.by)) return null;
  if (value.to !== null && Date.parse(value.to) < Date.parse(value.from)) return null;
  return { id: value.id, game: value.game, name: value.name, from: value.from, to: value.to, by: value.by as PlayBy };
}

export type PartyFile = { games: PartyGame[]; played: Play[] };

export function readPartyFile(text: string): PartyFile | null {
  if (text.length > partyFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "games,played" || !Array.isArray(value.games) || !Array.isArray(value.played)) return null;
  if (value.games.length > mostGames || value.played.length > mostPlays) return null;
  const games: PartyGame[] = [];
  for (const one of value.games) {
    const game = readGame(one);
    if (game === null || games.some((other) => other.id === game.id || sameName(other.name, game.name))) return null;
    games.push(game);
  }
  const played: Play[] = [];
  for (const one of value.played) {
    const play = readPlay(one);
    if (play === null || played.some((other) => other.id === play.id)) return null;
    played.push(play);
  }
  return { games, played };
}

export function sameName(a: string, b: string): boolean {
  return a.localeCompare(b, "en-GB", { sensitivity: "base" }) === 0;
}

export function neededVotes(guests: number): number {
  return Math.max(leastVotes, Math.ceil(guests / 2));
}

export function bracketSize(players: number): number {
  let size = 2;
  while (size < players) size *= 2;
  return size;
}

export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const length = order.length * 2;
    order = order.flatMap((seed) => [seed, length + 1 - seed]);
  }
  return order;
}

function firstEntrants(players: readonly string[]): (string | null)[] {
  return seedOrder(bracketSize(players.length)).map((seed) => players[seed - 1] ?? null);
}

export function newBracket(players: string[], game: PartyGame | null, name: string): Bracket {
  const size = bracketSize(players.length);
  const winners: (Side | null)[][] = [];
  for (let matches = size / 2; matches >= 1; matches /= 2) winners.push(Array.from({ length: matches }, () => null));
  const entrants = firstEntrants(players);
  const first = winners[0] ?? [];
  for (let match = 0; match < first.length; match++) if (entrants[match * 2 + 1] === null) first[match] = "a";
  return { game: game?.id ?? null, name, players: [...players], winners };
}

export function bracketView(bracket: Bracket): BracketView {
  const matches: MatchView[] = [];
  let entrants = firstEntrants(bracket.players);
  let nextFound = false;
  bracket.winners.forEach((round, r) => {
    const winnersOf: (string | null)[] = [];
    round.forEach((won, m) => {
      const a = entrants[m * 2] ?? null;
      const b = entrants[m * 2 + 1] ?? null;
      const winner = won === "a" ? a : won === "b" ? b : null;
      const bye = r === 0 && b === null;
      const next = !nextFound && winner === null && a !== null && b !== null;
      if (next) nextFound = true;
      if (!bye) matches.push({ round: r + 1, match: m + 1, a, b, winner, next, final: r === bracket.winners.length - 1 });
      winnersOf.push(winner);
    });
    entrants = winnersOf;
  });
  const last = bracket.winners[bracket.winners.length - 1]?.[0] ?? null;
  const finalMatch = matches.find((match) => match.final) ?? null;
  const champion = last === null || finalMatch === null ? null : finalMatch.winner;
  return { game: bracket.game, name: bracket.name, players: bracket.players.length, rounds: bracket.winners.length, matches, champion };
}

export function countedBracket(view: BracketView): CountedBracket {
  const next = view.matches.find((match) => match.next) ?? null;
  return { game: view.game, name: view.name, players: view.players, rounds: view.rounds, matches: view.matches.length, played: view.matches.filter((match) => match.winner !== null).length, next: next === null ? null : { round: next.round, match: next.match }, decided: view.champion !== null };
}

export function withoutNames<T extends { bracket: BracketView | null }>(view: T): Omit<T, "bracket"> & { bracket: CountedBracket | null } {
  return { ...view, bracket: view.bracket === null ? null : countedBracket(view.bracket) };
}

export function setWinner(bracket: Bracket, round: number, match: number, side: Side | null): Bracket | string {
  const r = round - 1;
  const m = match - 1;
  const row = bracket.winners[r];
  if (row === undefined || m < 0 || m >= row.length) return "There's no such match in the bracket";
  const view = bracketView(bracket);
  const shown = view.matches.find((one) => one.round === round && one.match === match);
  if (shown === undefined) return "That match is a bye: its player goes through";
  if (side !== null && (shown.a === null || shown.b === null)) return "That match doesn't have both players yet";
  const later = bracket.winners[r + 1]?.[Math.floor(m / 2)] ?? null;
  if (later !== null) return "The next match already has a winner: clear that first";
  const winners = bracket.winners.map((one) => [...one]);
  const changed = winners[r];
  if (changed !== undefined) changed[m] = side;
  return { ...bracket, winners };
}

function minutesBetween(from: string, to: string): number {
  return Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 60_000));
}

export function tally(plays: readonly Play[], at: Date, playing: string | null): GameTally[] {
  const tallies: GameTally[] = [];
  for (const play of plays) {
    const minutes = minutesBetween(play.from, play.to ?? (play.id === playing ? at.toISOString() : play.from));
    const known = tallies.find((one) => sameName(one.name, play.name));
    if (known === undefined) tallies.push({ name: play.name, plays: 1, minutes, last: play.from });
    else {
      known.plays += 1;
      known.minutes += minutes;
      if (Date.parse(play.from) > Date.parse(known.last)) known.last = play.from;
    }
  }
  return tallies;
}

export function partyView(stored: PartyFile, night: Night | null, at: Date): PartyView {
  const all = tally(stored.played, at, night?.playing ?? null);
  const games = [...stored.games]
    .sort((a, b) => a.name.localeCompare(b.name, "en-GB", { sensitivity: "base" }) || a.id.localeCompare(b.id))
    .map((game) => {
      const played = all.find((one) => sameName(one.name, game.name));
      return { ...game, plays: played?.plays ?? 0, last: played?.last ?? null };
    });
  const mostPlayed = [...all].sort((a, b) => b.plays - a.plays || b.minutes - a.minutes || Date.parse(b.last) - Date.parse(a.last)).slice(0, mostPlayedShown);
  const base = { games, mostPlayed, plays: stored.played.length };
  if (night === null) return { on: false, since: null, guests: 0, food: null, playing: null, tonight: [], bracket: null, ...base, votes: { count: 0, needed: neededVotes(0) }, songs: { count: 0, last: [] }, skipped: 0 };
  const tonight = tally(
    stored.played.filter((play) => Date.parse(play.from) >= Date.parse(night.startedAt)),
    at,
    night.playing,
  ).sort((a, b) => Date.parse(b.last) - Date.parse(a.last));
  const current = night.playing === null ? undefined : stored.played.find((play) => play.id === night.playing);
  const food = night.foodAt === null ? null : { at: night.foodAt, minutes: Math.max(0, Math.ceil((Date.parse(night.foodAt) - at.getTime()) / 60_000)) };
  return {
    on: true,
    since: night.startedAt,
    guests: night.guests,
    food,
    playing: current === undefined ? null : { name: current.name, game: current.game, since: current.from, by: current.by },
    tonight,
    bracket: night.bracket === null ? null : bracketView(night.bracket),
    ...base,
    votes: { count: night.votes.count, needed: neededVotes(night.guests) },
    songs: { count: night.songs.length, last: night.songs.slice(-songsShown).reverse().map((song) => ({ name: song.name, by: song.by })) },
    skipped: night.skipped,
  };
}

export class PartyFileBad extends Error {
  constructor() {
    super("the party's file is bad");
  }
}

export class PartyFull extends Error {
  constructor(readonly what: "games" | "name") {
    super(what === "games" ? "the party's games list is full" : "that game is already listed");
  }
}

export class NoParty extends Error {
  constructor() {
    super("no party is on");
  }
}

export type GameRef = { game: string } | { name: string };
export type Vote = { skip: boolean; uri: string | null; count: number; needed: number };

export type Party = {
  view(at: Date): Promise<PartyView>;
  on(): boolean;
  start(guests: number, at: Date): Promise<PartyView>;
  end(at: Date): Promise<boolean>;
  guests(count: number): void;
  food(minutes: number | null, at: Date): void;
  addGame(fields: { name: string; players: number | null; rules: string | null }, at: Date): Promise<PartyGame>;
  removeGame(id: string): Promise<boolean>;
  play(ref: GameRef, by: PlayBy, at: Date): Promise<Play | null>;
  stop(at: Date): Promise<boolean>;
  bracket(players: string[], game: string | null): Promise<BracketView | null>;
  winner(round: number, match: number, side: Side | null): BracketView | string;
  clearBracket(): boolean;
  vote(uri: string): Vote;
  skipped(): void;
  heard(playing: Playing | null): void;
  watch(game: GameNow | null, at: Date): Promise<void>;
  songs(): Song[];
  saved(): Saved | null;
  keepSaved(saved: Saved): void;
  kept(): Promise<{ plays: number; oldest: string | null }>;
  forget(): Promise<void>;
};

export function createParty(options: { file?: string; note?: PartyNote; save?: (file: string, text: string) => Promise<void>; newId?: () => string; lights?: (on: boolean) => void } = {}): Party {
  const file = options.file ?? partyFile;
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let stored: PartyFile | null = null;
  let bad = false;
  let night: Night | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const loaded = async (): Promise<PartyFile> => {
    if (stored !== null) return stored;
    let text: string | null = null;
    let unreadable = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = text === null ? { games: [], played: [] } : readPartyFile(text);
    if (unreadable || read === null) {
      if (!bad) options.note?.({ event: unreadable ? "unreadable" : "bad file" }, "the party's file couldn't be read, so it shows empty and changes nothing until it's fixed");
      bad = true;
      return { games: [], played: [] };
    }
    bad = false;
    stored = read;
    return stored;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const writable = async (): Promise<PartyFile> => {
    const now = await loaded();
    if (bad) throw new PartyFileBad();
    return now;
  };
  const keep = async (next: PartyFile): Promise<void> => {
    await save(file, `${JSON.stringify(next)}\n`);
    stored = next;
  };
  const freshId = (taken: readonly { id: string }[]) => {
    let id = newId();
    while (taken.some((one) => one.id === id)) id = newId();
    return id;
  };
  const closed = (list: Play[], at: Date): Play[] => {
    const open = night?.playing ?? null;
    if (open === null) return list;
    return list.map((play) => (play.id === open && play.to === null ? { ...play, to: at.toISOString() < play.from ? play.from : at.toISOString() } : play));
  };
  const startPlay = async (ref: GameRef, by: PlayBy, at: Date): Promise<Play | null> => {
    const before = await writable();
    if (night === null) throw new NoParty();
    const game = "game" in ref ? before.games.find((one) => one.id === ref.game) : before.games.find((one) => sameName(one.name, ref.name));
    if ("game" in ref && game === undefined) return null;
    const name = game?.name ?? ("name" in ref ? cleanName(ref.name) : "");
    if (name === "") return null;
    const play: Play = { id: freshId(before.played), game: game?.id ?? null, name, from: at.toISOString(), to: null, by };
    const played = [...closed(before.played, at), play].slice(-mostPlays);
    await keep({ games: before.games, played });
    night.playing = play.id;
    options.note?.({ step: "play", by, listed: game === undefined ? 0 : 1 }, "a game is being played at the party");
    return play;
  };
  const stopPlay = async (at: Date): Promise<boolean> => {
    if (night === null || night.playing === null) return false;
    const before = await writable();
    await keep({ games: before.games, played: closed(before.played, at) });
    night.playing = null;
    return true;
  };
  return {
    view(at) {
      return inTurn(async () => partyView(await loaded(), night, at));
    },
    on() {
      return night !== null;
    },
    start(guests, at) {
      return inTurn(async () => {
        if (night === null) {
          night = { startedAt: at.toISOString(), guests, foodAt: null, playing: null, bracket: null, votes: { uri: null, count: 0 }, songs: [], skipped: 0, saved: null };
          options.note?.({ step: "start", guests }, "the party started");
          options.lights?.(true);
        } else night.guests = guests;
        return partyView(await loaded(), night, at);
      });
    },
    end(at) {
      return inTurn(async () => {
        if (night === null) return false;
        const songs = night.songs.length;
        if (night.playing !== null && !bad) await stopPlay(at).catch(() => options.note?.({ event: "not saved" }, "the last game's end couldn't be saved"));
        night = null;
        options.lights?.(false);
        options.note?.({ step: "end", songs }, "the party ended");
        return true;
      });
    },
    guests(count) {
      if (night === null) throw new NoParty();
      night.guests = count;
    },
    food(minutes, at) {
      if (night === null) throw new NoParty();
      night.foodAt = minutes === null ? null : new Date(at.getTime() + minutes * 60_000).toISOString();
    },
    addGame(fields, at) {
      return inTurn(async () => {
        const before = await writable();
        if (before.games.length >= mostGames) throw new PartyFull("games");
        if (before.games.some((game) => sameName(game.name, fields.name))) throw new PartyFull("name");
        const game: PartyGame = { id: freshId(before.games), name: fields.name, players: fields.players, rules: fields.rules, added: at.toISOString() };
        await keep({ games: [...before.games, game], played: before.played });
        return game;
      });
    },
    removeGame(id) {
      return inTurn(async () => {
        const before = await writable();
        if (!before.games.some((game) => game.id === id)) return false;
        await keep({ games: before.games.filter((game) => game.id !== id), played: before.played });
        return true;
      });
    },
    play(ref, by, at) {
      return inTurn(() => startPlay(ref, by, at));
    },
    stop(at) {
      return inTurn(() => stopPlay(at));
    },
    bracket(players, game) {
      return inTurn(async () => {
        if (night === null) throw new NoParty();
        const listed = game === null ? null : ((await loaded()).games.find((one) => one.id === game) ?? null);
        if (game !== null && listed === null) return null;
        night.bracket = newBracket(players, listed, listed?.name ?? "The bracket");
        options.note?.({ step: "bracket", players: players.length }, "a bracket was drawn");
        return bracketView(night.bracket);
      });
    },
    winner(round, match, side) {
      if (night === null) throw new NoParty();
      if (night.bracket === null) return "There's no bracket: draw one first";
      const next = setWinner(night.bracket, round, match, side);
      if (typeof next === "string") return next;
      night.bracket = next;
      return bracketView(next);
    },
    clearBracket() {
      if (night === null) throw new NoParty();
      const had = night.bracket !== null;
      night.bracket = null;
      return had;
    },
    vote(uri) {
      if (night === null) throw new NoParty();
      if (night.votes.uri !== uri) night.votes = { uri, count: 0 };
      night.votes.count += 1;
      const needed = neededVotes(night.guests);
      return { skip: night.votes.count >= needed, uri, count: night.votes.count, needed };
    },
    skipped() {
      if (night === null) return;
      night.skipped += 1;
      night.votes = { uri: null, count: 0 };
    },
    heard(playing) {
      if (night === null) return;
      const item = playing?.item ?? null;
      if (item === null || item.kind !== "track" || !trackPattern.test(item.uri)) return;
      if (night.votes.uri !== null && night.votes.uri !== item.uri) night.votes = { uri: null, count: 0 };
      if (night.songs[night.songs.length - 1]?.uri === item.uri) return;
      night.songs = [...night.songs, { uri: item.uri, name: cleanName(item.name), by: cleanName(item.by.join(", ")) }].slice(-mostSongs);
    },
    watch(game, at) {
      return inTurn(async () => {
        if (night === null || bad) return;
        const before = await loaded();
        const current = night.playing === null ? undefined : before.played.find((play) => play.id === night?.playing);
        const real = game !== null && (game.platform === "steam" || game.platform === "xbox") ? cleanName(game.name) : "";
        if (real === "") {
          if (current?.by === "console") await stopPlay(at);
          return;
        }
        if (current !== undefined && sameName(current.name, real)) return;
        if (current !== undefined && current.by !== "console") return;
        await startPlay({ name: real }, "console", at);
      });
    },
    songs() {
      return night === null ? [] : [...night.songs];
    },
    saved() {
      return night?.saved === null || night?.saved === undefined ? null : { ...night.saved, uris: [...night.saved.uris] };
    },
    keepSaved(saved) {
      if (night === null) return;
      night.saved = { ...saved, uris: [...saved.uris] };
    },
    kept() {
      return inTurn(async () => {
        const played = (await loaded()).played;
        return { plays: played.length, oldest: played.map((play) => play.from).sort()[0] ?? null };
      });
    },
    forget() {
      return inTurn(async () => {
        const before = await writable();
        await keep({ games: before.games, played: [] });
        if (night !== null) night.playing = null;
        options.note?.({ step: "forget" }, "what was played at parties was forgotten");
      });
    },
  };
}
