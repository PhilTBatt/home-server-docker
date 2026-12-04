import { londonClockOf, londonDayOf, minutesOfClock } from "../rtt/clock.js";
import type { RttLineUpService } from "../rtt/shapes-from-spec.js";
import { ExplorerError, matchStations, mostChoices, type TrainExplorer } from "../trainexplorer/explorer.js";
import { calls, isCode, lookWindow, pickTrain, type RunAsk } from "../trainexplorer/run.js";
import { shareLink, shareText, shareTitle, shareUnverified, type ShareView } from "./link.js";
import { stationAt, type BoardWay, type ShareTaps } from "./taps.js";

export const shareSources = ["asked", "on-board", "shown"] as const;
export type ShareSource = (typeof shareSources)[number];
export const guessBeforeMs = 2 * 60_000;
export const guessAheadMs = 60 * 60_000;
export const mostKept = 50;

export type SharedTrain = { departs: string; from: string; fromCode: string; to: string; day: string; headcode: string | null };
export type ShareReply = { link: string; source: ShareSource; guessed: boolean; onBoardMissed: boolean; view: ShareView; standIn: boolean; title: string; text: string; train: SharedTrain; unverified: readonly { what: string; why: string }[]; credit: string };
export type ShareFacts = Record<string, number | string | boolean>;
export type TrainShare = { link(ask: RunAsk | null, guest: boolean): Promise<ShareReply> };
export type ShareOptions = { view: ShareView; taps?: ShareTaps; ways?: readonly BoardWay[]; now?: () => number; log?: (facts: ShareFacts) => void };

type Found = { identity: string; date: string; train: SharedTrain };

export class ShareError extends Error {
  constructor(readonly problem: "nothing" | "bad-link", message: string) {
    super(message);
  }
}

export const nothingToShare = "There's no train to share yet: tap On my way on the phone, or look a train up with the train explorer and put it on the wall";

function leaving(one: RttLineUpService): boolean {
  return one.train.passenger !== false && calls(one.here) && typeof one.here.departure?.booked === "number";
}

export function firstAfter(services: readonly RttLineUpService[], afterMs: number): RttLineUpService | null {
  return [...services].filter((one) => leaving(one) && (one.here.departure?.booked ?? 0) >= afterMs - guessBeforeMs).sort((a, b) => (a.here.departure?.booked ?? 0) - (b.here.departure?.booked ?? 0))[0] ?? null;
}

export function createTrainShare(explorer: TrainExplorer, options: ShareOptions): TrainShare {
  const now = options.now ?? Date.now;
  const client = explorer.client;
  const kept = new Map<string, Found>();

  const stationOf = async (text: string): Promise<string> => {
    if (isCode(text)) return text.toUpperCase();
    const found = matchStations(await client.stops(), text);
    if (found.length === 0) throw new ExplorerError("station-unknown", "Realtime Trains has no station by that name");
    if (found.length > 1) throw new ExplorerError("station-ambiguous", "More than one station has that name: say which", found.slice(0, mostChoices).map((one) => one.name));
    return found[0].code;
  };

  const foundOf = (picked: RttLineUpService, code: string, placeName: string | null, day: string): Found => ({
    identity: picked.train.identity,
    date: picked.train.date,
    train: { departs: londonClockOf(picked.here.departure?.booked ?? 0), from: placeName ?? code, fromCode: code, to: picked.destination.map((place) => place.name).join(" and ") || "unknown", day, headcode: picked.train.headcode },
  });

  const remember = (key: string, found: Found): Found => {
    if (kept.size >= mostKept) kept.clear();
    kept.set(key, found);
    return found;
  };

  const timed = async (from: string, day: string, at: string): Promise<Found> => {
    const code = await stationOf(from);
    const key = `${code}|${day}|${at}`;
    const known = kept.get(key);
    if (known !== undefined) return known;
    const window = lookWindow(day, at);
    const lineUp = await client.lineUp(code, window.from, window.to);
    const picked = pickTrain(lineUp.services, day, at);
    if (picked.found === null) throw new ExplorerError("no-train", `No train leaves there at ${at}`, [], picked.nearest);
    return remember(key, foundOf(picked.found, code, lineUp.place?.name ?? null, day));
  };

  const guessed = async (code: string, tapMs: number): Promise<Found> => {
    const key = `${code}|tap|${tapMs}`;
    const known = kept.get(key);
    if (known !== undefined) return known;
    const lineUp = await client.lineUp(code, tapMs - guessBeforeMs, tapMs + guessAheadMs);
    const picked = firstAfter(lineUp.services, tapMs);
    if (picked === null) throw new ExplorerError("no-train", "No train leaves there in the hour after On my way was tapped");
    return remember(key, foundOf(picked, code, lineUp.place?.name ?? null, londonDayOf(tapMs)));
  };

  const onBoard = async (at: number): Promise<{ found: Found; guessed: boolean } | null> => {
    const tap = options.taps?.last(at) ?? null;
    if (tap === null) return null;
    const station = stationAt(options.ways ?? [], minutesOfClock(londonClockOf(tap.at)) ?? -1);
    if (station === null) return null;
    if (tap.leaves !== null) return { found: await timed(station, londonDayOf(tap.at), tap.leaves), guessed: false };
    return { found: await guessed(station, tap.at), guessed: true };
  };

  return {
    async link(ask, guest) {
      const started = now();
      let source: ShareSource = "asked";
      let found: Found | null = null;
      let guess = false;
      let missed: ExplorerError | null = null;
      try {
        if (ask !== null) found = await timed(ask.from, ask.day, ask.at);
        if (found === null && !guest) {
          try {
            const boarded = await onBoard(started);
            if (boarded !== null) {
              source = "on-board";
              found = boarded.found;
              guess = boarded.guessed;
            }
          } catch (error) {
            if (!(error instanceof ExplorerError)) throw error;
            missed = error;
          }
        }
        if (found === null) {
          const shown = explorer.shown();
          if (shown !== null) {
            source = "shown";
            found = await timed(shown.from, shown.day, shown.at);
          }
        }
      } catch (error) {
        options.log?.({ asked: "share", outcome: error instanceof ExplorerError ? error.problem : "failed", source, ms: now() - started, standIn: client.standIn });
        throw error;
      }
      if (found === null) {
        options.log?.({ asked: "share", outcome: "nothing", missed: missed !== null, ms: now() - started, standIn: client.standIn });
        throw missed ?? new ShareError("nothing", nothingToShare);
      }
      const link = shareLink({ identity: found.identity, date: found.date, view: options.view, standIn: client.standIn, today: londonDayOf(now()) });
      if (link === null) {
        options.log?.({ asked: "share", outcome: "bad link", source, ms: now() - started, standIn: client.standIn });
        throw new ShareError("bad-link", "Realtime Trains named that train in a way the hub won't build a link from");
      }
      options.log?.({ asked: "share", outcome: "ok", source, guessed: guess, missed: missed !== null, view: options.view, ms: now() - started, standIn: client.standIn });
      return { link, source, guessed: guess, onBoardMissed: missed !== null, view: options.view, standIn: client.standIn, title: shareTitle, text: shareText, train: found.train, unverified: shareUnverified, credit: client.credit };
    },
  };
}
