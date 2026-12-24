import { BlockList, isIP } from "node:net";
import { lookupsOf, type Lookups } from "./lookup-kinds.js";
import { askJson, isObject, SourceFailed, type Ask } from "./ask.js";

export type AdguardClient = { name: string; ids: string[]; addresses: string[]; queries: number | null; blocked: number; domains: [string, number][] };
export type AdguardRead = { queries: number | null; blocked: number | null; statsHours: number | null; logCapped: boolean; clients: AdguardClient[]; lookups?: Lookups };
export type AdguardAsk = Ask & { url: string; user: string; password: string; since: number };

export const blockedReasons = ["FilteredBlackList", "FilteredSafeBrowsing", "FilteredParental", "FilteredBlockedService"] as const;
export const logPageSize = 1000;
export const mostLogPages = 4;
export const mostClients = 500;
export const mostDomainsKept = 200;
export const blockedWindowMs = 24 * 60 * 60 * 1000;
export const hourMs = 60 * 60 * 1000;

export function adguardRefused(status: number): string {
  if (status === 401 || status === 403) return `AdGuard refused the hub's login (${status}): check ADGUARD_USER and ADGUARD_PASSWORD`;
  return `AdGuard replied ${status}`;
}

export function addressOf(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 45 || value.includes("%")) return null;
  const text = value.toLowerCase();
  const family = isIP(text);
  if (family === 4) return text;
  if (family !== 6) return null;
  const canonical = new URL(`http://[${text}]`).hostname.slice(1, -1);
  return canonical.startsWith("::ffff:") || canonical.includes(".") ? null : canonical;
}

function subnetOf(value: string): { address: string; prefix: number; family: "ipv4" | "ipv6" } | null {
  const match = /^([0-9a-f.:]{2,45})\/(\d{1,3})$/i.exec(value);
  if (match === null) return null;
  const address = match[1].toLowerCase();
  const family = isIP(address);
  const prefix = Number(match[2]);
  if (family === 0 || prefix > (family === 4 ? 32 : 128)) return null;
  return { address, prefix, family: family === 4 ? "ipv4" : "ipv6" };
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function text(value: unknown, most: number): string {
  return typeof value === "string" ? value.slice(0, most) : "";
}

function listOf(value: unknown, what: string): unknown[] {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) throw new SourceFailed(`AdGuard's ${what} wasn't what the hub expected`);
  return value;
}

export function statsHoursOf(body: unknown): number | null {
  if (!isObject(body)) return null;
  const hours = count(body.interval) === null ? null : (body.interval as number) / hourMs;
  return hours !== null && Number.isSafeInteger(hours) && hours > 0 ? hours : null;
}

export function logUrl(base: string, olderThan: string | null): string {
  const query = new URLSearchParams({ limit: String(logPageSize) });
  for (const reason of blockedReasons) query.append("reason", reason);
  if (olderThan !== null) query.set("older_than", olderThan);
  return `${base}/control/querylog?${query.toString()}`;
}

export function domainOf(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 300) return null;
  const name = value.toLowerCase().replace(/\.$/, "");
  return name === "" ? null : name;
}

