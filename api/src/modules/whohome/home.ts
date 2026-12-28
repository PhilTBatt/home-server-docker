import { isIP } from "node:net";
import { askJson, isObject, SourceFailed, type Ask } from "../network/ask.js";
import { adguardRefused, addressOf } from "../network/adguard.js";
import { serverName, type NetworkPage } from "../network/network.js";
import type { NetworkSettings } from "../network/settings.js";
import { createTailscale, devicesPath } from "../network/tailscale.js";
import type { WhoHomeSettings } from "./settings.js";

export type TailnetDevice = { name: string; addresses: string[]; connected: boolean | null; endpoints: string[] };
export type LanQuery = { client: string; name: string; at: number };
export type HomeSources = {
  network: () => Promise<NetworkPage>;
  adguard: ((search: string) => Promise<LanQuery[]>) | null;
  tailscale: (() => Promise<TailnetDevice[]>) | null;
};
export type HomeFacts = { home: boolean };
export type WhoHome = { arrivals: () => number; departures?: () => number; home?: () => boolean | null; settled: () => Promise<void> };

export const checkMs = 60_000;
export const homeWithinMs = 15 * 60_000;
export const aheadMs = 60_000;
export const askedEntries = 20;
export const mostSearches = 5;
export const mostEndpoints = 16;
export const fullDevicesPath = `${devicesPath}?fields=all`;

function partsOf(text: string): number[] | null {
  if (isIP(text) !== 4) return null;
  return text.split(".").map(Number);
}

export function lanAddress(text: string): boolean {
  const parts = partsOf(text);
  if (parts === null) return false;
  const [a, b] = parts;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export function publicAddress(text: string): boolean {
  const parts = partsOf(text);
  if (parts === null || lanAddress(text)) return false;
  const [a, b] = parts;
  return !(a === 0 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254));
}

export function endpointAddress(text: string): string | null {
  const match = /^(\d{1,3}(?:\.\d{1,3}){3}):\d{1,5}$/.exec(text);
  return match === null || !publicAddress(match[1]) ? null : match[1];
}

export function readTailnet(body: unknown): TailnetDevice[] {
  if (!isObject(body) || !Array.isArray(body.devices)) throw new SourceFailed("Tailscale's device list wasn't what the hub expected");
  return body.devices.slice(0, 500).flatMap((entry): TailnetDevice[] => {
    if (!isObject(entry)) return [];
    const full = typeof entry.name === "string" ? entry.name.slice(0, 300) : "";
    const host = typeof entry.hostname === "string" ? entry.hostname.slice(0, 300) : "";
    const addresses = Array.isArray(entry.addresses) ? entry.addresses.slice(0, 16).flatMap((one) => addressOf(one) ?? []) : [];
    const link = isObject(entry.clientConnectivity) ? entry.clientConnectivity : null;
    const endpoints = link !== null && Array.isArray(link.endpoints) ? link.endpoints.slice(0, mostEndpoints).flatMap((one) => (typeof one === "string" && one.length <= 60 ? endpointAddress(one) ?? [] : [])) : [];
    return [{ name: (full.split(".")[0] || host).toLowerCase(), addresses, connected: typeof entry.connectedToControl === "boolean" ? entry.connectedToControl : null, endpoints }];
  });
}

export function readLanQueries(body: unknown): LanQuery[] {
  if (!isObject(body)) throw new SourceFailed("AdGuard's query log wasn't what the hub expected");
  const data = body.data === null || body.data === undefined ? [] : body.data;
  if (!Array.isArray(data)) throw new SourceFailed("AdGuard's query log wasn't what the hub expected");
  return data.slice(0, askedEntries).flatMap((entry): LanQuery[] => {
    if (!isObject(entry)) return [];
    const client = addressOf(entry.client);
    const at = typeof entry.time === "string" && entry.time.length <= 40 ? Date.parse(entry.time) : Number.NaN;
    if (client === null || !lanAddress(client) || Number.isNaN(at)) return [];
    const info = isObject(entry.client_info) ? entry.client_info : null;
    const name = info !== null && typeof info.name === "string" ? info.name.slice(0, 200).trim().toLowerCase() : "";
    return [{ client, name, at }];
  });
}

export function phoneDevices(page: NetworkPage, phones: string[]): NetworkPage["devices"] {
  return page.devices.filter((device) => phones.includes(device.name.toLowerCase()) || device.addresses.some((address) => phones.includes(address)));
}

export function adguardSeenAt(queries: LanQuery[], phones: string[], addresses: string[]): number | null {
  const times = queries.filter((one) => addresses.includes(one.client) || (one.name !== "" && phones.includes(one.name))).map((one) => one.at);
  return times.length === 0 ? null : Math.max(...times);
}

