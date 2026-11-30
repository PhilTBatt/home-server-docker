export type ExplorerSettings = { on: boolean };

export const explorerFreshMs = 3 * 3_600_000;
export const explorerEveryMinutes = 60;
export const mostHeardDevices = 64;
export const mostServices = 24;
export const mostSsdpTypes = 16;
export const mostShownDevices = 40;
export const mostTextLength = 64;
export const keptTxtKeys = ["md", "fn", "ty", "am", "model", "product"] as const;

export const uses = ["cast", "speaker", "printer", "spotify", "media", "tv", "xbox", "other"] as const;
export type Use = (typeof uses)[number];

export const useNotes: Readonly<Record<Use, string>> = {
  cast: "Could cast to it: Google Cast or AirPlay",
  speaker: "Could play music on it",
  printer: "Could print to it, or read its ink and paper",
  spotify: "Could play Spotify on it, with Spotify Connect",
  media: "Could send it media, or browse its media (UPnP)",
  tv: "Could open apps on it: a TV launcher",
  xbox: "The Xbox: could show when it's on",
  other: "Heard from; no use known yet",
};
