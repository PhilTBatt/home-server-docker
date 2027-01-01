import type { StepDo } from "../controls/steps.js";
import type { Session } from "../drive/session.js";
import type { HandAt } from "../drive/messages.js";
import { buttons, clamp, steady, type Sticks, type SticksReply } from "../drive/shared.js";
import type { Look } from "../bench/look.js";
import { notInGuestSaid } from "../gadgets/house-moves.js";
import type { RunDone } from "../gadgets/moves.js";
import { freshThing, lookWithin, type Turning } from "./turning.js";
import { doesOf, doesOfExtras, extraGpios, type Choice, type Does, type ExtraDo, type ExtraSeen, type HandSet, type Steer } from "./sets.js";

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
export const turnWide = 3;
export const turnTall = 1.5;
export const turnDead = 3;
export const spinASecond = 60;
export const zoomASecond = 1.2;
export const mostGapMs = 100;
export const heldGoneMs = 400;
export const goneMs = 1_500;
export const tapMostMs = 600;
export const saidKeptMs = 5_000;
export const usedLatelyMs = 4_000;
export const mostHands = 8;
const tiltDead = 4;
const tiltFull = 35;

export const appMoves = ["up", "down", "left", "right", "choose", "back", "next", "previous", "more"] as const;
export type AppMove = (typeof appMoves)[number];
export const gamePage = "maze";
export const gameStick = 0.15;
export const roomPage = "myroom";
export type HandSticks = Sticks & { y: number; at?: HandAt; extra?: number; drawing?: true };
export type HandReply = SticksReply & { set: HandSet; app?: AppMove[]; look?: Look };
export type HandFrom = { who: string; id: string; name: string };
export type HandMove = "next-page" | "previous-page" | "music-play-pause" | "music-next" | "music-previous";
export type HandView = Choice & { set: HandSet; driving: boolean; heardMs: number | null; usedMs: number | null; does: readonly Does[]; music: boolean; lights: boolean; pointer: boolean; extras: ExtraSeen[]; said: { text: string; ok: boolean } | null };
export type HandDoes = {
  session: Pick<Session, "isOn" | "sticks" | "look" | "stop">;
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
  lights: { on: () => boolean; pick: (steps: number, from: HandFrom) => Promise<RunDone>; dim: (steps: number, from: HandFrom) => Promise<RunDone>; swap: (from: HandFrom) => Promise<RunDone> };
  game: { hold: (who: string, x: number, y: number) => void; tap: (who: string) => RunDone; leave: (from: HandFrom) => Promise<RunDone> };
  extras: () => readonly ExtraDo[];
  extra: (what: Exclude<ExtraDo, "none">, from: HandFrom) => Promise<RunDone>;
  turn: Turning;
  pointer: { on: () => boolean; at: () => { x: number; y: number }; move: (x: number, y: number) => void; tap: () => RunDone };
  note?: (facts: { did: string; set: HandSet; ok: boolean }) => void;
  now?: () => number;
};
export type Hand = { take(from: HandFrom, sticks: HandSticks): HandReply; view(): HandView; heard(): boolean };

type Way = "up" | "down" | "left" | "right";
type Push = { way: Way | "wait" | null; nextAt: number };
type Press = { since: number; drive: number; slide: number; used: boolean; leant: boolean; rolled: number; at: { x: number; y: number }; look: Look };
type Held = { boot: string; n: number; at: number; go: boolean; free: boolean; buttons: number; extra: number; set: HandSet; push: Push; press: Press | null; look: Look; usedAt: number };

