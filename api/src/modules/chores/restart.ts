import { readFile } from "node:fs/promises";
import type { Chores, ChoreLog, ChoreResult } from "./chores.js";

export type RestartApp = { service: string; name: string };
export const restartApps: readonly RestartApp[] = [
  { service: "homepage", name: "Homepage" },
  { service: "kuma", name: "Uptime Kuma" },
  { service: "jellyfin", name: "Jellyfin" },
  { service: "qbittorrent", name: "qBittorrent" },
  { service: "prowlarr", name: "Prowlarr" },
  { service: "sonarr", name: "Sonarr" },
  { service: "radarr", name: "Radarr" },
  { service: "byparr", name: "Byparr" },
  { service: "seerr", name: "Seerr" },
  { service: "beszel", name: "Beszel" },
  { service: "beszel-agent", name: "Beszel’s agent" },
];
export const neverRestarted = ["api", "caddy", "adguard", "mcp", "jarvis", "kokoro", "piper", "ears", "whisper", "openwakeword", "openscad", "blender", "robots", "look", "look-tunnel"] as const;
export const canJob = "runner-can";
export const restartJobPattern = /^restart-([a-z0-9-]{2,30})$/;
export const mostCanBytes = 2_048;
export const canFirstMs = 90_000;
export const canAgainMs = [10 * 60_000, 60 * 60_000, 12 * 60 * 60_000] as const;
export const canKeepMs = 6 * 60 * 60_000;
export const canFreshMs = 24 * 60 * 60_000;
export const canLookMs = 2_000;
export const canWaitMs = 20_000;
export const canAskGapMs = 60_000;
export const restartLookMs = 2_000;
export const restartWaitMs = 7 * 60_000;
export const keptGoneMs = 30 * 60_000;

export const restartWhys = {
  off: "Restarting apps needs dev chores: set CHORES to on in api/.env",
  notSetUp: "Restarting apps isn't set up yet: the server's runner has to be installed again, once, by hand (README, Restarting an app)",
  list: "Send { \"apps\": [...] } with 1 to 11 different apps, each one GET /restart lists",
  guest: "In guest mode nothing on the server is restarted",
  locked: "The hub is locked down, so nothing is restarted",
  going: "A restart is still going: one lot at a time",
  gone: "The runner's answer was lost",
  slow: "It took too long",
  afterSlow: "The one before it took too long, so this one wasn't tried",
} as const;

export function canLookIn(turn: number): number {
  return turn < 0 ? canKeepMs : turn === 0 ? canFirstMs : canAgainMs[Math.min(turn - 1, canAgainMs.length - 1)];
}

export type RestartState = "waiting" | "restarting" | "back" | "failed" | "not done";
export type RestartRow = RestartApp & { state: RestartState; why: string | null; endedAt: string | null };
export type DownTile = { id: string; state: string; line: string };
export type RestartAsked = { apps: RestartRow[] };
export type RestartRefused = { refused: string; status: 400 | 404 | 409 | 423 | 500 };
export type RestartView = { ready: boolean; why: string | null; apps: readonly RestartApp[]; down: RestartApp[] | null; downElsewhere: string[]; last: RestartRow[] };
export type Restarts = {
  canRestart(down?: readonly string[]): boolean;
  setUp(): boolean;
  refresh(now?: Date): Promise<boolean>;
  ask(apps: unknown, now?: Date): Promise<RestartAsked | RestartRefused>;
  view(): Promise<RestartView>;
  settled(): Promise<void>;
  start(): void;
  stop(): void;
};

export function restartAppOf(service: string): RestartApp | null {
  return restartApps.find((one) => one.service === service) ?? null;
}

export function restartJobOf(service: string): string {
  return `restart-${service}`;
}

export function isRestartJob(job: string): boolean {
  if (job === canJob) return true;
  const match = restartJobPattern.exec(job);
  return match !== null && restartAppOf(match[1]) !== null;
}

export function readCan(text: string): { at: number; apps: string[] } | null {
  if (text.length > mostCanBytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const { at, restart } = parsed as Record<string, unknown>;
  if (typeof at !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(at) || !Number.isFinite(Date.parse(at)) || !Array.isArray(restart)) return null;
  return { at: Date.parse(at), apps: restart.filter((one): one is string => typeof one === "string" && restartAppOf(one) !== null) };
}

export function appsAsked(value: unknown): RestartApp[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > restartApps.length || new Set(value).size !== value.length) return null;
  const apps = value.map((one) => (typeof one === "string" ? restartAppOf(one) : null));
  return apps.every((one): one is RestartApp => one !== null) ? apps : null;
}

export function downNow(tiles: readonly DownTile[] | null): { down: RestartApp[] | null; elsewhere: string[] } {
  if (tiles === null) return { down: null, elsewhere: [] };
  const bad = tiles.filter((tile) => tile.state === "problem").map((tile) => tile.id);
  return { down: restartApps.filter((one) => bad.includes(one.service)), elsewhere: bad.filter((id) => restartAppOf(id) === null) };
}

