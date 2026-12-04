export type BinsSettings = { premisesUrl: string; jobsUrl: string; house: string; street: string; postcode: string; evening: number };

export const binsHost = "opendata.leeds.gov.uk";
export const defaultPremisesUrl = "https://opendata.leeds.gov.uk/downloads/bins/dm_premises.csv";
export const defaultJobsUrl = "https://opendata.leeds.gov.uk/downloads/bins/dm_jobs.csv";
export const defaultEvening = 18 * 60;
export const earliestEvening = 12 * 60;
export const latestEvening = 23 * 60;
export const mostHouseChars = 40;
export const mostStreetChars = 60;

export function safeBinsUrl(value: string): string | null {
  if (!/^https:\/\/[\x21-\x7E]+$/.test(value) || /[{}]/.test(value) || value.length > 300 || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.port !== "" || url.search !== "" || url.hash !== "") return null;
  if (url.hostname !== binsHost) return null;
  if (!url.pathname.toLowerCase().endsWith(".csv")) return null;
  return url.href;
}

export function plainWords(value: string): string {
  return value.normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
}

export function readHouse(value: string): string | null {
  const plain = value.trim();
  if (plain.length > mostHouseChars || !/^[A-Za-z0-9][A-Za-z0-9 '&.,/-]*$/.test(plain) || plainWords(plain) === "") return null;
  return plain;
}

export function readStreet(value: string): string | null {
  const plain = value.trim();
  if (plain.length > mostStreetChars || !/^[A-Za-z0-9][A-Za-z0-9 '&.,()-]*$/.test(plain) || !/[A-Za-z]/.test(plain)) return null;
  return plain;
}

export function readPostcode(value: string): string | null {
  const plain = value.trim().toUpperCase().replace(/\s+/g, "");
  return /^[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][A-Z]{2}$/.test(plain) ? plain : null;
}

export function readEvening(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (match === null) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  if (Number(match[2]) > 59 || minutes < earliestEvening || minutes > latestEvening) return null;
  return minutes;
}

export function readBins(env: Record<string, string | undefined>): { settings: BinsSettings | null; missing: string[]; notAllowed: string[] } {
  const missing: string[] = [];
  const notAllowed: string[] = [];
  const value = (name: string) => env[name] ?? "";
  const switchText = value("BINS");
  if (switchText !== "" && switchText !== "on" && switchText !== "off") notAllowed.push("BINS (off or on)");
  if (switchText !== "on") return { settings: null, missing, notAllowed };
  const url = (name: string, fallback: string): string | null => {
    const text = value(name);
    const read = text === "" ? fallback : safeBinsUrl(text);
    if (read === null) notAllowed.push(`${name} (an https address of a .csv file on ${binsHost} with no user, port, ?, # or {} part, like ${fallback})`);
    return read;
  };
  const premisesUrl = url("BINS_PREMISES_URL", defaultPremisesUrl);
  const jobsUrl = url("BINS_JOBS_URL", defaultJobsUrl);
  const needed = (name: string, read: (text: string) => string | null, rule: string): string | null => {
    const text = value(name);
    if (text === "") {
      missing.push(name);
      return null;
    }
    const kept = read(text);
    if (kept === null) notAllowed.push(`${name} (${rule})`);
    return kept;
  };
  const house = needed("BINS_HOUSE", readHouse, `the house number or name as the council's file writes it, up to ${mostHouseChars} letters, digits, spaces and ' & . , / -`);
  const street = needed("BINS_STREET", readStreet, `the street's full name, up to ${mostStreetChars} letters, digits, spaces and ' & . , ( ) -`);
  const postcode = needed("BINS_POSTCODE", readPostcode, "a UK postcode, like AB1 2CD");
  const eveningText = value("BINS_EVENING");
  const evening = eveningText === "" ? defaultEvening : readEvening(eveningText);
  if (evening === null) notAllowed.push("BINS_EVENING (when the evening reminder starts, HH:MM from 12:00 to 23:00, like 18:00)");
  if (missing.length > 0 || notAllowed.length > 0 || premisesUrl === null || jobsUrl === null || house === null || street === null || postcode === null || evening === null) return { settings: null, missing, notAllowed };
  return { settings: { premisesUrl, jobsUrl, house, street, postcode, evening }, missing, notAllowed };
}
