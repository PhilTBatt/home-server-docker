import { envOf, evalNum, isSizeName, shapeAt, type Design, type Num, type Op, type Part, type Shape } from "./model.js";
import type { V3 } from "./pose.js";
import type { Box3 } from "./snap.js";

export type HandleId = "x+" | "x-" | "y+" | "y-" | "z+" | "z-" | "lift";
export type Handle = { id: HandleId; at: V3; axis: 0 | 1 | 2; sign: 1 | -1 };
export type Pull = { key: string; per: number; shift: number };

export const least = 0.5;

export function mainPath(shape: Shape): number[] {
  const path: number[] = [];
  let at = shape;
  while ((at.kind === "cut" || at.kind === "join") && at.at === undefined && at.turn === undefined && at.of[0] !== undefined) {
    path.push(0);
    at = at.of[0];
  }
  return path;
}

export function mainSolid(part: Part): Shape | null {
  const found = shapeAt(part.shape, mainPath(part.shape));
  return found === null || found.at !== undefined || found.turn !== undefined ? null : found;
}

function straight(design: Design, part: Part): boolean {
  const env = envOf(design);
  return part.turn.every((one) => Math.abs(evalNum(one, env) ?? 1) < 1e-9);
}

export function pullOf(solid: Shape, id: HandleId): Pull | null {
  const axis = id.charAt(0);
  const up = id === "z+";
  const down = id === "z-";
  switch (solid.kind) {
    case "box":
    case "wedge":
      return { key: `size.${axis === "x" ? 0 : axis === "y" ? 1 : 2}`, per: 1, shift: up ? 0 : down ? -1 : id.charAt(1) === "+" ? 0.5 : -0.5 };
    case "cylinder":
    case "cone":
      return axis === "z" ? { key: "h", per: 1, shift: up ? 0 : -1 } : { key: "r", per: 1, shift: 0 };
    case "sphere":
      return up ? { key: "r", per: 0.5, shift: 0 } : down ? null : { key: "r", per: 1, shift: 0 };
    case "extrude":
    case "text":
    case "gear":
    case "rack":
    case "ratchet":
    case "cam":
      return up ? { key: "h", per: 1, shift: 0 } : null;
    default:
      return null;
  }
}

export function handlesOf(design: Design, part: Part, box: Box3): Handle[] {
  const centre: V3 = [((box.min[0] as number) + (box.max[0] as number)) / 2, ((box.min[1] as number) + (box.max[1] as number)) / 2, ((box.min[2] as number) + (box.max[2] as number)) / 2];
  const out: Handle[] = [{ id: "lift", at: [centre[0], centre[1], box.max[2] as number], axis: 2, sign: 1 }];
  const solid = mainSolid(part);
  if (solid === null || !straight(design, part)) return out;
  const each: [HandleId, 0 | 1 | 2, 1 | -1][] = [
    ["x+", 0, 1],
    ["x-", 0, -1],
    ["y+", 1, 1],
    ["y-", 1, -1],
    ["z+", 2, 1],
  ];
  for (const [id, axis, sign] of each) {
    if (pullOf(solid, id) === null) continue;
    const at: V3 = [centre[0], centre[1], centre[2]];
    at[axis] = (sign === 1 ? box.max[axis] : box.min[axis]) as number;
    out.push({ id, at, axis, sign });
  }
  return out;
}

function current(solid: Shape, key: string): Num | null {
  const [word, index] = key.split(".") as [string, string | undefined];
  const record = solid as unknown as Record<string, unknown>;
  const value = index === undefined ? record[word] : (record[word] as unknown[] | undefined)?.[Number(index)];
  return typeof value === "number" || typeof value === "string" ? value : null;
}

export function pullOps(design: Design, part: Part, id: HandleId, delta: number): { ops: Op[]; value: number; key: string } | { problem: string } {
  const env = envOf(design);
  const solid = mainSolid(part);
  const pull = solid === null ? null : pullOf(solid, id);
  if (solid === null || pull === null || !straight(design, part)) return { problem: `${part.name} can't be pulled from there: type the size instead.` };
  const was = current(solid, pull.key);
  const before = was === null ? null : evalNum(was, env);
  if (was === null || before === null) return { problem: "That size can't be worked out." };
  const next = Math.max(least, Math.round((before + delta * pull.per) * 10) / 10);
  const change = (next - before) / pull.per;
  const ops: Op[] = [];
  if (typeof was === "string") {
    if (!isSizeName(was) || !design.sizes.some((one) => one.name === was)) return { problem: `That's worked out from '${was}': change the sizes it's made of instead.` };
    ops.push({ op: "size", name: was, value: next });
  } else ops.push({ op: "set", id: part.id, path: mainPath(part.shape), key: pull.key, value: next });
  if (pull.shift !== 0 && Math.abs(change) > 1e-9) {
    const axis = id.charAt(0) === "x" ? 0 : id.charAt(0) === "y" ? 1 : 2;
    const at = part.at.map((one) => evalNum(one, env) ?? 0) as V3;
    if (typeof part.at[axis] === "string") return { ops, value: next, key: pull.key };
    at[axis] = Math.round(((at[axis] as number) + change * pull.shift) * 100) / 100;
    ops.push({ op: "move", id: part.id, at: part.at.map((one, k) => (k === axis ? (at[axis] as number) : one)) as [Num, Num, Num] });
    for (const joint of design.joints) if (joint.part === part.id) ops.push({ op: "joint", joint });
  }
  return { ops, value: next, key: pull.key };
}

export type Row = { label: string; path: number[]; key: string; value: Num; worked: number | null };

const labels: Readonly<Record<string, string>> = { "size.0": "Wide", "size.1": "Deep", "size.2": "Tall", r: "Radius", h: "Tall", top: "Top radius", round: "Round the edges", size: "Letter height", module: "Tooth size (module)", bore: "Hole radius", back: "Back", depth: "Tooth depth", lift: "Lift", rim: "Rim" };

export function rowsOf(design: Design, part: Part): Row[] {
  const env = envOf(design);
  const solid = mainSolid(part);
  if (solid === null) return [];
  const path = mainPath(part.shape);
  const rows: Row[] = [];
  const record = solid as unknown as Record<string, unknown>;
  const push = (key: string, value: unknown) => {
    if (typeof value === "number" || typeof value === "string") rows.push({ label: labels[key] ?? key, path, key, value, worked: evalNum(value, env) });
  };
  if (solid.kind === "box" || solid.kind === "wedge") solid.size.forEach((value, at) => push(`size.${at}`, value));
  for (const key of ["r", "top", "h", "size", "module", "bore", "back", "depth", "lift", "rim"]) if (key !== "size" || solid.kind === "text") push(key, record[key]);
  if (solid.kind === "box" || solid.kind === "cylinder" || solid.kind === "extrude") push("round", record.round ?? 0);
  return rows;
}
