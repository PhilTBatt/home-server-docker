import { machines } from "../forge/machines.js";
import { emptyDesign, type Design } from "../forge/model.js";
import { things } from "../forge/shelf.js";

export type ReadyMade = { id: string; name: string; about: string };

export const readyMades: readonly ReadyMade[] = [...things.map(({ id, name, about }) => ({ id, name, about })), ...machines.map(({ id, name, about }) => ({ id, name, about }))];

export function readyMade(id: string): Design | null {
  const thing = things.find((one) => one.id === id);
  if (thing !== undefined) return thing.make();
  const machine = machines.find((one) => one.id === id);
  if (machine === undefined) return null;
  const made = machine.make();
  return { ...emptyDesign(), parts: made.parts, joints: made.joints, links: made.links, drive: made.drive, back: made.back, ends: made.ends ?? "runs" };
}
