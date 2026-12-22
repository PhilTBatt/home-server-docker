import { cappedText } from "../../capped.js";
import type { Doorway, Reading } from "./machine.js";

export const sensorTimeoutMs = 400;
export const sensorReplyMost = 1024;
export const sensorPath = "/doorway";

export function readDoorway(body: unknown): { clear: boolean; shut: boolean } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const { clear, shut } = body as Record<string, unknown>;
  return typeof clear === "boolean" && typeof shut === "boolean" ? { clear, shut } : null;
}

export function createDoorwaySensor(deps: { host: string; now: () => Date; fetcher?: typeof fetch; timeoutMs?: number }): Doorway {
  const fetcher = deps.fetcher ?? ((input, init) => fetch(input, init));
  return {
    async clear(): Promise<Reading> {
      try {
        const reply = await fetcher(`http://${deps.host}${sensorPath}`, { signal: AbortSignal.timeout(deps.timeoutMs ?? sensorTimeoutMs), redirect: "error", cache: "no-store" });
        if (reply.status !== 200) {
          await reply.body?.cancel().catch(() => undefined);
          return "unknown";
        }
        const read = readDoorway(JSON.parse(await cappedText(reply, sensorReplyMost)));
        return read === null ? "unknown" : { ...read, at: deps.now() };
      } catch {
        return "unknown";
      }
    },
  };
}
