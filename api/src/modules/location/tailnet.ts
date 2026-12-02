import { isIPv4, isIPv6 } from "node:net";

function plainAddress(text: string): string {
  return text.toLowerCase().startsWith("::ffff:") && isIPv4(text.slice(7)) ? text.slice(7) : text;
}

export function tailnetAddress(text: string): boolean {
  const plain = plainAddress(text);
  if (isIPv4(plain)) {
    const [a, b] = plain.split(".").map(Number);
    return a === 100 && b >= 64 && b <= 127;
  }
  if (!isIPv6(plain)) return false;
  const groups = expandedV6(plain);
  return groups !== null && groups[0] === 0xfd7a && groups[1] === 0x115c && groups[2] === 0xa1e0;
}

function expandedV6(text: string): number[] | null {
  if (text.includes(".") || text.includes("%")) return null;
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] === "" ? [] : halves[0].split(":");
  const tail = halves.length === 2 && halves[1] !== "" ? halves[1].split(":") : [];
  const fill = 8 - head.length - tail.length;
  if (halves.length === 1 ? fill !== 0 : fill < 1) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? fill : 0).fill("0"), ...tail].map((group) => (/^[0-9a-f]{1,4}$/i.test(group) ? parseInt(group, 16) : NaN));
  return groups.some(Number.isNaN) ? null : groups;
}

export function forwardedFrom(header: string | string[] | undefined): string | null {
  if (header === undefined) return null;
  const joined = Array.isArray(header) ? header.join(",") : header;
  const hops = joined.split(",").map((hop) => hop.trim());
  const nearest = hops[hops.length - 1];
  return nearest === undefined || nearest === "" ? null : nearest;
}

export function lanAddress(text: string, lan: string): boolean {
  const plain = plainAddress(text);
  return isIPv4(plain) && plain.startsWith(lan);
}

export function cameOverTailnet(headers: Record<string, string | string[] | undefined>, lan?: string): boolean {
  const from = forwardedFrom(headers["x-forwarded-for"]);
  return from !== null && (tailnetAddress(from) || (lan !== undefined && lanAddress(from, lan)));
}
