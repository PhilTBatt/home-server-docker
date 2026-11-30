import { qrOf, rowsOf } from "./qr.js";

export type GuestWifiSettings = { ssid: string; password: string };

export type WifiPage =
  | { kind: "wifi"; state: "showing"; network: string; size: number; rows: string[] }
  | { kind: "wifi"; state: "guest-only" | "failed"; network: null; size: 0; rows: [] };

export const mostSsidBytes = 32;
export const leastPasswordLength = 8;
export const mostPasswordLength = 63;
export const mostNetworkShown = 32;

const encoder = new TextEncoder();

export function validSsid(text: string): boolean {
  const bytes = encoder.encode(text).length;
  return bytes >= 1 && bytes <= mostSsidBytes && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text) && text.trim() === text;
}

export function validWifiPassword(text: string): boolean {
  return text.length >= leastPasswordLength && text.length <= mostPasswordLength && /^[\x20-\x7e]+$/.test(text);
}

export function escaped(text: string): string {
  return text.replace(/[\\;,":]/g, (one) => `\\${one}`);
}

export function field(text: string): string {
  return /^(?:[0-9A-Fa-f]{2})+$/.test(text) ? `"${text}"` : escaped(text);
}

export function wifiText(settings: GuestWifiSettings): string {
  return `WIFI:T:WPA;S:${field(settings.ssid)};P:${field(settings.password)};;`;
}

function emptyPage(state: "guest-only" | "failed"): WifiPage {
  return { kind: "wifi", state, network: null, size: 0, rows: [] };
}

export function wifiPage(settings: GuestWifiSettings, guest: boolean): WifiPage {
  if (!guest) return emptyPage("guest-only");
  const qr = qrOf(encoder.encode(wifiText(settings)));
  if (qr === null) return emptyPage("failed");
  return { kind: "wifi", state: "showing", network: settings.ssid, size: qr.size, rows: rowsOf(qr) };
}
