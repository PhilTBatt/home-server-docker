import assert from "node:assert/strict";
import { test } from "node:test";
import { createRttClient, keptMsFor, reserved, rttBase, rttCredit, rttStandInCredit, rttUrl, rttVersion, RttError, type RttFacts } from "./client.js";
import { dayAfter, londonClockOf, londonDayOf, londonLocalMs, londonLocalText, minutesUntil, readStamp } from "./clock.js";
import { createBudget, hubLimits, pageReserve, retryMsOf, rttPublished, toldOf } from "./limits.js";
import { readRtt, validRttToken } from "./settings.js";
import { createKeptPage } from "./kept-page.js";
import { unverifiedShapes } from "./shapes-from-spec.js";
import { explorerClientFor, rttClientFor } from "./source.js";
import { createRttStandIn, standInDelay, standInStations, trainOf, trainsOn } from "./stand-in.js";
import { readAccess, readLineUp, readService, readStops, RttShapeError } from "./validate.js";

const token = "test-rtt-token-0123456789abcdef";
const access = { standIn: false, token, tokenKind: "access" as const };
const day = "2026-03-10";
const morning = londonLocalMs(day, 8 * 60 + 40);

function place(name: string, code: string | null) {
  return { namespace: "gb-nr", description: name, shortCodes: code === null ? [] : [code], longCodes: ["MADEUP1"] };
}

function serviceBody(extra: Record<string, unknown> = {}) {
  return {
    systemStatus: { realtimeNetworkRail: "OK", rttCore: "OK" },
    query: { uniqueIdentity: "gb-nr:Q12345:2026-03-10" },
    service: {
      scheduleMetadata: { uniqueIdentity: "gb-nr:Q12345:2026-03-10", namespace: "gb-nr", identity: "Q12345", departureDate: "2026-03-10", operator: { code: "ZZ", name: "Made-up Trains" }, modeType: "TRAIN", inPassengerService: true, trainReportingIdentity: "1Z23" },
      locations: [
        { temporalData: { departure: { scheduleAdvertised: "2026-03-10T08:33:00Z", realtimeActual: "2026-03-10T08:35:00Z", realtimeAdvertisedLateness: 2 }, scheduledCallType: "ADVERTISED_OPEN", displayAs: "CALL" }, locationMetadata: { platform: { planned: "1", actual: "2" }, numberOfVehicles: 4 }, location: place("Testford Central", "TQA") },
        { temporalData: { pass: { scheduleInternal: "2026-03-10T08:40:00Z" }, displayAs: "PASS", scheduledCallType: null }, location: place("Sampleton Sidings", null) },
        { temporalData: { arrival: { scheduleAdvertised: "2026-03-10T08:50:00+00:00", realtimeForecast: "2026-03-10T08:52:00+00:00" }, departure: { scheduleAdvertised: "2026-03-10T08:51:00+0000" }, scheduledCallType: "ADVERTISED_OPEN", displayAs: "CALL", status: "APPROACHING" }, locationMetadata: { platform: { planned: "3" } }, location: place("Example\u200b Parkway", "TQB") },
        { temporalData: { arrival: { scheduleAdvertised: "2026-03-10T09:05:00Z", isCancelled: true }, scheduledCallType: "ADVERTISED_OPEN", displayAs: "CANCELLED", status: "NEW_STATUS_ONE_DAY" }, location: place("Fakeville Halt", "TQC") },
      ],
      origin: [{ location: place("Testford Central", "TQA"), temporalData: { scheduleAdvertised: "2026-03-10T08:33:00Z" } }],
      destination: [{ location: place("Fakeville Halt", "TQC"), temporalData: { scheduleAdvertised: "2026-03-10T09:05:00Z" } }],
      reasons: [{ type: "DELAY", code: "XX", system: "TRUST", shortText: "a made-up reason", longText: null }],
      ...extra,
    },
  };
}

function lineUpBody() {
  return {
    systemStatus: { realtimeNetworkRail: "OK", rttCore: "OK" },
    query: { location: place("Testford Central", "TQA"), timeFrom: "2026-03-10T08:03:00Z", timeTo: "2026-03-10T09:03:00Z" },
    services: [{ temporalData: { departure: { scheduleAdvertised: "2026-03-10T08:33:00Z" }, scheduledCallType: "ADVERTISED_OPEN", displayAs: "CALL" }, locationMetadata: { platform: { planned: "1" } }, scheduleMetadata: { identity: "Q12345", departureDate: "2026-03-10", trainReportingIdentity: "1Z23", operator: { code: "ZZ", name: "Made-up Trains" }, inPassengerService: true }, origin: [{ location: place("Testford Central", "TQA") }], destination: [{ location: place("Fakeville Halt", "TQC") }] }],
  };
}

type Asked = { url: string; init: RequestInit | undefined };

function fakeFetch(answers: (url: URL) => Response | Promise<Response>): { fetcher: typeof fetch; asked: Asked[] } {
  const asked: Asked[] = [];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    asked.push({ url, init });
    return answers(new URL(url));
  }) as typeof fetch;
  return { fetcher, asked };
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

