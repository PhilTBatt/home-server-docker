import assert from "node:assert/strict";
import { test } from "node:test";
import { badLength, badPacket, connectPacket, createFramer, createMqttClient, disconnectPacket, encodePacket, lengthBytes, mqttMostPacket, noConnack, noPing, packetTypes, pingPacket, publishPacket, refusals, refusedOtherwise, stopped, subscribePacket, text, tooBig, wireClosed, type MqttClient, type Packet } from "./mqtt.js";

const code = "Zx81Qw7k";

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function filled(size: number, seed: number): Buffer {
  const next = seeded(seed);
  const bytes = Buffer.alloc(size);
  for (let at = 0; at < size; at++) bytes[at] = Math.floor(next() * 256);
  return bytes;
}

const connack = (returned = 0) => encodePacket(packetTypes.connack, 0, Buffer.from([0, returned]));
const suback = (id: number, granted = 0) => encodePacket(packetTypes.suback, 0, Buffer.from([id >> 8, id & 255, granted]));
const pingresp = () => encodePacket(packetTypes.pingresp, 0);

function shape(packets: Packet[]): string[] {
  return packets.map((packet) => `${packet.type}:${packet.flags}:${packet.body.length}:${packet.body.subarray(0, 8).toString("hex")}:${packet.body.subarray(-4).toString("hex")}`);
}

function framed(chunks: Uint8Array[], most?: number): { packets: Packet[]; problem: string | null } {
  const framer = createFramer(most);
  const packets: Packet[] = [];
  for (const chunk of chunks) {
    const result = framer.push(chunk);
    packets.push(...result.packets);
    if (result.problem !== null) return { packets, problem: result.problem };
  }
  assert.equal(framer.waiting(), 0);
  return { packets, problem: null };
}

const session = Buffer.concat([connack(), suback(1), publishPacket("device/A/report", Buffer.from('{"print":{"command":"push_status","mc_percent":4}}')), pingresp(), publishPacket("device/A/report", filled(200, 1)), publishPacket("device/A/report", filled(20_000, 2)), pingresp(), publishPacket("t", Buffer.alloc(0))]);
const whole = shape(framed([session]).packets);

test("a remaining length is one to four bytes, and reads back as it was written", () => {
  for (const [length, bytes] of [[0, "00"], [127, "7f"], [128, "8001"], [16_383, "ff7f"], [16_384, "808001"], [2_097_151, "ffff7f"], [2_097_152, "80808001"], [268_435_455, "ffffff7f"]] as const) {
    assert.equal(lengthBytes(length).toString("hex"), bytes);
  }
  assert.throws(() => lengthBytes(268_435_456));
  assert.throws(() => lengthBytes(-1));
});

test("the session reads as eight packets in one piece", () => {
  assert.equal(whole.length, 8);
  assert.deepEqual(whole.map((line) => Number(line.split(":")[0])), [2, 9, 3, 13, 3, 3, 13, 3]);
});

test("the same bytes split in two at every offset give the same packets", () => {
  for (let at = 0; at <= session.length; at++) {
    const result = framed([session.subarray(0, at), session.subarray(at)]);
    assert.equal(result.problem, null);
    assert.deepEqual(shape(result.packets), whole, `split at ${at}`);
  }
});

test("and a byte at a time, and in three pieces round every packet's edge", () => {
  assert.deepEqual(shape(framed([...session].map((byte) => Buffer.from([byte]))).packets), whole);
  for (let first = 0; first < 80; first++) {
    for (let second = first; second < first + 12; second++) {
      assert.deepEqual(shape(framed([session.subarray(0, first), session.subarray(first, second), session.subarray(second)]).packets), whole);
    }
  }
});

test("random chunkings give the same packets", () => {
  const next = seeded(42);
  for (let run = 0; run < 200; run++) {
    const chunks: Buffer[] = [];
    for (let at = 0; at < session.length; ) {
      const size = 1 + Math.floor(next() * (run % 2 === 0 ? 9 : 3000));
      chunks.push(session.subarray(at, at + size));
      at += size;
    }
    assert.deepEqual(shape(framed(chunks).packets), whole, `run ${run}`);
  }
});

