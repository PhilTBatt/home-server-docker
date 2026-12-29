import type { StepDo } from "../controls/steps.js";
import type { Session } from "../drive/session.js";
import type { HandAt } from "../drive/messages.js";
import { buttons, clamp, steady, type Sticks, type SticksReply } from "../drive/shared.js";
import { notInGuestSaid } from "../gadgets/house-moves.js";
import type { RunDone } from "../gadgets/moves.js";
import { doesOf, type Choice, type Does, type HandSet, type Steer } from "./sets.js";

export const pushIn = 0.6;
export const pushOut = 0.35;
export const againFirstMs = 400;
export const againMs = 150;
export const leanIn = 0.35;
export const leanOut = 0.15;
export const rollDegrees = 5;
export const aimDegrees = 4;
export const aimWide = 25;
export const pointASecond = 1.6;
export const mostGapMs = 100;
export const heldGoneMs = 400;
export const goneMs = 1_500;
export const tapMostMs = 600;
export const saidKeptMs = 5_000;
export const mostHands = 8;
const tiltDead = 4;
const tiltFull = 35;

export const appMoves = ["up", "down", "left", "right", "choose", "back", "next", "previous", "more"] as const;
export type AppMove = (typeof appMoves)[number];
export type HandSticks = Sticks & { y: number; at?: HandAt };
export type HandReply = SticksReply & { set: HandSet; app?: AppMove[] };
export type HandFrom = { who: string; id: string; name: string };
export type HandMove = "next-page" | "previous-page" | "music-play-pause" | "music-next" | "music-previous";
export type HandView = Choice & { set: HandSet; driving: boolean; heardMs: number | null; usedMs: number | null; does: readonly Does[]; music: boolean; pointer: boolean; said: { text: string; ok: boolean } | null };
export type HandDoes = {
  session: Pick<Session, "isOn" | "sticks" | "look">;
  choice: () => Choice;
  guest: () => boolean;
  drawer: () => boolean;
  wall: () => boolean;
  places: () => { lit: boolean } | null;
  elsewhere: () => void;
  page: () => string | null;
  music: () => boolean;
  step: (what: StepDo, from: HandFrom) => Promise<RunDone>;
  run: (move: HandMove, from: HandFrom) => Promise<RunDone>;
  volume: (steps: number, from: HandFrom) => Promise<RunDone>;
  like: () => Promise<RunDone>;
  pointer: { on: () => boolean; at: () => { x: number; y: number }; move: (x: number, y: number) => void; tap: () => RunDone };
  note?: (facts: { did: string; set: HandSet; ok: boolean }) => void;
  now?: () => number;
};
export type Hand = { take(from: HandFrom, sticks: HandSticks): HandReply; view(): HandView; heard(): boolean };

type Way = "up" | "down" | "left" | "right";
type Push = { way: Way | "wait" | null; nextAt: number };
type Press = { since: number; drive: number; slide: number; used: boolean; leant: boolean; rolled: number; at: { x: number; y: number } };
type Held = { boot: string; n: number; at: number; go: boolean; free: boolean; buttons: number; set: HandSet; push: Push; press: Press | null };

export const pointerOff = "The pointer needs the wand, which is switched off";
export const musicOff = "Spotify is switched off";

export function degreesOf(bent: number): number {
  if (bent === 0) return 0;
  const size = Math.abs(bent);
  const root = Math.sqrt(size * size + 1 / 27);
  return Math.sign(bent) * (tiltDead + (tiltFull - tiltDead) * (Math.cbrt(size + root) + Math.cbrt(size - root)));
}

function wayOf(x: number, y: number, least: number): Way | null {
  if (Math.max(Math.abs(x), Math.abs(y)) < least) return null;
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? "right" : "left";
  return y > 0 ? "up" : "down";
}

