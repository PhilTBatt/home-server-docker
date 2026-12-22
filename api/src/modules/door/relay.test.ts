import assert from "node:assert/strict";
import { test } from "node:test";
import { homeNetOf, cameFromHome } from "./home.js";
import { createHoldRelay, digestParts } from "./relay.js";
import { createDoorwaySensor } from "./sensor.js";
import { readDoor } from "./settings.js";
import { pretendDoor, pretendOpenerHost, pretendSensorHost } from "./stand-in.js";
import { readKept } from "./store.js";
import { createAwayYes, yesLastsMs } from "./yes.js";
import { privateIPv4 } from "../../config.js";
import { fixtureFor } from "../lab/fixtures.js";

function world(password?: string) {
  let at = Date.parse("2026-12-22T10:00:00.000Z");
  const now = () => new Date(at);
  const door = pretendDoor({ now, travelMs: 4000, password });
  return { door, now, wait: (ms: number) => void (at += ms) };
}

test("the relay's resting contact holds the opener: off to open and to stop, on with a timer to close, and its state reads the other way round", async () => {
  const w = world();
  const relay = createHoldRelay({ host: pretendOpenerHost, fetcher: w.door.fetcher });
  assert.deepEqual(await relay.state(), { holding: true });
  assert.equal(await relay.close(1000), "ok");
  assert.equal(await relay.close(1000), "ok");
  assert.deepEqual([await relay.state(), w.door.held()], [{ holding: false }, false]);
  w.wait(1000);
  assert.equal(w.door.held(), true);
  assert.equal(await relay.close(1000), "reopened");
  assert.equal(await relay.stop(), true);
  assert.equal(await relay.close(1400), "ok");
  assert.equal(await relay.close(null), "ok");
  w.wait(60_000);
  assert.deepEqual([w.door.held(), w.door.position()], [false, 0]);
  assert.equal(await relay.open(), true);
  assert.deepEqual(w.door.asked.map((one) => one.slice(pretendOpenerHost.length)), ["/rpc/Switch.GetStatus?id=0", "/rpc/Switch.Set?id=0&on=true&toggle_after=1", "/rpc/Switch.Set?id=0&on=true&toggle_after=1", "/rpc/Switch.GetStatus?id=0", "/rpc/Switch.Set?id=0&on=true&toggle_after=1", "/rpc/Switch.Set?id=0&on=false", "/rpc/Switch.Set?id=0&on=true&toggle_after=1", "/rpc/Switch.Set?id=0&on=true", "/rpc/Switch.Set?id=0&on=false"]);
});

test("a relay box that loses its power has its resting contact holding the door, comes back off, and its next lease says it was taken away", async () => {
  const w = world();
  const relay = createHoldRelay({ host: pretendOpenerHost, fetcher: w.door.fetcher });
  assert.equal(w.door.held(), true, "a relay box fresh out of the packet is off, which holds");
  for (const leaseMs of [1000, null]) {
    await relay.open();
    assert.equal(await relay.close(leaseMs), "ok");
    assert.equal(w.door.held(), false);
    w.door.relayPower(false);
    assert.deepEqual([w.door.held(), await relay.state(), await relay.close(1000)], [true, null, "silent"]);
    w.wait(60_000);
    w.door.relayPower(true);
    assert.deepEqual([w.door.held(), await relay.state(), w.door.position()], [true, { holding: true }, 1]);
    assert.equal(await relay.close(1000), "reopened");
    w.wait(1000);
    assert.equal(w.door.held(), true);
  }
});

