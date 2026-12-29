import { randomBytes } from "node:crypto";
import type { OffWhy, Session } from "./session.js";
import { steady, type Look, type Place, type Sticks } from "./shared.js";
import { wanderId, wanderLimits, wanderName, wanderSpeed, wanderTimes, wanderWords, type WanderDoing, type WanderEnd, type WanderNo, type WanderTold } from "./wander-shared.js";

type Side = "left" | "right";
type Ping = { by: number; mm: number | null; raw: number | null; ageMs: number };
type Go = {
  id: string;
  at: number;
  keptAt: number;
  boot: string | null;
  doing: WanderDoing;
  sinceAt: number;
  lookFrom: number;
  n: number;
  was: Place | null;
  wasAt: number;
  way: Side | null;
  lastWay: Side;
  turned: number;
  leastTurn: number;
  gone: number;
  silentMm: number;
  behindMm: number;
  backedMm: number;
  same: { mm: number; gone: number } | null;
  deafAt: number;
  lateAt: number | null;
};
type Held = { boot: string; sticks: Sticks; from: Sticks; at: number };
export type Wander = {
  isOn(): boolean;
  told(): WanderTold;
  start(): { go: string } | { why: WanderNo };
  keep(go: string): boolean;
  stop(why?: WanderEnd): void;
  touched(who: string, sticks: Sticks): void;
  pressed(): void;
  off(why: OffWhy): void;
  tick(): void;
};
export type WanderOptions = {
  session: Pick<Session, "isOn" | "look" | "sticks" | "drop" | "setup" | "tallies">;
  guest: () => boolean;
  locked: () => boolean;
  bedtime: () => boolean;
  now?: () => number;
  newId?: () => string;
  random?: () => number;
  changed?: () => void;
};

const handsMost = 32;
const sideDegrees = 55;
const silentAsMm = 1500;
const forwardMs = 345;
const degreesMs = 260;
const farEnoughMm = 150;
const extraMost = 60;
const tightMm = 400;
const turnBetween = (from: number, to: number): number => ((((to - from + 180) % 360) + 360) % 360) - 180;
const radians = (degrees: number): number => (degrees * Math.PI) / 180;

export function pingsNow(look: Pick<Look, "echoes" | "at">, mostMs: number): Ping[] {
  return look.echoes
    .filter((one) => one.ageMs <= mostMs)
    .map((one) => {
      if (one.at === null || look.at === null) return { by: one.a, mm: one.mm, raw: one.mm, ageMs: one.ageMs };
      const by = turnBetween(look.at.turn, one.at.turn + one.a);
      const facing = radians(one.at.turn + one.a);
      const nearer = (look.at.x - one.at.x) * Math.sin(facing) + (look.at.y - one.at.y) * Math.cos(facing);
      return { by, mm: one.mm === null ? null : Math.max(0, Math.round(one.mm - nearer)), raw: one.mm, ageMs: one.ageMs };
    });
}