test("a full report of hundreds of kilobytes arrives whole across many reads, with what follows it", () => {
  const payload = filled(400_000, 7);
  const stream = Buffer.concat([publishPacket("device/A/report", payload), pingresp()]);
  for (const size of [1460, 16_384, 65_536, 399_999]) {
    const chunks: Buffer[] = [];
    for (let at = 0; at < stream.length; at += size) chunks.push(stream.subarray(at, at + size));
    const result = framed(chunks);
    assert.equal(result.packets.length, 2);
    assert.equal(result.packets[0].body.subarray(17).equals(payload), true);
    assert.equal(result.packets[1].type, packetTypes.pingresp);
  }
});

test("a four-byte length is read, up to the cap exactly", () => {
  const big = encodePacket(packetTypes.publish, 0, Buffer.concat([text("t"), Buffer.alloc(mqttMostPacket - 3)]));
  assert.equal(big[4], 0x01);
  const chunks: Buffer[] = [];
  for (let at = 0; at < big.length; at += 70_000) chunks.push(big.subarray(at, at + 70_000));
  const result = framed(chunks);
  assert.equal(result.problem, null);
  assert.equal(result.packets[0].body.length, mqttMostPacket);
});

test("a packet past the cap is refused from its length alone, before any of it is kept", () => {
  const framer = createFramer();
  const header = Buffer.concat([Buffer.from([0x30]), lengthBytes(mqttMostPacket + 1)]);
  const result = framer.push(Buffer.concat([connack(), header, Buffer.alloc(5000)]));
  assert.equal(result.problem, tooBig);
  assert.equal(result.packets.length, 1);
  assert.equal(framer.waiting() < 10, true);
  assert.equal(framer.push(connack()).problem, tooBig);
  assert.equal(framed([Buffer.from([0x30, 0xff, 0xff, 0xff, 0x7f])]).problem, tooBig);
  assert.equal(framed([Buffer.from([0x30, 0x81, 0x01])], 100).problem, tooBig);
});

test("a length that runs to a fifth byte is malformed, however it is split", () => {
  const bad = Buffer.from([0x30, 0xff, 0xff, 0xff, 0xff, 0x01]);
  for (let at = 0; at <= bad.length; at++) assert.equal(framed([bad.subarray(0, at), bad.subarray(at)]).problem, badLength);
});

type Heard = { events: string[]; written: Buffer[]; closedWire: number; client: MqttClient };

function client(options: { keepAliveSeconds?: number; most?: number; failWrites?: () => boolean } = {}): Heard {
  const heard: Heard = { events: [], written: [], closedWire: 0, client: undefined as unknown as MqttClient };
  heard.client = createMqttClient({
    wire: {
      write: (bytes) => {
        if (options.failWrites?.() === true) throw new Error("gone");
        heard.written.push(bytes);
      },
      close: () => {
        heard.closedWire += 1;
      },
    },
    clientId: "hub-test",
    username: "bblp",
    password: code,
    keepAliveSeconds: options.keepAliveSeconds,
    most: options.most,
    connected: () => heard.events.push("connected"),
    subscribed: (granted) => heard.events.push(`subscribed ${granted}`),
    message: (topic, payload) => heard.events.push(`message ${topic} ${payload.toString("utf8")}`),
    closed: (why, refusal) => heard.events.push(`closed ${why} ${refusal}`),
  });
  return heard;
}

function live(options: Parameters<typeof client>[0] = {}): Heard {
  const heard = client(options);
  heard.client.start(0);
  heard.client.heard(connack());
  heard.events.length = 0;
  heard.written.length = 0;
  return heard;
}

test("CONNECT is MQTT 3.1.1 with a clean session, the keepalive, the client's name, the user name and the access code", () => {
  const heard = client({ keepAliveSeconds: 60 });
  heard.client.start(0);
  assert.equal(heard.written.length, 1);
  assert.equal(heard.written[0].toString("hex"), `102400044d51545404c2003c0008${Buffer.from("hub-test").toString("hex")}0004${Buffer.from("bblp").toString("hex")}0008${Buffer.from(code).toString("hex")}`);
  assert.equal(heard.written[0].equals(connectPacket({ clientId: "hub-test", username: "bblp", password: code, keepAliveSeconds: 60 })), true);
  assert.equal(heard.client.phase(), "connecting");
  heard.client.start(5);
  assert.equal(heard.written.length, 1);
});

