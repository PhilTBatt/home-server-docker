import type { LookReader } from "../types.js";

export type WeatherParts = { made?: never };

export function weatherLook(_parts: WeatherParts): LookReader | undefined {
  return undefined;
}
