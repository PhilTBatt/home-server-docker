import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { cutWhole } from "../../unseen.js";
import { SpotifyProblem } from "../spotify/auth.js";
import type { Item, SpotifyClient } from "../spotify/client.js";
import { mostFoodMinutes, mostGuests, mostPlayers, mostSongs, NoParty, PartyFileBad, PartyFull, readGameName, readPlayer, readRules, sameName, withoutNames, type Party, type PartyView, type PlayBy } from "./party.js";

export const partyOff = { error: "Party mode is switched off: set PARTY to on in api/.env" };
export const noParty = { error: "No party is on: start one first" };
export const notSaved = { error: "The party couldn't be saved" };
export const partyFileBad = { error: "The party's file can't be read, so nothing changes until /data/party.json is fixed or removed" };
export const gamesFull = { error: "The party's games list holds 50 games at most: remove one first" };
export const gameListed = { error: "That game is already on the list" };
export const noSuchGame = { error: "There's no game with that id" };
export const spotifyOff = { error: "Spotify is switched off, so the party has no music controls" };
export const nothingPlaying = { error: "Nothing's playing on Spotify, so there's nothing to skip" };
export const noSongs = { error: "No songs have played at this party yet" };
export const guestsShape = { error: `Send { guests }: a whole number from 0 to ${mostGuests}` };
export const foodShape = { error: `Send { minutes }: a whole number from 1 to ${mostFoodMinutes}, or null to clear it` };
export const gameShape = { error: "Send { name, players, rules }: name 1 to 40 plain letters, digits, spaces or . , : ! ? + & ( ) ' / _ -; players a whole number from 1 to 16 or null; rules up to 60 of the same or null" };
export const playShape = { error: "Send { game } with a listed game's id, or { name } with 1 to 40 plain letters, digits, spaces or . , : ! ? + & ( ) ' / _ -" };
export const bracketShape = { error: `Send { players, game }: players 2 to ${mostPlayers} different first names, each 1 to 20 letters, spaces or . ' -; game a listed game's id or null` };
export const winnerShape = { error: "Send { round, match, side }: round and match whole numbers from 1, side a, b or null to clear it" };
export const skipShape = { error: "Send {} or { by } with by phone or jarvis" };
export const musicNextShown = 3;

const idPattern = /^[0-9a-f]{8}$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysAre(body: unknown, allowed: readonly string[], needed: readonly string[] = []): body is Record<string, unknown> {
  if (!isObject(body)) return false;
  const keys = Object.keys(body);
  return keys.every((key) => allowed.includes(key)) && needed.every((key) => keys.includes(key));
}

function wholeIn(value: unknown, least: number, most: number): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= most ? value : null;
}

export type PartySong = { song: string; by: string };
export type PartyMusic = { playing: (PartySong & { playing: boolean; progressMs: number | null; durationMs: number | null }) | null; next: PartySong[]; problem: string | null };
export type PartyPage = PartyView & { music: PartyMusic | null };

const mostSongText = 200;

function songOf(item: Item): PartySong {
  return { song: cutWhole(item.name, mostSongText), by: cutWhole(item.by.join(", "), mostSongText).replace(/[, ]+$/, "") };
}

export async function partyMusic(client: SpotifyClient | undefined): Promise<PartyMusic | null> {
  if (client === undefined) return null;
  try {
    const [playing, queue] = await Promise.all([client.playing(), client.queue()]);
    const item = playing.item;
    return {
      playing: item === null ? null : { ...songOf(item), playing: playing.playing, progressMs: playing.progressMs, durationMs: item.durationMs },
      next: queue.next.slice(0, musicNextShown).map(songOf),
      problem: null,
    };
  } catch (error) {
    return { playing: null, next: [], problem: error instanceof SpotifyProblem ? error.message : "Spotify didn't answer" };
  }
}

export async function partyPage(party: Party, client: SpotifyClient | undefined, at: Date): Promise<PartyPage> {
  return { ...(await party.view(at)), music: await partyMusic(client) };
}

export function playlistName(at: Date): string {
  const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric" }).format(at);
  return `Party ${day}`;
}

