import type { FastifyInstance } from "fastify";
import { byOf } from "../controls/steps.js";
import { noScreen } from "../controls/routes.js";
import type { ControlsSetUp } from "../controls/setup.js";
import type { Session } from "../drive/session.js";
import type { GadgetsSetUp } from "../gadgets/setup.js";
import type { Gadget } from "../gadgets/gadgets.js";
import { notInGuestSaid } from "../gadgets/house-moves.js";
import { moveOf, type MoveEntry, type RunAsk, type RunDone, type Runner } from "../gadgets/moves.js";
import { lockedSaid } from "../gadgets/presses.js";
import { createTurns } from "../gadgets/turns.js";
import { SpotifyProblem } from "../spotify/auth.js";
import type { Item, SpotifyClient } from "../spotify/client.js";
import type { JarvisDesk } from "../wall/jarvis.js";
import { shownMsOf } from "../wall/pages.js";
import type { Wand } from "../wand/wand.js";
import { createHand, musicOff, type Hand, type HandFrom } from "./hand.js";
import { createKeptChoice, type KeptChoice } from "./kept.js";
import { isPin, pinTitles } from "./sets.js";

export const nunchukButtons = { z: { press: { move: "pick" } }, c: { press: { move: "close" }, hold: { move: "menu" } } } as const;
export const nothingPlaying = "Nothing's playing to like";
export const likedWords = (name: string): string => `Liked ${name}`;
export const drivingSaid = "Drive mode has the Nunchuk: its menu is on the drive page";
export const setMove = "nunchuk-set";

export type NunchukWiring = {
  file?: string;
  gadgets: Pick<GadgetsSetUp, "register" | "runnerOf" | "levels">;
  controls: () => Pick<ControlsSetUp, "controls" | "step" | "told">;
  desk: Pick<JarvisDesk, "view">;
  music: Pick<SpotifyClient, "playing" | "save"> | undefined;
  wand: Wand | undefined;
  guest: () => boolean;
  locked: () => boolean;
};
export type NunchukSetUp = { hand: (session: Session) => Hand; kept: KeptChoice; heard: () => boolean };

export function setUpNunchuk(app: FastifyInstance, wiring: NunchukWiring): NunchukSetUp {
  const kept = createKeptChoice({ file: wiring.file, note: (line) => app.log.warn({ nunchuk: { event: "choices" } }, line) });
  const by = byOf("nunchuk", nunchukButtons);
  let made: Hand | null = null;
  let seq = 0;
  const next = (): number => (seq = Math.max(seq + 1, Date.now()));
  const gadgetOf = (from: Pick<HandFrom, "id" | "name">): Gadget => ({ id: from.id, kind: "nunchuk", name: from.name, addedAt: "", tokenAt: "" });
  const house = wiring.gadgets.runnerOf("house");
  const run = (move: MoveEntry, gadget: Gadget, more: Partial<RunAsk> = {}): Promise<RunDone> => (move.group === "house" ? house : wiring.gadgets.runnerOf(move.group))({ move, how: "press", gadget, button: "z", ...more });
  const turns = createTurns({
    levels: wiring.gadgets.levels,
    now: () => Date.now(),
    later(ms, work) {
      const timer = setTimeout(work, ms);
      timer.unref();
      return () => clearTimeout(timer);
    },
    async run(gadget, button, ref, how) {
      const move = moveOf(ref.move);
      return move === null ? { done: { ok: false, why: "nothing there", said: "" }, move } : { done: await run(move, gadget, { how, button, ...(ref.with === undefined ? {} : { with: ref.with }) }), move };
    },
  });

  wiring.gadgets.register("house", (async (ask) => {
    if (ask.move.id !== setMove) return house(ask);
    if (wiring.locked()) return { ok: false, why: "locked", said: lockedSaid };
    if (wiring.guest()) return { ok: false, why: "guest", said: notInGuestSaid };
    if (!isPin(ask.with)) return { ok: false, why: "nothing there", said: "The Nunchuk has nothing by that name" };
    if ((await kept.set({ ...kept.now(), pin: ask.with })) === "not saved") return { ok: false, why: "failed", said: "That couldn't be saved, so the Nunchuk's as it was" };
    return { ok: true, said: `Nunchuk: ${pinTitles[ask.with]}` };
  }) satisfies Runner);
  app.addHook("onReady", () => kept.load());

  return {
    kept,
    heard: () => made?.heard() === true,
    hand(session) {
      made = createHand({
        session,
        choice: kept.now,
        guest: wiring.guest,
        drawer: () => wiring.controls().controls.drawer(Date.now()) !== null,
        wall: () => wiring.controls().controls.lead(Date.now()) !== null,
        places() {
          const { controls } = wiring.controls();
          const at = Date.now();
          return controls.places(at) ? { lit: controls.lit(at) !== null } : null;
        },
        elsewhere: () => wiring.controls().told(drivingSaid, false),
        page() {
          const open = wiring.desk.view(Date.now()).page;
          return open === null || open.ageMs >= shownMsOf(open) ? null : open.id;
        },
        music: () => wiring.music !== undefined,
        step: async (what, from) => (await wiring.controls().step(what, gadgetOf(from), by)) ?? { ok: false, why: "nothing there", said: noScreen.error },
        async run(id, from) {
          const move = moveOf(id) as MoveEntry;
          if (move.group === "house" && wiring.music === undefined) return { ok: false, why: "switched off", said: musicOff };
          const done = await run(move, gadgetOf(from));
          if (done.ok) wiring.controls().told(move.name, move.group === "wall");
          return done;
        },
        async volume(steps, from) {
          if (wiring.music === undefined) return { ok: false, why: "switched off", said: musicOff };
          return (await turns.turn(gadgetOf(from), "stick", { move: "music-volume" }, steps)).done;
        },
        async like() {
          if (wiring.music === undefined) return { ok: false, why: "switched off", said: musicOff };
          if (wiring.guest()) return { ok: false, why: "guest", said: notInGuestSaid };
          let item: Item | null;
          try {
            ({ item } = await wiring.music.playing());
            if (item === null) return { ok: false, why: "nothing there", said: nothingPlaying };
            await wiring.music.save([item.uri]);
          } catch (error) {
            if (error instanceof SpotifyProblem) return { ok: false, why: "failed", said: error.message };
            throw error;
          }
          wiring.controls().told(likedWords(item.name), false);
          return { ok: true, said: likedWords(item.name) };
        },
        pointer: {
          on: () => wiring.wand !== undefined,
          at: () => wiring.wand?.view(0, Date.now()) ?? { x: 0, y: 0 },
          move: (x, y) => void wiring.wand?.move({ seq: next(), x, y }, Date.now()),
          tap: () => (typeof wiring.wand?.gesture({ seq: next(), kind: "tap" }, Date.now()) === "object" ? { ok: true, said: "Clicked" } : { ok: false, why: "failed", said: "That was too many clicks at once" }),
        },
        note: (facts) => app.log.info({ nunchuk: facts }, "the Nunchuk did something"),
      });
      return made;
    },
  };
}
