import { createSocket, type Socket } from "node:dgram";
import type { LightAdapter, LightChange, LightState } from "./adapter.js";
import { colourOf, kelvinOf, otherColour, palette, warmthOf } from "./palette.js";

export type WizMethod = "getPilot" | "setPilot";
export type WizMessage = { method: WizMethod; params: Record<string, number | boolean> };
export type WizAsk = (host: string, message: WizMessage) => Promise<Record<string, unknown> | null>;
export type WizSocket = { ask: WizAsk; close(): void };

export const wizPort = 38899;
export const mostReplyBytes = 1024;
export const wizWaitMs = 400;
export const readTries = 3;
export const setTries = 2;
export const wizGapMs = 120;
export const leastDimming = 10;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readWizReply(data: Uint8Array, method: WizMethod): Record<string, unknown> | null {
  if (data.byteLength === 0 || data.byteLength > mostReplyBytes) return null;
  try {
    const reply: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data));
    if (!isObject(reply) || reply.method !== method) return null;
    return isObject(reply.result) || isObject(reply.error) ? reply : null;
  } catch {
    return null;
  }
}

export function createWizSocket(options: { hosts: readonly string[]; port?: number; waitMs?: number; gapMs?: number; socket?: () => Socket }): WizSocket {
  const port = options.port ?? wizPort;
  const wait = options.waitMs ?? wizWaitMs;
  const gap = options.gapMs ?? wizGapMs;
  const hosts = new Set(options.hosts);
  const turns = new Map<string, Promise<unknown>>();
  const waiting = new Map<string, { method: WizMethod; done: (reply: Record<string, unknown>) => void }>();
  let socket: Socket | null = null;
  let closed = false;

  function open(): Socket {
    if (socket !== null) return socket;
    const made = (options.socket ?? (() => createSocket("udp4")))();
    made.on("message", (data, from) => {
      if (from.port !== port) return;
      const asked = waiting.get(from.address);
      if (asked === undefined) return;
      const reply = readWizReply(data, asked.method);
      if (reply !== null) asked.done(reply);
    });
    made.on("error", () => {
      if (socket === made) socket = null;
      try {
        made.close();
      } catch {
        return;
      }
    });
    made.unref();
    socket = made;
    return made;
  }

  async function once(host: string, message: WizMessage): Promise<Record<string, unknown> | null> {
    const made = open();
    const data = Buffer.from(JSON.stringify(message));
    return await new Promise((resolve) => {
      const timer = setTimeout(() => {
        waiting.delete(host);
        resolve(null);
      }, wait);
      waiting.set(host, {
        method: message.method,
        done: (reply) => {
          clearTimeout(timer);
          waiting.delete(host);
          resolve(reply);
        },
      });
      made.send(data, port, host, (error) => {
        if (error === null || error === undefined) return;
        clearTimeout(timer);
        waiting.delete(host);
        resolve(null);
      });
    });
  }

  async function several(host: string, message: WizMessage): Promise<Record<string, unknown> | null> {
    const tries = message.method === "getPilot" ? readTries : setTries;
    for (let tried = 0; tried < tries && !closed; tried++) {
      const reply = await once(host, message).catch(() => null);
      if (reply !== null) return reply;
    }
    return null;
  }

  return {
    ask(host, message) {
      if (closed || !hosts.has(host)) return Promise.resolve(null);
      const before = turns.get(host) ?? Promise.resolve();
      const mine = before.then(() => several(host, message));
      turns.set(host, mine.then(() => (gap > 0 ? new Promise((rest) => setTimeout(rest, gap)) : undefined)));
      return mine;
    },
    close() {
      closed = true;
      try {
        socket?.close();
      } catch {
        socket = null;
      }
      socket = null;
    },
  };
}

function wholeIn(value: unknown, least: number, most: number): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most ? value : null;
}

export function readPilot(reply: Record<string, unknown> | null): LightState | null {
  if (reply === null || !isObject(reply.result)) return null;
  const { state, dimming, temp, r, g, b } = reply.result;
  if (typeof state !== "boolean") return null;
  const brightness = dimming === undefined ? 100 : wholeIn(dimming, 0, 100);
  if (brightness === null) return null;
  const level = Math.max(1, brightness);
  if (r !== undefined || g !== undefined || b !== undefined) {
    const rgb = [wholeIn(r ?? 0, 0, 255), wholeIn(g ?? 0, 0, 255), wholeIn(b ?? 0, 0, 255)];
    if (rgb.includes(null)) return null;
    return { on: state, brightness: level, warmth: null, colour: colourOf(rgb as [number, number, number]) ?? otherColour };
  }
  if (temp === undefined) return { on: state, brightness: level, warmth: null, colour: null };
  const kelvin = wholeIn(temp, 1000, 12_000);
  return kelvin === null ? null : { on: state, brightness: level, warmth: warmthOf(kelvin), colour: null };
}

export function pilotFor(change: LightChange): Record<string, number | boolean> {
  const params: Record<string, number | boolean> = {};
  if (change.on !== undefined) params.state = change.on;
  if (change.brightness !== undefined) params.dimming = Math.min(100, Math.max(leastDimming, Math.round(change.brightness)));
  if (change.colour !== undefined) {
    const [r, g, b] = palette[change.colour];
    Object.assign(params, { r, g, b });
  } else if (change.warmth !== undefined) params.temp = kelvinOf(change.warmth);
  if (change.on === undefined && Object.keys(params).length > 0) params.state = true;
  return params;
}

export function createWizBulb(host: string, ask: WizAsk): LightAdapter {
  return {
    kind: "bulb",
    async read() {
      return readPilot(await ask(host, { method: "getPilot", params: {} }));
    },
    async set(change) {
      const params = pilotFor(change);
      if (Object.keys(params).length === 0) return true;
      const reply = await ask(host, { method: "setPilot", params });
      return reply !== null && isObject(reply.result) && reply.result.success === true;
    },
  };
}
