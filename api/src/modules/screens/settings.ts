import { projectorTvId, readTvName, tvIdOf, type Tv } from "../projector/tvs.js";

export type ScreenKind = "projector" | "tv";
export type Calm = "lively" | "calm" | "dim";
export type ScreenProfile = { id: string; kind: ScreenKind; inches: number; calm: Calm };
export type ScreenSettings = { list: ScreenProfile[]; wall: string };

export const screenKinds: readonly ScreenKind[] = ["projector", "tv"];
export const calmLevels: readonly Calm[] = ["lively", "calm", "dim"];
export const fewestInches = 20;
export const mostInches = 300;
export const mostScreens = 5;

export const profilesHelp = `SCREEN_PROFILES (off, or up to ${mostScreens} screens as name:kind:inches:calm with commas between, like projector:projector:100:lively,front room:tv:55:calm: the name is projector or a TV's name from PROJECTOR_TVS, the kind projector or tv, the size a whole number of inches from ${fewestInches} to ${mostInches}, and calm lively, calm or dim, each screen once)`;

function readOne(entry: string, known: ReadonlySet<string>): ScreenProfile | null {
  const parts = entry.split(":").map((part) => part.trim());
  if (parts.length !== 4) return null;
  const [nameText, kindText, inchesText, calmText] = parts;
  const lower = nameText.toLowerCase().replace(/-/g, " ").replace(/ {2,}/g, " ");
  const id = lower === projectorTvId ? projectorTvId : (() => {
    const name = readTvName(lower);
    return name === null ? null : tvIdOf(name);
  })();
  if (id === null || !known.has(id)) return null;
  const kind = screenKinds.find((one) => one === kindText);
  const calm = calmLevels.find((one) => one === calmText);
  if (kind === undefined || calm === undefined || !/^[1-9]\d{1,2}$/.test(inchesText)) return null;
  const inches = Number(inchesText);
  if (inches < fewestInches || inches > mostInches) return null;
  return { id, kind, inches, calm };
}

export function readScreens(value: string, projectorOn: boolean, tvs: readonly Tv[], wall: string): { settings: ScreenSettings | null; notAllowed: string[] } {
  const text = value.trim();
  if (text === "" || text === "off") return { settings: null, notAllowed: [] };
  if (!projectorOn) return { settings: null, notAllowed: ["SCREEN_PROFILES (needs PROJECTOR=on too: a profile is for the projector or a TV the hub pairs with)"] };
  const entries = text.split(",");
  const known = new Set([projectorTvId, ...tvs.map((tv) => tv.id)]);
  const list = entries.length > mostScreens ? null : entries.map((entry) => readOne(entry, known));
  if (list === null || list.some((one) => one === null)) return { settings: null, notAllowed: [profilesHelp] };
  const profiles = list as ScreenProfile[];
  if (new Set(profiles.map((one) => one.id)).size !== profiles.length) return { settings: null, notAllowed: [profilesHelp] };
  return { settings: { list: profiles, wall }, notAllowed: [] };
}