test("a relay that is gone, hangs, redirects, answers with something else or is too long counts as silent, never as done", async () => {
  const w = world();
  const relay = createHoldRelay({ host: pretendOpenerHost, fetcher: w.door.fetcher, timeoutMs: 60 });
  w.door.openerGone(true);
  assert.deepEqual([await relay.open(), await relay.stop(), await relay.close(1000), await relay.state()], [false, false, "silent", null]);
  w.door.openerGone(false);
  w.door.openerHangs(true);
  const began = Date.now();
  assert.deepEqual([await relay.close(1000), await relay.open()], ["silent", false]);
  assert.ok(Date.now() - began < 2000);
  for (const body of ["{}", "[]", '{"was_on":"false"}', '{"was_on":1}', "not json", `{"was_on":false,"x":"${"a".repeat(5000)}"}`]) {
    const odd = createHoldRelay({ host: pretendOpenerHost, fetcher: async () => new Response(body, { status: 200 }) });
    assert.deepEqual([await odd.open(), await odd.close(null)], [false, "silent"], body.slice(0, 30));
  }
  const refused = createHoldRelay({ host: pretendOpenerHost, fetcher: async () => new Response('{"was_on":false}', { status: 500 }) });
  assert.equal(await refused.open(), false);
  let seen: RequestInit | undefined;
  const looked = createHoldRelay({ host: pretendOpenerHost, fetcher: async (_input, init) => ((seen = init), new Response('{"was_on":false}')) });
  await looked.open();
  assert.equal(seen?.redirect, "error");
});

test("a relay with a password is answered with SHA-256 digest auth, and the password itself is never sent", async () => {
  const w = world("made-up-password-1");
  const sent: string[] = [];
  const fetcher: typeof fetch = (input, init) => {
    sent.push(new Headers(init?.headers).get("authorization") ?? "");
    return w.door.fetcher(input, init);
  };
  const relay = createHoldRelay({ host: pretendOpenerHost, password: "made-up-password-1", fetcher });
  assert.equal(await relay.close(1000), "ok");
  assert.equal(w.door.held(), false);
  assert.equal(sent.length, 2);
  assert.match(sent[1], /^Digest username="admin", realm="shelly1g4-000000000000", nonce="n1", uri="\/rpc\/Switch\.Set\?id=0&on=true&toggle_after=1", algorithm=SHA-256, qop=auth, nc=00000001, cnonce="[0-9a-f]{16}", response="[0-9a-f]{64}"$/);
  assert.ok(!sent.join(" ").includes("made-up-password-1"));
  const wrong = createHoldRelay({ host: pretendOpenerHost, password: "another-password-2", fetcher: w.door.fetcher });
  assert.deepEqual([await wrong.open(), w.door.held()], [false, false]);
  const none = createHoldRelay({ host: pretendOpenerHost, fetcher: w.door.fetcher });
  assert.equal(await none.open(), false);
  assert.equal(digestParts('Digest qop="auth", realm="x", nonce="n", algorithm=MD5'), null);
  assert.equal(digestParts('Basic realm="x"'), null);
  assert.equal(digestParts(null), null);
});

test("the doorway sensor says clear only for a plain true, read just now; anything else is unknown", async () => {
  const w = world();
  const sensor = createDoorwaySensor({ host: pretendSensorHost, now: w.now, fetcher: w.door.fetcher, timeoutMs: 60 });
  assert.deepEqual(await sensor.clear(), { clear: true, shut: false, at: w.now() });
  w.door.dog(true);
  assert.deepEqual(await sensor.clear(), { clear: false, shut: false, at: w.now() });
  w.door.sensorGone(true);
  assert.equal(await sensor.clear(), "unknown");
  for (const reply of [new Response('{"clear":"yes","shut":false}'), new Response('{"clear":true}'), new Response('{"clear":true,"shut":0}'), new Response('{"clear":true,"shut":false}', { status: 503 }), new Response("clear"), new Response(`{"clear":true,"shut":false,"x":"${"a".repeat(2000)}"}`)]) {
    assert.equal(await createDoorwaySensor({ host: pretendSensorHost, now: w.now, fetcher: async () => reply }).clear(), "unknown");
  }
  const relay = createHoldRelay({ host: pretendOpenerHost, fetcher: w.door.fetcher });
  w.door.sensorGone(false);
  w.door.dog(false);
  await relay.close(null);
  w.wait(4000);
  assert.deepEqual(await sensor.clear(), { clear: true, shut: true, at: w.now() });
  const hung = createDoorwaySensor({ host: pretendSensorHost, now: w.now, timeoutMs: 40, fetcher: (_input, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("late")))) });
  assert.equal(await hung.clear(), "unknown");
});

