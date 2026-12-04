import { cleanText } from "../google/calendar.js";
import { dayPattern, readStamp } from "./clock.js";
import { rttCallTypes, rttDisplays, rttStatuses, rttSystemStates, type RttAccess, type RttCall, type RttCallType, type RttDisplay, type RttLineUp, type RttLineUpService, type RttPlace, type RttPlatform, type RttReason, type RttService, type RttStatus, type RttStop, type RttSystemState, type RttTimes, type RttTrain } from "./shapes-from-spec.js";

export class RttShapeError extends Error {}

export const mostCalls = 300;
export const mostLineUp = 400;
export const mostStops = 6_000;
export const mostReasons = 10;
export const mostPlaceName = 60;
export const mostReasonText = 80;
export const mostOperatorName = 40;
export const mostLate = 1_440;

type Data = Record<string, unknown>;

function isObject(value: unknown): value is Data {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function wrong(where: string): never {
  throw new RttShapeError(`Realtime Trains' reply didn't have the shape its documentation gives (${where})`);
}

function objectAt(parent: Data, key: string, where: string): Data | null {
  const value = parent[key];
  if (value === undefined || value === null) return null;
  return isObject(value) ? value : wrong(where);
}

function listAt(parent: Data, key: string, where: string, most: number): unknown[] {
  const value = parent[key];
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) wrong(where);
  if (value.length > most) wrong(`${where}: more than ${most}`);
  return value;
}

function textAt(parent: Data, key: string, where: string): string | null {
  const value = parent[key];
  if (value === undefined || value === null) return null;
  return typeof value === "string" ? value : wrong(where);
}

function flagAt(parent: Data, key: string, where: string): boolean | null {
  const value = parent[key];
  if (value === undefined || value === null) return null;
  return typeof value === "boolean" ? value : wrong(where);
}

function wholeAt(parent: Data, key: string, where: string, low: number, high: number): number | null {
  const value = parent[key];
  if (value === undefined || value === null) return null;
  if (typeof value !== "number" || !Number.isInteger(value)) wrong(where);
  return value >= low && value <= high ? value : null;
}

function choiceAt<Choice extends string>(parent: Data, key: string, choices: readonly Choice[], where: string): Choice | null {
  const text = textAt(parent, key, where);
  return text !== null && (choices as readonly string[]).includes(text) ? (text as Choice) : null;
}

function stampAt(parent: Data, key: string, where: string): number | null {
  const text = textAt(parent, key, where);
  if (text === null) return null;
  const at = readStamp(text);
  return at === null ? wrong(where) : at;
}

export function crsOf(value: string | null): string | null {
  return value !== null && /^[A-Z]{3}$/.test(value) ? value : null;
}

function platformText(value: string | null): string | null {
  if (value === null) return null;
  const text = value.trim();
  return /^[A-Za-z0-9]{1,5}$/.test(text) ? text.toUpperCase() : null;
}

export function readPlace(value: unknown, where: string): RttPlace {
  if (!isObject(value)) wrong(where);
  const name = cleanText(textAt(value, "description", `${where}.description`), mostPlaceName);
  const codes = listAt(value, "shortCodes", `${where}.shortCodes`, 20);
  if (codes.some((code) => typeof code !== "string")) wrong(`${where}.shortCodes`);
  const code = codes.map((one) => crsOf(one as string)).find((one) => one !== null) ?? null;
  if (name === null && code === null) wrong(`${where}: no name or code`);
  return { name: name ?? (code as string), code };
}

export function readTimes(value: unknown, where: string): RttTimes | null {
  if (value === undefined || value === null) return null;
  if (!isObject(value)) wrong(where);
  const late = wholeAt(value, "realtimeAdvertisedLateness", `${where}.realtimeAdvertisedLateness`, -mostLate, mostLate);
  return {
    booked: stampAt(value, "scheduleAdvertised", `${where}.scheduleAdvertised`) ?? stampAt(value, "scheduleInternal", `${where}.scheduleInternal`),
    actual: stampAt(value, "realtimeActual", `${where}.realtimeActual`),
    forecast: stampAt(value, "realtimeForecast", `${where}.realtimeForecast`),
    estimate: stampAt(value, "realtimeEstimate", `${where}.realtimeEstimate`),
    noReport: flagAt(value, "realtimeNoReport", `${where}.realtimeNoReport`) === true,
    late,
    cancelled: flagAt(value, "isCancelled", `${where}.isCancelled`) === true,
  };
}

