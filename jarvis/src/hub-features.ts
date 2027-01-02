import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { errorOf, hubAsk, reasonOf } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { inTurn } from "./private-file.js";
import { pause } from "./wake.js";

const alwaysTold = ["reminders", "spotify", "talk", "wall", "modes", "trainAlerts", "projector"] as const;
const toldWhileOn = ["morning", "remindersLater", "sessions", "lockdown", "lists", "trackpad", "wallPins", "achievements", "deckbuilder", "timings", "privacy", "spend", "disruptions", "recapSunday", "patterns", "dogLog", "lights", "door", "printer", "emailReader", "driveMode", "jarvisDrives", "explainerFilms", "faultReports"] as const;
export const hubFeatureNames = [...alwaysTold, ...toldWhileOn] as const;
export type HubFeature = (typeof hubFeatureNames)[number];
export type HubFeatures = Record<(typeof alwaysTold)[number], boolean> & Partial<Record<(typeof toldWhileOn)[number], true>>;
export type FeaturesEvent = { kind: "features note"; line: string };

export const featuresPollMs = 60_000;
export const featuresFirstMs = 3_000;
export const hubFeaturesFile = fileURLToPath(new URL("../data/hub-features.json", import.meta.url));

const spoken: Record<HubFeature, string> = {
  reminders: "the hub's reminders",
  spotify: "Spotify",
  talk: "talking from his phone",
  wall: "the wall's screen",
  modes: "the hub's modes",
  trainAlerts: "the hub's train alerts",
  projector: "the projector",
  morning: "the hub's morning",
  remindersLater: "doing things for him later",
  sessions: "news of his Claude Code sessions",
  lockdown: "lockdown",
  lists: "his lists",
  trackpad: "next page, previous page and up a level on the wall",
  wallPins: "keeping a wall page up",
  achievements: "his achievements",
  deckbuilder: "his deckbuilder's runs",
  timings: "how long your answers take",
  privacy: "what the hub knows about him",
  spend: "what you cost",
  disruptions: "the heads-up about his commute",
  recapSunday: "the Sunday recap",
  patterns: "the habits the hub spots",
  dogLog: "the dog log",
  lights: "the room's lights",
  door: "the room's door",
  printer: "the 3D printer",
  emailReader: "reading his email",
  driveMode: "drive mode",
  jarvisDrives: "driving the robot himself",
  explainerFilms: "making films that show how something works",
  faultReports: "saving a report when he says something's wrong",
};

export function readHubFeatures(fields: Record<string, unknown>): HubFeatures | null {
  const read: Partial<HubFeatures> = {};
  for (const name of alwaysTold) {
    const value = name === "projector" && fields[name] === undefined ? false : fields[name];
    if (typeof value !== "boolean") return null;
    read[name] = value;
  }
  for (const name of toldWhileOn) if (fields[name] === true) read[name] = true;
  return read as HubFeatures;
}

