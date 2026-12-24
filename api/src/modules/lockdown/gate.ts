import { isIP } from "node:net";
import type { WallPicture } from "../wall/picture.js";

export const lockedOutWhy = "the hub is locked down, so it asks nothing outside the home network";

export class LockedOut extends Error {}

export const lockedWallReads = new Set(["GET /wall", "GET /wall/jarvis"]);
export const wallLockedOut = { error: "The hub is locked down, so the wall reads only its picture" };

const localSuffixes = [".home", ".local", ".internal", ".lan", ".home.arpa"];

function privateIpv4(address: string): boolean {
  const [a, b] = address.split(".").map(Number);
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
}

function privateIpv6(address: string): boolean {
  const plain = address.toLowerCase();
  if (plain === "::1") return true;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(plain);
  if (mapped !== null) return privateIpv4(mapped[1]);
  return /^f[cd][0-9a-f]{2}:/.test(plain) || /^fe[89ab][0-9a-f]:/.test(plain);
}

export function localHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (host === "") return false;
  const kind = isIP(host);
  if (kind === 4) return privateIpv4(host);
  if (kind === 6) return privateIpv6(host);
  if (host === "localhost") return true;
  if (!/^[a-z0-9.-]{1,253}$/.test(host)) return false;
  if (!host.includes(".")) return true;
  return localSuffixes.some((suffix) => host.endsWith(suffix));
}

function addressOf(input: Parameters<typeof fetch>[0]): URL | null {
  const text = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return URL.canParse(text) ? new URL(text) : null;
}

export function originOf(address: string): string | null {
  return URL.canParse(address) ? new URL(address).origin : null;
}

export function gatedFetch(inner: typeof fetch, shut: () => boolean, open: readonly string[]): typeof fetch {
  const allowed = new Set(open.map(originOf).filter((one): one is string => one !== null));
  return (input, init) => {
    if (!shut()) return inner(input, init);
    const url = addressOf(input);
    if (url !== null && (url.protocol === "http:" || url.protocol === "https:") && (localHost(url.hostname) || allowed.has(url.origin))) return inner(input, { ...init, redirect: init?.redirect === "manual" ? "manual" : "error" });
    return Promise.reject(new LockedOut(lockedOutWhy));
  };
}

export function whileOpen(shut: () => boolean, run: () => void): () => void {
  return () => {
    if (!shut()) run();
  };
}

export type LockedPicture = WallPicture & { lockdown?: true };

export function lockedPicture(picture: WallPicture): LockedPicture {
  return {
    at: picture.at,
    clock: picture.clock,
    day: picture.day,
    phase: picture.phase,
    mode: picture.mode,
    modeUntil: picture.modeUntil,
    speaking: picture.speaking,
    remote: false,
    wand: false,
    weatherTop: "off",
    standby: picture.standby,
    notes: null,
    music: null,
    items: [],
    train: null,
    timers: [],
    playing: null,
    morning: null,
    ...(picture.lowPower === true ? { lowPower: true as const } : {}),
    ...(picture.glow === undefined ? {} : { glow: picture.glow }),
    ...(picture.look === undefined ? {} : { look: picture.look }),
    lockdown: true,
  };
}

export function withLockdown(picture: () => Promise<WallPicture>, shut: () => boolean): () => Promise<LockedPicture> {
  return async () => {
    const shown = await picture();
    return shut() ? lockedPicture(shown) : shown;
  };
}
