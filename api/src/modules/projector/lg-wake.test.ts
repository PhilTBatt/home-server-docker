import assert from "node:assert/strict";
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { test } from "node:test";
import { sendWake, wakePacket, wakePort, wakeTv } from "./lg-wake.js";

const mac = "02:00:00:00:00:01";

test("a wake-up call is six bytes of ff and the card's address sixteen times", () => {
  const packet = wakePacket(mac);
  assert.equal(packet.length, 102);
  assert.equal(packet.toString("hex"), "ff".repeat(6) + "020000000001".repeat(16));
});

test("it goes three times for each card, to the TV's own address and nowhere else", async () => {
  const sent: Array<[string, number, string]> = [];
  assert.equal(await wakeTv([mac, "02:00:00:00:00:02"], "192.168.1.31", async (packet, port, host) => (sent.push([packet.subarray(6, 12).toString("hex"), port, host]), true), 1), true);
  assert.equal(sent.length, 6);
  assert.deepEqual(new Set(sent.map(([, port, host]) => `${port} ${host}`)), new Set([`${wakePort} 192.168.1.31`]));
  assert.deepEqual(sent.slice(0, 2).map(([card]) => card), ["020000000001", "020000000002"]);
});

test("no card, a made-up one, or an address outside the house sends nothing, and a network that won't take it is a no", async () => {
  let sent = 0;
  const send = async () => (sent++, true);
  assert.deepEqual([await wakeTv([], "192.168.1.31", send, 1), await wakeTv(["ff:ff:ff:ff:ff:ff"], "192.168.1.31", send, 1), await wakeTv([mac], "255.255.255.255", send, 1), await wakeTv([mac], "8.8.8.8", send, 1)], [false, false, false, false]);
  assert.equal(sent, 0);
  assert.equal(await wakeTv([mac], "192.168.1.31", async () => false, 1), false);
});

test("the real sender puts the packet on the network as it was made", async () => {
  const card = createSocket("udp4");
  card.bind(0, "127.0.0.1");
  await once(card, "listening");
  const heard = once(card, "message");
  assert.equal(await sendWake(wakePacket(mac), card.address().port, "127.0.0.1"), true);
  assert.deepEqual((await heard)[0], wakePacket(mac));
  card.close();
});
