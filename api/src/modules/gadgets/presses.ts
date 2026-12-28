import { cutWhole, unseenCharacters } from "../../unseen.js";
import { buttonPattern, type SavedButtons } from "./buttons.js";
import { markPattern, mostWaitedMs, proofPattern, type Lead } from "./cable.js";
import { kindDefaults, type ButtonSet } from "./defaults.js";
import { gadgetIdPattern, type Gadget } from "./gadgets.js";
import { barredFor, barredSaid, benchSaid, holdAfterMs, isNever, moveOf, neverSaid, runsAny, type MoveEntry, type MoveRef, type RunAsk, type RunDone, type Runners, type Why } from "./moves.js";
import { createOnce } from "./once.js";
import type { Pads, PadShown, PadsShown } from "./pads.js";
import { createTurns, type Levels } from "./turns.js";

export const mostAgoMs = 1500;
export const hubMs = (): number => Number(process.hrtime.bigint() / 1_000_000n);
export const aliveEveryMs = 1000;
export const lostAfterMs = 3000;
export const mostFromChars = 60;
export const mostSeen = 64;
export const liveKept = 32;
export const mostOldBoots = 8;
export const mostWaiting = 32;
export const mostFroms = 8;
export const pressActions = ["down", "up", "held", "again", "alive", "turn", "stuck", "free"] as const;
export const stuckForMs = 150_000;
export type PressAction = (typeof pressActions)[number];
export type Press = { boot: string; n: number; ago: number; button: string; action: PressAction; from?: string; steps?: number; lead?: Lead };
export type PressReply = { ok: boolean; why?: Why; did: string | null; said: string; again: number | null; hold: number | null; holding: boolean; level?: number };
export type LiveEntry = { seq: number; button: string; action: PressAction; at: string; pad?: string };
export type Heard = { heardAt: string | null; from: string | null; seen: string[]; stuck?: string[] };
export const pressShape = { error: `Send exactly { boot, n, ago, button, action } and from or steps if there are any: boot 8 to 32 of a to z and 0 to 9, n a whole number that only goes up, ago whole milliseconds, button up to 24 of a to z, 0 to 9 and dashes, action one of ${pressActions.join(", ")}, steps -20 to 20 with turn only. The pad service passes on a press from its cable with for, the controller's id, the mark it gave that controller, the controller's own proof and waited, 0 to ${mostWaitedMs} ms, and never with from` };
export const lockedSaid = "The hub is locked down, so buttons wait until that's undone";
export const nothingSet = "Nothing is set for that button";
export const turnSaid = "Nothing is set for turning that";
export const moveGone = "What that button was set to isn't on the list any more";

const bootPattern = /^[a-z0-9]{8,32}$/;
const mostN = Number.MAX_SAFE_INTEGER;

export function cleanFrom(value: unknown): string | null {
  if (typeof value !== "string" || value.length > mostFromChars * 8) return null;
  const tidy = cutWhole(value.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim(), mostFromChars);
  return tidy === "" ? null : tidy;
}

export function heldUpMs(sent: unknown, now: number): number {
  return typeof sent === "string" && /^\d{1,13}$/.test(sent) ? Math.max(0, now - Number(sent)) : 0;
}

export function heldKey(from: string | null, button: string): string {
  return `${button} ${from ?? ""}`;
}

function fromOfKey(key: string): string {
  return key.slice(key.indexOf(" ") + 1);
}

const leadKeys = ["for", "mark", "proof", "waited"];

function readLead(one: Record<string, unknown>): Lead | undefined | null {
  if (leadKeys.every((key) => one[key] === undefined)) return undefined;
  if (typeof one.for !== "string" || !gadgetIdPattern.test(one.for)) return null;
  if (one.mark !== undefined && (typeof one.mark !== "string" || !markPattern.test(one.mark))) return null;
  if (one.proof !== undefined && (typeof one.proof !== "string" || !proofPattern.test(one.proof))) return null;
  const waited = one.waited ?? 0;
  if (!Number.isInteger(waited) || (waited as number) < 0 || (waited as number) > mostWaitedMs) return null;
  return { for: one.for, waited: waited as number, ...(one.mark === undefined ? {} : { mark: one.mark }), ...(one.proof === undefined ? {} : { proof: one.proof }) };
}