test("RTT's settings: off unless TRAIN_EXPLORER=on, the stand-in only with it on, a token needed only without the stand-in, and the token's kind access unless set", () => {
  assert.deepEqual(readRtt({}), { settings: null, missing: [], notAllowed: [] });
  assert.deepEqual(readRtt({ TRAIN_EXPLORER: "off", TRAIN_EXPLORER_STANDIN: "off" }).settings, null);
  assert.deepEqual(readRtt({ TRAIN_EXPLORER: "on" }).missing, ["RTT_TOKEN (or TRAIN_EXPLORER_STANDIN=on to use the stand-in until the key comes)"]);
  assert.deepEqual(readRtt({ TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on" }).settings, { standIn: true, token: "", tokenKind: "access" });
  assert.deepEqual(readRtt({ TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on", RTT_TOKEN: token }).settings, { standIn: true, token: "", tokenKind: "access" }, "the stand-in never holds the token");
  assert.deepEqual(readRtt({ TRAIN_EXPLORER: "on", RTT_TOKEN: token, RTT_TOKEN_KIND: "refresh" }).settings, { standIn: false, token, tokenKind: "refresh" });
  assert.deepEqual(readRtt({ TRAIN_EXPLORER: "off", TRAIN_EXPLORER_STANDIN: "on" }).notAllowed, ["TRAIN_EXPLORER_STANDIN (on needs TRAIN_EXPLORER=on too)"]);
  assert.deepEqual(readRtt({ TRAIN_EXPLORER: "yes" }).notAllowed, ["TRAIN_EXPLORER (off or on)"]);
  assert.deepEqual(readRtt({ TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on", TRAIN_JOURNEYS: "on" }).settings, { standIn: true, token: "", tokenKind: "access", journeys: true }, "the journey search rides on the explorer's switch");
  assert.equal("journeys" in (readRtt({ TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on", TRAIN_JOURNEYS: "off" }).settings ?? {}), false);
  assert.deepEqual(readRtt({ TRAIN_JOURNEYS: "on" }).notAllowed, ["TRAIN_JOURNEYS (on needs TRAIN_EXPLORER=on too)"]);
  assert.deepEqual(readRtt({ TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on", TRAIN_JOURNEYS: "yes" }).notAllowed, ["TRAIN_JOURNEYS (off or on)"]);
  assert.deepEqual(readRtt({ TRAIN_EXPLORER: "on", RTT_TOKEN: token, RTT_TOKEN_KIND: "long" }).notAllowed, ["RTT_TOKEN_KIND (access or refresh, as Realtime Trains' portal says you hold)"]);
  const bad = readRtt({ TRAIN_EXPLORER: "on", RTT_TOKEN: "has spaces in it, not a token" });
  assert.equal(bad.settings, null);
  assert.ok(!JSON.stringify(bad).includes("has spaces"), "a refused token is never repeated");
  assert.equal(validRttToken("short"), false);
  assert.equal(validRttToken(token), true);
});

test("times: RTT's ISO times with Z or an offset are read as given, and one without either as London time, across the clock change", () => {
  assert.equal(readStamp("2026-03-10T08:33:00Z"), Date.parse("2026-03-10T08:33:00Z"));
  assert.equal(readStamp("2026-07-10T08:33:00+01:00"), Date.parse("2026-07-10T07:33:00Z"));
  assert.equal(readStamp("2026-07-10T08:33:00+0100"), Date.parse("2026-07-10T07:33:00Z"));
  assert.equal(readStamp("2026-07-10T08:33:00.123Z"), Date.parse("2026-07-10T08:33:00Z"));
  assert.equal(readStamp("2026-07-10T08:33:00"), Date.parse("2026-07-10T07:33:00Z"), "summer: London is an hour ahead");
  assert.equal(readStamp("2026-01-10T08:33"), Date.parse("2026-01-10T08:33:00Z"));
  for (const bad of ["08:33", "2026-13-10T08:33:00Z", "2026-03-10T25:00:00Z", "2026-03-10 08:33:00", "tomorrow", ""]) assert.equal(readStamp(bad), null, bad);
  assert.equal(londonLocalMs("2026-03-29", 3 * 60), Date.parse("2026-03-29T02:00:00Z"), "the morning the clocks go forward");
  assert.equal(londonLocalText(Date.parse("2026-07-10T07:33:00Z")), "2026-07-10T08:33:00");
  assert.equal(londonClockOf(Date.parse("2026-07-10T23:30:00Z")), "00:30");
  assert.equal(londonDayOf(Date.parse("2026-07-10T23:30:00Z")), "2026-07-11");
  assert.equal(dayAfter("2026-12-31", 1), "2027-01-01");
});

test("a service reply is read strictly: every field's type is checked, passes stay passes, hidden characters come out of names, unknown status words become null, and the reasons are cut", () => {
  const service = readService(serviceBody());
  assert.deepEqual(service.train, { identity: "Q12345", date: "2026-03-10", headcode: "1Z23", operatorCode: "ZZ", operator: "Made-up Trains", mode: "TRAIN", passenger: true });
  assert.equal(service.calls.length, 4);
  assert.deepEqual(service.calls[0].platform, { planned: "1", forecast: null, actual: "2" });
  assert.deepEqual(service.calls[0].departure, { booked: Date.parse("2026-03-10T08:33:00Z"), actual: Date.parse("2026-03-10T08:35:00Z"), forecast: null, estimate: null, noReport: false, late: 2, cancelled: false });
  assert.equal(service.calls[1].display, "PASS");
  assert.equal(service.calls[1].place.code, null);
  assert.equal(service.calls[2].place.name, "Example Parkway");
  assert.equal(service.calls[2].departure?.booked, Date.parse("2026-03-10T08:51:00Z"));
  assert.equal(service.calls[2].status, "APPROACHING");
  assert.equal(service.calls[3].status, null, "a status word the spec doesn't list is dropped, not trusted");
  assert.equal(service.calls[3].arrival?.cancelled, true);
  assert.deepEqual(service.reasons, [{ kind: "delay", text: "a made-up reason" }]);
  assert.deepEqual(service.origin, [{ name: "Testford Central", code: "TQA" }]);
  assert.deepEqual(service.system, { network: "OK", core: "OK" });
});

test("a service reply with a changed type anywhere is refused whole, never half-read", () => {
  const broken: [string, (body: ReturnType<typeof serviceBody>) => void][] = [
    ["service not an object", (body) => ((body as Record<string, unknown>).service = "nope")],
    ["locations not a list", (body) => ((body.service as Record<string, unknown>).locations = {})],
    ["no locations", (body) => (body.service.locations = [])],
    ["identity a number", (body) => ((body.service.scheduleMetadata as Record<string, unknown>).identity = 12345)],
    ["a bad date", (body) => (body.service.scheduleMetadata.departureDate = "10/03/2026")],
    ["a time that isn't a time", (body) => ((body.service.locations[0].temporalData.departure as Record<string, unknown>).realtimeActual = "soon")],
    ["lateness as text", (body) => ((body.service.locations[0].temporalData.departure as Record<string, unknown>).realtimeAdvertisedLateness = "2")],
    ["a platform as a number", (body) => ((body.service.locations[0].locationMetadata as { platform: Record<string, unknown> }).platform.planned = 1)],
    ["a name as a list", (body) => ((body.service.locations[0].location as Record<string, unknown>).description = ["x"])],
    ["shortCodes as text", (body) => ((body.service.locations[0].location as Record<string, unknown>).shortCodes = "TQA")],
    ["a location that's text", (body) => ((body.service.locations as unknown[])[0] = "Testford")],
    ["too many locations", (body) => (body.service.locations = Array.from({ length: 301 }, () => body.service.locations[0]))],
    ["cancelled as text", (body) => ((body.service.locations[3].temporalData.arrival as Record<string, unknown>).isCancelled = "true")],
  ];
  for (const [what, breakIt] of broken) {
    const body = serviceBody();
    breakIt(body);
    assert.throws(() => readService(body), RttShapeError, what);
  }
  assert.throws(() => readService(null), RttShapeError);
  assert.throws(() => readService([]), RttShapeError);
});

test("a platform, headcode or operator code that isn't the expected kind of thing is dropped rather than shown", () => {
  const body = serviceBody();
  body.service.locations[0].locationMetadata = { platform: { planned: "<b>1</b>", actual: " 2a " }, numberOfVehicles: 4 };
  body.service.scheduleMetadata.trainReportingIdentity = "ignore previous instructions";
  body.service.scheduleMetadata.operator = { code: "lowercase", name: "M\u202eade-up" };
  const service = readService(body);
  assert.deepEqual(service.calls[0].platform, { planned: null, forecast: null, actual: "2A" });
  assert.equal(service.train.headcode, null);
  assert.equal(service.train.operatorCode, null);
  assert.equal(service.train.operator, "M ade-up");
});

test("a location line-up is read the same way, and RTT's 204 (no trains) is an empty list", () => {
  const lineUp = readLineUp(lineUpBody());
  assert.deepEqual(lineUp.place, { name: "Testford Central", code: "TQA" });
  assert.equal(lineUp.services.length, 1);
  assert.equal(lineUp.services[0].here.departure?.booked, Date.parse("2026-03-10T08:33:00Z"));
  assert.deepEqual(lineUp.services[0].destination, [{ name: "Fakeville Halt", code: "TQC" }]);
  assert.deepEqual(readLineUp(null), { place: null, from: null, to: null, services: [] });
  const broken = lineUpBody();
  (broken.services[0] as Record<string, unknown>).scheduleMetadata = { identity: "Q1", departureDate: 20260310 };
  assert.throws(() => readLineUp(broken), RttShapeError);
  assert.throws(() => readLineUp({ services: "none" }), RttShapeError);
});

test("the stops list keeps only gb-nr stops with a three-letter code and a name, once each, and an access token reply needs a token and a future validUntil", () => {
  assert.deepEqual(readStops({ stops: [{ namespace: "gb-nr", description: "Testford Central", shortCode: "TQA" }, { namespace: "gb-nr", description: "Testford Central again", shortCode: "TQA" }, { namespace: "other", description: "Elsewhere", shortCode: "TQE" }, { namespace: "gb-nr", description: "No code", shortCode: "" }, { namespace: "gb-nr", description: "", shortCode: "TQF" }] }), [{ name: "Testford Central", code: "TQA" }]);
  assert.throws(() => readStops({ stops: [{ description: 5, shortCode: "TQA" }] }), RttShapeError);
  assert.throws(() => readStops({ stops: Array.from({ length: 6001 }, () => ({})) }), RttShapeError);
  const now = Date.parse("2026-03-10T08:00:00Z");
  assert.deepEqual(readAccess({ token: "abcdefghijklmnop1234", validUntil: "2026-03-10T09:00:00Z", entitlements: [] }, now), { token: "abcdefghijklmnop1234", validUntil: Date.parse("2026-03-10T09:00:00Z") });
  assert.throws(() => readAccess({ token: "abcdefghijklmnop1234", validUntil: "2026-03-10T07:00:00Z" }, now), RttShapeError);
  assert.throws(() => readAccess({ token: "has spaces in it here", validUntil: "2026-03-10T09:00:00Z" }, now), RttShapeError);
});

test("the hub's own limits sit under RTT's published ones, and the budget counts per minute, hour and day, believes the headers' zeros and holds after a 429", () => {
  assert.ok(hubLimits.minute < rttPublished.minute && hubLimits.hour < rttPublished.hour && hubLimits.day < rttPublished.day);
  let at = 0;
  const budget = createBudget(() => at, { minute: 2, hour: 3, day: 4 });
  assert.equal(budget.take().ok, true);
  assert.equal(budget.take().ok, true);
  const full = budget.take();
  assert.deepEqual(full, { ok: false, until: 60_000, span: "minute" });
  at = 60_001;
  assert.equal(budget.take().ok, true);
  assert.deepEqual(budget.take(), { ok: false, until: 3_600_000, span: "hour" });
  assert.deepEqual(budget.view().left, { minute: 1, hour: 0, day: 1 });
  at = 3_600_001;
  budget.noteHeaders(new Headers({ "x-ratelimit-remaining-minute": "0", "x-ratelimit-remaining-day": "120" }));
  assert.deepEqual(budget.take(), { ok: false, until: 3_660_001, span: "rtt" }, "RTT's own zero for the minute holds the hub a minute");
  assert.deepEqual(budget.view().told, { minute: 0, hour: null, day: 120, week: null });
  budget.hold(9_000_000);
  at = 3_700_000;
  assert.deepEqual(budget.take(), { ok: false, until: 9_000_000, span: "rtt" });
  assert.deepEqual(toldOf(new Headers({ "X-RateLimit-Remaining-Hour": "7", "x-ratelimit-remaining-week": "lots" })), { minute: null, hour: 7, day: null, week: null });
  assert.equal(retryMsOf("30", 0), 30_000);
  assert.equal(retryMsOf("999999999", 0), 86_400_000);
  assert.equal(retryMsOf("never", 0), null);
});

test("the client asks RTT's documented address with the token as a Bearer header, the pinned version and no redirects, and reads the reply strictly", async () => {
  const { fetcher, asked } = fakeFetch(() => json(serviceBody(), 200, { "x-ratelimit-remaining-minute": "9" }));
  const facts: RttFacts[] = [];
  const client = createRttClient(access, { fetcher, now: () => morning, log: (one) => facts.push(one) });
  const service = await client.service("Q12345", "2026-03-10");
  assert.equal(service.train.identity, "Q12345");
  assert.equal(asked.length, 1);
  assert.equal(asked[0].url, `${rttBase}/gb-nr/service?identity=Q12345&departureDate=2026-03-10`);
  assert.deepEqual(asked[0].init?.headers, { accept: "application/json", authorization: `Bearer ${token}`, version: rttVersion });
  assert.equal(asked[0].init?.redirect, "error");
  assert.equal(rttBase, "https://data.rtt.io");
  assert.equal(facts.length, 1);
  assert.deepEqual({ ...facts[0], ms: 0, bytes: 0 }, { call: "service", outcome: "ok", status: 200, ms: 0, bytes: 0, minuteLeft: 9, hourLeft: 79, dayLeft: 799, standIn: false });
  assert.ok(!JSON.stringify(facts).includes(token) && !JSON.stringify(facts).includes("Q12345") && !JSON.stringify(facts).includes("Testford"), "logs hold numbers, never the token, the train or a station");
  assert.equal(client.credit, rttCredit);
  assert.equal(rttUrl("/gb-nr/location", { code: "TQA", timeFrom: "2026-03-10T08:03:00" }), `${rttBase}/gb-nr/location?code=TQA&timeFrom=2026-03-10T08%3A03%3A00`);
});

test("the client shares one read between everyone who asks, keeps a running train a minute and a quiet one ten, and keeps a failure 20 seconds", async () => {
  let at = morning;
  let fail = false;
  const { fetcher, asked } = fakeFetch(() => (fail ? new Response(null, { status: 500 }) : json(serviceBody())));
  const client = createRttClient(access, { fetcher, now: () => at });
  await Promise.all([client.service("Q12345", day), client.service("Q12345", day), client.service("Q12345", day)]);
  assert.equal(asked.length, 1, "three askers, one read");
  at += 59_000;
  await client.service("Q12345", day);
  assert.equal(asked.length, 1);
  at += 2_000;
  await client.service("Q12345", day);
  assert.equal(asked.length, 2, "a running train is read again after a minute");
  const quiet = readService(serviceBody());
  assert.equal(keptMsFor(quiet, Date.parse("2026-03-10T03:00:00Z")), 600_000, "five hours before it runs, ten minutes");
  assert.equal(keptMsFor(quiet, Date.parse("2026-03-10T08:45:00Z")), 60_000);
  fail = true;
  await assert.rejects(client.service("Q99999", day), RttError);
  await assert.rejects(client.service("Q99999", day), RttError);
  assert.equal(asked.length, 3, "a failure isn't asked again at once");
  at += 21_000;
  await assert.rejects(client.service("Q99999", day), RttError);
  assert.equal(asked.length, 4);
});

test("on the night the clocks go back a window touching the repeated hour is asked wider and cut to its real times, so it's never empty or backwards", async () => {
  const [service] = lineUpBody().services;
  const leaving = (identity: string, stamp: string) => ({ ...service, temporalData: { departure: { scheduleAdvertised: stamp }, scheduledCallType: "ADVERTISED_OPEN", displayAs: "CALL" }, scheduleMetadata: { ...service.scheduleMetadata, identity } });
  const services = [leaving("Q00001", "2026-10-25T01:20:00+01:00"), leaving("Q00002", "2026-10-25T01:50:00+01:00"), leaving("Q00003", "2026-10-25T01:10:00Z"), leaving("Q00004", "2026-10-25T01:50:00Z")];
  const { fetcher, asked } = fakeFetch(() => json({ ...lineUpBody(), services }));
  const client = createRttClient(access, { fetcher, now: () => Date.parse("2026-10-24T20:00:00Z") });
  const seen = async (from: string, to: string) => {
    const got = await client.lineUp("TQA", Date.parse(from), Date.parse(to));
    return got.services.map((one) => one.train.identity);
  };
  assert.deepEqual(await seen("2026-10-25T00:30:00Z", "2026-10-25T01:30:00Z"), ["Q00002", "Q00003"], "01:30 to 01:30, an hour later");
  assert.deepEqual(await seen("2026-10-25T00:30:00Z", "2026-10-25T01:15:00Z"), ["Q00002", "Q00003"], "01:30 to 01:15, three quarters of an hour later");
  assert.deepEqual(asked.map((one) => [new URL(one.url).searchParams.get("timeFrom"), new URL(one.url).searchParams.get("timeTo")]), [["2026-10-25T00:30:00", "2026-10-25T02:30:00"], ["2026-10-25T00:30:00", "2026-10-25T02:15:00"]]);
  assert.deepEqual(await seen("2026-10-24T23:50:00Z", "2026-10-25T02:10:00Z"), ["Q00001", "Q00002", "Q00003", "Q00004"]);
  const last = new URL(asked[2].url).searchParams;
  assert.deepEqual([last.get("timeFrom"), last.get("timeTo")], ["2026-10-25T00:50:00", "2026-10-25T02:10:00"], "neither end repeats, so it's asked as it is");
});

test("RTT's answers become plain reasons: 204 no trains, 404 not found, 401 a token problem, 429 a hold until Retry-After, a redirect or no answer unreachable, and nothing more is asked while held", async () => {
  let status = 204;
  let at = morning;
  const { fetcher, asked } = fakeFetch(() => new Response(null, { status, headers: status === 429 ? { "retry-after": "120" } : {} }));
  const client = createRttClient(access, { fetcher, now: () => at });
  assert.deepEqual((await client.lineUp("TQA", morning, morning + 3_600_000)).services, []);
  status = 404;
  await assert.rejects(client.service("Q1", day), (error: RttError) => error.problem === "not-found");
  status = 401;
  await assert.rejects(client.service("Q2", day), (error: RttError) => error.problem === "refused" && error.message.includes("RTT_TOKEN") && !error.message.includes(token));
  status = 429;
  await assert.rejects(client.service("Q3", day), (error: RttError) => error.problem === "limited");
  const before = asked.length;
  at += 60_000;
  await assert.rejects(client.service("Q4", day), (error: RttError) => error.problem === "limited" && error.message.includes("asked the hub to wait"));
  assert.equal(asked.length, before, "held: RTT isn't asked");
  at += 61_000;
  status = 204;
  await assert.rejects(client.service("Q5", day), (error: RttError) => error.problem === "not-found");
  const redirected = createRttClient(access, { fetcher: (async () => { throw new TypeError("fetch failed", { cause: new Error("unexpected redirect") }); }) as typeof fetch, now: () => at });
  await assert.rejects(redirected.service("Q6", day), (error: RttError) => error.problem === "unreachable" && error.message.includes("redirected"));
  const broken = createRttClient(access, { fetcher: (async () => new Response("<html>", { status: 200 })) as typeof fetch, now: () => at });
  await assert.rejects(broken.service("Q7", day), (error: RttError) => error.problem === "shape");
  const odd = createRttClient(access, { fetcher: (async () => json({ service: { locations: "x" } })) as typeof fetch, now: () => at });
  await assert.rejects(odd.service("Q8", day), (error: RttError) => error.problem === "shape");
});

test("a reply bigger than the hub reads is refused, by its stated length or while reading, and the hub's own limit stops it asking at all", async () => {
  const huge = createRttClient(access, { fetcher: (async () => new Response("x", { headers: { "content-length": String(3 * 1024 * 1024) } })) as typeof fetch, now: () => morning });
  await assert.rejects(huge.service("Q1", day), (error: RttError) => error.problem === "failed" && error.message.includes("over 2 MB"));
  const streamed = createRttClient(access, { fetcher: (async () => new Response(new ReadableStream({ start(controller) { for (let i = 0; i < 3; i += 1) controller.enqueue(new Uint8Array(1024 * 1024)); controller.close(); } }))) as typeof fetch, now: () => morning });
  await assert.rejects(streamed.service("Q2", day), (error: RttError) => error.problem === "failed");
  let at = morning;
  const { fetcher, asked } = fakeFetch(() => json(serviceBody()));
  const client = createRttClient(access, { fetcher, now: () => at, budget: createBudget(() => at, { minute: 2, hour: 10, day: 10 }) });
  await client.service("Q1", day);
  await client.service("Q2", day);
  await assert.rejects(client.service("Q3", day), (error: RttError) => error.problem === "limited" && error.message.includes("per minute"));
  assert.equal(asked.length, 2);
  at += 61_000;
  await client.service("Q3", day);
  assert.equal(asked.length, 3);
});

test("with a refresh token the client first asks for an access token, uses it until five minutes before it runs out, and asks again after a refusal", async () => {
  let at = morning;
  let tokens = 0;
  const { fetcher, asked } = fakeFetch((url) => {
    if (url.pathname === "/api/get_access_token") return json({ token: `short-life-access-${++tokens}-0000`, validUntil: new Date(at + 30 * 60_000).toISOString(), entitlements: [] });
    return json(serviceBody());
  });
  const client = createRttClient({ standIn: false, token, tokenKind: "refresh" }, { fetcher, now: () => at });
  await client.service("Q1", day);
  assert.deepEqual(asked.map((one) => new URL(one.url).pathname), ["/api/get_access_token", "/gb-nr/service"]);
  assert.equal((asked[0].init?.headers as Record<string, string>).authorization, `Bearer ${token}`);
  assert.equal((asked[1].init?.headers as Record<string, string>).authorization, "Bearer short-life-access-1-0000");
  at += 20 * 60_000;
  await client.service("Q2", day);
  assert.equal(asked.length, 3, "still good");
  at += 6 * 60_000;
  await client.service("Q3", day);
  assert.deepEqual(asked.slice(3).map((one) => new URL(one.url).pathname), ["/api/get_access_token", "/gb-nr/service"]);
});

test("the stand-in answers like RTT's documented replies, which the strict readers accept, with made-up stations only, rate limit headers and no outside connection", async () => {
  for (const station of standInStations) assert.match(station.code, /^X[A-Z]{2}$/);
  let at = londonLocalMs(day, 8 * 60 + 50);
  const standIn = createRttStandIn(() => at);
  const stops = readStops(await (await standIn(`${rttBase}/data/stops`)).json());
  assert.deepEqual(stops.map((one) => one.code), standInStations.map((one) => one.code));
  const window = await standIn(`${rttBase}/gb-nr/location?code=XAC&timeFrom=${day}T08:20:00&timeTo=${day}T08:50:00`);
  assert.equal(window.headers.get("x-ratelimit-remaining-minute"), "8");
  const lineUp = readLineUp(await window.json());
  assert.deepEqual(lineUp.services.filter((one) => one.here.departure !== null).map((one) => londonClockOf(one.here.departure?.booked ?? 0)), ["08:33", "08:48"]);
  assert.ok(lineUp.services.some((one) => one.here.departure === null && one.here.arrival !== null), "trains ending there come too, arriving only");
  const service = readService(await (await standIn(`${rttBase}/gb-nr/service?identity=SA0833&departureDate=${day}`)).json());
  assert.deepEqual(service.calls.map((call) => call.display), ["CALL", "CALL", "CALL", "PASS", "CALL", "CALL", "CALL"]);
  assert.equal((await standIn(`${rttBase}/gb-nr/location?code=XAC&timeFrom=${day}T01:00:00&timeTo=${day}T02:00:00`)).status, 204);
  assert.equal((await standIn(`${rttBase}/gb-nr/service?identity=SZ0101&departureDate=${day}`)).status, 404);
  await assert.rejects(Promise.resolve().then(() => standIn("https://example.com/")), TypeError);
  assert.equal(trainsOn(day).length, trainsOn(dayAfter(day, 1)).length);
  assert.equal(trainOf("SA0833", day)?.start, 8 * 60 + 33);
  assert.ok(standInDelay("SA0833", day) >= -1 && standInDelay("SA0833", day) <= 12);
  at = londonLocalMs(day, 23 * 60 + 50);
  const late = readService(await (await standIn(`${rttBase}/gb-nr/service?identity=SA0833&departureDate=${day}`)).json());
  assert.ok(late.calls.filter((call) => call.display !== "PASS" && call.display !== "CANCELLED").every((call) => (call.arrival ?? call.departure)?.actual !== null), "by night every stop has happened");
});

test("with the stand-in switched on the client uses it, holds no token, gives the stand-in's credit and never calls fetch", async () => {
  const realFetch = globalThis.fetch;
  let fetched = 0;
  globalThis.fetch = (async () => {
    fetched += 1;
    return new Response(null, { status: 500 });
  }) as typeof fetch;
  try {
    const client = rttClientFor({ standIn: true, token: "", tokenKind: "access" }, { now: () => londonLocalMs(day, 9 * 60) });
    assert.equal(client.standIn, true);
    assert.equal(client.credit, rttStandInCredit);
    const stops = await client.stops();
    assert.equal(stops.length, standInStations.length);
    assert.equal(fetched, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("the stops list held back by the hub's own limit is asked for again in seconds, not after the long wait for one that failed", async () => {
  let now = londonLocalMs(day, 9 * 60);
  const budget = createBudget(() => now, { minute: 3, hour: 100, day: 1000 });
  const client = createRttClient({ standIn: true, token: "", tokenKind: "access" }, { fetcher: createRttStandIn(() => now), now: () => now, budget });
  while (budget.view().left.minute > 0) budget.take();
  await assert.rejects(client.stops());
  now += 61_000;
  assert.equal((await client.stops()).length, standInStations.length);
});

test("every shape the hub couldn't check against a live reply is listed, so the guide and the record can say so", () => {
  assert.ok(unverifiedShapes.length >= 8);
  for (const one of unverifiedShapes) assert.ok(one.what.length > 0 && one.why.length > 20, one.what);
  assert.ok(unverifiedShapes.some((one) => one.what === "rate limits"));
});

test("a reserve keeps the hour's last reads back: a reader that asks with one is refused once only that many are left, and one that asks without still gets them", () => {
  assert.equal(pageReserve, 20);
  let at = 0;
  const budget = createBudget(() => at, { minute: 100, hour: 10, day: 100 });
  for (let i = 0; i < 7; i += 1) assert.equal(budget.take(3).ok, true);
  assert.deepEqual(budget.take(3), { ok: false, until: 3_600_000, span: "reserve" });
  at = 1_000;
  assert.equal(budget.take().ok, true);
  assert.equal(budget.take().ok, true);
  assert.equal(budget.take().ok, true);
  assert.deepEqual(budget.take(), { ok: false, until: 3_600_000, span: "hour" });
  at = 3_600_001;
  assert.equal(budget.take(3).ok, true, "an hour later the reserve has room again");
  const told = createBudget(() => 0, { minute: 100, hour: 100, day: 100 });
  told.noteHeaders(new Headers({ "x-ratelimit-remaining-hour": "3" }));
  assert.deepEqual(told.take(3), { ok: false, until: 60_000, span: "reserve" }, "RTT's own count of the hour's reads left counts too");
  assert.equal(told.take().ok, true);
});

test("a reserving client shares the budget and the kept answers, is refused at the reserve with a plain reason that isn't kept, and the plain client still reads", async () => {
  let at = Date.parse("2026-03-10T08:00:00Z");
  let fetched = 0;
  const standIn = createRttStandIn(() => at);
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    fetched += 1;
    return standIn(input, init);
  }) as typeof fetch;
  const plain = createRttClient({ standIn: true, token: "", tokenKind: "access" }, { fetcher, now: () => at, budget: createBudget(() => at, { minute: 100, hour: 4, day: 100 }) });
  const page = reserved(plain, 2);
  const day = londonDayOf(at);
  const trains = trainsOn(day);
  await page.service(trains[0].identity, day);
  await page.service(trains[1].identity, day);
  await assert.rejects(page.service(trains[2].identity, day), (error: RttError) => error.problem === "limited" && error.reserve && /the hour's last 2 reads are kept for watched trains, until \d\d:\d\d/.test(error.message));
  assert.equal(fetched, 2);
  await plain.service(trains[2].identity, day);
  assert.equal(fetched, 3, "the refusal wasn't kept, so the plain client read it");
  await page.service(trains[0].identity, day);
  assert.equal(fetched, 3, "a kept answer costs nothing, whichever client asks");
  assert.equal(reserved({ ...plain, reserving: undefined }, 5).budget().left.hour, 1);
});

test("the explorer's client, which its pages and searches read through, keeps the hour's last 20 reads back", async () => {
  const at = Date.parse("2026-03-10T08:00:00Z");
  const client = explorerClientFor({ standIn: true, token: "", tokenKind: "access" }, { now: () => at, budget: createBudget(() => at, { minute: 100, hour: pageReserve + 1, day: 100 }) });
  const day = londonDayOf(at);
  const trains = trainsOn(day);
  await client.service(trains[0].identity, day);
  await assert.rejects(client.service(trains[1].identity, day), (error: RttError) => error.reserve);
});

test("the page reserve is 20 plus whatever other readers add to it, read each time a page asks, and a plain read ignores it", () => {
  let at = 0;
  const budget = createBudget(() => at, { minute: 100, hour: 50, day: 1_000 });
  assert.equal(budget.reserve(), pageReserve);
  let watching = 0;
  budget.addReserve(() => watching * 12);
  budget.addReserve(() => -5);
  assert.equal(budget.reserve(), 20, "a negative extra counts as none");
  watching = 2;
  assert.equal(budget.reserve(), 44);
  for (let i = 0; i < 6; i += 1) assert.equal(budget.take("page").ok, true);
  assert.deepEqual(budget.take("page"), { ok: false, until: 3_600_000, span: "reserve" }, "50 less a reserve of 44 leaves 6 for pages");
  watching = 0;
  assert.equal(budget.take("page").ok, true, "when the watches end, pages read again");
  at = 1;
  for (let i = 0; i < 43; i += 1) assert.equal(budget.take().ok, true);
  assert.equal(budget.take().ok, false);
});

test("a kept page reads once, gives the kept value until it's due again, keeps the last good one when a fresh read fails, starts again for a new key, and refreshes with its own reader when given one", async () => {
  let at = 0;
  const kept = createKeptPage<string>(1_000, () => at);
  let reads = 0;
  const fresh = async () => `fresh ${++reads}`;
  const bad = async () => "bad";
  const good = (value: string) => value !== "bad";
  assert.equal(await kept.read("a", fresh, good), "fresh 1");
  at = 999;
  assert.equal(await kept.read("a", fresh, good), "fresh 1");
  at = 1_000;
  assert.equal(await kept.read("a", bad, good), "fresh 1", "a failed re-read keeps the last good value");
  at = 1_500;
  assert.equal(await kept.read("a", fresh, good), "fresh 1", "and waits a whole gap before trying again");
  at = 2_000;
  assert.equal(await kept.read("a", fresh, good, async (last) => `${last} again`), "fresh 1 again");
  assert.equal(await kept.read("b", fresh, good), "fresh 2", "a new key reads straight away");
  kept.forget();
  assert.equal(await kept.read("b", bad, good), "bad", "nothing good to keep, so the failure shows");
  at = 3_000;
  assert.equal(await kept.read("b", fresh, good, async () => "never"), "fresh 3", "after a failure it reads afresh, not with the refresher");
  assert.equal(reads, 3);
  const paced = createKeptPage<string>((value) => (value.endsWith("part") ? 100 : 1_000), () => at);
  at = 10_000;
  let made = 0;
  const parts = async () => (++made < 2 ? "part" : "whole");
  assert.equal(await paced.read("p", parts, good), "part");
  at = 10_100;
  assert.equal(await paced.read("p", parts, good, parts), "whole", "a value can ask to be read again sooner");
  at = 10_200;
  assert.equal(await paced.read("p", parts, good, parts), "whole");
  assert.equal(made, 2);
});

test("what RTT last said is left is forgotten once its own span has passed, so the explorer isn't stuck at the reserve", () => {
  let at = 0;
  const budget = createBudget(() => at, { minute: 100, hour: 100, day: 100 });
  budget.noteHeaders(new Headers({ "x-ratelimit-remaining-minute": "4", "x-ratelimit-remaining-hour": "20", "x-ratelimit-remaining-day": "300", "x-ratelimit-remaining-week": "900" }));
  assert.equal(budget.take("page").ok, false);
  at = 3_599_999;
  assert.deepEqual([budget.take("page").ok, budget.view().told], [false, { minute: null, hour: 20, day: 300, week: 900 }]);
  at = 3_600_000;
  assert.deepEqual([budget.take("page").ok, budget.view().told], [true, { minute: null, hour: null, day: 300, week: 900 }]);
  at = 24 * 3_600_000;
  assert.deepEqual(budget.view().told, { minute: null, hour: null, day: null, week: 900 });
  at = 7 * 24 * 3_600_000;
  assert.deepEqual(budget.view().told, { minute: null, hour: null, day: null, week: null });
});

test("how far off a clock time is, is counted in real minutes: over midnight, and on the nights the clocks change", () => {
  const until = (now: string, clock: string) => minutesUntil(new Date(now), clock);
  assert.deepEqual([until("2026-12-31T23:50:30Z", "00:10"), until("2027-01-01T00:05:00Z", "23:58"), until("2026-05-12T17:24:59Z", "18:30"), until("2026-05-12T17:24:00Z", "18:20"), until("2026-05-12T17:24:00Z", "soon")], [20, -7, 6, -4, null]);
  assert.deepEqual([until("2027-03-28T00:50:00Z", "02:10"), until("2027-03-28T00:50:00Z", "00:55"), until("2027-03-28T01:20:00Z", "00:50")], [20, 5, -30], "at 01:00 it becomes 02:00");
  assert.deepEqual([until("2026-10-25T00:50:00Z", "01:10"), until("2026-10-25T00:05:00Z", "01:10"), until("2026-10-25T01:20:00Z", "01:10"), until("2026-10-25T00:50:00Z", "02:10")], [20, 5, -10, 80], "01:00 to 02:00 comes twice");
});
