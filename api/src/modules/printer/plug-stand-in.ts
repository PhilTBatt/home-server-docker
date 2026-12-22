import { createHash } from "node:crypto";
import type { Plug, PlugReading } from "./plug-settings.js";

export type StandInPlugOptions = { now: () => number; password?: string; idleWatts?: number; on?: boolean };
export type PlugAsk = { method: string; path: string; query: URLSearchParams; authorization?: string | null };
export type PlugAnswer = { status: number; body?: unknown; headers?: Record<string, string> };
export type StandInPlug = {
  plug: Plug;
  answer(ask: PlugAsk): PlugAnswer;
  fetcher(url: string, init?: { method?: string; headers?: Record<string, string> }): Promise<Response>;
  draw(watts: number): void;
  switch(on: boolean): void;
  break(how: "none" | "silent" | "odd" | "huge"): void;
  reading(): PlugReading;
  seen: { reads: number; sets: boolean[]; refused: number };
};

export const standInRealm = "shellyplusplugs-000000000000";
export const standInNonce = "5f0e1d2c3b4a";
export const standInIdleWatts = 6;

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export function createStandInPlug(options: StandInPlugOptions): StandInPlug {
  const seen: StandInPlug["seen"] = { reads: 0, sets: [], refused: 0 };
  let on = options.on ?? true;
  let watts = options.idleWatts ?? standInIdleWatts;
  let energy = 0;
  let at = options.now();
  let broken: "none" | "silent" | "odd" | "huge" = "none";

  function settle(): void {
    const now = options.now();
    if (on && now > at) energy += (watts * (now - at)) / 3_600_000;
    at = now;
  }

  function reading(): PlugReading {
    settle();
    return { on, watts: on ? watts : 0, energyWh: Math.round(energy * 1000) / 1000 };
  }

  function allowed(ask: PlugAsk): boolean {
    if (options.password === undefined) return true;
    const header = ask.authorization ?? "";
    const field = (name: string) => new RegExp(`${name}="?([^",]+)"?`).exec(header)?.[1] ?? "";
    const uri = `${ask.path}${[...ask.query].length === 0 ? "" : `?${ask.query.toString()}`}`;
    const ha1 = sha256(`admin:${standInRealm}:${options.password}`);
    const expected = sha256(`${ha1}:${standInNonce}:${field("nc")}:${field("cnonce")}:auth:${sha256(`${ask.method}:${field("uri")}`)}`);
    return header.startsWith("Digest ") && field("nonce") === standInNonce && field("realm") === standInRealm && decodeURIComponent(field("uri")) === decodeURIComponent(uri) && field("response") === expected;
  }

  function answer(ask: PlugAsk): PlugAnswer {
    if (ask.method !== "GET") return { status: 404, body: { code: 404, message: "No handler" } };
    if (ask.path === "/shelly" || ask.path === "/rpc/Shelly.GetDeviceInfo") return { status: 200, body: { id: standInRealm, model: "SNPL-00112UK", gen: 2, auth_en: options.password !== undefined } };
    if (!["/rpc/Switch.GetStatus", "/rpc/Switch.Set", "/rpc/Switch.Toggle", "/rpc/Switch.GetConfig"].includes(ask.path)) return { status: 404, body: { code: 404, message: "No handler" } };
    if (!allowed(ask)) {
      seen.refused += 1;
      return { status: 401, headers: { "www-authenticate": `Digest qop="auth", realm="${standInRealm}", nonce="${standInNonce}", algorithm=SHA-256` } };
    }
    if (ask.query.get("id") !== "0") return { status: 500, body: { code: -105, message: "Argument 'id', value not found!" } };
    if (ask.path === "/rpc/Switch.GetStatus") {
      seen.reads += 1;
      const now = reading();
      if (broken === "odd") return { status: 200, body: { id: 0, output: "yes", apower: now.watts } };
      if (broken === "huge") return { status: 200, body: { id: 0, pad: "x".repeat(64 * 1024) } };
      return { status: 200, body: { id: 0, source: "http", output: now.on, apower: now.watts, voltage: 239.8, current: Math.round((now.watts / 239.8) * 1000) / 1000, freq: 50, aenergy: { total: now.energyWh, by_minute: [0, 0, 0], minute_ts: Math.floor(options.now() / 1000) }, temperature: { tC: 33.3, tF: 91.9 } } };
    }
    if (ask.path === "/rpc/Switch.Set") {
      const to = ask.query.get("on");
      if (to !== "true" && to !== "false") return { status: 500, body: { code: -103, message: "Missing required argument 'on'!" } };
      settle();
      const was = on;
      on = to === "true";
      seen.sets.push(on);
      return { status: 200, body: { was_on: was } };
    }
    if (ask.path === "/rpc/Switch.Toggle") {
      settle();
      const was = on;
      on = !on;
      seen.sets.push(on);
      return { status: 200, body: { was_on: was } };
    }
    if (ask.path === "/rpc/Switch.GetConfig") return { status: 200, body: { id: 0, name: null, initial_state: "restore_last", auto_on: false, auto_off: false } };
    return { status: 404, body: { code: 404, message: "No handler" } };
  }

  return {
    seen,
    answer,
    reading,
    draw(next) {
      settle();
      watts = next;
    },
    switch(next) {
      settle();
      on = next;
    },
    break(how) {
      broken = how;
    },
    async fetcher(url, init) {
      if (broken === "silent") throw new Error("no answer");
      const address = new URL(url);
      const reply = answer({ method: init?.method ?? "GET", path: address.pathname, query: address.searchParams, authorization: init?.headers?.authorization ?? null });
      return new Response(reply.body === undefined ? "" : JSON.stringify(reply.body), { status: reply.status, headers: { "content-type": "application/json", ...(reply.headers ?? {}) } });
    },
    plug: {
      async read() {
        if (broken !== "none") throw new Error("no answer");
        seen.reads += 1;
        return reading();
      },
      async set(next) {
        if (broken !== "none") throw new Error("no answer");
        settle();
        on = next;
        seen.sets.push(next);
      },
    },
  };
}
