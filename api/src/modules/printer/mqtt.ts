export type Wire = { write(bytes: Buffer): void; close(): void };
export type WireEvents = { data(chunk: Buffer): void; closed(): void };

export type Packet = { type: number; flags: number; body: Buffer };
export type Framed = { packets: Packet[]; problem: string | null };
export type Framer = { push(chunk: Uint8Array): Framed; waiting(): number };

export const mqttMostPacket = 2 * 1024 * 1024;
export const mqttKeepAliveSeconds = 60;
export const mqttConnectMs = 10_000;
export const mqttPingShare = 0.75;
export const mqttPingAnswerShare = 0.25;
export const mqttMostTopic = 256;

export const packetTypes = { connect: 1, connack: 2, publish: 3, puback: 4, pubrec: 5, pubrel: 6, pubcomp: 7, subscribe: 8, suback: 9, unsubscribe: 10, unsuback: 11, pingreq: 12, pingresp: 13, disconnect: 14, auth: 15 } as const;

export const tooBig = "the printer sent a message bigger than the hub takes";
export const badLength = "the printer sent a message whose length made no sense";
export const badPacket = "the printer sent a message MQTT doesn't allow";
export const noConnack = "the printer didn't answer the hub's hello";
export const noPing = "the printer stopped answering";
export const wireClosed = "the connection dropped";
export const stopped = "the hub closed it";

export const refusals: Record<number, string> = {
  1: "the printer doesn't speak this version of MQTT",
  2: "the printer refused the hub's name for itself",
  3: "the printer's message service isn't ready",
  4: "the printer refused the user name or access code",
  5: "the printer refused the access code",
};
export const refusedOtherwise = "the printer refused the connection";

export function createFramer(most: number = mqttMostPacket): Framer {
  let first = -1;
  let lengthBytes = 0;
  let length = 0;
  let lengthKnown = false;
  let pieces: Uint8Array[] = [];
  let have = 0;
  let broken: string | null = null;

  function done(): Packet {
    const body = pieces.length === 1 ? Buffer.from(pieces[0].buffer, pieces[0].byteOffset, pieces[0].byteLength) : Buffer.concat(pieces, have);
    const packet = { type: first >> 4, flags: first & 15, body };
    first = -1;
    lengthBytes = 0;
    length = 0;
    lengthKnown = false;
    pieces = [];
    have = 0;
    return packet;
  }

  return {
    waiting: () => (first === -1 ? 0 : 1 + lengthBytes + have),
    push(chunk) {
      const packets: Packet[] = [];
      if (broken !== null) return { packets, problem: broken };
      let at = 0;
      while (at < chunk.length) {
        if (first === -1) {
          first = chunk[at++];
          continue;
        }
        if (!lengthKnown) {
          const byte = chunk[at++];
          length += (byte & 127) * 128 ** lengthBytes;
          lengthBytes += 1;
          if ((byte & 128) !== 0) {
            if (lengthBytes === 4) broken = badLength;
          } else {
            lengthKnown = true;
            if (length > most) broken = tooBig;
            else if (length === 0) packets.push(done());
          }
          if (broken !== null) {
            pieces = [];
            return { packets, problem: broken };
          }
          continue;
        }
        const take = Math.min(length - have, chunk.length - at);
        pieces.push(chunk.subarray(at, at + take));
        have += take;
        at += take;
        if (have === length) packets.push(done());
      }
      return { packets, problem: null };
    },
  };
}

export function lengthBytes(length: number): Buffer {
  if (!Number.isInteger(length) || length < 0 || length > 268_435_455) throw new Error("a length MQTT can't hold");
  const bytes: number[] = [];
  let left = length;
  do {
    const byte = left % 128;
    left = Math.floor(left / 128);
    bytes.push(left > 0 ? byte | 128 : byte);
  } while (left > 0);
  return Buffer.from(bytes);
}

export function encodePacket(type: number, flags: number, body: Uint8Array = Buffer.alloc(0)): Buffer {
  return Buffer.concat([Buffer.from([(type << 4) | flags]), lengthBytes(body.length), body]);
}

export function text(words: string): Buffer {
  const bytes = Buffer.from(words, "utf8");
  if (bytes.length > 65_535) throw new Error("a text MQTT can't hold");
  const size = Buffer.alloc(2);
  size.writeUInt16BE(bytes.length);
  return Buffer.concat([size, bytes]);
}

export function readText(body: Buffer, at: number): { words: string; next: number } | null {
  if (at + 2 > body.length) return null;
  const size = body.readUInt16BE(at);
  if (at + 2 + size > body.length) return null;
  return { words: body.toString("utf8", at + 2, at + 2 + size), next: at + 2 + size };
}

export type ConnectFacts = { clientId: string; username: string; password: string; keepAliveSeconds: number };

export function connectPacket(facts: ConnectFacts): Buffer {
  const keepAlive = Buffer.alloc(2);
  keepAlive.writeUInt16BE(facts.keepAliveSeconds);
  return encodePacket(packetTypes.connect, 0, Buffer.concat([text("MQTT"), Buffer.from([4, 0x80 | 0x40 | 0x02]), keepAlive, text(facts.clientId), text(facts.username), text(facts.password)]));
}

export function subscribePacket(id: number, topic: string): Buffer {
  const head = Buffer.alloc(2);
  head.writeUInt16BE(id);
  return encodePacket(packetTypes.subscribe, 2, Buffer.concat([head, text(topic), Buffer.from([0])]));
}

export function publishPacket(topic: string, payload: Uint8Array): Buffer {
  return encodePacket(packetTypes.publish, 0, Buffer.concat([text(topic), payload]));
}

