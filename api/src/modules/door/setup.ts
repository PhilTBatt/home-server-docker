import type { Config } from "../../config.js";
import type { EventSink } from "../events/feed.js";
import type { Notification } from "../notify/notifier.js";
import { homeNetOf } from "./home.js";
import { createDoor, pollMs, type Door, type DoorEvent } from "./machine.js";
import { faultNote } from "./notes.js";
import { createHoldRelay } from "./relay.js";
import { createDoorwaySensor } from "./sensor.js";
import { createDoorStore, doorPath } from "./store.js";

export type DoorParts = { door: Door; homeNet: string | null; travelMs: number };
export type DoorLog = (facts: Record<string, unknown>, line: string) => void;

export function doorReport(deps: { events?: EventSink; send?: (notification: Notification) => Promise<void>; log?: DoorLog }): (event: DoorEvent) => void {
  return (event) => {
    const by = "by" in event ? event.by : "why" in event ? event.why : event.kind === "cleared" ? "phone" : "hub";
    deps.events?.post("door.moved", { what: event.kind, by });
    if (event.kind === "fault") void deps.send?.(faultNote(event.why)).catch(() => undefined);
    deps.log?.({ event: event.kind, ...("why" in event ? { why: event.why } : {}), ...("by" in event ? { by: event.by } : {}) }, "the door");
  };
}

export function doorParts(config: Pick<Config, "door">, deps: { dir: string; now?: () => Date; fetcher?: typeof fetch; locked?: () => boolean; events?: EventSink; send?: (notification: Notification) => Promise<void>; log?: DoorLog }): DoorParts | undefined {
  const settings = config.door;
  if (settings === undefined) return undefined;
  const now = deps.now ?? (() => new Date());
  const door = createDoor({
    opener: createHoldRelay({ host: settings.opener, password: settings.password, fetcher: deps.fetcher }),
    doorway: createDoorwaySensor({ host: settings.sensor, now, fetcher: deps.fetcher }),
    now,
    store: createDoorStore(doorPath(deps.dir)),
    locked: deps.locked,
    report: doorReport(deps),
    travelMs: settings.travelMs,
  });
  return { door, homeNet: homeNetOf(settings.opener), travelMs: settings.travelMs };
}

export async function startDoor(door: Door, log?: DoorLog): Promise<void> {
  await door.load();
  setInterval(() => void door.tick().catch(() => log?.({ event: "tick failed" }, "the door")), pollMs);
  process.once("SIGTERM", () => void door.shutDown().catch(() => undefined).finally(() => process.exit(0)));
}
