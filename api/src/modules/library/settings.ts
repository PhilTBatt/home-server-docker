export type YoutubeSettings = { key: string | null; channels: string[]; subscriptions: boolean };

export type LibrarySettings = {
  on: true;
  url: string;
  user: string;
  token: string;
  genres: string[];
  play: boolean;
  phone: boolean;
  youtube: YoutubeSettings | null;
};

export const defaultLibraryUrl = "http://jellyfin:8096";
export const mostGenres = 4;
export const mostChannels = 10;

export function validJellyfinUser(text: string): boolean {
  return /^[0-9a-f]{32}$/.test(text);
}

export function validJellyfinToken(text: string): boolean {
  return /^[A-Za-z0-9]{16,64}$/.test(text);
}

export function validYoutubeKey(text: string): boolean {
  return /^AIza[0-9A-Za-z_-]{35}$/.test(text);
}

export function readGenres(text: string): string[] | null {
  if (text.trim() === "") return [];
  const genres = text.split(",").map((one) => one.trim());
  if (genres.length > mostGenres || genres.some((one) => !/^[A-Za-z][A-Za-z &'-]{0,28}[A-Za-z]$/.test(one) || /\s{2}/.test(one))) return null;
  return new Set(genres.map((one) => one.toLowerCase())).size === genres.length ? genres : null;
}

export function readChannels(text: string): string[] | null {
  const channels = text.split(",").map((one) => one.trim()).filter((one) => one !== "");
  if (channels.length === 0 || channels.length > mostChannels || channels.some((one) => !/^UC[0-9A-Za-z_-]{22}$/.test(one))) return null;
  return new Set(channels).size === channels.length ? channels : null;
}
