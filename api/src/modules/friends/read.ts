import { askJson, isObject, SourceFailed, type Ask } from "../network/ask.js";
import { tidyText } from "../network/network.js";
import { steamPaths, steamRefused, steamUrl } from "../steam/read.js";
import { XboxAskFailed } from "../xbox/ask.js";
import { homeTitleId } from "../xbox/read.js";
import type { GameNow } from "../games/now.js";
import { friendsCaps, type FriendOnline, type Friends, type FriendsAccount, type FriendsOptions, type FriendsRead, type FriendState } from "./types.js";

export const friendsKeepMs = 5 * 60_000;
export const steamFriendsPauseMs = 10 * 60_000;
export const xboxFriendsPath = "/friends";
export const xboxReserve = 30;

export const friendsWhys = {
  steamPrivate: "Steam won't give your friends list while it's private, so Steam friends don't show",
  steamWaiting: "Steam asked the hub to wait, so it's waiting before asking about friends",
  oddSteam: "Steam's friends list wasn't what the hub expected",
  oddXbox: "OpenXBL's friends list wasn't what the hub expected",
  xboxSaving: "The hub is saving the rest of its hourly Xbox budget for your own games, so it didn't ask about friends",
  steamUnknown: "couldn't read Steam friends",
  xboxUnknown: "couldn't read Xbox friends",
} as const;

export const nobodyYet: FriendsRead = { at: null, accounts: [], online: [], more: 0 };

const steamIdPattern = /^7656119\d{10}$/;
const steamStates: Record<number, FriendState> = { 1: "online", 2: "busy", 3: "away", 4: "away", 5: "online", 6: "online" };
const stateOrder: Record<FriendState, number> = { online: 0, busy: 1, away: 2 };

function nameOf(value: unknown, most: number): string {
  return typeof value === "string" ? tidyText(value.slice(0, most * 4), most) : "";
}

function sameName(a: string, b: string): boolean {
  return a !== "" && a.toLowerCase() === b.toLowerCase();
}

export function friendsRefused(status: number): string {
  return status === 401 ? friendsWhys.steamPrivate : steamRefused(status);
}

export function steamFriendIds(body: unknown): string[] {
  if (!isObject(body) || !isObject(body.friendslist) || !Array.isArray(body.friendslist.friends)) throw new SourceFailed(friendsWhys.oddSteam);
  const ids = new Set<string>();
  for (const one of body.friendslist.friends.slice(0, 5000)) if (isObject(one) && typeof one.steamid === "string" && steamIdPattern.test(one.steamid)) ids.add(one.steamid);
  return [...ids];
}

export function steamOnline(body: unknown, mine: GameNow | null): FriendOnline[] {
  if (!isObject(body) || !isObject(body.response) || !Array.isArray(body.response.players)) throw new SourceFailed(friendsWhys.oddSteam);
  return body.response.players.slice(0, friendsCaps.steamChecked).flatMap((player): FriendOnline[] => {
    if (!isObject(player) || typeof player.personastate !== "number") return [];
    const state = steamStates[player.personastate];
    const name = nameOf(player.personaname, friendsCaps.name);
    if (state === undefined || name === "") return [];
    const gameId = typeof player.gameid === "string" && /^\d{1,20}$/.test(player.gameid) ? player.gameid : null;
    const gameName = nameOf(player.gameextrainfo, friendsCaps.game);
    const game = gameName !== "" ? gameName : gameId !== null ? "A Steam game" : null;
    const sameGame = mine !== null && ((mine.platform === "steam" && gameId !== null && gameId === mine.id) || (game !== null && sameName(gameName, mine.name)));
    return [{ platform: "steam", name, state, game, sameGame }];
  });
}

export function xboxOnline(body: unknown, mine: GameNow | null): { online: FriendOnline[]; friends: number } {
  if (!isObject(body) || !Array.isArray(body.people)) throw new XboxAskFailed(friendsWhys.oddXbox);
  const people = body.people.slice(0, friendsCaps.xboxPeople);
  const online = people.flatMap((person): FriendOnline[] => {
    if (!isObject(person) || typeof person.presenceState !== "string") return [];
    const word = person.presenceState.toLowerCase();
    const state: FriendState | null = word === "online" ? "online" : word === "away" ? "away" : null;
    const name = nameOf(person.gamertag, friendsCaps.name) || nameOf(person.modernGamertag, friendsCaps.name) || nameOf(person.displayName, friendsCaps.name);
    if (state === null || name === "") return [];
    const details = Array.isArray(person.presenceDetails) ? person.presenceDetails.slice(0, 10) : [];
    const detail = details.find((one) => isObject(one) && one.IsGame === true && typeof one.TitleId === "string" && one.TitleId !== homeTitleId && (one.State === undefined || (typeof one.State === "string" && one.State.toLowerCase() === "active")));
    const titleId = isObject(detail) && typeof detail.TitleId === "string" && /^\d{1,20}$/.test(detail.TitleId) ? detail.TitleId : null;
    const gameName = isObject(detail) ? nameOf(detail.PresenceText, friendsCaps.game) : "";
    const game = gameName !== "" ? gameName : titleId !== null ? "An Xbox game" : null;
    const sameGame = mine !== null && ((mine.platform === "xbox" && titleId !== null && titleId === mine.id) || (game !== null && sameName(gameName, mine.name)));
    return [{ platform: "xbox", name, state, game, sameGame }];
  });
  return { online, friends: people.length };
}

