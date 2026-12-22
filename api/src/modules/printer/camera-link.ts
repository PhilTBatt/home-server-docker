import { cameraPort, createFrameReader, loginPacket, type FrameReader } from "./camera.js";
import { backoffMs, mqttUser, type LinkLog, type OpenWire } from "./link.js";
import type { Wire } from "./mqtt.js";
import type { PrinterSettings } from "./settings.js";
import { certificateChanged, noCertificate, notThePrinter, notTrustedYet, openPinned, pinNotSaved, pinUnreadable, type Connect, type Pin } from "./tls.js";

export type CameraState = "idle" | "shut" | "connecting" | "live" | "off" | "not answering" | "certificate";
export type CameraView = { state: CameraState; frameAt: string | null };
export type CameraFrame = { jpeg: Buffer; at: number };
export type CameraOptions = { settings: PrinterSettings; open: OpenWire; now: () => number; printing: () => boolean; shut: () => boolean; random?: () => number; log?: LinkLog; changed?: () => void };
export type Camera = {
  tick(): void;
  watched(): void;
  latest(): CameraFrame | null;
  view(): CameraView;
  stop(): void;
  counts(): { opens: number; frames: number; drops: number };
};

export const watchMs = 20_000;
export const firstFrameMs = 10_000;
export const frameQuietMs = 15_000;
export const cameraOpeningMostMs = 20_000;
export const offWaitMs = 30_000;
export const cameraUser = mqttUser;

export function cameraPin(pin: Pin): Pin {
  return {
    read: () => pin.read(),
    keep: async () => {
      throw new Error(pinNotSaved);
    },
    forget: async () => undefined,
  };
}

export function openCameraWith(settings: PrinterSettings, pin: Pin, connect?: Connect): OpenWire {
  const readOnly = cameraPin(pin);
  return (events) => openPinned({ host: settings.host(), port: cameraPort, pin: readOnly, events, expectName: settings.serial(), connect });
}

export function createCamera(options: CameraOptions): Camera {
  const { settings, now } = options;
  const random = options.random ?? Math.random;
  const counts = { opens: 0, frames: 0, drops: 0 };
  let state: CameraState = "idle";
  let generation = 0;
  let wire: Wire | null = null;
  let reader: FrameReader | null = null;
  let opening = false;
  let openedAt = 0;
  let connectedAt = 0;
  let framesHere = 0;
  let lastFrameAt = 0;
  let latest: CameraFrame | null = null;
  let watchedAt: number | null = null;
  let attempts = 0;
  let retryAt = 0;
  let ended = false;

  function set(next: CameraState, why?: string): void {
    if (state === next) return;
    state = next;
    options.log?.info?.({ printer: { event: `camera: ${next}${why === undefined ? "" : ` (${settings.hide(why).slice(0, 120)})`}` } }, "printer camera");
    try {
      options.changed?.();
    } catch {
      return;
    }
  }

  function hangUp(): void {
    generation += 1;
    const open = wire;
    wire = null;
    reader = null;
    opening = false;
    framesHere = 0;
    if (open !== null) {
      try {
        open.close();
      } catch {
        return;
      }
    }
  }

  function rest(next: "idle" | "shut"): void {
    hangUp();
    latest = null;
    attempts = 0;
    retryAt = 0;
    set(next);
  }

  function lost(next: "off" | "not answering" | "certificate", why: string): void {
    counts.drops += 1;
    hangUp();
    latest = null;
    attempts += 1;
    const wait = backoffMs(attempts, random());
    retryAt = now() + (next === "not answering" ? wait : Math.max(offWaitMs, wait));
    set(next, why);
  }

  function begin(at: number): void {
    const packet = loginPacket(cameraUser, settings.accessCode());
    if (packet === null) return lost("not answering", "no login");
    generation += 1;
    const mine = generation;
    opening = true;
    openedAt = at;
    counts.opens += 1;
    if (state === "idle" || state === "shut") set("connecting");
    void options
      .open({
        data: (chunk) => {
          if (mine !== generation || reader === null) return;
          const framed = reader.push(chunk);
          for (const jpeg of framed.frames) {
            const seen = now();
            latest = { jpeg, at: seen };
            lastFrameAt = seen;
            framesHere += 1;
            counts.frames += 1;
            if (framesHere === 1) attempts = 0;
            set("live");
          }
          if (framed.problem !== null) lost("not answering", framed.problem);
        },
        closed: () => {
          if (mine === generation) lost(framesHere === 0 ? "off" : "not answering", "closed");
        },
      })
      .then(
        (opened) => {
          if (mine !== generation) {
            if (opened.ok) opened.wire.close();
            return;
          }
          opening = false;
          if (!opened.ok) return lost(opened.why === certificateChanged || opened.why === pinNotSaved || opened.why === pinUnreadable || opened.why === noCertificate || opened.why === notTrustedYet || opened.why === notThePrinter ? "certificate" : "not answering", opened.why);
          wire = opened.wire;
          reader = createFrameReader();
          connectedAt = now();
          framesHere = 0;
          opened.wire.write(packet);
        },
        () => {
          if (mine === generation) lost("not answering", "not opened");
        },
      );
  }

  return {
    counts: () => ({ ...counts }),
    watched() {
      watchedAt = now();
    },
    latest() {
      return latest !== null && now() - latest.at < frameQuietMs ? latest : null;
    },
    view() {
      const frame = latest !== null && now() - latest.at < frameQuietMs ? latest : null;
      return { state, frameAt: frame === null ? null : new Date(frame.at).toISOString() };
    },
    stop() {
      ended = true;
      rest("idle");
    },
    tick() {
      const at = now();
      if (ended) return rest("idle");
      if (options.shut()) return rest("shut");
      const wanted = (watchedAt !== null && at - watchedAt >= 0 && at - watchedAt < watchMs) || options.printing();
      if (!wanted) return rest("idle");
      if (opening) {
        if (at - openedAt >= cameraOpeningMostMs) lost("not answering", "took too long");
        return;
      }
      if (wire === null) {
        if (at >= retryAt) begin(at);
        return;
      }
      if (framesHere === 0 && at - connectedAt >= firstFrameMs) return lost("off", "no picture");
      if (framesHere > 0 && at - lastFrameAt >= frameQuietMs) return lost("not answering", "went quiet");
    },
  };
}
