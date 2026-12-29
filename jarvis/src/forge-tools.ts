import { createCircuitGate, isCircuitTool, type CircuitGate } from "./circuit-tools.js";
import { forgeOps, mostForgeOps } from "./forge-format.js";
import { gadgetStudioNoYesTools } from "./gadget-studio-tools.js";
import type { PcGate } from "./pc-tools.js";

export const forgeReadTools = ["get_studio_design"];
export const forgeNoYesTools = ["change_studio_design", "show_studio_design"];
export const showStudioDesignText = "put the design open in the Design studio on the wall's workbench";
export const forgeOddChange = "change the open design in a way the studio won't accept";

export type ForgeGate = Pick<CircuitGate, "asks" | "saw">;

const idPattern = /^[a-z][a-z0-9-]{0,23}$/;
const sizePattern = /^[a-z][a-z0-9_]{0,23}$/;

export function isForgeTool(name: string): boolean {
  return forgeReadTools.includes(name) || forgeNoYesTools.includes(name);
}

export function forgeGateOn(pc: PcGate): ForgeGate {
  const gate = createCircuitGate();
  const mine = (tool?: string) => gate.saw(tool !== undefined && (isForgeTool(tool) || gadgetStudioNoYesTools.includes(tool)) ? "get_circuit" : tool !== undefined && isCircuitTool(tool) ? undefined : tool);
  const { spoke, saw, fresh } = pc;
  pc.spoke = (own) => {
    spoke(own);
    gate.spoke(own);
  };
  pc.saw = (tool) => {
    saw(tool);
    mine(tool);
  };
  pc.fresh = (startOutside) => {
    fresh(startOutside);
    gate.fresh(startOutside);
  };
  return { asks: () => gate.asks(), saw: mine };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function amount(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(Math.round(value * 100) / 100);
  return typeof value === "string" && /^[a-z0-9_+\-*/(). ,]{1,60}$/.test(value) ? `'${value}'` : null;
}

function opText(op: unknown): string | null {
  if (!isObject(op) || typeof op.op !== "string" || !forgeOps.includes(op.op)) return null;
  const id = typeof op.id === "string" && idPattern.test(op.id) ? op.id : null;
  switch (op.op) {
    case "size": {
      const value = amount(op.value);
      return typeof op.name === "string" && sizePattern.test(op.name) && typeof op.value === "number" && value !== null ? `make the size ${op.name} ${value}` : null;
    }
    case "unsize":
      return typeof op.name === "string" && sizePattern.test(op.name) ? `take away the size ${op.name}` : null;
    case "gap":
      return amount(op.value) === null ? null : `make the gap ${amount(op.value)} mm`;
    case "add": {
      const part = op.part;
      return isObject(part) && typeof part.id === "string" && idPattern.test(part.id) ? `add a part (${part.id})` : null;
    }
    case "remove":
      return id === null ? null : `remove ${id}`;
    case "move":
      return id === null ? null : `move ${id}`;
    case "turn":
      return id === null ? null : `turn ${id}`;
    case "shape":
      return id === null ? null : `give ${id} a new shape`;
    case "set":
      return id === null || typeof op.key !== "string" || !/^[a-z]+(\.\d{1,3}){0,2}$/.test(op.key) || amount(op.value) === null ? null : `set ${id}'s ${op.key} to ${amount(op.value)}`;
    case "rename":
      return id === null ? null : `rename ${id}`;
    case "colour":
      return id === null ? null : `recolour ${id}`;
    case "does":
      return id === null ? null : `rewrite what ${id} does`;
    case "merge":
      return id === null || typeof op.other !== "string" || !idPattern.test(op.other) || (op.how !== "join" && op.how !== "cut") ? null : op.how === "join" ? `join ${op.other} onto ${id}` : `cut ${op.other} out of ${id}`;
    case "joint":
      return isObject(op.joint) && typeof op.joint.part === "string" && idPattern.test(op.joint.part) ? `give ${op.joint.part} a joint` : null;
    case "unjoint":
      return id === null ? null : `take away the joint ${id}`;
    case "link":
      return "link two joints";
    case "unlink":
      return "take away a link";
    case "drive":
      return "change how it's driven";
    case "ends":
      return "change whether it's meant to stop";
    case "note":
      return "rewrite its note";
    default:
      return null;
  }
}

export function changeStudioDesignText(input: unknown): string {
  if (!isObject(input) || !Array.isArray(input.ops) || input.ops.length < 1 || input.ops.length > mostForgeOps) return forgeOddChange;
  const said = input.ops.map(opText);
  if (said.some((one) => one === null)) return forgeOddChange;
  return `change the design open in the Design studio: ${said.join(", then ")}`;
}
