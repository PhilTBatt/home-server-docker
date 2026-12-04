export const rttSpecChecked = "2026-12-03";
export const rttSpecCommit = "b8f23e8";
export const rttSpecUrl = "https://github.com/realtimetrains/api-specification/blob/main/specification/main.yml";

export const rttDisplays = ["CALL", "CANCELLED", "DIVERTED", "STARTS", "TERMINATES", "PASS"] as const;
export type RttDisplay = (typeof rttDisplays)[number];
export const rttCallTypes = ["OPERATIONAL_ONLY", "ADVERTISED_OPEN", "ADVERTISED_SET_DOWN", "ADVERTISED_PICK_UP"] as const;
export type RttCallType = (typeof rttCallTypes)[number];
export const rttStatuses = ["APPROACHING", "ARRIVING", "AT_PLATFORM", "DEPART_PREPARING", "DEPART_READY", "DEPARTING"] as const;
export type RttStatus = (typeof rttStatuses)[number];
export const rttSystemStates = ["OK", "REALTIME_DATA_LIMITED", "REALTIME_DATA_NONE", "REALTIME_DEGRADED", "SCHEDULE_ONLY"] as const;
export type RttSystemState = (typeof rttSystemStates)[number];

export type RttTimes = { booked: number | null; actual: number | null; forecast: number | null; estimate: number | null; noReport: boolean; late: number | null; cancelled: boolean };
export type RttPlatform = { planned: string | null; forecast: string | null; actual: string | null };
export type RttPlace = { name: string; code: string | null };
export type RttCall = { place: RttPlace; arrival: RttTimes | null; departure: RttTimes | null; pass: RttTimes | null; display: RttDisplay | null; booked: RttCallType | null; now: RttCallType | null; status: RttStatus | null; platform: RttPlatform; requestStop: boolean; vehicles: number | null };
export type RttTrain = { identity: string; date: string; headcode: string | null; operatorCode: string | null; operator: string | null; mode: string | null; passenger: boolean | null };
export type RttReason = { kind: "delay" | "cancel" | null; text: string };
export type RttService = { train: RttTrain; origin: RttPlace[]; destination: RttPlace[]; calls: RttCall[]; reasons: RttReason[]; system: { network: RttSystemState | null; core: RttSystemState | null } };
export type RttLineUpService = { train: RttTrain; here: RttCall; origin: RttPlace[]; destination: RttPlace[] };
export type RttLineUp = { place: RttPlace | null; from: number | null; to: number | null; services: RttLineUpService[] };
export type RttStop = RttPlace & { code: string };
export type RttAccess = { token: string; validUntil: number };

export const unverifiedShapes: readonly { what: string; why: string }[] = [
  { what: "every field", why: "the public OpenAPI spec marks no field as required, so the hub treats every field as optional and checks the type of each one that is there" },
  { what: "GET /gb-nr/location", why: "built from the spec only; no live reply has been seen, since the hub has no token yet" },
  { what: "GET /gb-nr/service", why: "built from the spec only; the hub asks by identity and departureDate, since the spec's two examples of uniqueIdentity disagree on whether gb-nr: comes first" },
  { what: "GET /data/stops", why: "the spec gives description, shortCode and uniqueIdentity per stop, but not how big the list is: the hub reads at most 8 MB of it" },
  { what: "GET /api/get_access_token", why: "only needed with a refresh token; the reply's token and validUntil are taken from the spec" },
  { what: "platform", why: "the spec says planned, forecast (not currently used) and actual; whether actual means confirmed on the platform board isn't said" },
  { what: "times", why: "the spec says ISO 8601 with Z or an offset; a time without either is read as London time, as the location query's own times are" },
  { what: "rate limits", why: "10 a minute, 100 an hour and 1,000 a day for the free plan, from Realtime Trains' blog post's October 2026 update; the headers' Remaining values are believed over the hub's own count" },
  { what: "Version header", why: "the hub pins version 2026-07-25, the newest dated release in the changelog that changed the API; whether the API takes that date isn't checked" },
];
