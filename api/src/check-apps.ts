import { lookup, Resolver } from "node:dns/promises";
import { pathToFileURL } from "node:url";
import { readConfig, type Config } from "./config.js";
import { createKuma } from "./modules/kuma/read.js";
import { readShelves } from "./modules/library/jellyfin.js";
import { libraryCounts } from "./modules/media/routes.js";
import { readRadarr, readQueue, readSonarr } from "./modules/mediapage/arr.js";
import { askJson, isObject, SourceFailed } from "./modules/mediapage/ask.js";
import { readQbit, readSeerrRequests, seerrRefused, seerrRequestsUrl } from "./modules/mediapage/downloads-requests.js";
import { readJellyfin } from "./modules/mediapage/jellyfin.js";
import { defaultRadarrUrl, defaultSeerrUrl, defaultSonarrUrl, jellyfinUrl, qbitUrl } from "./modules/mediapage/settings.js";
import { adguardRefused, readAdguard } from "./modules/network/adguard.js";

export const checkedApps = ["seerr", "homepage", "kuma", "prowlarr", "sonarr", "radarr", "qbittorrent", "adguard", "jellyfin"] as const;
export type CheckedApp = (typeof checkedApps)[number];
export type AppSettings = Pick<Config, "media" | "network" | "kuma" | "qbitApiKey" | "jellyfinApiKey"> & Pick<Config, "library">;
export type Checks = { fetcher?: typeof fetch; names?: () => Promise<number>; now?: () => number };
type Counts = Record<string, number>;

export const checkMs = 10_000;
export const homepageUrl = "http://homepage:3000";
export const prowlarrUrl = "http://prowlarr:9696";
export const namesAsked = ["hub.home", "example.com"];
const dayMs = 24 * 60 * 60 * 1000;

async function answers(who: string, url: string, fetcher: typeof fetch): Promise<string> {
  let response: Response;
  try {
    response = await fetcher(url, { signal: AbortSignal.timeout(checkMs), redirect: "manual" });
  } catch {
    throw new SourceFailed(`${who} isn't answering`);
  }
  const body = await response.text().catch(() => "");
  if (response.status >= 500) throw new SourceFailed(`${who} replied ${response.status}`);
  return body;
}

async function kept(who: string, url: string, key: string, path: string, fetcher: typeof fetch): Promise<number> {
  const refused = (status: number) => `${who} replied ${status}`;
  const body = await askJson(`${url}${path}`, { headers: { "x-api-key": key, accept: "application/json" } }, who, refused, { fetcher });
  if (!isObject(body) || typeof body.totalRecords !== "number") throw new SourceFailed(`${who}'s history wasn't what the hub expected`);
  return body.totalRecords;
}

export async function namesFound(host = "adguard", names: readonly string[] = namesAsked): Promise<number> {
  const { address } = await lookup(host, 4);
  const resolver = new Resolver({ timeout: 3_000, tries: 2 });
  resolver.setServers([address]);
  const found = await Promise.all(names.map((name) => resolver.resolve4(name).then((list) => list.length > 0, () => false)));
  return found.filter(Boolean).length;
}

