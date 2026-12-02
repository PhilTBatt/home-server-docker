import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { inWindow } from "../wall/city-window.js";
import { askedNm, createPlanes, mostPlanes, placeFrom, planeLabel, planesCredit, planesEveryMs, planesUrl, planesView, readsADay, retryMsOf, seenPlanes, sentCoordinate, windowPlanes, within, type PlanesRead, type PlanesView } from "./feed.js";
import { planesRoute } from "./routes.js";
import { readPlanes, readRadius, validPlanesKey, type PlanesSettings } from "./settings.js";

const home: PlanesSettings = { latitude: 10.04, longitude: 20.06, radiusKm: 20, key: "" };
const north = (km: number) => home.latitude + km / 111.195;
const plane = (more: Record<string, unknown> = {}) => ({ hex: "abc123", flight: "TEST12  ", t: "A320", category: "A3", lat: north(5), lon: home.longitude, alt_baro: 9000, alt_geom: 10000, gs: 300, track: 90, seen_pos: 2, ...more });

function feedOf(bodies: (() => Response)[]) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const next = bodies[Math.min(calls.length - 1, bodies.length - 1)];
    return next();
  }) as typeof fetch;
  return { calls, fetcher };
}

test("PLANES is off unless set to on; on, it takes home's place from the forecast's settings, a radius of 5 to 40 km (20 unless set) and an optional adsb.lol key", () => {
  assert.equal(readPlanes({}, null).settings, null);
  assert.equal(readPlanes({ PLANES: "off" }, null).settings, null);
  assert.deepEqual(readPlanes({ PLANES: "yes" }, null).notAllowed, ["PLANES (off or on)"]);
  assert.deepEqual(readPlanes({ PLANES: "on" }, null), { settings: null, missing: ["FORECAST_LATITUDE", "FORECAST_LONGITUDE"], notAllowed: [] });
  assert.deepEqual(readPlanes({ PLANES: "on", FORECAST_LATITUDE: "10.0449", FORECAST_LONGITUDE: "20.061" }, null).settings, { latitude: 10.04, longitude: 20.06, radiusKm: 20, key: "" }, "rounded like the forecast's");
  assert.deepEqual(readPlanes({ PLANES: "on" }, { latitude: 1.5, longitude: 2.5 }).settings, { latitude: 1.5, longitude: 2.5, radiusKm: 20, key: "" }, "the forecast's or the sky's place when it's already read");
  assert.deepEqual(readPlanes({ PLANES: "on", PLANES_RADIUS_KM: "35", PLANES_KEY: "made-up-key-123" }, { latitude: 1, longitude: 2 }).settings, { latitude: 1, longitude: 2, radiusKm: 35, key: "made-up-key-123" });
  for (const radius of ["4", "41", "20.5", "-5", "x", "020"]) assert.equal(readRadius(radius), null, radius);
  assert.deepEqual([readRadius("5"), readRadius("40")], [5, 40]);
  assert.match(readPlanes({ PLANES: "on", PLANES_RADIUS_KM: "41" }, { latitude: 1, longitude: 2 }).notAllowed[0], /^PLANES_RADIUS_KM \(/);
  for (const key of ["short", "has space in it", "x".repeat(201)]) assert.equal(validPlanesKey(key), false, key);
  assert.match(readPlanes({ PLANES: "on", PLANES_KEY: "has space in it" }, { latitude: 1, longitude: 2 }).notAllowed[0], /^PLANES_KEY \(/);
});

test("the feed is asked for a circle round home's place rounded to 1 decimal place (about 10 km), widened so the rounding never loses a plane in the radius", () => {
  assert.equal(planesUrl(home), "https://api.adsb.lol/v2/point/10.0/20.1/16");
  assert.deepEqual([sentCoordinate(-0.04), sentCoordinate(53.47), sentCoordinate(-2.26)], ["0.0", "53.5", "-2.3"]);
  assert.equal(askedNm(5), 8);
  assert.equal(askedNm(40), 26);
  const asked = askedNm(home.radiusKm) * 1.852;
  for (const [lat, lon] of [[53.449, -2.249], [0.049, 0.049], [-60.05, 179.95]]) {
    const sent = { latitude: Number(sentCoordinate(lat)), longitude: Number(sentCoordinate(lon)) };
    const corner = placeFrom(sent, lat, lon, 0).km;
    assert.ok(corner + home.radiusKm <= asked, `${lat},${lon}`);
  }
});

test("a plane's place is worked out from home: its distance, compass bearing and height above the horizon, the earth's curve taken off", () => {
  const above = placeFrom(home, north(10), home.longitude, 3048);
  assert.ok(Math.abs(above.km - 10) < 0.05);
  assert.ok(above.az < 0.5 || above.az > 359.5);
  assert.ok(Math.abs(above.alt - 16.95) < 0.2, String(above.alt));
  const east = placeFrom(home, home.latitude, home.longitude + 0.1, 1000);
  assert.ok(Math.abs(east.az - 90) < 0.5);
  const far = placeFrom(home, north(40), home.longitude, 0);
  assert.ok(far.alt < 0, "a plane on the ground 40 km away is under the horizon");
  assert.equal(placeFrom(home, home.latitude, home.longitude, 500).alt, 90);
});

test("planes are read strictly: on the ground, with no place or height, a position over a minute old or outside the radius are left out, the rest nearest first with odd words dropped", () => {
  const body = { ac: [
    plane({ lat: north(12), flight: "FAR1" }),
    plane({ flight: "<b>x</b>", t: "Boeing 737", category: "Z9" }),
    plane({ alt_baro: "ground", flight: "GND" }),
    plane({ lat: undefined, flight: "NOPOS" }),
    plane({ alt_geom: undefined, alt_baro: undefined, flight: "NOALT" }),
    plane({ seen_pos: 61, flight: "OLD" }),
    plane({ lat: north(21), flight: "OUT" }),
    plane({ alt_geom: undefined, alt_baro: 2000, lat: north(2), flight: "low9 ", gs: undefined, track: undefined }),
    "not a plane",
    null,
  ], total: 10, now: 0, msg: "No error" };
  const seen = seenPlanes(body, home);
  assert.deepEqual(seen.planes.map((one) => one.callsign), ["LOW9", null, "FAR1"]);
  assert.equal(seen.inRadius, 3);
  assert.deepEqual(seen.planes.map((one) => [one.type, one.kind, one.feet, one.mph, one.heading]), [["A320", "large", 2000, null, null], [null, null, 10000, 345, "east"], ["A320", "large", 10000, 345, "east"]]);
  for (const bad of [null, [], { ac: "x" }, {}]) assert.throws(() => seenPlanes(bad, home), { message: "adsb.lol's reply wasn't a list of planes" });
});

test("GET /planes's view rounds for privacy: whole kilometres and degrees, heights to 100 ft, up to 20 planes, with the credit", () => {
  const read: PlanesRead = { at: new Date("2026-12-01T20:00:00Z"), planes: seenPlanes({ ac: [plane({ lat: north(5.4), alt_geom: 10049 })] }, home).planes, inRadius: 1, left: 449 };
  assert.deepEqual(planesView(read, 20), { at: "2026-12-01T20:00:00.000Z", radiusKm: 20, count: 1, planes: [{ callsign: "TEST12", type: "A320", kind: "large", km: 5, direction: "north", az: 0, alt: 30, feet: 10000, mph: 345, heading: "east" }], left: 449, credit: planesCredit });
  const many: PlanesRead = { ...read, planes: Array.from({ length: 30 }, () => read.planes[0]), inRadius: 30 };
  assert.equal(planesView(many, 20).planes.length, mostPlanes);
  assert.equal(planesView(many, 20).count, 30);
});

test("the window gets the planes in its view, up to its most, each a place to a tenth of a degree and a short label", () => {
  const south = seenPlanes({ ac: [plane({ lat: home.latitude - 0.05, flight: "SOUTH1" }), plane({ lat: north(3), flight: "NORTH1" }), plane({ lat: home.latitude - 0.06, flight: "", t: "", alt_geom: 12345 })] }, home);
  const read: PlanesRead = { at: new Date(), planes: south.planes, inRadius: 3, left: 1 };
  const shown = windowPlanes(read, inWindow, 12);
  assert.deepEqual(shown.map((one) => one.label), ["SOUTH1 · 10,000 ft", "Plane · 12,300 ft"]);
  assert.ok(shown.every((one) => one.az === Math.round(one.az * 10) / 10 && one.label.length <= 24));
  assert.equal(windowPlanes(read, inWindow, 1).length, 1);
  assert.equal(planeLabel({ ...south.planes[0], callsign: null, type: "B738" }), "B738 · 10,000 ft");
});

test("the feed is asked at most once every 20 seconds, whoever asks and whether it answered or failed, and the key goes only in its header", async () => {
  let now = Date.parse("2026-12-01T20:00:00Z");
  const { calls, fetcher } = feedOf([() => Response.json({ ac: [plane()] }), () => new Response("no", { status: 500 }), () => Response.json({ ac: [] })]);
  const planes = createPlanes(home, fetcher, () => now);
  const [one, two] = await Promise.all([planes.read(), planes.view()]);
  assert.equal(calls.length, 1, "two at once share one call");
  assert.equal(one.planes.length, 1);
  assert.equal(two.left, readsADay - 1);
  assert.deepEqual(calls[0].init?.headers, { accept: "application/json" });
  assert.equal(calls[0].init?.redirect, "error");
  now += planesEveryMs - 1;
  await planes.read();
  assert.equal(calls.length, 1);
  now += 1;
  await assert.rejects(planes.read(), { message: "adsb.lol replied 500" });
  now += planesEveryMs - 1;
  await assert.rejects(planes.read(), { message: "adsb.lol replied 500" }, "a failure is kept too, so a failing feed isn't asked more often");
  assert.equal(calls.length, 2);
  now += 1;
  assert.deepEqual((await planes.read()).planes, []);
  const keyed = feedOf([() => Response.json({ ac: [] })]);
  await createPlanes({ ...home, key: "made-up-key-123" }, keyed.fetcher, () => now).read();
  assert.deepEqual(keyed.calls[0].init?.headers, { accept: "application/json", "x-api-key": "made-up-key-123" });
  assert.ok(!keyed.calls[0].url.includes("made-up-key"));
});

test("the hub keeps under adsb.lol's daily limit itself: 450 reads in any 24 hours, with or without a key (a month's key also allows only 500), then it says until when", async () => {
  let now = Date.parse("2026-12-01T12:00:00Z");
  const { calls, fetcher } = feedOf([() => Response.json({ ac: [] })]);
  const planes = createPlanes({ ...home, key: "made-up-key-123" }, fetcher, () => now);
  for (let i = 0; i < readsADay; i++) {
    await planes.read();
    now += planesEveryMs;
  }
  assert.equal(calls.length, readsADay);
  await assert.rejects(planes.read(), { message: "the hub's 450 reads a day from adsb.lol are used up until 12:00" });
  assert.equal(calls.length, readsADay);
  now = Date.parse("2026-12-02T12:00:00Z");
  await planes.read();
  assert.equal(calls.length, readsADay + 1, "the first read of yesterday has dropped out");
});

test("a 429 from adsb.lol stops the hub asking until its Retry-After, an hour without one, a day at most", async () => {
  let now = Date.parse("2026-12-01T12:00:00Z");
  const { calls, fetcher } = feedOf([() => new Response("slow down", { status: 429, headers: { "retry-after": "600" } }), () => Response.json({ ac: [] })]);
  const planes = createPlanes(home, fetcher, () => now);
  await assert.rejects(planes.read(), { message: "adsb.lol said the hub asked too often (429), so it asks again after 12:10" });
  now += 5 * 60_000;
  await assert.rejects(planes.read(), { message: "adsb.lol said the hub asked too often, so it asks again after 12:10" });
  assert.equal(calls.length, 1);
  now += 5 * 60_000;
  await planes.read();
  assert.equal(calls.length, 2);
  assert.deepEqual([retryMsOf(null, 0), retryMsOf("120", 0), retryMsOf("999999999", 0), retryMsOf("Tue, 01 Dec 2026 12:01:00 GMT", Date.parse("2026-12-01T12:00:00Z")), retryMsOf("soon", 0)], [null, 120_000, 86_400_000, 60_000, null]);
});

test("adsb.lol's failures are plain words, never its reply", async () => {
  const cases: [() => Response, string][] = [
    [() => new Response("secret words", { status: 401 }), "adsb.lol refused the read (401)"],
    [() => new Response("x", { status: 503 }), "adsb.lol replied 503"],
    [() => new Response("<html>secret words</html>", { status: 200 }), "adsb.lol's reply wasn't JSON"],
  ];
  for (const [answer, message] of cases) await assert.rejects(createPlanes(home, feedOf([answer]).fetcher).read(), { message });
  await assert.rejects(createPlanes({ ...home, key: "made-up-key-123" }, feedOf([() => new Response("", { status: 403 })]).fetcher).read(), { message: "adsb.lol refused the read (403), so check PLANES_KEY" });
  const unreachable = (async () => {
    throw new TypeError("fetch failed");
  }) as typeof fetch;
  await assert.rejects(createPlanes(home, unreachable).read(), { message: "adsb.lol couldn't be reached (no connection)" });
  const redirected = (async () => {
    throw new TypeError("fetch failed", { cause: new Error("unexpected redirect") });
  }) as typeof fetch;
  await assert.rejects(createPlanes(home, redirected).read(), { message: "adsb.lol's address redirected somewhere else, so the hub didn't follow it" });
});

test("the window waits at most 3 seconds for the planes and draws none rather than fail", async () => {
  assert.equal(await within(new Promise(() => {}), 10), null);
  assert.equal(await within(Promise.reject(new Error("x")), 10), null);
  assert.equal(await within(Promise.resolve(5), 10), 5);
});

test("with planes off, GET /planes is a 404 saying how to switch them on; on, the view, not kept by the browser; a failure is a 502 in plain words", async () => {
  const off = Fastify();
  off.register(planesRoute, { prefix: "/planes" });
  assert.deepEqual([(await off.inject({ method: "GET", url: "/planes" })).statusCode, (await off.inject({ method: "GET", url: "/planes" })).json()], [404, { error: "Planes are switched off: set PLANES to on in api/.env" }]);
  const shown: PlanesView = { at: "2026-12-01T20:00:00.000Z", radiusKm: 20, count: 0, planes: [], left: 449, credit: planesCredit };
  const on = Fastify();
  on.register(planesRoute, { prefix: "/planes", planes: async () => shown });
  const reply = await on.inject({ method: "GET", url: "/planes" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, shown, "no-store"]);
  const failing = Fastify();
  failing.register(planesRoute, { prefix: "/planes", planes: async () => {
    throw new Error("adsb.lol replied 503");
  } });
  const failed = await failing.inject({ method: "GET", url: "/planes" });
  assert.deepEqual([failed.statusCode, failed.json()], [502, { error: "Couldn't get the planes: adsb.lol replied 503" }]);
});
