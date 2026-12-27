import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";

export const saveKeyHeader = "save-key";
export const saveKeyBad = { error: "The page's save key has to be 32 characters, each 0 to 9 or a to f, so nothing was saved" };
export const sentAgainMs = 24 * 60 * 60_000;

export function saveIdOf(request: { caller: string; headers: Readonly<Record<string, unknown>> }, characters: number): string | null | undefined {
  const given = request.headers[saveKeyHeader];
  if (given === undefined || request.caller !== "login") return undefined;
  if (typeof given !== "string" || !/^[0-9a-f]{32}$/.test(given)) return null;
  return createHash("sha256").update(`save ${given}`).digest("hex").slice(0, characters);
}

export function sentLately(at: string, now: number): boolean {
  return Math.abs(now - Date.parse(at)) < sentAgainMs;
}

async function digestOf(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const piece of createReadStream(path)) hash.update(piece as Buffer);
  return hash.digest("hex");
}

export async function sameBytes(one: string, other: string): Promise<boolean> {
  return (await digestOf(one)) === (await digestOf(other));
}
