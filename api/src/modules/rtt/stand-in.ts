import { dayAfter, londonDayOf, londonLocalMs, readStamp } from "./clock.js";
import { rttBase } from "./client.js";

export type StandInStation = { name: string; code: string };
export type StandInLine = { id: string; stops: { code: string; at: number; platform: string }[]; first: number; last: number; every: number; headcode: string };

export const standInStations: readonly StandInStation[] = [
  { name: "Alpha Central", code: "XAC" },
  { name: "Bravo Junction", code: "XBJ" },
  { name: "Charlie Parkway", code: "XCP" },
  { name: "Delta Road", code: "XDR" },
  { name: "Echo Bridge", code: "XEB" },
  { name: "Foxtrot", code: "XFX" },
  { name: "Golf Lane", code: "XGL" },
  { name: "Hotel Halt", code: "XHH" },
];
export const standInPassing = { name: "Kilo Sidings", longCode: "KILOSDG" };
export const standInOperator = { code: "ZZ", name: "Stand-in Railways" };

export const standInLines: readonly StandInLine[] = [
  { id: "A", headcode: "2A", first: 6 * 60 + 3, last: 22 * 60 + 48, every: 15, stops: [{ code: "XAC", at: 0, platform: "1" }, { code: "XBJ", at: 9, platform: "2" }, { code: "XCP", at: 17, platform: "1" }, { code: "", at: 20, platform: "" }, { code: "XDR", at: 24, platform: "1" }, { code: "XEB", at: 33, platform: "3" }, { code: "XHH", at: 41, platform: "1" }] },
  { id: "B", headcode: "2B", first: 6 * 60 + 10, last: 22 * 60 + 55, every: 15, stops: [{ code: "XHH", at: 0, platform: "2" }, { code: "XEB", at: 8, platform: "4" }, { code: "XDR", at: 17, platform: "2" }, { code: "", at: 21, platform: "" }, { code: "XCP", at: 24, platform: "2" }, { code: "XBJ", at: 32, platform: "1" }, { code: "XAC", at: 41, platform: "3" }] },
  { id: "C", headcode: "1C", first: 6 * 60 + 5, last: 22 * 60 + 35, every: 30, stops: [{ code: "XBJ", at: 0, platform: "5" }, { code: "XFX", at: 7, platform: "1" }, { code: "XGL", at: 13, platform: "1" }, { code: "XEB", at: 21, platform: "5" }] },
  { id: "D", headcode: "1D", first: 6 * 60 + 20, last: 22 * 60 + 50, every: 30, stops: [{ code: "XEB", at: 0, platform: "6" }, { code: "XGL", at: 8, platform: "2" }, { code: "XFX", at: 14, platform: "2" }, { code: "XBJ", at: 21, platform: "6" }] },
];

export const standInLimits = { minute: 10, hour: 100, day: 1_000 };

function hashOf(text: string): number {
  let hash = 2166136261;
  for (const character of text) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  return hash;
}

export function standInDelay(identity: string, date: string): number {
  const hash = hashOf(`${identity}|${date}`);
  return hash % 7 === 0 ? 12 : (hash % 9) - 1;
}

function stationOf(code: string): StandInStation | null {
  return standInStations.find((one) => one.code === code) ?? null;
}

function place(code: string) {
  const station = stationOf(code);
  return station === null ? { namespace: "gb-nr", description: standInPassing.name, shortCodes: [], longCodes: [standInPassing.longCode] } : { namespace: "gb-nr", description: station.name, shortCodes: [station.code], longCodes: [`${station.code}LONG`] };
}

function iso(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
}

export type StandInTrain = { identity: string; date: string; line: StandInLine; start: number };

export function trainsOn(date: string): StandInTrain[] {
  return standInLines.flatMap((line) => {
    const trains: StandInTrain[] = [];
    for (let minute = line.first; minute <= line.last; minute += line.every) trains.push({ identity: `S${line.id}${String(Math.floor(minute / 60)).padStart(2, "0")}${String(minute % 60).padStart(2, "0")}`, date, line, start: minute });
    return trains;
  });
}

