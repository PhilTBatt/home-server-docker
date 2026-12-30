import { randomBytes } from "node:crypto";
import type { LookCount } from "../benchcam/looks.js";
import type { OffWhy, Session } from "./session.js";
import { apart, plain, sameView, smallOf, somethingMoved, type Small } from "./small-picture.js";
import { doesOf, endWords, pictureUsd, selfId, selfLimits, selfMoves, selfName, selfSpeed, selfTimes, type EndWhy, type ForHim, type GoAsk, type HimselfTold, type HisEnd, type Home, type LastMove, type Left, type Moved, type NoWhy, type Phase, type Plan, type PlanAsk, type ShortWhy, type Way } from "./himself-shared.js";
import { steady, type Look, type Place, type Sticks } from "./shared.js";

type Given = { n: number; bytes: Buffer; small: Small; at: number };
type Move = { way: Exclude<Way, "stay">; askedAt: number; from: number | null; forMs: number; fedAt: number; rolledMs: number; seenAt: number; doneAt: number | null };
type Go = {
  id: string;
  goal: GoAsk["goal"];
  asked: string;
  at: number;
  heardAt: number;
  phase: Phase;
  given: Given | null;
  plan: Plan | null;
  planned: boolean;
  spent: boolean;
  move: Move | null;
  moved: Moved | null;
  last: LastMove | null;
  stillAt: number;
  pictures: number;
  moves: number;
  same: number;
  close: number;
  busy: number;
  behindMs: number;
  waitingAt: number | null;
  lateAt: number | null;
  n: number;
  boot: string | null;
};
type Sight = { n: number; at: number; beforeAt: number };
type Held = { boot: string; sticks: Sticks; from: Sticks; at: number };
export type Picked = ForHim & { bytes: Buffer };
export type Himself = {
  isOn(): boolean;
  count(): number;
  told(): HimselfTold;
  frame(): { n: number; bytes: Buffer } | null;
  start(ask: GoAsk): { go: string } | { why: NoWhy };
  look(go: string): Picked | "wait" | { why: NoWhy };
  plan(ask: PlanAsk): { does: string } | { why: NoWhy };
  move(go: string, picture: number): "begun" | { why: NoWhy };
  moved(go: string): Moved | null;
  isGoing(go: string): boolean;
  whyOver(): NoWhy;
  hold(go: string): boolean;
  end(why: HisEnd, say?: string): void;
  off(why: OffWhy): void;
  touched(who: string, sticks: Sticks): void;
  signs(id: string, boot: string): void;
  pressed(): void;
  tick(): void;
};
export type HimselfOptions = {
  session: Pick<Session, "isOn" | "wants" | "look" | "see" | "sticks" | "drop" | "setup" | "tallies" | "filming" | "owns">;
  guest: () => boolean;
  locked: () => boolean;
  bedtime: () => boolean;
  looks: LookCount;
  now?: () => number;
  date?: () => number;
  newId?: () => string;
  changed?: () => void;
  ended?: (facts: { why: EndWhy; seconds: number; pictures: number; moves: number }) => void;
};

const turnBetween = (from: number, to: number): number => ((((to - from + 180) % 360) + 360) % 360) - 180;

export function homeFrom(at: Place | null, home: Place | null): Home | null {
  if (at === null || home === null) return null;
  const x = home.x - at.x;
  const y = home.y - at.y;
  const mm = Math.round(Math.hypot(x, y));
  const by = mm === 0 ? 0 : Math.round(turnBetween(at.turn, (Math.atan2(x, y) * 180) / Math.PI));
  const way = Math.abs(by) <= 30 ? "ahead" : Math.abs(by) >= 150 ? "behind" : by < 0 ? "left" : "right";
  return { way, degrees: Math.abs(by), mm };
}

