export type RegistryName = "docker" | "ghcr";
export type WatchedImage = { service: string; image: string; registry: RegistryName; repository: string; notes: string };

export const watchedImages: readonly WatchedImage[] = [
  { service: "adguard", image: "adguard/adguardhome:latest", registry: "docker", repository: "adguard/adguardhome", notes: "https://github.com/AdguardTeam/AdGuardHome/releases" },
  { service: "homepage", image: "ghcr.io/gethomepage/homepage:latest", registry: "ghcr", repository: "gethomepage/homepage", notes: "https://github.com/gethomepage/homepage/releases" },
  { service: "jellyfin", image: "jellyfin/jellyfin:latest", registry: "docker", repository: "jellyfin/jellyfin", notes: "https://github.com/jellyfin/jellyfin/releases" },
  { service: "qbittorrent", image: "lscr.io/linuxserver/qbittorrent:latest", registry: "ghcr", repository: "linuxserver/qbittorrent", notes: "https://github.com/linuxserver/docker-qbittorrent/releases" },
  { service: "prowlarr", image: "lscr.io/linuxserver/prowlarr:latest", registry: "ghcr", repository: "linuxserver/prowlarr", notes: "https://github.com/linuxserver/docker-prowlarr/releases" },
  { service: "sonarr", image: "lscr.io/linuxserver/sonarr:latest", registry: "ghcr", repository: "linuxserver/sonarr", notes: "https://github.com/linuxserver/docker-sonarr/releases" },
  { service: "radarr", image: "lscr.io/linuxserver/radarr:latest", registry: "ghcr", repository: "linuxserver/radarr", notes: "https://github.com/linuxserver/docker-radarr/releases" },
  { service: "byparr", image: "ghcr.io/thephaseless/byparr:latest", registry: "ghcr", repository: "thephaseless/byparr", notes: "https://github.com/ThePhaseless/Byparr/releases" },
  { service: "seerr", image: "ghcr.io/seerr-team/seerr:latest", registry: "ghcr", repository: "seerr-team/seerr", notes: "https://github.com/seerr-team/seerr/releases" },
];

export const neverWatched = ["beszel"] as const;

export const watchedServices: readonly string[] = watchedImages.map((one) => one.service);
export const digestsJob = "image-digests";
export const updateJobPattern = /^update-([a-z0-9-]{2,30})$/;
export const digestPattern = /^sha256:[0-9a-f]{64}$/;

export function watchedImage(service: string): WatchedImage | null {
  return watchedImages.find((one) => one.service === service) ?? null;
}

export function updateJobOf(service: string): string {
  return `update-${service}`;
}

export function isImageJob(job: string): boolean {
  if (job === digestsJob) return true;
  const match = updateJobPattern.exec(job);
  return match !== null && watchedImage(match[1]) !== null;
}

export function shortDigest(digest: string | null): string | null {
  return digest === null ? null : digest.slice(0, 19);
}
