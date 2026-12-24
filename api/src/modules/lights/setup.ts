import type { Config } from "../../config.js";
import { lampLights } from "../gadgets/lamp.js";
import type { JarvisLight } from "../jarvislight/light.js";
import { createStripShow } from "../jarvislight/strip.js";
import { createStrip, everyLights, type Lights, type LightsLog } from "../wled/lights.js";
import { firstStripName, type Strip } from "../wled/settings.js";
import type { RoomLight } from "./adapter.js";
import { createRoom, type Room } from "./room.js";
import { createStripLight } from "./strip.js";
import { createWizBulb, createWizSocket, type WizAsk } from "./wiz.js";

export type RoomParts = { lights: Lights | undefined; room: Room | undefined; shows?: JarvisLight[] };

export function stripsOf(config: Pick<Config, "wled" | "room">): Strip[] {
  if (config.room !== undefined) return config.room.strips;
  return config.wled === undefined ? [] : [{ id: firstStripName, name: firstStripName, url: config.wled.url }];
}

export function roomParts(config: Pick<Config, "wled" | "room" | "picoGadgets">, deps: { log?: LightsLog; wiz?: WizAsk; fetcher?: typeof fetch } = {}): RoomParts {
  const strips = stripsOf(config).map((strip) => {
    const parts = createStrip({ url: strip.url, log: deps.log, fetcher: deps.fetcher });
    return { strip, lights: parts.lights, show: createStripShow({ url: strip.url, strip: parts, log: deps.log, fetcher: deps.fetcher }) };
  });
  const shows = strips.length === 0 ? {} : { shows: strips.map((one) => one.show) };
  const lights = strips.length === 0 ? undefined : strips.length === 1 ? strips[0].lights : everyLights(strips.map((one) => one.lights));
  const bulbs = config.room?.lights?.bulbs;
  if (bulbs === undefined) return { lights, room: undefined, ...shows };
  const ask = deps.wiz ?? createWizSocket({ hosts: bulbs.map((bulb) => bulb.host) }).ask;
  const all: RoomLight[] = [
    ...bulbs.filter((bulb) => bulb.role === "ceiling").map((bulb) => ({ id: bulb.id, name: bulb.name, role: bulb.role, adapter: createWizBulb(bulb.host, ask) })),
    ...bulbs.filter((bulb) => bulb.role === "lamp").map((bulb) => ({ id: bulb.id, name: bulb.name, role: bulb.role, adapter: createWizBulb(bulb.host, ask) })),
    ...strips.map((one) => ({ id: one.strip.id, name: one.strip.name, role: "strip" as const, adapter: createStripLight({ url: one.strip.url, lights: one.lights, fetcher: deps.fetcher, under: one.show.under }) })),
    ...lampLights(config, [...bulbs.map((bulb) => bulb.id), ...strips.map((one) => one.strip.id)]),
  ];
  return { lights, room: createRoom(all), ...shows };
}
