import { isIPv4 } from "node:net";
import { forwardedFrom } from "../location/tailnet.js";

export function homeNetOf(openerHost: string): string | null {
  const parts = openerHost.split(":")[0].split(".");
  if (parts.length !== 4 || !isIPv4(parts.join("."))) return null;
  if (parts[0] === "172") return null;
  return `${parts[0]}.${parts[1]}.${parts[2]}.`;
}

export function cameFromHome(headers: Record<string, string | string[] | undefined>, homeNet: string | null): boolean {
  if (homeNet === null) return false;
  const from = forwardedFrom(headers["x-forwarded-for"]);
  if (from === null) return false;
  const plain = from.toLowerCase().startsWith("::ffff:") ? from.slice(7) : from;
  return isIPv4(plain) && plain.startsWith(homeNet);
}
