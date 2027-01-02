import { isObject } from "../network/ask.js";
import type { BeszelContainer, BeszelRead } from "./types.js";

export type LiveContainer = { name: string; cpu: number | null; memoryMB: number | null };
export type LiveReading = { cpu: number | null; memoryPct: number | null; diskPct: number | null; load: [number, number, number] | null; containers: LiveContainer[] };
export type LiveAsk = { url: string; token: string; systemId: string; fetcher?: typeof fetch; ms?: number };

export const liveEveryMs = 15_000;
export const liveCallMs = 4_000;
export const liveMostBytes = 512 * 1024;
export const liveMostContainers = 100;
export const liveOldMs = 2 * liveEveryMs;
export const livePath = "/api/realtime";
const namePattern = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
const clientPattern = /^[A-Za-z0-9]{1,100}$/;

export function liveTopic(systemId: string): string {
  return `rt_metrics?options=${encodeURIComponent(JSON.stringify({ query: { system: systemId } }))}`;
}

function share(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
}

function amount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export function liveOf(data: unknown): LiveReading | null {
  if (!isObject(data) || !Array.isArray(data.container)) return null;
  const info = isObject(data.info) ? data.info : {};
  const la = Array.isArray(info.la) ? info.la.slice(0, 3) : [];
  const containers = data.container.slice(0, liveMostContainers).flatMap((one): LiveContainer[] => (isObject(one) && typeof one.n === "string" && namePattern.test(one.n) ? [{ name: one.n, cpu: amount(one.c), memoryMB: amount(one.m) }] : []));
  return {
    cpu: share(info.cpu),
    memoryPct: share(info.mp),
    diskPct: share(info.dp),
    load: la.length === 3 && la.every((one) => typeof one === "number" && Number.isFinite(one) && one >= 0) ? (la as [number, number, number]) : null,
    containers,
  };
}

export async function liveReading(ask: LiveAsk): Promise<LiveReading | null> {
  const fetcher = ask.fetcher ?? fetch;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ask.ms ?? liveCallMs);
  try {
    const stream = await fetcher(`${ask.url}${livePath}`, { headers: { accept: "text/event-stream" }, redirect: "error", signal: stop.signal });
    if (!stream.ok || stream.body === null) return null;
    const reader = stream.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    let size = 0;
    let asked = false;
    for (;;) {
      const cut = text.indexOf("\n\n");
      if (cut === -1) {
        const { done, value } = await reader.read();
        if (done) return null;
        size += value.byteLength;
        if (size > liveMostBytes) return null;
        text += decoder.decode(value, { stream: true });
        continue;
      }
      const lines = text.slice(0, cut).split("\n");
      text = text.slice(cut + 2);
      const event = lines.find((line) => line.startsWith("event:"))?.slice(6).trim() ?? "";
      const body = lines.filter((line) => line.startsWith("data:")).map((line) => line.slice(5)).join("\n");
      let data: unknown;
      try {
        data = JSON.parse(body);
      } catch {
        continue;
      }
      if (!asked) {
        if (event !== "PB_CONNECT" || !isObject(data) || typeof data.clientId !== "string" || !clientPattern.test(data.clientId)) return null;
        const answer = await fetcher(`${ask.url}${livePath}`, { method: "POST", headers: { "content-type": "application/json", authorization: ask.token }, body: JSON.stringify({ clientId: data.clientId, subscriptions: [liveTopic(ask.systemId)] }), redirect: "error", signal: stop.signal });
        await answer.body?.cancel().catch(() => undefined);
        if (!answer.ok) return null;
        asked = true;
        continue;
      }
      if (!event.startsWith("rt_metrics")) continue;
      return liveOf(data);
    }
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    stop.abort();
  }
}

export function withLive(read: BeszelRead, live: LiveReading, at: number): BeszelRead {
  if (read.source.state !== "ok" || read.host === null) return read;
  const seenAt = new Date(at).toISOString();
  if (live.containers.length === 0) return { ...read, host: { ...read.host, cpu: live.cpu ?? read.host.cpu, memoryPct: live.memoryPct ?? read.host.memoryPct, diskPct: live.diskPct ?? read.host.diskPct, load: live.load ?? read.host.load, seenAt } };
  const known = new Map(read.containers.map((one) => [one.name, one]));
  const containers = live.containers.map((one): BeszelContainer => {
    const was = known.get(one.name);
    return was === undefined ? { name: one.name, health: "none", status: "", cpu: one.cpu, memoryMB: one.memoryMB, image: "", seenAt } : { ...was, cpu: one.cpu, memoryMB: one.memoryMB, seenAt };
  });
  return { ...read, host: { ...read.host, cpu: live.cpu ?? read.host.cpu, memoryPct: live.memoryPct ?? read.host.memoryPct, diskPct: live.diskPct ?? read.host.diskPct, load: live.load ?? read.host.load, seenAt }, containers: containers.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) };
}
