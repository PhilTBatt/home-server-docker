import { withoutEntities } from "../email/entities.js";
import { askJson, askPicture, isObject, SourceFailed } from "../mediapage/ask.js";
import { tidy } from "../mediapage/jellyfin.js";
import type { Ask, Picture } from "../mediapage/types.js";
import type { Video } from "./types.js";

export type YoutubeAuth = { key: string; token?: undefined } | { token: string; key?: undefined };
export type YoutubeAsk = Ask & YoutubeAuth;

export const youtubeApi = "https://www.googleapis.com/youtube/v3";
export const youtubePictures = "https://i.ytimg.com";
export const videosPerChannel = 8;
export const searchMost = 12;
export const channelsMost = 50;
export const channelNameMost = 40;
export const titleMost = 100;

export function youtubeRefused(status: number, signedIn = false): string {
  if (signedIn && status === 401) return "YouTube refused the Google sign-in (401): sign out and in again on google.html";
  if (signedIn && status === 403) return "YouTube refused (403): quota used up, or the sign-in lacks YouTube";
  if (status === 400 || status === 401) return `YouTube refused the hub's key (${status}): check YOUTUBE_API_KEY`;
  if (status === 403) return "YouTube refused (403): the key's daily quota may be used up";
  if (status === 429) return "YouTube asked the hub to slow down (429)";
  return `YouTube replied ${status}`;
}

function headersOf(auth: YoutubeAuth): Record<string, string> {
  if (auth.token !== undefined) {
    if (typeof auth.token !== "string" || !/^[\x21-\x7E]{10,4096}$/.test(auth.token)) throw new SourceFailed("the Google sign-in's token isn't usable");
    return { authorization: `Bearer ${auth.token}`, accept: "application/json" };
  }
  if (typeof auth.key !== "string" || !/^AIza[0-9A-Za-z_-]{35}$/.test(auth.key)) throw new SourceFailed("YOUTUBE_API_KEY isn't a usable key");
  return { "x-goog-api-key": auth.key, accept: "application/json" };
}

function refusedFor(auth: YoutubeAuth): (status: number) => string {
  return (status) => youtubeRefused(status, auth.token !== undefined);
}

export function videoIdOf(value: unknown): string | null {
  return typeof value === "string" && /^[0-9A-Za-z_-]{11}$/.test(value) ? value : null;
}

function dateOf(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
  const at = Date.parse(value);
  return Number.isFinite(at) ? new Date(at).toISOString() : null;
}

export function watchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export function videoOf(id: unknown, snippet: unknown): Video | null {
  const videoId = videoIdOf(id);
  if (videoId === null || !isObject(snippet)) return null;
  const title = tidy(snippet.title, titleMost);
  if (title === null || title === "Private video" || title === "Deleted video") return null;
  return { id: videoId, title, channel: tidy(snippet.channelTitle, channelNameMost), publishedAt: dateOf(snippet.publishedAt), poster: `youtube-video-${videoId}`, url: watchUrl(videoId) };
}

export type Channel = { id: string; name: string; videos: Video[] };

export async function readChannels(o: YoutubeAsk & { channels: readonly string[]; most?: number }): Promise<Channel[]> {
  const headers = headersOf(o);
  const refused = refusedFor(o);
  const most = Math.min(Math.max(1, Math.floor(o.most ?? 10)), channelsMost);
  const ids = [...new Set(o.channels.filter((one) => /^UC[0-9A-Za-z_-]{22}$/.test(one)))].slice(0, most);
  if (ids.length === 0) return [];
  const listed = await askJson(`${youtubeApi}/channels?${new URLSearchParams({ part: "snippet,contentDetails", id: ids.join(","), maxResults: String(ids.length) }).toString()}`, { headers }, "YouTube", refused, o);
  if (!isObject(listed)) throw new SourceFailed("YouTube's channels weren't what the hub expected");
  const items = Array.isArray(listed.items) ? listed.items : [];
  const found = items.slice(0, ids.length).flatMap((one) => {
    if (!isObject(one) || typeof one.id !== "string" || !ids.includes(one.id) || !isObject(one.contentDetails) || !isObject(one.contentDetails.relatedPlaylists)) return [];
    const uploads = one.contentDetails.relatedPlaylists.uploads;
    const name = isObject(one.snippet) ? tidy(one.snippet.title, channelNameMost) : null;
    return typeof uploads === "string" && /^UU[0-9A-Za-z_-]{22}$/.test(uploads) && name !== null ? [{ id: one.id, name, uploads }] : [];
  });
  found.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  const asked = await Promise.allSettled(found.map((one) => askJson(`${youtubeApi}/playlistItems?${new URLSearchParams({ part: "snippet", playlistId: one.uploads, maxResults: String(videosPerChannel) }).toString()}`, { headers }, "YouTube", refused, o)));
  const broke = asked.filter((one): one is PromiseRejectedResult => one.status === "rejected" && !(one.reason instanceof SourceFailed && one.reason.status === 404));
  if (broke.length > 0 && !asked.some((one) => one.status === "fulfilled")) throw broke[0].reason;
  const lists = asked.map((one) => (one.status === "fulfilled" ? one.value : null));
  return found.map((one, i) => {
    const list = lists[i];
    const entries = isObject(list) && Array.isArray(list.items) ? list.items.slice(0, videosPerChannel) : [];
    const videos = entries.map((entry) => (isObject(entry) && isObject(entry.snippet) && isObject(entry.snippet.resourceId) ? videoOf(entry.snippet.resourceId.videoId, entry.snippet) : null)).filter((video): video is Video => video !== null);
    return { id: one.id, name: one.name, videos };
  });
}

function withoutCodes(snippet: unknown): unknown {
  if (!isObject(snippet)) return snippet;
  const plain = (value: unknown) => (typeof value === "string" ? withoutEntities(value) : value);
  return { ...snippet, title: plain(snippet.title), channelTitle: plain(snippet.channelTitle) };
}

export async function searchVideos(o: YoutubeAsk & { query: string }): Promise<Video[]> {
  const found = await askJson(`${youtubeApi}/search?${new URLSearchParams({ part: "snippet", type: "video", q: o.query, maxResults: String(searchMost), safeSearch: "moderate" }).toString()}`, { headers: headersOf(o) }, "YouTube", refusedFor(o), o);
  if (!isObject(found) || !Array.isArray(found.items)) throw new SourceFailed("YouTube's search wasn't what the hub expected");
  return found.items.slice(0, searchMost).map((one) => (isObject(one) && isObject(one.id) ? videoOf(one.id.videoId, withoutCodes(one.snippet)) : null)).filter((video): video is Video => video !== null);
}

export async function youtubePicture(o: Ask & { videoId: string }): Promise<Picture> {
  const id = videoIdOf(o.videoId);
  if (id === null) throw new SourceFailed("that isn't a YouTube video", 404);
  return askPicture(`${youtubePictures}/vi/${id}/mqdefault.jpg`, { accept: "image/*" }, "YouTube", o);
}