export function friendsOrder(list: FriendOnline[]): FriendOnline[] {
  return [...list].sort((a, b) => Number(b.sameGame) - Number(a.sameGame) || Number(b.game !== null) - Number(a.game !== null) || stateOrder[a.state] - stateOrder[b.state] || a.name.localeCompare(b.name) || a.platform.localeCompare(b.platform));
}

export function createFriends(options: FriendsOptions): Friends {
  const now = options.now ?? (() => Date.now());
  const keepMs = options.keepMs ?? friendsKeepMs;
  const ask: Ask = { fetcher: options.fetcher };
  let current: FriendsRead = nobodyYet;
  let triedAt: number | null = null;
  let steamPausedUntil: number | null = null;
  let inFlight: Promise<FriendsRead> | null = null;

  const mine = (): GameNow | null => {
    try {
      return options.mine?.() ?? null;
    } catch {
      return null;
    }
  };

  const readSteam = async (round: { steam: number }, playing: GameNow | null): Promise<{ account: FriendsAccount; online: FriendOnline[] }> => {
    const failed = (why: string) => ({ account: { platform: "steam" as const, state: "failed" as const, why, online: 0, friends: 0, checked: 0 }, online: [] });
    const settings = options.steam;
    if (settings === undefined) return failed(friendsWhys.steamUnknown);
    if (steamPausedUntil !== null && now() < steamPausedUntil) return failed(friendsWhys.steamWaiting);
    const get = async (path: string, query: Record<string, string>) => {
      round.steam++;
      return askJson(steamUrl(settings, path, query), { method: "GET", headers: { accept: "application/json" } }, "Steam", friendsRefused, ask);
    };
    try {
      const ids = steamFriendIds(await get(steamPaths.friends, { steamid: settings.id, relationship: "friend" }));
      const checked = ids.slice(0, friendsCaps.steamChecked);
      const online = checked.length === 0 ? [] : steamOnline(await get(steamPaths.summary, { steamids: checked.join(",") }), playing);
      return { account: { platform: "steam", state: "ok", why: null, online: online.length, friends: ids.length, checked: checked.length }, online };
    } catch (error) {
      if (error instanceof SourceFailed && error.status === 429) steamPausedUntil = now() + steamFriendsPauseMs;
      return failed(error instanceof SourceFailed ? error.message : friendsWhys.steamUnknown);
    }
  };

  const readXbox = async (round: { xbox: number }, playing: GameNow | null): Promise<{ account: FriendsAccount; online: FriendOnline[] }> => {
    const failed = (why: string) => ({ account: { platform: "xbox" as const, state: "failed" as const, why, online: 0, friends: 0, checked: 0 }, online: [] });
    const xbox = options.xbox;
    if (xbox === undefined) return failed(friendsWhys.xboxUnknown);
    if (xbox.budget.left() <= xboxReserve) return failed(friendsWhys.xboxSaving);
    try {
      round.xbox++;
      const read = xboxOnline(await xbox.get(xboxFriendsPath), playing);
      return { account: { platform: "xbox", state: "ok", why: null, online: read.online.length, friends: read.friends, checked: read.friends }, online: read.online };
    } catch (error) {
      return failed(error instanceof XboxAskFailed ? error.message : friendsWhys.xboxUnknown);
    }
  };

  const readOnce = async (): Promise<FriendsRead> => {
    const started = now();
    triedAt = started;
    const round = { steam: 0, xbox: 0 };
    const playing = mine();
    const parts = await Promise.all([options.steam === undefined ? null : readSteam(round, playing), options.xbox === undefined ? null : readXbox(round, playing)]);
    const got = parts.filter((part): part is { account: FriendsAccount; online: FriendOnline[] } => part !== null);
    const all = friendsOrder(got.flatMap((part) => part.online));
    current = { at: new Date(now()).toISOString(), accounts: got.map((part) => part.account), online: all.slice(0, friendsCaps.online), more: Math.max(0, all.length - friendsCaps.online) };
    try {
      options.log?.({ steamCalls: round.steam, xboxCalls: round.xbox, steamOnline: got.find((part) => part.account.platform === "steam")?.account.online ?? 0, xboxOnline: got.find((part) => part.account.platform === "xbox")?.account.online ?? 0, failed: got.filter((part) => part.account.state === "failed").length, ms: Math.max(0, now() - started) });
    } catch {
      return current;
    }
    return current;
  };

  const fresh = (): Promise<FriendsRead> => {
    if (inFlight !== null) return inFlight;
    if (triedAt !== null && now() >= triedAt && now() - triedAt < keepMs) return Promise.resolve(current);
    inFlight = readOnce().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };

  return {
    read: () => current,
    fresh,
  };
}
