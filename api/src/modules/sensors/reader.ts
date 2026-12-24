import { boardIdPattern } from "./boards.js";

export const mostPostBytes = 512;
export const tempRange = [-40, 85] as const;
export const humidityRange = [0, 100] as const;
export const lightRange = [0, 100_000] as const;
export const pressureRange = [300, 1100] as const;
export const mostUptime = 4_294_967_295;
export const readingKeys = ["temp", "humidity", "motion", "light", "open", "pressure"] as const;

export type Readings = { temp?: number; humidity?: number; motion?: boolean; light?: number; open?: boolean; pressure?: number };
export type Post = { board: string; uptime: number; readings: Readings };

function within(value: unknown, range: readonly [number, number]): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= range[0] && value <= range[1];
}

export function readPost(body: unknown): Post | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const post = body as Record<string, unknown>;
  if (Object.keys(post).sort().join(",") !== "board,readings,uptime,v" || post.v !== 1) return null;
  if (typeof post.board !== "string" || !boardIdPattern.test(post.board)) return null;
  if (typeof post.uptime !== "number" || !Number.isInteger(post.uptime) || post.uptime < 0 || post.uptime > mostUptime) return null;
  if (typeof post.readings !== "object" || post.readings === null || Array.isArray(post.readings)) return null;
  const given = post.readings as Record<string, unknown>;
  const keys = Object.keys(given);
  if (keys.length === 0 || keys.some((key) => !(readingKeys as readonly string[]).includes(key))) return null;
  const readings: Readings = {};
  for (const key of keys) {
    const value = given[key];
    if (key === "temp" && within(value, tempRange)) readings.temp = Math.round(value * 10) / 10;
    else if (key === "humidity" && within(value, humidityRange)) readings.humidity = Math.round(value * 10) / 10;
    else if (key === "light" && within(value, lightRange)) readings.light = Math.round(value);
    else if (key === "pressure" && within(value, pressureRange)) readings.pressure = Math.round(value * 10) / 10;
    else if (key === "motion" && typeof value === "boolean") readings.motion = value;
    else if (key === "open" && typeof value === "boolean") readings.open = value;
    else return null;
  }
  return { board: post.board, uptime: post.uptime, readings };
}
