import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { digestPattern, watchedImage } from "./images.js";

export const defaultDigestsPath = "/chores/results/image-digests.json";
export const mostDigestsBytes = 8192;

export type Running = { checkedAt: string; running: Record<string, string | null>; pinned: string[] };

export const digestsWhys = {
  notYet: "The runner hasn't written the running digests yet: is home-hub-runner@<user>.path enabled?",
  notFile: "The running digests aren't a plain file",
  tooBig: "The running digests file is too big",
  odd: "The running digests file wasn't what the hub expected",
  unreadable: "The hub couldn't read the running digests file",
} as const;

export class DigestsFailed extends Error {}

const isoPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

export function readRunning(text: string): Running {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new DigestsFailed(digestsWhys.odd);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new DigestsFailed(digestsWhys.odd);
  const fields = parsed as Record<string, unknown>;
  if (typeof fields.checkedAt !== "string" || !isoPattern.test(fields.checkedAt) || !Number.isFinite(Date.parse(fields.checkedAt))) throw new DigestsFailed(digestsWhys.odd);
  const given = fields.running;
  if (typeof given !== "object" || given === null || Array.isArray(given)) throw new DigestsFailed(digestsWhys.odd);
  const running: Record<string, string | null> = {};
  for (const [service, digest] of Object.entries(given as Record<string, unknown>)) {
    if (watchedImage(service) === null) continue;
    if (digest !== null && (typeof digest !== "string" || !digestPattern.test(digest))) throw new DigestsFailed(digestsWhys.odd);
    running[service] = digest;
  }
  const listed = fields.pinned === undefined ? [] : fields.pinned;
  if (!Array.isArray(listed)) throw new DigestsFailed(digestsWhys.odd);
  const pinned: string[] = [];
  for (const service of listed) {
    if (typeof service !== "string") throw new DigestsFailed(digestsWhys.odd);
    if (watchedImage(service) !== null && !pinned.includes(service)) pinned.push(service);
  }
  return { checkedAt: new Date(fields.checkedAt).toISOString(), running, pinned };
}

export async function readDigestsFile(path: string): Promise<Running> {
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new DigestsFailed(digestsWhys.notYet);
    throw new DigestsFailed(digestsWhys.unreadable);
  }
  try {
    const facts = await handle.stat();
    if (!facts.isFile()) throw new DigestsFailed(digestsWhys.notFile);
    if (facts.size > mostDigestsBytes) throw new DigestsFailed(digestsWhys.tooBig);
    const buffer = Buffer.alloc(mostDigestsBytes + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > mostDigestsBytes) throw new DigestsFailed(digestsWhys.tooBig);
    return readRunning(buffer.subarray(0, bytesRead).toString("utf8"));
  } catch (error) {
    if (error instanceof DigestsFailed) throw error;
    throw new DigestsFailed(digestsWhys.unreadable);
  } finally {
    await handle.close().catch(() => undefined);
  }
}
