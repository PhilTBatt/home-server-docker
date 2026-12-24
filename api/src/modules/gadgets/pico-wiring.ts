import type { FastifyInstance } from "fastify";
import type { SensorParts } from "../sensors/setup.js";
import type { Gadget, Gadgets } from "./gadgets.js";
import { dirname, join } from "node:path";
import { createSavedOptions, optionRoutes, optionsFileName, optionsOf } from "./options.js";
import { createSavedParts, isPicoKind } from "./pico.js";
import { picoMine, picoRoutes } from "./pico-routes.js";

export type PicoWiring = { on: boolean; server: string; sensors?: SensorParts };
type Shared = { prefix: string; gadgets: Gadgets; origins: readonly string[]; guest: () => boolean; locked: () => boolean; now?: () => Date; file?: string; root?: () => Promise<string | null> };

export async function setUpPico(app: FastifyInstance, shared: Shared, wiring: PicoWiring = { on: false, server: "" }) {
  const saved = createSavedParts({ file: shared.file, note: (line) => app.log.warn({ gadgets: { event: "parts" } }, line) });
  await saved.load();
  const kept = createSavedOptions({ file: shared.file === undefined ? undefined : join(dirname(shared.file), optionsFileName), note: (line) => app.log.warn({ gadgets: { event: "options" } }, line) });
  await kept.load();
  const options = optionsOf(saved, kept);
  const mine = picoMine(wiring.on, saved);
  app.register(optionRoutes, { prefix: shared.prefix, gadgets: shared.gadgets, origins: shared.origins, guest: shared.guest, locked: shared.locked, on: wiring.on, parts: saved, saved: kept });
  shared.gadgets.watch((id) => {
    void kept.clear(id);
    void saved.clear(id);
    if (wiring.sensors?.boards.find(id) != null) void wiring.sensors.boards.remove(id);
  });
  app.register(picoRoutes, { prefix: shared.prefix, gadgets: shared.gadgets, origins: shared.origins, guest: shared.guest, locked: shared.locked, on: wiring.on, saved, server: wiring.server, sensors: wiring.sensors, root: shared.root, now: shared.now });
  return {
    mine: (gadget: Gadget): object => {
      const found = mine(gadget);
      const set = "parts" in found ? options(gadget) : {};
      return Object.keys(set).length === 0 ? found : { ...found, options: set };
    },
    seen: <Found extends Gadget | "refused" | null>(found: Found): Found | null => (found !== null && found !== "refused" && isPicoKind(found.kind) && !wiring.on ? null : found),
  };
}
