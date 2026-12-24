import type { FastifyInstance } from "fastify";
import type { SensorParts } from "../sensors/setup.js";
import type { Gadget, Gadgets } from "./gadgets.js";
import { dirname, join } from "node:path";
import type { Lamp } from "./lamp.js";
import { createSavedOptions, optionRoutes, optionsFileName, optionsOf } from "./options.js";
import { createSavedParts, isPicoKind } from "./pico.js";
import { picoMine, picoRoutes } from "./pico-routes.js";
import type { ScreenOf } from "./screen.js";

export type PicoWiring = { on: boolean; server: string; sensors?: SensorParts };
type Shared = { prefix: string; gadgets: Gadgets; origins: readonly string[]; guest: () => boolean; locked: () => boolean; now?: () => Date; file?: string; root?: () => Promise<string | null>; screen?: () => ScreenOf | undefined };

export async function setUpPico(app: FastifyInstance, shared: Shared, wiring: PicoWiring = { on: false, server: "" }) {
  const saved = createSavedParts({ file: shared.file, note: (line) => app.log.warn({ gadgets: { event: "parts" } }, line) });
  await saved.load();
  const kept = createSavedOptions({ file: shared.file === undefined ? undefined : join(dirname(shared.file), optionsFileName), note: (line) => app.log.warn({ gadgets: { event: "options" } }, line) });
  await kept.load();
  const options = optionsOf(saved, kept);
  let lamp: Lamp | undefined;
  const mine = picoMine(wiring.on, saved, shared.screen, () => lamp);
  app.register(optionRoutes, { prefix: shared.prefix, gadgets: shared.gadgets, origins: shared.origins, guest: shared.guest, locked: shared.locked, on: wiring.on, parts: saved, saved: kept });
  shared.gadgets.watch((id) => {
    void kept.clear(id);
    void saved.clear(id);
    if (wiring.sensors?.boards.find(id) != null) void wiring.sensors.boards.remove(id);
  });
  app.register(picoRoutes, { prefix: shared.prefix, gadgets: shared.gadgets, origins: shared.origins, guest: shared.guest, locked: shared.locked, on: wiring.on, saved, server: wiring.server, sensors: wiring.sensors, root: shared.root, now: shared.now });
  return {
    lamp(next: Lamp | undefined) {
      lamp = next;
      next?.fit(() => wiring.on && shared.gadgets.list().some((gadget) => isPicoKind(gadget.kind) && saved.of(gadget).includes("light")));
    },
    mine: (gadget: Gadget, query?: Readonly<Record<string, unknown>>): object | Promise<object> => {
      const withOptions = (found: object): object => {
        const set = "parts" in found ? options(gadget) : {};
        return Object.keys(set).length === 0 ? found : { ...found, options: set };
      };
      const found = mine(gadget, query);
      return found instanceof Promise ? found.then(withOptions) : withOptions(found);
    },
    seen: <Found extends Gadget | "refused" | null>(found: Found): Found | null => (found !== null && found !== "refused" && isPicoKind(found.kind) && !wiring.on ? null : found),
  };
}
