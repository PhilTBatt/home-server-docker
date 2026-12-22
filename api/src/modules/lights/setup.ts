import type { Config } from "../../config.js";
import { createLights, everyLights, type Lights, type LightsLog } from "../wled/lights.js";
import { firstStripName, type Strip } from "../wled/settings.js";
import type { RoomLight } from "./adapter.js";
import { createRoom, type Room } from "./room.js";
import { createStripLight } from "./strip.js";
import { createWizBulb, createWizSocket, type WizAsk } from "./wiz.js";

export type RoomParts = { lights: Lights | undefined; room: Room | undefined };

export function stripsOf(config: Pick<Config, "wled" | "room">): Strip[] {
  if (config.room !== undefined) return config.room.strips;
  return config.wled === undefined ? [] : [{ id: firstStripName, name: firstStripName, url: config.wled.url }];
}

export function roomParts(config: Pick<Config, "wled" | "room">, deps: { log?: LightsLog; wiz?: WizAsk; fetcher?: typeof fetch } = {}): RoomParts {
  const strips = stripsOf(config).map((strip) => ({ strip, lights: createLights({ url: strip.url, log: deps.log, fetcher: deps.fetcher }) }));
  const lights = strips.length === 0 ? undefined : strips.length === 1 ? strips[0].lights : everyLights(strips.map((one) => one.lights));
  const bulbs = config.room?.lights?.bulbs;
  if (bulbs === undefined) return { lights, room: undefined };
  const ask = deps.wiz ?? createWizSocket({ hosts: bulbs.map((bulb) => bulb.host) }).ask;
  const all: RoomLight[] = [
    ...bulbs.filter((bulb) => bulb.role === "ceiling").map((bulb) => ({ id: bulb.id, name: bulb.name, role: bulb.role, adapter: createWizBulb(bulb.host, ask) })),
    ...bulbs.filter((bulb) => bulb.role === "lamp").map((bulb) => ({ id: bulb.id, name: bulb.name, role: bulb.role, adapter: createWizBulb(bulb.host, ask) })),
    ...strips.map((one) => ({ id: one.strip.id, name: one.strip.name, role: "strip" as const, adapter: createStripLight({ url: one.strip.url, lights: one.lights, fetcher: deps.fetcher }) })),
  ];
  return { lights, room: createRoom(all) };
}
