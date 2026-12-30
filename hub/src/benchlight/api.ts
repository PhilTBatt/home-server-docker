import { askHub, isObject, type Ask } from "../benchcam/api.js";
import { oddWords } from "../benchcam/page-words.js";
import type { Screen, ScreenHere, Show } from "./types.js";

export type Trouble = { words: string; login: boolean };
export type Polled = { kind: "show"; seq: number; show: Show } | { kind: "gone" } | ({ kind: "trouble" } & Trouble);
export type Told = { ok: true; seq: number; screen: ScreenHere | null } | ({ ok: false } & Trouble);
export type Painted = { ok: true; shown: boolean; screen: ScreenHere | null } | ({ ok: false } & Trouble);
export type ScreenAsk = (id: string, size: Screen, seen: number, signal: AbortSignal) => Promise<Polled>;

export const screenPath = "/api/benchlight/screen";
export const showPath = "/api/benchlight/show";
export const shownPath = "/api/benchlight/shown";
export const pollMs = 32_000;
export const cantReachWords = "Can't reach the hub. Check this is on the home Wi-Fi.";
export const loggedOutWords = "Your login has run out. Log in on the hub's main page, then come back.";
export const lightOffWords = "Bench light is switched off. It comes on with the bench camera, in Switches.";

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const within = (value: unknown, least: number, most: number): value is number => finite(value) && value >= least && value <= most;
const seqOf = (value: unknown): number | null => (typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null);

export function readShow(value: unknown): Show | null {
  if (!isObject(value)) return null;
  if (value.kind === "ready" || value.kind === "dark") return { kind: value.kind };
  if (value.kind === "dot") return within(value.x, 0, 1) && within(value.y, 0, 1) && within(value.r, 0.002, 0.2) ? { kind: "dot", x: value.x, y: value.y, r: value.r } : null;
  if (value.kind !== "ring" || !Array.isArray(value.points) || value.points.length < 3 || value.points.length > 64) return null;
  const points = value.points.flatMap((one: unknown) => (isObject(one) && within(one.x, -0.5, 1.5) && within(one.y, -0.5, 1.5) ? [{ x: one.x, y: one.y }] : []));
  return points.length === value.points.length ? { kind: "ring", points } : null;
}

export function readScreen(value: unknown): ScreenHere | null {
  return isObject(value) && within(value.width, 100, 8000) && within(value.height, 100, 8000) && finite(value.nth) ? { width: value.width, height: value.height, nth: value.nth } : null;
}

export function troubleOf(reply: { status: number; json: unknown } | null): Trouble {
  if (reply === null) return { words: cantReachWords, login: false };
  if (reply.status === 401) return { words: loggedOutWords, login: true };
  if (reply.status === 404) return { words: lightOffWords, login: false };
  const said = isObject(reply.json) && typeof reply.json.error === "string" ? reply.json.error.trim().slice(0, 200) : "";
  return { words: said === "" ? oddWords : /[.!?]$/.test(said) ? said : `${said}.`, login: false };
}

const good = (status: number): boolean => status >= 200 && status <= 299;

export function createLightHub(ask: Ask = askHub) {
  return {
    async show(show: Show): Promise<Told> {
      const reply = await ask("POST", showPath, { show });
      if (reply === null || !good(reply.status)) return { ok: false, ...troubleOf(reply) };
      const seq = isObject(reply.json) ? seqOf(reply.json.seq) : null;
      return seq === null || !isObject(reply.json) ? { ok: false, words: oddWords, login: false } : { ok: true, seq, screen: readScreen(reply.json.screen) };
    },
    async shown(seq: number): Promise<Painted> {
      const reply = await ask("POST", shownPath, { seq });
      if (reply === null || !good(reply.status)) return { ok: false, ...troubleOf(reply) };
      return isObject(reply.json) ? { ok: true, shown: reply.json.shown === true, screen: readScreen(reply.json.screen) } : { ok: false, words: oddWords, login: false };
    },
  };
}

export type LightHub = ReturnType<typeof createLightHub>;

export async function askScreen(id: string, size: Screen, seen: number, signal: AbortSignal): Promise<Polled> {
  const late = new AbortController();
  const stop = () => late.abort();
  const timer = setTimeout(stop, pollMs);
  signal.addEventListener("abort", stop);
  if (signal.aborted) stop();
  try {
    const response = await fetch(screenPath, { method: "POST", credentials: "same-origin", cache: "no-store", signal: late.signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ id, width: size.width, height: size.height, seen }) });
    const json: unknown = await response.json().catch(() => null);
    if (!good(response.status)) return { kind: "trouble", ...troubleOf({ status: response.status, json }) };
    if (isObject(json) && json.gone === true) return { kind: "gone" };
    const seq = isObject(json) ? seqOf(json.seq) : null;
    const show = isObject(json) ? readShow(json.show) : null;
    return seq === null || show === null ? { kind: "trouble", words: oddWords, login: false } : { kind: "show", seq, show };
  } catch {
    return { kind: "trouble", ...troubleOf(null) };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}

export function leaveReady(): void {
  void fetch(showPath, { method: "POST", credentials: "same-origin", cache: "no-store", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ show: { kind: "ready" } }) }).catch(() => undefined);
}
