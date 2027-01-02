import { cappedJson } from "../../capped.js";
import { keptWarm } from "../../warm.js";
import { tidyText } from "../mediapage/ask.js";
import type { FastifyError, FastifyPluginAsync } from "fastify";
import type { Config } from "../../config.js";

const qbitNoEta = 8640000;

type QbitTorrent = {
  name: string;
  progress: number;
  dlspeed: number;
  eta: number;
  state: string;
  hash: string;
  completion_on?: number;
};

type JellyfinCounts = {
  MovieCount: number;
  SeriesCount: number;
  EpisodeCount: number;
};

type TorrentAction = {
  hash: string;
  action: "stop" | "start";
};

const hashProperty = { type: "string", pattern: "^[0-9a-f]{40}$" };

const torrentSchema = {
  params: {
    type: "object",
    required: ["hash"],
    properties: {
      hash: hashProperty,
    },
  },
};

const torrentActionSchema = {
  params: {
    type: "object",
    required: ["hash", "action"],
    properties: {
      hash: hashProperty,
      action: { type: "string", enum: ["stop", "start"] },
    },
  },
};

export const qbitMs = 10_000;
export const mostQbitBytes = 4 * 1024 * 1024;
export const downloadNameMost = 200;

function isTorrent(value: unknown): value is QbitTorrent {
  if (typeof value !== "object" || value === null) return false;
  const one = value as Record<string, unknown>;
  return typeof one.name === "string" && typeof one.hash === "string" && typeof one.state === "string" && typeof one.progress === "number" && typeof one.dlspeed === "number" && typeof one.eta === "number";
}

async function qbitTorrents(url: string, auth: string, signal?: AbortSignal): Promise<QbitTorrent[]> {
  const limit = AbortSignal.timeout(qbitMs);
  const response = await fetch(url, { headers: { Authorization: auth }, signal: signal === undefined ? limit : AbortSignal.any([signal, limit]), redirect: "error" });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`qBittorrent replied ${response.status}`);
  }
  const body = await cappedJson(response, mostQbitBytes).catch(() => null);
  if (!Array.isArray(body)) throw new Error("qBittorrent's reply wasn't a list of torrents");
  return body.filter(isTorrent);
}

function toDownload(t: QbitTorrent) {
  return {
    name: tidyText(t.name, downloadNameMost),
    percent: Math.round(t.progress * 100),
    speedKBps: Math.round(t.dlspeed / 1024),
    etaSeconds: t.eta === qbitNoEta ? null : t.eta,
    state: tidyText(t.state, 40),
    hash: t.hash
  };
}

export async function downloading(qbitApiKey: string, signal?: AbortSignal) {
  const torrents = await qbitTorrents("http://qbittorrent:8081/api/v2/torrents/info?filter=downloading", `Bearer ${qbitApiKey}`, signal);
  return torrents.map(toDownload);
}

export type Finished = { name: string; completedAt: number };

export async function finishedDownloads(qbitApiKey: string, signal?: AbortSignal): Promise<Finished[]> {
  const torrents = await qbitTorrents("http://qbittorrent:8081/api/v2/torrents/info?filter=completed", `Bearer ${qbitApiKey}`, signal);
  return torrents.flatMap((t) =>
    t.progress >= 1 && typeof t.completion_on === "number" && t.completion_on > 0
      ? [{ name: tidyText(t.name, downloadNameMost), completedAt: t.completion_on * 1000 }]
      : [],
  );
}

export const mostCountsBytes = 64 * 1024;

export const jellyfinMs = 10_000;

export async function libraryCounts(jellyfinApiKey: string, signal?: AbortSignal) {
  const limit = AbortSignal.timeout(jellyfinMs);
  const response = await fetch("http://jellyfin:8096/Items/Counts", {
    headers: { Authorization: `MediaBrowser Token="${jellyfinApiKey}"` },
    signal: signal === undefined ? limit : AbortSignal.any([signal, limit]),
    redirect: "error",
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`Jellyfin replied ${response.status}`);
  }
  const body = await cappedJson(response, mostCountsBytes).catch(() => null);
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new Error("Jellyfin's reply wasn't its counts");
  const counts = body as JellyfinCounts;
  return {
    movies: counts.MovieCount,
    series: counts.SeriesCount,
    episodes: counts.EpisodeCount,
  };
}

export const downloadsWarm = { everyMs: 2_000, leadMs: 400, goodMs: 1_000 };

export const media: FastifyPluginAsync<Pick<Config, "qbitApiKey" | "jellyfinApiKey">> = async (app, options) => {
  const qbitAuth = `Bearer ${options.qbitApiKey}`;
  const jellyfinAuth = `MediaBrowser Token="${options.jellyfinApiKey}"`;

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error.validation !== undefined || (error.statusCode !== undefined && error.statusCode < 500)) return reply.send(error);
    const name = request.routeOptions.url?.includes("/library") === true ? "Jellyfin" : "qBittorrent";
    request.log.warn({ media: { app: name, why: error.message } }, "an app didn't answer the hub");
    return reply.code(502).send({ error: error.message.startsWith(name) ? error.message : `${name} isn't answering` });
  });

  const warmDownloads = keptWarm(() => downloading(options.qbitApiKey), downloadsWarm);
  app.addHook("onResponse", async (request) => {
    if (request.method !== "GET" && request.method !== "HEAD") warmDownloads.forget();
  });

  app.get("/downloads", async () => {
    return warmDownloads.get();
  });

  app.get<{ Params: Pick<TorrentAction, "hash"> }>(
    "/downloads/:hash",
    { schema: torrentSchema },
    async (request, reply) => {
      const { hash } = request.params;
      const torrents = await qbitTorrents(`http://qbittorrent:8081/api/v2/torrents/info?hashes=${hash}`, qbitAuth);
      const torrent = torrents.find((t) => t.hash === hash);
      if (torrent === undefined) return reply.code(404).send({ error: "No torrent with that hash" });
      return toDownload(torrent);
    },
  );

  app.post<{ Params: TorrentAction }>(
    "/downloads/:hash/:action",
    { schema: torrentActionSchema },
    async (request, reply) => {
      const { hash, action } = request.params;
      const torrents = await qbitTorrents(`http://qbittorrent:8081/api/v2/torrents/info?hashes=${hash}`, qbitAuth);
      if (!torrents.some((t) => t.hash === hash)) return reply.code(404).send({ error: "No torrent with that hash" });
      const response = await fetch(`http://qbittorrent:8081/api/v2/torrents/${action}`, {
        method: "POST",
        headers: { Authorization: qbitAuth },
        body: new URLSearchParams({ hashes: hash }),
        signal: AbortSignal.timeout(qbitMs),
      });
      if (!response.ok) {
        throw new Error(`qBittorrent replied ${response.status}`);
      }
      return { status: action === "stop" ? "stopped" : "started" };
    },
  );

  app.get("/library", async () => {
    return libraryCounts(options.jellyfinApiKey);
  });

  app.post("/library/scan", async () => {
    const response = await fetch("http://jellyfin:8096/Library/Refresh", {
      method: "POST",
      headers: { Authorization: jellyfinAuth },
      signal: AbortSignal.timeout(jellyfinMs),
    });
    if (!response.ok) {
      throw new Error(`Jellyfin replied ${response.status}`);
    }
    return { status: "scan started" };
  });
};