test("CONNACK 0 connects, and each refusal closes with its own plain reason and its code", () => {
  const good = client();
  good.client.start(0);
  good.client.heard(connack(0));
  assert.deepEqual(good.events, ["connected"]);
  assert.equal(good.client.phase(), "connected");
  for (const returned of [1, 2, 3, 4, 5]) {
    const heard = client();
    heard.client.start(0);
    heard.client.heard(connack(returned));
    assert.deepEqual(heard.events, [`closed ${refusals[returned]} ${returned}`]);
    assert.equal(heard.closedWire, 1);
    assert.equal(heard.client.phase(), "closed");
  }
  assert.equal(new Set(Object.values(refusals)).size, 5);
  const odd = client();
  odd.client.start(0);
  odd.client.heard(connack(9));
  assert.deepEqual(odd.events, [`closed ${refusedOtherwise} 9`]);
  for (const reason of [...Object.values(refusals), refusedOtherwise]) assert.equal(reason.includes(code), false);
});

test("a CONNACK of the wrong shape, a second one, or anything else before it closes the connection", () => {
  for (const bytes of [encodePacket(packetTypes.connack, 0, Buffer.from([0])), encodePacket(packetTypes.connack, 1, Buffer.from([0, 0])), encodePacket(packetTypes.connack, 0, Buffer.from([2, 0])), pingresp(), publishPacket("t", Buffer.from("x")), suback(1)]) {
    const heard = client();
    heard.client.start(0);
    heard.client.heard(bytes);
    assert.deepEqual(heard.events, [`closed ${badPacket} null`]);
  }
  const twice = live();
  twice.client.heard(connack());
  assert.deepEqual(twice.events, [`closed ${badPacket} null`]);
});

test("no CONNACK in ten seconds closes it", () => {
  const heard = client();
  heard.client.start(1000);
  heard.client.tick(10_999);
  assert.deepEqual(heard.events, []);
  heard.client.tick(11_000);
  assert.deepEqual(heard.events, [`closed ${noConnack} null`]);
});

test("SUBSCRIBE asks for QoS 0 and SUBACK says whether it was granted; a SUBACK nobody asked for closes it", () => {
  const heard = live();
  assert.equal(heard.client.subscribe("device/A/report"), true);
  assert.equal(heard.written[0].equals(subscribePacket(1, "device/A/report")), true);
  assert.equal(heard.written[0].toString("hex"), `8214${"0001"}000f${Buffer.from("device/A/report").toString("hex")}00`);
  heard.client.heard(suback(1, 0));
  heard.client.subscribe("other");
  heard.client.heard(suback(2, 0x80));
  assert.deepEqual(heard.events, ["subscribed true", "subscribed false"]);
  heard.client.heard(suback(7, 0));
  assert.deepEqual(heard.events.at(-1), `closed ${badPacket} null`);
  assert.equal(client().client.subscribe("x"), false);
});

