import type { Gadget } from "./gadgets.js";
import { isNever, moveOf, neverSaid, type MoveEntry, type MoveRef, type RunAsk, type RunDone } from "./moves.js";

export type Refusal = Extract<RunDone, { ok: false }>;
export type Level = { word: string; step: number; least: number; everyMs: number; read: () => Promise<number | Refusal>; setBy?: readonly string[]; shut?: () => Refusal | null };
export type Levels = Readonly<Record<string, Level>>;
export type Ran = { done: RunDone; move: MoveEntry | null };
export type Turned = Ran & { level?: number; told: boolean };
export type TurnRun = (gadget: Gadget, button: string, ref: MoveRef, how: RunAsk["how"]) => Promise<Ran>;
export type Turns = { turn(gadget: Gadget, button: string, ref: MoveRef, steps: number): Promise<Turned>; pressed(id: string): void };

export const levelFreshMs = 4000;
export const nudgeEveryMs = 250;
export const mostLevel = 100;
export const turnGone = "What that dial was set to isn't on the list any more";
export const turnPairs: Readonly<Record<string, string>> = { louder: "quieter", quieter: "louder" };

type Held = { level: number; sent: number; touched: number; sentAt: number; busy: boolean; failed: Ran | null; timer: (() => void) | null; last: { gadget: Gadget; button: string; ref: MoveRef } };

export function createTurns(options: { run: TurnRun; levels: () => Levels; now: () => number; later: (ms: number, work: () => void) => () => void }): Turns {
  const { run, now, later } = options;
  const held = new Map<string, Held>();
  const nudged = new Map<string, number>();
  const saidOf = (dial: Level, level: number): string => `${dial.word} ${level}%`;

  const push = async (id: string, dial: Level, state: Held): Promise<Ran> => {
    const level = state.level;
    state.busy = true;
    let ran: Ran;
    try {
      ran = await run(state.last.gadget, state.last.button, { move: id, with: level }, "turn");
    } finally {
      state.busy = false;
      state.sentAt = now();
    }
    if (ran.done.ok) {
      state.sent = level;
      if (state.level !== level) wait(id, dial, state);
    }
    return ran;
  };
  const wait = (id: string, dial: Level, state: Held): void => {
    if (state.timer !== null || state.busy) return;
    state.timer = later(Math.max(0, dial.everyMs - (now() - state.sentAt)), () => {
      state.timer = null;
      if (state.busy || state.level === state.sent || held.get(id) !== state) return;
      void push(id, dial, state).then((ran) => {
        if (!ran.done.ok) state.failed = ran;
      }, () => void held.delete(id));
    });
  };

  return {
    async turn(gadget, button, ref, steps) {
      if (isNever(ref.move)) return { done: { ok: false, why: "never", said: neverSaid }, move: null, told: true };
      const move = moveOf(ref.move);
      if (move === null || !move.suits.includes("dial")) return { done: { ok: false, why: "nothing there", said: turnGone }, move: null, told: true };
      const dial = options.levels()[move.id];
      if (dial === undefined) {
        const id = steps > 0 ? move.id : (turnPairs[move.id] ?? move.id);
        if (now() - (nudged.get(move.id) ?? -nudgeEveryMs) < nudgeEveryMs) return { done: { ok: true, said: "" }, move, told: false };
        nudged.set(move.id, now());
        return { ...(await run(gadget, button, { move: id }, "press")), told: true };
      }
      let state = held.get(move.id);
      const shut = dial.shut?.() ?? null;
      if (shut !== null) {
        state?.timer?.();
        held.delete(move.id);
        return { done: shut, move, told: true };
      }
      if (state !== undefined && state.failed !== null && now() - state.touched <= levelFreshMs) {
        const failed = state.failed;
        state.timer?.();
        held.delete(move.id);
        return { ...failed, told: true };
      }
      if (state === undefined || (!state.busy && state.timer === null && now() - state.touched > levelFreshMs)) {
        const read = await dial.read();
        if (typeof read !== "number") return { done: read, move, told: true };
        const level = Math.min(mostLevel, Math.max(0, Math.round(read)));
        state = { level, sent: level, touched: now(), sentAt: -dial.everyMs, busy: false, failed: null, timer: null, last: { gadget, button, ref } };
        held.set(move.id, state);
      }
      if (state.level === 0 && steps < 0 && dial.least > 0) return { done: { ok: true, said: `${dial.word} off` }, move, level: 0, told: false };
      const level = Math.min(mostLevel, Math.max(dial.least, state.level + steps * dial.step));
      state.level = level;
      state.touched = now();
      state.last = { gadget, button, ref };
      const fine: Turned = { done: { ok: true, said: saidOf(dial, level) }, move, level, told: false };
      if (!state.busy && state.timer === null && level === state.sent) return fine;
      if (state.busy || state.timer !== null || now() - state.sentAt < dial.everyMs) {
        wait(move.id, dial, state);
        return fine;
      }
      const ran = await push(move.id, dial, state);
      if (!ran.done.ok) {
        held.delete(move.id);
        return { ...ran, told: true };
      }
      return { done: { ok: true, said: saidOf(dial, level) }, move, level, told: true };
    },
    pressed(id) {
      for (const level of held.keys()) if (options.levels()[level]?.setBy?.includes(id) === true) held.delete(level);
    },
  };
}
