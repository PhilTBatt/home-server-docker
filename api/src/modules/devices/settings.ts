export type DevicesSettings = { on: boolean; ping: boolean };

export const defaultScoutPath = "/var/lib/home-hub/scout/scout.json";
export const defaultDevicesFile = "/data/devices/devices.json";
export const defaultNamesFile = "/data/devices/names.json";

export const deviceKinds = ["phone", "computer", "tablet", "tv", "console", "speaker", "watch", "printer", "network", "smart-home", "server", "other"] as const;
export type DeviceKind = (typeof deviceKinds)[number];

export const checkEveryMs = 60_000;
export const scoutFreshMs = 12 * 60_000;
export const mostTracked = 300;
export const mostNewPerLook = 16;
export const mostShown = 60;
export const keptDays = 14;
export const shownDays = 7;
export const mostNameLength = 32;
export const mostScoutBytes = 256 * 1024;
export const mostSeen = 512;
export const mostAlertsCounted = 20;

export function isDeviceKind(value: unknown): value is DeviceKind {
  return typeof value === "string" && (deviceKinds as readonly string[]).includes(value);
}

export function isDeviceId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{12}$/.test(value);
}
