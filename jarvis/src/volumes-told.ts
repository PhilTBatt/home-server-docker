import { hubApiUrl } from "./hub-tools.js";
import { levelFor, volumeKinds, type VolumeKind, type VolumeStore, type Volumes } from "./volumes.js";

export const volumesEveryMs = 5 * 60_000;
export const volumesTimeoutMs = 5_000;

export const toldNames = { answers: "voice", morning: "alarm", alerts: "reminders" } as const satisfies Record<VolumeKind, string>;
export type ToldName = (typeof toldNames)[VolumeKind];
export type ToldVolumes = { voice: number; alarm: number; reminders: number; quiet: boolean; defaults: ToldName[] };
export type VolumesSend = (told: ToldVolumes, signal: AbortSignal) => Promise<void>;
export type VolumesTeller = { now(volumes: Volumes): void; close(): void };

export const volumesNotTakenWhy = "the hub isn't taking them, which needs WALL and SETTINGS_GENERAL on in api/.env and an API as new as Jarvis";
export const volumesOwnTokenWhy = "the hub only takes them from his own token, so set JARVIS_API_TOKEN in api/.env and start him with bash host/jarvis.sh";

export function toldOf(volumes: Volumes, usual: number): ToldVolumes {
  return {
    voice: levelFor(volumes, "answers", usual),
    alarm: levelFor(volumes, "morning", usual),
    reminders: levelFor(volumes, "alerts", usual),
    quiet: volumes.quiet,
    defaults: volumeKinds.filter((kind) => volumes[kind] === null).map((kind) => toldNames[kind]),
  };
}

export function volumesToHub(token: string, url = hubApiUrl): VolumesSend {
  return async (told, signal) => {
    const response = await fetch(`${url}/wall/jarvis/volumes`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ volumes: told }), redirect: "error", signal });
    await response.body?.cancel().catch(() => {});
    if (response.status === 404) throw new Error(volumesNotTakenWhy);
    if (response.status === 403) throw new Error(volumesOwnTokenWhy);
    if (response.status === 401) throw new Error("the hub refused his token");
    if (response.status === 400) throw new Error("the hub didn't take them, so the API and Jarvis may be from different updates");
    if (response.status !== 200) throw new Error(`the hub answered ${response.status}`);
  };
}

export function watchedVolumes(store: VolumeStore, seen: (volumes: Volumes) => void): VolumeStore {
  return {
    async load() {
      const volumes = await store.load();
      seen(volumes);
      return volumes;
    },
    async save(volumes) {
      seen(volumes);
      await store.save(volumes);
    },
  };
}

export function tellHubVolumes(options: { send: VolumesSend; usual: number; note: (line: string) => void; everyMs?: number; timeoutMs?: number }): VolumesTeller {
  const every = options.everyMs ?? volumesEveryMs;
  const closing = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let latest: Volumes | null = null;
  let sending = false;
  let again = false;
  let failing: string | null = null;
  const once = async (): Promise<void> => {
    if (latest === null || closing.signal.aborted) return;
    if (sending) {
      again = true;
      return;
    }
    sending = true;
    again = false;
    if (timer !== undefined) clearTimeout(timer);
    try {
      await options.send(toldOf(latest, options.usual), AbortSignal.any([closing.signal, AbortSignal.timeout(options.timeoutMs ?? volumesTimeoutMs)]));
      if (failing !== null) options.note("told the hub his volumes again, for the Settings page");
      failing = null;
    } catch (error) {
      if (!closing.signal.aborted) {
        const why = error instanceof Error && error.name !== "TimeoutError" ? error.message : "the hub didn't answer in time";
        const minutes = Math.max(1, Math.round(every / 60_000));
        if (why !== failing) options.note(`couldn't tell the hub his volumes for the Settings page: ${why}; trying again every ${minutes === 1 ? "minute" : `${minutes} minutes`}`);
        failing = why;
      }
    }
    sending = false;
    if (closing.signal.aborted) return;
    if (again) return once();
    timer = setTimeout(() => void once(), every);
  };
  return {
    now(volumes) {
      latest = volumes;
      void once();
    },
    close() {
      closing.abort();
      if (timer !== undefined) clearTimeout(timer);
    },
  };
}
