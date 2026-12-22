import { openZip, ZipRefused } from "../workshop/zip.js";
import { unseenCharacters } from "../../unseen.js";

export type PrintSettings = { layerHeight: number | null; nozzleTemp: number | null; bedTemp: number | null; bedType: string | null; infill: number | null; walls: number | null; supports: boolean | null; profile: string | null; filamentProfile: string | null; speed: string | null };

export const projectSettingsName = "Metadata/project_settings.config";
export const projectSettingsMost = 2 * 1024 * 1024;
export const mostSettingWords = 60;
export const settingsChecked = false;
export const speeds: readonly string[] = ["silent", "standard", "sport", "ludicrous"];
export const bedTempKeys: readonly { match: RegExp; key: string }[] = [
  { match: /textured/i, key: "textured_plate_temp" },
  { match: /supertack/i, key: "supertack_plate_temp" },
  { match: /cool/i, key: "cool_plate_temp" },
  { match: /engineering/i, key: "eng_plate_temp" },
  { match: /high temp|smooth pei/i, key: "hot_plate_temp" },
];

export const noSettings: PrintSettings = { layerHeight: null, nozzleTemp: null, bedTemp: null, bedType: null, infill: null, walls: null, supports: null, profile: null, filamentProfile: null, speed: null };

function first(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

function usedOf(value: unknown, filaments: readonly number[]): unknown {
  if (!Array.isArray(value)) return value;
  const found: unknown[] = filaments.length === 0 ? value : filaments.map((id) => value[id - 1]);
  return found.every((one) => one === found[0]) ? found[0] : undefined;
}

function amount(value: unknown, least: number, most: number): number | null {
  const one = first(value);
  const text = typeof one === "number" ? String(one) : typeof one === "string" ? one.trim().replace(/%$/, "") : "";
  if (!/^\d{1,4}(\.\d{1,4})?$/.test(text)) return null;
  const read = Number(text);
  return read >= least && read <= most ? read : null;
}

export function settingWords(value: unknown): string | null {
  const one = first(value);
  if (typeof one !== "string" || one.length > 400) return null;
  const flat = one.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  const cut = [...flat].slice(0, mostSettingWords).join("").trim();
  return cut !== "" && /^[A-Za-z0-9][A-Za-z0-9 .,@()+_/#-]*$/.test(cut) ? cut : null;
}

export function readProjectSettings(text: string, filaments: readonly number[] = []): PrintSettings {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ...noSettings };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { ...noSettings };
  const all = value as Record<string, unknown>;
  const own = (key: string): unknown => (Object.hasOwn(all, key) ? all[key] : undefined);
  const bedType = settingWords(own("curr_bed_type"));
  const bedKey = bedType === null ? undefined : bedTempKeys.find((one) => one.match.test(bedType))?.key;
  const supports = first(own("enable_support"));
  return {
    layerHeight: amount(own("layer_height"), 0.04, 1),
    nozzleTemp: amount(usedOf(own("nozzle_temperature"), filaments), 100, 350),
    bedTemp: bedKey === undefined ? null : amount(usedOf(own(bedKey), filaments), 0, 130),
    bedType,
    infill: amount(own("sparse_infill_density"), 0, 100),
    walls: amount(own("wall_loops"), 0, 50),
    supports: supports === "1" || supports === 1 || supports === true ? true : supports === "0" || supports === 0 || supports === false ? false : null,
    profile: settingWords(own("print_settings_id")),
    filamentProfile: settingWords(usedOf(own("filament_settings_id"), filaments)),
    speed: null,
  };
}

export async function readPrintSettings(path: string, filaments: readonly number[] = []): Promise<PrintSettings | null> {
  try {
    const zip = await openZip(path);
    try {
      if (!zip.entries().some((entry) => entry.name === projectSettingsName)) return null;
      return readProjectSettings((await zip.read(projectSettingsName, projectSettingsMost)).toString("utf8"), filaments);
    } finally {
      await zip.close();
    }
  } catch (error) {
    if (error instanceof ZipRefused || (error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function part(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1000);
}

function wordsOrNone(value: unknown): value is string | null {
  return value === null || (typeof value === "string" && value !== "" && settingWords(value) === value);
}

export function isSettings(value: unknown): value is PrintSettings {
  if (typeof value !== "object" || value === null || Array.isArray(value) || Object.keys(value).length !== 10) return false;
  const one = value as Record<string, unknown>;
  return part(one.layerHeight) && part(one.nozzleTemp) && part(one.bedTemp) && part(one.infill) && part(one.walls) && wordsOrNone(one.bedType) && wordsOrNone(one.profile) && wordsOrNone(one.filamentProfile) && (one.supports === null || typeof one.supports === "boolean") && (one.speed === null || (typeof one.speed === "string" && speeds.includes(one.speed)));
}

export function settingsLine(settings: PrintSettings | null): string {
  if (settings === null) return "settings not known";
  const parts = [settings.layerHeight === null ? null : `${settings.layerHeight} mm layers`, settings.nozzleTemp === null ? null : `nozzle ${settings.nozzleTemp} °C`, settings.bedTemp === null ? null : `bed ${settings.bedTemp} °C`, settings.bedType, settings.infill === null ? null : `${settings.infill}% infill`, settings.walls === null ? null : `${settings.walls} wall${settings.walls === 1 ? "" : "s"}`, settings.supports === null ? null : settings.supports ? "supports on" : "supports off", settings.profile, settings.speed === null ? null : `${settings.speed} speed`].filter((one): one is string => one !== null);
  return parts.length === 0 ? "settings not known" : parts.join(", ");
}
