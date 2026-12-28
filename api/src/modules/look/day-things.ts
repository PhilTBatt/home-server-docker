import { numberWords } from "../forecast/words.js";
import type { HubEvent } from "../events/feed.js";
import { alwaysOn, appName } from "./apps.js";
import { clockOf, cut } from "./parts.js";
import type { LookTone } from "./types.js";

export type ThingFrom = "server" | "jarvis" | "deals" | "you" | "prints" | "home";
export type Thing = { at: number; name: string; tone: LookTone; from: ThingFrom; bad: boolean };
export type Bead = { time: string; name: string; tone: LookTone; on: boolean };

export const joinedMs = 10 * 60_000;
export const beadsMost = 6;
export const beadNameMost = 16;
const quietKinds: readonly HubEvent["kind"][] = ["hub.started", "note.arrived", "container.started", "monitor.up", "projector.switched", "print.started", "printer.power", "place.arrived", "place.left", "room.stirred", "room.emptied", "screen.paired", "door.moved", "door.lit", "session.waiting", "reminder.snoozed", "print.watch.paused", "window.cold", "spend.warned"];

const countOf = (event: HubEvent) => (typeof event.facts.count === "number" ? event.facts.count : 1);

function plainThing(event: HubEvent): Omit<Thing, "at"> | null {
  switch (event.kind) {
    case "container.unhealthy":
      return { name: `${appName(String(event.facts.name))} unwell`, tone: "bad", from: "server", bad: true };
    case "monitor.down":
      return { name: countOf(event) === 1 ? "A check failed" : `${countOf(event)} checks failed`, tone: "bad", from: "server", bad: true };
    case "backup.ran":
      return event.facts.ok === true ? { name: "Backed up", tone: "watch", from: "server", bad: false } : { name: "Backup failed", tone: "bad", from: "server", bad: true };
    case "deal.found":
      return { name: countOf(event) === 1 ? "A deal" : `${countOf(event)} deals`, tone: "next", from: "deals", bad: false };
    case "lookup.finished":
      return { name: "Looked it up", tone: "jarvis", from: "jarvis", bad: false };
    case "print.finished":
      return { name: "Print done", tone: "media", from: "prints", bad: false };
    case "print.failed":
      return { name: "Print failed", tone: "bad", from: "prints", bad: true };
    case "reminder.due":
      return { name: "A reminder", tone: "next", from: "you", bad: false };
    case "trains.changed":
      return { name: "Trains changed", tone: "next", from: "you", bad: false };
    case "phone.rang":
      return { name: "Rang your phone", tone: "jarvis", from: "jarvis", bad: false };
    case "morning.up":
      return { name: "You were up", tone: "next", from: "you", bad: false };
    case "mode.switched":
      return event.facts.to === "bedtime" ? { name: "Bedtime", tone: "civic", from: "you", bad: false } : event.facts.to === "guest" ? { name: "Guests came", tone: "civic", from: "you", bad: false } : null;
    case "watcher.fired":
      return { name: "Spotted for you", tone: "next", from: "jarvis", bad: false };
    case "dogs.fed":
      return { name: "Dogs fed", tone: "watch", from: "home", bad: false };
    case "dogs.walked":
      return { name: "Dogs walked", tone: "watch", from: "home", bad: false };
    case "game.achievement":
      return { name: countOf(event) === 1 ? "Achievement" : `${countOf(event)} achievements`, tone: "media", from: "you", bad: false };
    case "sound.heard":
      return { name: event.facts.label === "doorbell" ? "The doorbell" : event.facts.label === "knocking" ? "A knock" : "Heard a noise", tone: "jarvis", from: "home", bad: event.facts.label === "alarm" };
    default:
      return null;
  }
}

function stoppedThings(events: readonly HubEvent[]): Thing[] {
  const things: { at: number; last: number; names: string[] }[] = [];
  for (const event of events.filter((one) => one.kind === "container.stopped" && alwaysOn.has(String(one.facts.name)))) {
    const at = Date.parse(event.at);
    const name = String(event.facts.name);
    const open = things.at(-1);
    if (open !== undefined && at - open.last <= joinedMs) {
      open.last = at;
      if (!open.names.includes(name)) open.names.push(name);
    } else things.push({ at, last: at, names: [name] });
  }
  return things.map((one) => ({ at: one.at, name: one.names.length === 1 ? `${cut(appName(one.names[0]), 10)} down` : `${one.names.length} apps down`, tone: "bad", from: "server", bad: true }));
}

export function thingsOf(events: readonly HubEvent[], more: readonly Thing[] = []): Thing[] {
  const sorted = [...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const things: Thing[] = [];
  const lastOf = new Map<string, Thing & { count: number; last: number }>();
  for (const event of sorted) {
    if (quietKinds.includes(event.kind)) continue;
    const thing = plainThing(event);
    if (thing === null) continue;
    const at = Date.parse(event.at);
    const before = lastOf.get(event.kind);
    if (before !== undefined && before.name === thing.name && at - before.last <= joinedMs) {
      before.last = at;
      continue;
    }
    const made = { ...thing, at, count: 1, last: at };
    lastOf.set(event.kind, made);
    things.push(made);
  }
  return [...things.map(({ at, name, tone, from, bad }) => ({ at, name, tone, from, bad })), ...stoppedThings(sorted), ...more].sort((a, b) => a.at - b.at);
}

function beadName(name: string): string {
  const state = / (?:unwell|down)$/.exec(name)?.[0] ?? "";
  return name.length <= beadNameMost ? name : `${cut(name.slice(0, name.length - state.length), beadNameMost - state.length)}${state}`;
}

export function beadsOf(things: readonly Thing[], most = beadsMost): Bead[] {
  const picked = [...things].sort((a, b) => Number(b.bad) - Number(a.bad) || b.at - a.at).slice(0, most).sort((a, b) => a.at - b.at);
  const worst = picked.filter((one) => one.bad).at(-1);
  return picked.map((one) => ({ time: clockOf(one.at), name: beadName(one.name), tone: one.tone, on: one === worst }));
}

export function neededWords(things: readonly Thing[]): string {
  const server = things.filter((one) => one.bad && one.from === "server").length;
  if (server > 0) return `The server needed you ${server === 1 ? "once" : server === 2 ? "twice" : `${numberWords(server)} times`}.`;
  const other = things.filter((one) => one.bad).at(-1);
  return other === undefined ? "Nothing went wrong." : `${other.name} at ${clockOf(other.at)}.`;
}

export function countFrom(things: readonly Thing[], from: ThingFrom): string | null {
  const count = things.filter((one) => one.from === from).length;
  return count === 0 ? null : String(count);
}
