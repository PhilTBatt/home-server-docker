import { londonTime } from "../notify/daily.js";
import { serverNodes, type MapGroup } from "./server-map.js";
import type { DecisionRecord } from "./timeline.js";

export const districts = ["civic", "media", "watch", "voice"] as const;
export type District = (typeof districts)[number];
export type CityBuilding = { id: string; district: District };
export type CityStage = { commit: string; date: string; commits: number; records: number; title: string; caption: string; adds: readonly CityBuilding[] };
export type GrowthStage = { step: number; commit: string; date: string; commits: number; records: number; title: string; caption: string; built: CityBuilding[]; added: string[] };
export type GrowthNow = { date: string; buildings: CityBuilding[]; added: string[]; gone: string[]; districts: number; records: number | null };
export type GrowthPage = { kind: "growth"; stages: GrowthStage[]; now: GrowthNow };

export const districtNames: Readonly<Record<District, string>> = { civic: "Civic centre", media: "Media district", watch: "Watchtowers", voice: "Voice quarter" };

export const districtOfGroup: Readonly<Record<Exclude<MapGroup, "outside">, District>> = { front: "civic", network: "civic", media: "media", watching: "watch", jarvis: "voice" };

export const cityStages: readonly CityStage[] = [
  { commit: "6449d61", date: "2026-08-25", commits: 1, records: 0, title: "The first plot", caption: "AdGuard and Homepage on an empty plot", adds: [{ id: "adguard", district: "civic" }, { id: "homepage", district: "civic" }] },
  { commit: "c6dc8e3", date: "2026-09-07", commits: 8, records: 0, title: "The media district", caption: "Jellyfin and its helpers, and Kuma's first watchtower", adds: [{ id: "kuma", district: "watch" }, { id: "jellyfin", district: "media" }, { id: "qbittorrent", district: "media" }, { id: "prowlarr", district: "media" }, { id: "sonarr", district: "media" }, { id: "radarr", district: "media" }, { id: "byparr", district: "media" }, { id: "seerr", district: "media" }] },
  { commit: "a8fd2f0", date: "2026-09-21", commits: 12, records: 0, title: "The gate", caption: "Caddy at the gate, and Beszel's watchtowers", adds: [{ id: "caddy", district: "civic" }, { id: "beszel", district: "watch" }, { id: "beszel-agent", district: "watch" }] },
  { commit: "9e1023a", date: "2026-11-14", commits: 71, records: 3, title: "The civic centre", caption: "The hub's own API, and the MCP server for Claude Code", adds: [{ id: "api", district: "civic" }, { id: "mcp", district: "civic" }] },
  { commit: "daa539f", date: "2026-11-21", commits: 247, records: 40, title: "The voice quarter", caption: "Jarvis's tower, his voices and his ears", adds: [{ id: "jarvis", district: "voice" }, { id: "kokoro", district: "voice" }, { id: "piper", district: "voice" }, { id: "ears", district: "voice" }, { id: "whisper", district: "voice" }, { id: "openwakeword", district: "voice" }] },
];

export function cityNow(): CityBuilding[] {
  return serverNodes.filter((node) => node.container !== undefined && node.group !== "outside").map((node) => ({ id: node.id, district: districtOfGroup[node.group as Exclude<MapGroup, "outside">] }));
}

export function growthPage(records: DecisionRecord[] | null, now: Date, buildings: readonly CityBuilding[] = cityNow()): GrowthPage {
  const seen = new Map<string, CityBuilding>();
  const stages = cityStages.map((stage, i): GrowthStage => {
    for (const one of stage.adds) seen.set(one.id, one);
    return { step: i + 1, commit: stage.commit, date: stage.date, commits: stage.commits, records: stage.records, title: stage.title, caption: stage.caption, built: [...seen.values()].map((one) => ({ ...one })), added: stage.adds.map((one) => one.id) };
  });
  const here = new Set(buildings.map((one) => one.id));
  const nowBuildings = buildings.map((one) => ({ ...one }));
  return {
    kind: "growth",
    stages,
    now: {
      date: londonTime(now).day,
      buildings: nowBuildings,
      added: nowBuildings.filter((one) => !seen.has(one.id)).map((one) => one.id),
      gone: [...seen.keys()].filter((id) => !here.has(id)),
      districts: new Set(nowBuildings.map((one) => one.district)).size,
      records: records === null ? null : records.length,
    },
  };
}