test("the pretend opener has an obstacle stop of its own: with something in the doorway it goes back to open whatever the relay says", async () => {
  const w = world();
  const relay = createHoldRelay({ host: pretendOpenerHost, fetcher: w.door.fetcher });
  await relay.close(null);
  w.wait(2000);
  assert.equal(w.door.position(), 0.5);
  w.door.dog(true);
  w.wait(1000);
  assert.deepEqual([w.door.position(), w.door.ownStops() > 0, w.door.held()], [0.75, true, false]);
});

test("DOOR's settings: both addresses are needed, private and different, the password and the travel time are checked, and nothing is read while it's off", () => {
  assert.deepEqual(readDoor({ DOOR_OPENER: "8.8.8.8" }, false, privateIPv4), { settings: null, missing: [], notAllowed: [] });
  assert.deepEqual(readDoor({}, true, privateIPv4).missing, ["DOOR_OPENER", "DOOR_SENSOR"]);
  assert.deepEqual(readDoor({ DOOR_OPENER: "192.168.1.60", DOOR_SENSOR: "192.168.1.61" }, true, privateIPv4).settings, { opener: "192.168.1.60", sensor: "192.168.1.61", travelMs: 10_000 });
  assert.deepEqual(readDoor({ DOOR_OPENER: "10.0.0.60", DOOR_SENSOR: "10.0.0.61", DOOR_OPENER_PASSWORD: "made-up-password-1", DOOR_TRAVEL_SECONDS: "7" }, true, privateIPv4).settings, { opener: "10.0.0.60", sensor: "10.0.0.61", password: "made-up-password-1", travelMs: 7000 });
  for (const bad of ["8.8.8.8", "100.64.0.5", "192.168.1.0", "192.168.1.255", "http://192.168.1.60", "192.168.1.60:80", "door.home", "192.168.1.60/x"]) {
    const read = readDoor({ DOOR_OPENER: bad, DOOR_SENSOR: "192.168.1.61" }, true, privateIPv4);
    assert.deepEqual([read.settings, read.notAllowed.length, read.notAllowed[0].startsWith("DOOR_OPENER (")], [null, 1, true], bad);
    assert.ok(!read.notAllowed[0].includes(bad), "a refused value is never repeated");
    assert.equal(readDoor({ DOOR_OPENER: "192.168.1.60", DOOR_SENSOR: bad }, true, privateIPv4).notAllowed[0].startsWith("DOOR_SENSOR ("), true, bad);
  }
  assert.match(readDoor({ DOOR_OPENER: "192.168.1.60", DOOR_SENSOR: "192.168.1.60" }, true, privateIPv4).notAllowed[0], /^DOOR_SENSOR \(a different address/);
  for (const bad of ["short", "has a space in it", 'has"quote-in-it', "x".repeat(65)]) assert.match(readDoor({ DOOR_OPENER: "192.168.1.60", DOOR_SENSOR: "192.168.1.61", DOOR_OPENER_PASSWORD: bad }, true, privateIPv4).notAllowed[0], /^DOOR_OPENER_PASSWORD \(the relay's own password/, bad);
  for (const bad of ["2", "61", "ten", "7.5", "-7"]) assert.match(readDoor({ DOOR_OPENER: "192.168.1.60", DOOR_SENSOR: "192.168.1.61", DOOR_TRAVEL_SECONDS: bad }, true, privateIPv4).notAllowed[0], /^DOOR_TRAVEL_SECONDS \(/, bad);
});

test("home is the opener's own /24 as Caddy saw the phone; Tailscale, Docker's range, no header or a header a device wrote first all count as away", () => {
  assert.equal(homeNetOf("192.168.1.60"), "192.168.1.");
  assert.equal(homeNetOf("10.0.4.60"), "10.0.4.");
  assert.equal(homeNetOf("172.18.0.5"), null);
  const from = (value: string | undefined, net: string | null = "192.168.1.") => cameFromHome(value === undefined ? {} : { "x-forwarded-for": value }, net);
  assert.equal(from("192.168.1.23"), true);
  assert.equal(from("::ffff:192.168.1.23"), true);
  assert.equal(from("8.8.8.8, 192.168.1.23"), true);
  for (const away of ["100.101.102.103", "192.168.2.23", "192.168.10.23", "192.168.1.23, 100.101.102.103", "fd7a:115c:a1e0::1", "", "192.168.1.", "192.168.1.23.evil"]) assert.equal(from(away), false, away);
  assert.equal(from(undefined), false);
  assert.equal(from("192.168.1.23", null), false);
});

test("the away yes lasts two minutes, works once, and only for the login that asked", () => {
  const yes = createAwayYes();
  const at = new Date("2026-12-22T10:00:00.000Z");
  const later = (ms: number) => new Date(at.getTime() + ms);
  const first = yes.ask("login a", at);
  assert.match(first.challenge, /^[0-9a-f]{32}$/);
  assert.equal(first.until, later(yesLastsMs).toISOString());
  assert.equal(yes.take("login a", "0".repeat(32), later(1000)), false);
  assert.equal(yes.take("login a", first.challenge, later(1000)), true);
  assert.equal(yes.take("login a", first.challenge, later(2000)), false);
  const second = yes.ask("login a", at);
  assert.equal(yes.take("login b", second.challenge, later(1000)), false);
  assert.equal(yes.take("login a", second.challenge, later(1000)), false);
  const third = yes.ask("login a", at);
  assert.equal(yes.take("login a", third.challenge, later(yesLastsMs)), false);
  const fourth = yes.ask("login a", at);
  yes.ask("login a", at);
  assert.equal(yes.take("login a", fourth.challenge, later(1000)), false);
  assert.equal(yes.take("login a", "not hex", later(1000)), false);
});

test("the door's file is read strictly: anything odd is damaged, never a clean slate", () => {
  assert.deepEqual(readKept('{"v":1,"closing":true,"fault":null}'), { closing: true, fault: null });
  assert.deepEqual(readKept('{"v":1,"closing":false,"fault":{"why":"sensor","at":"2026-12-22T10:00:00.000Z"}}'), { closing: false, fault: { why: "sensor", at: "2026-12-22T10:00:00.000Z" } });
  for (const bad of ["", "{}", "[]", '{"v":2,"closing":false,"fault":null}', '{"v":1,"closing":"no","fault":null}', '{"v":1,"closing":false}', '{"v":1,"closing":false,"fault":{"why":"bored","at":"2026-12-22T10:00:00.000Z"}}', '{"v":1,"closing":false,"fault":{"why":"sensor","at":"soon"}}', `{"v":1,"closing":false,"fault":null,"x":"${"a".repeat(2000)}"}`]) assert.equal(readKept(bad), null, bad.slice(0, 40));
});

test("the lab's stand-in answers for the pretend relay and the pretend sensor at the addresses in the lab's settings, so the real adapters work there unchanged", async () => {
  const at = new Date("2026-12-22T10:00:05.000Z");
  const viaLab: typeof fetch = async (input) => {
    const url = new URL(String(input));
    const reply = fixtureFor(url.hostname)?.({ method: "GET", host: url.hostname, path: url.pathname, query: url.searchParams, body: "" }, at);
    return new Response(JSON.stringify(reply?.body ?? {}), { status: reply?.status ?? 404 });
  };
  assert.notEqual(fixtureFor(pretendOpenerHost), null);
  assert.notEqual(fixtureFor(pretendSensorHost), null);
  const relay = createHoldRelay({ host: pretendOpenerHost, fetcher: viaLab });
  assert.equal(await relay.open(), true);
  assert.deepEqual(await relay.state(), { holding: true });
  assert.deepEqual(await createDoorwaySensor({ host: pretendSensorHost, now: () => at, fetcher: viaLab }).clear(), { clear: true, shut: false, at });
});
