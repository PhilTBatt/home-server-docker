import { networkInterfaces } from "node:os";
import { isIPv4 } from "node:net";
import { plainAddress } from "../../proxy.js";
import { driveModeKeys } from "../drive/who.js";
import type { Gadget, Gadgets } from "./gadgets.js";

export const gadgetRoutes: readonly string[] = ["POST /gadgets/presses", "GET /gadgets/mine", "GET /gadgets/page", "POST /gadgets/readings", "GET /gadgets/update", "GET /gadgets/update/:file", "POST /gadgets/run", "POST /gadgets/pads", "GET /gadgets/sticks", "POST /gadgets/sticks", "POST /air-moves/drawn", ...driveModeKeys];
export const gadgetRefused = { error: "A gadget's token is taken over https, or from the server itself, and only on a gadget's own routes" };

export type Net = { address: string; netmask: string };

export function ownNets(): Net[] {
  return Object.values(networkInterfaces()).flatMap((list) => (list ?? []).filter((one) => one.family === "IPv4" && !one.internal).map((one) => ({ address: one.address, netmask: one.netmask })));
}

function bits(address: string): number | null {
  if (!isIPv4(address)) return null;
  return address.split(".").reduce((sum, part) => sum * 256 + Number(part), 0);
}

export function onOwnNet(address: string | undefined, nets: readonly Net[]): boolean {
  const from = address === undefined ? null : bits(plainAddress(address));
  if (from === null) return false;
  return nets.some((net) => {
    const own = bits(net.address);
    const mask = bits(net.netmask);
    return own !== null && mask !== null && mask !== 0 && (from & mask) >>> 0 === (own & mask) >>> 0;
  });
}

export const serverOnlyKinds: readonly Gadget["kind"][] = ["pad"];
export type Away = Gadget & { away: true };

export function gadgetAt(gadgets: Pick<Gadgets, "whose">, routeKey: string, bearer: string | undefined, door: { protocol: string; ip: string | undefined }, nets: readonly Net[], serverOnly: readonly string[] = serverOnlyKinds): Gadget | Away | "refused" | null {
  if (bearer === undefined || !gadgetRoutes.includes(routeKey)) return null;
  const gadget = gadgets.whose(bearer);
  if (gadget === null) return null;
  if (onOwnNet(door.ip, nets)) return gadget;
  if (serverOnly.includes(gadget.kind)) return door.protocol === "https" ? { ...gadget, away: true } : "refused";
  return door.protocol === "https" ? gadget : "refused";
}

export const doorRefused = { error: `${gadgetRefused.error}. This one is known, but it came over plain http and the proxy didn't say it came from the server itself: a gadget on the Wi-Fi or the tailnet uses https (a game pad is taken from the server only), and for the pad service on the server bash host/pad.sh status says what to check`, door: "plain" };
export const doorElsewhere = { error: "A game pad's token is taken only from the server itself, where the pad service runs. This one is known, but it came from somewhere else, so it was refused", door: "elsewhere" };
export const elsewhereShut = "a game pad's token came from somewhere that isn't the server itself, so it was refused";
export const doorShut = "a gadget's token came over plain http and the proxy didn't say it came from the server itself, so it was refused";
export type AddressKind = "none" | "loopback" | "private" | "tailnet" | "other";

export function addressKind(address: string | undefined): AddressKind {
  if (address === undefined || address === "") return "none";
  const plain = plainAddress(address);
  if (plain === "::1" || plain.startsWith("127.")) return "loopback";
  const from = bits(plain);
  if (from === null) return plain.startsWith("fd7a:115c:a1e0:") ? "tailnet" : plain.startsWith("fe80:") || plain.startsWith("fc") || plain.startsWith("fd") ? "private" : "other";
  const within = (base: string, size: number) => from >>> (32 - size) === (bits(base) as number) >>> (32 - size);
  if (within("100.64.0.0", 10)) return "tailnet";
  return within("10.0.0.0", 8) || within("172.16.0.0", 12) || within("192.168.0.0", 16) ? "private" : "other";
}

export function throughDoor(seen: Gadget | Away | "refused" | null, request: { protocol: string; ip: string | undefined; headers: Readonly<Record<string, string | string[] | undefined>>; log: { warn(facts: object, line: string): void } }, serverOnly: readonly string[] = serverOnlyKinds): Gadget | "refused" | typeof doorElsewhere | null {
  if (seen === null) return null;
  const forwarded = request.headers["x-forwarded-for"] !== undefined;
  if (seen !== "refused" && "away" in seen) {
    request.log.warn({ gadgets: { event: "elsewhere", forwarded, from: addressKind(request.ip) } }, elsewhereShut);
    return doorElsewhere;
  }
  if (seen !== "refused" && (forwarded || (request.protocol === "https" && !serverOnly.includes(seen.kind)))) return seen;
  request.log.warn({ gadgets: { event: "door", forwarded, from: addressKind(request.ip) } }, doorShut);
  return "refused";
}