export function createRestarts(options: {
  chores: Chores;
  canPath: string;
  actsOn: () => boolean;
  guest: () => boolean;
  locked: () => boolean;
  tiles?: () => Promise<readonly DownTile[] | null>;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  log?: ChoreLog;
}): Restarts {
  const clock = options.now ?? (() => new Date());
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((done) => void setTimeout(done, ms).unref()));
  let can: { at: number; apps: string[] } | null = null;
  let oldAt = 0;
  let askedAt = 0;
  let asking: Promise<boolean> | null = null;
  let rows: RestartRow[] = [];
  let going: Promise<void> | null = null;
  let timer: NodeJS.Timeout | null = null;
  let stopped = false;

  const setUp = () => can !== null && can.apps.length > 0 && can.at >= oldAt && clock().getTime() - can.at <= canFreshMs;
  const shut = () => (options.locked() ? restartWhys.locked : options.guest() ? restartWhys.guest : null);

  async function look(): Promise<void> {
    const text = await readFile(options.canPath, "utf8").catch(() => null);
    can = text === null ? null : readCan(text);
  }

  async function ended(id: string, mostMs: number, gapMs: number): Promise<ChoreResult | null> {
    for (let waited = 0; ; waited += gapMs) {
      const found = await options.chores.result(id, clock());
      if (found === null || (found.state !== "waiting" && found.state !== "running")) return found;
      if (waited >= mostMs) return found;
      await sleep(gapMs);
    }
  }

  function tooOld(result: ChoreResult | null): boolean {
    return result?.state === "refused" && result.why === "that job isn't on the runner's list";
  }

  async function askWhat(now: Date): Promise<boolean> {
    askedAt = now.getTime();
    const asked = await options.chores.request(canJob, now);
    if (!("refused" in asked)) {
      const result = await ended(asked.id, canWaitMs, canLookMs);
      if (tooOld(result)) oldAt = clock().getTime();
    }
    await look();
    return setUp();
  }

  async function refresh(now = clock()): Promise<boolean> {
    await look();
    if (shut() !== null) return setUp();
    asking ??= askWhat(now).finally(() => {
      asking = null;
    });
    return asking;
  }

  async function one(row: RestartRow): Promise<boolean> {
    const end = (state: RestartState, why: string | null, silent = false) => {
      row.state = state;
      row.why = why;
      row.endedAt = clock().toISOString();
      options.log?.info?.({ app: row.service, state }, "a restart ended");
      return silent;
    };
    for (let waited = 0; ; waited += restartLookMs) {
      const no = shut();
      if (no !== null) return end("not done", no);
      const asked = await options.chores.request(restartJobOf(row.service), clock());
      if ("refused" in asked) {
        if (asked.status !== 409 || waited >= restartWaitMs) return end("not done", asked.refused);
        await sleep(restartLookMs);
        continue;
      }
      row.state = "restarting";
      const result = await ended(asked.id, restartWaitMs, restartLookMs);
      if (result === null) return end("failed", restartWhys.gone);
      if (result.state === "waiting" || result.state === "running") return end("failed", restartWhys.slow, true);
      if (result.state === "done") return end(result.exit === 0 ? "back" : "failed", result.exit === 0 ? null : result.timedOut === true ? restartWhys.slow : "It didn't come back up");
      if (tooOld(result)) oldAt = clock().getTime();
      return end(result.state === "refused" || result.state === "dropped" ? "not done" : "failed", tooOld(result) ? restartWhys.notSetUp : (result.why ?? restartWhys.slow));
    }
  }

  async function run(): Promise<void> {
    let silent = false;
    for (const row of rows) {
      if (silent) Object.assign(row, { state: "not done", why: restartWhys.afterSlow, endedAt: clock().toISOString() });
      else silent = await one(row).catch(() => (Object.assign(row, { state: "failed", why: restartWhys.gone, endedAt: clock().toISOString() }), false));
    }
  }

  function shownRows(): RestartRow[] {
    const newest = Math.max(0, ...rows.map((row) => (row.endedAt === null ? Number.POSITIVE_INFINITY : Date.parse(row.endedAt))));
    return clock().getTime() - newest > keptGoneMs ? [] : rows.map((row) => ({ ...row }));
  }

  function plan(turn: number): void {
    timer = setTimeout(() => {
      void refresh()
        .catch(() => false)
        .then((ready) => {
          if (!stopped) plan(ready ? -1 : Math.max(turn, 0) + 1);
        });
    }, canLookIn(turn));
    timer.unref();
  }

  return {
    setUp,
    canRestart(down) {
      if (!setUp() || shut() !== null || !options.actsOn()) return false;
      return down === undefined || (down.length > 0 && down.every((service) => can?.apps.includes(service) === true));
    },
    refresh,
    async ask(value, now = clock()) {
      const apps = appsAsked(value);
      if (apps === null) return { refused: restartWhys.list, status: 400 };
      const no = shut();
      if (no !== null) return { refused: no, status: options.locked() ? 423 : 409 };
      if (going !== null) return { refused: restartWhys.going, status: 409 };
      await look();
      if (!setUp() && now.getTime() - askedAt >= canAskGapMs) await refresh(now);
      if (!setUp() || !apps.every((app) => can?.apps.includes(app.service))) return { refused: restartWhys.notSetUp, status: 409 };
      if (going !== null) return { refused: restartWhys.going, status: 409 };
      rows = apps.map((app) => ({ ...app, state: "waiting" as const, why: null, endedAt: null }));
      options.log?.info?.({ apps: apps.length }, "a restart was asked for");
      going = run().finally(() => {
        going = null;
      });
      return { apps: rows.map((row) => ({ ...row })) };
    },
    async view() {
      await look();
      const ready = setUp();
      const { down, elsewhere } = downNow((await options.tiles?.().catch(() => null)) ?? null);
      return { ready, why: shut() ?? (ready ? null : restartWhys.notSetUp), apps: restartApps, down, downElsewhere: elsewhere, last: shownRows() };
    },
    settled: async () => {
      await going;
    },
    start() {
      stopped = false;
      void look();
      plan(0);
    },
    stop() {
      stopped = true;
      if (timer !== null) clearTimeout(timer);
    },
  };
}
