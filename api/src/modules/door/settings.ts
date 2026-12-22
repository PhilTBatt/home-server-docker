import { defaultTravelMs } from "./machine.js";

export type DoorSettings = { opener: string; sensor: string; password?: string; travelMs: number };

export const leastTravelSeconds = 3;
export const mostTravelSeconds = 60;
export const addressRule = "its own private IPv4 address on your home network, in 10.x, 172.16.x to 172.31.x or 192.168.x, like 192.168.1.60, never ending in .0 or .255";
export const passwordRule = "the relay's own password, 8 to 64 characters with no spaces or quotes, or unset when the relay has none";

function ownAddress(host: string, validHost: (host: string) => boolean): boolean {
  const last = Number(host.split(".")[3]);
  return validHost(host) && last !== 0 && last !== 255;
}

export function readDoor(env: Record<string, string | undefined>, on: boolean, validHost: (host: string) => boolean): { settings: DoorSettings | null; missing: string[]; notAllowed: string[] } {
  const missing: string[] = [];
  const notAllowed: string[] = [];
  if (!on) return { settings: null, missing, notAllowed };
  const opener = (env.DOOR_OPENER ?? "").trim();
  const sensor = (env.DOOR_SENSOR ?? "").trim();
  const password = env.DOOR_OPENER_PASSWORD ?? "";
  const travelText = (env.DOOR_TRAVEL_SECONDS ?? "").trim();
  if (opener === "") missing.push("DOOR_OPENER");
  else if (!ownAddress(opener, validHost)) notAllowed.push(`DOOR_OPENER (the opener's relay: ${addressRule})`);
  if (sensor === "") missing.push("DOOR_SENSOR");
  else if (!ownAddress(sensor, validHost)) notAllowed.push(`DOOR_SENSOR (the doorway sensor's board: ${addressRule})`);
  else if (sensor === opener) notAllowed.push("DOOR_SENSOR (a different address from DOOR_OPENER: the sensor is its own board)");
  if (password !== "" && !/^[!#-&(-~]{8,64}$/.test(password)) notAllowed.push(`DOOR_OPENER_PASSWORD (${passwordRule})`);
  const travel = travelText === "" ? defaultTravelMs / 1000 : /^\d{1,2}$/.test(travelText) ? Number(travelText) : Number.NaN;
  if (Number.isNaN(travel) || travel < leastTravelSeconds || travel > mostTravelSeconds) notAllowed.push(`DOOR_TRAVEL_SECONDS (a whole number of seconds from ${leastTravelSeconds} to ${mostTravelSeconds}: how long the door takes from being let go to fully shut, or unset for ${defaultTravelMs / 1000})`);
  if (missing.length > 0 || notAllowed.length > 0) return { settings: null, missing, notAllowed };
  return { settings: { opener, sensor, ...(password === "" ? {} : { password }), travelMs: travel * 1000 }, missing, notAllowed };
}
