import type { PieceShow } from "./engine.js";

const load = () => import("../pieces/for-bench.js");

export type PieceDrawer = PieceShow & { drawStep: (canvas: HTMLCanvasElement, step: number) => void };

export async function openPieces(id: string): Promise<PieceDrawer | null> {
  const show = await (await load()).openPieces(id);
  return "failed" in show ? null : show;
}

export async function writePieces(id: string): Promise<string | null> {
  const wrote = await (await load()).writeSteps(id, null);
  return wrote.ok ? null : wrote.says;
}
