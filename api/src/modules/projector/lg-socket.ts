import { createHash, randomBytes } from "node:crypto";
import tls from "node:tls";
import { privateIPv4 } from "../../config.js";
import { fingerprintOf } from "../printer/cert.js";
import { linkMostBytes } from "./link-cap.js";

export const lgPort = 3001;
export const mostHeadBytes = 8 * 1024;

export type SocketMiss = "silent" | "shut" | "changed" | "odd" | "away";
export type LgSocket = { cert: string; send(text: string): boolean; close(): void; closed(): boolean };
export type SocketEvents = { text(message: string): void; closed(): void };
export type SocketOpened = { ok: true; socket: LgSocket } | { ok: false; why: SocketMiss };
export type LgSecure = {
  once(event: "connect" | "secureConnect", listener: () => void): unknown;
  on(event: "data", listener: (chunk: Buffer) => void): unknown;
  on(event: "close", listener: () => void): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
  getPeerX509Certificate(): { raw: Buffer } | undefined;
  write(bytes: Uint8Array | string): unknown;
  destroy(): unknown;
};
export type LgConnect = (to: { host: string; port: number; rejectUnauthorized: false }) => LgSecure;

export const lgConnect: LgConnect = (to) => tls.connect({ ...to, minVersion: "TLSv1.2" }) as unknown as LgSecure;

export function acceptFor(key: string): string {
  return createHash("sha1").update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
}

export function clientFrame(opcode: number, body: Buffer, mask: Buffer = randomBytes(4)): Buffer {
  const size = body.length < 126 ? Buffer.from([0x80 | body.length]) : body.length < 65_536 ? Buffer.from([0x80 | 126, body.length >> 8, body.length & 0xff]) : null;
  if (size === null) throw new RangeError("a frame that long is never sent");
  const hidden = Buffer.from(body);
  for (let i = 0; i < hidden.length; i++) hidden[i] ^= mask[i % 4];
  return Buffer.concat([Buffer.from([0x80 | opcode]), size, mask, hidden]);
}

export type FrameEvents = { text(message: string): void; ping(body: Buffer): void; closed(): void; odd(): void };

export function createFrames(events: FrameEvents, most: number = linkMostBytes): { push(chunk: Buffer): void } {
  let held: Buffer = Buffer.alloc(0);
  let parts: Buffer[] | null = null;
  let size = 0;
  let over = false;

  const stop = (tell: () => void) => {
    over = true;
    held = Buffer.alloc(0);
    parts = null;
    tell();
  };

  function whole(body: Buffer): void {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(body);
    } catch {
      return stop(events.odd);
    }
    events.text(text);
  }

  function take(): boolean {
    if (held.length < 2) return false;
    const [first, second] = held;
    const last = (first & 0x80) !== 0;
    const opcode = first & 0x0f;
    const control = opcode >= 8;
    let length = second & 0x7f;
    if ((first & 0x70) !== 0 || (second & 0x80) !== 0 || ![0, 1, 8, 9, 10].includes(opcode) || (control && (!last || length > 125))) return stop(events.odd), false;
    let from = 2;
    if (length === 126) {
      if (held.length < 4) return false;
      length = held.readUInt16BE(2);
      from = 4;
    } else if (length === 127) {
      if (held.length < 10) return false;
      if (held.readUInt32BE(2) !== 0) return stop(events.odd), false;
      length = held.readUInt32BE(6);
      from = 10;
    }
    if (!control && size + length > most) return stop(events.odd), false;
    if (held.length < from + length) return false;
    const body = held.subarray(from, from + length);
    held = held.subarray(from + length);
    if (opcode === 8) return stop(events.closed), false;
    if (opcode === 9) return events.ping(Buffer.from(body)), true;
    if (opcode === 10) return true;
    if ((opcode === 1) !== (parts === null) || (length === 0 && !last)) return stop(events.odd), false;
    parts ??= [];
    parts.push(Buffer.from(body));
    if (last) {
      const all = Buffer.concat(parts);
      parts = null;
      size = 0;
      whole(all);
    } else size += length;
    return true;
  }

  return {
    push(chunk) {
      if (over) return;
      held = Buffer.concat([held, chunk]);
      while (!over && take());
    },
  };
}

