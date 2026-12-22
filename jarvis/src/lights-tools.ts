export const lightReadTools = ["get_lights", "get_wake_light"];
export const lightNoYesTools = ["set_lights"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function setLightsText(input: unknown): string {
  if (!isObject(input) || typeof input.target !== "string") return "change the room's lights";
  const what = input.on === false ? "off" : typeof input.colour === "string" ? input.colour : typeof input.warmth === "number" ? (input.warmth >= 50 ? "warm" : "cool") : typeof input.brightness === "number" ? `to ${input.brightness} percent` : "on";
  return `set the lights (${input.target.slice(0, 60)}) ${what}`;
}
