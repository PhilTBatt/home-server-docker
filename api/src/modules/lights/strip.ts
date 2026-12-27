import { cappedJson } from "../../capped.js";
import { blinkEffect, flashColours, solidEffect, statePath, waitMs, type Lights, type Rgb, type WledBody } from "../wled/lights.js";
import { turnsOn, type LightAdapter, type LightChange, type LightState } from "./adapter.js";
import { colourOf, otherColour, palette, whiteOf, whiteWarmthOf } from "./palette.js";

export const mostStateBytes = 64 * 1024;
export const quickTenths = 4;

export type Seen = { on: boolean; bri: number; colour: Rgb };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function byte(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 255;
}

export function readStripState(reply: unknown): Seen | null {
  if (!isObject(reply) || typeof reply.on !== "boolean" || !byte(reply.bri) || !Array.isArray(reply.seg)) return null;
  const first: unknown = reply.seg[0];
  if (!isObject(first) || !Array.isArray(first.col)) return null;
  const colour: unknown = first.col[0];
  if (!Array.isArray(colour) || colour.length < 3 || colour.length > 4 || !colour.every(byte)) return null;
  return { on: reply.on, bri: reply.bri, colour: [colour[0], colour[1], colour[2]] };
}

export function flashOn(reply: unknown): boolean {
  const seen = readStripState(reply);
  if (seen === null || (reply as { seg: { fx?: unknown }[] }).seg[0].fx !== blinkEffect) return false;
  return Object.values(flashColours).some((colour) => colour.every((part, i) => part === seen.colour[i]));
}

export function seenOf(body: WledBody): Seen {
  return { on: body.on, bri: body.bri ?? 128, colour: body.seg?.[0]?.col[0] ?? whiteOf(50) };
}

export function percentOf(bri: number): number {
  return Math.min(100, Math.max(1, Math.round((bri / 255) * 100)));
}

export function briOf(percent: number): number {
  return Math.min(255, Math.max(1, Math.round((percent / 100) * 255)));
}

export function stateOf(seen: Seen): LightState {
  const colour = colourOf(seen.colour);
  const warmth = colour === null ? whiteWarmthOf(seen.colour) : null;
  return { on: seen.on, brightness: percentOf(seen.bri), warmth, colour: colour ?? (warmth === null ? otherColour : null) };
}

export function stripBody(base: Seen, change: LightChange, tenths = quickTenths): WledBody {
  const colour = change.colour !== undefined ? palette[change.colour] : change.warmth !== undefined ? whiteOf(change.warmth) : base.colour;
  return { on: turnsOn(change) ?? base.on, bri: change.brightness === undefined ? Math.max(1, base.bri) : briOf(change.brightness), tt: tenths, seg: [{ id: 0, col: [colour], fx: solidEffect }] };
}

export function createStripLight(options: { url: string; lights: Lights; fetcher?: typeof fetch; waitMs?: number; under?: () => Seen | null }): LightAdapter {
  const fetcher = options.fetcher ?? fetch;
  const address = `${options.url}${statePath}`;

  async function seen(): Promise<Seen | null> {
    try {
      const response = await fetcher(address, { redirect: "error", signal: AbortSignal.timeout(options.waitMs ?? waitMs) });
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        return null;
      }
      const reply = await cappedJson(response, mostStateBytes);
      return flashOn(reply) ? seenOf(options.lights.resting()) : readStripState(reply);
    } catch {
      return null;
    }
  }

  return {
    kind: "strip",
    async read() {
      const now = options.under?.() ?? (await seen());
      return now === null ? null : stateOf(now);
    },
    async set(change) {
      const base = options.lights.held() ? seenOf(options.lights.resting()) : (options.under?.() ?? (await seen()) ?? seenOf(options.lights.resting()));
      return await options.lights.hold(stripBody(base, change));
    },
  };
}