export function tailscaleHome(devices: TailnetDevice[], phones: string[], addresses: string[], serverHost = serverName): boolean | null {
  const server = devices.filter((device) => device.name === serverHost).flatMap((device) => device.endpoints);
  if (server.length === 0) return null;
  const phone = devices.filter((device) => device.name !== serverHost && (phones.includes(device.name) || device.addresses.some((address) => addresses.includes(address))));
  return phone.some((device) => device.connected === true && device.endpoints.some((address) => server.includes(address)));
}

export function homeVerdict(adguard: number | null | "off" | "failed", tailscale: boolean | null | "off" | "failed", now: number, pageFailed = false): boolean | null {
  const adguardHome = typeof adguard === "number" && adguard <= now + aheadMs && now - adguard <= homeWithinMs;
  if (adguardHome || tailscale === true) return true;
  if (pageFailed || adguard === "failed" || tailscale === "failed") return null;
  if (adguard === "off" && (tailscale === null || tailscale === "off")) return null;
  return false;
}

export function createWhoHome(settings: WhoHomeSettings, sources: HomeSources, options: { now?: () => number; log?: (facts: HomeFacts) => void; mode?: () => string | null; server?: string } = {}): WhoHome {
  const now = options.now ?? Date.now;
  let arrivals = 0;
  let departures = 0;
  let last: boolean | null = null;
  let sure: boolean | null = null;
  let checkedAt: number | null = null;
  let running: Promise<void> | null = null;

  const look = async (): Promise<boolean | null> => {
    const page = await sources.network().catch(() => null);
    const pageFailed = page === null || page.adguard.state === "failed" || page.tailscale.state === "failed";
    const found = page === null ? [] : phoneDevices(page, settings.phones);
    const addresses = [...new Set([...found.flatMap((device) => device.addresses), ...settings.phones.filter((one) => isIP(one) !== 0)])];
    const lan = addresses.filter(lanAddress);
    const names = settings.phones.filter((one) => isIP(one) === 0);
    const searches = [...lan, ...names].slice(0, mostSearches);
    const adguard = sources.adguard;
    const seen = adguard === null ? "off" as const : await Promise.all(searches.map((one) => adguard(one))).then((lists) => adguardSeenAt(lists.flat(), names, lan), () => "failed" as const);
    const tailnet = sources.tailscale === null ? "off" as const : await sources.tailscale().then((devices) => tailscaleHome(devices, names, addresses, options.server), () => "failed" as const);
    return homeVerdict(seen, tailnet, now(), pageFailed);
  };

  const check = async (): Promise<void> => {
    const home = await look().catch(() => null);
    sure = home;
    if (home === null) return;
    if (last === false && home && options.mode?.() !== "bedtime") arrivals++;
    if (last === true && !home) departures++;
    if (home !== last) options.log?.({ home });
    last = home;
  };

  const poke = () => {
    const at = now();
    if (running === null && (checkedAt === null || at - checkedAt >= checkMs || at < checkedAt)) {
      checkedAt = at;
      running = check().finally(() => {
        running = null;
      });
    }
  };

  return {
    arrivals: () => {
      poke();
      return arrivals;
    },
    departures: () => {
      poke();
      return departures;
    },
    home: () => {
      poke();
      return sure;
    },
    settled: async () => {
      await running;
    },
  };
}

export function homeSources(network: () => Promise<NetworkPage>, settings: NetworkSettings, ask: Ask = {}, tailscaleBase?: string): HomeSources {
  const headers = { authorization: `Basic ${Buffer.from(`${settings.adguardUser}:${settings.adguardPassword}`, "utf8").toString("base64")}`, accept: "application/json" };
  const tailnet = settings.tailscale ? createTailscale({ ...ask, clientId: settings.tailscaleClientId, clientSecret: settings.tailscaleClientSecret, base: tailscaleBase }, readTailnet, fullDevicesPath) : null;
  return {
    network,
    adguard: settings.adguard
      ? async (search) => {
          const query = new URLSearchParams({ limit: String(askedEntries), search: `"${search}"` });
          return readLanQueries(await askJson(`${settings.adguardUrl}/control/querylog?${query.toString()}`, { headers }, "AdGuard", adguardRefused, ask));
        }
      : null,
    tailscale: tailnet === null ? null : () => tailnet.devices(),
  };
}

export async function withArrivals<Picture extends object>(picture: Promise<Picture>, whoHome: WhoHome | undefined): Promise<Picture & { arrived?: number }> {
  if (whoHome === undefined) return picture;
  const made = await picture;
  return { ...made, arrived: whoHome.arrivals() };
}
