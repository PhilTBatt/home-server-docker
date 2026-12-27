export const earsWindowMostMs = 20_000;
export const keepWindowLeastMs = 1_000;

export type KeepVoice = { owner: boolean } | undefined;
export type KeepEnd = "silence" | "words" | "guest" | "bedtime" | "cap" | "ears";
export type KeepStep = { listenMs: number } | { ended: KeepEnd };
export type KeepListeningOptions = { silenceMs: number; capMs: number; ownerOnly: boolean };
export type KeepStart = { hold?: () => () => void; capped?: () => void; stays?: () => boolean };

export type KeepListening = {
  readonly options: KeepListeningOptions;
  active(): boolean;
  ended(): KeepEnd | null;
  start(how?: KeepStart): boolean;
  take(voice: KeepVoice, heardMs?: number): boolean;
  quiet(): void;
  missed(heardMs: number): void;
  next(): KeepStep;
  end(why: KeepEnd): boolean;
};

export function keepListening(options: KeepListeningOptions): KeepListening {
  let on = false;
  let endedBy: KeepEnd | null = null;
  let quietMs = 0;
  let lastWindowMs = 0;
  let hold: (() => () => void) | null = null;
  let stays: (() => boolean) | null = null;
  let release: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const stop = (why: KeepEnd): void => {
    on = false;
    endedBy = why;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    release?.();
    release = null;
    hold = null;
    stays = null;
  };
  const miss = (heardMs: number): void => {
    quietMs += Math.min(Math.max(0, heardMs), lastWindowMs);
  };
  const renew = (): void => {
    if (hold === null) return;
    const old = release;
    release = hold();
    old?.();
  };
  return {
    options,
    active: () => on,
    ended: () => endedBy,
    start(how = {}) {
      if (on) return false;
      on = true;
      endedBy = null;
      quietMs = 0;
      lastWindowMs = 0;
      hold = how.hold ?? null;
      stays = how.stays ?? null;
      renew();
      timer = setTimeout(() => {
        if (!on) return;
        stop("cap");
        how.capped?.();
      }, options.capMs);
      timer.unref?.();
      return true;
    },
    take(voice, heardMs = lastWindowMs) {
      if (!on) return false;
      const taken = !options.ownerOnly || voice?.owner === true;
      if (taken) quietMs = 0;
      else miss(heardMs);
      return taken;
    },
    missed(heardMs) {
      if (on) miss(heardMs);
    },
    quiet() {
      if (on) quietMs += lastWindowMs;
    },
    next() {
      if (!on) return { ended: endedBy ?? "silence" };
      if (stays?.() === true) quietMs = 0;
      const left = options.silenceMs - quietMs;
      if (left < keepWindowLeastMs) {
        stop("silence");
        return { ended: "silence" };
      }
      lastWindowMs = Math.floor(Math.min(left, earsWindowMostMs) / 1000) * 1000;
      renew();
      return { listenMs: lastWindowMs };
    },
    end(why) {
      if (!on) return false;
      stop(why);
      return true;
    },
  };
}