export function trainOf(identity: string, date: string): StandInTrain | null {
  const match = /^S([A-D])(\d{2})(\d{2})$/.exec(identity);
  if (match === null) return null;
  return trainsOn(date).find((one) => one.identity === identity) ?? null;
}

function temporal(train: StandInTrain, index: number, now: number) {
  const stop = train.line.stops[index];
  const delay = standInDelay(train.identity, train.date);
  const hash = hashOf(`${train.identity}|${train.date}`);
  const passing = stop.code === "";
  const first = index === 0;
  const last = index === train.line.stops.length - 1;
  const cancelledHere = last && hash % 13 === 0;
  const arriveAt = londonLocalMs(train.date, train.start + stop.at);
  const departAt = arriveAt + (first || last ? 0 : 60_000);
  const startAt = londonLocalMs(train.date, train.start);
  const live = now >= startAt - 2 * 3_600_000;
  const times = (booked: number, kind: "arrival" | "departure" | "pass") => {
    const expected = booked + delay * 60_000;
    const happened = live && expected <= now && !cancelledHere;
    return {
      scheduleInternal: iso(booked),
      ...(kind === "pass" ? {} : { scheduleAdvertised: iso(booked) }),
      ...(happened ? { realtimeActual: iso(expected), realtimeAdvertisedLateness: delay } : live && !cancelledHere ? { realtimeForecast: iso(expected) } : {}),
      ...(cancelledHere ? { isCancelled: true, cancellationReasonCode: "ZZ" } : {}),
    };
  };
  const arrivedAt = arriveAt + delay * 60_000;
  const leftAt = departAt + delay * 60_000;
  const status = !live || passing || cancelledHere ? null : now >= arrivedAt && now < leftAt ? "AT_PLATFORM" : now >= arrivedAt - 120_000 && now < arrivedAt ? "APPROACHING" : null;
  return {
    ...(first || passing ? {} : { arrival: times(arriveAt, "arrival") }),
    ...(last || passing ? {} : { departure: times(departAt, "departure") }),
    ...(passing ? { pass: times(arriveAt, "pass") } : {}),
    scheduledCallType: passing ? null : "ADVERTISED_OPEN",
    realtimeCallType: passing ? null : cancelledHere ? null : "ADVERTISED_OPEN",
    displayAs: passing ? "PASS" : cancelledHere ? "CANCELLED" : "CALL",
    status,
    isInterpolated: false,
  };
}

function metadata(train: StandInTrain, index: number, now: number) {
  const stop = train.line.stops[index];
  if (stop.code === "") return { numberOfVehicles: 4 };
  const hash = hashOf(`${train.identity}|${train.date}`);
  const moved = hash % 11 === 0 && index === 1;
  const at = londonLocalMs(train.date, train.start + stop.at);
  const shown = now >= at - 10 * 60_000;
  const actual = moved ? String(Number(stop.platform) + 1) : stop.platform;
  return { platform: { planned: stop.platform, ...(shown ? { actual } : {}) }, numberOfVehicles: 4, isRequestStop: false };
}

function scheduleMetadata(train: StandInTrain) {
  const hash = hashOf(`${train.identity}|${train.date}`);
  return { uniqueIdentity: `gb-nr:${train.identity}:${train.date}`, namespace: "gb-nr", identity: train.identity, departureDate: train.date, operator: standInOperator, modeType: "TRAIN", inPassengerService: true, trainReportingIdentity: `${train.line.headcode}${String(hash % 100).padStart(2, "0")}` };
}

function ends(train: StandInTrain) {
  const stops = train.line.stops;
  const first = stops[0];
  const last = stops[stops.length - 1];
  return {
    origin: [{ location: place(first.code), temporalData: { scheduleAdvertised: iso(londonLocalMs(train.date, train.start)) } }],
    destination: [{ location: place(last.code), temporalData: { scheduleAdvertised: iso(londonLocalMs(train.date, train.start + last.at)) } }],
  };
}

