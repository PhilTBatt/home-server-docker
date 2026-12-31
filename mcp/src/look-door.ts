import { createHash, timingSafeEqual } from "node:crypto";
import { BlockList, isIPv4 } from "node:net";

export const claudeRanges = [
  ["160.79.104.0", 21],
  ["153.61.208.0", 20],
] as const;

export type Verdict = "in" | "nowhere" | "address" | "key";
export type Knock = { path: string; from: string | string[] | undefined; authorization: string | undefined };

const allowed = new BlockList();
for (const [net, bits] of claudeRanges) allowed.addSubnet(net, bits, "ipv4");

export function fromClaude(from: string | string[] | undefined): boolean {
  if (typeof from !== "string") return false;
  const address = from.startsWith("::ffff:") ? from.slice("::ffff:".length) : from;
  return isIPv4(address) && allowed.check(address, "ipv4");
}

export function keyFits(authorization: string | undefined, keyHash: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(keyHash)) return false;
  if (authorization === undefined || !authorization.startsWith("Bearer ")) return false;
  const given = createHash("sha256").update(authorization.slice("Bearer ".length)).digest();
  return timingSafeEqual(given, Buffer.from(keyHash, "hex"));
}

export function judge(knock: Knock, readKeyHash: () => string, path = "/mcp"): Verdict {
  if (knock.path !== path) return "nowhere";
  if (!fromClaude(knock.from)) return "address";
  return keyFits(knock.authorization, readKeyHash()) ? "in" : "key";
}
