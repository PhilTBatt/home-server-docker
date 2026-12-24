import type { FastifyInstance } from "fastify";
import type { ModelLibrary } from "../modellibrary/library.js";
import type { PrinterParts } from "../printer/setup.js";
import type { PersonalStore } from "../privacy/stores.js";
import { shapeRoutes } from "./routes.js";
import { createShapes, mostShapeBytes, mostShapes, printShapeKey, type Shapes } from "./shapes.js";

export type ShapesWiring = { prefix: string; dir: string; library: ModelLibrary; printer: PrinterParts | undefined; guest: () => boolean; locked: () => boolean };
export type ShapesSetUp = { shapes: Shapes; stores: PersonalStore[] };

export function shapesStore(shapes: Shapes): PersonalStore {
  return {
    id: "shapes",
    title: "Drawn shapes of your prints and models",
    holds: "A small outline of each print or model the wall has drawn, worked out from the file itself: its edges at up to 48 heights, how many pieces are on the plate and the plate it was sliced for",
    kept: `Until you forget them or remove the file one came from, at most ${mostShapes} shapes and ${mostShapeBytes / (1024 * 1024)} MB in all, the oldest going first; one is made again when it's next needed`,
    place: "disk",
    async count() {
      const held = await shapes.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "shapes", bytes: held?.bytes ?? null, oldest: held?.oldest ?? null };
    },
    async forget() {
      await shapes.forget();
      return "forgot";
    },
  };
}

export function setUpShapes(app: FastifyInstance, wiring: ShapesWiring): ShapesSetUp {
  const { printer } = wiring;
  const shapes = createShapes({ dir: wiring.dir, library: wiring.library, files: printer?.files, busy: () => wiring.locked() || printer?.control.starter?.sending() === true, log: (event) => app.log.info({ shapes: { event } }, "shapes") });
  printer?.prints.onStart(() => {
    const running = printer.runningPlate();
    if (running !== null) shapes.want(printShapeKey(running.id, running.plate));
  });
  app.register(shapeRoutes, { prefix: wiring.prefix, shapes, guest: wiring.guest, locked: wiring.locked });
  return { shapes, stores: [shapesStore(shapes)] };
}
