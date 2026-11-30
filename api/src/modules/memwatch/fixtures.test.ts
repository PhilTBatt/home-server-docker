import type { BeszelContainer, BeszelHost, BeszelRead } from "../beszel/types.js";

export const seenAt = "2026-11-28T11:59:40.000Z";

export function host(more: Partial<BeszelHost> = {}): BeszelHost {
  return { name: "your-server", status: "up", cpu: 12, memoryPct: 71.26, diskPct: 61, load: [0.5, 0.4, 0.3], hottest: null, temperatures: [], uptimeSeconds: 86_400, updates: null, agent: "0.21.2", seenAt, swap: { totalMB: 4096, usedMB: 1024 }, ...more };
}

export function box(name: string, memoryMB: number | null): BeszelContainer {
  return { name, health: "none", status: "Up 3 hours", cpu: 1, memoryMB, image: "example/image:1", seenAt };
}

export function beszelRead(more: Partial<BeszelRead> = {}): BeszelRead {
  return { source: { state: "ok", why: null }, host: host(), containers: [box("jellyfin", 1240.55), box("api", 140.4), box("caddy", 40), box("speech", 900)], dropped: 0, stale: 0, ...more };
}
