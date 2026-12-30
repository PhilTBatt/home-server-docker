import type { FastifyInstance } from "fastify";
import type { SensorParts } from "../sensors/setup.js";
import type { Gadget, Gadgets } from "./gadgets.js";
import { dirname, join } from "node:path";
import type { Face } from "./face.js";
import type { Lamp } from "./lamp.js";
import type { createPython } from "./micropython.js";
import { createSavedOptions, optionRoutes, optionsFileName, optionsOf } from "./options.js";
import { setUpTheOldWay } from "./old-boards.js";
import { createSavedParts, isPicoKind } from "./pico.js";
import { picoMine, picoRoutes, picoShown } from "./pico-routes.js";
import { createRuns } from "./run.js";
import { runRoutes, takesCode } from "./run-routes.js";
import { followParts, type FollowOf, type FollowShown, type ScreenOf } from "./screen.js";
import { createUpdates, type UpdateView } from "./update.js";

export type PicoWiring = { on: boolean; oldPhones?: boolean; server: string; sensors?: SensorParts; lights?: boolean };
type Shared = { prefix: string; gadgets: Gadgets; origins: readonly string[]; guest: () => boolean; locked: () => boolean; now?: () => Date; file?: string; root?: () => Promise<string | null>; python?: ReturnType<typeof createPython>; screen?: () => ScreenOf | undefined };

export async function setUpPico(app: FastifyInstance, shared: Shared, wiring: PicoWiring = { on: false, server: "" }) {
  const saved = createSavedParts({ file: shared.file, note: (line) => app.log.warn({ gadgets: { event: "parts" } }, line) });
  await saved.load();
  const kept = createSavedOptions({ file: shared.file === undefined ? undefined : join(dirname(shared.file), optionsFileName), note: (line) => app.log.warn({ gadgets: { event: "options" } }, line) });
  await kept.load();
  const options = optionsOf(saved, kept);
  let lamp: Lamp | undefined;
  let face: Face | undefined;
  let follow: FollowOf | undefined;
  let reads: ((id: string, yes: boolean) => void) | undefined;
  const mine = picoMine(wiring.on, saved, shared.screen, () => lamp, () => face, () => (follow === undefined ? undefined : (gadget) => (follow as FollowOf)(gadget, options(gadget))));
  app.register(optionRoutes, { prefix: shared.prefix, gadgets: shared.gadgets, origins: shared.origins, guest: shared.guest, locked: shared.locked, on: wiring.on, parts: saved, saved: kept });
  const updates = createUpdates();
  const shown = picoShown(wiring.on, saved, updates, shared.now ?? (() => new Date()), (id) => runs.heardAt(id));
  const withOptions = (gadget: Gadget, found: object): object => {
    const set = "parts" in found ? options(gadget) : {};
    return Object.keys(set).length === 0 ? found : { ...found, options: set };
  };
  const runs = createRuns();
  const clock = shared.now ?? (() => new Date());
  shared.gadgets.watch((id, gadget) => {
    void kept.clear(id);
    void saved.clear(id);
    updates.forget(id);
    runs.forget(id);
    const board = wiring.sensors?.boards.find(id) ?? null;
    if (board !== null && !setUpTheOldWay(board, gadget)) void wiring.sensors?.boards.remove(id);
  });
  app.register(picoRoutes, { prefix: shared.prefix, oldPhones: wiring.oldPhones === true, gadgets: shared.gadgets, origins: shared.origins, guest: shared.guest, locked: shared.locked, on: wiring.on, saved, updates, code: (gadget, name) => (takesCode(gadget, saved) && !shared.locked() && !shared.guest() ? runs.file(gadget.id, name, clock().getTime()) : null), server: wiring.server, sensors: wiring.sensors, lights: wiring.lights, root: shared.root, python: shared.python, now: shared.now });
  app.register(runRoutes, { prefix: shared.prefix, gadgets: shared.gadgets, origins: shared.origins, guest: shared.guest, locked: shared.locked, on: wiring.on, saved, updates, runs, now: shared.now });
  return {
    lamp(next: Lamp | undefined) {
      lamp = next;
      next?.fit(() => wiring.on && shared.gadgets.list().some((gadget) => isPicoKind(gadget.kind) && saved.of(gadget).includes("light")));
    },
    face: (next: Face | undefined) => void (face = next),
    follow: (next: FollowOf | undefined) => void (follow = next),
    reads: (next: (id: string, yes: boolean) => void) => void (reads = next),
    followed: (gadget: Gadget): Promise<{ follow: FollowShown }> | undefined => (wiring.on && isPicoKind(gadget.kind) && saved.of(gadget).some((part) => followParts.includes(part)) ? follow?.(gadget, options(gadget)).then((view) => ({ follow: view })) : undefined),
    mine: (gadget: Gadget, query?: Readonly<Record<string, unknown>>): object | Promise<object> => {
      if (query?.reads !== undefined && wiring.on && gadget.kind === "clipon") reads?.(gadget.id, query.reads === "yes");
      const found = mine(gadget, query);
      return found instanceof Promise ? found.then((one) => withOptions(gadget, one)) : withOptions(gadget, found);
    },
    testReadings: (minutes: number) => (wiring.on && !shared.locked() && !shared.guest() ? runs.readings(clock().getTime(), minutes) : undefined),
    forgetPrinted: () => runs.clear(),
    heard: (id: string): void => updates.seen(id, clock().getTime()),
    shown: (gadget: Gadget): object => withOptions(gadget, shown(gadget)),
    updateOf: (gadget: Gadget): UpdateView | undefined => shown(gadget).update,
    updates,
    saved,
    seen: <Found extends Gadget | "refused" | null>(found: Found): Found | null => (found !== null && found !== "refused" && isPicoKind(found.kind) && !wiring.on ? null : found),
  };
}
