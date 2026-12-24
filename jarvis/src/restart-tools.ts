export const restartReadTools = ["get_restarts"];
export const restartActionTools = ["restart_apps"];
export const restartNames: Readonly<Record<string, string>> = { homepage: "Homepage", kuma: "Uptime Kuma", jellyfin: "Jellyfin", qbittorrent: "qBittorrent", prowlarr: "Prowlarr", sonarr: "Sonarr", radarr: "Radarr", byparr: "Byparr", seerr: "Seerr", beszel: "Beszel", "beszel-agent": "Beszel's agent" };

export function restartsAsked(input: unknown): string[] | null {
  const fields = typeof input === "object" && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const { apps } = fields;
  if (Object.keys(fields).length !== 1 || !Array.isArray(apps) || apps.length === 0 || new Set(apps).size !== apps.length) return null;
  return apps.every((app): app is string => typeof app === "string" && Object.hasOwn(restartNames, app)) ? apps.map((app) => restartNames[app]) : null;
}

export function restartText(input: unknown): string {
  const names = restartsAsked(input);
  if (names === null) return "restart something the hub won't restart";
  return `restart ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`}, which stops ${names.length === 1 ? "it" : "each"} for a minute`;
}
