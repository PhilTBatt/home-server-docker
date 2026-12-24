export type JarvisLightSettings = { on: true };

export const jarvisLightNeeds = "JARVIS_LIGHT (on needs a light to show on: WLED=on for the light strip, or PICO_GADGETS=on for the room box's lamp)";

export function readJarvisLight(on: boolean, has: { strip: boolean; lamp?: boolean }): { settings: JarvisLightSettings | null; notAllowed: string[] } {
  if (!on) return { settings: null, notAllowed: [] };
  return has.strip || has.lamp === true ? { settings: { on: true }, notAllowed: [] } : { settings: null, notAllowed: [jarvisLightNeeds] };
}
