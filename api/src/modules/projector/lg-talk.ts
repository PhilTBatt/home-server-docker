import { openLgSocket, type LgConnect, type SocketMiss } from "./lg-socket.js";

export const lgPermissions = ["LAUNCH", "LAUNCH_WEBAPP", "CONTROL_POWER", "CONTROL_TV_SCREEN", "READ_POWER_STATE", "READ_NETWORK_STATE"] as const;

export const lgUris = {
  systemInfo: "ssap://system/getSystemInfo",
  power: "ssap://com.webos.service.tvpower/power/getPowerState",
  network: "ssap://com.webos.service.connectionmanager/getinfo",
  off: "ssap://system/turnOff",
  on: "ssap://system/turnOn",
  screenOn: "ssap://com.webos.service.tvpower/power/turnOnScreen",
  open: "ssap://system.launcher/open",
  launch: "ssap://com.webos.applicationManager/launch",
} as const;

export const browserApp = "com.webos.app.browser";
export const mostRepliesHeld = 32;

export type LgReply = { type: "hello" | "response" | "registered" | "error"; payload: Record<string, unknown>; code: number | null };
export type LgAsked = { next(ms: number): Promise<LgReply | null> };
export type LgTalk = {
  cert: string;
  say(type: "hello" | "register" | "request" | "subscribe", uri: string | null, payload: Record<string, unknown>): LgAsked;
  closed(): boolean;
  close(): void;
};
export type LgScreen = "on" | "screen off" | "standby";

const replyTypes = new Set(["hello", "response", "registered", "error"]);
const keyPattern = /^[\x21-\x7e]{8,200}$/;
const macPattern = /^[0-9a-f]{2}(?:[:-][0-9a-f]{2}){5}$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readLgReply(text: string): { id: string; reply: LgReply } | null {
  let said: unknown;
  try {
    said = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(said) || typeof said.type !== "string" || !replyTypes.has(said.type) || typeof said.id !== "string") return null;
  const code = typeof said.error === "string" ? /^(\d{3})\b/.exec(said.error) : null;
  return { id: said.id, reply: { type: said.type as LgReply["type"], payload: isObject(said.payload) ? said.payload : {}, code: code === null ? null : Number(code[1]) } };
}

export function registration(key: string | null): Record<string, unknown> {
  return { forcePairing: false, pairingType: "PROMPT", ...(key === null ? {} : { "client-key": key }), manifest: { manifestVersion: 1, appVersion: "1.0", permissions: [...lgPermissions] } };
}

export function took(reply: LgReply | null): boolean {
  return reply !== null && reply.type === "response" && reply.payload.returnValue !== false;
}

export function keyIn(reply: LgReply): string | null {
  const key = reply.payload["client-key"];
  return reply.type === "registered" && typeof key === "string" && keyPattern.test(key) ? key : null;
}

export function prompting(reply: LgReply): boolean {
  return reply.type === "response" && typeof reply.payload.pairingType === "string";
}

export function isLgKey(value: unknown): value is string {
  return typeof value === "string" && keyPattern.test(value);
}

export function isMac(value: unknown): value is string {
  return typeof value === "string" && macPattern.test(value) && !/^(?:00[:-]){5}00$|^(?:ff[:-]){5}ff$/.test(value);
}

export function macsIn(payload: Record<string, unknown>): string[] {
  const found = [payload.wiredInfo, payload.wifiInfo].flatMap((one) => (isObject(one) && typeof one.macAddress === "string" ? [one.macAddress.toLowerCase().replace(/-/g, ":")] : []));
  return [...new Set(found.filter(isMac))];
}

export function screenOf(reply: LgReply | null): LgScreen | null {
  if (reply === null || !took(reply) || typeof reply.payload.state !== "string") return null;
  const { state, processing } = reply.payload;
  if (typeof processing === "string" && /power off|active standby|suspend/i.test(processing)) return "standby";
  if (state === "Active" || state === "Screen Saver") return "on";
  if (state === "Screen Off") return "screen off";
  return ["Active Standby", "Suspend", "Power Off"].includes(state) ? "standby" : null;
}

export async function openLgTalk(options: { host: string; pin: string | null; waitMs: number; port?: number; connect?: LgConnect }): Promise<{ ok: true; talk: LgTalk } | { ok: false; why: SocketMiss }> {
  const asked = new Map<string, { held: LgReply[]; give: ((reply: LgReply | null) => void) | null }>();
  let count = 0;
  const opened = await openLgSocket({
    ...options,
    events: {
      text(message) {
        const read = readLgReply(message);
        const one = read === null ? undefined : asked.get(read.id);
        if (read === null || one === undefined) return;
        if (one.give !== null) one.give(read.reply);
        else if (one.held.length < mostRepliesHeld) one.held.push(read.reply);
      },
      closed() {
        for (const one of asked.values()) one.give?.(null);
      },
    },
  });
  if (!opened.ok) return opened;
  const { socket } = opened;
  return {
    ok: true,
    talk: {
      cert: socket.cert,
      closed: () => socket.closed(),
      close() {
        socket.close();
        for (const one of asked.values()) one.give?.(null);
      },
      say(type, uri, payload) {
        const id = `hub-${count++}`;
        const one: { held: LgReply[]; give: ((reply: LgReply | null) => void) | null } = { held: [], give: null };
        asked.set(id, one);
        socket.send(JSON.stringify({ id, type, ...(uri === null ? {} : { uri }), payload }));
        return {
          next(ms) {
            const first = one.held.shift();
            if (first !== undefined) return Promise.resolve(first);
            if (socket.closed() || ms <= 0) return Promise.resolve(null);
            return new Promise((resolve) => {
              const timer = setTimeout(() => one.give?.(null), ms);
              one.give = (reply) => {
                clearTimeout(timer);
                one.give = null;
                resolve(reply);
              };
            });
          },
        };
      },
    },
  };
}

export async function greet(talk: LgTalk, ms: () => number): Promise<LgReply | null> {
  const hello = await talk.say("hello", null, {}).next(ms());
  await talk.say("request", lgUris.systemInfo, {}).next(ms());
  return hello;
}
