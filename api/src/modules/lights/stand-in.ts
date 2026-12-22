import { createSocket, type Socket } from "node:dgram";
import type { WizAsk } from "./wiz.js";

export type PretendPilot = { state: boolean; dimming: number; temp?: number; r?: number; g?: number; b?: number };
export type PretendBulb = { pilot: PretendPilot; answer(text: string): string | null; asked: string[] };

const notFound = { code: -32601, message: "Method not found" };
const badParams = { code: -32602, message: "Invalid params" };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function between(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

export function pretendBulb(mac = "a8bb50000001", start: PretendPilot = { state: false, dimming: 100, temp: 2700 }): PretendBulb {
  const bulb: PretendBulb = {
    pilot: { ...start },
    asked: [],
    answer(text) {
      let ask: unknown;
      try {
        ask = JSON.parse(text);
      } catch {
        return null;
      }
      if (!isObject(ask) || typeof ask.method !== "string") return null;
      const method = ask.method;
      bulb.asked.push(method);
      const params = isObject(ask.params) ? ask.params : {};
      if (method === "getPilot") return JSON.stringify({ method, env: "pro", result: { mac, rssi: -60, src: "", sceneId: 0, ...bulb.pilot } });
      if (method === "getSystemConfig") return JSON.stringify({ method, env: "pro", result: { mac, moduleName: "ESP01_SHRGB1C_31", fwVersion: "1.30.0" } });
      if (method !== "setPilot") return JSON.stringify({ method, env: "pro", error: notFound });
      const { state, dimming, temp, r, g, b } = params;
      const colours = [r, g, b].filter((part) => part !== undefined);
      const good = (state === undefined || typeof state === "boolean") && (dimming === undefined || between(dimming, 10, 100)) && (temp === undefined || between(temp, 2200, 6500)) && colours.every((part) => between(part, 0, 255)) && !(temp !== undefined && colours.length > 0) && Object.keys(params).length > 0;
      if (!good) return JSON.stringify({ method, env: "pro", error: badParams });
      const next: PretendPilot = { ...bulb.pilot };
      if (typeof state === "boolean") next.state = state;
      else next.state = true;
      if (between(dimming, 10, 100)) next.dimming = dimming;
      if (between(temp, 2200, 6500)) {
        next.temp = temp;
        delete next.r;
        delete next.g;
        delete next.b;
      }
      if (colours.length > 0) {
        delete next.temp;
        next.r = between(r, 0, 255) ? r : 0;
        next.g = between(g, 0, 255) ? g : 0;
        next.b = between(b, 0, 255) ? b : 0;
      }
      bulb.pilot = next;
      return JSON.stringify({ method, env: "pro", result: { success: true } });
    },
  };
  return bulb;
}

export function pretendWiz(start: Readonly<Record<string, PretendPilot>> = {}): { ask: WizAsk; bulbs: Map<string, PretendBulb>; unplug(host: string, out?: boolean): void } {
  const bulbs = new Map<string, PretendBulb>();
  const out = new Set<string>();
  const bulbAt = (host: string): PretendBulb => {
    const found = bulbs.get(host) ?? pretendBulb(`a8bb50${String(bulbs.size + 1).padStart(6, "0")}`, start[host]);
    bulbs.set(host, found);
    return found;
  };
  for (const host of Object.keys(start)) bulbAt(host);
  return {
    bulbs,
    unplug: (host, gone = true) => void (gone ? out.add(host) : out.delete(host)),
    async ask(host, message) {
      if (out.has(host)) return null;
      const text = bulbAt(host).answer(JSON.stringify(message));
      return text === null ? null : (JSON.parse(text) as Record<string, unknown>);
    },
  };
}

export async function bulbOnUdp(address: string, port: number, bulb: PretendBulb = pretendBulb(), reply: (text: string) => Buffer | null = (text) => Buffer.from(text)): Promise<{ bulb: PretendBulb; socket: Socket; heard: number[]; quiet(on: boolean): void; close(): Promise<void> }> {
  const socket = createSocket("udp4");
  const heard: number[] = [];
  let silent = false;
  socket.on("message", (data, from) => {
    heard.push(data.byteLength);
    if (silent) return;
    const text = bulb.answer(data.toString("utf8"));
    const sent = text === null ? null : reply(text);
    if (sent !== null) socket.send(sent, from.port, from.address);
  });
  await new Promise<void>((done) => socket.bind(port, address, done));
  return { bulb, socket, heard, quiet: (on) => void (silent = on), close: () => new Promise((done) => socket.close(() => done())) };
}
