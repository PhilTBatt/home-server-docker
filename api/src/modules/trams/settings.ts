export type TramStops = { from: string; to: string; towards: string[] };

export type TramSettings = { key: string; url: string; header: string; out: TramStops; home: TramStops; change: number };

export const defaultTramsUrl = "https://api.tfgm.com/odata/Metrolinks";
export const defaultKeyHeader = "Ocp-Apim-Subscription-Key";
export const defaultChangeMinutes = 8;
export const mostChangeMinutes = 30;
export const mostTowards = 5;
export const mostStopChars = 40;

const refusedHeaders = ["host", "cookie", "content-length", "content-type", "transfer-encoding", "connection", "accept", "accept-encoding", "user-agent", "upgrade", "te", "expect", "keep-alive", "proxy-authorization"];

export function safeTramsUrl(value: string): string | null {
  if (!/^https:\/\/[\x21-\x7E]+$/.test(value) || /[{}]/.test(value) || value.length > 300 || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.port !== "" || url.search !== "" || url.hash !== "") return null;
  if (url.hostname !== "tfgm.com" && !url.hostname.endsWith(".tfgm.com")) return null;
  return url.href.replace(/\/+$/, "");
}

export function validTramsKey(value: string): boolean {
  return /^[\x21-\x7E]{1,200}$/.test(value);
}

export function validKeyHeader(value: string): boolean {
  return /^[A-Za-z][A-Za-z0-9-]{0,63}$/.test(value) && !refusedHeaders.includes(value.toLowerCase());
}

export function readStop(value: string): string | null {
  const plain = value.trim();
  if (plain === "" || plain.length > mostStopChars || !/^[A-Za-z0-9][A-Za-z0-9 '&.()-]*$/.test(plain)) return null;
  return plain;
}

export function readTowards(value: string): string[] | null {
  const names = value.split(",").map((one) => readStop(one));
  if (names.length > mostTowards || names.some((one) => one === null)) return null;
  const kept = names as string[];
  return new Set(kept.map((one) => one.toLowerCase())).size === kept.length ? kept : null;
}

export function readTrams(env: Record<string, string | undefined>): { settings: TramSettings | null; missing: string[]; notOnOrOff: string[]; notAllowed: string[] } {
  const missing: string[] = [];
  const notOnOrOff: string[] = [];
  const notAllowed: string[] = [];
  const value = (name: string) => env[name] ?? "";
  const switchText = value("TRAMS");
  if (switchText !== "" && switchText !== "on" && switchText !== "off") notOnOrOff.push("TRAMS");
  if (switchText !== "on") return { settings: null, missing, notOnOrOff, notAllowed };
  const key = value("TFGM_KEY");
  if (key === "") missing.push("TFGM_KEY");
  else if (!validTramsKey(key)) notAllowed.push("TFGM_KEY (the key from developer.tfgm.com: printable characters with no spaces)");
  const urlText = value("TRAMS_URL");
  const url = urlText === "" ? defaultTramsUrl : safeTramsUrl(urlText);
  if (url === null) notAllowed.push("TRAMS_URL (an https address on tfgm.com with no user, port, ?, # or {} part, like https://api.tfgm.com/odata/Metrolinks)");
  const headerText = value("TRAMS_KEY_HEADER");
  const header = headerText === "" ? defaultKeyHeader : headerText;
  if (!validKeyHeader(header)) notAllowed.push("TRAMS_KEY_HEADER (a header name of letters, digits and dashes, like Ocp-Apim-Subscription-Key)");
  const stopOf = (name: string, fallback: string | null): string | null => {
    const text = value(name);
    if (text === "") {
      if (fallback === null) missing.push(name);
      return fallback;
    }
    const stop = readStop(text);
    if (stop === null) notAllowed.push(`${name} (a stop's name as TfGM writes it, up to ${mostStopChars} letters, digits, spaces and ' & . ( ) -)`);
    return stop;
  };
  const towardsOf = (name: string, to: string | null): string[] | null => {
    const text = value(name);
    if (text === "") return to === null ? null : [to];
    const towards = readTowards(text);
    if (towards === null) notAllowed.push(`${name} (up to ${mostTowards} different tram destinations, each as TfGM writes it, with commas between)`);
    return towards;
  };
  const from = stopOf("TRAMS_FROM", null);
  const to = stopOf("TRAMS_TO", null);
  const sameStops = from !== null && to !== null && from.toLowerCase() === to.toLowerCase();
  if (sameStops) notAllowed.push("TRAMS_TO (a different stop from TRAMS_FROM)");
  const towards = towardsOf("TRAMS_TOWARDS", to);
  const homeFrom = stopOf("TRAMS_HOME_FROM", to ?? "");
  const homeTo = stopOf("TRAMS_HOME_TO", from ?? "");
  if (!sameStops && homeFrom !== null && homeTo !== null && homeFrom !== "" && homeFrom.toLowerCase() === homeTo.toLowerCase()) notAllowed.push("TRAMS_HOME_TO (a different stop from TRAMS_HOME_FROM)");
  const homeTowards = towardsOf("TRAMS_HOME_TOWARDS", homeTo);
  const changeText = value("TRAMS_CHANGE_MINUTES");
  const change = changeText === "" ? defaultChangeMinutes : /^\d{1,2}$/.test(changeText) && Number(changeText) >= 1 && Number(changeText) <= mostChangeMinutes ? Number(changeText) : null;
  if (change === null) notAllowed.push(`TRAMS_CHANGE_MINUTES (the minutes from the train to the tram, a whole number from 1 to ${mostChangeMinutes}, like ${defaultChangeMinutes})`);
  if (missing.length > 0 || notAllowed.length > 0 || url === null || from === null || to === null || towards === null || homeFrom === null || homeTo === null || homeTowards === null || change === null) return { settings: null, missing, notOnOrOff, notAllowed };
  return { settings: { key, url, header, out: { from, to, towards }, home: { from: homeFrom, to: homeTo, towards: homeTowards }, change }, missing, notOnOrOff, notAllowed };
}
