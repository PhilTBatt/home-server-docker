import { connectionList } from "../connections/list.js";
import { londonDay, londonMidnight } from "../google/calendar.js";
import { isObject } from "./ask.js";

export const lookupKinds = [
  { id: "streaming", name: "Streaming" },
  { id: "music", name: "Music" },
  { id: "games", name: "Games" },
  { id: "work", name: "Work" },
  { id: "phones", name: "Phones and updates" },
  { id: "hub", name: "The hub itself" },
] as const;
export type LookupKind = (typeof lookupKinds)[number]["id"];
export type KindCount = { id: LookupKind | "rest"; name: string; count: number };
export type Lookups = { today: { queries: number; blocked: number } | null; kinds: KindCount[] | null };

export const mostDomainsRead = 500;
export const mostHours = 24 * 31;
export const restName = "The rest";

const endings: Readonly<Record<LookupKind, readonly string[]>> = {
  streaming: ["youtube.com", "youtube-nocookie.com", "youtubei.googleapis.com", "googlevideo.com", "ytimg.com", "youtu.be", "netflix.com", "nflxvideo.net", "nflxso.net", "nflxext.com", "nflximg.net", "disneyplus.com", "disney-plus.net", "dssott.com", "bamgrid.com", "bbc.co.uk", "bbci.co.uk", "bbc.com", "itv.com", "channel4.com", "channel5.com", "twitch.tv", "ttvnw.net", "jtvnw.net", "primevideo.com", "amazonvideo.com", "aiv-cdn.net", "aiv-delivery.net", "nowtv.com", "tv.apple.com", "plex.tv", "crunchyroll.com", "paramountplus.com", "roku.com"],
  music: ["spotify.com", "scdn.co", "spotifycdn.com", "soundcloud.com", "sndcdn.com", "music.apple.com", "deezer.com", "tidal.com", "shazam.com", "sonos.com"],
  games: ["steampowered.com", "steamcommunity.com", "steamcontent.com", "steamstatic.com", "steamserver.net", "steamusercontent.com", "xboxlive.com", "xbox.com", "xboxservices.com", "playstation.net", "playstation.com", "epicgames.com", "epicgames.dev", "unrealengine.com", "nintendo.net", "nintendo.com", "riotgames.com", "leagueoflegends.com", "battle.net", "blizzard.com", "ea.com", "ubisoft.com", "ubi.com", "gog.com", "minecraft.net", "minecraftservices.com", "roblox.com", "rbxcdn.com", "psyonix.com", "discord.com", "discord.gg", "discordapp.com", "discordapp.net"],
  work: ["office.com", "office.net", "office365.com", "microsoftonline.com", "sharepoint.com", "outlook.com", "teams.microsoft.com", "teams.cloud.microsoft", "cloud.microsoft", "slack.com", "slack-edge.com", "zoom.us", "atlassian.net", "atlassian.com", "jira.com", "github.com", "githubusercontent.com", "gitlab.com", "npmjs.org", "npmjs.com", "stackoverflow.com", "figma.com", "notion.so", "linkedin.com", "webex.com"],
  phones: ["play.googleapis.com", "android.googleapis.com", "android.clients.google.com", "connectivitycheck.gstatic.com", "mtalk.google.com", "gvt1.com", "gvt2.com", "windowsupdate.com", "update.microsoft.com", "delivery.mp.microsoft.com", "msftconnecttest.com", "msftncsi.com", "icloud.com", "push.apple.com", "mzstatic.com", "swcdn.apple.com", "captive.apple.com", "samsungcloud.com", "samsungdm.com", "samsungapps.com", "samsungosp.com", "ubuntu.com", "firmware.google.com"],
  hub: ["home", "local", "lan", "internal", "home.arpa", "in-addr.arpa", "ip6.arpa", "ts.net", "tailscale.com", "docker.io", "docker.com"],
};

const byEnding = new Map<string, LookupKind>();

function table(): ReadonlyMap<string, LookupKind> {
  if (byEnding.size > 0) return byEnding;
  for (const kind of lookupKinds) for (const ending of endings[kind.id]) byEnding.set(ending, kind.id);
  for (const host of connectionList.flatMap((one) => one.hosts)) if (kindOfDomain(host) === null) byEnding.set(host, "hub");
  return byEnding;
}

export function kindOfDomain(domain: string): LookupKind | null {
  const kinds = table();
  const labels = domain.toLowerCase().replace(/\.$/, "").split(".");
  for (let at = 0; at < labels.length; at++) {
    const found = kinds.get(labels.slice(at).join("."));
    if (found !== undefined) return found;
  }
  return null;
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function kindsOf(top: unknown, total: number | null): KindCount[] | null {
  if (!Array.isArray(top) || total === null) return null;
  const sums = new Map<LookupKind, number>();
  let matched = 0;
  for (const entry of top.slice(0, mostDomainsRead)) {
    if (!isObject(entry)) continue;
    for (const [domain, value] of Object.entries(entry)) {
      const times = count(value);
      const kind = times === null || domain.length > 300 ? null : kindOfDomain(domain);
      if (kind === null || times === null) continue;
      sums.set(kind, (sums.get(kind) ?? 0) + times);
      matched += times;
    }
  }
  if (matched > total) return null;
  const named = lookupKinds.map((kind): KindCount => ({ id: kind.id, name: kind.name, count: sums.get(kind.id) ?? 0 })).filter((kind) => kind.count > 0).sort((a, b) => b.count - a.count);
  return [...named, { id: "rest", name: restName, count: total - matched }];
}

export function todayOf(stats: Readonly<Record<string, unknown>>, now: number): { queries: number; blocked: number } | null {
  const { dns_queries: queries, blocked_filtering: blocked, time_units: units } = stats;
  if (units !== "hours" || !Array.isArray(queries) || !Array.isArray(blocked) || queries.length !== blocked.length || queries.length > mostHours) return null;
  const hourMs = 3_600_000;
  const hours = Math.floor(now / hourMs) - Math.floor(londonMidnight(londonDay(new Date(now))).getTime() / hourMs) + 1;
  if (queries.length < hours) return null;
  const sum = (list: unknown[]) => list.slice(-hours).reduce<number | null>((all, one) => (all === null || count(one) === null ? null : all + (one as number)), 0);
  const [asked, stopped] = [sum(queries), sum(blocked)];
  return asked === null || stopped === null || stopped > asked ? null : { queries: asked, blocked: stopped };
}

export function lookupsOf(stats: Readonly<Record<string, unknown>>, now: number): Lookups | null {
  const kinds = kindsOf(stats.top_queried_domains, count(stats.num_dns_queries));
  const today = todayOf(stats, now);
  return kinds === null && today === null ? null : { today, kinds };
}
