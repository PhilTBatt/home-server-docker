import { isDeepStrictEqual } from "node:util";
import { cappedJson } from "../../capped.js";
import { stateColour, type GlowState } from "../wall/glow.js";
import { backMostTries, backRetryMs, blinkEffect, flashColours, rainbowEffect, solidEffect, statePath, waitMs, type Later, type Lights, type LightsLog, type RawBody, type Rgb, type StripParts } from "../wled/lights.js";
import { sameLook, type JarvisLight, type JarvisLook } from "./light.js";

export type Before = { on: boolean; bri: number; col: number[][]; fx: number; sx: number; ix: number; pal: number; ps?: number; busy?: true };
export type Under = { on: boolean; bri: number; colour: Rgb };
export type StripShow = JarvisLight & { under(): Under | null };

export const mostStateBytes = 64 * 1024;
export const mostSegments = 64;
export const breatheEffect = 2;
export const showBri = 200;
export const dimBri = 16;
export const inTenths = 4;
export const outTenths = 7;
export const beatSize = 128;
export const plainPalette = 0;
export const slowBreathSx = 32;
export const quickBeatSx = 255;
export const stateEffects: Record<GlowState, { fx: number; sx: number; low: number }> = {
  listening: { fx: solidEffect, sx: 0, low: 0 },
  thinking: { fx: breatheEffect, sx: slowBreathSx, low: 0.15 },
  speaking: { fx: breatheEffect, sx: quickBeatSx, low: 0.45 },
};

export function breathMs(sx: number): number {
  return 65536 / ((sx >> 3) + 10);
}

export function rgbOf(hex: string): Rgb {
  return [Number.parseInt(hex.slice(1, 3), 16), Number.parseInt(hex.slice(3, 5), 16), Number.parseInt(hex.slice(5, 7), 16)];
}

export const jarvisBlue: Rgb = rgbOf(stateColour);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function byte(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 255;
}

function colour(value: unknown): value is number[] {
  return Array.isArray(value) && value.length >= 3 && value.length <= 4 && value.every(byte);
}

export function readBefore(reply: unknown): Before | "playlist" | null {
  if (!isObject(reply) || typeof reply.on !== "boolean" || !byte(reply.bri) || !Array.isArray(reply.seg) || reply.seg.length < 1 || reply.seg.length > mostSegments) return null;
  if (reply.pl !== undefined && (typeof reply.pl !== "number" || !Number.isInteger(reply.pl) || reply.pl < -1 || reply.pl > 250)) return null;
  const first: unknown = reply.seg[0];
  if (!isObject(first) || (first.id !== undefined && first.id !== 0)) return null;
  if (!Array.isArray(first.col) || first.col.length < 1 || first.col.length > 3 || !first.col.every(colour)) return null;
  if (!byte(first.fx) || !byte(first.sx) || !byte(first.ix) || !byte(first.pal)) return null;
  if (typeof reply.pl === "number" && reply.pl >= 0) return "playlist";
  const busy = (isObject(reply.nl) && reply.nl.on === true) || first.frz === true || first.on === false;
  const preset = byte(reply.ps) && reply.ps >= 1 && reply.ps <= 250 ? { ps: reply.ps } : {};
  return { on: reply.on, bri: reply.bri, col: first.col.map((one) => [...one]), fx: first.fx, sx: first.sx, ix: first.ix, pal: first.pal, ...preset, ...(busy ? { busy } : {}) };
}

export function showBody(look: JarvisLook, most: number | null = null): RawBody {
  const effect = stateEffects[look.state];
  const bri = Math.max(1, Math.min(look.dim ? dimBri : showBri, most ?? 255));
  const low = jarvisBlue.map((part) => Math.round(part * effect.low));
  return { on: true, bri, tt: inTenths, udpn: { nn: true }, seg: [{ id: 0, col: [[...jarvisBlue], low, [0, 0, 0]], fx: effect.fx, sx: effect.sx, ix: beatSize, pal: plainPalette }] };
}

export function backBody(before: Before): RawBody {
  return { on: before.on, bri: Math.max(1, before.bri), tt: outTenths, udpn: { nn: true }, ...(before.ps === undefined ? {} : { pd: before.ps }), seg: [{ id: 0, col: before.col.map((one) => [...one]), fx: before.fx, sx: before.sx, ix: before.ix, pal: before.pal }] };
}

function sameRgb(a: readonly number[], b: readonly number[]): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

export function lookStillOurs(now: Before, sent: RawBody | null, before: Before | null = null): boolean {
  const part = sent?.seg?.[0];
  if (part === undefined || now.fx !== part.fx || !sameRgb(now.col[0], part.col[0])) return false;
  return (now.col[0][3] ?? 0) === (part.col[0][3] ?? 0) && (now.pal === part.pal || now.pal === before?.pal);
}

export function stillOurs(now: Before, sent: RawBody | null, before: Before | null = null): boolean {
  return lookStillOurs(now, sent, before) && now.on && now.bri === sent?.bri;
}