export function createHand(does: HandDoes): Hand {
  const now = does.now ?? steady;
  const hands = new Map<string, Held>();
  let heardAt: number | null = null;
  let usedAt: number | null = null;
  let shown: HandSet | null = null;
  let said: { text: string; ok: boolean; at: number } | null = null;

  const wanted = (from?: HandAt): HandSet => {
    const { pin } = does.choice();
    if (does.session.isOn() && (pin === "auto" || does.session.look().menu)) return "robot";
    if ((pin === "auto" || pin === "menus") && (from === "app" || (from === "app-wall" && !does.wall()))) return "app";
    if (does.drawer()) return "menus";
    if (pin !== "auto") return pin;
    return does.page() === "music" && does.places()?.lit !== true ? "music" : "menus";
  };
  const did = (what: string, set: HandSet, work: Promise<RunDone>, loud = true): void => {
    const told = (done: RunDone): void => {
      if (loud || !done.ok) said = { text: done.said, ok: done.ok, at: now() };
      if (loud || !done.ok) does.note?.({ did: what, set, ok: done.ok });
    };
    work.then(told, () => told({ ok: false, why: "failed", said: "The hub couldn't do that just now" }));
  };
  const pushed = (push: Push, x: number, y: number, at: number): { push: Push; way: Way | null } => {
    if (push.way !== null && wayOf(x, y, pushOut) === null) return { push: { way: null, nextAt: Infinity }, way: null };
    if (push.way === "wait") return { push, way: null };
    const way = wayOf(x, y, push.way === null ? pushIn : pushOut);
    if (way === null) return { push, way: null };
    if (way !== push.way) return wayOf(x, y, pushIn) === null ? { push, way: null } : { push: { way, nextAt: at + againFirstMs }, way };
    return at >= push.nextAt ? { push: { way, nextAt: at + againMs }, way } : { push, way: null };
  };

  const menus = (from: HandFrom, set: HandSet, one: HandSticks, press: Press | null, way: Way | null): void => {
    if (way !== null) did(way, set, does.step(way, from), false);
    if (press === null) return;
    const lean = one.slide - press.slide;
    if (Math.abs(lean) < leanOut) press.leant = false;
    if (press.leant || Math.abs(lean) < leanIn) return;
    press.leant = press.used = true;
    if (does.drawer()) return;
    if (does.places() !== null) return did(lean > 0 ? "next-place" : "previous-place", set, does.step(lean > 0 ? "rb" : "lb", from), false);
    const move = lean > 0 ? "next-page" : "previous-page";
    did(move, set, does.run(move, from));
  };
  const app = (one: HandSticks, press: Press | null, way: Way | null): AppMove[] => {
    const moves: AppMove[] = way === null ? [] : [way];
    if (press === null) return moves;
    const lean = one.slide - press.slide;
    if (Math.abs(lean) < leanOut) press.leant = false;
    if (press.leant || Math.abs(lean) < leanIn) return moves;
    press.leant = press.used = true;
    return [...moves, lean > 0 ? "next" : "previous"];
  };
  const music = (from: HandFrom, set: HandSet, one: HandSticks, press: Press | null, way: Way | null, fresh: boolean): void => {
    if (way === "up" || way === "down") did("volume", set, does.volume(way === "up" ? 1 : -1, from), false);
    else if (way !== null && fresh) did(way === "right" ? "music-next" : "music-previous", set, does.run(way === "right" ? "music-next" : "music-previous", from));
    if (press === null) return;
    const steps = Math.trunc((degreesOf(one.slide) - degreesOf(press.slide)) / rollDegrees);
    if (steps === press.rolled) return;
    const more = steps - press.rolled;
    press.rolled = steps;
    press.used = true;
    did("volume", set, does.volume(more, from), false);
  };
  const point = (one: HandSticks, press: Press | null, gap: number): void => {
    if (!does.pointer.on()) return;
    if (press === null) {
      if (one.spin === 0 && one.y === 0) return;
      const at = does.pointer.at();
      const far = (pointASecond * Math.min(gap, mostGapMs)) / 1000;
      return does.pointer.move(clamp(at.x + one.spin * far, -1, 1), clamp(at.y - one.y * far, -1, 1));
    }
    const across = degreesOf(one.slide) - degreesOf(press.slide);
    const up = degreesOf(one.drive) - degreesOf(press.drive);
    if (!press.used && Math.hypot(across, up) < aimDegrees) return;
    press.used = true;
    does.pointer.move(clamp(press.at.x + across / aimWide, -1, 1), clamp(press.at.y - up / aimWide, -1, 1));
  };
  const tapped = (from: HandFrom, set: HandSet): void => {
    if (set === "menus") did("pick", set, does.step("choose", from));
    if (set === "music") did("music-play-pause", set, does.run("music-play-pause", from));
    if (set === "pointer") did("click", set, Promise.resolve(does.pointer.on() ? does.pointer.tap() : { ok: false, why: "switched off", said: pointerOff }));
  };
  const drives = (one: HandSticks, steer: Steer, menuUp: boolean): Pick<Sticks, "drive" | "slide" | "spin"> =>
    menuUp ? { drive: one.y, slide: 0, spin: 0 } : steer === "stick" ? { drive: one.y, slide: 0, spin: one.spin } : { drive: one.drive, slide: one.slide, spin: one.spin };

  return {
    take(from, one) {
      const at = now();
      const was = hands.get(from.who);
      const same = was !== undefined && was.boot === one.boot;
      const { y, at: place, ...sticks } = one;
      if (same && one.n <= was.n) return { ...does.session.sticks(from.who, from.name, sticks), set: was.set };
      heardAt = at;
      if (one.go || one.buttons !== 0 || wayOf(one.spin, y, pushIn) !== null) usedAt = at;
      if (does.guest()) {
        hands.delete(from.who);
        if (one.go || one.buttons !== 0) said = { text: notInGuestSaid, ok: false, at };
        return { ...does.session.sticks(from.who, from.name, { ...sticks, go: false, drive: 0, slide: 0, spin: 0, buttons: 0 }), set: wanted(place) };
      }
      const near = same && at - was.at <= (was.go ? heldGoneMs : goneMs) ? was : null;
      const want = wanted(place);
      const stays = near !== null && near.go && one.go && (near.set !== "robot" || does.session.isOn());
      const set = stays ? near.set : want;
      const changed = near === null || near.set !== set;
      const free = !one.go || (near !== null && near.free && !changed);
      const go = one.go && free;
      const letGo = near !== null && near.press !== null && !one.go;
      const press = !go ? null : near?.press ?? { since: at, drive: one.drive, slide: one.slide, used: false, leant: false, rolled: 0, at: does.pointer.at() };
      const from0: Push = changed ? { way: "wait", nextAt: Infinity } : near.push;
      const { push, way } = pushed(from0, one.go ? 0 : one.spin, one.go ? 0 : y, at);
      const down = same ? one.buttons & ~was.buttons : 0;
      const driving = does.session.isOn();
      shown = set;
      hands.delete(from.who);
      hands.set(from.who, { boot: one.boot, n: one.n, at, go: one.go, free, buttons: one.buttons, set, push, press });
      for (const oldest of [...hands.keys()].slice(0, -mostHands)) hands.delete(oldest);

      const { steer } = does.choice();
      const still = { go: false, drive: 0, slide: 0, spin: 0 };
      const reply = does.session.sticks(from.who, from.name, set === "robot" ? { ...sticks, ...((one.buttons & buttons.menu) === 0 ? drives(one, steer, does.session.look().menu) : { ...still }), go } : { ...sticks, ...still, buttons: one.buttons & buttons.menu });
      const picks = letGo && near.set !== "robot" && near.press?.used === false && at - near.press.since <= tapMostMs;
      if (driving && (down & buttons.menu) !== 0 && does.wall()) does.elsewhere();
      if (set === "app") {
        const moves = app(one, press, way);
        if (picks && near.set === "app") moves.push("choose");
        if ((down & buttons.swap) !== 0) moves.push("back");
        if ((down & buttons.menu) !== 0 && !driving) moves.push("more");
        return { ...reply, set, ...(moves.length === 0 ? {} : { app: moves }) };
      }
      if (picks) tapped(from, near.set);
      if (set !== "robot") {
        if (set === "menus") menus(from, set, one, press, way);
        if (set === "music") music(from, set, one, press, way, way !== null && from0.way !== way);
        if (set === "pointer") point(one, press, near === null ? 0 : at - near.at);
        if ((down & buttons.swap) !== 0) {
          if (set === "music") did("like", set, does.like());
          else did("back", set, does.step("back", from));
        }
        if ((down & buttons.menu) !== 0 && !driving) did("menu", set, does.step("menu", from));
      }
      return { ...reply, set };
    },
    view() {
      const at = now();
      const choice = does.choice();
      const live = heardAt !== null && at - heardAt <= goneMs;
      const set = live && shown !== null ? shown : wanted();
      const driving = does.session.isOn();
      return { ...choice, set, driving, heardMs: heardAt === null ? null : at - heardAt, usedMs: usedAt === null ? null : at - usedAt, does: doesOf(set, choice.steer, driving && does.session.look().menu, does.places() !== null && choice.pin !== "music"), music: does.music(), pointer: does.pointer.on(), said: said !== null && at - said.at <= saidKeptMs ? { text: said.text, ok: said.ok } : null };
    },
    heard: () => heardAt !== null,
  };
}
