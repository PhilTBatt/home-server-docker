import { createHash, randomBytes } from "node:crypto";
import { cappedText, ReplyTooBig } from "../../capped.js";
import { mostEnergyWh, mostWatts, plugHost, PlugFailed, type Plug, type PlugReading, type PlugSettings } from "./plug-settings.js";

export type Fetcher = (url: string, init: { method: "GET"; headers: Record<string, string>; redirect: "error"; signal: AbortSignal }) => Promise<Response>;
export type ShellyOptions = { settings: PlugSettings; fetcher?: Fetcher; nonce?: () => string; waitMs?: number };
export type Challenge = { realm: string; nonce: string };

export const statusPath = "/rpc/Switch.GetStatus?id=0";
export const setPath = (on: boolean) => `/rpc/Switch.Set?id=0&on=${on ? "true" : "false"}`;
export const shellyUser = "admin";
export const shellyWaitMs = 4_000;
export const mostReply = 8 * 1024;
export const mostChallenge = 512;
const realmPattern = /^[A-Za-z0-9._-]{1,64}$/;
const noncePattern = /^[A-Za-z0-9+/=._-]{1,128}$/;

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export function readChallenge(header: string | null): Challenge | null {
  if (header === null || header.length > mostChallenge || !/^Digest\s/i.test(header)) return null;
  if (!/^(?:\s*[a-z]+\s*=\s*(?:"[^"]*"|[^\s,"]+)\s*(?:,|$))+$/i.test(header.slice(6))) return null;
  const fields = new Map<string, string>();
  for (const found of header.slice(6).matchAll(/([a-z]+)\s*=\s*(?:"([^"]*)"|([^\s,]+))/gi)) fields.set(found[1].toLowerCase(), found[2] ?? found[3]);
  const realm = fields.get("realm") ?? "";
  const nonce = fields.get("nonce") ?? "";
  if (fields.get("algorithm") !== "SHA-256" || !(fields.get("qop") ?? "").split(",").map((one) => one.trim()).includes("auth")) return null;
  return realmPattern.test(realm) && noncePattern.test(nonce) ? { realm, nonce } : null;
}

export function digestHeader(challenge: Challenge, password: string, path: string, cnonce: string): string {
  const nc = "00000001";
  const ha1 = sha256(`${shellyUser}:${challenge.realm}:${password}`);
  const ha2 = sha256(`GET:${path}`);
  const response = sha256(`${ha1}:${challenge.nonce}:${nc}:${cnonce}:auth:${ha2}`);
  return `Digest username="${shellyUser}", realm="${challenge.realm}", nonce="${challenge.nonce}", uri="${path}", algorithm=SHA-256, qop=auth, nc=${nc}, cnonce="${cnonce}", response="${response}"`;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function amount(value: unknown, most: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= most;
}

export function readStatus(value: unknown): PlugReading | null {
  if (!isObject(value) || value.id !== 0 || typeof value.output !== "boolean" || !amount(value.apower, mostWatts)) return null;
  const energy = value.aenergy;
  if (!isObject(energy) || !amount(energy.total, mostEnergyWh)) return null;
  return { on: value.output, watts: Math.round(value.apower * 10) / 10, energyWh: Math.round(energy.total * 1000) / 1000 };
}

export function readSet(value: unknown): boolean {
  return isObject(value) && typeof value.was_on === "boolean";
}

export function createShellyPlug(options: ShellyOptions): Plug {
  const settings = options.settings;
  const fetcher: Fetcher = options.fetcher ?? ((url, init) => fetch(url, init));
  const nonce = options.nonce ?? (() => randomBytes(8).toString("hex"));
  const waitMs = options.waitMs ?? shellyWaitMs;
  let busy = false;

  async function once(path: string, authorization: string | null): Promise<Response> {
    const host = settings.host();
    if (!plugHost(host)) throw new PlugFailed("not answering");
    try {
      return await fetcher(`http://${host}${path}`, { method: "GET", headers: authorization === null ? {} : { authorization }, redirect: "error", signal: AbortSignal.timeout(waitMs) });
    } catch {
      throw new PlugFailed("not answering");
    }
  }

  async function ask(path: string): Promise<unknown> {
    let response = await once(path, null);
    if (response.status === 401) {
      const challenge = readChallenge(response.headers.get("www-authenticate"));
      await response.body?.cancel().catch(() => undefined);
      const password = settings.password();
      if (challenge === null || password === null) throw new PlugFailed("password");
      response = await once(path, digestHeader(challenge, password, path, nonce()));
      if (response.status === 401) {
        await response.body?.cancel().catch(() => undefined);
        throw new PlugFailed("password");
      }
    }
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => undefined);
      throw new PlugFailed(response.status === 429 ? "busy" : "odd reply");
    }
    let text: string;
    try {
      text = await cappedText(response, mostReply);
    } catch (error) {
      throw new PlugFailed(error instanceof ReplyTooBig ? "too big" : "not answering");
    }
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new PlugFailed("odd reply");
    }
  }

  async function alone<T>(work: () => Promise<T>): Promise<T> {
    if (busy) throw new PlugFailed("busy");
    busy = true;
    try {
      return await work();
    } finally {
      busy = false;
    }
  }

  return {
    read: () =>
      alone(async () => {
        const reading = readStatus(await ask(statusPath));
        if (reading === null) throw new PlugFailed("odd reply");
        return reading;
      }),
    set: (on) =>
      alone(async () => {
        if (!readSet(await ask(setPath(on)))) throw new PlugFailed("odd reply");
        const after = readStatus(await ask(statusPath));
        if (after === null || after.on !== on) throw new PlugFailed("odd reply");
      }),
  };
}