export const pointerOff = "The pointer needs the wall, which is switched off";
export const musicOff = "Spotify is switched off";
export const robotStopped = "Stopped the robot";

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
  let toldTurn: number | null = null;
  const extraAt = new Map<number, number>();
  let said: { text: string; ok: boolean; at: number } | null = null;

  const wanted = (from?: HandAt): HandSet => {
    const { pin: chosen } = does.choice();
    const pin = chosen === "lights" && !does.lights.on() ? "auto" : chosen;
    if (does.session.isOn() && (pin === "auto" || does.session.look().menu)) return "robot";
    if ((pin === "auto" || pin === "menus") && (from === "app" || (from === "app-wall" && !does.wall()))) return "app";
    if (does.drawer()) return "menus";
    if (pin !== "auto") return pin;
    if (from === "studio") return "turn";
    const page = does.page();
    if (page === gamePage) return "game";
    if (does.places()?.lit === true) return "menus";
    return does.turn.on() ? "turn" : page === "music" ? "music" : page === roomPage && does.lights.on() ? "lights" : "menus";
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
  const rolled = (one: HandSticks, press: Press): number => {
    const steps = Math.trunc((degreesOf(one.slide) - degreesOf(press.slide)) / rollDegrees);
    const more = steps - press.rolled;
    if (more === 0) return 0;
    press.rolled = steps;
    press.used = true;
    return more;
  };
  const music = (from: HandFrom, set: HandSet, one: HandSticks, press: Press | null, way: Way | null, fresh: boolean): void => {
    if (way === "up" || way === "down") did("volume", set, does.volume(way === "up" ? 1 : -1, from), false);
    else if (way !== null && fresh) did(way === "right" ? "music-next" : "music-previous", set, does.run(way === "right" ? "music-next" : "music-previous", from));
    if (press === null) return;
    const more = rolled(one, press);
    if (more !== 0) did("volume", set, does.volume(more, from), false);
  };
  const lights = (from: HandFrom, one: HandSticks, press: Press | null, way: Way | null, fresh: boolean): void => {
    if (way === "up" || way === "down") did("lights-dim", "lights", does.lights.dim(way === "up" ? 1 : -1, from), false);
    else if (way !== null && fresh) did(way === "right" ? "next-light" : "previous-light", "lights", does.lights.pick(way === "right" ? 1 : -1, from));
    if (press === null) return;
    const more = rolled(one, press);
    if (more !== 0) did("lights-dim", "lights", does.lights.dim(more, from), false);
  };
  const game = (who: string, one: HandSticks): void => {
    const spin = one.go ? 0 : one.spin;
    const stick = Math.hypot(spin, one.y) >= gameStick;
    does.game.hold(who, stick ? spin : one.slide, stick ? one.y : one.drive);
  };
  const turned = (one: HandSticks, press: Press | null, gap: number, from: Look): Look => {
    const share = Math.min(gap, mostGapMs) / 1000;
    const zoom = from.zoom * Math.exp(one.y * zoomASecond * share);
    if (press === null) return lookWithin({ ...from, yaw: from.yaw + one.spin * spinASecond * share, zoom });
    const across = degreesOf(one.slide) - degreesOf(press.slide);
    const up = degreesOf(one.drive) - degreesOf(press.drive);
    const far = Math.hypot(across, up);
    if (one.y !== 0 || far > turnDead) press.used = true;
    const by = far > turnDead ? (far - turnDead) / far : 0;
    return lookWithin({ yaw: press.look.yaw + across * by * turnWide, pitch: press.look.pitch - up * by * turnTall, zoom });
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
    if (set === "lights") did("lights-switch", set, does.lights.swap(from));
    if (set === "game") did("game-tap", set, Promise.resolve(does.game.tap(from.who)), false);
    if (set === "turn") did("turn-home", set, Promise.resolve((does.turn.home(), { ok: true, said: "" })), false);
    if (set === "pointer") did("click", set, Promise.resolve(does.pointer.on() ? does.pointer.tap() : { ok: false, why: "switched off", said: pointerOff }));
  };
  const drives = (one: HandSticks, steer: Steer, menuUp: boolean): Pick<Sticks, "drive" | "slide" | "spin"> =>
    menuUp ? { drive: one.y, slide: 0, spin: 0 } : steer === "stick" ? { drive: one.y, slide: 0, spin: one.spin } : { drive: one.drive, slide: one.slide, spin: one.spin };

  return {
    take(from, one) {
      const at = now();
      const was = hands.get(from.who);
      const same = was !== undefined && was.boot === one.boot;
      const { y, at: place, extra = 0, drawing, ...sticks } = one;
      if (same && one.n <= was.n) return { ...does.session.sticks(from.who, from.name, sticks), set: was.set };
      heardAt = at;
      if (one.go || one.buttons !== 0 || extra !== 0 || wayOf(one.spin, y, pushIn) !== null) usedAt = at;
      const chosen = extraGpios.map((_, index) => ((extra & (1 << index)) === 0 ? "none" : (does.extras()[index] ?? "none")));
      for (const index of extraGpios.keys()) if ((extra & (1 << index)) !== 0) extraAt.set(index, at);
      if (chosen.includes("stop")) does.session.stop("asked");
      if (does.guest()) {
        hands.delete(from.who);
        if (chosen.includes("stop")) said = { text: robotStopped, ok: true, at };
        else if (one.go || one.buttons !== 0 || extra !== 0) said = { text: notInGuestSaid, ok: false, at };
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
      const studio = place === "studio" && set === "turn";
      const own = same ? was.look : { ...freshThing };
      const press = !go ? null : near?.press ?? { since: at, drive: one.drive, slide: one.slide, used: false, leant: false, rolled: 0, at: does.pointer.at(), look: studio ? own : does.turn.at() };
      const from0: Push = changed ? { way: "wait", nextAt: Infinity } : near.push;
      const { push, way } = pushed(from0, one.go ? 0 : one.spin, one.go ? 0 : y, at);
      const down = same ? one.buttons & ~was.buttons : 0;
      const extraDown = same ? extra & ~was.extra : 0;
      const driving = does.session.isOn();
      const usedNow = one.go || way === "up" || way === "down" || (set !== "turn" && (one.buttons !== 0 || extra !== 0 || wayOf(one.spin, y, pushIn) !== null));
      const handUsedAt = usedNow ? at : (was?.usedAt ?? -Infinity);
      const opening = set === "turn" && !studio && at - handUsedAt <= usedLatelyMs ? does.turn.opening() : null;
      if (opening !== null && opening !== toldTurn) {
        toldTurn = opening;
        does.turn.say();
      }
      shown = set;
      hands.delete(from.who);
      hands.set(from.who, { boot: one.boot, n: one.n, at, go: one.go, free, buttons: one.buttons, extra, set, push, press, look: own, usedAt: handUsedAt });
      for (const oldest of [...hands.keys()].slice(0, -mostHands)) hands.delete(oldest);

      const { steer } = does.choice();
      const still = { go: false, drive: 0, slide: 0, spin: 0 };
      const reply = does.session.sticks(from.who, from.name, set === "robot" ? { ...sticks, ...((one.buttons & buttons.menu) === 0 ? drives(one, steer, does.session.look().menu) : { ...still }), go } : { ...sticks, ...still, buttons: one.buttons & buttons.menu });
      const picks = letGo && drawing !== true && near.set !== "robot" && near.press?.used === false && at - near.press.since <= tapMostMs;
      if (driving && (down & buttons.menu) !== 0 && does.wall()) does.elsewhere();
      const inApp = (what: ExtraDo): boolean => set === "app" && what === "menu" && !driving;
      for (const [index, what] of chosen.entries()) if ((extraDown & (1 << index)) !== 0 && what !== "none" && !inApp(what)) did(`extra-${what}`, set, does.extra(what, from));
      if (set === "app") {
        const moves = app(one, press, way);
        if (picks && near.set === "app") moves.push("choose");
        if ((down & buttons.swap) !== 0) moves.push("back");
        if (((down & buttons.menu) !== 0 && !driving) || chosen.some((what, index) => (extraDown & (1 << index)) !== 0 && inApp(what))) moves.push("more");
        return { ...reply, set, ...(moves.length === 0 ? {} : { app: moves }) };
      }
      if (studio) {
        const look = picks && near.set === "turn" ? { ...freshThing } : turned(one, press, changed ? 0 : at - near.at, own);
        (hands.get(from.who) as Held).look = look;
        if ((down & buttons.menu) !== 0 && !driving) did("menu", set, does.step("menu", from));
        return { ...reply, set, look, ...((down & buttons.swap) === 0 ? {} : { app: ["back"] }) };
      }
      if (picks) tapped(from, near.set);
      if (set !== "robot") {
        if (set === "menus") menus(from, set, one, press, way);
        if (set === "music") music(from, set, one, press, way, way !== null && from0.way !== way);
        if (set === "lights") lights(from, one, press, way, way !== null && from0.way !== way);
        if (set === "game") game(from.who, one);
        if (set === "turn") {
          const across = Math.abs(one.spin) > Math.abs(y);
          if (!picks) does.turn.to(turned({ ...one, spin: 0, y: across || push.way === "wait" ? 0 : y }, press, changed ? 0 : at - near.at, does.turn.at()), press !== null);
          if ((way === "left" || way === "right") && from0.way !== way) did(way, set, does.step(way, from), false);
        }
        if (set === "pointer") point(one, press, near === null ? 0 : at - near.at);
        if ((down & buttons.swap) !== 0) {
          if (set === "music") did("like", set, does.like());
          else if (set === "game") did("leave", set, does.game.leave(from));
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
      return { ...choice, set, driving, heardMs: heardAt === null ? null : at - heardAt, usedMs: usedAt === null ? null : at - usedAt, does: [...doesOf(set, choice.steer, driving && does.session.look().menu, does.places() !== null && choice.pin !== "music" && choice.pin !== "lights"), ...doesOfExtras(does.extras())], music: does.music(), lights: does.lights.on(), pointer: does.pointer.on(), extras: extraGpios.map((gpio, index) => ({ gpio, does: does.extras()[index] ?? "none", pressedMs: extraAt.has(index) ? at - (extraAt.get(index) as number) : null })), said: said !== null && at - said.at <= saidKeptMs ? { text: said.text, ok: said.ok } : null };
    },
    heard: () => heardAt !== null,
  };
}
