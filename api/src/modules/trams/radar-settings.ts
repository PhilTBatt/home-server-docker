import type { TimetableSettings, TramSettings } from "./settings.js";

export type RadarFrom = "timetable" | "live";

export type TramRadarSettings = { from: RadarFrom };

export const radarChoices = ["off", "timetable", "live"] as const;

export function readTramRadar(env: Record<string, string | undefined>, live: TramSettings | null, timetable: TimetableSettings | null): { settings: TramRadarSettings | null; notAllowed: string[] } {
  const notAllowed: string[] = [];
  const value = (env.TRAM_RADAR ?? "").trim();
  if (value === "" || value === "off") return { settings: null, notAllowed };
  if (value !== "timetable" && value !== "live") {
    notAllowed.push("TRAM_RADAR (off, timetable or live)");
    return { settings: null, notAllowed };
  }
  if ((env.TRAM_TIMETABLE ?? "") !== "on") notAllowed.push(`TRAM_RADAR (${value} needs TRAM_TIMETABLE=on too: the stops and lines come from TfGM's timetable)`);
  if (value === "live" && (env.TRAMS ?? "") !== "on") notAllowed.push("TRAM_RADAR (live needs TRAMS=on and TFGM_KEY too; without a key use timetable)");
  if (notAllowed.length > 0 || timetable === null || (value === "live" && live === null)) return { settings: null, notAllowed };
  return { settings: { from: value }, notAllowed };
}
