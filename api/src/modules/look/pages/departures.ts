import { sinceWords } from "../../forecast/ahead.js";
import { minutesUntil } from "../../rtt/clock.js";
import type { StationBoard, StationBoards, StationDeparture } from "../../stations/board.js";
import type { OwnStations, StationFavourite, StationFavouritesView } from "../../stations/favourites.js";
import { clockMinutes, clockText, londonNow } from "../../trains/alerts.js";
import { bodyOf, clockOf, cut, emptyBody, failedBody, pageOf, within } from "../parts.js";
import { filled, said, stationAsks } from "../asks.js";
import type { LookBody, LookReader, LookTab, LookTone } from "../types.js";
import { anyStationTab, stationTabs } from "../../wall/tabs.js";

export type LastSearch = (ask: { from: string; to: string; day: string; by: string; after: null; change: null; via: null }) => Promise<{ options: readonly { departs: string; departsMs: number }[] }>;
export type LastTrain = (from: string, to: string, now: Date) => Promise<string | null>;
export type DeparturesParts = {
  boards?: StationBoards;
  favourites?: () => Promise<StationFavouritesView>;
  own?: OwnStations;
  search?: LastSearch;
  asks?: (at: Date) => boolean | null;
};
export type BoardLine = { time: string; to: string; plat: string | null; state: string; tone: LookTone; bus?: true };
export type HomeTrains = { to: string; trains: StationDeparture[] | null; last: string | null };

export const favouriteTabs = stationTabs;
export const anyTab = anyStationTab;
export const linesShown = 7;
export const soonMinutes = 60;
export const drawnNameMost = 32;
export const unnamed = "The one you asked for";
const farBehind = 180;
const partWaitMs = 6_000;
const lastWaitMs = 1_500;

export function minutesAhead(time: string, now: number): number {
  const at = clockMinutes(time) ?? 0;
  const ahead = (at - now + 1440) % 1440;
  return ahead > 1440 - farBehind ? ahead - 1440 : ahead;
}

export function lateMinutes(one: Pick<StationDeparture, "due" | "expected" | "cancelled">): number | null {
  if (one.cancelled) return null;
  if (/^on time$/i.test(one.expected)) return 0;
  return /^\d{2}:\d{2}$/.test(one.expected) ? Math.max(0, minutesAhead(one.expected, clockMinutes(one.due) ?? 0)) : null;
}

const delayed = (one: Pick<StationDeparture, "expected">) => /^delayed$/i.test(one.expected);

export function stateOf(one: StationDeparture): { words: string; tone: LookTone } {
  if (one.cancelled) return { words: "Cancelled", tone: "bad" };
  const late = lateMinutes(one);
  if (late === null) return delayed(one) ? { words: "Delayed", tone: "next" } : { words: "No live time", tone: "soft" };
  return late === 0 ? { words: "On time", tone: "watch" } : { words: `${late} min late`, tone: "next" };
}

const smallNumbers = ["none", "one", "two", "three", "four", "five", "six", "seven"];