export function standInService(train: StandInTrain, now: number) {
  const hash = hashOf(`${train.identity}|${train.date}`);
  const delay = standInDelay(train.identity, train.date);
  return {
    systemStatus: { realtimeNetworkRail: "OK", rttCore: "OK" },
    query: { uniqueIdentity: `gb-nr:${train.identity}:${train.date}` },
    service: {
      scheduleMetadata: scheduleMetadata(train),
      locations: train.line.stops.map((_stop, index) => ({ temporalData: temporal(train, index, now), locationMetadata: metadata(train, index, now), location: place(train.line.stops[index].code), associatedServices: [] })),
      ...ends(train),
      reasons: delay >= 5 ? [{ type: "DELAY", code: "ZZ", system: "TRUST", shortText: "a made-up delay", longText: null }] : hash % 13 === 0 ? [{ type: "CANCEL", code: "ZZ", system: "TRUST", shortText: "a made-up cancellation", longText: null }] : [],
    },
  };
}

export function standInLineUp(code: string, from: number, to: number, now: number) {
  const station = stationOf(code);
  if (station === null) return null;
  const day = londonDayOf(from);
  const services = [dayAfter(day, -1), day, dayAfter(day, 1)]
    .flatMap((date) => trainsOn(date))
    .flatMap((train) => {
      const index = train.line.stops.findIndex((stop) => stop.code === code);
      if (index < 0) return [];
      const at = londonLocalMs(train.date, train.start + train.line.stops[index].at) + (index === 0 || index === train.line.stops.length - 1 ? 0 : 60_000);
      if (at < from || at > to) return [];
      return [{ at, item: { temporalData: temporal(train, index, now), locationMetadata: metadata(train, index, now), scheduleMetadata: scheduleMetadata(train), ...ends(train) } }];
    })
    .sort((a, b) => a.at - b.at)
    .map((one) => one.item);
  if (services.length === 0) return null;
  return { systemStatus: { realtimeNetworkRail: "OK", rttCore: "OK" }, query: { location: place(code), timeFrom: iso(from), timeTo: iso(to) }, reasons: [], services };
}

export function createRttStandIn(now: () => number = Date.now): typeof fetch {
  const stamps: number[] = [];
  const answer = (status: number, body: unknown): Response => {
    const at = now();
    while (stamps.length > 0 && stamps[0] <= at - 86_400_000) stamps.shift();
    stamps.push(at);
    const used = (ms: number) => stamps.filter((stamp) => stamp > at - ms).length;
    const headers = new Headers({ "x-ratelimit-limit-minute": String(standInLimits.minute), "x-ratelimit-remaining-minute": String(Math.max(0, standInLimits.minute - used(60_000))), "x-ratelimit-limit-hour": String(standInLimits.hour), "x-ratelimit-remaining-hour": String(Math.max(0, standInLimits.hour - used(3_600_000))), "x-ratelimit-limit-day": String(standInLimits.day), "x-ratelimit-remaining-day": String(Math.max(0, standInLimits.day - used(86_400_000))) });
    if (body === null) return new Response(null, { status, headers });
    headers.set("content-type", "application/json");
    return new Response(JSON.stringify(body), { status, headers });
  };
  return (async (input: string | URL | Request) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (url.origin !== rttBase) throw new TypeError("the stand-in only answers Realtime Trains' address");
    const query = url.searchParams;
    const at = now();
    if (url.pathname === "/api/get_access_token") return answer(200, { token: "stand-in-access-token-0000", entitlements: [], validUntil: iso(at + 3_600_000) });
    if (url.pathname === "/data/stops") return answer(200, { stops: standInStations.map((one) => ({ namespace: "gb-nr", description: one.name, shortCode: one.code, uniqueIdentity: `gb-nr:${one.code}` })) });
    if (url.pathname === "/gb-nr/location") {
      const code = query.get("code") ?? "";
      const from = readStamp(query.get("timeFrom") ?? "") ?? at;
      const to = readStamp(query.get("timeTo") ?? "") ?? from + 3_600_000;
      if (to < from || to - from > 24 * 3_600_000) return answer(400, null);
      const body = standInLineUp(code, from, to, at);
      return body === null ? answer(204, null) : answer(200, body);
    }
    if (url.pathname === "/gb-nr/service") {
      const train = trainOf(query.get("identity") ?? "", query.get("departureDate") ?? "");
      return train === null ? answer(404, null) : answer(200, standInService(train, at));
    }
    return answer(404, null);
  }) as typeof fetch;
}