export function readPress(body: unknown): Press | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const one = body as Record<string, unknown>;
  if (Object.keys(one).some((key) => !["boot", "n", "ago", "button", "action", "from", "steps", ...leadKeys].includes(key))) return null;
  if (typeof one.boot !== "string" || !bootPattern.test(one.boot) || typeof one.button !== "string" || !buttonPattern.test(one.button)) return null;
  if (!Number.isInteger(one.n) || (one.n as number) < 0 || (one.n as number) > mostN || !Number.isInteger(one.ago) || (one.ago as number) < 0 || (one.ago as number) > mostN) return null;
  const action = pressActions.find((name) => name === one.action);
  if (action === undefined) return null;
  if (one.from !== undefined && (typeof one.from !== "string" || one.from.length > mostFromChars * 8)) return null;
  const lead = readLead(one);
  if (lead === null || (lead !== undefined && one.from !== undefined)) return null;
  if ((action === "turn") !== (one.steps !== undefined)) return null;
  if (one.steps !== undefined && (!Number.isInteger(one.steps) || Math.abs(one.steps as number) > 20 || one.steps === 0)) return null;
  return { boot: one.boot, n: one.n as number, ago: one.ago as number, button: one.button, action, ...(one.from === undefined ? {} : { from: one.from }), ...(one.steps === undefined ? {} : { steps: one.steps as number }), ...(lead === undefined ? {} : { lead }) };
}

type End = (how: "let-go" | "lost") => Promise<RunDone>;
type Holding = { move: MoveEntry; ref: MoveRef; stop: () => void; live?: () => boolean; end?: End };
type State = { boot: string | null; n: number; old: string[]; heardAt: number | null; from: string | null; seen: string[]; live: LiveEntry[]; seq: number; waiting: Map<string, boolean>; starting: Set<string>; holding: Map<string, Holding>; stuck: Map<string, number>; waiters: (() => void)[] };

export type OnScreen = { first(ask: RunAsk): Promise<RunDone> | RunDone | null; after(ask: RunAsk, done: RunDone): void };

export function pressedEarly(set: ButtonSet): boolean {
  return (set.press?.move === "close" || set.press?.move === "menu-close") && set.hold?.move === "home";
}

export type Presses = {
  press(gadget: Gadget, press: Press): Promise<PressReply>;
  setFor(gadget: Gadget, button: string, pad?: string | null): ButtonSet | null;
  buttonsOf(gadget: Gadget, pad?: string | null): Record<string, ButtonSet>;
  heard(id: string): Heard;
  live(id: string, after: number): { seq: number; presses: LiveEntry[] };
  wait(id: string, after: number, ms: number): Promise<{ seq: number; presses: LiveEntry[] }>;
  forget(id: string): void;
  keepPads(pads: Pads): void;
  moved(id: string): void;
  padsOf(gadget: Gadget): (Omit<PadsShown, "pads"> & { pads: (PadShown & { buttons: Record<string, ButtonSet> })[] }) | null;
  menuUp(up: () => boolean): void;
  onScreen(screen: OnScreen): void;
  takeOver(first: (press: { gadget: Gadget; button: string }) => ButtonSet | null, on?: () => boolean): void;
  padFirst(on: () => boolean): void;
  reads(id: string, yes: boolean): void;
};

