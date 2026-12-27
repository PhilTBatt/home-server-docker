import type { FastifyInstance } from "fastify";
import type { CircuitStore } from "../circuits/store.js";
import type { Drawer } from "../parts/drawer.js";
import type { PersonalStore } from "../privacy/stores.js";
import { buildsStore, createBuildStore } from "./builds.js";
import { insteadFor } from "./instead.js";
import { createGuideDesk, neverKept, type GuideDesk, type ModelGuide } from "./open.js";
import { guideRoutes, type GuideRoutes } from "./routes.js";
import { createWalk, type Walk } from "./walk.js";

export type GuideSet = { walk: Walk; desk: GuideDesk; stores: PersonalStore[] };

export function setUpGuides(app: FastifyInstance, deps: { prefix: string; circuits: CircuitStore; drawer: () => Pick<Drawer, "view"> | undefined; file?: string; model?: ModelGuide; guest: () => boolean; locked: () => boolean; finished: (guide: { id: string; title: string; at: number }) => void; changed?: () => void } & Pick<GuideRoutes, "others" | "elsewhere" | "openWall">): GuideSet {
  const builds = createBuildStore({ file: deps.file, note: (facts, line) => app.log.warn({ guides: facts }, line) });
  const walk = createWalk({
    locked: deps.locked,
    changed: deps.changed,
    finished: (guide) => {
      if (!neverKept.includes(guide.id)) deps.finished(guide);
      void desk.finished(guide.id);
    },
  });
  const desk = createGuideDesk({ walk, circuits: deps.circuits, builds, model: deps.model, note: (line) => app.log.warn({ guides: { event: "not saved" } }, line) });
  app.register(guideRoutes, { prefix: deps.prefix, walk, desk, without: insteadFor(walk, deps.drawer), guest: deps.guest, locked: deps.locked, others: deps.others, elsewhere: deps.elsewhere, openWall: deps.openWall });
  return { walk, desk, stores: [buildsStore(builds, walk, deps.file)] };
}
