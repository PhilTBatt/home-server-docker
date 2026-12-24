import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export const standUser = "0123456789abcdef0123456789abcdef";
export const standToken = "abcdef0123456789abcdef0123456789";
export const filmId = "aaaaaaaabbbbccccddddeeeeeeeeeeee";
export const seriesId = "9999999988887777666655555555555f";
export const episodeId = "1111111122223333444455555555555a";
export const episodeTwoId = "1111111122223333444455555555555b";
export const viewId = "cccccccccccccccccccccccccccccccc";
export const projectorSession = "5e55105e55105e55105e55105e551050";
export const phoneSession = "0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b";

export type Asked = { method: string; path: string; query: URLSearchParams; authorization: string | undefined; range: string | undefined };
export type Handler = (request: IncomingMessage, response: ServerResponse, url: URL) => boolean | void;

export function json(response: ServerResponse, body: unknown, status = 200) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

export const film = { Name: "The Glass Orchard", Id: filmId, Type: "Movie", ProductionYear: 2024, RunTimeTicks: 72_000_000_000, ImageTags: { Primary: "t1" }, UserData: { PlaybackPositionTicks: 36_000_000_000, Played: false }, Overview: "A made-up film about an orchard.", Genres: ["Fantasy", "Drama"], MediaType: "Video", Container: "mkv" };
export const series = { Name: "Lanterns of the Ninth Sea", Id: seriesId, Type: "Series", ProductionYear: 2023, ImageTags: { Primary: "t2" }, UserData: { Played: false }, Overview: "A made-up series.", Genres: ["Anime"] };
export const episode = { Name: "The Far Lamp", Id: episodeId, Type: "Episode", SeriesName: "Lanterns of the Ninth Sea", SeriesId: seriesId, SeriesPrimaryImageTag: "t2", ParentIndexNumber: 2, IndexNumber: 6, RunTimeTicks: 14_400_000_000, UserData: { PlaybackPositionTicks: 3_600_000_000, Played: false, LastPlayedDate: "2026-11-29T21:10:00.0000000Z" }, MediaType: "Video", Container: "mp4" };
export const episodeTwo = { Name: "Harbour Light", Id: episodeTwoId, Type: "Episode", SeriesName: "Lanterns of the Ninth Sea", SeriesId: seriesId, SeriesPrimaryImageTag: "t2", ParentIndexNumber: 1, IndexNumber: 1, RunTimeTicks: 14_400_000_000, UserData: { Played: true } };

export function sessions(playing: string | null = null) {
  return [
    { Id: projectorSession, DeviceName: "Projector", Client: "Jellyfin Android TV", SupportsRemoteControl: true, PlayableMediaTypes: ["Audio", "Video"], ...(playing === null ? {} : { NowPlayingItem: { Id: playing, Name: "Playing" } }) },
    { Id: phoneSession, DeviceName: "Phone", Client: "Jellyfin Web", SupportsRemoteControl: false, PlayableMediaTypes: [] },
    { Id: "babababababababababababababababa", DeviceName: "Server", Client: "Home Hub", SupportsRemoteControl: false, PlayableMediaTypes: [] },
  ];
}

export function jellyfinRoutes(state: { playing: string | null; obey: boolean; admin?: boolean } = { playing: null, obey: true }): Handler {
  return (request, response, url) => {
    const path = url.pathname;
    if (path === "/Users/Me") return json(response, { Name: "home-hub", Id: standUser, Policy: { IsAdministrator: state.admin === true, EnableRemoteControlOfOtherUsers: false } });
    if (path === "/UserViews") return json(response, { Items: [{ Id: viewId, Name: "Films", CollectionType: "movies" }, { Id: "dddddddddddddddddddddddddddddddd", Name: "Music", CollectionType: "music" }] });
    if (path === "/UserItems/Resume") return json(response, { Items: [episode, film] });
    if (path === "/Items/Latest") return json(response, [film, series]);
    if (path === "/Items" && url.searchParams.get("Limit") === "0" && url.searchParams.get("Filters") === "IsUnplayed") return json(response, { Items: [], TotalRecordCount: 188 });
    if (path === "/Items" && url.searchParams.get("Limit") === "0" && url.searchParams.get("Genres") === "Comedy") return json(response, { Items: [], TotalRecordCount: 21 });
    if (path === "/Items" && url.searchParams.get("SortBy") === "Runtime,SortName") return json(response, { Items: [film] });
    if (path === "/Items" && url.searchParams.get("Limit") === "0") return json(response, { Items: [], TotalRecordCount: url.searchParams.get("IncludeItemTypes") === "Movie" ? 312 : 48 });
    if (path === "/Items") return json(response, { Items: [series, film, { Name: "", Id: "nope" }], TotalRecordCount: 14 });
    if (path === `/Items/${filmId}`) return json(response, film);
    if (path === `/Items/${seriesId}`) return json(response, series);
    if (path === `/Items/${episodeId}`) return json(response, episode);
    if (path === `/Shows/${seriesId}/Episodes`) return json(response, { Items: [episodeTwo, episode] });
    if (path === `/Shows/${seriesId}/Seasons`) return json(response, { Items: [{ IndexNumber: 1, Name: "Season 1" }, { IndexNumber: 2, Name: "Season 2" }] });
    if (path === "/Shows/NextUp") return json(response, { Items: [episode] });
    if (path === "/Sessions") return json(response, sessions(state.playing));
    if (path.startsWith("/Sessions/") && path.endsWith("/Playing") && request.method === "POST") {
      if (state.obey) state.playing = url.searchParams.get("itemIds");
      response.writeHead(204);
      response.end();
      return;
    }
    json(response, { error: "no" }, 404);
  };
}

export async function standIn(handler: Handler) {
  const asked: Asked[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://stand-in");
    asked.push({ method: request.method ?? "", path: url.pathname, query: url.searchParams, authorization: request.headers.authorization, range: request.headers.range });
    handler(request, response, url);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const close = () => new Promise<void>((resolve) => (server.closeAllConnections(), server.close(() => resolve())));
  return { asked, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close };
}