function readPlatform(metadata: Data | null, where: string): RttPlatform {
  const platform = metadata === null ? null : objectAt(metadata, "platform", `${where}.platform`);
  if (platform === null) return { planned: null, forecast: null, actual: null };
  return { planned: platformText(textAt(platform, "planned", `${where}.platform.planned`)), forecast: platformText(textAt(platform, "forecast", `${where}.platform.forecast`)), actual: platformText(textAt(platform, "actual", `${where}.platform.actual`)) };
}

export function readCall(value: unknown, placeValue: unknown, where: string): RttCall {
  if (!isObject(value)) wrong(where);
  const temporal = objectAt(value, "temporalData", `${where}.temporalData`) ?? {};
  const metadata = objectAt(value, "locationMetadata", `${where}.locationMetadata`);
  const display = choiceAt<RttDisplay>(temporal, "displayAs", rttDisplays, `${where}.displayAs`);
  return {
    place: readPlace(placeValue, `${where}.location`),
    arrival: readTimes(temporal.arrival, `${where}.arrival`),
    departure: readTimes(temporal.departure, `${where}.departure`),
    pass: readTimes(temporal.pass, `${where}.pass`),
    display,
    booked: choiceAt<RttCallType>(temporal, "scheduledCallType", rttCallTypes, `${where}.scheduledCallType`),
    now: choiceAt<RttCallType>(temporal, "realtimeCallType", rttCallTypes, `${where}.realtimeCallType`),
    status: choiceAt<RttStatus>(temporal, "status", rttStatuses, `${where}.status`),
    platform: readPlatform(metadata, `${where}.locationMetadata`),
    requestStop: metadata === null ? false : flagAt(metadata, "isRequestStop", `${where}.isRequestStop`) === true,
    vehicles: metadata === null ? null : wholeAt(metadata, "numberOfVehicles", `${where}.numberOfVehicles`, 1, 30),
  };
}

export function readTrain(value: unknown, where: string): RttTrain {
  if (!isObject(value)) wrong(where);
  const identity = textAt(value, "identity", `${where}.identity`);
  const date = textAt(value, "departureDate", `${where}.departureDate`);
  if (identity === null || !/^[A-Za-z0-9]{1,12}$/.test(identity)) wrong(`${where}.identity`);
  if (date === null || !dayPattern.test(date)) wrong(`${where}.departureDate`);
  const headcode = textAt(value, "trainReportingIdentity", `${where}.trainReportingIdentity`);
  const operator = objectAt(value, "operator", `${where}.operator`);
  const operatorCode = operator === null ? null : textAt(operator, "code", `${where}.operator.code`);
  return {
    identity,
    date,
    headcode: headcode !== null && /^[0-9][A-Z][0-9]{2}$/.test(headcode) ? headcode : null,
    operatorCode: operatorCode !== null && /^[A-Z0-9]{2}$/.test(operatorCode) ? operatorCode : null,
    operator: operator === null ? null : cleanText(textAt(operator, "name", `${where}.operator.name`), mostOperatorName),
    mode: textAt(value, "modeType", `${where}.modeType`),
    passenger: flagAt(value, "inPassengerService", `${where}.inPassengerService`),
  };
}

function readPairs(parent: Data, key: string, where: string): RttPlace[] {
  return listAt(parent, key, where, 10).map((pair, i) => {
    if (!isObject(pair)) wrong(`${where}[${i}]`);
    return readPlace(pair.location, `${where}[${i}].location`);
  });
}