test("PUBLISH QoS 0 goes both ways; QoS 1 in is delivered and acknowledged; QoS 2 and a bad topic close it", () => {
  const heard = live();
  heard.client.heard(publishPacket("device/A/report", Buffer.from('{"a":1}')));
  assert.deepEqual(heard.events, ['message device/A/report {"a":1}']);
  assert.equal(heard.client.publish("device/A/request", '{"b":2}'), true);
  assert.equal(heard.written[0].equals(publishPacket("device/A/request", Buffer.from('{"b":2}'))), true);
  assert.equal(heard.written[0].toString("hex"), `3019${"0010"}${Buffer.from("device/A/request").toString("hex")}${Buffer.from('{"b":2}').toString("hex")}`);
  heard.client.heard(encodePacket(packetTypes.publish, 2, Buffer.concat([text("t"), Buffer.from([0, 9]), Buffer.from("q1")])));
  assert.equal(heard.events.at(-1), "message t q1");
  assert.equal(heard.written.at(-1)!.toString("hex"), "40020009");
  for (const bytes of [encodePacket(packetTypes.publish, 4, Buffer.concat([text("t"), Buffer.from([0, 9])])), encodePacket(packetTypes.publish, 6, text("t")), encodePacket(packetTypes.publish, 0, Buffer.from([0, 9, 1])), encodePacket(packetTypes.publish, 0, text("")), encodePacket(packetTypes.publish, 2, text("t")), encodePacket(packetTypes.publish, 0, text("t".repeat(300)))]) {
    const other = live();
    other.client.heard(bytes);
    assert.deepEqual(other.events, [`closed ${badPacket} null`]);
  }
  assert.equal(client().client.publish("t", "x"), false);
});

test("a ping goes at three quarters of the keepalive, and the socket is dropped when no answer comes in the last quarter", () => {
  const heard = live({ keepAliveSeconds: 60 });
  heard.client.tick(44_999);
  assert.equal(heard.written.length, 0);
  heard.client.tick(45_000);
  assert.equal(heard.written.length, 1);
  assert.equal(heard.written[0].equals(pingPacket()), true);
  assert.equal(heard.written[0].toString("hex"), "c000");
  heard.client.tick(50_000);
  heard.client.tick(59_999);
  assert.equal(heard.written.length, 1);
  assert.deepEqual(heard.events, []);
  heard.client.tick(60_000);
  assert.deepEqual(heard.events, [`closed ${noPing} null`]);
  assert.equal(heard.closedWire, 1);
});

test("an answered ping keeps it open, and the next goes three quarters of a keepalive later", () => {
  const heard = live({ keepAliveSeconds: 60 });
  heard.client.tick(45_000);
  heard.client.heard(pingresp());
  heard.client.tick(60_000);
  heard.client.tick(89_999);
  assert.equal(heard.written.length, 1);
  heard.client.tick(90_000);
  assert.equal(heard.written.length, 2);
  heard.client.heard(pingresp());
  heard.client.tick(200_000);
  assert.deepEqual(heard.events, []);
  assert.equal(heard.written.length, 3);
});

test("stopping sends DISCONNECT and closes the wire once", () => {
  const heard = live();
  heard.client.stop();
  heard.client.stop();
  assert.equal(heard.written[0].equals(disconnectPacket()), true);
  assert.equal(heard.written[0].toString("hex"), "e000");
  assert.deepEqual(heard.events, [`closed ${stopped} null`]);
  assert.equal(heard.closedWire, 1);
  heard.client.heard(publishPacket("t", Buffer.from("late")));
  heard.client.tick(1_000_000);
  assert.equal(heard.events.length, 1);
});

test("a packet a server may never send closes it cleanly: AUTH, the reserved type, CONNECT, SUBSCRIBE, UNSUBSCRIBE, PINGREQ, DISCONNECT", () => {
  for (const type of [packetTypes.auth, 0, packetTypes.connect, packetTypes.subscribe, packetTypes.unsubscribe, packetTypes.pingreq, packetTypes.disconnect]) {
    for (const body of [Buffer.alloc(0), Buffer.from([0, 0]), filled(40, type)]) {
      const heard = live();
      assert.doesNotThrow(() => heard.client.heard(encodePacket(type, 0, body)));
      assert.deepEqual(heard.events, [`closed ${badPacket} null`], `type ${type}`);
      assert.equal(heard.closedWire, 1);
    }
  }
  const early = client();
  early.client.start(0);
  assert.doesNotThrow(() => early.client.heard(encodePacket(packetTypes.auth, 0, Buffer.from([0x18, 0]))));
  assert.deepEqual(early.events, [`closed ${badPacket} null`]);
});

test("acknowledgements for things the hub never sends are counted and ignored", () => {
  const heard = live();
  for (const type of [packetTypes.puback, packetTypes.pubrec, packetTypes.pubrel, packetTypes.pubcomp, packetTypes.unsuback]) heard.client.heard(encodePacket(type, 0, Buffer.from([0, 1])));
  assert.deepEqual(heard.events, []);
  assert.equal(heard.client.ignored(), 5);
  assert.equal(heard.client.phase(), "connected");
});

