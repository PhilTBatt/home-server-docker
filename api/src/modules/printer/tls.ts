import { mkdir, readFile, rm } from "node:fs/promises";
import { dirname } from "node:path";
import tls from "node:tls";
import { saveAtomically } from "../auth/sessions.js";
import { fingerprintOf } from "./cert.js";
import type { Wire, WireEvents } from "./mqtt.js";

export const mqttPort = 8883;
export const openMs = 10_000;
export const certificateChanged = "the printer's certificate changed";
export const noCertificate = "the printer showed no certificate";
export const pinUnreadable = "the hub's note of the printer's certificate can't be read";
export const pinNotSaved = "the hub couldn't keep a note of the printer's certificate";
export const notReached = "the printer couldn't be reached";
export const tookTooLong = "the printer took too long to answer";

export type Pin = { read(): Promise<string | null>; keep(fingerprint: string): Promise<void>; forget(): Promise<void> };
export type PinFile = { v: 1; sha256: string; at: string };

export function readPin(text: string): string | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const pin = value as Record<string, unknown>;
  return pin.v === 1 && typeof pin.sha256 === "string" && /^[0-9a-f]{64}$/.test(pin.sha256) ? pin.sha256 : null;
}

export function createPin(file: string, now: () => number = () => Date.now(), save: (file: string, text: string) => Promise<void> = saveAtomically): Pin {
  return {
    async read() {
      let text: string;
      try {
        text = await readFile(file, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw new Error(pinUnreadable);
      }
      const pin = readPin(text);
      if (pin === null) throw new Error(pinUnreadable);
      return pin;
    },
    async keep(fingerprint) {
      if (!/^[0-9a-f]{64}$/.test(fingerprint)) throw new Error(pinNotSaved);
      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      await save(file, `${JSON.stringify({ v: 1, sha256: fingerprint, at: new Date(now()).toISOString() } satisfies PinFile)}\n`);
    },
    async forget() {
      await rm(file, { force: true });
    },
  };
}

export type SecureSocket = {
  once(event: "secureConnect", listener: () => void): unknown;
  once(event: "error", listener: (error: Error) => void): unknown;
  on(event: "data", listener: (chunk: Buffer) => void): unknown;
  on(event: "close", listener: () => void): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
  getPeerX509Certificate(): { raw: Buffer; subject?: string } | undefined;
  write(bytes: Buffer): unknown;
  destroy(): unknown;
  pause(): unknown;
  resume(): unknown;
  setTimeout?(ms: number, listener?: () => void): unknown;
};
export type Connect = (options: { host: string; port: number; rejectUnauthorized: false }) => SecureSocket;
export type Opened = { ok: true; wire: Wire; first: boolean; named: boolean } | { ok: false; why: string };
export type OpenOptions = { host: string; port?: number; pin: Pin; events: WireEvents; expectName?: string; connect?: Connect; waitMs?: number; later?: (run: () => void, ms: number) => () => void };

const nodeConnect: Connect = (options) => tls.connect({ ...options, minVersion: "TLSv1.2" }) as unknown as SecureSocket;
const nodeLater = (run: () => void, ms: number) => {
  const timer = setTimeout(run, ms);
  timer.unref();
  return () => clearTimeout(timer);
};

function namedFor(subject: string | undefined, expect: string | undefined): boolean {
  if (subject === undefined || expect === undefined) return false;
  return subject.split("\n").some((line) => line === `CN=${expect}`);
}

export function openPinned(options: OpenOptions): Promise<Opened> {
  const connect = options.connect ?? nodeConnect;
  const later = options.later ?? nodeLater;
  return new Promise((resolve) => {
    let settled = false;
    let handed = false;
    let closed = false;
    let socket: SecureSocket;
    const fail = (why: string) => {
      if (settled) return;
      settled = true;
      cancel();
      socket?.destroy();
      resolve({ ok: false, why });
    };
    const cancel = later(() => fail(tookTooLong), options.waitMs ?? openMs);
    try {
      socket = connect({ host: options.host, port: options.port ?? mqttPort, rejectUnauthorized: false });
    } catch {
      fail(notReached);
      return;
    }
    socket.on("error", () => {
      if (!settled) fail(notReached);
    });
    socket.on("close", () => {
      if (!settled) return fail(notReached);
      if (handed && !closed) {
        closed = true;
        options.events.closed();
      }
    });
    socket.on("data", (chunk) => {
      if (handed && !closed) options.events.data(chunk);
      else socket.destroy();
    });
    socket.once("secureConnect", () => {
      socket.pause();
      const shown = socket.getPeerX509Certificate();
      if (shown === undefined || shown.raw.length === 0) return fail(noCertificate);
      const fingerprint = fingerprintOf(shown.raw);
      const named = namedFor(shown.subject, options.expectName);
      void (async () => {
        let pinned: string | null;
        try {
          pinned = await options.pin.read();
        } catch {
          return fail(pinUnreadable);
        }
        if (pinned !== null && pinned !== fingerprint) return fail(certificateChanged);
        if (pinned === null) {
          try {
            await options.pin.keep(fingerprint);
          } catch {
            return fail(pinNotSaved);
          }
        }
        if (settled) return;
        settled = true;
        handed = true;
        cancel();
        resolve({
          ok: true,
          first: pinned === null,
          named,
          wire: {
            write: (bytes) => {
              if (!closed) socket.write(bytes);
            },
            close: () => {
              socket.destroy();
            },
          },
        });
        socket.resume();
      })();
    });
  });
}

export async function repin(pin: Pin): Promise<void> {
  await pin.forget();
}
