import { privateIPv4 } from "../../config.js";

export type WledSettings = { url: string };

export function readWledUrl(text: string): string | null {
  const match = /^http:\/\/([0-9.]{7,15})(?::([0-9]{1,5}))?\/?$/.exec(text);
  if (match === null) return null;
  const [, host, portText] = match;
  if (!privateIPv4(host)) return null;
  const last = Number(host.split(".")[3]);
  if (last === 0 || last === 255) return null;
  if (portText === undefined) return `http://${host}`;
  const port = Number(portText);
  if (port < 1 || port > 65535 || String(port) !== portText) return null;
  return port === 80 ? `http://${host}` : `http://${host}:${port}`;
}

export type Strip = { id: string; name: string; url: string };

export const firstStripName = "strip";
export const mostMoreStrips = 4;
export const mostLightNameChars = 24;
export const takenLightWords: readonly string[] = ["all", "everything", "every", "light", "lights", "lamp", "lamps", "strip", "strips", "led", "leds", "ceiling", "bulb", "bulbs", "room", "on", "off"];

const lightNamePattern = /^[a-z0-9]+(?: [a-z0-9]+){0,2}$/;

export function lightIdOf(name: string): string {
  return name.replace(/ /g, "-");
}

export function readLightName(value: string): string | null {
  const name = value.trim().toLowerCase().replace(/ {2,}/g, " ");
  if (name.length > mostLightNameChars || !lightNamePattern.test(name) || takenLightWords.includes(name) || /^the /.test(name)) return null;
  return name;
}

export function readStrips(value: string): Strip[] | null {
  if (value.trim() === "") return [];
  const entries = value.split(",");
  if (entries.length > mostMoreStrips) return null;
  const strips: Strip[] = [];
  for (const entry of entries) {
    const at = entry.lastIndexOf("@");
    if (at < 1) return null;
    const name = readLightName(entry.slice(0, at));
    const url = readWledUrl(`http://${entry.slice(at + 1).trim()}`);
    if (name === null || url === null) return null;
    strips.push({ id: lightIdOf(name), name, url });
  }
  if (new Set(strips.map((strip) => strip.id)).size !== strips.length || new Set(strips.map((strip) => strip.url)).size !== strips.length) return null;
  return strips;
}
