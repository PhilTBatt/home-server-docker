import type { Devices } from "../devices/devices.js";
import { defaultScoutPath, type DeviceKind } from "../devices/settings.js";
import { readScoutParts, scoutWhys, type ScoutParts } from "../devices/scout.js";
import { holdsAddress, withoutAddresses } from "../devices/track.js";
import { mdnsUse, readMdns, readSsdp, ssdpUse, type MdnsPart, type SsdpPart } from "./read.js";
import { explorerEveryMinutes, explorerFreshMs, mostShownDevices, useNotes, uses, type Use } from "./settings.js";

export type ExplorerService = { from: "mdns" | "ssdp"; type: string; what: string; use: Use; name: string; detail: string };
export type ExplorerDevice = { deviceId: string | null; name: string; named: boolean; kind: DeviceKind | null; ip: string | null; uses: Use[]; note: string; services: ExplorerService[] };
export type Look = { state: "ok" | "stale" | "failed" | "waiting"; why: string | null; at: string | null; asked: number; heard: number; cut: boolean };
export type ExplorerPage = {
  kind: "explorer";
  guest: boolean;
  everyMinutes: number;
  lastLooked: string | null;
  looks: { mdns: Look; ssdp: Look };
  counts: { devices: number; services: number; couldUse: number };
  devices: ExplorerDevice[];
  more: number;
};
export type Explorer = { page(guest: boolean): Promise<ExplorerPage> };
export type ExplorerOptions = { scoutPath?: string; now?: () => number; devices?: Pick<Devices, "page"> };

export const unnamedHeard = "Unnamed device";
export const explorerOff = { error: "The explorer is switched off: set EXPLORER (and DEVICES) to on in api/.env" };
export const notLookedYet = "The explorer hasn't looked yet: it asks once an hour";
export const lookStale = "The explorer hasn't looked for a while: see home-hub-scout@<user>.timer";

type Known = { id: string; name: string; named: boolean; kind: DeviceKind };

function lookOf(part: MdnsPart | SsdpPart | null, present: boolean, now: number): Look {
  if (!present) return { state: "waiting", why: notLookedYet, at: null, asked: 0, heard: 0, cut: false };
  if (part === null) return { state: "failed", why: "The explorer's part wasn't what the hub expected", at: null, asked: 0, heard: 0, cut: false };
  if (!part.ok) return { state: "failed", why: part.why, at: part.at, asked: 0, heard: 0, cut: false };
  const stale = now - Date.parse(part.at) > explorerFreshMs;
  return { state: stale ? "stale" : "ok", why: stale ? lookStale : null, at: part.at, asked: part.asked, heard: part.heard.length, cut: part.cut };
}

function guestDevice(device: ExplorerDevice): ExplorerDevice | null {
  const services = device.services
    .filter((service) => !holdsAddress(service.type) && !holdsAddress(service.what))
    .map((service) => ({ ...service, name: withoutAddresses(service.name), detail: withoutAddresses(service.detail) }));
  if (services.length === 0) return null;
  return { ...device, ...usesOf(services), ip: null, name: withoutAddresses(device.name) || unnamedHeard, services };
}

function usesOf(services: ExplorerService[]): Pick<ExplorerDevice, "uses" | "note"> {
  const found = new Set(services.map((service) => service.use));
  const useful = uses.filter((use) => use !== "other" && found.has(use));
  return { uses: useful.length === 0 ? ["other"] : useful, note: useful.length === 0 ? useNotes.other : useful.map((use) => useNotes[use]).join(". ") };
}

function ipOrder(ip: string): number {
  return ip.split(".").reduce((sum, part) => sum * 256 + Number(part), 0);
}

