import { createForge } from "../forge/worker-client.js";
import type { fetchPieces } from "../pieces/show.js";
import type { Room } from "../studio/thumb.js";
import type { Hub } from "./api.js";
import { qualities } from "./draw.js";
import { readExplanation, type Explanation } from "./format.js";
import { shapesFor } from "./from-model.js";
import { stillOf } from "./play.js";
import { prepare, type Maker } from "./prepare.js";
import { readyMade } from "./ready.js";
import { createScreen, noOrbit, type Screen } from "./screen.js";
import type { Design } from "../forge/model.js";

export type Shown = { explanation: Explanation; design: Design };
export type Pictures = { read: (id: string, signal: AbortSignal) => Promise<Shown | null>; draw: (film: Shown, room: Room) => Promise<HTMLCanvasElement | null>; stop: () => void };
export type PicturesNeeds = { hub: Pick<Hub, "get">; pieces: typeof fetchPieces; makeMaker?: () => Maker; makeScreen?: typeof createScreen };

const ownMaker = (): Maker => {
  const forge = createForge();
  return { draw: forge.draw, run: (design, fine) => forge.ask({ kind: "run", design, fine }), stop: forge.stop };
};

export function firstLook(explanation: Explanation): Explanation {
  const [first] = explanation.moments;
  if (first === undefined) return explanation;
  const { run: _, ...still } = first;
  return { ...explanation, runs: [], moments: [still] };
}

export function createPictures({ hub, pieces, makeMaker = ownMaker, makeScreen = createScreen }: PicturesNeeds): Pictures {
  let maker: Maker | null = null;
  let stage: { canvas: HTMLCanvasElement; screen: Screen } | null = null;
  const stageNow = () => {
    if (stage !== null && stage.screen.lost()) stop(false);
    if (stage !== null) return stage;
    const canvas = document.createElement("canvas");
    const screen = makeScreen(canvas, document.createElement("canvas"));
    if (screen !== null) stage = { canvas, screen };
    return stage;
  };
  const stop = (all = true) => {
    if (stage !== null) {
      stage.screen.close();
      stage.canvas.getContext?.("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    }
    stage = null;
    if (!all) return;
    maker?.stop?.();
    maker = null;
  };
  return {
    async read(id, signal) {
      const reply = await hub.get(id);
      if (!reply.ok || signal.aborted) return null;
      const read = readExplanation(reply.value.explanation, readyMade);
      return "problem" in read ? null : { explanation: firstLook(read.explanation), design: read.design };
    },
    async draw({ explanation, design }, room) {
      maker ??= makeMaker();
      const own = await shapesFor(explanation, maker, pieces);
      if ("problem" in own || room.signal.aborted) return null;
      const ready = await prepare(explanation, design, own.maker);
      if ("problem" in ready || room.signal.aborted) return null;
      const on = stageNow();
      if (on === null) return null;
      on.screen.load(ready.film, ready.loaded);
      on.screen.size(room.wide, room.tall, 1);
      on.screen.draw(stillOf(ready.film, 0), noOrbit, room.wide > 400 ? qualities.fine : qualities.light, 1);
      const picture = room.canvas();
      picture.getContext("2d")?.drawImage(on.canvas, 0, 0, picture.width, picture.height);
      return picture;
    },
    stop: () => stop(),
  };
}
