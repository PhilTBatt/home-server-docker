import type { Forge } from "../forge/worker-client.js";
import type { Room } from "../studio/thumb.js";
import { partsProblem, type Gadget, type PartId } from "./format.js";
import { made as makeOf, type Made } from "./made.js";
import { started } from "./ready.js";
import { createGadgetView, type Shown, type Tapped } from "./view.js";

export type Scene = { shown: Shown; only: Tapped | null; far?: boolean };
export type Painter = { paint: (scene: Scene, room: Room) => HTMLCanvasElement | null; stop: () => void };

const printed = ["base", "lid", "skid", "holder"];

export async function shownOf(made: Made, draw: Forge["draw"]): Promise<{ shown: Shown } | { problem: string }> {
  const { look } = made.shell;
  const answer = await draw({ ...look, parts: look.parts.filter((one) => printed.includes(one.id)) });
  if (answer.kind !== "drawn") return { problem: answer.kind === "failed" ? answer.words : "The case's shape couldn't be made." };
  const [base, lid] = ["base", "lid"].map((id) => answer.parts.find((one) => one.id === id));
  if (base === undefined || lid === undefined) return { problem: "The case's shape couldn't be made." };
  return { shown: { made, base, lid, others: answer.parts.filter((one) => one.id === "skid" || one.id === "holder") } };
}

export async function sceneOfGadget(gadget: Gadget, draw: Forge["draw"]): Promise<Scene | null> {
  const made = makeOf(gadget);
  if ("problem" in made) return null;
  const drawn = await shownOf(made, draw);
  return "problem" in drawn ? null : { shown: drawn.shown, only: null };
}

export function sceneOfPart(id: PartId): Scene | null {
  const parts = [[id], ["dial", id], ["wheels", id]].find((all) => partsProblem(all as PartId[]) === null) ?? [];
  const start = started("Part", parts);
  const made = "problem" in start ? start : makeOf(start.gadget);
  if ("problem" in made) return null;
  const nothing = (which: string) => ({ id: which, positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) }) as unknown as Shown["base"];
  return { shown: { made, base: nothing("base"), lid: nothing("lid") }, only: id };
}

export function createPainter(makeView: typeof createGadgetView = createGadgetView): Painter {
  let canvas: HTMLCanvasElement | null = null;
  let view: ReturnType<typeof createGadgetView> | undefined;
  return {
    paint({ shown, only, far = false }, room) {
      if (view === undefined) {
        canvas = document.createElement("canvas");
        view = makeView(canvas);
      }
      if (view === null || canvas === null || !view.snap(shown, only, room.wide, room.tall, far ? 0.5 : undefined)) return null;
      const picture = room.canvas();
      picture.getContext("2d")?.drawImage(canvas, 0, 0, room.wide, room.tall);
      return picture;
    },
    stop() {
      view?.stop();
      view = undefined;
      canvas = null;
    },
  };
}
