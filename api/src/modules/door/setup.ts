import type { Config } from "../../config.js";
import type { EventSink } from "../events/feed.js";
import type { Notification } from "../notify/notifier.js";
import { homeNetOf } from "./home.js";
import { createDoor, lookAgainMs, pollMs, type Door, type DoorEvent } from "./machine.js";
import { faultNote } from "./notes.js";
import { createHoldRelay } from "./relay.js";
import { createDoorwaySensor } from "./sensor.js";
import { createDoorStore, doorPath } from "./store.js";

export type DoorParts = { door: Door; homeNet: string | null; travelMs: number };
export type DoorLog = (facts: Record<string, unknown>, line: string) => void;

export const lastPingMs = 3000;

export function doorReport(deps: { events?: EventSink; send?: (notification: Notification) => Promise<void>; log?: DoorLog; sending?: Set<Promise<void>> }): (event: DoorEvent) => void {
  return (event) => {
    const by = "by" in event ? event.by : "why" in event ? event.why : event.kind === "cleared" ? "phone" : "hub";
    deps.events?.post("door.moved", { what: event.kind, by });
    if (event.kind === "fault" && deps.send !== undefined) {
      const sent = deps.send(faultNote(event.why)).catch(() => undefined);
      deps.sending?.add(sent);
      void sent.finally(() => deps.sending?.delete(sent));
    }
    deps.log?.({ event: event.kind, ...("why" in event ? { why: event.why } : {}), ...("by" in event ? { by: event.by } : {}) }, "the door");
  };
}

export function doorParts(config: Pick<Config, "door">, deps: { dir: string; now?: () => Date; fetcher?: typeof fetch; locked?: () => boolean; events?: EventSink; send?: (notification: Notification) => Promise<void>; log?: DoorLog; lastPingMs?: number }): DoorParts | undefined {
  const settings = config.door;
  if (settings === undefined) return undefined;
  const now = deps.now ?? (() => new Date());
  const sending = new Set<Promise<void>>();
  const door = createDoor({
    opener: createHoldRelay({ host: settings.opener, password: settings.password, fetcher: deps.fetcher }),
    doorway: createDoorwaySensor({ host: settings.sensor, now, fetcher: deps.fetcher }),
    now,
    store: createDoorStore(doorPath(deps.dir)),
    locked: deps.locked,
    report: doorReport({ ...deps, sending }),
    travelMs: settings.travelMs,
    steady: deps.now === undefined ? () => performance.now() : undefined,
  });
  const shutDown = async () => {
    const owed = await door.shutDown();
    let timer: NodeJS.Timeout | undefined;
    const pinged = Promise.race([Promise.all([...sending]), new Promise((done) => (timer = setTimeout(done, deps.lastPingMs ?? lastPingMs)))]);
    if (owed) await new Promise((done) => setTimeout(done, lookAgainMs)).then(() => door.lookAgain());
    await pinged;
    clearTimeout(timer);
    return owed;
  };
  return { door: { ...door, shutDown }, homeNet: homeNetOf(settings.opener), travelMs: settings.travelMs };
}

export async function startDoor(door: Door, log?: DoorLog): Promise<void> {
  await door.load();
  setInterval(() => void door.tick().catch(() => log?.({ event: "tick failed" }, "the door")), pollMs);
  process.once("SIGTERM", () => void door.shutDown().catch(() => undefined).finally(() => process.exit(0)));
}
