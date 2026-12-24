import type { RawBody } from "../wled/lights.js";

export type StripSegment = { id: number; start: number; stop: number; len: number; grp: number; spc: number; of: number; on: boolean; frz: boolean; bri: number; cct: number; col: number[][]; fx: number; sx: number; ix: number; pal: number; sel: boolean; rev: boolean; mi: boolean };
export type StripState = { on: boolean; bri: number; transition: number; ps: number; pl: number; nl: { on: boolean; dur: number; mode: number; tbri: number; rem: number }; udpn: { send: boolean; recv: boolean }; lor: number; mainseg: number; seg: StripSegment[] };
export type StripAsk = { method: "GET" | "POST"; body: RawBody | null };
export type Failing = "reads" | "sends" | "answers" | "all";
export type PretendStrip = { fetcher: typeof fetch; state(): StripState; set(change: Partial<Pick<StripState, "on" | "bri" | "pl" | "ps" | "nl">> & { seg?: Partial<StripSegment> }): void; passedOn(): number; asks: StripAsk[]; posts(): RawBody[]; fail(what: Failing | null): void; answer(text: string | null): void };

export const recordedState: StripState = {
  on: true,
  bri: 128,
  transition: 7,
  ps: -1,
  pl: -1,
  nl: { on: false, dur: 60, mode: 1, tbri: 0, rem: -1 },
  udpn: { send: false, recv: true },
  lor: 0,
  mainseg: 0,
  seg: [{ id: 0, start: 0, stop: 60, len: 60, grp: 1, spc: 0, of: 0, on: true, frz: false, bri: 255, cct: 127, col: [[95, 212, 244, 0], [0, 0, 0, 0], [0, 0, 0, 0]], fx: 0, sx: 128, ix: 128, pal: 0, sel: true, rev: false, mi: false }],
};

export function pretendStrip(first: StripState = recordedState): PretendStrip {
  let state: StripState = structuredClone(first);
  let failing: Failing | null = null;
  let fixed: string | null = null;
  const white = first.seg[0].col[0].length === 4;
  let passed = 0;
  const asks: StripAsk[] = [];

  function take(body: RawBody): void {
    const part = body.seg?.find((one) => one.id === 0);
    const seg = state.seg.map((one) => (one.id !== 0 || part === undefined ? one : { ...one, col: one.col.map((had, i) => (part.col[i] === undefined ? had : white ? [part.col[i][0], part.col[i][1], part.col[i][2], part.col[i][3] ?? 0] : [part.col[i][0], part.col[i][1], part.col[i][2]])), fx: part.fx, sx: part.sx ?? one.sx, ix: part.ix ?? one.ix, pal: part.pal ?? one.pal }));
    const fading = state.nl.on && state.nl.mode === 1;
    const next = { ...state, on: body.on, bri: fading ? state.bri : (body.bri ?? state.bri), pl: part === undefined ? state.pl : -1, seg };
    const changed = JSON.stringify(next) !== JSON.stringify(state);
    if (changed && state.udpn.send && body.udpn?.nn !== true) passed++;
    state = changed ? { ...next, ps: body.pd ?? -1 } : next;
  }

  const fetcher = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const method = init?.method === "POST" ? "POST" : "GET";
    if (url.pathname !== "/json/state") return new Response("", { status: 404 });
    const body = method === "POST" ? (JSON.parse(String(init?.body)) as RawBody) : null;
    asks.push({ method, body });
    if (failing === "all" || (failing === "reads" && method === "GET") || (failing === "sends" && method === "POST")) throw new TypeError("fetch failed");
    if (body !== null) {
      take(body);
      if (failing === "answers") throw new TypeError("fetch failed");
      return new Response('{"success":true}', { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(fixed ?? JSON.stringify(state), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;

  return {
    fetcher,
    state: () => structuredClone(state),
    set(change) {
      const { seg, ...top } = change;
      state = { ...state, ...top, seg: state.seg.map((one) => (one.id === 0 && seg !== undefined ? { ...one, ...seg } : one)) };
    },
    passedOn: () => passed,
    asks,
    posts: () => asks.flatMap((one) => (one.body === null ? [] : [one.body])),
    fail(what) {
      failing = what;
    },
    answer(text) {
      fixed = text;
    },
  };
}
