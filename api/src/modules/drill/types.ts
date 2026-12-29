export const drillSteps = ["started", "settings", "repository", "list", "pick", "restore", "compare"] as const;
export type DrillStep = (typeof drillSteps)[number];
export type DrillSource = { state: "ok" | "off" | "failed"; why: string | null };
export type DrillRead = { source: DrillSource; checkedAt: string | null; result: "pass" | "fail" | null; bytes: number | null; step: DrillStep | null; stale: boolean };
export type Drill = { read(): Promise<DrillRead>; problems(): DrillProblem[] };
export type DrillProblem = { code: "backup-drill-failed" | "backup-drill-stale" | "backup-drill-unread"; message: string };
