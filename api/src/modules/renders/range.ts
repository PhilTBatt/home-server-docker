import type { FilePart } from "../workshop/files.js";

export function byteRange(header: unknown, bytes: number): FilePart | "outside" | null {
  const asked = typeof header === "string" ? /^bytes=(\d{0,15})-(\d{0,15})$/.exec(header.trim()) : null;
  if (asked === null || (asked[1] === "" && asked[2] === "")) return null;
  const [, first = "", last = ""] = asked;
  if (first === "") return Number(last) === 0 ? "outside" : { start: Math.max(0, bytes - Number(last)), end: bytes - 1 };
  const start = Number(first);
  if (last !== "" && Number(last) < start) return null;
  return start >= bytes ? "outside" : { start, end: last === "" ? bytes - 1 : Math.min(Number(last), bytes - 1) };
}
