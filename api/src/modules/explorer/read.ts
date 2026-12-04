import { unseenCharacters } from "../../unseen.js";
import { partWhys, privateIpv4, type PartState } from "../devices/scout.js";
import { keptTxtKeys, mostHeardDevices, mostServices, mostSsdpTypes, mostTextLength, type Use } from "./settings.js";

export type MdnsService = { type: string; name: string; port: number | null; txt: Partial<Record<(typeof keptTxtKeys)[number], string>> };
export type MdnsDevice = { ip: string; services: MdnsService[] };
export type SsdpDevice = { ip: string; server: string; types: string[] };
export type Counted = { asked: number; packets: number; dropped: number; ignored: number; cut: boolean };
export type MdnsPart = PartState & Counted & { types: number; heard: MdnsDevice[]; left: number };
export type SsdpPart = PartState & Counted & { heard: SsdpDevice[]; left: number };

export const explorerWhys: Record<string, string> = {
  "no-python": "python3 isn't installed on the server",
  "no-explorer": "The explorer's helper isn't installed: see home-hub-explorer",
  "no-multicast": "The server couldn't send to the home network",
  "explorer-failed": "The explorer's look failed",
  "python-too-old": "The server's python3 is too old for the explorer",
  "bad-arguments": "The explorer's look failed",
};

const typePattern = /^_[A-Za-z0-9-]{1,30}\._(?:tcp|udp)$/;
const ssdpTypePattern = /^[A-Za-z0-9:._-]{1,100}$/;

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function tidyText(value: unknown): string {
  if (typeof value !== "string") return "";
  return [...value.replace(unseenCharacters, "").trim()].slice(0, mostTextLength).join("").trim();
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 100_000 ? value : null;
}

function stateOf(body: Record<string, unknown>): PartState | null {
  const at = typeof body.at === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(body.at) && Number.isFinite(Date.parse(body.at)) ? new Date(Date.parse(body.at)).toISOString() : null;
  if (at === null || typeof body.ok !== "boolean") return null;
  if (body.ok) return { at, ok: true };
  const code = typeof body.why === "string" ? body.why : "failed";
  return { at, ok: false, why: explorerWhys[code] ?? partWhys[code] ?? partWhys.failed };
}

function counted(body: Record<string, unknown>): Counted | null {
  const asked = count(body.asked);
  const packets = count(body.packets);
  const dropped = count(body.dropped);
  const ignored = count(body.ignored);
  if (asked === null || packets === null || dropped === null || ignored === null || typeof body.cut !== "boolean") return null;
  return { asked, packets, dropped, ignored, cut: body.cut };
}

function serviceOf(value: unknown): MdnsService | null {
  const one = record(value);
  if (one === null || typeof one.type !== "string" || !typePattern.test(one.type)) return null;
  const name = tidyText(one.name);
  const port = one.port === null ? null : typeof one.port === "number" && Number.isInteger(one.port) && one.port > 0 && one.port <= 65535 ? one.port : undefined;
  const txtIn = record(one.txt);
  if (port === undefined || txtIn === null) return null;
  const txt: MdnsService["txt"] = {};
  for (const key of keptTxtKeys) {
    const text = tidyText(txtIn[key]);
    if (text !== "") txt[key] = text;
  }
  return { type: one.type.toLowerCase(), name, port, txt };
}

function heardList<T extends { ip: string }>(value: unknown, read: (one: Record<string, unknown>, ip: string) => T | null): { heard: T[]; left: number } | null {
  if (!Array.isArray(value)) return null;
  const heard: T[] = [];
  const seen = new Set<string>();
  let left = 0;
  for (const item of value.slice(0, mostHeardDevices)) {
    const one = record(item);
    const ip = one?.ip;
    const read1 = one !== null && privateIpv4(ip) && !seen.has(ip) ? read(one, ip) : null;
    if (read1 === null) {
      left++;
      continue;
    }
    seen.add(read1.ip);
    heard.push(read1);
  }
  return { heard, left: left + Math.max(0, value.length - mostHeardDevices) };
}

export function readMdns(value: unknown): MdnsPart | null {
  const body = record(value);
  if (body === null) return null;
  const state = stateOf(body);
  if (state === null) return null;
  if (!state.ok) return { ...state, asked: 0, packets: 0, dropped: 0, ignored: 0, cut: false, types: 0, heard: [], left: 0 };
  const counts = counted(body);
  const types = count(body.types);
  const list = heardList(body.heard, (one, ip) => {
    if (!Array.isArray(one.services)) return null;
    const services = one.services.slice(0, mostServices).map(serviceOf).filter((service): service is MdnsService => service !== null);
    return services.length === 0 ? null : { ip, services };
  });
  if (counts === null || types === null || list === null) return null;
  return { ...state, ...counts, types, ...list };
}