export function explorerPage(read: ScoutParts, known: Map<string, Known>, guest: boolean, now: number): ExplorerPage {
  const failed = (why: string): Look => ({ state: why === scoutWhys.notYet ? "waiting" : "failed", why, at: null, asked: 0, heard: 0, cut: false });
  if (read.state === "failed") {
    return { kind: "explorer", guest, everyMinutes: explorerEveryMinutes, lastLooked: null, looks: { mdns: failed(read.why), ssdp: failed(read.why) }, counts: { devices: 0, services: 0, couldUse: 0 }, devices: [], more: 0 };
  }
  const mdns = read.parts.mdns === undefined ? null : readMdns(read.parts.mdns);
  const ssdp = read.parts.ssdp === undefined ? null : readSsdp(read.parts.ssdp);
  const looks = { mdns: lookOf(mdns, read.parts.mdns !== undefined, now), ssdp: lookOf(ssdp, read.parts.ssdp !== undefined, now) };
  const byIp = new Map<string, { services: ExplorerService[]; heardName: string }>();
  const entry = (ip: string) => {
    let one = byIp.get(ip);
    if (one === undefined) {
      one = { services: [], heardName: "" };
      byIp.set(ip, one);
    }
    return one;
  };
  if (mdns !== null && mdns.ok && looks.mdns.state !== "stale") {
    for (const device of mdns.heard) {
      const one = entry(device.ip);
      for (const service of device.services) {
        const { use, what } = mdnsUse(service.type);
        if (one.heardName === "") one.heardName = service.txt.fn ?? "";
        if (one.services.some((have) => have.from === "mdns" && have.type === service.type && have.name === service.name)) continue;
        one.services.push({ from: "mdns", type: service.type, what, use, name: service.name, detail: service.txt.md ?? service.txt.am ?? service.txt.model ?? service.txt.product ?? service.txt.ty ?? "" });
      }
      if (one.heardName === "") one.heardName = device.services.find((service) => service.name !== "")?.name ?? "";
    }
  }
  if (ssdp !== null && ssdp.ok && looks.ssdp.state !== "stale") {
    for (const device of ssdp.heard) {
      const one = entry(device.ip);
      const types = device.types.length === 0 ? [""] : device.types;
      for (const type of types) {
        const { use, what } = type === "" ? { use: (/xbox/i.test(device.server) ? "xbox" : "other") as Use, what: "Answered the search" } : ssdpUse(type, device.server);
        one.services.push({ from: "ssdp", type, what, use, name: "", detail: device.server });
      }
    }
  }
  const all: ExplorerDevice[] = [...byIp.entries()].map(([ip, heard]) => {
    const own = known.get(ip);
    return {
      deviceId: own?.id ?? null,
      name: own !== undefined && (own.named || own.name !== unnamedHeard) ? own.name : heard.heardName || unnamedHeard,
      named: own?.named ?? false,
      kind: own?.kind ?? null,
      ip,
      ...usesOf(heard.services),
      services: heard.services,
    };
  });
  all.sort((a, b) => Number(b.uses[0] !== "other") - Number(a.uses[0] !== "other") || b.services.length - a.services.length || ipOrder(a.ip ?? "") - ipOrder(b.ip ?? ""));
  const times = [looks.mdns.at, looks.ssdp.at].filter((at): at is string => at !== null).sort();
  const shown = (guest ? all.map(guestDevice).filter((device): device is ExplorerDevice => device !== null) : all).slice(0, mostShownDevices);
  return {
    kind: "explorer",
    guest,
    everyMinutes: explorerEveryMinutes,
    lastLooked: times.at(-1) ?? null,
    looks,
    counts: { devices: all.length, services: all.reduce((sum, device) => sum + device.services.length, 0), couldUse: all.filter((device) => device.uses[0] !== "other").length },
    devices: shown,
    more: all.length - shown.length,
  };
}

export function createExplorer(options: ExplorerOptions = {}): Explorer {
  const scoutPath = options.scoutPath ?? defaultScoutPath;
  const now = options.now ?? Date.now;
  return {
    async page(guest) {
      const read = await readScoutParts(scoutPath, now());
      const known = new Map<string, Known>();
      if (read.state === "ok" && options.devices !== undefined && (read.parts.mdns !== undefined || read.parts.ssdp !== undefined)) {
        const tracked = await options.devices.page(false).catch(() => null);
        const newest = [...(tracked?.devices ?? [])].sort((a, b) => (b.lastSeen ?? "").localeCompare(a.lastSeen ?? ""));
        for (const device of newest) if (device.ip !== null && !known.has(device.ip)) known.set(device.ip, { id: device.id, name: device.name, named: device.named, kind: device.kind });
      }
      return explorerPage(read, known, guest, now());
    },
  };
}
