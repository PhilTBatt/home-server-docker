import { cutWhole, unseenCharacters } from "../../unseen.js";

export const mostScadBytes = 32 * 1024;
export const mostParams = 12;
export const mostLabel = 40;
export const mostDesignTitle = 60;
export const mostRequest = 400;
export const paramNamePattern = /^[a-z][a-z0-9_]{0,31}$/;
export const paramUnits = ["mm", "deg", ""] as const;
export const refusedSays = "OpenSCAD's include, use, import(), surface(), dxf_dim(), dxf_cross() and file= read other files, so the designer refuses any model that has them: a design is one self-contained file";

export type ParamUnit = (typeof paramUnits)[number];
export type DesignParam = { name: string; label: string; value: number; min: number; max: number; step: number; unit: ParamUnit };
export type DesignDraft = { title: string; scad: string; params: DesignParam[] };
export type DesignRead = { design: DesignDraft } | { refused: string };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function designWords(value: unknown, most: number): string | null {
  if (typeof value !== "string") return null;
  const flat = value.slice(0, 4000).replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  const cut = cutWhole(flat, most).trim();
  return cut === "" ? null : cut;
}

export function withoutComments(scad: string): string {
  let out = "";
  let at = 0;
  while (at < scad.length) {
    if (scad.startsWith("//", at)) {
      const end = scad.indexOf("\n", at);
      at = end === -1 ? scad.length : end;
      out += " ";
    } else if (scad.startsWith("/*", at)) {
      const end = scad.indexOf("*/", at + 2);
      at = end === -1 ? scad.length : end + 2;
      out += " ";
    } else if (scad[at] === '"') {
      at += 1;
      while (at < scad.length && scad[at] !== '"') at += scad[at] === "\\" ? 2 : 1;
      at += 1;
      out += '""';
    } else {
      out += scad[at];
      at += 1;
    }
  }
  return out;
}

export function refusedStatement(scad: string): string | null {
  for (const text of [scad, withoutComments(scad)]) {
    if (/(^|[^A-Za-z0-9_$])(include|use)\s*</.test(text)) return "include or use";
    if (/(^|[^A-Za-z0-9_$])(import|surface|dxf_dim|dxf_cross)\s*\(/.test(text)) return "import or surface";
    if (/(^|[^A-Za-z0-9_$])file\s*=/.test(text)) return "file";
  }
  return null;
}

function amount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 100_000 ? Math.round(value * 1000) / 1000 : null;
}

export function assigns(scad: string, name: string): boolean {
  return new RegExp(`(^|[;\\n])[ \\t]*${name}[ \\t]*=[^=]`).test(scad);
}

function readParam(value: unknown, scad: string): DesignParam | string {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "label,max,min,name,step,unit,value") return "each size needs exactly name, label, value, min, max, step and unit";
  if (typeof value.name !== "string" || !paramNamePattern.test(value.name)) return "a size's name is lowercase letters, digits and underscores, starting with a letter";
  const label = designWords(value.label, mostLabel);
  if (label === null) return `the size ${value.name} has no label`;
  const [now, min, max, step] = [amount(value.value), amount(value.min), amount(value.max), amount(value.step)];
  if (now === null || min === null || max === null || step === null) return `the size ${value.name} needs plain numbers`;
  if (!(min < max) || now < min || now > max || !(step > 0) || step > max - min) return `the size ${value.name} must sit between its min and max, with a step that fits`;
  if (!(paramUnits as readonly unknown[]).includes(value.unit)) return `the size ${value.name} has a unit other than mm, deg or none`;
  if (!assigns(scad, value.name)) return `the size ${value.name} isn't set at the top of the OpenSCAD file, so changing it would do nothing`;
  return { name: value.name, label, value: now, min, max, step, unit: value.unit as ParamUnit };
}

