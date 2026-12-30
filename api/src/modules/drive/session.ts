import { buttons, limits, steady, times, usualSetup, type CameraTold, type EyeKind, type Look, type Order, type Place, type Ready, type Report, type Setup, type Sticks, type SticksReply, type Stopped, type Wanted } from "./shared.js";

export const mostEyes = 8;
export const mostHands = 16;
export const handKeptMs = 10_000;
export const realHeardMs = 60_000;
export const nearAheadDegrees = 20;
export const nearHeardMs = 1_000;
export const mostScreens = 16;
export const screenGoneMs = 60_000;
export const menuPush = 0.5;

export type OffWhy = "asked" | "button" | "guests" | "locked" | "idle" | "other" | "closing";
export type Counts = { ms: number; sticks: number; reports: number; pictures: number };
export type Tallies = { boot: string | null; reports: number; pictures: number; view: string | null };
type Hand = { name: string; sticks: Sticks; at: number; free: boolean };
type Picture = { n: number; bytes: Buffer; at: number };
type Eye = { id: string; boot: string; name: string; kind: EyeKind; at: number; wantedAt: number; picture: Picture | null; lastN: number; wantN: number; wanted: boolean };
type Robot = { id: string; name: string; report: Report; at: number; toldAt: number | null; backMs: number | null };
type Echoed = { i: number; a: number; mm: number | null; at: Place | null; when: number };
export type Seen = "no such camera" | "nothing new" | { n: number; bytes: Buffer; ageMs: number };
export type SessionOptions = { now?: () => number; setup?: Setup; changed?: () => void; turned?: (on: boolean, why: OffWhy | null, counts: Counts) => void };

export type Session = {
  isOn(): boolean;
  wants(): Wanted;
  count(): number;
  setup(): Setup;
  start(want: Wanted): Look;
  stop(why?: OffWhy): void;
  set(next: Setup): Look;
  show(to: string): Look | null;
  menu(open: boolean): Look;
  wiring(show: boolean): Look;
  sticks(who: string, name: string, sticks: Sticks): SticksReply;
  drop(who: string): void;
  robot(id: string, name: string, report: Report): Order;
  mine(id: string, report: Pick<Report, "pretend">): boolean;
  order(): Order;
  orderFor(id: string, report: Pick<Report, "pretend">): Order;
  robotTold(id: string): void;
  ready(id: string, ready: Ready): "taken" | "full" | CameraTold;
  told(id: string): CameraTold;
  owns(id: string, boot: string): boolean;
  picture(id: string, boot: string, bytes: Buffer): "taken" | "unknown" | CameraTold;
  see(id: string, after: number, asked?: boolean): Seen;
  watched(screen: string, ageMs: number | null): void;
  sight(mine?: string): number | null;
  look(): Look;
  tallies(): Tallies;
  film(on: boolean): boolean;
  filming(): boolean;
  starts(): number;
  shown(): { view: string; n: number; bytes: Buffer } | null;
  tick(): void;
};

