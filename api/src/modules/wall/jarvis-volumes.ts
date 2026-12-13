export const jarvisVolumesKeptMs = 15 * 60_000;
export const volumesBodyLimit = 512;
export const volumeNames = ["voice", "alarm", "reminders"] as const;

export type VolumeName = (typeof volumeNames)[number];
export type ToldVolumes = { voice: number; alarm: number; reminders: number; quiet: boolean; defaults: VolumeName[] };
export type JarvisVolumesView = ({ state: "known"; ageMs: number } & ToldVolumes) | { state: "old" } | { state: "never" };
export type JarvisVolumes = {
  tell(body: unknown, at: number): { defaults: number; changed: boolean } | { refused: string };
  view(at: number): JarvisVolumesView;
};

export const jarvisVolumesShape = 'Send {"volumes": {"voice": 60, "alarm": 30, "reminders": 60, "quiet": false, "defaults": ["alarm"]}} and nothing else: three whole numbers from 0 to 100, quiet as true or false, and which of the three are still his defaults';
export const volumesNotTaken = { error: "Jarvis's volumes aren't taken while the Settings page is switched off: set SETTINGS_GENERAL to on in api/.env" };
export const volumesCallers = { error: "Only Jarvis's own token tells the hub his volumes: set JARVIS_API_TOKEN in api/.env and start him with bash host/jarvis.sh" };

const volumeKeys = [...volumeNames, "quiet", "defaults"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLevel(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && !Object.is(value, -0) && value >= 0 && value <= 100;
}

function isName(value: unknown): value is VolumeName {
  return typeof value === "string" && (volumeNames as readonly string[]).includes(value);
}

export function readJarvisVolumes(body: unknown): ToldVolumes | null {
  if (!isRecord(body) || Object.keys(body).length !== 1 || !isRecord(body.volumes)) return null;
  const told = body.volumes;
  const keys = Object.keys(told);
  if (keys.length !== volumeKeys.length || !volumeKeys.every((key) => Object.hasOwn(told, key))) return null;
  const { voice, alarm, reminders, quiet, defaults } = told;
  if (!isLevel(voice) || !isLevel(alarm) || !isLevel(reminders) || typeof quiet !== "boolean") return null;
  if (!Array.isArray(defaults) || !defaults.every(isName) || new Set(defaults).size !== defaults.length) return null;
  return { voice, alarm, reminders, quiet, defaults: volumeNames.filter((name) => defaults.includes(name)) };
}

export function createJarvisVolumes(keptMs = jarvisVolumesKeptMs): JarvisVolumes {
  let kept: { volumes: ToldVolumes; at: number } | null = null;
  let lapsed = false;
  return {
    tell(body, at) {
      const volumes = readJarvisVolumes(body);
      if (volumes === null) return { refused: jarvisVolumesShape };
      const changed = kept === null || JSON.stringify(kept.volumes) !== JSON.stringify(volumes);
      kept = { volumes, at };
      return { defaults: volumes.defaults.length, changed };
    },
    view(at) {
      if (kept !== null && at - kept.at > keptMs) {
        kept = null;
        lapsed = true;
      }
      if (kept === null) return { state: lapsed ? "old" : "never" };
      return { state: "known", ageMs: Math.max(0, at - kept.at), ...kept.volumes, defaults: [...kept.volumes.defaults] };
    },
  };
}
