import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { PersonalStore } from "../privacy/stores.js";
import { askByFetch, blenderUrl, createBlender, type Blender } from "./blender.js";
import { createRenderDesk, type RenderDesk, type RenderDeskOptions } from "./desk.js";
import { rendersStore } from "./privacy.js";
import { rendersRoutes } from "./routes.js";
import { createRenderStore, type RenderStore } from "./store.js";

export type RendersSetup = Pick<RenderDeskOptions, "modelUp" | "colours" | "show" | "quiet" | "settleMs"> & {
  prefix: string;
  dir: string;
  library: RenderDeskOptions["library"] & { onGone(listener: (id: string | null) => Promise<void>): void };
  blender?: Blender;
  lab: boolean;
  guest: () => boolean;
  locked: () => boolean;
  whenLocked?: (listener: () => void) => void;
};
export type RenderSet = { store: RenderStore; desk: RenderDesk; personal: PersonalStore };

export function setUpRenders(app: FastifyInstance, options: RendersSetup): RenderSet {
  const note = (facts: Record<string, string | number>, line: string) => app.log[["bad file", "not read", "not saved", "not swept", "not deleted"].includes(String(facts.event)) ? "warn" : "info"]({ renders: facts }, line);
  const store = createRenderStore({ dir: options.dir, note });
  const blender = options.blender ?? createBlender(options.lab ? { ask: askByFetch((input, init) => fetch(input, init), blenderUrl) } : {});
  const desk = createRenderDesk({
    store,
    blender,
    library: options.library,
    modelUp: options.modelUp,
    colours: options.colours,
    show: options.show,
    quiet: options.quiet,
    settleMs: options.settleMs,
    closed: () => (options.locked() ? "locked" : options.guest() ? "guest" : null),
    note,
    makeId: () => randomBytes(4).toString("hex"),
  });
  options.library.onGone((id) => desk.gone(id));
  app.register(rendersRoutes, { prefix: options.prefix, desk, store, guest: options.guest, locked: options.locked, whenLocked: options.whenLocked, log: note });
  return { store, desk, personal: rendersStore(store, desk) };
}
