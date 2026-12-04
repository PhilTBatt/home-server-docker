import { hubAsk } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";

export type MapMarksFacts = "places" | "public";

export async function mapMarksOn(token: string, signal: AbortSignal, url = hubApiUrl): Promise<boolean> {
  try {
    return (await hubAsk("/wall/map/marks", { headers: { Authorization: `Bearer ${token}` } }, signal, url)).status === 200;
  } catch {
    return false;
  }
}

export function mapMarksFact(marks: MapMarksFacts): string {
  const own = marks === "places" ? "Name his own places (home, work, anywhere he goes) only by the names get_places gives, as place: the hub finds where they are itself, so never give a position for one of them." : "His own places can't go on it: you're not given them, so never give where his home, work or anywhere he goes is.";
  return `You can put pins, labels, routes and areas on the wall's map with show_on_map, which opens the map for two minutes for anyone in the room to see, and take them off with clear_map. ${own} Give lon and lat only for public places you name and are sure of, inside the UK. Neither needs his yes; use it when seeing places on a map would help, and say you've put it up.`;
}
