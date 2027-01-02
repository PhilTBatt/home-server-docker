import { contentTypesXml, relsXml, stlOf, zipOf } from "../forge/export.js";
import { sendThumb } from "../model-viewer.js";
import type { Model3d } from "../model/viewer3d.js";
import type { Made } from "./scan.js";

export type SaveAs = "colour" | "print";
export type Saved = { ok: true; id: string } | { ok: false; words: string; login: boolean };

export const uploadPath = "/api/model-library/upload";
export const mostBytes = 100 * 1024 * 1024;
export const cantReachWords = "The hub can't be reached, so it isn't saved. It's still here: try again in a moment.";
export const tooBigWords = "It's over 100 MB, which is more than Your models keeps.";
export const loggedOutWords = "You're logged out, so it isn't saved. Log in on the hub in another tab, then tap Save again.";
export const lockedWords = "The hub's locked down, so nothing can be saved until that's undone.";
export const oddWords = "The hub couldn't save it. It's still here: try again in a moment.";

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

export function fileName(name: string, as: SaveAs): string {
  const plain = [...name.replace(/[\u0000-\u001f\u007f\\/<>"|?*]/g, " ").replace(/\s+/g, " ").trim()].slice(0, 76).join("").trim();
  return `${plain === "" ? "Scan" : plain}${as === "colour" ? ".3mf" : ".stl"}`;
}

function escaped(text: string): string {
  return text.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").trim().slice(0, 300) || "Scan";
}

const near = (value: number): string => String(Math.round(value * 1000) / 1000);

export function partMesh(made: Pick<Made, "positions" | "indices">, first: number, count: number): { positions: Float32Array; indices: Uint32Array } {
  const at = new Map<number, number>();
  const spots: number[] = [];
  const indices = new Uint32Array(count);
  for (let i = 0; i < count; i += 1) {
    const old = made.indices[first + i];
    let now = at.get(old);
    if (now === undefined) {
      now = at.size;
      at.set(old, now);
      spots.push(made.positions[old * 3], made.positions[old * 3 + 1], made.positions[old * 3 + 2]);
    }
    indices[i] = now;
  }
  return { positions: Float32Array.from(spots), indices };
}

export function colourFile(made: Made, name: string): Uint8Array {
  const parts = made.parts.filter((part) => part.count > 0);
  const whole = Math.max(900, parts.length) + 1;
  const colours = [...new Set(parts.map((part) => part.colour))];
  const objects = parts.map((part, index) => {
    const mesh = partMesh(made, part.first, part.count);
    const corners: string[] = [];
    for (let v = 0; v < mesh.positions.length; v += 3) corners.push(`<vertex x="${near(mesh.positions[v])}" y="${near(mesh.positions[v + 1])}" z="${near(mesh.positions[v + 2])}"/>`);
    const faces: string[] = [];
    for (let t = 0; t < mesh.indices.length; t += 3) faces.push(`<triangle v1="${mesh.indices[t]}" v2="${mesh.indices[t + 1]}" v3="${mesh.indices[t + 2]}"/>`);
    return `<object id="${index + 1}" type="model"><mesh><vertices>${corners.join("")}</vertices><triangles>${faces.join("")}</triangles></mesh></object>`;
  });
  const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Application">Home Hub bench scan</metadata><resources>${objects.join("")}<object id="${whole}" type="model"><components>${parts.map((_part, index) => `<component objectid="${index + 1}"/>`).join("")}</components></object></resources><build><item objectid="${whole}"/></build></model>`;
  const settings = `<?xml version="1.0" encoding="UTF-8"?>\n<config><object id="${whole}"><metadata key="name" value="${escaped(name)}"/><metadata key="extruder" value="1"/>${parts.map((part, index) => `<part id="${index + 1}" subtype="normal_part"><metadata key="name" value="${escaped(part.name)}"/><metadata key="extruder" value="${colours.indexOf(part.colour) + 1}"/></part>`).join("")}</object></config>`;
  return zipOf([
    { name: "[Content_Types].xml", data: bytes(contentTypesXml) },
    { name: "_rels/.rels", data: bytes(relsXml) },
    { name: "3D/3dmodel.model", data: bytes(model) },
    { name: "Metadata/project_settings.config", data: bytes(JSON.stringify({ filament_colour: colours })) },
    { name: "Metadata/model_settings.config", data: bytes(settings) },
  ]);
}

export function printFile(made: Made, name: string): Uint8Array {
  return stlOf([{ name, positions: made.positions, indices: made.indices }]);
}

export async function saveScan(made: Made, name: string, as: SaveAs, send: typeof fetch = fetch): Promise<Saved> {
  const no = (words: string, login = false): Saved => ({ ok: false, words, login });
  const body = as === "colour" ? colourFile(made, name) : printFile(made, name);
  if (body.length > mostBytes) return no(tooBigWords);
  let response: Response;
  try {
    response = await send(uploadPath, { method: "POST", headers: { "Content-Type": "application/octet-stream", "File-Name": encodeURIComponent(fileName(name, as)) }, body: body as Uint8Array<ArrayBuffer> });
  } catch {
    return no(cantReachWords);
  }
  const reply: unknown = await response.json().catch(() => null);
  const said = typeof reply === "object" && reply !== null ? (reply as { model?: { id?: unknown }; error?: unknown }) : {};
  if (response.ok && typeof said.model?.id === "string") return { ok: true, id: said.model.id };
  if (response.status === 401) return no(loggedOutWords, true);
  if (response.status === 413) return no(tooBigWords);
  if (response.status === 423) return no(lockedWords);
  return no(typeof said.error === "string" && said.error !== "" ? `${said.error.replace(/\.$/, "")}.` : oddWords);
}

export const sendPicture = (viewer: Model3d, id: string, send: typeof fetch = fetch): Promise<boolean> => sendThumb(viewer, id, send);
