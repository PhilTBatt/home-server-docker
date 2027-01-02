import { fromOwnPage } from "../settings/flip.js";

type Headers = Readonly<Record<string, string | string[] | undefined>>;

export const loginElsewhere = { error: "That didn't come from one of the hub's own pages, so the phone's login changed nothing. If you were on the hub's own page, set LOGIN_ORIGIN_CHECK to off in api/.env and restart the API" };
export const loginReadsThatChange: ReadonlySet<string> = new Set(["/talk/next", "/wall/wand", "/wall/maze", "/system/use"]);

const methods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];
const sites = ["same-origin", "same-site", "cross-site", "none"];

export function loginChecked(method: string, route: string | undefined): "change" | "read" | null {
  if (method !== "GET" && method !== "HEAD") return "change";
  return route !== undefined && loginReadsThatChange.has(route) ? "read" : null;
}

export function loginFromElsewhere(method: string, route: string | undefined, headers: Headers, origins: readonly string[]): boolean {
  const checked = loginChecked(method, route);
  return checked !== null && !fromOwnPage(headers, origins, checked === "change");
}

export function elsewhereFacts(method: string, route: string | undefined, headers: Headers): { method: string; route: string; hadOrigin: boolean; site: string } {
  const site = headers["sec-fetch-site"];
  return { method: methods.includes(method) ? method : "other", route: route ?? "none", hadOrigin: headers.origin !== undefined, site: site === undefined ? "not sent" : typeof site === "string" && sites.includes(site) ? site : "other" };
}
