import type { FastifyInstance } from "fastify";
import { byOf } from "../controls/steps.js";
import { noScreen } from "../controls/routes.js";
import type { ControlsSetUp } from "../controls/setup.js";
import type { Session } from "../drive/session.js";
import type { GadgetsSetUp } from "../gadgets/setup.js";
import type { Gadget } from "../gadgets/gadgets.js";
import { notInGuestSaid } from "../gadgets/house-moves.js";
import { moveOf, type MoveEntry, type MoveRef, type RunAsk, type RunDone, type Runner } from "../gadgets/moves.js";
import { lockedSaid } from "../gadgets/presses.js";
import { createTurns } from "../gadgets/turns.js";
import type { Room } from "../lights/room.js";
import { SpotifyProblem } from "../spotify/auth.js";
import type { Item, SpotifyClient } from "../spotify/client.js";
import { mazeNotUp, type Maze } from "../maze/maze.js";
import type { JarvisDesk } from "../wall/jarvis.js";
import { shownMsOf } from "../wall/pages.js";
import type { Wand } from "../wand/wand.js";
import { createHand, musicOff, type Hand, type HandFrom } from "./hand.js";
import { createHandLights } from "./lights.js";
import { turnSaid, type Turning } from "./turning.js";
import { createKeptChoice, createKeptExtras, type KeptChoice, type KeptExtras } from "./kept.js";
import { isPin, nextPin, pinTitles, type ExtraDo } from "./sets.js";

export const nunchukButtons = { z: { press: { move: "pick" } }, c: { press: { move: "close" }, hold: { move: "menu" } } } as const;
export const nothingPlaying = "Nothing's playing to like";
export const likedWords = (name: string): string => `Liked ${name}`;
export const drivingSaid = "Drive mode has the Nunchuk: its menu is on the drive page";
export const setMove = "nunchuk-set";
export const setNotKept = "That couldn't be saved, so the Nunchuk's as it was";
export const stoppedSaid = "Stopped everything";
export const musicWentOn = (why: string): string => `The robot's stopped, but the music may not be. ${why}`;

export type NunchukWiring = {
  file?: string;
  gadgets: Pick<GadgetsSetUp, "register" | "runnerOf" | "levels">;
  controls: () => Pick<ControlsSetUp, "controls" | "step" | "told" | "first">;
  desk: Pick<JarvisDesk, "view">;
  room?: () => Room | undefined;
  music: Pick<SpotifyClient, "playing" | "save" | "pause"> | undefined;
  wand: Wand | undefined;
  turn: Omit<Turning, "say">;
  guest: () => boolean;
  locked: () => boolean;
  game?: Pick<Maze, "hold" | "tap">;
};
export type NunchukSetUp = { hand: (session: Session) => Hand; kept: KeptChoice; extras: KeptExtras; heard: () => boolean; lights: () => boolean; pickedLight: () => string | null; swapAllLights: () => Promise<RunDone>; driving: () => boolean; runFor: (ref: MoveRef, from: Pick<HandFrom, "id" | "name">, name: string) => Promise<RunDone> };

export function setUpNunchuk(app: FastifyInstance, wiring: NunchukWiring): NunchukSetUp {
  const kept = createKeptChoice({ file: wiring.file, note: (line) => app.log.warn({ nunchuk: { event: "choices" } }, line) });
  const extras = createKeptExtras({ file: wiring.file, note: (line) => app.log.warn({ nunchuk: { event: "extras" } }, line) });
  let stepping: Promise<unknown> = Promise.resolve();
  const by = byOf("nunchuk", nunchukButtons);
  const lights = createHandLights({ room: wiring.room ?? (() => undefined), tell: (words) => wiring.controls().told(words, false), guest: wiring.guest, locked: wiring.locked });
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
    if ((await kept.set({ ...kept.now(), pin: ask.with })) === "not saved") return { ok: false, why: "failed", said: setNotKept };
    return { ok: true, said: `Nunchuk: ${pinTitles[ask.with]}` };
  }) satisfies Runner);
  app.addHook("onReady", async () => {
    await kept.load();
    await extras.load();
  });

  const act = async (id: string, from: Pick<HandFrom, "id" | "name">): Promise<RunDone> => {
    const move = moveOf(id) as MoveEntry;
    if (move.id.startsWith("music-") && wiring.music === undefined) return { ok: false, why: "switched off", said: musicOff };
    const done = await run(move, gadgetOf(from));
    if (done.ok) wiring.controls().told(move.name, move.group === "wall");
    return done;
  };
  const stepSet = async (): Promise<RunDone> => {
    const has = { music: wiring.music !== undefined, lights: made?.view().lights === true, pointer: wiring.wand !== undefined };
    const now = kept.now();
    const pin = nextPin(now.pin, has);
    if ((await kept.set({ ...now, pin })) === "not saved") return { ok: false, why: "failed", said: setNotKept };
    wiring.controls().told(`Nunchuk: ${pinTitles[pin]}`, false);
    return { ok: true, said: `Nunchuk: ${pinTitles[pin]}` };
  };
  const stopAll = async (session: Session): Promise<RunDone> => {
    session.stop("asked");
    if (wiring.music === undefined) return { ok: true, said: stoppedSaid };
    try {
      const { playing } = await wiring.music.playing();
      if (playing) await wiring.music.pause(undefined);
    } catch (error) {
      return { ok: false, why: "failed", said: musicWentOn(error instanceof SpotifyProblem ? error.message : "Spotify didn't answer.") };
    }
    return { ok: true, said: stoppedSaid };
  };
  const extra = async (what: Exclude<ExtraDo, "none">, from: HandFrom, session: Session): Promise<RunDone> => {
    if (what === "stop") return stopAll(session);
    if (what === "next-set") {
      const next = stepping.then(stepSet);
      stepping = next.catch(() => undefined);
      return next;
    }
    if (what === "menu") return session.isOn() ? { ok: false, why: "nothing there", said: drivingSaid } : (await wiring.controls().step("menu", gadgetOf(from), by)) ?? { ok: false, why: "nothing there", said: noScreen.error };
    if (what === "lights") return lights.swapAll();
    return act({ home: "home", "play-pause": "music-play-pause" }[what], from);
  };

  return {
    kept,
    extras,
    heard: () => made?.heard() === true,
    lights: lights.on,
    pickedLight: lights.picked,
    swapAllLights: lights.swapAll,
    driving: () => made?.view().driving === true,
    async runFor(ref, from, name) {
      const move = moveOf(ref.move);
      if (move === null) return { ok: false, why: "nothing there", said: "The hub can't do that any more" };
      if (move.id.startsWith("music-") && wiring.music === undefined) return { ok: false, why: "switched off", said: musicOff };
      const gadget = gadgetOf(from), more = ref.with === undefined ? {} : { with: ref.with };
      const stepped = await wiring.controls().first({ move, how: "press", gadget, button: "z", ...more }, by);
      const done = stepped ?? (await run(move, gadget, more));
      wiring.controls().told(`${name}: ${done.ok ? move.name : done.said}`, stepped === null && done.ok && move.group === "wall");
      return done;
    },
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
        run: act,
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
        lights,
        turn: { ...wiring.turn, say: () => wiring.controls().told(turnSaid, false, by) },
        extras: extras.now,
        extra: (what, from) => extra(what, from, session),
        game: {
          hold: (who, x, y) => wiring.game?.hold(who, x, y),
          tap: (who) => wiring.game?.tap(who) ?? { ok: false, why: "nothing there", said: mazeNotUp },
          leave: (from) => run(moveOf("close") as MoveEntry, gadgetOf(from)),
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