export const partyRoutes: FastifyPluginAsync<{ party?: Party; spotify?: SpotifyClient; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  const refused = (reply: FastifyReply, error: unknown, step: string) => {
    if (error instanceof NoParty) return reply.code(409).send(noParty);
    if (error instanceof PartyFileBad) return reply.code(409).send(partyFileBad);
    if (error instanceof PartyFull) return reply.code(409).send(error.what === "games" ? gamesFull : gameListed);
    if (error instanceof SpotifyProblem) return reply.code(error.status).send({ error: error.message });
    app.log.warn({ party: { step } }, "the party couldn't be changed");
    return reply.code(500).send(notSaved);
  };
  const send = async (reply: FastifyReply, party: Party, status = 200) => reply.code(status).header("cache-control", "no-store").send(await party.view(now()));

  app.addHook("onRequest", async (_request, reply) => {
    if (options.party === undefined) return reply.code(404).send(partyOff);
  });

  app.addHook("preValidation", async (request) => {
    if ((request.method === "POST" || request.method === "DELETE") && (request.body === undefined || request.body === null)) request.body = {};
  });

  const use = () => options.party as Party;

  app.get<{ Querystring: { names?: string } }>("/", async (request, reply) => {
    const page = await partyPage(use(), options.spotify, now());
    return reply.header("cache-control", "no-store").send(request.query.names === "off" ? withoutNames(page) : page);
  });

  app.post("/start", { bodyLimit: 1024 }, async (request, reply) => {
    const body = request.body;
    if (!keysAre(body, ["guests"])) return reply.code(400).send(guestsShape);
    const guests = body.guests === undefined ? 0 : wholeIn(body.guests, 0, mostGuests);
    if (guests === null) return reply.code(400).send(guestsShape);
    await use().start(guests, now());
    return send(reply, use());
  });

  app.post("/end", { bodyLimit: 1024 }, async (_request, reply) => {
    const ended = await use().end(now());
    if (!ended) return reply.code(409).send(noParty);
    return send(reply, use());
  });

  app.post("/guests", { bodyLimit: 1024 }, async (request, reply) => {
    const body = request.body;
    const guests = keysAre(body, ["guests"], ["guests"]) ? wholeIn(body.guests, 0, mostGuests) : null;
    if (guests === null) return reply.code(400).send(guestsShape);
    try {
      use().guests(guests);
    } catch (error) {
      return refused(reply, error, "guests");
    }
    return send(reply, use());
  });

  app.post("/food", { bodyLimit: 1024 }, async (request, reply) => {
    const body = request.body;
    if (!keysAre(body, ["minutes"], ["minutes"])) return reply.code(400).send(foodShape);
    const minutes = body.minutes === null ? null : wholeIn(body.minutes, 1, mostFoodMinutes);
    if (body.minutes !== null && minutes === null) return reply.code(400).send(foodShape);
    try {
      use().food(minutes, now());
    } catch (error) {
      return refused(reply, error, "food");
    }
    return send(reply, use());
  });

  app.post("/games", { bodyLimit: 4096 }, async (request, reply) => {
    const body = request.body;
    if (!keysAre(body, ["name", "players", "rules"], ["name"])) return reply.code(400).send(gameShape);
    const name = readGameName(body.name);
    const players = body.players === undefined || body.players === null ? null : wholeIn(body.players, 1, 16);
    const rules = body.rules === undefined || body.rules === null ? null : readRules(body.rules);
    if (name === null || (body.players !== undefined && body.players !== null && players === null) || (body.rules !== undefined && body.rules !== null && rules === null)) return reply.code(400).send(gameShape);
    try {
      const game = await use().addGame({ name, players, rules }, now());
      app.log.info({ party: { step: "add game", id: game.id } }, "changed the party's games");
    } catch (error) {
      return refused(reply, error, "add game");
    }
    return send(reply, use(), 201);
  });

  app.delete<{ Params: { id: string } }>("/games/:id", async (request, reply) => {
    if (!idPattern.test(request.params.id)) return reply.code(404).send(noSuchGame);
    let gone: boolean;
    try {
      gone = await use().removeGame(request.params.id);
    } catch (error) {
      return refused(reply, error, "remove game");
    }
    if (!gone) return reply.code(404).send(noSuchGame);
    app.log.info({ party: { step: "remove game", id: request.params.id } }, "changed the party's games");
    return send(reply, use());
  });

  app.post("/playing", { bodyLimit: 1024 }, async (request, reply) => {
    const body = request.body;
    const by: PlayBy = isObject(body) && body.by === "jarvis" ? "jarvis" : "phone";
    if (!isObject(body) || (body.by !== undefined && body.by !== "phone" && body.by !== "jarvis")) return reply.code(400).send(playShape);
    const game = keysAre(body, ["game", "by"], ["game"]) && typeof body.game === "string" && idPattern.test(body.game) ? body.game : null;
    const name = game === null && keysAre(body, ["name", "by"], ["name"]) ? readGameName(body.name) : null;
    if (game === null && name === null) return reply.code(400).send(playShape);
    try {
      const play = await use().play(game === null ? { name: name as string } : { game }, by, now());
      if (play === null) return reply.code(404).send(noSuchGame);
    } catch (error) {
      return refused(reply, error, "play");
    }
    if (by === "jarvis") return reply.header("cache-control", "no-store").send(withoutNames(await use().view(now())));
    return send(reply, use());
  });

  app.delete("/playing", async (_request, reply) => {
    try {
      await use().stop(now());
    } catch (error) {
      return refused(reply, error, "stop");
    }
    return send(reply, use());
  });

  app.post("/bracket", { bodyLimit: 4096 }, async (request, reply) => {
    const body = request.body;
    if (!keysAre(body, ["players", "game"], ["players"]) || !Array.isArray(body.players) || body.players.length < 2 || body.players.length > mostPlayers) return reply.code(400).send(bracketShape);
    const players = body.players.map(readPlayer);
    const named = players.filter((player): player is string => player !== null);
    const game = body.game === undefined || body.game === null ? null : typeof body.game === "string" && idPattern.test(body.game) ? body.game : undefined;
    if (named.length !== players.length || game === undefined || named.some((player, i) => named.findIndex((other) => sameName(other, player)) !== i)) return reply.code(400).send(bracketShape);
    try {
      const drawn = await use().bracket(named, game);
      if (drawn === null) return reply.code(404).send(noSuchGame);
    } catch (error) {
      return refused(reply, error, "bracket");
    }
    return send(reply, use());
  });

  app.post("/bracket/winner", { bodyLimit: 1024 }, async (request, reply) => {
    const body = request.body;
    if (!keysAre(body, ["round", "match", "side"], ["round", "match", "side"])) return reply.code(400).send(winnerShape);
    const round = wholeIn(body.round, 1, 3);
    const match = wholeIn(body.match, 1, 4);
    const side = body.side === "a" || body.side === "b" ? body.side : body.side === null ? null : undefined;
    if (round === null || match === null || side === undefined) return reply.code(400).send(winnerShape);
    try {
      const done = use().winner(round, match, side);
      if (typeof done === "string") return reply.code(409).send({ error: done });
      app.log.info({ party: { step: "winner", round, match } }, "a match in the bracket was settled");
    } catch (error) {
      return refused(reply, error, "winner");
    }
    return send(reply, use());
  });

  app.delete("/bracket", async (_request, reply) => {
    try {
      use().clearBracket();
    } catch (error) {
      return refused(reply, error, "clear bracket");
    }
    return send(reply, use());
  });

  let skipping: Promise<void> | null = null;

  app.post("/skip", { bodyLimit: 1024 }, async (request, reply) => {
    const body = request.body;
    if (!keysAre(body, ["by"]) || (body.by !== undefined && body.by !== "phone" && body.by !== "jarvis")) return reply.code(400).send(skipShape);
    const party = use();
    if (!party.on()) return reply.code(409).send(noParty);
    const client = options.spotify;
    if (client === undefined) return reply.code(404).send(spotifyOff);
    try {
      const playing = await client.playing();
      party.heard(playing);
      const item = playing.item;
      if (item === null || !playing.playing) return reply.code(409).send(nothingPlaying);
      const vote = party.vote(item.uri);
      if (vote.skip) {
        skipping ??= client.next(undefined).then(() => party.skipped()).finally(() => {
          skipping = null;
        });
        await skipping;
      }
      app.log.info({ party: { step: "skip vote", by: body.by === "jarvis" ? "jarvis" : "phone", count: vote.count, needed: vote.needed, skipped: vote.skip ? 1 : 0 } }, "a vote to skip");
      return reply.header("cache-control", "no-store").send({ skipped: vote.skip, votes: { count: vote.skip ? 0 : vote.count, needed: vote.needed } });
    } catch (error) {
      return refused(reply, error, "skip");
    }
  });

  app.post("/playlist", { bodyLimit: 1024 }, async (request, reply) => {
    if (!keysAre(request.body, [])) return reply.code(400).send({ error: "Send {}" });
    const party = use();
    if (!party.on()) return reply.code(409).send(noParty);
    const client = options.spotify;
    if (client === undefined || client.createPlaylist === undefined) return reply.code(404).send(spotifyOff);
    const heard = [...new Set(party.songs().map((song) => song.uri))].slice(0, mostSongs);
    if (heard.length === 0) return reply.code(409).send(noSongs);
    const before = party.saved();
    const uris = before === null ? heard : heard.filter((uri) => !before.uris.includes(uri));
    if (before !== null && uris.length === 0) return reply.code(409).send({ error: `Tonight's songs are already saved in ${before.name}` });
    try {
      const made = before ?? { ...(await client.createPlaylist(playlistName(now()), "Songs from a party, kept by the hub")), uris: [] };
      if (before === null) party.keepSaved(made);
      const added = await client.addToPlaylist(made.id, uris, undefined);
      party.keepSaved({ ...made, uris: [...made.uris, ...uris] });
      app.log.info({ party: { step: "playlist", songs: added.added, made: before === null ? 1 : 0 } }, "the party's songs were saved as a playlist");
      return reply.code(before === null ? 201 : 200).header("cache-control", "no-store").send({ playlist: made.name, added: added.added });
    } catch (error) {
      return refused(reply, error, "playlist");
    }
  });
};