export function createHimself(options: HimselfOptions): Himself {
  const { session } = options;
  const now = options.now ?? steady;
  const date = options.date ?? Date.now;
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  let count = 0;
  let go: Go | null = null;
  let ended: { why: EndWhy; say: string; at: number } | null = null;
  let sight: Sight | null = null;
  let tickedAt = now();
  let home: { boot: string | null; at: Place } | null = null;
  const hands = new Map<string, Held>();
  let signed: string | null = null;

  const bump = (): void => {
    count += 1;
    options.changed?.();
  };
  const canSign = (): boolean => session.wants() === "pretend" || (signed !== null && session.owns("robot", signed));
  const eye = (): string => (session.wants() === "pretend" ? "pretend-robot" : "robot");
  const left = (): Left => ({
    pictures: go === null ? selfLimits.pictures : selfLimits.pictures - go.pictures,
    moves: go === null ? selfLimits.moves : selfLimits.moves - go.moves,
    seconds: Math.max(0, Math.round((go === null ? selfTimes.goMostMs : go.at + selfTimes.goMostMs - now()) / 1000)),
  });
  const shutWhy = (): EndWhy | null => (options.locked() ? "locked" : options.guest() ? "guests" : options.bedtime() ? "bedtime" : null);
  const heldNow = (look: Look): boolean => look.menu || (look.driver !== null && look.driver.id !== selfId) || [...hands.values()].some((one) => one.sticks.go && now() - one.at <= selfTimes.handOldMs);
  const robotWhy = (look: Look): EndWhy | null => {
    if (look.robot === null || !look.robot.there) return "no-robot";
    return look.stopped === "tipped" || look.stopped === "low" ? look.stopped : null;
  };
  const ahead = (look: Look): { heard: boolean; mm: number | null } => {
    const pings = look.echoes.filter((one) => Math.abs(one.a) <= selfLimits.aheadDegrees && one.ageMs <= selfTimes.sensorMostMs);
    const near = pings.flatMap((one) => (one.mm === null ? [] : [one.mm]));
    return { heard: near.length > 0, mm: near.length === 0 ? null : Math.min(...near) };
  };
  const late = (look: Look): boolean => (look.robot?.backMs ?? 0) > selfTimes.signalMostMs;
  const fresh = (): boolean => sight !== null && now() - sight.beforeAt <= selfTimes.sightMostMs;
  const watch = (): void => {
    const seen = session.see(eye(), -1);
    if (typeof seen === "string") {
      if (seen === "no such camera") sight = null;
      return;
    }
    const at = now() - seen.ageMs;
    if (sight === null || seen.n < sight.n) sight = { n: seen.n, at, beforeAt: -Infinity };
    else if (seen.n === sight.n + 1) sight = { n: seen.n, at, beforeAt: sight.at };
    else if (seen.n > sight.n) sight = { n: seen.n, at, beforeAt: Math.max(sight.at, Math.min(tickedAt, at)) };
  };
  const finish = (one: Go, why: ShortWhy | null): void => {
    const { move } = one;
    if (move === null) return;
    session.drop(selfId);
    const ms = Math.min(move.rolledMs, move.forMs);
    const told = move.from === null ? 0 : move.fedAt - move.from;
    const did = ms === 0 ? "none" : why === null ? "all" : "some";
    const because = did === "none" ? (why ?? "no-sensor") : why;
    one.move = null;
    one.moved = { v: 1, did, why: because, ms: Math.round(ms) };
    one.last = { does: one.plan?.does ?? "", did, why: because };
    one.stillAt = now() + selfTimes.settleMs;
    one.phase = "looking";
    if (move.way === "forward") one.behindMs += ms;
    else if (move.way === "back") one.behindMs = Math.max(0, one.behindMs - Math.max(ms, told));
    else if (told > 0) one.behindMs = 0;
    one.close = why === "near" ? one.close + 1 : did === "none" ? one.close : 0;
    one.busy = why === "changed" ? one.busy + 1 : did === "none" ? one.busy : 0;
    bump();
  };
  const over = (why: EndWhy, say = ""): void => {
    const one = go;
    if (one === null) return;
    go = null;
    session.drop(selfId);
    ended = { why, say: say === "" ? endWords[why] : say, at: now() };
    sight = null;
    options.ended?.({ why, seconds: Math.round((now() - one.at) / 1000), pictures: one.pictures, moves: one.moves });
    bump();
  };
  const feed = (one: Go, held: boolean, drive: number, spin: number): void => {
    one.n += 1;
    session.sticks(selfId, selfName, { v: 1, boot: one.id, n: one.n, kind: "controller", go: held, drive, slide: 0, spin, buttons: 0 });
  };
  const shareOf = (most: number): number => Math.floor(Math.min(1, (most * 100) / session.setup().top) * 1000) / 1000;
  const push = (one: Go, move: Move): void => {
    if (move.way === "forward") feed(one, true, shareOf(selfSpeed.forward), 0);
    else if (move.way === "back") feed(one, true, -shareOf(selfSpeed.turn), 0);
    else feed(one, true, 0, move.way === "left" ? -shareOf(selfSpeed.turn) : shareOf(selfSpeed.turn));
    move.fedAt = now();
  };
  const mustStop = (move: Move, look: Look, mm: number): ShortWhy | null => {
    if (look.robot === null || look.robot.ageMs > selfTimes.robotQuietMs || look.stopped === "quiet" || late(look)) return "no-sensor";
    if (move.way !== "forward") return null;
    const front = ahead(look);
    if (!front.heard) return "no-sensor";
    return look.stopped === "near" || (front.mm !== null && front.mm <= mm) ? "near" : null;
  };
  const begin = (one: Go, move: Move, look: Look): void => {
    if (one.given !== null && now() - one.given.at > selfTimes.decideMostMs) return finish(one, "old-picture");
    const waited = now() - move.askedAt > selfTimes.beginMostMs;
    if (move.way === "back" && one.behindMs <= 0) return finish(one, "no-room-behind");
    if (!fresh()) return waited ? finish(one, "old-picture") : undefined;
    const seen = session.see(eye(), -1);
    const small = typeof seen === "string" ? null : smallOf(seen.bytes);
    if (small === null || one.given === null) return waited ? finish(one, "old-picture") : undefined;
    if (apart(one.given.small, small) >= somethingMoved) return finish(one, "changed");
    const no = mustStop(move, look, selfLimits.startMm);
    if (no !== null) return no === "no-sensor" && !waited ? undefined : finish(one, no);
    if (move.way === "back") move.forMs = Math.min(move.forMs, one.behindMs);
    one.moves += 1;
    feed(one, false, 0, 0);
    move.from = move.seenAt = now();
    push(one, move);
    bump();
  };
  const carry = (one: Go, move: Move, look: Look): void => {
    if (move.from === null) return begin(one, move, look);
    if (look.wheels.some((wheel) => wheel !== 0)) move.rolledMs += now() - move.seenAt;
    move.seenAt = now();
    if (move.doneAt !== null) return move.rolledMs > 0 || now() - move.doneAt > (look.robot?.backMs ?? 0) + selfTimes.wheelsMostMs ? finish(one, null) : undefined;
    if (now() - move.from >= Math.min(move.forMs, selfTimes.moveMostMs)) {
      if (move.rolledMs > 0) return finish(one, null);
      session.drop(selfId);
      move.doneAt = now();
      return;
    }
    if (!fresh()) return finish(one, "old-picture");
    const no = mustStop(move, look, selfLimits.stopMm);
    if (no !== null) return finish(one, no);
    push(one, move);
  };
  const endNow = (one: Go, look: Look): EndWhy | null => {
    if (!session.isOn()) return "stopped";
    const shut = shutWhy();
    if (shut !== null) return shut;
    if (heldNow(look)) return "taken";
    const robot = robotWhy(look);
    if (robot !== null) return robot;
    if (session.tallies().boot !== one.boot) return "no-robot";
    if (!canSign()) return "no-picture";
    if (!late(look)) one.lateAt = null;
    else if (now() - (one.lateAt ??= now()) > selfTimes.lateMostMs) return "slow";
    if (now() - one.at > selfTimes.goMostMs) return "time";
    return now() - one.heardAt > selfTimes.silentMostMs ? "lost" : null;
  };
  const mine = (id: string): Go | null => {
    if (go === null || go.id !== id) return null;
    go.heardAt = now();
    return go;
  };
  const no = (): { why: NoWhy } => ({ why: go === null && ended !== null && now() - ended.at <= selfTimes.endedKeptMs ? ended.why : "over" });
  const tick = (): void => {
    const one = go;
    if (ended !== null && now() - ended.at > selfTimes.endedKeptMs) {
      ended = null;
      bump();
    }
    for (const [who, held] of hands) if (now() - held.at > 60_000) hands.delete(who);
    if (one === null) return;
    const look = session.look();
    const why = endNow(one, look);
    if (why !== null) return over(why);
    watch();
    tickedAt = now();
    if (one.move !== null) carry(one, one.move, look);
    if (one.move === null && one.close >= selfLimits.sameMost) return over("close");
    if (one.move === null && one.busy >= selfLimits.sameMost) over("busy");
  };

  return {
    isOn: () => go !== null,
    count: () => count,
    told() {
      const used = options.looks.today(date());
      return {
        v: 1,
        n: count,
        on: go !== null,
        go: go?.id ?? null,
        goal: go?.goal ?? null,
        asked: go?.asked ?? null,
        phase: go?.phase ?? null,
        plan: go?.plan ?? null,
        picture: go?.given?.n ?? null,
        left: left(),
        day: { used, most: options.looks.most },
        cost: { eachUsd: pictureUsd, goUsd: Math.round((go?.pictures ?? 0) * pictureUsd * 1000) / 1000, dayUsd: Math.round(used * pictureUsd * 1000) / 1000 },
        ended: ended === null || now() - ended.at > selfTimes.endedKeptMs ? null : { why: ended.why, say: ended.say, agoMs: Math.round(now() - ended.at) },
      };
    },
    frame: () => (go === null || go.given === null ? null : { n: go.given.n, bytes: go.given.bytes }),
    start(ask) {
      const shut = shutWhy();
      if (shut !== null) return { why: shut };
      if (!session.isOn()) return { why: "off" };
      over("asked");
      const look = session.look();
      if (heldNow(look)) return { why: "taken" };
      const robot = robotWhy(look);
      if (robot !== null) return { why: robot };
      if (session.filming()) return { why: "recording" };
      if (options.looks.today(date()) >= options.looks.most) return { why: "day" };
      if (session.see(eye(), -1) === "no such camera") return { why: "no-picture" };
      if (!canSign()) return { why: "no-sign" };
      const { boot } = session.tallies();
      if (look.at !== null && (home === null || home.boot !== boot)) home = { boot, at: look.at };
      ended = null;
      sight = null;
      go = { id: newId(), goal: ask.goal, asked: ask.words, at: now(), heardAt: now(), phase: "looking", given: null, plan: null, planned: false, spent: true, move: null, moved: null, last: null, stillAt: now() + selfTimes.signMs, pictures: 0, moves: 0, same: 1, close: 0, busy: 0, behindMs: 0, waitingAt: null, lateAt: null, n: 0, boot };
      bump();
      return { go: go.id };
    },
    look(id) {
      const one = mine(id);
      if (one === null) return no();
      const shut = shutWhy();
      if (shut !== null) return over(shut), no();
      if (one.move !== null) return "wait";
      one.waitingAt ??= now();
      if (one.moves >= selfLimits.moves) return over("moves"), no();
      if (one.pictures >= selfLimits.pictures) return over("pictures"), no();
      const look = session.look();
      const still = look.driver === null && look.wheels.every((wheel) => wheel === 0);
      const seen = session.see(eye(), -1);
      const ready = still && fresh() && sight !== null && sight.beforeAt >= one.stillAt && typeof seen !== "string" && seen.n === sight.n;
      const small = ready ? smallOf(seen.bytes) : null;
      if (!ready || small === null || plain(small)) {
        if (now() - one.waitingAt > selfTimes.lookWaitMs) return over("no-picture"), no();
        return "wait";
      }
      one.same = one.given !== null && apart(one.given.small, small) < sameView ? one.same + 1 : 1;
      if (one.same >= selfLimits.sameMost) return over("same"), no();
      if (!options.looks.spend(date())) return over("day"), no();
      one.waitingAt = null;
      one.pictures += 1;
      one.given = { n: seen.n, bytes: seen.bytes, small, at: Math.max(sight?.beforeAt ?? now(), one.stillAt) };
      one.plan = null;
      one.planned = false;
      one.spent = true;
      one.moved = null;
      one.phase = "thinking";
      bump();
      return { v: 1, go: one.id, picture: seen.n, bytes: seen.bytes, near: ahead(look).mm, last: one.last, home: homeFrom(look.at, home?.at ?? null), left: left() };
    },
    plan(ask) {
      const one = mine(ask.go);
      if (one === null) return no();
      if (one.given === null || one.given.n !== ask.picture || one.planned || one.move !== null || now() - one.given.at > selfTimes.decideMostMs) return { why: "over" };
      const does = doesOf(ask.way, ask.much);
      one.plan = { way: ask.way, much: ask.much, does, say: ask.say, saw: ask.saw };
      one.planned = true;
      one.spent = false;
      one.phase = "saying";
      bump();
      return { does };
    },
    move(id, picture) {
      const one = mine(id);
      if (one === null) return no();
      const { plan, given } = one;
      if (plan === null || given === null || one.spent || given.n !== picture || one.move !== null) return { why: "over" };
      one.spent = true;
      one.moved = null;
      if (now() - given.at > selfTimes.decideMostMs) {
        one.moved = { v: 1, did: "none", why: "old-picture", ms: 0 };
        one.last = { does: plan.does, did: "none", why: "old-picture" };
        one.phase = "looking";
        bump();
        return "begun";
      }
      if (plan.way === "stay") {
        one.moved = { v: 1, did: "all", why: null, ms: 0 };
        one.last = { does: plan.does, did: "all", why: null };
        one.phase = "looking";
        bump();
        return "begun";
      }
      one.move = { way: plan.way, askedAt: now(), from: null, forMs: Math.min(selfMoves[plan.way][plan.much], selfTimes.moveMostMs), fedAt: 0, rolledMs: 0, seenAt: 0, doneAt: null };
      one.phase = "moving";
      bump();
      return "begun";
    },
    moved: (id) => (go === null || go.id !== id ? null : go.moved),
    isGoing: (id) => go !== null && go.id === id,
    whyOver: () => no().why,
    hold(id) {
      const one = mine(id);
      if (one === null) return false;
      finish(one, "held");
      one.plan = null;
      one.planned = true;
      one.spent = true;
      one.phase = "looking";
      one.waitingAt = null;
      one.same = 0;
      bump();
      return true;
    },
    end: (why, say) => over(why, say),
    off: (why) => over(why === "guests" ? "guests" : why === "locked" ? "locked" : "stopped"),
    touched(who, sticks) {
      if (who === selfId) return;
      const was = hands.get(who);
      hands.delete(who);
      const same = was !== undefined && was.boot === sticks.boot;
      hands.set(who, { boot: sticks.boot, sticks, from: same && go !== null ? was.from : sticks, at: now() });
      for (const oldest of [...hands.keys()].slice(0, -selfLimits.hands)) hands.delete(oldest);
      if (go === null) return;
      const from = same ? was.from : { drive: 0, slide: 0, spin: 0 };
      const far = Math.max(Math.abs(sticks.drive - from.drive), Math.abs(sticks.slide - from.slide), Math.abs(sticks.spin - from.spin));
      if (sticks.go || (sticks.buttons & ~(same ? was.sticks.buttons : 0)) !== 0 || far > selfLimits.touch) over("taken");
    },
    signs(id, boot) {
      if (id === "robot") signed = boot;
    },
    pressed: () => over("taken"),
    tick,
  };
}
