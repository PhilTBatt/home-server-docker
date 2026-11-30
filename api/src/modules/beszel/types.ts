export type SourceState = { state: "ok" | "off" | "failed"; why: string | null };
export type ContainerHealth = "none" | "starting" | "healthy" | "unhealthy";
export type BeszelContainer = { name: string; health: ContainerHealth; status: string; cpu: number | null; memoryMB: number | null; image: string; seenAt: string };
export type Temperature = { sensor: string; celsius: number };
export type Swap = { totalMB: number; usedMB: number };
export type BeszelHost = { name: string; status: "up" | "down" | "paused" | "pending" | "other"; cpu: number | null; memoryPct: number | null; diskPct: number | null; load: [number, number, number] | null; hottest: Temperature | null; temperatures: Temperature[]; uptimeSeconds: number | null; updates: { total: number; security: number | null } | null; agent: string | null; seenAt: string | null; swap?: Swap | null };
export type BeszelRead = { source: SourceState; host: BeszelHost | null; containers: BeszelContainer[]; dropped: number; stale: number };
export type Beszel = { read(): Promise<BeszelRead> };