export function createPresses(options: { saved: SavedButtons; runners: Runners; locked: () => boolean; levels?: () => Levels; now?: () => number; later?: (ms: number, work: () => void) => () => void; note?: (facts: { did: string | null; ok: boolean; why?: Why; kind: string }) => void }): Presses {
  const now = options.now ?? (() => Date.now());
  const later = options.later ?? ((ms: number, work: () => void) => {
    const timer = setTimeout(work, ms);
    timer.unref();
    return () => clearTimeout(timer);
  });
  const states = new Map<string, State>();
  const froms = new Map<string, string[]>();
  const firsts: ((press: { gadget: Gadget; button: string }) => ButtonSet | null)[] = [];
  const padFirsts: (() => boolean)[] = [];
  const padFirst = () => padFirsts.some((on) => on());
  const once = createOnce({ now, padFirst });
  let menuUp: () => boolean = () => false;
  let screen: OnScreen | undefined;
  let pads: Pads | undefined;
  const stateOf = (id: string): State => {
    let state = states.get(id);
    if (state === undefined) {
      state = { boot: null, n: -1, old: [], heardAt: null, from: null, seen: [], live: [], seq: 0, waiting: new Map(), starting: new Set(), holding: new Map(), stuck: new Map(), waiters: [] };
      states.set(id, state);
    }
    return state;
  };
  const quiet = (more: Partial<PressReply> = {}): PressReply => ({ ok: true, did: null, said: "", again: null, hold: null, holding: false, ...more });
  const refused = (why: Why, said: string, did: string | null = null): PressReply => ({ ok: false, why, did, said, again: null, hold: null, holding: false });

  const allowed = (gadget: Gadget, button: string, set: ButtonSet): ButtonSet => Object.fromEntries(Object.entries(set).filter(([, ref]) => !barredFor(gadget.kind, ref.move, button)));
  const buttonsOf = (gadget: Gadget, pad: string | null = null): Record<string, ButtonSet> => Object.fromEntries(Object.entries({ ...kindDefaults[gadget.kind].buttons, ...((pad === null ? null : pads?.of(gadget.id, pad)) ?? options.saved.of(gadget.id)) }).map(([button, set]) => [button, allowed(gadget, button, set)]));
  const nothingOn = (gadget: Gadget): string => (runsAny(gadget.kind) ? nothingSet : benchSaid);
  const setFor = (gadget: Gadget, button: string, pad: string | null = null): ButtonSet | null => {
    for (const first of firsts) {
      const taken = first({ gadget, button });
      if (taken !== null) return taken;
    }
    if (menuUp() && button in kindDefaults[gadget.kind].inMenu) return kindDefaults[gadget.kind].inMenu[button];
    return buttonsOf(gadget, pad)[button] ?? null;
  };

  const onceBy = (gadget: Gadget, from: string | null): string => (gadget.kind === "clipon" ? gadget.id : `${gadget.id} ${from ?? ""}`);
  const twinned = (gadget: Gadget, from: string | null, pad: string | null, press: Press, set: ButtonSet | null): boolean => {
    if (gadget.kind !== "clipon" && gadget.kind !== "pad") return false;
    if (gadget.kind === "clipon" && set !== null && Object.keys(set).length === 0 && padFirst()) return true;
    const has = (button: string) => Object.keys(buttonsOf(gadget, pad)[button] ?? {}).length > 0;
    const does = set !== null && (Object.keys(set).length > 0 || (gadget.kind === "pad" && padFirst()));
    return once.down({ side: gadget.kind === "clipon" ? "wire" : "pad", who: onceBy(gadget, from), button: press.button, ago: press.ago, does, has }) === "twin";
  };

  const counted = (gadget: Gadget, from: string | null, button: string, reply: PressReply): PressReply => {
    if (!reply.ok) once.refused(onceBy(gadget, from), button);
    return reply;
  };

  const heardFrom = (gadget: Gadget, state: State, from: string): void => {
    const known = [...(froms.get(gadget.id) ?? []).filter((one) => one !== from), from];
    froms.set(gadget.id, known.slice(-mostFroms));
    for (const gone of known.slice(0, -mostFroms)) {
      for (const key of [...state.waiting.keys()]) if (fromOfKey(key) === gone) state.waiting.delete(key);
      for (const key of [...state.holding.keys()]) if (fromOfKey(key) === gone) void endHold(gadget, key.slice(0, key.indexOf(" ")), key, state, "lost");
    }
  };

  const run = async (gadget: Gadget, button: string, ref: MoveRef, how: RunAsk["how"], more: Pick<RunAsk, "ago" | "pad"> = {}): Promise<{ done: RunDone; move: MoveEntry | null }> => {
    if (isNever(ref.move)) return { done: { ok: false, why: "never", said: neverSaid }, move: null };
    const move = moveOf(ref.move);
    if (barredFor(gadget.kind, ref.move, button)) return { done: { ok: false, why: "never", said: barredSaid(gadget.kind, ref.move) }, move: null };
    if (move === null || (move.takes !== undefined && ref.with === undefined)) return { done: { ok: false, why: "nothing there", said: moveGone }, move: null };
    if (how !== "turn") turns.pressed(move.id);
    try {
      const ask: RunAsk = { move, how, gadget, button, ...(ref.with === undefined ? {} : { with: ref.with }), ...more };
      const shown = (await screen?.first(ask)) ?? null;
      if (shown !== null) return { done: shown, move };
      const done = await options.runners.of(move.group)(ask);
      screen?.after(ask, done);
      return { done, move };
    } catch {
      return { done: { ok: false, why: "failed", said: `${move.name} didn't work` }, move };
    }
  };
  const turns = createTurns({ run, levels: options.levels ?? (() => ({})), now, later });
  const replyOf = (ran: { done: RunDone; move: MoveEntry | null }, ref: MoveRef, more: Partial<PressReply> = {}): PressReply => {
    options.note?.({ did: ran.move?.id ?? null, ok: ran.done.ok, ...(ran.done.ok ? {} : { why: ran.done.why }), kind: ran.move?.group ?? "none" });
    return ran.done.ok ? quiet({ did: ran.move?.id ?? ref.move, said: ran.done.said, ...more }) : refused(ran.done.why, ran.done.said, ran.move?.id ?? null);
  };
  const endHold = async (gadget: Gadget, button: string, key: string, state: State, how: "let-go" | "lost"): Promise<PressReply> => {
    const held = state.holding.get(key);
    if (held === undefined) return quiet();
    held.stop();
    state.holding.delete(key);
    return replyOf(held.end === undefined ? await run(gadget, button, held.ref, how) : { done: await held.end(how), move: held.move }, held.ref);
  };
  const watchHold = (gadget: Gadget, button: string, key: string, state: State, move: MoveEntry, ref: MoveRef, live?: () => boolean, end?: End): void => {
    state.holding.get(key)?.stop();
    state.holding.set(key, { move, ref, live, end, stop: later(lostAfterMs, () => void endHold(gadget, button, key, state, "lost")) });
  };

  return {
    async press(gadget, press) {
      const state = stateOf(gadget.id);
      if (press.boot !== state.boot) {
        if (state.old.includes(press.boot)) return refused("repeat", "");
        if (state.boot !== null) state.old = [...state.old, state.boot].slice(-mostOldBoots);
        state.boot = press.boot;
        state.n = -1;
        state.waiting.clear();
        state.stuck.clear();
      }
      if (press.n <= state.n) return refused("repeat", "");
      state.n = press.n;
      state.heardAt = now();
      const from = cleanFrom(press.from);
      state.from = from ?? state.from;
      const { button } = press;
      if (press.action === "stuck" || press.action === "free") {
        state.stuck.delete(button);
        if (press.action === "stuck" && state.stuck.size < mostSeen) state.stuck.set(button, state.heardAt);
        return quiet();
      }
      const key = heldKey(from, button);
      if (from !== null) heardFrom(gadget, state, from);
      const pad = gadget.kind === "pad" ? (pads?.pressed(gadget.id, from, button, !options.locked()) ?? null) : null;
      if (press.action === "alive") {
        const held = state.holding.get(key);
        if (held === undefined) return quiet();
        if (held.live?.() === false) return endHold(gadget, button, key, state, "let-go");
        watchHold(gadget, button, key, state, held.move, held.ref, held.live, held.end);
        return quiet({ holding: true });
      }
      if (!state.seen.includes(button) && state.seen.length < mostSeen) state.seen.push(button);
      state.live = [...state.live, { seq: ++state.seq, button, action: press.action, at: new Date(state.heardAt).toISOString(), ...(pad === null ? {} : { pad }) }].slice(-liveKept);
      for (const wake of state.waiters.splice(0)) wake();
      const late = press.ago > mostAgoMs;
      const more = { ago: press.ago, pad };
      if (press.action === "up") {
        if (state.holding.has(key)) return endHold(gadget, button, key, state, "let-go");
        if (state.starting.delete(key)) return quiet();
        const early = state.waiting.get(key);
        state.waiting.delete(key);
        if (early !== false) return quiet();
        if (late) return refused("late", "");
        if (options.locked()) return refused("locked", lockedSaid);
        const set = setFor(gadget, button, pad);
        if (set?.press === undefined) return quiet();
        return replyOf(await run(gadget, button, set.press, "press", more), set.press);
      }
      const waited = press.action === "held" && state.waiting.delete(key);
      if (press.action === "down") state.waiting.delete(key);
      if (late) return refused("late", "");
      if (options.locked()) return refused("locked", lockedSaid);
      const set = setFor(gadget, button, pad);
      if (press.action === "down" && twinned(gadget, from, pad, press, set)) return quiet();
      if (press.action === "turn") {
        if (set?.turn === undefined) return refused("nothing there", set === null || (set.press === undefined && set.hold === undefined) ? nothingOn(gadget) : turnSaid);
        if (barredFor(gadget.kind, set.turn.move, button)) return refused("never", barredSaid(gadget.kind, set.turn.move));
        const turned = await turns.turn(gadget, button, set.turn, press.steps ?? 0);
        const more = turned.level === undefined ? {} : { level: turned.level };
        if (turned.told) return replyOf(turned, set.turn, more);
        return quiet({ did: turned.move?.id ?? null, said: turned.done.said, ...more });
      }
      if (set === null || (set.press === undefined && set.hold === undefined)) return refused("nothing there", nothingOn(gadget));
      if (press.action === "down") {
        if (set.hold !== undefined) {
          if (isNever(set.hold.move)) return refused("never", neverSaid);
          const early = set.press !== undefined && pressedEarly(set);
          state.waiting.set(key, early);
          for (const oldest of [...state.waiting.keys()].slice(0, -mostWaiting)) state.waiting.delete(oldest);
          const hold = moveOf(set.hold.move)?.holdAfter ?? holdAfterMs;
          if (!early) return quiet({ hold });
          return { ...counted(gadget, from, button, replyOf(await run(gadget, button, set.press as MoveRef, "press", more), set.press as MoveRef)), hold };
        }
        const ref = set.press as MoveRef;
        const ran = await run(gadget, button, ref, "press", more);
        return counted(gadget, from, button, replyOf(ran, ref, { again: ran.move?.again ?? null }));
      }
      if (press.action === "again") {
        const ref = set.press;
        const move = ref === undefined || set.hold !== undefined ? null : moveOf(ref.move);
        if (ref === undefined || move === null || move.again === undefined) return quiet();
        return replyOf(await run(gadget, button, ref, "again", more), ref, { again: move.again });
      }
      if (set.hold === undefined || !waited) return quiet();
      state.starting.add(key);
      const ran = await run(gadget, button, set.hold, "hold", more);
      const letGo = !state.starting.delete(key);
      const holding = ran.done.ok && ran.done.holding === true && ran.move !== null;
      const end = ran.done.ok ? ran.done.end : undefined;
      if (holding && letGo) return replyOf(end === undefined ? await run(gadget, button, set.hold, "let-go") : { done: await end("let-go"), move: ran.move }, set.hold);
      if (holding) watchHold(gadget, button, key, state, ran.move as MoveEntry, set.hold, ran.done.ok ? ran.done.live : undefined, end);
      return replyOf(ran, set.hold, { holding });
    },
    setFor,
    buttonsOf,
    heard(id) {
      const state = states.get(id);
      if (state === undefined) return { heardAt: null, from: null, seen: [] };
      const stuck = [...state.stuck].filter(([, at]) => now() - at < stuckForMs).map(([button]) => button);
      return { heardAt: state.heardAt === null ? null : new Date(state.heardAt).toISOString(), from: state.from, seen: [...state.seen], ...(stuck.length === 0 ? {} : { stuck }) };
    },
    live(id, after) {
      const state = states.get(id);
      return state === undefined ? { seq: 0, presses: [] } : { seq: state.seq, presses: state.live.filter((one) => one.seq > after) };
    },
    wait(id, after, ms) {
      const state = stateOf(id);
      if (state.seq > after || ms <= 0) return Promise.resolve(this.live(id, after));
      return new Promise((resolve) => {
        const wake = () => {
          cancel();
          resolve(this.live(id, after));
        };
        const cancel = later(ms, () => {
          state.waiters = state.waiters.filter((one) => one !== wake);
          resolve(this.live(id, after));
        });
        state.waiters.push(wake);
      });
    },
    forget(id) {
      once.forget(id);
      const state = states.get(id);
      if (state === undefined) return;
      for (const held of state.holding.values()) held.stop();
      for (const wake of state.waiters.splice(0)) wake();
      states.delete(id);
      froms.delete(id);
    },
    keepPads: (kept) => void (pads = kept),
    moved: (id) => turns.pressed(id),
    padsOf(gadget) {
      const shown = gadget.kind === "pad" ? pads?.shown(gadget.id) : undefined;
      return shown === undefined ? null : { ...shown, pads: shown.pads.map((pad) => ({ ...pad, buttons: buttonsOf(gadget, pad.id) })) };
    },
    menuUp: (up) => void (menuUp = up),
    onScreen: (given) => void (screen = given),
    takeOver(first, on) {
      firsts.push(first);
      if (on !== undefined) padFirsts.push(on);
    },
    padFirst: (on) => void padFirsts.push(on),
    reads: (id, yes) => once.reads(id, yes),
  };
}