export function hubFeaturesReader(token: string, url = hubApiUrl): (signal: AbortSignal) => Promise<HubFeatures> {
  return async (signal) => {
    const { status, fields } = await hubAsk("/system/features", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
    if (status !== 200) throw new Error(`the hub said: ${errorOf(fields, status)}`);
    const features = readHubFeatures(fields);
    if (features === null) throw new Error("the hub's list of switches couldn't be read");
    return features;
  };
}

export function featuresLine(features: HubFeatures | null, answered = true): string {
  if (features === null) return "hub switches: couldn't be read, so the live facts take the hub's reminders, Spotify, wall, modes and projector as on, and all that follows the hub's own switches as off, but for lockdown";
  return `hub switches${answered ? "" : ", going by its last answer since it couldn't be asked"}: ${hubFeatureNames.map((name) => `${name} ${features[name] === true ? "on" : "off"}`).join(", ")}`;
}

const onUntilKnown: readonly HubFeature[] = ["reminders", "spotify", "wall", "modes", "projector", "lockdown"];

export function changedFeatures(before: HubFeatures | null, now: HubFeatures | null, relevant: readonly HubFeature[]): HubFeature[] {
  if (now === null) return [];
  return relevant.filter((name) => (before === null ? onUntilKnown.includes(name) : before[name] === true) !== (now[name] === true));
}

export function featuresChangeLine(changed: readonly HubFeature[], now: HubFeatures): string | null {
  if (changed.length === 0) return null;
  const said = changed.map((name) => `${spoken[name]} ${now[name] ? "now on" : "now off"}`);
  return `[From your own code: since this chat started, the hub's switches changed: ${said.join(", ")}. Go by this over what your live facts say about them.${changed.some((name) => now[name]) ? " What has only just come on is yours to use from the next new chat." : ""}]`;
}

export function withFactsChange(message: string, line: string | null): string {
  return line === null ? message : `${message}\n\n${line}`;
}

export type FeatureStore = { read(): Promise<HubFeatures | null>; save(features: HubFeatures): Promise<void> };

export function keptFeatures(file = hubFeaturesFile): FeatureStore {
  return {
    async read() {
      try {
        const kept = JSON.parse(await readFile(file, "utf8")) as unknown;
        return typeof kept === "object" && kept !== null && !Array.isArray(kept) ? readHubFeatures(kept as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    },
    save: (features) =>
      inTurn(file, async () => {
        await mkdir(dirname(file), { recursive: true, mode: 0o700 });
        const next = `${file}.new`;
        await writeFile(next, `${JSON.stringify(features)}\n`, { mode: 0o600 });
        await chmod(next, 0o600);
        await rename(next, file);
      }),
  };
}

export type FeatureWatch = {
  first(signal: AbortSignal): Promise<void>;
  again(signal: AbortSignal): Promise<void>;
  answered(): boolean;
  latest(): HubFeatures | null;
  events: AsyncIterable<FeaturesEvent>;
};

export type FeatureWatchDeps = { read: (signal: AbortSignal) => Promise<HubFeatures>; signal: AbortSignal; kept?: FeatureStore; pollMs?: number; firstMs?: number; wait?: (ms: number, signal: AbortSignal) => Promise<void> };

export function featuresUnreachableNote(why: string): string {
  return `hub switches: couldn't ask the hub (${why}), so keeping the last ones and trying again every minute`;
}

export function watchHubFeatures(deps: FeatureWatchDeps): FeatureWatch {
  const wait = deps.wait ?? pause;
  let latest: HubFeatures | null = null;
  let noted: HubFeatures | null = null;
  let answered = false;
  let saved = "";
  let failing: string | null = null;
  const learn = async (signal: AbortSignal): Promise<HubFeatures> => {
    const now = await deps.read(signal);
    latest = now;
    answered = true;
    const text = JSON.stringify(now);
    if (deps.kept !== undefined && text !== saved) {
      await deps.kept.save(now).then(
        () => (saved = text),
        () => {},
      );
    }
    return now;
  };
  const soon = (signal: AbortSignal) => AbortSignal.any([signal, deps.signal, AbortSignal.timeout(deps.firstMs ?? featuresFirstMs)]);
  async function* events(): AsyncGenerator<FeaturesEvent> {
    while (!deps.signal.aborted) {
      await wait(deps.pollMs ?? featuresPollMs, deps.signal).catch(() => {});
      if (deps.signal.aborted) return;
      try {
        const now = await learn(deps.signal);
        const changed = changedFeatures(noted, now, hubFeatureNames);
        noted = now;
        if (failing !== null || changed.length > 0) yield { kind: "features note", line: featuresLine(now) };
        failing = null;
      } catch (error) {
        if (deps.signal.aborted) return;
        const why = featuresUnreachableNote(reasonOf(error));
        if (why !== failing) yield { kind: "features note", line: why };
        failing = why;
      }
    }
  }
  return {
    async first(signal) {
      latest = (await deps.kept?.read()) ?? null;
      saved = latest === null ? "" : JSON.stringify(latest);
      await learn(soon(signal)).catch((error: unknown) => (failing = featuresUnreachableNote(reasonOf(error))));
      noted = latest;
    },
    async again(signal) {
      await learn(soon(signal)).catch(() => {});
    },
    answered: () => answered,
    latest: () => latest,
    events: events(),
  };
}

export function relevantFeatures(settings: { guest: boolean; reminders: boolean; hubActions: boolean; musicChanges: boolean; wall: boolean; modes: boolean; projector?: boolean; follows?: readonly HubFeature[] }): HubFeature[] {
  if (settings.guest) return settings.wall ? ["wall"] : [];
  const wanted: Partial<Record<HubFeature, boolean>> = {
    reminders: settings.reminders || settings.hubActions,
    spotify: settings.hubActions && settings.musicChanges,
    wall: settings.wall,
    modes: settings.modes,
    projector: settings.projector === true,
  };
  return hubFeatureNames.filter((name) => wanted[name] === true || settings.follows?.includes(name) === true);
}

export function factsTold(written: HubFeatures | null): { line(now: HubFeatures | null, relevant: readonly HubFeature[]): string | null } {
  let told = written;
  return {
    line(now, relevant) {
      if (now === null) return null;
      const changed = changedFeatures(told, now, relevant);
      if (changed.length === 0) return null;
      told = now;
      return featuresChangeLine(changed, now);
    },
  };
}