function readReasons(parent: Data, where: string): RttReason[] {
  return listAt(parent, "reasons", where, 50)
    .slice(0, mostReasons)
    .flatMap((one, i) => {
      if (!isObject(one)) wrong(`${where}[${i}]`);
      const type = textAt(one, "type", `${where}[${i}].type`);
      const text = cleanText(textAt(one, "shortText", `${where}[${i}].shortText`), mostReasonText);
      return text === null ? [] : [{ kind: type === "DELAY" ? ("delay" as const) : type === "CANCEL" ? ("cancel" as const) : null, text }];
    });
}

function readSystem(body: Data): RttService["system"] {
  const status = objectAt(body, "systemStatus", "systemStatus");
  if (status === null) return { network: null, core: null };
  return { network: choiceAt<RttSystemState>(status, "realtimeNetworkRail", rttSystemStates, "systemStatus.realtimeNetworkRail"), core: choiceAt<RttSystemState>(status, "rttCore", rttSystemStates, "systemStatus.rttCore") };
}

export function readService(body: unknown): RttService {
  if (!isObject(body)) wrong("the reply");
  const service = objectAt(body, "service", "service");
  if (service === null) wrong("service");
  const locations = listAt(service, "locations", "service.locations", mostCalls);
  if (locations.length === 0) wrong("service.locations: none");
  return {
    train: readTrain(service.scheduleMetadata, "service.scheduleMetadata"),
    origin: readPairs(service, "origin", "service.origin"),
    destination: readPairs(service, "destination", "service.destination"),
    calls: locations.map((one, i) => {
      if (!isObject(one)) wrong(`service.locations[${i}]`);
      return readCall(one, one.location, `service.locations[${i}]`);
    }),
    reasons: readReasons(service, "service.reasons"),
    system: readSystem(body),
  };
}

export function readLineUp(body: unknown): RttLineUp {
  if (body === null || body === undefined || body === "") return { place: null, from: null, to: null, services: [] };
  if (!isObject(body)) wrong("the reply");
  const query = objectAt(body, "query", "query");
  const placeValue = query === null ? null : query.location;
  const place = placeValue === undefined || placeValue === null ? null : readPlace(placeValue, "query.location");
  const services: RttLineUpService[] = listAt(body, "services", "services", mostLineUp).map((one, i) => {
    if (!isObject(one)) wrong(`services[${i}]`);
    return {
      train: readTrain(one.scheduleMetadata, `services[${i}].scheduleMetadata`),
      here: readCall(one, placeValue ?? { description: "here" }, `services[${i}]`),
      origin: readPairs(one, "origin", `services[${i}].origin`),
      destination: readPairs(one, "destination", `services[${i}].destination`),
    };
  });
  return { place, from: query === null ? null : stampAt(query, "timeFrom", "query.timeFrom"), to: query === null ? null : stampAt(query, "timeTo", "query.timeTo"), services };
}

export function readStops(body: unknown): RttStop[] {
  if (!isObject(body)) wrong("the reply");
  const seen = new Set<string>();
  return listAt(body, "stops", "stops", mostStops).flatMap((one, i) => {
    if (!isObject(one)) wrong(`stops[${i}]`);
    const namespace = textAt(one, "namespace", `stops[${i}].namespace`);
    const code = crsOf(textAt(one, "shortCode", `stops[${i}].shortCode`));
    const name = cleanText(textAt(one, "description", `stops[${i}].description`), mostPlaceName);
    if ((namespace !== null && namespace !== "gb-nr") || code === null || name === null || seen.has(code)) return [];
    seen.add(code);
    return [{ name, code }];
  });
}

export function readAccess(body: unknown, now: number): RttAccess {
  if (!isObject(body)) wrong("the reply");
  const token = textAt(body, "token", "token");
  if (token === null || !/^[A-Za-z0-9._~+/=-]{16,4096}$/.test(token)) wrong("token");
  const validUntil = stampAt(body, "validUntil", "validUntil");
  if (validUntil === null || validUntil <= now) wrong("validUntil");
  return { token, validUntil };
}
