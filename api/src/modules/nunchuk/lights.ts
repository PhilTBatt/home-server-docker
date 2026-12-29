import type { Gadget } from "../gadgets/gadgets.js";
import { lightsEveryMs, noLightAnswers, notInGuestSaid } from "../gadgets/house-moves.js";
import type { RunDone } from "../gadgets/moves.js";
import { lockedSaid } from "../gadgets/presses.js";
import { createTurns, type Refusal, type Turns } from "../gadgets/turns.js";
import { leastBrightness, type LightChange, type LightState, type RoomLight } from "../lights/adapter.js";
import type { Room } from "../lights/room.js";
import { lightsNone } from "../lights/routes.js";

export const allLights = "all";
export const pickKeptMs = 60_000;
export const levelSaidMs = 300;
export const dimStep = 5;
export const everyLightName = "All the lights";

export type HandLightsParts = { room: () => Room | undefined; tell: (words: string) => void; guest: () => boolean; locked: () => boolean; now?: () => number; later?: (ms: number, work: () => void) => () => void };
export type HandLights = { on(): boolean; pick(steps: number): Promise<RunDone>; dim(steps: number): Promise<RunDone>; swap(): Promise<RunDone>; swapAll(): Promise<RunDone>; picked(): string | null };
type Dial = { id: string; turns: Turns; due: number; busy: Promise<RunDone> | null };

const none: Refusal = { ok: false, why: "nothing there", said: lightsNone.error };
const dialGadget: Gadget = { id: "nunchuk", kind: "nunchuk", name: "Nunchuk", addedAt: "", tokenAt: "" };
const capital = (words: string): string => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
export const notAnswering = (name: string): Refusal => ({ ok: false, why: "nothing there", said: `${name} isn’t answering` });

export function createHandLights(parts: HandLightsParts): HandLights {
  const now = parts.now ?? (() => Date.now());
  const later = parts.later ?? ((ms, work) => {
    const timer = setTimeout(work, ms);
    timer.unref();
    return () => clearTimeout(timer);
  });
  let at = allLights;
  let usedAt = -Infinity;
  let dial: Dial | null = null;
  let saying: { words: string; stop: () => void } | null = null;
  let last: Promise<unknown> = Promise.resolve();

  const every = (): readonly RoomLight[] => parts.room()?.lights() ?? [];
  const settled = (): string => (now() - usedAt >= pickKeptMs || !every().some((light) => light.id === at) ? allLights : at);
  const lightsAt = (id: string): readonly RoomLight[] => (id === allLights ? every() : every().filter((light) => light.id === id));
  const nameOf = (id: string): string => (id === allLights ? everyLightName : capital(lightsAt(id)[0]?.name ?? "That light"));
  const silentOf = (id: string): Refusal => (id === allLights ? noLightAnswers : notAnswering(nameOf(id)));
  const shut = (): Refusal | null => (parts.locked() ? { ok: false, why: "locked", said: lockedSaid } : parts.guest() ? { ok: false, why: "guest", said: notInGuestSaid } : every().length === 0 ? none : null);
  const use = (): string => {
    at = settled();
    usedAt = now();
    return at;
  };
  const tell = (words: string, ms = 0): void => {
    if (ms > 0 && saying !== null) return void (saying.words = words);
    saying?.stop();
    saying = null;
    if (ms === 0) return parts.tell(words);
    const mine = { words, stop: () => undefined as void };
    mine.stop = later(ms, () => {
      saying = null;
      parts.tell(mine.words);
    });
    saying = mine;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const mine = last.then(work);
    last = mine.catch(() => undefined);
    return mine;
  };
  const read = async (id: string): Promise<{ light: RoomLight; state: LightState | null }[]> => Promise.all(lightsAt(id).map(async (light) => ({ light, state: await light.adapter.read().catch(() => null) })));
  const send = async (id: string, lights: readonly RoomLight[], change: LightChange, said: string): Promise<RunDone> => {
    const room = parts.room();
    const no = shut();
    if (no !== null || room === undefined) return no ?? none;
    const { changed } = await room.set(lights, change, "hand");
    return changed.length === 0 ? silentOf(id) : { ok: true, said };
  };

  const dialOf = (id: string): Dial => {
    if (dial?.id === id) return dial;
    let lit: string[] = [];
    const turns = createTurns({
      now,
      later,
      levels: () => ({
        "lights-dim": {
          word: nameOf(id), step: dimStep, least: leastBrightness, everyMs: lightsEveryMs, setBy: ["swap"], shut,
          read: async () => {
            const seen = await read(id);
            if (seen.every((one) => one.state === null)) return silentOf(id);
            const on = seen.filter((one) => one.state?.on === true);
            lit = on.map((one) => one.light.id);
            return on.reduce((most, one) => Math.max(most, one.state?.brightness ?? 0), 0);
          },
        },
      }),
      run: async (_gadget, _button, ref) => {
        const chosen = lightsAt(id).filter((light) => lit.length === 0 || lit.includes(light.id));
        return { done: await inTurn(() => send(id, chosen, { brightness: Number(ref.with) }, `${nameOf(id)} ${String(ref.with)}%`)), move: null };
      },
    });
    dial = { id, turns, due: 0, busy: null };
    return dial;
  };
  const turnAll = async (one: Dial): Promise<RunDone> => {
    let done: RunDone = { ok: true, said: "" };
    while (one.due !== 0) {
      const steps = one.due;
      one.due = 0;
      ({ done } = await one.turns.turn(dialGadget, "stick", { move: "lights-dim" }, steps));
      if (!done.ok) one.due = 0;
    }
    if (done.said !== "") tell(done.said, done.ok ? levelSaidMs : 0);
    return done;
  };
  const swap = (id: string): Promise<RunDone> => inTurn(async () => {
    dial?.turns.pressed("swap");
    const seen = await read(id);
    const done = seen.length === 0 ? none : seen.every((one) => one.state === null) ? silentOf(id) : await (async () => {
      const on = !seen.some((one) => one.state?.on === true);
      return send(id, seen.map((one) => one.light), { on }, `${nameOf(id)} ${on ? "on" : "off"}`);
    })();
    dial?.turns.pressed("swap");
    tell(done.said);
    return done;
  });

  return {
    on: () => every().length > 0,
    picked: () => (now() - usedAt >= pickKeptMs || every().length === 0 ? null : settled()),
    async pick(steps) {
      const no = shut();
      if (no !== null) return no;
      const ids = [allLights, ...every().map((light) => light.id)];
      const from = ids.indexOf(use());
      const id = ids[(((from + steps) % ids.length) + ids.length) % ids.length];
      at = id;
      tell(nameOf(id));
      if ((await read(id)).some((one) => one.state !== null)) return { ok: true, said: nameOf(id) };
      if (at === id) tell(silentOf(id).said);
      return silentOf(id);
    },
    dim(steps) {
      const no = shut();
      if (no !== null) return Promise.resolve(no);
      const one = dialOf(use());
      one.due += steps;
      one.busy ??= turnAll(one).finally(() => {
        one.busy = null;
      });
      return one.busy;
    },
    async swap() {
      return shut() ?? swap(use());
    },
    async swapAll() {
      return shut() ?? swap(allLights);
    },
  };
}
