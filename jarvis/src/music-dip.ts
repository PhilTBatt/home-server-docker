import { hubApiUrl } from "./hub-tools.js";
import type { Watching } from "./look-up.js";
import { createWall, type Wall, type WallActivity, type WallAnswer, type WallChat, type WallSend } from "./wall.js";

export const dipRenewMs = 10_000;
export const dipCallMs = 2_000;
export const dipOffWaitMs = 10 * 60_000;
export const dipBusyActivities: readonly WallActivity[] = ["heard", "listening", "thinking", "speaking", "needs"];

export type DipPost = (busy: boolean, signal: AbortSignal) => Promise<"taken" | "off">;

export function busyFor(activity: WallActivity): boolean {
  return dipBusyActivities.includes(activity);
}

export function hubDip(token: string, url = hubApiUrl): DipPost {
  return async (busy, signal) => {
    const response = await fetch(`${url}/spotify/dip`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ busy }), redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(dipCallMs)]) });
    await response.body?.cancel().catch(() => {});
    if (response.status === 404) return "off";
    if (response.status !== 200) throw new Error(`the hub answered ${response.status}`);
    return "taken";
  };
}

export function dipSender(post: DipPost, now: () => number = () => Date.now()): WallSend {
  let sent: { busy: boolean; at: number } | null = null;
  let offUntil = 0;
  return async (report, signal) => {
    const busy = busyFor(report.activity);
    const at = now();
    if (at < offUntil) return;
    if (sent !== null && sent.busy === busy && (!busy || at - sent.at < dipRenewMs - 1_000)) return;
    const told = await post(busy, signal);
    if (told === "off") {
      offUntil = at + dipOffWaitMs;
      sent = null;
      return;
    }
    sent = { busy, at };
  };
}

export function dipWall(post: DipPost, options: { now?: () => number; heartbeatMs?: number; gapMs?: number } = {}): Wall {
  const watch = createWall({ send: dipSender(post), heartbeatMs: options.heartbeatMs ?? dipRenewMs, ...(options.now === undefined ? {} : { now: options.now }), ...(options.gapMs === undefined ? {} : { gapMs: options.gapMs }) });
  return {
    ...watch,
    close() {
      watch.close();
      void post(false, new AbortController().signal).catch(() => {});
    },
  };
}

const unwatched: Watching = { progress() {}, end() {} };

export const silentChat: WallChat = {
  answer: () => ({ text() {}, restart() {}, asking: (waiting) => waiting, end() {}, caption: () => () => {} }),
  listening() {},
  woke() {},
  heard() {},
  lookUp: () => unwatched,
  hold: () => () => {},
  letGo() {},
  get quiet() {
    return silentChat;
  },
};

export function withDip(chat: WallChat | undefined, dip: WallChat | undefined): WallChat | undefined {
  if (dip === undefined) return chat;
  const shown = chat ?? silentChat;
  return {
    answer(): WallAnswer {
      const own = shown.answer();
      const dipping = dip.answer();
      return {
        text: (delta) => own.text(delta),
        restart: () => own.restart(),
        asking: (waiting, how) => own.asking(dipping.asking(waiting), how),
        looking: (tool) => own.looking?.(tool),
        looked: (tool, ok) => own.looked?.(tool, ok),
        yesListening: (ms) => own.yesListening?.(ms),
        asks: (question) => own.asks?.(question),
        end(answered) {
          own.end(answered);
          dipping.end(answered);
        },
        caption: (piece) => own.caption(piece),
      };
    },
    listening(on) {
      shown.listening(on);
      dip.listening(on);
    },
    woke() {
      shown.woke();
      dip.woke();
    },
    heard: (heard) => shown.heard(heard),
    forgetWords: () => shown.forgetWords?.(),
    asked: (said) => shown.asked?.(said),
    lookUp: () => (chat === undefined ? unwatched : chat.lookUp()),
    hold(state, ms) {
      const own = shown.hold?.(state, ms) ?? (() => {});
      const dipping = dip.hold?.(state, ms) ?? (() => {});
      return () => {
        own();
        dipping();
      };
    },
    letGo() {
      shown.letGo?.();
      dip.letGo?.();
    },
    get quiet() {
      return shown.quiet;
    },
  };
}
