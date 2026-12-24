import { unseenCharacters } from "../../unseen.js";
import { addressOf, blockedWindowMs, readAdguard, type AdguardRead } from "./adguard.js";
import { whyOf, type Ask } from "./ask.js";
import type { Lookups } from "./lookup-kinds.js";
import { hubHostnameDefault } from "./hostname.js";
import type { NetworkSettings } from "./settings.js";
import { createTailscale, type TailscaleDevice } from "./tailscale.js";

export type SourceState = { state: "ok" | "off" | "failed"; why: string | null };
export type DeviceKind = "phone" | "computer" | "tv" | "server" | "other";
export type NetworkDevice = {
  name: string;
  addresses: string[];
  adguard: boolean;
  tailscale: boolean;
  online: boolean | null;
  lastSeen: string | null;
  os: string | null;
  kind: DeviceKind;
  queries: number | null;
  blocked: number | null;
  topBlocked: string[];
};
export type NetworkPage = {
  kind: "network";
  guest: boolean;
  adguard: SourceState & { queries: number | null; blocked: number | null; statsHours: number | null; logCapped: boolean };
  tailscale: SourceState;
  devices: NetworkDevice[];
};
export type Outcome<T> = { state: "off" } | { state: "failed"; why: string } | { state: "ok"; value: T };
export type NetworkReads = { adguard: Outcome<AdguardRead>; tailscale: Outcome<TailscaleDevice[]> };
export type LookupsView = Lookups & { statsHours: number | null; queries: number | null; blocked: number | null };
export type Network = { page: (guest: boolean) => Promise<NetworkPage>; lookups?: () => Promise<LookupsView | null> };
export type NetworkFacts = { devices: number; adguard: SourceState["state"]; tailscale: SourceState["state"] };

export const keptMs = 60_000;
export const mostDevicesShown = 40;
export const mostAddresses = 4;
export const mostNameLength = 40;
export const mostOsLength = 20;
export const mostTopBlocked = 3;
export const mostDomainLength = 64;
export const onlineWithinMs = 5 * 60 * 1000;
export const serverName = hubHostnameDefault;
export const tvSystems = ["tvos", "tizen", "webos", "roku", "android tv", "google tv", "fire os", "fireos"];

const domainPattern = /^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/;

export function validDomain(text: string): boolean {
  return text.length <= mostDomainLength && domainPattern.test(text);
}

export function tidyText(text: string, most: number): string {
  const flat = text.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  let cut = "";
  for (const one of flat) {
    if (cut.length + one.length > most) break;
    cut += one;
  }
  return cut.trim();
}

export function tidyName(text: string): string {
  return tidyText(text, mostNameLength);
}

export function tidyOs(text: string | null): string | null {
  return text === null ? null : tidyText(text, mostOsLength) || null;
}

function words(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9]+/).filter((one) => one !== "");
}

export function kindOf(name: string, os: string | null, server = serverName): DeviceKind {
  const named = words(name);
  const system = (os ?? "").toLowerCase().trim();
  const host = name.toLowerCase().trim();
  if (host === server || host.startsWith(`${server}.`)) return "server";
  if (tvSystems.includes(system) || named.some((one) => one === "tv" || one === "tvos" || one === "firetv" || one === "appletv")) return "tv";
  if (system === "android" || system === "ios") return "phone";
  if (system === "windows" || system === "macos" || system === "linux") return "computer";
  if (named.some((one) => one === "iphone" || one === "phone" || one === "android" || one === "pixel")) return "phone";
  if (named.some((one) => one === "macbook" || one === "imac" || one === "laptop" || one === "desktop" || one === "pc")) return "computer";
  return "other";
}

type Building = { name: string; addresses: string[]; adguard: boolean; tailscale: boolean; online: boolean | null; lastSeen: string | null; os: string | null; queries: number | null; blocked: number | null; domains: [string, number][] };

function onlineOf(device: TailscaleDevice, now: number): boolean {
  if (device.connected !== null) return device.connected;
  return device.lastSeen !== null && now - Date.parse(device.lastSeen) <= onlineWithinMs;
}

function plainAddresses(addresses: string[]): string[] {
  return [...new Set(addresses.flatMap((address) => addressOf(address) ?? []))];
}

function stateOf(outcome: Outcome<unknown>): SourceState {
  if (outcome.state === "ok") return { state: "ok", why: null };
  if (outcome.state === "off") return { state: "off", why: null };
  return { state: "failed", why: outcome.why };
}

