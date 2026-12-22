import { hmsWords, printErrorWords } from "./errors-table.js";

export type FaultLevel = "fatal" | "serious" | "common" | "info" | "unknown";
export type Fault = { kind: "hms" | "print"; code: string; text: string; known: boolean; level: FaultLevel; link: string | null };

export const noWords = "The printer reports a fault the hub doesn't have words for";
export const wikiBase = "https://wiki.bambulab.com/en/x1/troubleshooting/hmscode/";
export const verificationFailed = "0500-0500-0001-0007";
export const mostFaults = 20;

const levels: Record<number, FaultLevel> = { 1: "fatal", 2: "serious", 3: "common", 4: "info" };

function uint32(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 0xffffffff ? value : null;
}

function hex8(value: number): string {
  return value.toString(16).toUpperCase().padStart(8, "0");
}

export function hmsCode(attr: unknown, code: unknown): string | null {
  const first = uint32(attr);
  const second = uint32(code);
  if (first === null || second === null) return null;
  const all = hex8(first) + hex8(second);
  return `${all.slice(0, 4)}-${all.slice(4, 8)}-${all.slice(8, 12)}-${all.slice(12, 16)}`;
}

export function printErrorCode(value: unknown): string | null {
  const number = uint32(value);
  if (number === null || number === 0) return null;
  const all = hex8(number);
  return `${all.slice(0, 4)}-${all.slice(4, 8)}`;
}

export function hmsLink(code: string): string | null {
  return /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/.test(code) ? `${wikiBase}${code.replaceAll("-", "_")}` : null;
}

export function hmsFault(attr: unknown, code: unknown): Fault | null {
  const formatted = hmsCode(attr, code);
  if (formatted === null) return null;
  const words = Object.hasOwn(hmsWords, formatted) ? hmsWords[formatted] : undefined;
  const level = levels[((code as number) >>> 16) & 0xffff] ?? "unknown";
  return { kind: "hms", code: formatted, text: words ?? noWords, known: words !== undefined, level, link: hmsLink(formatted) };
}

export function printFault(value: unknown): Fault | null {
  const formatted = printErrorCode(value);
  if (formatted === null) return null;
  const words = Object.hasOwn(printErrorWords, formatted) ? printErrorWords[formatted] : undefined;
  return { kind: "print", code: formatted, text: words ?? noWords, known: words !== undefined, level: "unknown", link: null };
}

export function faultLine(fault: Fault): string {
  return fault.known ? fault.text : `${fault.text} (${fault.code})`;
}

export function faultsOf(hms: unknown, printError: unknown): Fault[] {
  const faults: Fault[] = [];
  const print = printFault(printError);
  if (print !== null) faults.push(print);
  if (Array.isArray(hms)) {
    for (const entry of hms.slice(0, mostFaults)) {
      if (typeof entry !== "object" || entry === null) continue;
      const fault = hmsFault((entry as Record<string, unknown>).attr, (entry as Record<string, unknown>).code);
      if (fault !== null && !faults.some((other) => other.kind === "hms" && other.code === fault.code)) faults.push(fault);
    }
  }
  return faults;
}
