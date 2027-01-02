export const useJobs = { memory: "memory-use", disk: "disk-use" } as const;
export const useLimitSeconds: Readonly<Record<string, number>> = { "memory-use": 30, "disk-use": 120 };
export type Use = keyof typeof useJobs;
export const uses: readonly Use[] = ["memory", "disk"];

export function isUseJob(job: string): boolean {
  return job === useJobs.memory || job === useJobs.disk;
}