export async function readAdguard(ask: AdguardAsk): Promise<AdguardRead> {
  const headers = { authorization: `Basic ${Buffer.from(`${ask.user}:${ask.password}`, "utf8").toString("base64")}`, accept: "application/json" };
  const get = (url: string, what: string) => askJson(url, { headers }, "AdGuard", adguardRefused, ask).then((body) => {
    if (!isObject(body)) throw new SourceFailed(`AdGuard's ${what} wasn't what the hub expected`);
    return body;
  });
  const readLog = async () => {
    const entries: unknown[] = [];
    let olderThan: string | null = null;
    for (let page = 0; page < mostLogPages; page++) {
      const body = await get(logUrl(ask.url, olderThan), "query log");
      const data = listOf(body.data, "query log");
      entries.push(...data.slice(0, logPageSize));
      const oldest = typeof body.oldest === "string" && body.oldest.length <= 40 ? body.oldest : "";
      const oldestAt = Date.parse(oldest);
      if (data.length < logPageSize || Number.isNaN(oldestAt) || oldestAt < ask.since || oldest === olderThan) return { entries, capped: false };
      olderThan = oldest;
    }
    return { entries, capped: true };
  };
  const statsConfig = get(`${ask.url}/control/stats/config`, "stats settings").then(statsHoursOf, () => null);
  const [clientsBody, stats, log, statsHours] = await Promise.all([get(`${ask.url}/control/clients`, "client list"), get(`${ask.url}/control/stats`, "stats"), readLog(), statsConfig]);

  const clients: AdguardClient[] = [];
  const byId = new Map<string, AdguardClient>();
  const byName = new Map<string, AdguardClient | null>();
  const learned = new Map<string, AdguardClient>();
  const subnets: { list: BlockList; client: AdguardClient }[] = [];
  const add = (name: string, ids: string[]): AdguardClient => {
    const client: AdguardClient = { name, ids, addresses: ids.flatMap((id) => addressOf(id) ?? []), queries: null, blocked: 0, domains: [] };
    clients.push(client);
    for (const id of ids) if (!byId.has(id)) byId.set(id, client);
    return client;
  };
  const known = (ip: string): AdguardClient | null => {
    const exact = byId.get(ip) ?? learned.get(ip);
    if (exact !== undefined) return exact;
    const family = ip.includes(":") ? "ipv6" : "ipv4";
    return subnets.find((one) => one.list.check(ip, family))?.client ?? null;
  };
  const learn = (ip: string, client: AdguardClient) => {
    if (known(ip) !== null) return;
    learned.set(ip, client);
    if (!client.addresses.includes(ip)) client.addresses.push(ip);
  };
  for (const entry of listOf(clientsBody.clients, "client list").slice(0, mostClients)) {
    if (!isObject(entry)) continue;
    const ids = listOf(entry.ids, "client list").flatMap((id) => (typeof id === "string" && id !== "" && id.length <= 64 ? [addressOf(id) ?? id.toLowerCase()] : [])).filter((id) => !byId.has(id));
    if (ids.length === 0) continue;
    const client = add(text(entry.name, 200), [...new Set(ids)]);
    for (const id of client.ids) {
      const subnet = subnetOf(id);
      if (subnet === null) continue;
      const list = new BlockList();
      list.addSubnet(subnet.address, subnet.prefix, subnet.family);
      subnets.push({ list, client });
    }
    if (client.name !== "" && client.ids.some((id) => addressOf(id) === null)) byName.set(client.name, byName.has(client.name) ? null : client);
  }
  const named = (entry: Record<string, unknown>): AdguardClient | null => {
    const info = isObject(entry.client_info) ? entry.client_info : null;
    const name = info !== null && typeof info.name === "string" ? info.name : "";
    return name === "" ? null : (byName.get(name) ?? null);
  };
  const blockedEntries = log.entries.flatMap((entry) => {
    if (!isObject(entry) || typeof entry.reason !== "string" || !(blockedReasons as readonly string[]).includes(entry.reason)) return [];
    const at = typeof entry.time === "string" && entry.time.length <= 40 ? Date.parse(entry.time) : Number.NaN;
    return Number.isNaN(at) || at < ask.since ? [] : [entry];
  });
  for (const entry of blockedEntries) {
    const client = named(entry);
    const ip = addressOf(entry.client);
    if (client !== null && ip !== null) learn(ip, client);
  }
  for (const entry of listOf(clientsBody.auto_clients, "client list").slice(0, mostClients * 4)) {
    if (!isObject(entry)) continue;
    const ip = addressOf(entry.ip);
    if (ip !== null && known(ip) === null) add(text(entry.name, 200), [ip]);
  }
  const clientFor = (key: string): AdguardClient | null => {
    const ip = addressOf(key);
    if (ip === null) return byId.get(key.toLowerCase()) ?? null;
    return known(ip) ?? add("", [ip]);
  };
  for (const entry of listOf(stats.top_clients, "stats").slice(0, mostClients)) {
    if (!isObject(entry)) continue;
    for (const [key, value] of Object.entries(entry)) {
      const queries = count(value);
      const client = queries === null ? null : clientFor(key);
      if (client !== null && queries !== null) client.queries = (client.queries ?? 0) + queries;
    }
  }
  const tallies = new Map<AdguardClient, Map<string, number>>();
  for (const entry of blockedEntries) {
    const byClientId = typeof entry.client_id === "string" && entry.client_id !== "" ? byId.get(entry.client_id.toLowerCase()) : undefined;
    const client = byClientId ?? named(entry) ?? (typeof entry.client === "string" ? clientFor(entry.client) : null);
    if (client === null) continue;
    client.blocked++;
    const domain = domainOf(isObject(entry.question) ? entry.question.name : undefined);
    if (domain === null) continue;
    const tally = tallies.get(client) ?? new Map<string, number>();
    tally.set(domain, (tally.get(domain) ?? 0) + 1);
    tallies.set(client, tally);
  }
  for (const [client, tally] of tallies) {
    client.domains = [...tally.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).slice(0, mostDomainsKept);
  }
  const lookups = lookupsOf(stats, ask.since + blockedWindowMs);
  return { queries: count(stats.num_dns_queries), blocked: count(stats.num_blocked_filtering), statsHours, logCapped: log.capped, clients, ...(lookups === null ? {} : { lookups }) };
}