export const pingPacket = (): Buffer => encodePacket(packetTypes.pingreq, 0);
export const disconnectPacket = (): Buffer => encodePacket(packetTypes.disconnect, 0);

function quietly(run: () => void): void {
  try {
    run();
  } catch {
    return;
  }
}

export type MqttPhase = "new" | "connecting" | "connected" | "closed";

export type MqttOptions = {
  wire: Wire;
  clientId: string;
  username: string;
  password: string;
  keepAliveSeconds?: number;
  most?: number;
  connected(): void;
  subscribed(granted: boolean): void;
  message(topic: string, payload: Buffer): void;
  closed(why: string, refusal: number | null): void;
};

export type MqttClient = {
  start(now: number): void;
  heard(chunk: Uint8Array): void;
  wireClosed(): void;
  subscribe(topic: string): boolean;
  publish(topic: string, payload: Uint8Array | string): boolean;
  tick(now: number): void;
  stop(): void;
  phase(): MqttPhase;
  ignored(): number;
};

export function createMqttClient(options: MqttOptions): MqttClient {
  const keepAliveSeconds = options.keepAliveSeconds ?? mqttKeepAliveSeconds;
  const framer = createFramer(options.most ?? mqttMostPacket);
  let phase: MqttPhase = "new";
  let startedAt = 0;
  let lastPingAt = 0;
  let pingSentAt: number | null = null;
  let nextId = 1;
  const asked = new Set<number>();
  let ignored = 0;

  function end(why: string, refusal: number | null = null): void {
    if (phase === "closed") return;
    phase = "closed";
    quietly(() => options.wire.close());
    options.closed(why, refusal);
  }

  function send(bytes: Buffer): boolean {
    try {
      options.wire.write(bytes);
      return true;
    } catch {
      end(wireClosed);
      return false;
    }
  }

  function connack(packet: Packet): void {
    if (phase !== "connecting" || packet.flags !== 0 || packet.body.length !== 2 || (packet.body[0] & 0xfe) !== 0) return end(badPacket);
    const code = packet.body[1];
    if (code !== 0) return end(refusals[code] ?? refusedOtherwise, code);
    phase = "connected";
    options.connected();
  }

  function published(packet: Packet): void {
    const qos = (packet.flags >> 1) & 3;
    if (qos === 3 || qos === 2) return end(badPacket);
    const topic = readText(packet.body, 0);
    if (topic === null || topic.words.length === 0 || topic.words.length > mqttMostTopic) return end(badPacket);
    let at = topic.next;
    if (qos === 1) {
      if (at + 2 > packet.body.length) return end(badPacket);
      if (!send(encodePacket(packetTypes.puback, 0, packet.body.subarray(at, at + 2)))) return;
      at += 2;
    }
    options.message(topic.words, packet.body.subarray(at));
  }

  function suback(packet: Packet): void {
    if (packet.flags !== 0 || packet.body.length < 3) return end(badPacket);
    const id = packet.body.readUInt16BE(0);
    if (!asked.delete(id)) return end(badPacket);
    options.subscribed(packet.body.subarray(2).every((code) => code <= 2));
  }

  function take(packet: Packet): void {
    if (phase === "connecting" && packet.type !== packetTypes.connack) return end(badPacket);
    if (packet.type === packetTypes.connack) return connack(packet);
    if (packet.type === packetTypes.publish) return published(packet);
    if (packet.type === packetTypes.suback) return suback(packet);
    if (packet.type === packetTypes.pingresp) {
      if (packet.flags !== 0 || packet.body.length !== 0) return end(badPacket);
      pingSentAt = null;
      return;
    }
    if (packet.type === packetTypes.puback || packet.type === packetTypes.pubrec || packet.type === packetTypes.pubrel || packet.type === packetTypes.pubcomp || packet.type === packetTypes.unsuback) {
      ignored += 1;
      return;
    }
    end(badPacket);
  }

  return {
    phase: () => phase,
    ignored: () => ignored,
    start(now) {
      if (phase !== "new") return;
      phase = "connecting";
      startedAt = now;
      lastPingAt = now;
      send(connectPacket({ clientId: options.clientId, username: options.username, password: options.password, keepAliveSeconds }));
    },
    heard(chunk) {
      if (phase === "closed" || phase === "new") return;
      const framed = framer.push(chunk);
      for (const packet of framed.packets) {
        if ((phase as MqttPhase) === "closed") return;
        take(packet);
      }
      if (framed.problem !== null) end(framed.problem);
    },
    wireClosed() {
      if (phase === "closed") return;
      phase = "closed";
      options.closed(wireClosed, null);
    },
    subscribe(topic) {
      if (phase !== "connected") return false;
      const id = nextId;
      nextId = nextId === 65_535 ? 1 : nextId + 1;
      asked.add(id);
      return send(subscribePacket(id, topic));
    },
    publish(topic, payload) {
      if (phase !== "connected") return false;
      return send(publishPacket(topic, typeof payload === "string" ? Buffer.from(payload, "utf8") : payload));
    },
    tick(now) {
      if (phase === "connecting" && now - startedAt >= mqttConnectMs) return end(noConnack);
      if (phase !== "connected") return;
      if (pingSentAt !== null) {
        if (now - pingSentAt >= keepAliveSeconds * 1000 * mqttPingAnswerShare) end(noPing);
        return;
      }
      if (now - lastPingAt >= keepAliveSeconds * 1000 * mqttPingShare) {
        lastPingAt = now;
        pingSentAt = now;
        send(pingPacket());
      }
    },
    stop() {
      if (phase === "closed") return;
      if (phase === "connected") quietly(() => options.wire.write(disconnectPacket()));
      end(stopped);
    },
  };
}