export function createWander(options: WanderOptions): Wander {
  const { session } = options;
  const now = options.now ?? steady;
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  const random = options.random ?? Math.random;
  let go: Go | null = null;
  let ended: { why: WanderEnd; at: number } | null = null;
  const hands = new Map<string, Held>();

  const changed = (): void => options.changed?.();
  const shutWhy = (): WanderEnd | null => (options.locked() ? "locked" : options.guest() ? "guests" : options.bedtime() ? "bedtime" : null);
  const heldNow = (look: Look): boolean => look.menu || (look.driver !== null && look.driver.id !== wanderId) || [...hands.values()].some((one) => one.sticks.go && now() - one.at <= wanderTimes.handOldMs);
  const robotWhy = (look: Look): WanderEnd | null => {
    if (look.robot === null || !look.robot.there) return "no-robot";
    return look.stopped === "tipped" || look.stopped === "low" ? look.stopped : null;
  };
  const nearest = (pings: Ping[]): number | null => {
    const heard = pings.flatMap((one) => (one.mm === null || Math.abs(one.by) > wanderLimits.aheadDegrees ? [] : [one.mm]));
    return heard.length === 0 ? null : Math.min(...heard);
  };
  const over = (why: WanderEnd): void => {
    if (go === null) return;
    go = null;
    session.drop(wanderId);
    ended = { why, at: now() };
    changed();
  };
  const feed = (one: Go, held: boolean, drive: number, spin: number): void => {
    one.n += 1;
    session.sticks(wanderId, wanderName, { v: 1, boot: one.id, n: one.n, kind: "controller", go: held, drive, slide: 0, spin, buttons: 0 });
  };
  const still = (one: Go): void => feed(one, false, 0, 0);
  const shareOf = (most: number): number => Math.floor(Math.min(1, (most * 100) / session.setup().top) * 1000) / 1000;
  const into = (one: Go, doing: WanderDoing): void => {
    if (one.doing !== doing) changed();
    one.doing = doing;
    one.sinceAt = now();
    if (doing === "looking") one.lookFrom = now();
    still(one);
  };
  const endNow = (one: Go, look: Look): WanderEnd | null => {
    if (!session.isOn()) return "stopped";
    const shut = shutWhy();
    if (shut !== null) return shut;
    if (heldNow(look)) return "taken";
    const robot = robotWhy(look);
    if (robot !== null) return robot;
    if (session.tallies().boot !== one.boot) return "no-robot";
    if ((look.robot?.backMs ?? 0) <= wanderTimes.signalMostMs) one.lateAt = null;
    else if (now() - (one.lateAt ??= now()) > wanderTimes.lateMostMs) return "slow";
    if (look.echoes.some((ping) => ping.ageMs <= wanderTimes.echoMostMs)) one.deafAt = now();
    else if (now() - one.deafAt > wanderTimes.deafMostMs) return "no-sensor";
    if (now() - one.at > wanderTimes.goMostMs) return "time";
    return now() - one.keptAt > wanderTimes.keepMostMs ? "lost" : null;
  };
  const gauge = (one: Go, look: Look): { mm: number; degrees: number } => {
    const { at } = look;
    const { was } = one;
    const ms = now() - one.wasAt;
    one.was = at;
    one.wasAt = now();
    if (at !== null && was !== null) return { mm: (at.x - was.x) * Math.sin(radians(at.turn)) + (at.y - was.y) * Math.cos(radians(at.turn)), degrees: turnBetween(was.turn, at.turn) };
    const drive = one.doing === "forward" ? wanderSpeed.forward : one.doing === "backing" ? -wanderSpeed.back : 0;
    return { mm: (drive * forwardMs * ms) / 1000, degrees: one.doing === "turning" ? (wanderSpeed.turn * degreesMs * ms) / 1000 : 0 };
  };
  const roomier = (one: Go, pings: Ping[]): Side => {
    const mean = (list: Ping[]): number | null => (list.length === 0 ? null : list.reduce((sum, ping) => sum + Math.min(ping.mm ?? silentAsMm, silentAsMm), 0) / list.length);
    const left = mean(pings.filter((ping) => ping.by < -10 && ping.by >= -sideDegrees));
    const right = mean(pings.filter((ping) => ping.by > 10 && ping.by <= sideDegrees));
    if (left === null || right === null || Math.abs(left - right) < 50) return one.lastWay === "left" ? "right" : "left";
    return left > right ? "left" : "right";
  };
  const turn = (one: Go, pings: Ping[], side: Side | null = null): void => {
    if (one.way === null) {
      one.way = side ?? roomier(one, pings);
      one.leastTurn = random() * extraMost;
    }
    one.lastWay = one.way;
    into(one, "turning");
  };
  const blockedBy = (pings: Ping[]): Side | null => {
    const close = pings.filter((one) => one.mm !== null && Math.abs(one.by) > wanderLimits.aheadDegrees && Math.abs(one.by) <= sideDegrees && one.mm <= wanderLimits.sideMm).sort((a, b) => (a.mm ?? 0) - (b.mm ?? 0))[0];
    return close === undefined ? null : close.by < 0 ? "right" : "left";
  };
  const awayFrom = (one: Go, pings: Ping[], mm: number | null): void => {
    const close = mm !== null && mm <= wanderLimits.turnAtMm - farEnoughMm;
    if (close && one.behindMm > 0) {
      one.backedMm = 0;
      into(one, "backing");
    } else turn(one, pings);
  };
  const forward = (one: Go, pings: Ping[], mm: number | null, went: number): void => {
    one.gone += Math.max(0, went);
    one.behindMm = Math.min(wanderLimits.backMostMm, one.behindMm + Math.max(0, went));
    if (one.gone >= farEnoughMm) {
      one.way = null;
      one.turned = 0;
    }
    if (mm !== null && mm <= wanderLimits.turnAtMm) return awayFrom(one, pings, mm);
    const side = blockedBy(pings);
    if (side !== null) return turn(one, pings, side);
    if (mm === null) {
      if (one.silentMm >= wanderLimits.silentMostMm) return turn(one, pings);
    } else {
      one.silentMm = 0;
      const raw = Math.min(...pings.flatMap((ping) => (ping.raw === null || Math.abs(ping.by) > wanderLimits.aheadDegrees ? [] : [ping.raw])));
      if (one.same === null || Math.abs(one.same.mm - raw) > wanderLimits.sameMm) one.same = { mm: raw, gone: one.gone };
    }
    if (one.same !== null && one.gone - one.same.gone >= wanderLimits.sameMostMm) {
      one.backedMm = 0;
      return into(one, "backing");
    }
    feed(one, true, shareOf(mm === null ? wanderSpeed.creep : wanderSpeed.forward), 0);
  };
  const drive = (one: Go, look: Look): void => {
    const went = gauge(one, look);
    const pings = pingsNow(look, wanderTimes.echoMostMs);
    const mm = nearest(pings);
    if (mm === null) one.silentMm += Math.max(0, went.mm);
    const heard = pings.some((ping) => Math.abs(ping.by) <= wanderLimits.aheadDegrees);
    const late = (look.robot?.ageMs ?? Infinity) > wanderTimes.robotQuietMs || look.stopped === "quiet" || (look.robot?.backMs ?? 0) > wanderTimes.signalMostMs;
    if (late || pings.length === 0) return into(one, "looking");
    if (one.doing === "looking") {
      still(one);
      if (now() - one.lookFrom < wanderTimes.lookMs || !heard) return;
      if (mm !== null && mm <= wanderLimits.turnAtMm) return awayFrom(one, pings, mm);
      const side = blockedBy(pings);
      if (side !== null) return turn(one, pings, side);
      one.gone = 0;
      one.same = null;
      return into(one, "forward");
    }
    if (one.doing === "forward") return heard ? forward(one, pings, mm, went.mm) : into(one, "looking");
    if (one.doing === "backing") {
      one.backedMm += Math.max(0, -went.mm);
      one.behindMm = Math.max(0, one.behindMm + Math.min(0, went.mm));
      if (one.behindMm <= 0 || one.backedMm >= wanderLimits.backMostMm || now() - one.sinceAt > wanderTimes.deafMostMs) return turn(one, pings);
      return feed(one, true, -shareOf(wanderSpeed.back), 0);
    }
    one.behindMm = 0;
    one.turned += Math.abs(went.degrees);
    if (one.turned > wanderLimits.turnMostDegrees) return over("boxed-in");
    const enough = one.turned >= 360 ? tightMm : wanderLimits.clearMm;
    if (one.turned >= one.leastTurn && heard && mm !== null && mm > enough && blockedBy(pings) === null) {
      one.silentMm = 0;
      return into(one, "looking");
    }
    feed(one, true, 0, one.way === "left" ? -shareOf(wanderSpeed.turn) : shareOf(wanderSpeed.turn));
  };

  return {
    isOn: () => go !== null,
    told() {
      const last = ended !== null && now() - ended.at <= wanderTimes.endedKeptMs ? ended : null;
      return {
        v: 1,
        on: go !== null,
        go: go?.id ?? null,
        doing: go?.doing ?? null,
        near: go === null ? null : nearest(pingsNow(session.look(), wanderTimes.echoMostMs)),
        seconds: go === null ? 0 : Math.max(0, Math.round((go.at + wanderTimes.goMostMs - now()) / 1000)),
        ended: last === null ? null : { why: last.why, say: wanderWords[last.why], agoMs: Math.round(now() - last.at) },
      };
    },
    start() {
      const shut = shutWhy();
      if (shut !== null) return { why: shut };
      if (!session.isOn()) return { why: "off" };
      over("asked");
      const look = session.look();
      if (heldNow(look)) return { why: "taken" };
      const robot = robotWhy(look);
      if (robot !== null) return { why: robot };
      const at = now();
      ended = null;
      go = { id: newId(), at, keptAt: at, boot: session.tallies().boot, doing: "looking", sinceAt: at, lookFrom: at, n: 0, was: look.at, wasAt: at, way: null, lastWay: "left", turned: 0, leastTurn: 0, gone: 0, silentMm: 0, behindMm: 0, backedMm: 0, same: null, deafAt: at, lateAt: null };
      still(go);
      changed();
      return { go: go.id };
    },
    keep(id) {
      if (go === null || go.id !== id) return false;
      go.keptAt = now();
      return true;
    },
    stop: (why = "asked") => over(why),
    touched(who, sticks) {
      if (who === wanderId) return;
      const was = hands.get(who);
      hands.delete(who);
      const same = was !== undefined && was.boot === sticks.boot;
      hands.set(who, { boot: sticks.boot, sticks, from: same && go !== null ? was.from : sticks, at: now() });
      for (const oldest of [...hands.keys()].slice(0, -handsMost)) hands.delete(oldest);
      if (go === null) return;
      const from = same ? was.from : { drive: 0, slide: 0, spin: 0 };
      const far = Math.max(Math.abs(sticks.drive - from.drive), Math.abs(sticks.slide - from.slide), Math.abs(sticks.spin - from.spin));
      if (sticks.go || (sticks.buttons & ~(same ? was.sticks.buttons : 0)) !== 0 || far > wanderLimits.touch) over("taken");
    },
    pressed: () => over("taken"),
    off: (why) => over(why === "guests" ? "guests" : why === "locked" ? "locked" : "stopped"),
    tick() {
      for (const [who, held] of hands) if (now() - held.at > 60_000) hands.delete(who);
      const one = go;
      if (one === null) return;
      const look = session.look();
      const why = endNow(one, look);
      if (why !== null) return over(why);
      drive(one, look);
    },
  };
}
