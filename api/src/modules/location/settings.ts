export type LocationSettings = { on: true; token: string; keepDays: number; home: boolean; lan?: string };

export const defaultKeepDays = 90;
export const leastKeepDays = 1;
export const mostKeepDays = 365;

export function validLocationToken(text: string): boolean {
  return /^[\x21-\x7E]{32,200}$/.test(text);
}

export function readKeepDays(text: string): number | null {
  if (text === "") return defaultKeepDays;
  if (!/^[1-9]\d{0,2}$/.test(text)) return null;
  const days = Number(text);
  return days >= leastKeepDays && days <= mostKeepDays ? days : null;
}

export function readLan(text: string): string | null {
  const match = /^(10)\.(\d{1,3})\.(\d{1,3})\.0\/24$|^(192)\.(168)\.(\d{1,3})\.0\/24$/.exec(text);
  if (match === null) return null;
  const parts = match.slice(1).filter((part) => part !== undefined);
  if (parts.some((part) => Number(part) > 255 || String(Number(part)) !== part)) return null;
  return `${parts.join(".")}.`;
}

export function readLocation(env: Record<string, string | undefined>, others: { apiToken: string; wallToken: string }): { settings: LocationSettings | null; keepDays: number; missing: string[]; notAllowed: string[] } {
  const missing: string[] = [];
  const notAllowed: string[] = [];
  const value = (name: string) => env[name] ?? "";
  const onOrOff = (name: string): boolean => {
    const text = value(name);
    if (text !== "" && text !== "off" && text !== "on") notAllowed.push(`${name} (off or on)`);
    return text === "on";
  };
  const on = onOrOff("LOCATION");
  const home = onOrOff("LOCATION_HOME");
  const tools = onOrOff("MCP_PLACES");
  if (home && !on) notAllowed.push("LOCATION_HOME (on needs LOCATION=on too)");
  if (tools && !on) notAllowed.push("MCP_PLACES (on needs LOCATION=on too)");
  const lanText = value("LOCATION_LAN");
  const lan = lanText === "" ? null : readLan(lanText);
  if (lanText !== "" && lan === null) notAllowed.push("LOCATION_LAN (in the top-level .env: the server's own home network as a /24 in 10.x or 192.168.x, like 192.168.1.0/24, or unset)");
  else if (lan !== null && !on) notAllowed.push("LOCATION_LAN (set needs LOCATION=on too)");
  const keepText = value("LOCATION_KEEP_DAYS");
  const keepDays = readKeepDays(keepText);
  if (keepDays === null) notAllowed.push(`LOCATION_KEEP_DAYS (how many days of the raw trail to keep, a whole number from ${leastKeepDays} to ${mostKeepDays}, like ${defaultKeepDays})`);
  if (!on) return { settings: null, keepDays: keepDays ?? defaultKeepDays, missing, notAllowed };
  const token = value("LOCATION_TOKEN");
  if (token === "") missing.push("LOCATION_TOKEN");
  else if (!validLocationToken(token)) notAllowed.push("LOCATION_TOKEN (32 to 200 printable characters with no spaces, like what openssl rand -hex 24 prints)");
  else if (token === others.apiToken || token === others.wallToken) notAllowed.push("LOCATION_TOKEN (a different token from API_TOKEN and WALL_TOKEN, since it only lets the phone post where it is)");
  if (missing.length > 0 || notAllowed.length > 0 || keepDays === null) return { settings: null, keepDays: keepDays ?? defaultKeepDays, missing, notAllowed };
  return { settings: { on: true, token, keepDays, home, ...(lan === null ? {} : { lan }) }, keepDays, missing, notAllowed };
}
