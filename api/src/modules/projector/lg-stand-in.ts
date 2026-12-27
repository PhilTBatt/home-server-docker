import type { AddressInfo } from "node:net";
import tls from "node:tls";
import { makeCertificate, type MadeCertificate } from "../printer/cert.js";
import { acceptFor, type LgConnect, type LgSecure } from "./lg-socket.js";
import { lgUris } from "./lg-talk.js";

export type LgHeard = { type: string; uri: string | null; payload: Record<string, unknown> };
export type LgManner = {
  asks: "ok" | "no" | "never answered" | "says nothing" | "blocked" | "hangs up" | "given up on";
  asksAfterMs: number;
  state: string;
  opens: "yes" | "launch only" | "no" | "no leave" | "nothing";
  offs: "says" | "hangs up" | "refuses" | "nothing";
  stateAnswer: "said" | "missing" | "odd";
  cards: Record<string, unknown>;
  hello: boolean;
  upgrade: "right" | "wrong hash" | "not a websocket" | "endless head" | "nothing";
  odd: "none" | "huge frame" | "endless" | "binary" | "masked" | "reserved" | "not json" | "half a message";
  registers: boolean;
  mute: boolean;
};
export type LgStandIn = {
  port(): number;
  heard: LgHeard[];
  raw: () => number;
  sockets: () => number;
  open: () => number;
  manner: LgManner;
  keys: Set<string>;
  hears: ((one: LgHeard) => void) | null;
  connect: LgConnect;
  sleep(): Promise<void>;
  wakeUp(): Promise<void>;
  newCertificate(): Promise<void>;
  say(payload: Record<string, unknown>): void;
  close(): Promise<void>;
};

export const madeUpKey = "made-up-made-up-0001";
export const madeUpCards = { wiredInfo: { macAddress: "02:00:00:00:00:01" }, wifiInfo: { macAddress: "02:00:00:00:00:02" } };

function serverFrame(opcode: number, body: Buffer, first = 0x80 | opcode, mask = 0): Buffer {
  const size = body.length < 126 ? Buffer.from([mask | body.length]) : body.length < 65_536 ? Buffer.from([mask | 126, body.length >> 8, body.length & 0xff]) : Buffer.concat([Buffer.from([mask | 127, 0, 0, 0, 0]), Buffer.from([(body.length >>> 24) & 0xff, (body.length >>> 16) & 0xff, (body.length >>> 8) & 0xff, body.length & 0xff])]);
  return Buffer.concat([Buffer.from([first]), size, ...(mask === 0 ? [] : [Buffer.alloc(4)]), body]);
}

