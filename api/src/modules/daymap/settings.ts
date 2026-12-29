export type DayMapSettings = { on: true; wall: boolean; music: boolean };

export function readDayMap(env: Record<string, string | undefined>, others: { location: boolean; wall: boolean; spotify: boolean }): { settings: DayMapSettings | null; notAllowed: string[] } {
  const notAllowed: string[] = [];
  const onOrOff = (name: string): boolean => {
    const text = env[name] ?? "";
    if (text !== "" && text !== "off" && text !== "on") notAllowed.push(`${name} (off or on)`);
    return text === "on";
  };
  const on = onOrOff("DAY_MAP");
  const wall = onOrOff("WALL_DAY_MAP");
  const music = onOrOff("DAY_MAP_MUSIC");
  if (on && !others.location) notAllowed.push("DAY_MAP (on needs LOCATION=on too, since the map is drawn from the trail)");
  if (wall && !on) notAllowed.push("WALL_DAY_MAP (on needs DAY_MAP=on too)");
  if (wall && !others.wall) notAllowed.push("WALL_DAY_MAP (on needs WALL_TOKEN set too)");
  if (music && !on) notAllowed.push("DAY_MAP_MUSIC (on needs DAY_MAP=on too)");
  if (music && !others.spotify) notAllowed.push("DAY_MAP_MUSIC (on needs SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI set too, since the songs come from Spotify's recently played)");
  if (!on || notAllowed.length > 0) return { settings: null, notAllowed };
  return { settings: { on: true, wall, music }, notAllowed };
}
