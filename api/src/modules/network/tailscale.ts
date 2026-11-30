import { askJson, isObject, SourceFailed, type Ask } from "./ask.js";
import { addressOf } from "./adguard.js";

export type TailscaleDevice = { name: string; addresses: string[]; os: string | null; connected: boolean | null; lastSeen: string | null };
export type TailscaleAsk = Ask & { clientId: string; clientSecret: string; base?: string; now?: () => number };
export type Tailscale<T = TailscaleDevice[]> = { devices: () => Promise<T> };

export const tailscaleBase = "https://api.tailscale.com";
export const tokenPath = "/api/v2/oauth/token";
export const devicesPath = "/api/v2/tailnet/-/devices";
export const refreshBeforeMs = 5 * 60 * 1000;
export const mostDevices = 500;
export const fallbackTokenSeconds = 300;

export function tokenRefused(status: number): string {
  if (status === 400 || status === 401 || status === 403) return `Tailscale refused the credential (${status}): check TAILSCALE_CLIENT_ID and SECRET`;
  if (status === 429) return "Tailscale refused the request (429) for asking too often";
  return `Tailscale replied ${status}`;
}

export function devicesRefused(status: number): string {
  if (status === 401) return "Tailscale refused the access token (401)";
  if (status === 403) return "Tailscale refused to list devices (403): the credential needs devices:core:read";
  if (status === 429) return "Tailscale refused the request (429) for asking too often";
  return `Tailscale replied ${status}`;
}

function timeOf(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) || time <= 0 ? null : new Date(time).toISOString();
}

export function readDevices(body: unknown): TailscaleDevice[] {
  if (!isObject(body) || !Array.isArray(body.devices)) throw new SourceFailed("Tailscale's device list wasn't what the hub expected");
  return body.devices.slice(0, mostDevices).flatMap((entry): TailscaleDevice[] => {
    if (!isObject(entry)) return [];
    const full = typeof entry.name === "string" ? entry.name.slice(0, 300) : "";
    const host = typeof entry.hostname === "string" ? entry.hostname.slice(0, 300) : "";
    const addresses = Array.isArray(entry.addresses) ? entry.addresses.slice(0, 16).flatMap((one) => addressOf(one) ?? []) : [];
    return [{
      name: full.split(".")[0] || host,
      addresses,
      os: typeof entry.os === "string" && entry.os !== "" ? entry.os.slice(0, 100) : null,
      connected: typeof entry.connectedToControl === "boolean" ? entry.connectedToControl : null,
      lastSeen: timeOf(entry.lastSeen),
    }];
  });
}

export function createTailscale<T = TailscaleDevice[]>(ask: TailscaleAsk, read: (body: unknown) => T = readDevices as (body: unknown) => T, path = devicesPath): Tailscale<T> {
  const base = ask.base ?? tailscaleBase;
  const now = ask.now ?? Date.now;
  let token: { value: string; until: number } | null = null;
  let asking: Promise<string> | null = null;

  const fetchToken = async (): Promise<string> => {
    const body = await askJson(`${base}${tokenPath}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({ client_id: ask.clientId, client_secret: ask.clientSecret, grant_type: "client_credentials" }).toString(),
    }, "Tailscale", tokenRefused, ask);
    if (!isObject(body) || typeof body.access_token !== "string" || !/^[\x21-\x7E]{1,4096}$/.test(body.access_token)) throw new SourceFailed("Tailscale's token reply wasn't what the hub expected");
    const seconds = typeof body.expires_in === "number" && Number.isFinite(body.expires_in) && body.expires_in > 0 ? body.expires_in : fallbackTokenSeconds;
    const lifeMs = Math.min(seconds, 24 * 60 * 60) * 1000;
    token = { value: body.access_token, until: now() + Math.max(0, lifeMs - Math.min(refreshBeforeMs, lifeMs / 2)) };
    return body.access_token;
  };
  const tokenNow = (): Promise<string> => {
    if (token !== null && now() < token.until) return Promise.resolve(token.value);
    token = null;
    asking ??= fetchToken().finally(() => {
      asking = null;
    });
    return asking;
  };

  const readWith = async (value: string): Promise<T> => {
    try {
      return read(await askJson(`${base}${path}`, { headers: { authorization: `Bearer ${value}`, accept: "application/json" } }, "Tailscale", devicesRefused, ask));
    } catch (error) {
      if (error instanceof SourceFailed && error.status === 401 && token?.value === value) token = null;
      throw error;
    }
  };

  return {
    devices: async () => {
      const value = await tokenNow();
      try {
        return await readWith(value);
      } catch (error) {
        if (!(error instanceof SourceFailed) || error.status !== 401) throw error;
        return readWith(await tokenNow());
      }
    },
  };
}
