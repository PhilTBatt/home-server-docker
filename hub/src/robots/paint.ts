import { basisOf, facesOf, project, type Camera, type Face, type Solid } from "./view3d.js";
import type { Vec } from "./model.js";
import { cell } from "./rooms.js";

export type Palette = { ground: string; line: string; text: string; muted: string; accent: string; kinds: Record<string, [number, number, number]> };
export type Picture = { solids: readonly Solid[]; selected: string | null; pads: readonly { x: number; y: number }[]; trail: readonly number[]; target: [number, number] | null; grid: boolean; dim: readonly string[]; tiles?: readonly (readonly [number, number])[] };
export type Pen = Pick<CanvasRenderingContext2D, "beginPath" | "moveTo" | "lineTo" | "closePath" | "fill" | "stroke" | "arc" | "clearRect" | "fillRect" | "setLineDash"> & { fillStyle: string | CanvasGradient | CanvasPattern; strokeStyle: string | CanvasGradient | CanvasPattern; lineWidth: number; globalAlpha: number; lineJoin: CanvasLineJoin };

export const palette: Palette = {
  ground: "#080c13",
  line: "#22314a",
  text: "#e4ecf5",
  muted: "#a9b8ca",
  accent: "#5fd4f4",
  kinds: {
    plate: [143, 168, 255],
    beam: [95, 212, 244],
    foot: [255, 159, 90],
    wheel: [201, 212, 224],
    ball: [245, 213, 71],
    weight: [169, 184, 202],
    model: [194, 143, 255],
    pico: [94, 227, 176],
    omni: [201, 212, 224],
    battery: [78, 96, 122],
    tilt: [194, 143, 255],
    distance: [194, 143, 255],
    touch: [194, 143, 255],
    block: [34, 49, 74],
  },
};

export const gridStep = 100;
export const gridReach = 1000;

function tone(kind: string, shade: number, colours: Palette): string {
  const [r, g, b] = colours.kinds[kind] ?? [160, 160, 160];
  return `rgb(${Math.round(r * shade)},${Math.round(g * shade)},${Math.round(b * shade)})`;
}

function line(pen: Pen, camera: Camera, a: Vec, b: Vec): void {
  const from = project(camera, a);
  const to = project(camera, b);
  if (from === null || to === null) return;
  pen.moveTo(from.x, from.y);
  pen.lineTo(to.x, to.y);
}

export function paint(pen: Pen, camera: Camera, picture: Picture, colours: Palette = palette): number {
  pen.globalAlpha = 1;
  pen.setLineDash([]);
  pen.fillStyle = colours.ground;
  pen.fillRect(0, 0, camera.width, camera.height);
  if (picture.grid) {
    const eye = basisOf(camera).eye;
    const cx = Math.round(camera.target[0] / gridStep) * gridStep;
    const cz = Math.round(camera.target[2] / gridStep) * gridStep;
    pen.beginPath();
    for (let at = -gridReach; at <= gridReach; at += gridStep) {
      if (eye[1] <= 1) break;
      line(pen, camera, [cx + at, 0, cz - gridReach], [cx + at, 0, cz + gridReach]);
      line(pen, camera, [cx - gridReach, 0, cz + at], [cx + gridReach, 0, cz + at]);
    }
    pen.strokeStyle = colours.line;
    pen.lineWidth = 1;
    pen.stroke();
  }
  if (picture.tiles !== undefined && picture.tiles.length > 0) {
    const half = cell / 2;
    pen.globalAlpha = 0.28;
    pen.fillStyle = colours.accent;
    pen.beginPath();
    for (const [x, z] of picture.tiles) {
      const corners = [[-half, -half], [half, -half], [half, half], [-half, half]].flatMap(([a, b]) => project(camera, [x + (a as number), 0, z + (b as number)]) ?? []);
      if (corners.length < 4) continue;
      corners.forEach((at, first) => (first === 0 ? pen.moveTo(at.x, at.y) : pen.lineTo(at.x, at.y)));
      pen.closePath();
    }
    pen.fill();
    pen.globalAlpha = 1;
  }
  const faces = facesOf(camera, picture.solids);
  pen.lineJoin = "round";
  const draw = (face: Face): void => {
    const chosen = face.id === picture.selected;
    pen.globalAlpha = picture.dim.includes(face.id) ? 0.35 : 1;
    pen.beginPath();
    if (face.round > 0) pen.arc(face.points[0] as number, face.points[1] as number, face.round, 0, Math.PI * 2);
    else {
      pen.moveTo(face.points[0] as number, face.points[1] as number);
      for (let at = 2; at < face.points.length; at += 2) pen.lineTo(face.points[at] as number, face.points[at + 1] as number);
      pen.closePath();
    }
    pen.fillStyle = tone(face.kind, face.shade, colours);
    pen.fill();
    pen.strokeStyle = chosen ? colours.text : colours.ground;
    pen.lineWidth = chosen ? 2 : 1;
    pen.stroke();
  };
  for (const face of faces) if (face.kind === "block") draw(face);
  if (picture.target !== null) {
    const at = project(camera, [picture.target[0], 0, picture.target[1]]);
    if (at !== null) {
      pen.beginPath();
      pen.arc(at.x, at.y, 9, 0, Math.PI * 2);
      pen.strokeStyle = colours.accent;
      pen.lineWidth = 3;
      pen.stroke();
    }
  }
  if (picture.trail.length >= 4) {
    pen.beginPath();
    let started = false;
    for (let at = 0; at + 1 < picture.trail.length; at += 2) {
      const seen = project(camera, [picture.trail[at] as number, 1, picture.trail[at + 1] as number]);
      if (seen === null) continue;
      if (started) pen.lineTo(seen.x, seen.y);
      else pen.moveTo(seen.x, seen.y);
      started = true;
    }
    pen.strokeStyle = colours.accent;
    pen.lineWidth = 2;
    pen.setLineDash([6, 5]);
    pen.stroke();
    pen.setLineDash([]);
  }
  for (const face of faces) if (face.kind !== "block") draw(face);
  pen.globalAlpha = 1;
  for (const pad of picture.pads) {
    pen.beginPath();
    pen.arc(pad.x, pad.y, 9, 0, Math.PI * 2);
    pen.fillStyle = colours.ground;
    pen.fill();
    pen.strokeStyle = colours.accent;
    pen.lineWidth = 2;
    pen.stroke();
    pen.beginPath();
    pen.moveTo(pad.x - 4, pad.y);
    pen.lineTo(pad.x + 4, pad.y);
    pen.moveTo(pad.x, pad.y - 4);
    pen.lineTo(pad.x, pad.y + 4);
    pen.stroke();
  }
  return faces.length;
}
