import { lightIdOf, readLightName, readStrips, firstStripName, type Strip } from "../wled/settings.js";
import type { LightRole } from "./adapter.js";
import { defaultWakeMinutes, defaultWindMinutes, mostWakeMinutes, mostWindMinutes, readFadeMinutes, type WakeSettings } from "../wakelight/wake.js";

export type Bulb = { id: string; name: string; role: Exclude<LightRole, "strip">; host: string };
export type RoomSettings = { strips: Strip[]; lights: { bulbs: Bulb[] } | null; wake: WakeSettings | null };

export const mostBulbs = 12;
export const bulbsRule = `up to ${mostBulbs} WiZ bulbs as name@address separated by commas, like desk lamp@192.168.1.51, with ceiling: in front of a ceiling light's name, like ceiling:big light@192.168.1.50: a name of 1 to 3 words of a to z and 0 to 9, up to 24 characters, not a word for a group such as lights, lamps or ceiling, then each bulb's own private IPv4 address, each name and address once`;
export const stripsRule = `up to 4 more WLED strips as name@address separated by commas, like shelf@192.168.1.41: a name of 1 to 3 words of a to z and 0 to 9, up to 24 characters, not a word for a group such as lights or strips, then each controller's own private IPv4 address with an optional port, each name and address once and none of them WLED_URL's`;

export function readBulbs(value: string, validHost: (host: string) => boolean): Bulb[] | null {
  if (value.trim() === "") return [];
  const entries = value.split(",");
  if (entries.length > mostBulbs) return null;
  const bulbs: Bulb[] = [];
  for (const entry of entries) {
    const at = entry.lastIndexOf("@");
    if (at < 1) return null;
    const named = entry.slice(0, at).trim();
    const ceiling = /^ceiling:/.test(named);
    const name = readLightName(ceiling ? named.slice("ceiling:".length) : named);
    const host = entry.slice(at + 1).trim();
    const last = Number(host.split(".")[3]);
    if (name === null || !validHost(host) || last === 0 || last === 255) return null;
    bulbs.push({ id: lightIdOf(name), name, role: ceiling ? "ceiling" : "lamp", host });
  }
  if (new Set(bulbs.map((bulb) => bulb.id)).size !== bulbs.length || new Set(bulbs.map((bulb) => bulb.host)).size !== bulbs.length) return null;
  return bulbs;
}

export function readRoom(env: Record<string, string | undefined>, has: { lightsOn: boolean; wledUrl: string | null; wakeOn?: boolean }, validHost: (host: string) => boolean): { settings: RoomSettings | null; notAllowed: string[] } {
  const notAllowed: string[] = [];
  const more = readStrips(env.WLED_STRIPS ?? "");
  if (more === null) notAllowed.push(`WLED_STRIPS (${stripsRule})`);
  else if (more.length > 0 && has.wledUrl === null) notAllowed.push("WLED_STRIPS (needs WLED=on and WLED_URL too, which is the first strip)");
  else if (more.some((strip) => strip.url === has.wledUrl)) notAllowed.push(`WLED_STRIPS (${stripsRule})`);
  const bulbs = readBulbs(has.lightsOn ? (env.LIGHTS_BULBS ?? "") : "", validHost);
  const strips: Strip[] = has.wledUrl === null || has.wledUrl === "" ? [] : [{ id: firstStripName, name: firstStripName, url: has.wledUrl }, ...(more ?? [])];
  if (bulbs === null) notAllowed.push(`LIGHTS_BULBS (${bulbsRule})`);
  else if (bulbs.some((bulb) => strips.some((strip) => strip.id === bulb.id || new URL(strip.url).hostname === bulb.host))) notAllowed.push("LIGHTS_BULBS (a bulb can't share a name or an address with a WLED strip)");
  const wakeMinutes = readFadeMinutes(has.wakeOn === true ? (env.WAKE_LIGHT_MINUTES ?? "") : "", defaultWakeMinutes, mostWakeMinutes);
  const windMinutes = readFadeMinutes(has.wakeOn === true ? (env.WIND_DOWN_MINUTES ?? "") : "", defaultWindMinutes, mostWindMinutes);
  if (has.wakeOn === true && !has.lightsOn) notAllowed.push("WAKE_LIGHT (on needs LIGHTS=on too)");
  if (wakeMinutes === null) notAllowed.push(`WAKE_LIGHT_MINUTES (how long the lights take to fade up before the morning's time: a whole number of minutes from 0 to ${mostWakeMinutes}, 0 for no fade up)`);
  if (windMinutes === null) notAllowed.push(`WIND_DOWN_MINUTES (how long the lights take to dim before BEDTIME_FROM: a whole number of minutes from 0 to ${mostWindMinutes}, 0 for no dimming)`);
  if (notAllowed.length > 0 || (strips.length < 2 && !has.lightsOn)) return { settings: null, notAllowed };
  return { settings: { strips, lights: has.lightsOn ? { bulbs: bulbs ?? [] } : null, wake: has.wakeOn === true && has.lightsOn ? { wakeMinutes: wakeMinutes ?? defaultWakeMinutes, windMinutes: windMinutes ?? defaultWindMinutes } : null }, notAllowed };
}
