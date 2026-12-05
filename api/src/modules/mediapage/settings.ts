export type MediaSettings = {
  jellyfin: boolean;
  jellyfinUrl: string;
  sonarr: boolean;
  sonarrUrl: string;
  sonarrKey: string;
  radarr: boolean;
  radarrUrl: string;
  radarrKey: string;
  qbit: boolean;
  qbitUrl: string;
  seerr: boolean;
  seerrUrl: string;
  seerrKey: string;
  requests: boolean;
  posterSize?: "small";
};

export const jellyfinUrl = "http://jellyfin:8096";
export const qbitUrl = "http://qbittorrent:8081";
export const defaultSonarrUrl = "http://sonarr:8989";
export const defaultRadarrUrl = "http://radarr:7878";
export const defaultSeerrUrl = "http://seerr:5055";
export const smallPosterHeight = 250;

export const mediaOff: MediaSettings = { jellyfin: false, jellyfinUrl, sonarr: false, sonarrUrl: defaultSonarrUrl, sonarrKey: "", radarr: false, radarrUrl: defaultRadarrUrl, radarrKey: "", qbit: false, qbitUrl, seerr: false, seerrUrl: defaultSeerrUrl, seerrKey: "", requests: false };

export function readMediaUrl(text: string): string | null {
  if (!/^https?:\/\/[\x21-\x7E]{1,200}$/.test(text) || /[?#@\\]/.test(text)) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.hostname === "" || url.username !== "" || url.password !== "") return null;
  return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
}

export function validMediaKey(text: string): boolean {
  return /^[\x21-\x7E]{8,200}$/.test(text);
}

export function mediaOn(settings: MediaSettings): boolean {
  return settings.jellyfin || settings.sonarr || settings.radarr || settings.qbit || settings.seerr;
}
