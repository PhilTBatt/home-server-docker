export const patchesJobs = ["patches-offer", "patches-undo", "patches-no"] as const;
export const proofJob = "patches-proof";
export const proofLine = /^[A-Za-z0-9_-]{1,700}$/;

export type PatchesJob = (typeof patchesJobs)[number];

export function isPatchesJob(job: string): boolean {
  return job === proofJob || (patchesJobs as readonly string[]).includes(job);
}