export async function createLgStandIn(set: Partial<LgManner> = {}): Promise<LgStandIn> {
  const manner: LgManner = { asks: "ok", asksAfterMs: 20, state: "Active", opens: "yes", offs: "says", stateAnswer: "said", cards: madeUpCards, hello: true, upgrade: "right", odd: "none", registers: true, mute: false, ...set };
  const heard: LgHeard[] = [];
  const keys = new Set<string>();
  const live = new Set<tls.TLSSocket>();
  const watching = new Map<tls.TLSSocket, string>();
  let made: MadeCertificate = makeCertificate("Made up TV");
  let bytes = 0;
  let sockets = 0;
  let given = 0;
  let port = 0;
  let server = build();

  function build(): tls.Server {
    const next = tls.createServer({ key: made.key, cert: made.cert }, serve);
    next.on("tlsClientError", () => undefined);
    return next;
  }

  const send = (socket: tls.TLSSocket, message: unknown) => void (socket.destroyed ? undefined : socket.write(serverFrame(1, Buffer.from(JSON.stringify(message)))));
  const later = (ms: number, act: () => void) => void setTimeout(act, ms).unref();

  function stateNow(): Record<string, unknown> {
    if (manner.stateAnswer === "odd") return { returnValue: true, state: 7 };
    return { returnValue: true, state: manner.state };
  }

  function register(socket: tls.TLSSocket, id: string, payload: Record<string, unknown>): void {
    const key = payload["client-key"];
    if (!manner.registers) return send(socket, { id, type: "error", error: "500 not ready", payload: {} });
    if (typeof key === "string" && keys.has(key)) return send(socket, { id, type: "registered", payload: { "client-key": key } });
    if (manner.asks === "says nothing") return;
    if (manner.asks === "hangs up") return void socket.destroy();
    if (manner.asks === "blocked") return send(socket, { id, type: "error", error: "403 Pairing rejected: blacklisted certificate detected", payload: {} });
    send(socket, { id, type: "response", payload: { pairingType: "PROMPT", returnValue: true } });
    if (manner.asks === "never answered") return;
    later(manner.asksAfterMs, () => {
      if (manner.asks === "no" || manner.asks === "given up on") return send(socket, { id, type: "error", error: "403 cancelled", payload: {} });
      const fresh = given++ === 0 ? madeUpKey : `${madeUpKey}-${given}`;
      keys.add(fresh);
      send(socket, { id, type: "registered", payload: { "client-key": fresh } });
    });
  }

  function oddly(socket: tls.TLSSocket): boolean {
    if (manner.odd === "none") return false;
    if (manner.odd === "huge frame") socket.write(serverFrame(1, Buffer.alloc(300 * 1024, 0x20)));
    if (manner.odd === "binary") socket.write(serverFrame(2, Buffer.from("x")));
    if (manner.odd === "masked") socket.write(serverFrame(1, Buffer.from("{}"), 0x81, 0x80));
    if (manner.odd === "reserved") socket.write(serverFrame(1, Buffer.from("{}"), 0xc1));
    if (manner.odd === "not json") socket.write(serverFrame(1, Buffer.from("<html>")));
    if (manner.odd === "half a message") socket.write(serverFrame(1, Buffer.from('{"id":'), 0x01));
    if (manner.odd === "endless") {
      const more = () => {
        if (!socket.destroyed) socket.write(serverFrame(1, Buffer.from(JSON.stringify({ id: "hub-0", type: "response", payload: { filler: "x".repeat(4_000) } }))), more);
      };
      more();
    }
    return true;
  }

  function answer(socket: tls.TLSSocket, message: Record<string, unknown>): void {
    const id = String(message.id);
    const uri = typeof message.uri === "string" ? message.uri : null;
    const payload = (message.payload ?? {}) as Record<string, unknown>;
    const one = { type: String(message.type), uri, payload };
    heard.push(one);
    tv.hears?.(one);
    if (manner.mute || oddly(socket)) return;
    if (message.type === "hello") return manner.hello ? send(socket, { id, type: "hello", payload: { protocolVersion: 1, deviceType: "tv", deviceOS: "webOS", deviceOSVersion: "10.2.0" } }) : undefined;
    if (message.type === "register") return register(socket, id, payload);
    if (uri === lgUris.systemInfo) return send(socket, { id, type: "response", payload: { returnValue: true, modelName: "MADE-UP-TV" } });
    if (uri === lgUris.network) return send(socket, { id, type: "response", payload: { returnValue: true, ...manner.cards } });
    if (uri === lgUris.power) {
      if (manner.stateAnswer === "missing") return send(socket, { id, type: "error", error: "404 no such service or method", payload: {} });
      if (message.type === "subscribe") watching.set(socket, id);
      return send(socket, { id, type: "response", payload: stateNow() });
    }
    if (uri === lgUris.off) {
      if (manner.offs === "refuses") return send(socket, { id, type: "error", error: "401 insufficient permissions", payload: {} });
      if (manner.offs === "nothing") return send(socket, { id, type: "response", payload: { returnValue: true } });
      manner.state = "Active Standby";
      send(socket, { id, type: "response", payload: { returnValue: true } });
      if (manner.offs === "hangs up") return later(10, () => socket.destroy());
      return later(10, () => send(socket, { id: watching.get(socket), type: "response", payload: { ...stateNow(), state: "Active", processing: "Request Power Off" } }));
    }
    if (uri === lgUris.on || uri === lgUris.screenOn) {
      manner.state = "Active";
      return send(socket, { id, type: "response", payload: { returnValue: true } });
    }
    if (uri === lgUris.open || uri === lgUris.launch) {
      if (manner.opens === "nothing") return;
      if (manner.opens === "no leave") return send(socket, { id, type: "error", error: "401 insufficient permissions", payload: {} });
      if (manner.opens === "no" || (manner.opens === "launch only" && uri === lgUris.open)) return send(socket, { id, type: "response", payload: { returnValue: false } });
      return send(socket, { id, type: "response", payload: { returnValue: true, id: "com.webos.app.browser" } });
    }
    send(socket, { id, type: "error", error: "404 no such service or method", payload: {} });
  }

  function serve(socket: tls.TLSSocket): void {
    sockets++;
    live.add(socket);
    let held: Buffer = Buffer.alloc(0);
    let up = false;
    socket.on("error", () => undefined);
    socket.on("close", () => {
      live.delete(socket);
      watching.delete(socket);
    });
    socket.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      held = Buffer.concat([held, chunk]);
      if (!up) {
        const at = held.indexOf("\r\n\r\n");
        if (at < 0) return;
        const key = /^sec-websocket-key: (.+)$/im.exec(held.subarray(0, at).toString("latin1"))?.[1].trim() ?? "";
        held = held.subarray(at + 4);
        up = true;
        if (manner.upgrade === "nothing") return;
        if (manner.upgrade === "not a websocket") return void socket.end("HTTP/1.1 200 OK\r\ncontent-length: 2\r\n\r\nhi");
        if (manner.upgrade === "endless head") return void socket.write(`HTTP/1.1 101 Switching Protocols\r\nx-filler: ${"x".repeat(20_000)}`);
        socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acceptFor(manner.upgrade === "right" ? key : "another")}\r\n\r\n`);
      }
      while (held.length >= 6) {
        const short = held[1] & 0x7f;
        const from = short === 126 ? 8 : 6;
        const length = short === 126 ? held.readUInt16BE(2) : short;
        if (held.length < from + length) return;
        const mask = held.subarray(from - 4, from);
        const body = Buffer.from(held.subarray(from, from + length));
        for (let i = 0; i < body.length; i++) body[i] ^= mask[i % 4];
        const opcode = held[0] & 0x0f;
        held = held.subarray(from + length);
        if (opcode === 8) return void socket.end();
        if (opcode === 1) answer(socket, JSON.parse(body.toString("utf8")) as Record<string, unknown>);
      }
    });
  }

  const listen = () =>
    new Promise<void>((resolve) =>
      server.listen(port, "127.0.0.1", () => {
        port = (server.address() as AddressInfo).port;
        resolve();
      }),
    );
  const stop = () =>
    new Promise<void>((resolve) => {
      for (const socket of live) socket.destroy();
      server.close(() => resolve());
    });

  await listen();
  const tv: LgStandIn = {
    port: () => port,
    heard,
    raw: () => bytes,
    sockets: () => sockets,
    open: () => live.size,
    manner,
    keys,
    hears: null,
    connect: () => tls.connect({ host: "127.0.0.1", port, rejectUnauthorized: false }) as unknown as LgSecure,
    sleep: stop,
    async wakeUp() {
      server = build();
      await listen();
    },
    async newCertificate() {
      await stop();
      made = makeCertificate("Another made up TV");
      server = build();
      await listen();
    },
    say(payload) {
      for (const [socket, id] of watching) send(socket, { id, type: "response", payload });
    },
    close: stop,
  };
  return tv;
}