test("a PINGRESP with a body, a short SUBACK and a packet past the cap each close it", () => {
  for (const bytes of [encodePacket(packetTypes.pingresp, 0, Buffer.from([1])), encodePacket(packetTypes.pingresp, 2), encodePacket(packetTypes.suback, 0, Buffer.from([0, 1])), encodePacket(packetTypes.suback, 1, Buffer.from([0, 1, 0]))]) {
    const heard = live();
    heard.client.heard(bytes);
    assert.deepEqual(heard.events, [`closed ${badPacket} null`]);
  }
  const capped = live({ most: 1000 });
  capped.client.heard(publishPacket("t", Buffer.alloc(900)));
  assert.equal(capped.events.length, 1);
  capped.client.heard(publishPacket("t", Buffer.alloc(1200)).subarray(0, 10));
  assert.equal(capped.events.at(-1), `closed ${tooBig} null`);
  const long = live();
  long.client.heard(Buffer.from([0x30, 0x80, 0x80, 0x80, 0x80]));
  assert.deepEqual(long.events, [`closed ${badLength} null`]);
});

test("garbage never throws: it ends in a clean close or is still waiting for the rest", () => {
  const next = seeded(99);
  for (let run = 0; run < 2000; run++) {
    const heard = run % 2 === 0 ? live() : client();
    if (run % 2 === 1) heard.client.start(0);
    const junk = filled(1 + Math.floor(next() * 300), run + 1);
    assert.doesNotThrow(() => {
      for (let at = 0; at < junk.length; at += 1 + (run % 7)) heard.client.heard(junk.subarray(at, at + 1 + (run % 7)));
    });
    const closes = heard.events.filter((event) => event.startsWith("closed"));
    assert.equal(closes.length <= 1, true);
    if (closes.length === 1) {
      assert.equal(heard.client.phase(), "closed");
      assert.equal(heard.closedWire, 1);
      assert.equal(heard.events.at(-1), closes[0]);
    }
  }
});

test("the whole session split at every offset gives the same events as in one piece", () => {
  const run = (chunks: Buffer[]) => {
    const events: string[] = [];
    const mqtt: MqttClient = createMqttClient({
      wire: { write: () => undefined, close: () => undefined },
      clientId: "hub-test",
      username: "bblp",
      password: code,
      connected: () => {
        events.push("connected");
        mqtt.subscribe("device/A/report");
      },
      subscribed: (granted) => events.push(`subscribed ${granted}`),
      message: (topic, payload) => events.push(`message ${topic} ${payload.length}`),
      closed: (why) => events.push(`closed ${why}`),
    });
    mqtt.start(0);
    for (const chunk of chunks) mqtt.heard(chunk);
    return events;
  };
  const stream = Buffer.concat([connack(), suback(1), publishPacket("device/A/report", Buffer.from('{"print":{"command":"push_status"}}')), pingresp(), publishPacket("device/A/report", filled(300, 5)), pingresp()]);
  const expected = ["connected", "subscribed true"];
  for (let at = 0; at <= stream.length; at++) {
    const events = run([stream.subarray(0, at), stream.subarray(at)]);
    assert.deepEqual(events.slice(0, 2), expected, `split at ${at}`);
    assert.equal(events.length, 4);
    assert.equal(events.some((event) => event.startsWith("closed")), false);
  }
});

test("the wire closing by itself is told once, and a write that throws closes it instead of throwing", () => {
  const heard = live();
  heard.client.wireClosed();
  heard.client.wireClosed();
  assert.deepEqual(heard.events, [`closed ${wireClosed} null`]);
  assert.equal(heard.closedWire, 0);
  let fail = false;
  const broken = live({ failWrites: () => fail });
  fail = true;
  assert.equal(broken.client.publish("t", "x"), false);
  assert.deepEqual(broken.events, [`closed ${wireClosed} null`]);
});