export function readSsdp(value: unknown): SsdpPart | null {
  const body = record(value);
  if (body === null) return null;
  const state = stateOf(body);
  if (state === null) return null;
  if (!state.ok) return { ...state, asked: 0, packets: 0, dropped: 0, ignored: 0, cut: false, heard: [], left: 0 };
  const counts = counted(body);
  const list = heardList(body.heard, (one, ip) => {
    if (!Array.isArray(one.types) || (one.server !== undefined && typeof one.server !== "string")) return null;
    const types = [...new Set(one.types.slice(0, mostSsdpTypes).filter((type): type is string => typeof type === "string" && ssdpTypePattern.test(type) && !/^uuid:/i.test(type)))];
    return { ip, server: tidyText(one.server), types };
  });
  if (counts === null || list === null) return null;
  return { ...state, ...counts, ...list };
}

const mdnsUses: Readonly<Record<string, { use: Use; what: string }>> = {
  "_googlecast._tcp": { use: "cast", what: "Google Cast" },
  "_airplay._tcp": { use: "cast", what: "AirPlay" },
  "_raop._tcp": { use: "speaker", what: "AirPlay audio" },
  "_sonos._tcp": { use: "speaker", what: "Sonos" },
  "_spotify-connect._tcp": { use: "spotify", what: "Spotify Connect" },
  "_ipp._tcp": { use: "printer", what: "Printer (IPP)" },
  "_ipps._tcp": { use: "printer", what: "Printer (IPP over TLS)" },
  "_printer._tcp": { use: "printer", what: "Printer (LPD)" },
  "_pdl-datastream._tcp": { use: "printer", what: "Printer (raw)" },
  "_uscan._tcp": { use: "printer", what: "Scanner" },
  "_scanner._tcp": { use: "printer", what: "Scanner" },
  "_androidtvremote2._tcp": { use: "tv", what: "Android TV remote" },
  "_amzn-wplay._tcp": { use: "tv", what: "Fire TV" },
  "_dial._tcp": { use: "tv", what: "DIAL app launcher" },
  "_xbox._tcp": { use: "xbox", what: "Xbox" },
  "_xboxone._tcp": { use: "xbox", what: "Xbox" },
  "_daap._tcp": { use: "media", what: "Music library (DAAP)" },
  "_dlna._tcp": { use: "media", what: "DLNA media" },
  "_plexmediasvr._tcp": { use: "media", what: "Plex" },
  "_hap._tcp": { use: "other", what: "HomeKit accessory" },
  "_matter._tcp": { use: "other", what: "Matter device" },
  "_matterc._udp": { use: "other", what: "Matter device, not set up" },
  "_smb._tcp": { use: "other", what: "File sharing (SMB)" },
  "_ssh._tcp": { use: "other", what: "SSH" },
  "_http._tcp": { use: "other", what: "A web page" },
  "_companion-link._tcp": { use: "other", what: "Apple device" },
};

export function mdnsUse(type: string): { use: Use; what: string } {
  return mdnsUses[type.toLowerCase()] ?? { use: /xbox/i.test(type) ? "xbox" : "other", what: type.toLowerCase() };
}

const ssdpUses: readonly { pattern: RegExp; use: Use; what: string }[] = [
  { pattern: /xbox/i, use: "xbox", what: "Xbox" },
  { pattern: /^urn:dial-multiscreen-org:(?:service|device):dial:/i, use: "tv", what: "DIAL app launcher" },
  { pattern: /^roku:ecp$/i, use: "tv", what: "Roku" },
  { pattern: /^urn:lge-com:service:webos-second-screen:/i, use: "tv", what: "LG webOS" },
  { pattern: /^urn:samsung\.com:(?:device|service):/i, use: "tv", what: "Samsung TV" },
  { pattern: /^urn:schemas-upnp-org:device:ZonePlayer:/i, use: "speaker", what: "Sonos" },
  { pattern: /^urn:schemas-upnp-org:device:MediaRenderer:/i, use: "media", what: "Media player (UPnP)" },
  { pattern: /^urn:schemas-upnp-org:device:MediaServer:/i, use: "media", what: "Media server (UPnP)" },
  { pattern: /^urn:schemas-upnp-org:service:(?:AVTransport|RenderingControl|ContentDirectory):/i, use: "media", what: "Media (UPnP)" },
  { pattern: /^urn:schemas-upnp-org:device:Printer:/i, use: "printer", what: "Printer (UPnP)" },
  { pattern: /^urn:schemas-upnp-org:device:InternetGatewayDevice:/i, use: "other", what: "The router (UPnP)" },
];

export function ssdpUse(type: string, server = ""): { use: Use; what: string } {
  const found = ssdpUses.find((one) => one.pattern.test(type));
  if (found !== undefined) return { use: found.use, what: found.what };
  if (/xbox/i.test(server)) return { use: "xbox", what: "Xbox" };
  const short = /^urn:[^:]+:(?:device|service):([^:]+):\d+$/i.exec(type);
  return { use: "other", what: short === null ? type : short[1] };
}