export function withHisChange(before: Before, now: Before, sent: RawBody): Before {
  if (now.on && now.bri === sent.bri) return before;
  return { ...before, on: now.on && before.on, bri: now.bri === sent.bri ? before.bri : now.bri, ps: undefined };
}

export function aFlash(now: Before): boolean {
  return now.fx === blinkEffect && Object.values(flashColours).some((one) => sameRgb(now.col[0], one));
}

export function staysOut(lights: Pick<Lights, "held" | "resting">): boolean {
  const rest = lights.resting();
  return lights.held() ? !rest.on : rest.seg?.[0]?.fx === rainbowEffect;
}

const realLater: Later = (run, ms) => {
  const timer = setTimeout(run, ms);
  timer.unref();
  return () => clearTimeout(timer);
};

export function createStripShow(options: { url: string; strip: StripParts; fetcher?: typeof fetch; log?: LightsLog; later?: Later; waitMs?: number }): StripShow {
  const fetcher = options.fetcher ?? fetch;
  const later = options.later ?? realLater;
  const { strip, log } = options;
  const address = `${options.url}${statePath}`;
  let wanted: JarvisLook | null = null;
  let before: Before | null = null;
  let sent: RawBody[] = [];
  let switchedOff = false;
  let turn = 0;
  let flashing = false;
  let tries = 0;
  let cancelRetry: (() => void) | null = null;
  let running: Promise<void> | null = null;
  let stopped = false;

  function letGo(): void {
    before = null;
    sent = [];
    tries = 0;
    cancelRetry?.();
    cancelRetry = null;
  }

  strip.watch((step) => {
    flashing = step === "flash";
    turn++;
    letGo();
  });

  async function read(): Promise<Before | "playlist" | null> {
    try {
      const response = await fetcher(address, { redirect: "error", signal: AbortSignal.timeout(options.waitMs ?? waitMs) });
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        return null;
      }
      return readBefore(await cappedJson(response, mostStateBytes));
    } catch {
      return null;
    }
  }

  function again(): void {
    if (stopped || tries >= backMostTries) {
      log?.warn?.({ jarvisLight: { step: "back", tries } }, "the Jarvis light couldn't put a strip back");
      return letGo();
    }
    cancelRetry = later(() => {
      cancelRetry = null;
      if (wanted === null) work();
    }, backRetryMs * 2 ** tries);
    tries++;
  }

  function ours(now: Before | "playlist"): RawBody | undefined {
    if (now === "playlist") return undefined;
    return sent.find((body) => stillOurs(now, body, before)) ?? sent.find((body) => lookStillOurs(now, body, before));
  }

  async function putBack(): Promise<void> {
    if (before === null) return;
    const mine = turn;
    await strip.lights.settled();
    if (turn !== mine) return;
    const now = await read();
    if (turn !== mine) return;
    if (now === null) return again();
    if (isDeepStrictEqual(now, before)) return letGo();
    const still = ours(now);
    if (now === "playlist" || still === undefined) {
      log?.info?.({ jarvisLight: { step: "left" } }, "the Jarvis light left a strip as it found it changed");
      return letGo();
    }
    const done = await strip.through(backBody(withHisChange(before, now, still)));
    if (turn !== mine) return;
    if (done) letGo();
    else again();
  }

  async function showLook(look: JarvisLook): Promise<void> {
    const mine = turn;
    cancelRetry?.();
    cancelRetry = null;
    await strip.lights.settled();
    if (turn !== mine || flashing || switchedOff || staysOut(strip.lights)) return;
    const now = await read();
    if (turn !== mine || now === null) return;
    if (before !== null && isDeepStrictEqual(now, before)) letGo();
    if (before === null) {
      if (now === "playlist" || now.busy || aFlash(now)) return;
      before = now;
    } else {
      const still = ours(now);
      if (now === "playlist" || still === undefined) {
        log?.info?.({ jarvisLight: { step: "left" } }, "the Jarvis light left a strip as it found it changed");
        return letGo();
      }
      if (!stillOurs(now, still, before)) {
        switchedOff = !now.on;
        const back = await strip.through(backBody(withHisChange(before, now, still)));
        if (turn === mine && back) letGo();
        return;
      }
    }
    tries = 0;
    const next = showBody(look, strip.lights.held() ? (strip.lights.resting().bri ?? null) : null);
    sent = [...sent, next];
    const done = await strip.through(next);
    if (turn === mine && done) sent = [next];
  }

  function work(): void {
    if (running !== null || stopped) return;
    running = (async () => {
      for (;;) {
        const target = wanted;
        if (target === null) await putBack();
        else await showLook(target);
        if (stopped || sameLook(target, wanted)) break;
      }
      running = null;
    })();
  }

  return {
    kind: "strip",
    show(look) {
      if (stopped) return;
      if (look === null) switchedOff = false;
      wanted = look;
      work();
    },
    under: () => (before === null ? null : { on: before.on, bri: before.bri, colour: [before.col[0][0], before.col[0][1], before.col[0][2]] }),
    async settled() {
      while (running !== null) await running;
    },
    stop() {
      stopped = true;
      cancelRetry?.();
      cancelRetry = null;
    },
  };
}