function capital(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function lineOf(one: StationDeparture): BoardLine {
  const state = stateOf(one);
  return { time: one.due, to: cut(one.destination ?? "See the station’s board", drawnNameMost), plat: one.platform, state: state.words, tone: state.tone, ...(one.bus === true ? { bus: true as const } : {}) };
}

export function everyDeparture(board: Pick<StationBoard, "departures" | "busDepartures">): StationDeparture[] {
  if (board.busDepartures === undefined) return board.departures;
  const gap = (a: StationDeparture, b: StationDeparture) => ((clockMinutes(a.due) ?? 0) - (clockMinutes(b.due) ?? 0) + 2160) % 1440 - 720;
  return [...board.departures, ...board.busDepartures].sort(gap);
}

export function stillToGo(one: StationDeparture, until: (clock: string) => number | null): boolean {
  const left = until(/^\d{2}:\d{2}$/.test(one.expected) ? one.expected : one.due) ?? -1;
  return left >= 0 || (delayed(one) && !one.cancelled && left >= -farBehind);
}

export function hourWords(departures: readonly StationDeparture[], now: number, until: (clock: string) => number = (clock) => minutesAhead(clock, now)): string {
  const ahead = departures.map((one) => until(one.due));
  const soon = departures.filter((one, i) => !one.cancelled && ahead[i] <= soonMinutes).length;
  const most = Math.max(...ahead);
  return most < soonMinutes ? `at least ${soon}` : String(soon);
}

export function howItRuns(shown: readonly StationDeparture[]): { big: string; sub: string; tone: LookTone } {
  const cancelled = shown.filter((one) => one.cancelled).length;
  const unknown = shown.filter((one) => !one.cancelled && lateMinutes(one) === null && !delayed(one)).length;
  const late = shown.filter((one) => !one.cancelled && lateMinutes(one) !== 0).length - unknown;
  const lateWords = late === 0 ? "none" : late === 1 ? "one" : (smallNumbers[late] ?? String(late));
  const all = shown.length - cancelled;
  if (all === 0) return { big: cancelled === 1 ? "It’s cancelled" : "All cancelled", sub: cancelled === 1 ? "It’s the only one on the board." : `None of the next ${smallNumbers[cancelled] ?? cancelled} are running.`, tone: "bad" };
  if (cancelled > 0) return { big: `${cancelled} cancelled`, sub: late === 0 ? (unknown > 0 ? "None of the rest are late yet." : "The rest are on time.") : `${capital(lateWords)} more ${late === 1 ? "is" : "are"} late.`, tone: "bad" };
  if (all === 1 && late === 1) return { big: "Running late", sub: "The next one’s late.", tone: "next" };
  if (late * 2 > all) return { big: "Running late", sub: `${late === all && all > 1 ? "All" : capital(lateWords)} of the next ${smallNumbers[all] ?? all} ${late === 1 ? "is" : "are"} late.`, tone: "next" };
  if (late > 0) return { big: "Running well", sub: `${late === 1 ? "One’s" : `${capital(lateWords)} are`} late, nothing’s cancelled.`, tone: "civic" };
  if (unknown > 0) return unknown === all ? { big: "No live times", sub: "National Rail hasn’t said how they’re running yet.", tone: "soft" } : { big: "Running well", sub: `${unknown === 1 ? "One has" : `${capital(smallNumbers[unknown] ?? String(unknown))} have`} no live time yet, the rest are on time.`, tone: "civic" };
  return { big: "Running well", sub: all === 1 ? "The next one’s on time." : `The next ${smallNumbers[all] ?? all} are all on time.`, tone: "civic" };
}

export function platformWords(one: StationDeparture): string {
  const state = stateOf(one);
  return `${one.bus === true ? "Replacement bus" : one.platform === null ? "No platform yet" : `Platform ${one.platform}`}, ${state.words.toLowerCase()}`;
}

export function busesToo(running: ReturnType<typeof howItRuns>, shown: readonly StationDeparture[]): ReturnType<typeof howItRuns> {
  const buses = shown.filter((one) => one.bus === true).length;
  if (buses === 0) return running;
  if (buses === shown.length) return { ...running, big: "Buses, no trains", sub: `${buses === 1 ? "It’s a replacement bus." : "They’re replacement buses."} ${running.sub}` };
  return { ...running, sub: `${running.sub} ${buses === 1 ? "One’s a replacement bus." : `${capital(smallNumbers[buses] ?? String(buses))} are replacement buses.`}` };
}

export function boardBody(kick: string, board: StationBoard, now: Date, home: HomeTrains | null): LookBody {
  const minutes = londonNow(now).minutes;
  const until = (clock: string) => minutesUntil(now, clock) ?? -1;
  const coming = everyDeparture(board).filter((one) => stillToGo(one, until));
  const shown = coming.slice(0, linesShown);
  const buses = board.buses === 0 ? null : `${board.buses} replacement ${board.buses === 1 ? "bus" : "buses"}`;
  if (shown.length === 0) return emptyBody({ kick, big: "No trains", sub: `None in the next two hours.${buses === null ? "" : ` There ${board.buses === 1 ? "is" : "are"} ${buses}, though.`}`, rows: [["Last one home", home?.last]], draw: { kind: "board", lines: [], lit: -1 } });
  const running = busesToo(howItRuns(shown), shown);
  const theirs = (home?.trains ?? []).filter((one) => stillToGo(one, until));
  const mine = theirs.filter((one) => !one.cancelled);
  const [first, second] = mine;
  const lit = first === undefined ? -1 : shown.findIndex((one) => one.due === first.due && one.bus === first.bus && (one.destination === first.destination || first.destination === null) && !one.cancelled);
  const cancelled = shown.filter((one) => one.cancelled).length;
  const draw = { kind: "board", lines: shown.map(lineOf), lit };
  const rows: [string, string | null | undefined][] = [
    ["On time now", `${shown.filter((one) => lateMinutes(one) === 0).length} of ${shown.length}`],
    ["Cancelled", cancelled === 0 ? "none" : String(cancelled)],
    home?.last ? ["Last one home", home.last] : ["In the next hour", hourWords(coming, minutes, until)],
  ];
  if (home === null || first === undefined) {
    const none = home === null || home.to !== "home" || home.trains === null ? "" : theirs.length === 0 ? " No train home on the board." : theirs.length === 1 ? ` The ${theirs[0].due} home’s cancelled.` : " Every train home’s cancelled.";
    return bodyOf({ kick, big: running.big, sub: `${running.sub}${none}`, tone: running.tone, rows, draw });
  }
  const tone = stateOf(first).tone;
  return bodyOf({ kick, big: home.to === "home" ? `${first.due} home` : `${first.due} to ${home.to}`, sub: `${platformWords(first)}.${second === undefined ? "" : ` Then the ${second.due}${second.bus === true ? ", a bus" : ""}.`}`, tone, rows, draw });
}

export function unreadBody(kick: string, why: "busy" | "failed", worked: number | null, back: number | null, now: Date): LookBody {
  if (why === "failed") return { ...failedBody("National Rail"), ...(worked === null ? {} : { sub: `It last worked at ${sinceWords(new Date(worked).toISOString(), now)}. I’ll keep trying.` }), kick: kick === unnamed ? "No answer" : cut(`No answer for ${kick}`, 34) };
  return bodyOf({ state: "failed", tone: "stone", kick, big: back === null ? "Back soon" : `Back at ${clockOf(back)}`, sub: "I’ve asked for as many boards as I’m allowed this hour." });
}

export function askedWords(at: number | null, now: Date): string {
  if (at === null) return "One of yours";
  const { minutes } = londonNow(new Date(at));
  if (now.getTime() - at < 3 * 3_600_000) return `You asked at ${clockText(minutes)}`;
  return `You asked this ${minutes < 720 ? "morning" : minutes < 1080 ? "afternoon" : "evening"}`;
}

export function anyBody(recent: ReturnType<StationBoards["recent"]>, favourites: StationFavouritesView | null, now: Date, guest: boolean, hears: boolean | null = null): LookBody {
  const list = guest ? [] : recent.map((one) => ({ name: cut(one.name, drawnNameMost), said: askedWords(one.at, now), next: one.next === null ? null : `Next: ${one.next}` }));
  const example = list[0]?.name ?? null;
  const says = (line: (typeof stationAsks)["from" | "show"], station: string | null) => {
    const words = hears === false ? null : filled(line.says, { light: null, tv: null, app: null, station });
    return words === null ? null : said(words);
  };
  return bodyOf({
    kick: "Any station",
    big: hears === false ? "On your phone" : "Say its name",
    sub: hears === false ? "Travel, then Boards. Under a station’s board, press Show it on the wall." : guest ? "Its board comes up here." : "Or type it on your phone.",
    tone: "jarvis",
    rows: guest
      ? []
      : [
          ["Try", example === null ? null : says(stationAsks.from, cut(example, 16))],
          ["Favourites", favourites === null ? null : favourites.chosen ? `${favourites.list.length} of ${favourites.most}` : "none picked yet"],
          ["To keep one", "star on your phone"],
        ],
    draw: { kind: "ask", quote: says(stationAsks.show, example ?? "…"), list },
  });
}

export function lastTrainFrom(search: LastSearch | undefined): LastTrain | undefined {
  if (search === undefined) return undefined;
  const kept = new Map<string, { day: string; until: number; answer: Promise<string | null> }>();
  return (from, to, now) => {
    const day = londonNow(new Date(now.getTime() - 3 * 3_600_000)).day;
    const key = `${from} ${to}`;
    const had = kept.get(key);
    if (had !== undefined && had.day === day && now.getTime() < had.until) return had.answer;
    const next = new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    const latest = async (on: string, by: string) => {
      const { options } = await search({ from, to, day: on, by, after: null, change: null, via: null });
      return options.reduce<{ departs: string; departsMs: number } | null>((best, one) => (best === null || one.departsMs > best.departsMs ? one : best), null)?.departs ?? null;
    };
    const one = { day, until: Infinity, answer: Promise.resolve<string | null>(null) };
    one.answer = latest(next, "01:30")
      .then((found) => found ?? latest(day, "23:59"))
      .catch(() => null)
      .then((found) => {
        if (found === null) one.until = now.getTime() + 30 * 60_000;
        return found;
      });
    kept.set(key, one);
    return one.answer;
  };
}

export function departuresLook(parts: DeparturesParts): LookReader | undefined {
  const { boards, own } = parts;
  if (boards === undefined) return undefined;
  const lastTrain = lastTrainFrom(parts.search);
  const home = own !== undefined && own.from !== "" ? own.from : null;

  const homeTrains = async (crs: string, now: Date): Promise<HomeTrains | null> => {
    if (home === null || own === undefined) return null;
    const out = crs === home;
    const to = out ? (own.change ?? own.to) : home;
    if (to === "" || to === crs) return null;
    const [read, last] = await Promise.all([boards.towards(crs, to), out || (crs !== own.to && crs !== own.change) ? null : within(lastTrain?.(crs, home, now), lastWaitMs)]);
    if (!("board" in read)) return last === null ? null : { to: out ? "" : "home", trains: null, last };
    return { to: out ? (boards.nameOf(to) ?? "work") : "home", trains: everyDeparture(read.board), last };
  };

  const stationBody = async (kick: string, crs: string, now: Date, guest: boolean): Promise<LookBody> => {
    const [read, mine] = await Promise.all([within(boards.whole(crs), partWaitMs), guest ? null : within(homeTrains(crs, now), partWaitMs)]);
    if (read === null || !("board" in read)) return unreadBody(kick, read?.why ?? "failed", boards.worked(crs), boards.back(), now);
    return boardBody(kick, read.board, now, mine);
  };

  const nameTheirs = async (list: readonly StationFavourite[]): Promise<StationFavourite[]> =>
    Promise.all(list.map(async (one) => {
      if (one.name !== one.crs) return one;
      await within(boards.read(one.crs), 3_000);
      return { crs: one.crs, name: boards.nameOf(one.crs) ?? one.crs };
    }));

  return async (ask) => {
    const chosen = ask.guest ? null : await within(parts.favourites?.(), 3_000);
    const favourites = await nameTheirs(chosen?.list.slice(0, favouriteTabs.length) ?? []);
    const asked = boards.shown(true);
    const ids: string[] = [...favouriteTabs.slice(0, favourites.length), anyTab];
    const first = asked !== null && !favourites.some((one) => one.crs === asked) ? anyTab : asked === null ? ids[0] : ids[favourites.findIndex((one) => one.crs === asked)];
    const up = ask.tab !== null && ids.includes(ask.tab) ? ask.tab : first;
    const tabs = await Promise.all([
      ...favourites.map(async (one, i): Promise<LookTab> => ({ id: ids[i], name: cut(one.name, 18), body: up === ids[i] ? await stationBody(one.name, one.crs, ask.now, false) : null })),
      (async (): Promise<LookTab> => {
        const shown = asked !== null && (ask.guest || !favourites.some((one) => one.crs === asked)) ? asked : null;
        if (shown === null) return { id: anyTab, name: "Another station", body: anyBody(boards.recent(), chosen, ask.now, ask.guest, parts.asks?.(ask.now) ?? null) };
        return { id: anyTab, name: "Another station", body: up === anyTab ? await stationBody(boards.nameOf(shown) ?? unnamed, shown, ask.now, ask.guest) : null };
      })(),
    ]);
    return pageOf({ id: "departures", title: "Departures", under: ask.guest ? "Any station" : "Your favourites, or any station", now: ask.now, opens: first, guest: ask.guest, tabs });
  };
}