async function countsOf(app: CheckedApp, settings: AppSettings, checks: Checks): Promise<Counts | null> {
  const fetcher = checks.fetcher ?? fetch;
  const now = checks.now ?? Date.now;
  const { media } = settings;
  const week = { from: new Date(now()), to: new Date(now() + 7 * dayMs) };
  switch (app) {
    case "seerr": {
      await answers("Seerr", `${media.seerr ? media.seerrUrl : defaultSeerrUrl}/api/v1/status`, fetcher);
      if (!media.seerr) return null;
      const ask = { url: media.seerrUrl, key: media.seerrKey, fetcher };
      const newest = await readSeerrRequests(ask);
      const body = await askJson(seerrRequestsUrl(ask.url), { headers: { "x-api-key": ask.key } }, "Seerr", seerrRefused, ask);
      const pages = isObject(body) && isObject(body.pageInfo) ? body.pageInfo : {};
      return { requests: typeof pages.results === "number" ? pages.results : newest.length };
    }
    case "homepage": {
      const page = await answers("Homepage", homepageUrl, fetcher);
      if (!/<html/i.test(page)) throw new SourceFailed("Homepage's page wasn't a page");
      return {};
    }
    case "kuma": {
      if (!settings.kuma.on) {
        await answers("Kuma", settings.kuma.url, fetcher);
        return null;
      }
      const read = await createKuma(settings.kuma, { fetcher, now }).read();
      if (read.source.state !== "ok") throw new SourceFailed(read.source.why ?? "Kuma isn't answering");
      return { monitors: read.monitors.length };
    }
    case "prowlarr":
    case "sonarr":
    case "radarr": {
      const who = app === "sonarr" ? "Sonarr" : app === "radarr" ? "Radarr" : "Prowlarr";
      const on = app === "sonarr" ? media.sonarr : app === "radarr" && media.radarr;
      const url = app === "prowlarr" ? prowlarrUrl : app === "sonarr" ? (on ? media.sonarrUrl : defaultSonarrUrl) : on ? media.radarrUrl : defaultRadarrUrl;
      const ping = await answers(who, `${url}/ping`, fetcher);
      if (!/"OK"/.test(ping)) throw new SourceFailed(`${who} says it isn't ready`);
      if (app === "prowlarr") return {};
      if (!on) return null;
      const ask = { url, key: app === "sonarr" ? media.sonarrKey : media.radarrKey, fetcher };
      if (app === "sonarr") await readSonarr({ ...ask, ...week });
      else await readRadarr({ ...ask, ...week });
      await readQueue(ask, app === "sonarr" ? "Sonarr" : "Radarr");
      return { history: await kept(who, url, ask.key, "/api/v3/history?page=1&pageSize=1", fetcher) };
    }
    case "qbittorrent":
      return { downloads: (await readQbit({ url: qbitUrl, key: settings.qbitApiKey, fetcher })).length };
    case "adguard": {
      const names = await (checks.names ?? namesFound)().catch(() => 0);
      if (names === 0) throw new SourceFailed("AdGuard didn't look any name up");
      const { adguard, adguardUrl, adguardUser, adguardPassword } = settings.network;
      if (!adguard) {
        await answers("AdGuard", adguardUrl, fetcher);
        return { names };
      }
      await readAdguard({ url: adguardUrl, user: adguardUser, password: adguardPassword, since: now() - 60 * 60 * 1000, fetcher });
      const authorization = `Basic ${Buffer.from(`${adguardUser}:${adguardPassword}`, "utf8").toString("base64")}`;
      const body = await askJson(`${adguardUrl}/control/clients`, { headers: { authorization, accept: "application/json" } }, "AdGuard", adguardRefused, { fetcher });
      return { names, devices: isObject(body) && Array.isArray(body.clients) ? body.clients.length : 0 };
    }
    case "jellyfin": {
      const counts = await libraryCounts(settings.jellyfinApiKey);
      if ([counts.movies, counts.series, counts.episodes].some((one) => typeof one !== "number")) throw new SourceFailed("Jellyfin's counts weren't what the hub expected");
      if (media.jellyfin) await readJellyfin({ url: jellyfinUrl, key: settings.jellyfinApiKey, fetcher });
      if (settings.library !== undefined) await readShelves({ url: settings.library.url, user: settings.library.user, token: settings.library.token, genres: settings.library.genres, fetcher });
      return { films: counts.movies, series: counts.series, episodes: counts.episodes };
    }
  }
}

export function isCheckedApp(name: string | undefined): name is CheckedApp {
  return checkedApps.some((app) => app === name);
}

export async function checkApp(app: CheckedApp, settings: AppSettings, checks: Checks = {}): Promise<{ ok: boolean; line: string }> {
  try {
    const counts = await countsOf(app, settings, checks);
    if (counts === null) return { ok: true, line: "unset" };
    return { ok: true, line: ["ok", ...Object.entries(counts).map(([name, count]) => `${name}=${count}`)].join(" ") };
  } catch (error) {
    const plain = error instanceof Error && (["SourceFailed", "ArrFailed"].includes(error.name) || /^Jellyfin('s)? [\w' ]+$/.test(error.message));
    return { ok: false, line: `bad ${plain ? error.message : "it didn't answer the way the hub expects"}` };
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = process.argv[2];
  if (!isCheckedApp(app)) {
    console.error(`Usage: node dist/check-apps.js <${checkedApps.join(" | ")}>`);
    process.exitCode = 2;
  } else {
    const found = await checkApp(app, readConfig(process.env));
    console.log(found.line);
    process.exitCode = found.ok ? 0 : 1;
  }
}
