import type { BeszelContainer, BeszelRead } from "../beszel/types.js";
import { serverNodes, type MapState } from "./server-map.js";
import { cutWhole } from "../../unseen.js";

export type ContainerTile = { state: MapState; line: string };

export const mostTileLine = 40;
const stateOrder: readonly MapState[] = ["unchecked", "off", "ok", "warn", "problem"];
const projectPattern = "[a-z0-9][a-z0-9_-]{0,62}";

export function worse(a: MapState, b: MapState): MapState {
  return stateOrder.indexOf(b) > stateOrder.indexOf(a) ? b : a;
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const composeNames = new Map<string, RegExp>();
export const mostComposeNames = 500;

export function matchesContainer(nodeId: string, name: string): boolean {
  if (name === nodeId) return true;
  let pattern = composeNames.get(nodeId);
  if (pattern === undefined) {
    pattern = new RegExp(`^${projectPattern}-${escaped(nodeId)}-(?:[0-9]{1,6}|run-[0-9a-f]{1,64})$`);
    if (composeNames.size < mostComposeNames) composeNames.set(nodeId, pattern);
  }
  return pattern.test(name);
}

export const quietWhy = "Beszel's agent has gone quiet";

export function seeing<T extends BeszelRead | null | undefined>(read: T): T {
  if (read === null || read === undefined || read.source.state !== "ok" || !(read.stale > 0)) return read;
  const fresh = read.containers.some((container) => serverNodes.some((node) => node.container !== undefined && matchesContainer(node.id, container.name)));
  return fresh ? read : ({ ...read, source: { state: "failed", why: quietWhy }, containers: [] } as T);
}

function cut(text: string, most: number): string {
  return text.length > most ? `${cutWhole(text, most - 1)}\u2026` : text;
}

function memoryWords(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

function tileOf(container: BeszelContainer): ContainerTile {
  if (container.health === "unhealthy") return { state: "problem", line: "Unhealthy" };
  if (container.health === "starting") return { state: "warn", line: "Starting" };
  const parts = ["Running"];
  if (container.cpu !== null && Number.isFinite(container.cpu)) parts.push(`${Math.round(container.cpu)}% CPU`);
  if (container.memoryMB !== null && Number.isFinite(container.memoryMB) && container.memoryMB >= 0) parts.push(memoryWords(container.memoryMB));
  return { state: "ok", line: cut(parts.join(" \u00b7 "), mostTileLine) };
}

export function containerTiles(read: BeszelRead | null): Map<string, ContainerTile> {
  const tiles = new Map<string, ContainerTile>();
  if (read === null || read.source.state !== "ok") return tiles;
  for (const spec of serverNodes) {
    if (spec.container === undefined) continue;
    const found = read.containers.filter((container) => matchesContainer(spec.id, container.name)).map(tileOf);
    if (found.length === 0) tiles.set(spec.id, spec.container === "always" ? { state: "problem", line: "Not running" } : { state: "off", line: "Not running" });
    else tiles.set(spec.id, found.reduce((worst, tile) => (worse(worst.state, tile.state) === worst.state ? worst : tile)));
  }
  return tiles;
}

export function joinState(doctor: { state: MapState; line: string }, tile: ContainerTile | undefined, answering: boolean): { state: MapState; line: string } {
  if (tile === undefined) return doctor;
  if (answering) return tile.state === "problem" || tile.state === "warn" ? tile : doctor;
  return worse(doctor.state, tile.state) === doctor.state ? doctor : tile;
}