function agreed(head: string, key: string): boolean {
  const [status, ...lines] = head.split("\r\n");
  if (!/^HTTP\/1\.1 101(?: |$)/.test(status)) return false;
  const said = lines.find((line) => /^sec-websocket-accept:/i.test(line));
  return said !== undefined && said.slice(said.indexOf(":") + 1).trim() === acceptFor(key);
}

function codeOf(error: Error): string {
  return (error as NodeJS.ErrnoException).code ?? "";
}

export function openLgSocket(options: { host: string; pin: string | null; events: SocketEvents; waitMs: number; port?: number; connect?: LgConnect; most?: number }): Promise<SocketOpened> {
  const { host, pin, events } = options;
  const port = options.port ?? lgPort;
  const most = options.most ?? linkMostBytes;
  if (!privateIPv4(host)) return Promise.resolve({ ok: false, why: "away" });
  return new Promise((resolve) => {
    const key = randomBytes(16).toString("base64");
    let reached = false;
    let settled = false;
    let trusted = false;
    let over = false;
    let head: Buffer | null = Buffer.alloc(0);
    let bytes = 0;
    let secure: LgSecure | null = null;
    let heard: (chunk: Buffer) => void = () => undefined;

    const end = () => {
      if (over) return;
      over = true;
      secure?.destroy();
      if (settled) events.closed();
    };
    const miss = (why: SocketMiss) => {
      if (settled) return end();
      settled = true;
      clearTimeout(timer);
      over = true;
      secure?.destroy();
      resolve({ ok: false, why });
    };
    const timer = setTimeout(() => miss(reached ? "odd" : "silent"), options.waitMs);
    const frames = createFrames({ text: (message) => (over ? undefined : events.text(message)), ping: (body) => void write(10, body), closed: end, odd: end }, most);

    function write(opcode: number, body: Buffer): boolean {
      if (over || secure === null) return false;
      secure.write(clientFrame(opcode, body));
      return true;
    }

    try {
      secure = (options.connect ?? lgConnect)({ host, port, rejectUnauthorized: false });
    } catch {
      return miss("silent");
    }
    const wire = secure;
    wire.once("connect", () => {
      reached = true;
    });
    wire.on("error", (error) => miss(codeOf(error) === "ECONNREFUSED" ? "shut" : reached ? "odd" : "silent"));
    wire.on("close", () => miss(reached ? "odd" : "silent"));
    wire.once("secureConnect", () => {
      if (over) return;
      const shown = wire.getPeerX509Certificate();
      if (shown === undefined || shown.raw.length === 0) return miss("odd");
      const cert = fingerprintOf(shown.raw);
      if (pin !== null && pin !== cert) return miss("changed");
      trusted = true;
      wire.write(`GET / HTTP/1.1\r\nHost: ${host}:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
      heard = (chunk) => {
        if (head === null) return frames.push(chunk);
        head = Buffer.concat([head, chunk]);
        const at = head.indexOf("\r\n\r\n");
        if (at < 0) return head.length > mostHeadBytes ? miss("odd") : undefined;
        if (at > mostHeadBytes || !agreed(head.subarray(0, at).toString("latin1"), key)) return miss("odd");
        const rest = Buffer.from(head.subarray(at + 4));
        head = null;
        settled = true;
        clearTimeout(timer);
        resolve({
          ok: true,
          socket: {
            cert,
            send: (text) => write(1, Buffer.from(text, "utf8")),
            closed: () => over,
            close: () => {
              if (over) return;
              write(8, Buffer.from([0x03, 0xe8]));
              over = true;
              setTimeout(() => wire.destroy(), 200).unref();
            },
          },
        });
        if (rest.length > 0) frames.push(rest);
      };
    });
    wire.on("data", (chunk) => {
      if (over) return;
      bytes += chunk.length;
      if (!trusted || bytes > most) return miss("odd");
      heard(chunk);
    });
  });
}