export function readDesign(value: unknown): DesignRead {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "params,scad,title") return { refused: "a design is exactly { title, scad, params }" };
  const title = designWords(value.title, mostDesignTitle);
  if (title === null) return { refused: "the design has no title" };
  if (typeof value.scad !== "string" || value.scad.trim() === "" || Buffer.byteLength(value.scad) > mostScadBytes || value.scad.includes("\0")) return { refused: `the OpenSCAD source must be text of at most ${mostScadBytes / 1024} KB` };
  const scad = value.scad.replace(/\r\n?/g, "\n");
  if (refusedStatement(scad) !== null) return { refused: refusedSays };
  if (!Array.isArray(value.params) || value.params.length > mostParams) return { refused: `a design has at most ${mostParams} named sizes` };
  const params: DesignParam[] = [];
  for (const one of value.params as unknown[]) {
    const param = readParam(one, scad);
    if (typeof param === "string") return { refused: param };
    if (params.some((other) => other.name === param.name)) return { refused: `the size ${param.name} is there twice` };
    params.push(param);
  }
  return { design: { title, scad, params } };
}

export function valuesOf(design: DesignDraft): Record<string, number> {
  return Object.fromEntries(design.params.map((param) => [param.name, param.value]));
}

export function withValues(design: DesignDraft, values: unknown): DesignDraft | null {
  if (!isObject(values)) return null;
  const names = Object.keys(values);
  if (names.length === 0 || names.some((name) => !design.params.some((param) => param.name === name))) return null;
  const params: DesignParam[] = [];
  for (const param of design.params) {
    if (!Object.hasOwn(values, param.name)) {
      params.push(param);
      continue;
    }
    const next = amount(values[param.name]);
    if (next === null || next < param.min || next > param.max) return null;
    params.push({ ...param, value: next });
  }
  return { ...design, params };
}

function labelFrom(name: string, comment: string | undefined): string {
  return designWords((comment ?? "").replace(/\[[^\]]*\]/g, ""), mostLabel) ?? name.replace(/_/g, " ").replace(/^./, (first) => first.toUpperCase());
}

export function paramsFromScad(scad: string): DesignParam[] {
  const params: DesignParam[] = [];
  for (const line of scad.replace(/\r\n?/g, "\n").split("\n")) {
    if (/^\s*(module|function)\b/.test(line)) break;
    const found = /^([a-z][a-z0-9_]{0,31})\s*=\s*(-?\d{1,6}(?:\.\d{1,3})?)\s*;\s*(?:\/\/\s*(.*))?$/.exec(line.trim());
    if (found === null || params.length >= mostParams || params.some((one) => one.name === found[1])) continue;
    const value = Number(found[2]);
    const range = /\[\s*(-?\d+(?:\.\d+)?)\s*:\s*(?:(\d+(?:\.\d+)?)\s*:\s*)?(-?\d+(?:\.\d+)?)\s*\]/.exec(found[3] ?? "");
    const whole = Number.isInteger(value);
    const min = range === null ? (whole && value > 1 ? Math.max(1, Math.round(value / 4)) : value > 0 ? Math.round((value / 4) * 10) / 10 : value < 0 ? value * 4 : 0) : Number(range[1]);
    const max = range === null ? (value > 0 ? value * 4 : value < 0 ? Math.round((value / 4) * 10) / 10 : 10) : Number(range[3]);
    const step = range !== null && range[2] !== undefined ? Number(range[2]) : whole && Number.isInteger(min) && max - min >= 4 ? 1 : Math.min(0.1, 10 ** -(found[2]?.split(".")[1] ?? "").length);
    const unit: ParamUnit = /angle|deg|tilt|slope/.test(found[1]) ? "deg" : /count|number|holes|sides|teeth/.test(found[1]) ? "" : "mm";
    if (!(min < max) || value < min || value > max || !(step > 0) || step > max - min) continue;
    params.push({ name: found[1], label: labelFrom(found[1], found[3]), value, min, max, step, unit });
  }
  return params;
}
