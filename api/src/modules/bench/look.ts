export const looksASecond = 30;
export const freshSeqMs = 3_000;
export const phoneTurnsMs = 30_000;
export const lookWaitMs = 8_000;
export const mostWaiting = 8;
export const homeLook = { yaw: 0, pitch: 32, zoom: 1 } as const;
export const pitchLimits = [5, 85] as const;
export const zoomLimits = [0.5, 3] as const;
export const turnBy = 45;
export const tipBy = 20;
export const zoomBy = 1.3;
export const lookSteps = ["round", "left", "right", "up", "down", "in", "out", "reset"] as const;
export type LookStep = (typeof lookSteps)[number];
export type Look = { yaw: number; pitch: number; zoom: number };
export type LookAsk = ({ seq: number } & Look) | { reset: true } | { step: LookStep | "plate" };
export type LookSeen = Look & { rev: number; key: number };
export type BenchLook = {
  turn(asked: { seq: number } & Look, at: number): { rev: number; kept: boolean } | "busy";
  hold(look: Look): void;
  step(step: LookStep): void;
  reset(): void;
  view(): LookSeen;
  phoneTurns(at: number): boolean;
  stir(): void;
  wait(after: number, ms: number, signal: AbortSignal): Promise<LookSeen>;
};

export const lookWrong = `Send exactly { seq, yaw, pitch, zoom }: seq a whole number from 0, yaw from 0 to 360, pitch from ${pitchLimits[0]} to ${pitchLimits[1]} and zoom from ${zoomLimits[0]} to ${zoomLimits[1]}; or { reset: true }; or { step }: ${lookSteps.join(", ")} or plate`;

function within(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= least && value <= most;
}

export function readLook(body: unknown): LookAsk | { refused: string } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return { refused: lookWrong };
  const given = body as Record<string, unknown>;
  const keys = Object.keys(given).sort().join(",");
  if (keys === "reset" && given.reset === true) return { reset: true };
  if (keys === "step" && typeof given.step === "string" && (given.step === "plate" || (lookSteps as readonly string[]).includes(given.step))) return { step: given.step as LookStep | "plate" };
  const { seq, yaw, pitch, zoom } = given;
  if (keys !== "pitch,seq,yaw,zoom" || typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0 || !within(yaw, 0, 360) || !within(pitch, ...pitchLimits) || !within(zoom, ...zoomLimits)) return { refused: lookWrong };
  return { seq, yaw: yaw % 360, pitch, zoom };
}

export function createBenchLook(key: () => number, more: () => number = () => 0): BenchLook {
  let held: Look = { ...homeLook };
  let turns = 0;
  let last: { seq: number; at: number } | null = null;
  let times: number[] = [];
  const waiters = new Set<() => void>();
  const clamp = (value: number, [least, most]: readonly [number, number]) => Math.min(most, Math.max(least, value));
  const seen = (): LookSeen => ({ rev: turns + key() + more(), ...held, key: key() });
  const stir = () => {
    for (const waiter of [...waiters]) waiter();
  };
  const set = (next: Look) => {
    held = next;
    turns += 1;
    stir();
  };

  return {
    turn({ seq, yaw, pitch, zoom }, at) {
      times = times.filter((one) => at - one < 1_000 && one <= at);
      if (times.length >= looksASecond) return "busy";
      times.push(at);
      if (last !== null && seq <= last.seq && at - last.at < freshSeqMs) return { rev: seen().rev, kept: false };
      last = { seq, at };
      set({ yaw, pitch, zoom });
      return { rev: seen().rev, kept: true };
    },
    hold: (look) => (held.yaw === look.yaw && held.pitch === look.pitch && held.zoom === look.zoom ? undefined : set({ yaw: look.yaw, pitch: look.pitch, zoom: look.zoom })),
    step(step) {
      const next = { ...held };
      if (step === "round") next.yaw = (held.yaw + 180) % 360;
      else if (step === "left") next.yaw = (held.yaw + 360 - turnBy) % 360;
      else if (step === "right") next.yaw = (held.yaw + turnBy) % 360;
      else if (step === "up") next.pitch = clamp(held.pitch + tipBy, pitchLimits);
      else if (step === "down") next.pitch = clamp(held.pitch - tipBy, pitchLimits);
      else if (step === "in") next.zoom = clamp(held.zoom * zoomBy, zoomLimits);
      else if (step === "out") next.zoom = clamp(held.zoom / zoomBy, zoomLimits);
      else Object.assign(next, homeLook);
      set(next);
    },
    reset() {
      last = null;
      set({ ...homeLook });
    },
    view: seen,
    phoneTurns: (at) => last !== null && at - last.at < phoneTurnsMs,
    stir,
    async wait(after, ms, signal) {
      const until = Date.now() + ms;
      while (!signal.aborted && seen().rev === after && Date.now() < until) {
        await new Promise<void>((resolve) => {
          const done = () => {
            clearTimeout(timer);
            waiters.delete(done);
            signal.removeEventListener("abort", done);
            resolve();
          };
          const timer = setTimeout(done, Math.max(1, until - Date.now()));
          waiters.add(done);
          signal.addEventListener("abort", done, { once: true });
        });
      }
      return seen();
    },
  };
}
