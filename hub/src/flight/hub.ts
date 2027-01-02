import { keyUntilSaved, saveAnswered, saveKeyHeader } from "../../save-key.js";
import type { Film } from "./film.js";
import { packed, unpacked } from "./film.js";
import type { Measured, Point, Sums, View } from "./measure.js";
import { lockedWords, lostWords, oddWords, offlineWords } from "./words.js";

export type Sizes = { name: string; length: number | null; span: number | null; weight: number | null; balance: number | null };
export type Craft = Sizes & { id: string; note: string };
export type Launch = { by: "hand" | "launcher"; pull: number | null; angle: number | null };
export type NewFlight = { at: string; craft: Sizes | null; craftId: string | null; note: string; view: View; launch: Launch; fps: number; landing: number; path: Point[]; sums: Sums };
export type Flight = Omit<NewFlight, "path"> & { id: string; savedAt: string; film: { frames: number; width: number; height: number; bytes: number } | null };
export type WholeFlight = Flight & { path: Point[] };
export type Kept = { crafts: Craft[]; flights: Flight[]; damaged?: boolean };
export type Answer<T> = { ok: true; value: T } | { ok: false; words: string };

const root = "/api/flights";

function whyNot(status: number, said: unknown): string {
  if (status === 401) return lostWords;
  if (status === 423) return lockedWords;
  const words = typeof said === "object" && said !== null ? (said as { error?: unknown }).error : null;
  return typeof words === "string" && words !== "" ? `${words.replace(/\.$/, "")}.` : oddWords;
}

async function ask<T>(path: string, init: RequestInit, read: (response: Response) => Promise<T>, send: typeof fetch): Promise<Answer<T> & { answered: boolean }> {
  let response: Response;
  try {
    response = await send(`${root}${path}`, { cache: "no-store", ...init });
  } catch {
    return { ok: false, words: offlineWords, answered: false };
  }
  if (!response.ok) return { ok: false, words: whyNot(response.status, await response.json().catch(() => null)), answered: response.status < 500 };
  try {
    return { ok: true, value: await read(response), answered: true };
  } catch {
    return { ok: false, words: oddWords, answered: false };
  }
}

const json = (method: string, body: unknown, more: Record<string, string> = {}): RequestInit => ({ method, headers: { "Content-Type": "application/json", ...more }, body: JSON.stringify(body) });
const near = (value: number, places: number): number => Number(value.toFixed(places)) + 0;
const nearly = (value: number | null, places: number): number | null => (value === null || !Number.isFinite(value) ? null : near(value, places));

export const mostPoints = 400;

export function thinned(path: readonly Point[], most = mostPoints): Point[] {
  if (path.length <= most) return [...path];
  return Array.from({ length: most }, (_, n) => path[Math.round((n * (path.length - 1)) / (most - 1))]);
}

export function tidy(measured: Measured): Pick<NewFlight, "path" | "sums"> {
  const path = thinned(measured.path).map(([t, x, y, z, nose]): Point => [near(t, 4), near(x, 3), near(y, 3), nearly(z, 3), nearly(nose, 1)]);
  const s = measured.sums;
  return {
    path,
    sums: { distance: near(s.distance, 3), air: near(s.air, 3), speed: near(s.speed, 2), angle: nearly(s.angle, 1), release: near(s.release, 3), top: near(s.top, 3), glide: nearly(s.glide, 2), steepest: nearly(s.steepest, 1), dropAt: nearly(s.dropAt, 3), landSpeed: nearly(s.landSpeed, 2), spread: nearly(s.spread, 3) },
  };
}

export function createFlightsHub(send: typeof fetch = (...all) => fetch(...all)) {
  const add = async <T>(path: string, body: unknown, pick: string): Promise<Answer<T>> => {
    const save = `${path} ${JSON.stringify(body)}`;
    const out = await ask(path, json("POST", body, { [saveKeyHeader]: keyUntilSaved(save) }), async (response) => ((await response.json()) as Record<string, T>)[pick], send);
    if (out.answered) saveAnswered(save);
    return out;
  };
  return {
    list: () => ask("", {}, async (response) => (await response.json()) as Kept, send),
    flight: (id: string) => ask(`/${id}`, {}, async (response) => ((await response.json()) as { flight: WholeFlight }).flight, send),
    save: (flight: NewFlight) => add<WholeFlight>("", flight, "flight"),
    note: (id: string, note: string) => ask(`/${id}`, json("PATCH", { note }), async (response) => ((await response.json()) as { flight: WholeFlight }).flight, send),
    remove: (id: string) => ask(`/${id}`, { method: "DELETE" }, async () => true, send),
    saveFilm: (id: string, film: Film) => ask(`/${id}/film`, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: packed(film) as Uint8Array<ArrayBuffer> }, async () => true, send),
    film: (id: string) =>
      ask(`/${id}/film`, {}, async (response) => {
        const film = unpacked(new Uint8Array(await response.arrayBuffer()));
        if (film === null) throw new Error("Not a film.");
        return film;
      }, send),
    addCraft: (craft: Omit<Craft, "id">) => add<Craft>("/crafts", craft, "craft"),
    changeCraft: (id: string, craft: Omit<Craft, "id">) => ask(`/crafts/${id}`, json("PUT", craft), async (response) => ((await response.json()) as { craft: Craft }).craft, send),
    removeCraft: (id: string) => ask(`/crafts/${id}`, { method: "DELETE" }, async () => true, send),
  };
}
export type FlightsHub = ReturnType<typeof createFlightsHub>;

export const sizesOf = (craft: Craft): Sizes => ({ name: craft.name, length: craft.length, span: craft.span, weight: craft.weight, balance: craft.balance });

export function csvOf(flight: Pick<WholeFlight, "path" | "view">): string {
  const rows = flight.path.map((point) => point.map((value) => (value === null ? "" : String(value))).join(","));
  return `seconds,metres forward,metres above floor,metres sideways,nose degrees\n${rows.join("\n")}\n`;
}
