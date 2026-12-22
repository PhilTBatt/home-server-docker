import { digestHeader, digestParts } from "./relay.js";
import { sensorPath } from "./sensor.js";

export const pretendOpenerHost = "192.168.1.60";
export const pretendSensorHost = "192.168.1.61";
export const pretendRealm = "shelly1g4-000000000000";

export type PretendAnswer = { status: number; body?: unknown; headers?: Record<string, string> };
export type PretendDoor = {
  answer(host: string, path: string, query: URLSearchParams, at: number, authorization?: string): PretendAnswer | "gone";
  fetcher: typeof fetch;
  held(): boolean;
  position(): number;
  dog(here: boolean): void;
  pushedOpen(): void;
  sensorGone(gone: boolean): void;
  sensorSays(body: unknown): void;
  openerGone(gone: boolean): void;
  openerHangs(hangs: boolean): void;
  relayPower(on: boolean): void;
  timerStays(stays: boolean): void;
  ownStops(): number;
  asked: string[];
};

export function pretendDoor(options: { now: () => Date; opener?: string; sensor?: string; travelMs?: number; password?: string; dogAt?: (at: number) => boolean } = { now: () => new Date() }): PretendDoor {
  const opener = options.opener ?? pretendOpenerHost;
  const sensor = options.sensor ?? pretendSensorHost;
  const travelMs = options.travelMs ?? 4000;
  let on = false;
  let leaseUntil: number | null = null;
  let position = 1;
  let last: number | null = null;
  let dogHere = false;
  let sensorGone = false;
  let sensorBody: unknown;
  let openerGone = false;
  let openerHangs = false;
  let powered = true;
  let timerStays = false;
  let ownStops = 0;
  let nonce = 0;
  const asked: string[] = [];
  const dogNow = (at: number) => dogHere || options.dogAt?.(at) === true;

  function advance(at: number): void {
    let from = last ?? at;
    while (from < at) {
      if (leaseUntil !== null && leaseUntil <= from) {
        on = !on;
        leaseUntil = null;
      }
      const to = leaseUntil !== null && leaseUntil < at ? leaseUntil : at;
      const blocked = on && position > 0 && dogNow(from);
      if (blocked && position < 1) ownStops++;
      position = Math.min(1, Math.max(0, position + ((!on || blocked ? 1 : -1) * (to - from)) / travelMs));
      from = to;
    }
    if (leaseUntil !== null && leaseUntil <= at) {
      on = !on;
      leaseUntil = null;
    }
    last = at;
  }

  function relay(path: string, query: URLSearchParams, at: number, authorization: string | undefined): PretendAnswer {
    if (path === "/shelly") return { status: 200, body: { gen: 2, auth_en: options.password !== undefined } };
    if (options.password !== undefined) {
      const uri = `${path}?${query.toString()}`;
      const cnonce = /cnonce="([0-9a-f]{1,64})"/.exec(authorization ?? "");
      const parts = { realm: pretendRealm, nonce: `n${nonce}` };
      if (authorization === undefined || cnonce === null || authorization !== digestHeader(parts, options.password, uri, cnonce[1])) {
        nonce++;
        return { status: 401, headers: { "www-authenticate": `Digest qop="auth", realm="${pretendRealm}", nonce="n${nonce}", algorithm=SHA-256` } };
      }
    }
    if (query.get("id") !== "0") return { status: 400, body: { code: -105, message: "Argument 'id', value not found!" } };
    advance(at);
    if (path === "/rpc/Switch.GetStatus") return { status: 200, body: { id: 0, source: "http", output: on, temperature: { tC: 30.1, tF: 86.2 } } };
    if (path !== "/rpc/Switch.Set") return { status: 404, body: { code: 404, message: "No handler" } };
    const want = query.get("on");
    const after = query.get("toggle_after");
    if ((want !== "true" && want !== "false") || (after !== null && !/^\d{1,4}$/.test(after))) return { status: 400, body: { code: -103, message: "Invalid argument" } };
    const was = on;
    on = want === "true";
    if (on || !timerStays) leaseUntil = after === null ? null : at + Number(after) * 1000;
    return { status: 200, body: { was_on: was } };
  }

  function answer(host: string, path: string, query: URLSearchParams, at: number, authorization?: string): PretendAnswer | "gone" {
    asked.push(`${host}${path}${query.size === 0 ? "" : `?${query.toString()}`}`);
    if (host === sensor) {
      if (sensorGone) return "gone";
      if (path !== sensorPath) return { status: 404, body: {} };
      advance(at);
      return { status: 200, body: sensorBody === undefined ? { clear: !dogNow(at), shut: position === 0 } : sensorBody };
    }
    if (host !== opener) return { status: 404, body: {} };
    if (openerGone || !powered) return "gone";
    return relay(path, query, at, authorization);
  }

  return {
    answer,
    fetcher: async (input, init) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      const authorization = new Headers(init?.headers).get("authorization") ?? undefined;
      if (url.host === opener && openerHangs) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("timed out")), { once: true });
        });
      }
      const reply = answer(url.host, url.pathname, url.searchParams, options.now().getTime(), authorization);
      if (reply === "gone") throw new TypeError("fetch failed");
      return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status, headers: { "content-type": "application/json", ...reply.headers } });
    },
    held: () => (advance(options.now().getTime()), !on),
    position: () => (advance(options.now().getTime()), position),
    dog: (here) => {
      advance(options.now().getTime());
      dogHere = here;
    },
    pushedOpen: () => {
      advance(options.now().getTime());
      position = 1;
    },
    sensorGone: (gone) => void (sensorGone = gone),
    sensorSays: (body) => void (sensorBody = body),
    openerGone: (gone) => void (openerGone = gone),
    openerHangs: (hangs) => void (openerHangs = hangs),
    relayPower: (up) => {
      advance(options.now().getTime());
      powered = up;
      on = false;
      leaseUntil = null;
    },
    timerStays: (stays) => void (timerStays = stays),
    ownStops: () => ownStops,
    asked,
  };
}

const lab = pretendDoor({ now: () => new Date(), dogAt: (at) => Math.floor(at / 1000) % 60 >= 50 });

export function labDoor(ask: { host: string; path: string; query: URLSearchParams }, now: Date): { status: number; body?: unknown } {
  const reply = lab.answer(ask.host, ask.path, ask.query, now.getTime());
  return reply === "gone" ? { status: 404, body: {} } : { status: reply.status, body: reply.body };
}
