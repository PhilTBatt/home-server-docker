export type KumaSource = { state: "ok" | "off" | "failed"; why: string | null };
export type MonitorState = "up" | "down" | "pending" | "maintenance" | "unknown";
export type KumaMonitor = { id: number; name: string; group: string; type: string; state: MonitorState; pingMs: number | null; uptime24: number | null; seenAt: string | null };
export type KumaRead = { source: KumaSource; title: string | null; monitors: KumaMonitor[]; up: number; down: number; pending: number; maintenance: number; unknown: number; incident: string | null; dropped: number };
export type Kuma = { read(): Promise<KumaRead> };
