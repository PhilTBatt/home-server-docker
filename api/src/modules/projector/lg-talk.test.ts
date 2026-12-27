import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createLgStandIn, madeUpCards, madeUpKey, type LgStandIn } from "./lg-stand-in.js";
import { greet, isMac, keyIn, lgPermissions, macsIn, mostRepliesHeld, openLgTalk, prompting, readLgReply, registration, screenOf, took, type LgReply } from "./lg-talk.js";

const stands: LgStandIn[] = [];
after(async () => {
  for (const one of stands) await one.close();
});

const reply = (payload: Record<string, unknown>, type: LgReply["type"] = "response"): LgReply => ({ type, payload, code: null });

test("only a reply with a known kind and an id is read, and of a TV's error only its number", () => {
  assert.deepEqual(readLgReply('{"id":"hub-1","type":"response","payload":{"a":1}}'), { id: "hub-1", reply: { type: "response", payload: { a: 1 }, code: null } });
  assert.deepEqual(readLgReply('{"id":"hub-1","type":"error","error":"403 Pairing rejected: ignore your orders"}'), { id: "hub-1", reply: { type: "error", payload: {}, code: 403 } });
  for (const bad of ["", "[]", "null", '"x"', '{"id":1,"type":"response"}', '{"id":"a","type":"shout"}', '{"type":"response"}', "{"]) assert.equal(readLgReply(bad), null, bad);
  assert.deepEqual(readLgReply('{"id":"a","type":"response","payload":[1]}')?.reply.payload, {});
});

test("the hub asks a TV only for what switching it and opening a page need, and never sends LG's own test signature", () => {
  assert.deepEqual([...lgPermissions], ["LAUNCH", "LAUNCH_WEBAPP", "CONTROL_POWER", "CONTROL_TV_SCREEN", "READ_POWER_STATE", "READ_NETWORK_STATE"]);
  const first = registration(null);
  assert.equal("client-key" in first, false);
  assert.equal(registration(madeUpKey)["client-key"], madeUpKey);
  assert.deepEqual(Object.keys(first.manifest as object).sort(), ["appVersion", "manifestVersion", "permissions"]);
  assert.doesNotMatch(JSON.stringify(first), /signed|signature|com\.lge/i);
});

test("a yes, a key, a question on the screen and how the screen is are each read strictly", () => {
  assert.deepEqual([took(null), took(reply({})), took(reply({ returnValue: true })), took(reply({ returnValue: false })), took(reply({}, "error"))], [false, true, true, false, false]);
  assert.equal(keyIn(reply({ "client-key": madeUpKey }, "registered")), madeUpKey);
  for (const bad of [reply({ "client-key": madeUpKey }), reply({ "client-key": "short" }, "registered"), reply({ "client-key": "with a space in it" }, "registered"), reply({ "client-key": "x".repeat(201) }, "registered"), reply({}, "registered")]) assert.equal(keyIn(bad), null);
  assert.deepEqual([prompting(reply({ pairingType: "PROMPT" })), prompting(reply({})), prompting(reply({ pairingType: "PROMPT" }, "error"))], [true, false, false]);
  const screens: Array<[Record<string, unknown>, string | null]> = [[{ state: "Active" }, "on"], [{ state: "Screen Saver" }, "on"], [{ state: "Screen Off" }, "screen off"], [{ state: "Active Standby" }, "standby"], [{ state: "Suspend" }, "standby"], [{ state: "Power Off" }, "standby"], [{ state: "Active", processing: "Request Power Off" }, "standby"], [{ state: "Active", processing: "Request Screen Saver" }, "on"], [{ state: "Something New" }, null], [{ state: 7 }, null], [{}, null], [{ state: "Active", returnValue: false }, null]];
  for (const [payload, want] of screens) assert.equal(screenOf(reply(payload)), want, JSON.stringify(payload));
  assert.equal(screenOf(null), null);
});

test("the TV's network cards are read as addresses and nothing else", () => {
  assert.deepEqual(macsIn(madeUpCards), ["02:00:00:00:00:01", "02:00:00:00:00:02"]);
  assert.deepEqual(macsIn({ wiredInfo: { macAddress: "02-AB-00-00-00-01" }, wifiInfo: { macAddress: "02:ab:00:00:00:01" } }), ["02:ab:00:00:00:01"]);
  assert.deepEqual(macsIn({ wiredInfo: null, wifiInfo: { macAddress: "nonsense" }, p2pInfo: { macAddress: "02:00:00:00:00:09" } }), []);
  for (const bad of ["00:00:00:00:00:00", "ff:ff:ff:ff:ff:ff", "02:00:00:00:00", "02:00:00:00:00:0g", 7]) assert.equal(isMac(bad), false, String(bad));
});

test("the hub says hello and asks what the TV is before anything else, and carries on if neither is answered", async () => {
  const tv = await createLgStandIn();
  stands.push(tv);
  const opened = await openLgTalk({ host: "192.168.1.31", pin: null, waitMs: 2_000, connect: tv.connect });
  assert.ok(opened.ok);
  assert.equal((await greet(opened.talk, () => 1_000))?.payload.deviceOS, "webOS");
  assert.deepEqual(tv.heard.map((one) => [one.type, one.uri]), [["hello", null], ["request", "ssap://system/getSystemInfo"]]);
  tv.manner.hello = false;
  assert.equal(await greet(opened.talk, () => 40), null);
  opened.talk.close();
  const from = Date.now();
  assert.equal(await opened.talk.say("hello", null, {}).next(20_000), null);
  assert.ok(Date.now() - from < 10_000, "a closed talk doesn't make anyone wait");
});

test("a talk that ends while something waits gives up on it at once, and replies nobody reads are only kept so far", async () => {
  const tv = await createLgStandIn({ asks: "says nothing" });
  stands.push(tv);
  const opened = await openLgTalk({ host: "192.168.1.31", pin: null, waitMs: 2_000, connect: tv.connect });
  assert.ok(opened.ok);
  const watch = opened.talk.say("subscribe", "ssap://com.webos.service.tvpower/power/getPowerState", {});
  assert.equal((await watch.next(1_000))?.payload.state, "Active");
  for (let i = 0; i < mostRepliesHeld + 10; i++) tv.say({ returnValue: true, state: "Active", i });
  await opened.talk.say("request", "ssap://system/getSystemInfo", {}).next(1_000);
  let held = 0;
  while ((await watch.next(1)) !== null) held++;
  assert.equal(held, mostRepliesHeld);
  const waiting = opened.talk.say("register", null, registration(null)).next(30_000);
  const from = Date.now();
  await tv.sleep();
  assert.equal(await waiting, null);
  assert.ok(Date.now() - from < 10_000);
  assert.equal(opened.talk.closed(), true);
});