export function createSession(options: SessionOptions = {}): Session {
  const now = options.now ?? steady;
  let setup = options.setup ?? usualSetup;
  let on = false;
  let want: Wanted = "real";
  let count = 0;
  let orders = 0;
  let toldText = "";
  let drawn = "";
  let menu = false;
  let wiring = false;
  let filming = false;
  let filmAt = 0;
  let starts = 0;
  let menuBy: string | null = null;
  let view: string | null = null;
  let driving: string | null = null;
  let goAt = -Infinity;
  let usedAt = 0;
  let onAt = 0;
  let robot: Robot | null = null;
  let heard = 0;
  let echoes: Echoed[] = [];
  let counts: Omit<Counts, "ms"> = { sticks: 0, reports: 0, pictures: 0 };
  const hands = new Map<string, Hand>();
  const eyes = new Map<string, Eye>();
  const screens = new Map<string, { ageMs: number; at: number }>();

  const changed = (): void => options.changed?.();
  const bump = (): void => {
    count += 1;
    changed();
  };
  const going = (): Sticks | null => {
    const hand = driving === null ? undefined : hands.get(driving);
    return on && !menu && hand !== undefined && hand.free && hand.sticks.go && now() - hand.at <= times.sticksOldMs ? hand.sticks : null;
  };
  const order = (): Order => {
    const held = going();
    const { drive, slide, spin } = held ?? { drive: 0, slide: 0, spin: 0 };
    const body = { on, go: held !== null, drive, slide, spin, top: setup.top, wheels: setup.wheels, trim: setup.trim, flip: setup.flip };
    const text = JSON.stringify(body);
    if (text !== toldText) {
      toldText = text;
      orders += 1;
      bump();
    }
    return { v: 1, n: orders, ...body };
  };
  const there = (): boolean => robot !== null && now() - robot.at <= times.robotGoneMs;
  const seen = (eye: Eye): boolean => now() - eye.at <= times.eyeGoneMs;
  const wantedKind = (eye: Eye): boolean => (eye.kind === "pretend") === (want === "pretend");
  const first = (eye: Eye): number => Number(eye.id === "robot" || eye.id === "pretend-robot");
  const listed = (): Eye[] => [...eyes.values()].filter((eye) => seen(eye) && wantedKind(eye)).sort((a, b) => first(b) - first(a) || a.id.localeCompare(b.id));
  const viewed = (): string | null => {
    const ids = listed().map((eye) => eye.id);
    return view !== null && ids.includes(view) ? view : (ids[0] ?? null);
  };
  const letGoFirst = (): void => {
    for (const hand of hands.values()) hand.free = !hand.sticks.go;
  };
  const openMenu = (open: boolean, who: string | null): void => {
    if (menu === open) return;
    menu = open;
    menuBy = open ? who : null;
    letGoFirst();
    bump();
  };
  const near = (): number | null => {
    const ahead = echoes.flatMap((one) => (one.mm !== null && Math.abs(one.a) <= nearAheadDegrees && now() - one.when <= nearHeardMs ? [one.mm] : []));
    return ahead.length === 0 ? null : Math.min(...ahead);
  };
  const forgetAll = (): void => {
    menu = false;
    filming = false;
    menuBy = null;
    driving = null;
    goAt = -Infinity;
    hands.clear();
    echoes = [];
    screens.clear();
    for (const eye of eyes.values()) Object.assign(eye, { picture: null, wantedAt: -Infinity });
  };
  const off = (why: OffWhy): void => {
    if (!on) return;
    on = false;
    want = "real";
    wiring = false;
    forgetAll();
    bump();
    options.turned?.(false, why, { ms: now() - onAt, ...counts });
  };
  const stopped = (go: boolean): Stopped | null => {
    if (!on) return "off";
    if (robot === null || !there()) return "no-robot";
    if (robot.report.stopped !== null) return robot.report.stopped;
    if (menu) return "menu";
    return go ? null : "let-go";
  };
  const told = (id: string): CameraTold => {
    const eye = eyes.get(id);
    const wanted = on && eye !== undefined && now() - eye.wantedAt <= times.watchedMs;
    if (eye !== undefined && eye.wanted !== wanted) {
      eye.wanted = wanted;
      eye.wantN += 1;
      changed();
    }
    return { v: 1, n: eye?.wantN ?? 0, want: wanted, wide: limits.pictureWide, quality: limits.pictureQuality, everyMs: limits.pictureEveryMs };
  };
  const mine = (id: string, report: Pick<Report, "pretend">): boolean => on && report.pretend === (want === "pretend") && (robot === null || robot.id === id || !there());
  const waiting = (): Order => ({ ...order(), on: false, go: false, drive: 0, slide: 0, spin: 0 });
  const look = (): Look => {
    const { go } = order();
    const who = menu ? menuBy : driving;
    const hand = who === null ? undefined : hands.get(who);
    const report = robot !== null && there() ? robot.report : null;
    return {
      v: 1,
      n: count,
      on,
      want,
      robot: robot === null ? null : { id: robot.id, name: robot.name, pretend: robot.report.pretend, there: there(), ageMs: now() - robot.at, backMs: robot.backMs },
      driver: who === null || hand === undefined ? null : { id: who, name: hand.name, kind: hand.sticks.kind, go: hand.sticks.go, drive: hand.sticks.drive, slide: hand.sticks.slide, spin: hand.sticks.spin },
      stopped: stopped(go),
      setup,
      menu,
      view: viewed(),
      cameras: listed().map((eye) => ({ id: eye.id, name: eye.name, kind: eye.kind, live: eye.picture !== null && now() - eye.picture.at <= times.pictureOldMs, ageMs: eye.picture === null ? null : now() - eye.picture.at })),
      wheels: report?.wheels ?? [],
      at: report?.at ?? null,
      battery: on ? (report?.battery ?? null) : null,
      echoes: echoes.filter((one) => now() - one.when <= times.echoKeptMs).map(({ i, a, mm, at, when }) => ({ i, a, mm, at, ageMs: now() - when })),
      live: on ? (report?.live ?? null) : null,
      wiring,
    };
  };
  const show = (to: string): Look | null => {
    const ids = listed().map((eye) => eye.id);
    if (to !== "next" && !ids.includes(to)) return null;
    view = to === "next" ? (ids[(ids.indexOf(viewed() ?? "") + 1) % ids.length] ?? null) : to;
    bump();
    return look();
  };
  const forgetOld = (): void => {
    for (const [who, hand] of hands)
      if (who !== driving && now() - hand.at > handKeptMs) {
        hands.delete(who);
        if (menuBy === who) menuBy = null;
      }
    for (const [id, eye] of eyes) {
      if (eye.picture !== null && now() - eye.picture.at > times.pictureForgetMs) eye.picture = null;
      if (!seen(eye)) eyes.delete(id);
    }
    echoes = echoes.filter((one) => now() - one.when <= times.echoKeptMs);
    for (const [screen, one] of screens) if (now() - one.at > screenGoneMs) screens.delete(screen);
  };

  return {
    isOn: () => on,
    wants: () => want,
    count: () => count,
    setup: () => setup,
    start(next) {
      if (!on || want !== next) {
        const was = on;
        forgetAll();
        starts += 1;
        on = true;
        want = next;
        robot = null;
        usedAt = now();
        if (!was) {
          onAt = now();
          counts = { sticks: 0, reports: 0, pictures: 0 };
        }
        bump();
        if (!was) options.turned?.(true, null, { ms: 0, ...counts });
      }
      return look();
    },
    stop: (why = "asked") => off(why),
    set(next) {
      setup = next;
      bump();
      return look();
    },
    show,
    menu(open) {
      openMenu(open, driving);
      return look();
    },
    wiring(show) {
      if (wiring !== (on && show)) {
        wiring = show;
        bump();
      }
      return look();
    },
    sticks(who, name, sticks) {
      const answer = (): SticksReply => ({ v: 1, on, yours: on && driving === who, top: setup.top, wheels: setup.wheels, menu, view: viewed(), stopped: stopped(order().go), near: near() });
      if (!on) return answer();
      const was = hands.get(who);
      const same = was !== undefined && was.sticks.boot === sticks.boot;
      if (same && sticks.n <= was.sticks.n) return answer();
      if (was === undefined && hands.size >= mostHands) for (const [idle] of [...hands].filter(([one]) => one !== driving && one !== menuBy).sort((a, b) => a[1].at - b[1].at).slice(0, 1)) hands.delete(idle);
      counts.sticks += 1;
      const pressed = same ? sticks.buttons & ~was.sticks.buttons : 0;
      const free = !sticks.go || (same && was.free && (driving === who || going() === null));
      const pushed = same && Math.abs(sticks.drive) > menuPush && Math.abs(was.sticks.drive) <= menuPush;
      hands.set(who, { name, sticks, at: now(), free });
      if (menu && menuBy === null && ((sticks.go && free) || pushed)) menuBy = who;
      if (driving !== null && driving !== who && now() - goAt > times.handOverMs) driving = null;
      if (sticks.go && free && (driving === null || driving === who)) {
        driving = who;
        goAt = now();
        usedAt = now();
      } else if (driving === who && now() - goAt > times.handOverMs) driving = null;
      if (driving === null || driving === who) {
        if (pressed & buttons.swap) show("next");
        if (pressed & buttons.menu) openMenu(!menu, who);
        if (pressed & buttons.slower) setup = { ...setup, top: Math.max(limits.topLeast, setup.top - limits.topStep) };
        if (pressed & buttons.faster) setup = { ...setup, top: Math.min(limits.topMost, setup.top + limits.topStep) };
        if (pressed & buttons.leave) off("button");
      }
      bump();
      return answer();
    },
    drop(who) {
      if (!hands.delete(who)) return;
      if (menuBy === who) menuBy = null;
      if (driving === who) {
        driving = null;
        goAt = -Infinity;
      }
      bump();
    },
    robot(id, name, report) {
      if (on && !mine(id, report)) return waiting();
      if (!on && report.pretend && robot !== null && !robot.report.pretend && now() - robot.at <= realHeardMs) return order();
      if (robot !== null && robot.id === id && robot.report.boot === report.boot && report.n <= robot.report.n) return order();
      if (robot !== null && robot.id !== id) letGoFirst();
      const backMs = robot !== null && robot.id === id && robot.toldAt !== null ? now() - robot.toldAt : null;
      robot = { id, name, report, at: now(), toldAt: null, backMs };
      if (on) {
        counts.reports += 1;
        for (const one of report.sweep) echoes.push({ i: (heard += 1), a: one.a, mm: one.mm, at: report.at, when: now() });
        echoes = echoes.filter((one) => now() - one.when <= times.echoKeptMs).slice(-limits.echoesMost);
      }
      bump();
      return order();
    },
    mine,
    order,
    orderFor(id, report) {
      if (!mine(id, report)) return waiting();
      if (robot !== null && robot.id !== id) letGoFirst();
      return order();
    },
    robotTold(id) {
      if (robot !== null && robot.id === id) robot.toldAt = now();
    },
    ready(id, ready) {
      const was = eyes.get(id);
      if (was !== undefined && seen(was) && was.boot !== ready.boot && ready.after !== -1) return "taken";
      if (was === undefined) {
        forgetOld();
        if (eyes.size >= mostEyes) return "full";
      }
      const same = was !== undefined && was.boot === ready.boot;
      eyes.set(id, { id, boot: ready.boot, name: ready.name, kind: ready.kind, at: now(), wantedAt: was?.wantedAt ?? -Infinity, picture: same ? was.picture : null, lastN: was?.lastN ?? 0, wantN: was?.wantN ?? 0, wanted: was?.wanted ?? false });
      if (was === undefined || !same || !seen(was) || was.name !== ready.name || was.kind !== ready.kind) bump();
      return told(id);
    },
    told,
    owns: (id, boot) => eyes.get(id)?.boot === boot,
    picture(id, boot, bytes) {
      const eye = eyes.get(id);
      if (eye === undefined) return "unknown";
      if (eye.boot !== boot) return "taken";
      eye.at = now();
      const answer = told(id);
      if (answer.want) {
        eye.lastN += 1;
        eye.picture = { n: eye.lastN, bytes, at: now() };
        counts.pictures += 1;
        changed();
      }
      return answer;
    },
    see(id, after, asked = true) {
      const eye = eyes.get(id);
      if (eye === undefined || !seen(eye) || !wantedKind(eye) || !on) return "no such camera";
      if (asked) eye.wantedAt = now();
      told(id);
      const past = after > eye.lastN + 1 ? -1 : after;
      const { picture } = eye;
      return picture === null || now() - picture.at > times.pictureForgetMs || picture.n <= past ? "nothing new" : { n: picture.n, bytes: picture.bytes, ageMs: now() - picture.at };
    },
    watched(screen, ageMs) {
      if (!on) return;
      screens.delete(screen);
      if (ageMs === null) return;
      screens.set(screen, { ageMs, at: now() });
      for (const oldest of [...screens.keys()].slice(0, -mostScreens)) screens.delete(oldest);
    },
    sight(mine) {
      const ages = [...screens].filter(([screen, one]) => screen !== mine && now() - one.at <= screenGoneMs).map(([, one]) => one.ageMs + now() - one.at);
      return ages.length === 0 ? null : Math.max(...ages);
    },
    look,
    tallies() {
      const shown = viewed();
      return { boot: robot?.report.boot ?? null, reports: counts.reports, pictures: shown === null ? 0 : (eyes.get(shown)?.lastN ?? 0), view: shown };
    },
    film(next) {
      if (filming !== (on && next)) {
        filming = next;
        filmAt = now();
        bump();
      }
      return filming;
    },
    filming: () => filming,
    starts: () => starts,
    shown() {
      const picture = eyes.get(viewed() ?? "")?.picture ?? null;
      return picture === null || !on || picture.at < filmAt ? null : { view: viewed() ?? "", n: picture.n, bytes: picture.bytes };
    },
    tick() {
      if (on && now() - usedAt > times.idleOffMs) off("idle");
      if (driving !== null && now() - goAt > times.handOverMs) {
        driving = null;
        bump();
      }
      forgetOld();
      const { stopped: why, view: shown, cameras } = look();
      const eye = eyes.get(shown ?? "");
      if (filming && eye !== undefined) {
        eye.wantedAt = now();
        told(eye.id);
      }
      const next = JSON.stringify([why, shown, cameras.map((eye) => [eye.id, eye.name, eye.live])]);
      if (next !== drawn) {
        drawn = next;
        bump();
      }
    },
  };
}
