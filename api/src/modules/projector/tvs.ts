export type Tv = { id: string; name: string; host: string; kind?: "lg" };

export type TvOpen = { url: string; screens?: readonly string[] };

export type TvSettings = { list: Tv[]; open: TvOpen | null };

export const projectorTvId = "projector";
export const mostTvs = 4;
export const mostTvNameChars = 24;
export const defaultWallHost = "hub.home";

const lgPattern = /^\s*lg:/i;
const namePattern = /^[a-z0-9]+(?: [a-z0-9]+){0,3}$/;
export const tvIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+){0,3}$/;

export function tvIdOf(name: string): string {
  return name.replace(/ /g, "-");
}

export function readTvName(value: string): string | null {
  const name = value.trim().toLowerCase().replace(/ {2,}/g, " ");
  if (name === "" || name.length > mostTvNameChars || !namePattern.test(name)) return null;
  if (name === projectorTvId || name === "tv" || / tv$/.test(name) || /^the /.test(name)) return null;
  return name;
}

export function readTvs(value: string, validHost: (host: string) => boolean): Tv[] | null {
  if (value.trim() === "") return [];
  const entries = value.split(",");
  if (entries.length > mostTvs) return null;
  const tvs: Tv[] = [];
  for (const entry of entries) {
    const at = entry.lastIndexOf("@");
    if (at < 1) return null;
    const lg = lgPattern.test(entry);
    const name = readTvName(entry.slice(0, at).replace(lgPattern, ""));
    const host = entry.slice(at + 1).trim();
    if (name === null || !validHost(host)) return null;
    tvs.push({ id: tvIdOf(name), name, host, ...(lg ? { kind: "lg" as const } : {}) });
  }
  if (new Set(tvs.map((tv) => tv.id)).size !== tvs.length || new Set(tvs.map((tv) => tv.host)).size !== tvs.length) return null;
  return tvs;
}

export function wallUrl(hostname: string | undefined): string {
  return `https://${hostname ?? defaultWallHost}/wall.html`;
}

export function tvPairingFile(id: string): string {
  return `tv-${id}.json`;
}
