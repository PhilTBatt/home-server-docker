import type { Sky } from "./types.js";

export const wmoSkies: Readonly<Record<number, Sky>> = {
  0: "clear",
  1: "clear",
  2: "partly",
  3: "cloudy",
  45: "fog",
  48: "fog",
  51: "drizzle",
  53: "drizzle",
  55: "drizzle",
  56: "drizzle",
  57: "drizzle",
  61: "rain",
  63: "rain",
  65: "heavy-rain",
  66: "rain",
  67: "heavy-rain",
  71: "snow",
  73: "snow",
  75: "snow",
  77: "snow",
  80: "showers",
  81: "showers",
  82: "showers",
  85: "snow",
  86: "snow",
  95: "thunder",
  96: "thunder",
  97: "thunder",
  99: "thunder",
};

export const metofficeSkies: Readonly<Record<number, Sky>> = {
  [-1]: "drizzle",
  0: "clear",
  1: "clear",
  2: "partly",
  3: "partly",
  5: "fog",
  6: "fog",
  7: "cloudy",
  8: "cloudy",
  9: "showers",
  10: "showers",
  11: "drizzle",
  12: "rain",
  13: "heavy-rain",
  14: "heavy-rain",
  15: "heavy-rain",
  16: "sleet",
  17: "sleet",
  18: "sleet",
  19: "hail",
  20: "hail",
  21: "hail",
  22: "snow",
  23: "snow",
  24: "snow",
  25: "snow",
  26: "snow",
  27: "snow",
  28: "thunder",
  29: "thunder",
  30: "thunder",
};

const metofficeNight = new Set([0, 2, 9, 13, 16, 19, 22, 25, 28]);
const metofficeDay = new Set([1, 3, 10, 14, 17, 20, 23, 26, 29]);

export const skyWords: Readonly<Record<Sky, string>> = {
  clear: "clear",
  partly: "partly cloudy",
  cloudy: "cloudy",
  fog: "foggy",
  drizzle: "drizzly",
  rain: "raining",
  "heavy-rain": "raining heavily",
  showers: "showery",
  sleet: "sleeting",
  hail: "hailing",
  snow: "snowing",
  thunder: "thundery",
  unknown: "sky unknown",
};

function codeOf(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

export function wmoSky(value: unknown): Sky {
  const code = codeOf(value);
  return code === null ? "unknown" : (wmoSkies[code] ?? "unknown");
}

export function metofficeSky(value: unknown): Sky {
  const code = codeOf(value);
  return code === null ? "unknown" : (metofficeSkies[code] ?? "unknown");
}

export function metofficeDaytime(value: unknown): boolean | null {
  const code = codeOf(value);
  if (code === null) return null;
  return metofficeDay.has(code) ? true : metofficeNight.has(code) ? false : null;
}
