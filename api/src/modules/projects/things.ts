import type { FastifyPluginAsync } from "fastify";
import type { PrintRecord } from "../printer/history.js";
import { cutWhole } from "../../unseen.js";

export const thingKinds = ["design", "robot", "circuit", "pc", "model", "print", "to-print", "log", "repo"] as const;
export type ThingKind = (typeof thingKinds)[number];
export type Thing = { id: string; name: string; changed: string; now?: true };
export type KindThing = Thing & { kind: ThingKind };
export type ThingReads = Partial<Record<ThingKind, () => Promise<readonly Thing[]>>>;

export const workedOnKinds: readonly ThingKind[] = ["circuit", "pc", "design", "robot", "model", "print"];
export const thingIdPattern = /^[a-z0-9][a-z0-9._/-]{0,79}$/;
export const thingNameMost = 80;
export const lastCallers = { error: "What you last worked on is read from your phone, with the hub's token or with Jarvis's, never by the wall or any other token" };
export const lastLocked = { error: "The hub's locked down, so what you're making isn't read until that's undone" };

export function thingName(name: string): string {
  return cutWhole(name.trim(), thingNameMost).trim();
}

export function newestFirst<T extends Pick<Thing, "changed" | "now">>(things: readonly T[]): T[] {
  return [...things].sort((a, b) => Number(b.now === true) - Number(a.now === true) || Date.parse(b.changed) - Date.parse(a.changed));
}

export async function thingsOf(reads: ThingReads, kind: ThingKind): Promise<Thing[] | null> {
  const read = reads[kind];
  if (read === undefined) return null;
  try {
    return newestFirst((await read()).filter((one) => thingIdPattern.test(one.id) && thingName(one.name) !== "" && Number.isFinite(Date.parse(one.changed))).map((one) => ({ id: one.id, name: thingName(one.name), changed: one.changed, ...(one.now === true ? { now: true as const } : {}) })));
  } catch {
    return null;
  }
}

export async function unreadKinds(reads: ThingReads, kinds: readonly ThingKind[]): Promise<ThingKind[]> {
  const read = await Promise.all(kinds.map((kind) => thingsOf(reads, kind)));
  return kinds.filter((kind, index) => reads[kind] !== undefined && read[index] === null);
}

export async function lastWorkedOn(reads: ThingReads): Promise<KindThing | null> {
  const newest = await Promise.all(workedOnKinds.map(async (kind) => ((await thingsOf(reads, kind)) ?? []).slice(0, 1).map((one) => ({ kind, ...one }))));
  return newestFirst(newest.flat())[0] ?? null;
}

export function printThing(record: Pick<PrintRecord, "id" | "title" | "name" | "startedAt" | "endedAt" | "result">): Thing {
  const running = record.result === "running";
  return { id: record.id, name: record.title ?? record.name ?? "A print", changed: running ? record.startedAt : (record.endedAt ?? record.startedAt), ...(running ? { now: true as const } : {}) };
}

export const lastRoutes: FastifyPluginAsync<{ reads: ThingReads; guest: () => boolean; locked: () => boolean }> = async (app, options) => {
  app.get("/last", async (request, reply) => {
    if (request.caller !== "login" && request.caller !== "hub" && request.caller !== "jarvis") return reply.code(403).send(lastCallers);
    if (options.locked()) return reply.code(423).send(lastLocked);
    reply.header("cache-control", "no-store");
    return options.guest() ? { guest: true, last: null } : { guest: false, last: await lastWorkedOn(options.reads) };
  });
};
