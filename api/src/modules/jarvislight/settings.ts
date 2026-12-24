export type JarvisLightSettings = { on: true };

export const jarvisLightNeeds = "JARVIS_LIGHT (on needs WLED=on too, since the light strip is the light it shows on)";

export function readJarvisLight(on: boolean, has: { strip: boolean }): { settings: JarvisLightSettings | null; notAllowed: string[] } {
  if (!on) return { settings: null, notAllowed: [] };
  return has.strip ? { settings: { on: true }, notAllowed: [] } : { settings: null, notAllowed: [jarvisLightNeeds] };
}