export function networkPage(reads: NetworkReads, guest: boolean, now: Date, server = serverName): NetworkPage {
  const building: Building[] = [];
  if (reads.tailscale.state === "ok") {
    for (const device of reads.tailscale.value) {
      building.push({ name: device.name, addresses: plainAddresses(device.addresses), adguard: false, tailscale: true, online: onlineOf(device, now.getTime()), lastSeen: device.lastSeen, os: tidyOs(device.os), queries: null, blocked: null, domains: [] });
    }
  }
  if (reads.adguard.state === "ok") {
    for (const one of reads.adguard.value.clients) {
      const client = { ...one, addresses: plainAddresses(one.addresses) };
      const same = client.addresses.length === 0 ? undefined : building.find((device) => device.addresses.some((address) => client.addresses.includes(address)));
      if (same === undefined) {
        building.push({ name: client.name, addresses: [...new Set(client.addresses)], adguard: true, tailscale: false, online: null, lastSeen: null, os: null, queries: client.queries, blocked: client.blocked, domains: client.domains });
        continue;
      }
      same.adguard = true;
      same.addresses = [...new Set([...same.addresses, ...client.addresses])];
      if (same.name === "") same.name = client.name;
      same.queries = client.queries === null ? same.queries : (same.queries ?? 0) + client.queries;
      same.blocked = (same.blocked ?? 0) + client.blocked;
      const tally = new Map(same.domains);
      for (const [domain, times] of client.domains) tally.set(domain, (tally.get(domain) ?? 0) + times);
      same.domains = [...tally.entries()];
    }
  }
  const devices = building.map((device): NetworkDevice => {
    const name = tidyName(device.name) || device.addresses[0] || "Unknown device";
    const topBlocked = guest ? [] : device.domains.filter(([domain]) => validDomain(domain)).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).slice(0, mostTopBlocked).map(([domain]) => domain);
    return { name, addresses: device.addresses.slice(0, mostAddresses), adguard: device.adguard, tailscale: device.tailscale, online: device.online, lastSeen: device.lastSeen, os: device.os, kind: kindOf(name, device.os, server), queries: device.queries, blocked: device.blocked, topBlocked };
  });
  devices.sort((a, b) => Number(b.online === true) - Number(a.online === true) || (b.queries ?? -1) - (a.queries ?? -1) || (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0));
  const adguardRead = reads.adguard.state === "ok" ? reads.adguard.value : null;
  return {
    kind: "network",
    guest,
    adguard: { ...stateOf(reads.adguard), queries: adguardRead?.queries ?? null, blocked: adguardRead?.blocked ?? null, statsHours: adguardRead?.statsHours ?? null, logCapped: adguardRead?.logCapped ?? false },
    tailscale: stateOf(reads.tailscale),
    devices: devices.slice(0, mostDevicesShown),
  };
}

async function outcome<T>(read: (() => Promise<T>) | null, who: string): Promise<Outcome<T>> {
  if (read === null) return { state: "off" };
  try {
    return { state: "ok", value: await read() };
  } catch (error) {
    return { state: "failed", why: whyOf(error, who) };
  }
}

export function blockedSince(now: Date): number {
  return now.getTime() - blockedWindowMs;
}

export function createNetwork(settings: NetworkSettings, options: Ask & { now?: () => Date; log?: (facts: NetworkFacts) => void; tailscaleBase?: string; server?: string } = {}): Network {
  const now = options.now ?? (() => new Date());
  const ask: Ask = { fetcher: options.fetcher, ms: options.ms };
  const tailscale = settings.tailscale ? createTailscale({ ...ask, clientId: settings.tailscaleClientId, clientSecret: settings.tailscaleClientSecret, base: options.tailscaleBase, now: () => now().getTime() }) : null;
  let kept: { at: number; reads: Promise<NetworkReads> } | null = null;

  const readBoth = async (): Promise<NetworkReads> => {
    const at = now();
    const [adguard, devices] = await Promise.all([
      outcome(settings.adguard ? () => readAdguard({ ...ask, url: settings.adguardUrl, user: settings.adguardUser, password: settings.adguardPassword, since: blockedSince(at) }) : null, "AdGuard"),
      outcome(tailscale === null ? null : () => tailscale.devices(), "Tailscale"),
    ]);
    const reads = { adguard, tailscale: devices };
    options.log?.({ devices: networkPage(reads, false, at, options.server).devices.length, adguard: adguard.state, tailscale: devices.state });
    return reads;
  };

  const reads = (): Promise<NetworkReads> => {
    const at = now().getTime();
    if (kept === null || at - kept.at >= keptMs || at < kept.at) kept = { at, reads: readBoth() };
    return kept.reads;
  };

  return {
    page: async (guest) => networkPage(await reads(), guest, now(), options.server),
    lookups: async () => {
      const { adguard } = await reads();
      if (adguard.state !== "ok") return null;
      const { lookups, statsHours, queries, blocked } = adguard.value;
      return { today: lookups?.today ?? null, kinds: lookups?.kinds ?? null, statsHours, queries, blocked };
    },
  };
}
