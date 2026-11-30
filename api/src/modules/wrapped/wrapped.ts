import type { GithubRead } from "../github/types.js";
import { commitsYear, monthNames, yearStart, type CommitsYear, type PlacesYear, type PlayYear } from "./year.js";

export const waitingSources = ["trains", "songs", "chats"] as const;
export type WaitingSource = (typeof waitingSources)[number];
export type WrappedPlay = ({ state: "ok" } & PlayYear) | { state: "off" | "failed" };
export type WrappedPlaces = ({ state: "ok" } & PlacesYear) | { state: "off" | "failed" | "not shared" };
export type WrappedCommits = ({ state: "ok" } & CommitsYear) | { state: "off" | "not ready" };
export type WrappedView = { at: string; year: number; over: boolean; months: string[]; play: WrappedPlay; places: WrappedPlaces; commits: WrappedCommits; waiting: WaitingSource[] };
export type WrappedSources = {
  playTime?: { load(): Promise<void>; year(year: number): PlayYear };
  location?: { year(year: number): Promise<PlacesYear> };
  github?: { read(): GithubRead };
};
export type Wrapped = { view(year: number, withPlaces: boolean): Promise<WrappedView> };

export function createWrapped(sources: WrappedSources, now: () => number = Date.now): Wrapped {
  const play = async (year: number): Promise<WrappedPlay> => {
    if (sources.playTime === undefined) return { state: "off" };
    try {
      await sources.playTime.load();
      return { state: "ok", ...sources.playTime.year(year) };
    } catch {
      return { state: "failed" };
    }
  };
  const places = async (year: number, withPlaces: boolean): Promise<WrappedPlaces> => {
    if (sources.location === undefined) return { state: "off" };
    if (!withPlaces) return { state: "not shared" };
    try {
      return { state: "ok", ...(await sources.location.year(year)) };
    } catch {
      return { state: "failed" };
    }
  };
  const commits = (year: number): WrappedCommits => {
    if (sources.github === undefined) return { state: "off" };
    const read = sources.github.read().year;
    return read === null ? { state: "not ready" } : { state: "ok", ...commitsYear(read, year) };
  };
  return {
    async view(year, withPlaces) {
      const at = now();
      const [played, been] = await Promise.all([play(year), places(year, withPlaces)]);
      return { at: new Date(at).toISOString(), year, over: at >= yearStart(year + 1), months: monthNames(year), play: played, places: been, commits: commits(year), waiting: [...waitingSources] };
    },
  };
}
