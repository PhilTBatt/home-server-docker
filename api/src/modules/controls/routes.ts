import type { FastifyPluginAsync } from "fastify";
import type { Gadget } from "../gadgets/gadgets.js";
import { barredFor, isNever, moveOf, readRef, type RunDone, type Runner, type RunAsk } from "../gadgets/moves.js";
import { wallWords } from "../gadgets/refused-words.js";
import { fromOwnPage } from "../settings/flip.js";
import { wallBy } from "../gadgets/wall-moves.js";
import type { WallDoes } from "../wall/routes.js";
import { quickIn, type Menu } from "./menu.js";
import { isMissedWhy, missedWhys, type Missed } from "./missed.js";
import { readOrder, sectionIds, sectionTitles, usualOrder, type MenuOrderStore } from "./order.js";
import { screenPattern, type Controls, type StepDo } from "./steps.js";

export const controlsWallOff = { error: "The wall is switched off" };
export const controlsCallers = { error: "The wall's menu is read by the wall's own screen and the phone" };
export const controlsPhoneOnly = { error: "Only the phone does this" };
export const controlsLocked = { error: "The hub is locked down, so the wall's buttons wait until that's undone" };
export const controlsGuest = { error: "The hub's in guest mode, so that's left as it is until that's off" };
export const doShape = { error: "Send exactly { screen, press } and one of open with a page's name and aside if it is only passing, back: true, home: true, run with a move and with if it takes something, say with an example's name and tap if it was tapped on the phone, or star with a page's name and on" };
export const pressGone = { error: "That press was used already, or it was too long ago" };
export const needsPress = { error: "Only choosing it with a controller does that from the wall" };
export const notInMenu = { error: "That isn't in the menu just now" };
export const notSayable = { error: "He can't do that one just now" };
export const saysNeedPress = { error: "Pick it with the Nunchuk or a controller, or tap it on your phone's copy of the wall, or log in on this screen" };
export const tooManyAsks = { error: "That's a lot of presses in a minute: wait a moment" };
export const pressShape = { error: "Send exactly { do }: up, down, left, right, choose, back, more, all, menu, home, next or previous" };
export const noScreen = { error: "No screen has the wall open. Open it on the TV first." };
export const orderShape = { error: `Send exactly { order, off }: order holds each of ${sectionIds.join(", ")} once, and off the ones to leave out` };
export const orderNotSaved = { error: "The menu's order couldn't be saved, so nothing was changed" };
export const missedShape = { error: `Send exactly { page, why }: why is one of ${missedWhys.join(", ")}` };
export const starNotThat = { error: "That page can't be a favourite" };
export const starFull = { error: "There are as many favourites as there can be" };
export const starNotSaved = { error: "The favourite pages couldn't be saved, so nothing was changed" };

export const doBodyLimit = 512;
export const mostAsksAMinute = 60;
export const mostMissedAMinute = 60;
export const menuRoute = "GET /controls/menu";
export const doRoute = "POST /controls/do";
export const missedRoute = "POST /controls/missed";
export const controlsWallRoutes: ReadonlySet<string> = new Set([menuRoute, doRoute, missedRoute]);
export const phonePresses = ["up", "down", "left", "right", "choose", "back", "more", "all", "menu", "home", "next", "previous"] as const;
export type PhonePress = (typeof phonePresses)[number];

export const phoneGadget: Gadget = { id: "phone", kind: "pad", name: "Phone", addedAt: "", tokenAt: "" };
const namePattern = /^[a-z]{1,20}$/;
const linePattern = /^[a-z-]{1,32}$/;

export type ControlsAsk = { screen: string; press: number | null } & ({ kind: "open"; open: string; aside?: true } | { kind: "back" } | { kind: "home" } | { kind: "run"; run: string; with?: string | number } | { kind: "say"; say: string; tap?: true } | { kind: "star"; star: string; on: boolean });

export function readDo(body: unknown): ControlsAsk | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const one = body as Record<string, unknown>;
  const { screen, press } = one;
  if (typeof screen !== "string" || !screenPattern.test(screen) || (press !== null && (!Number.isSafeInteger(press) || (press as number) < 1))) return null;
  const from = { screen, press: press as number | null };
  const keys = Object.keys(one).filter((key) => key !== "screen" && key !== "press").sort().join(",");
  if (keys === "open") return typeof one.open === "string" && namePattern.test(one.open) ? { ...from, kind: "open", open: one.open } : null;
  if (keys === "aside,open") return typeof one.open === "string" && namePattern.test(one.open) && one.aside === true ? { ...from, kind: "open", open: one.open, aside: true } : null;
  if (keys === "back" || keys === "home") return one[keys] === true ? { ...from, kind: keys } : null;
  if (keys === "on,star") return typeof one.star === "string" && namePattern.test(one.star) && typeof one.on === "boolean" ? { ...from, kind: "star", star: one.star, on: one.on } : null;
  if (keys === "say") return typeof one.say === "string" && linePattern.test(one.say) ? { ...from, kind: "say", say: one.say } : null;
  if (keys === "say,tap") return typeof one.say === "string" && linePattern.test(one.say) && one.tap === true && press === null ? { ...from, kind: "say", say: one.say, tap: true } : null;
  if (keys !== "run" && keys !== "run,with") return null;
  if (typeof one.run !== "string" || !/^[a-z-]{1,32}$/.test(one.run)) return null;
  if (one.with === undefined) return { ...from, kind: "run", run: one.run };
  return (typeof one.with === "string" && one.with.length <= 64) || Number.isSafeInteger(one.with) ? { ...from, kind: "run", run: one.run, with: one.with as string | number } : null;
}

export type Favourites = { can: (id: string) => boolean; set: (id: string, on: boolean) => Promise<string> };
export type ControlsRouteParts = {
  on: boolean;
  controls: Controls;
  wall: () => WallDoes | undefined;
  runner: (group: RunAsk["move"]["group"]) => Runner;
  menu: () => Promise<Menu>;
  allowed: () => Promise<Menu>;
  order: MenuOrderStore;
  missed: Missed;
  pageThere: (id: string) => boolean;
  favourites: () => Favourites;
  aside?: <T extends { code: number }>(id: string, work: () => Promise<T>) => Promise<T>;
  step: (what: StepDo, gadget: Gadget, button: string) => Promise<RunDone> | null;
  says: { tapped: (at: number) => "yes" | "already" | "no"; words: (id: string) => Promise<string | null>; tell: (words: string) => Promise<RunDone> };
  moved: (name: string) => void;
  origins: readonly string[];
  guest: () => boolean;
  locked: () => boolean;
  now: () => number;
};

function room(times: number[], at: number, most: number): boolean {
  while (times.length > 0 && at - times[0] >= 60_000) times.shift();
  if (times.length >= most) return false;
  times.push(at);
  return true;
}

export const controlsRoutes: FastifyPluginAsync<ControlsRouteParts> = async (app, options) => {
  const asks: number[] = [];
  const misses: number[] = [];
  const quiet = { logLevel: "warn" as const };
  type Asked = { code: number; body: { ok: true } | { error: string } };
  let lastTap: Promise<Asked> = Promise.resolve({ code: 200, body: { ok: true } });
  const asked = async (id: string): Promise<Asked> => {
    const words = await options.says.words(id);
    if (words === null) return { code: 409, body: notSayable };
    const done = await options.says.tell(words);
    app.log.info({ controls: { say: id, ok: done.ok } }, "an example on Ask Jarvis was picked");
    return done.ok ? { code: 200, body: { ok: true } } : { code: done.why === "locked" ? 423 : 409, body: { error: done.said } };
  };

  app.addHook("preHandler", async (_request, reply) => {
    if (!options.on) return reply.code(404).send(controlsWallOff);
  });

  app.get("/menu", quiet, async (request, reply) => {
    if (request.caller !== "wall" && request.caller !== "login") return reply.code(403).send(controlsCallers);
    if (options.locked()) return reply.code(423).send(controlsLocked);
    return reply.header("cache-control", "no-store").send(await options.menu());
  });

  app.post("/do", { ...quiet, bodyLimit: doBodyLimit }, async (request, reply) => {
    if (request.caller !== "wall" && request.caller !== "login") return reply.code(403).send(controlsCallers);
    if (options.locked()) return reply.code(423).send(controlsLocked);
    const ask = readDo(request.body);
    if (ask === null) return reply.code(400).send(doShape);
    const at = options.now();
    const claimed = ask.press === null ? null : options.controls.claim(ask.press, ask.screen, at);
    if (ask.press !== null && claimed === null) return reply.code(409).send(pressGone);
    if (ask.kind === "say") {
      if (ask.tap === true) {
        const tapped = options.says.tapped(at);
        if (tapped === "no") return reply.code(409).send(pressGone);
        if (tapped === "yes") lastTap = asked(ask.say);
        const answer = await lastTap;
        return reply.code(answer.code).send(answer.body);
      }
      const his = claimed === null && request.caller === "login" && fromOwnPage(request.headers, options.origins, true);
      if (claimed?.do !== "choose" && !his) return reply.code(403).send(saysNeedPress);
      if (his && !room(asks, at, mostAsksAMinute)) return reply.code(429).send(tooManyAsks);
      const answer = await asked(ask.say);
      return reply.code(answer.code).send(answer.body);
    }
    if (request.caller === "wall" && (ask.kind === "run" || ask.kind === "star") && claimed?.do !== "choose") return reply.code(403).send(needsPress);
    if (request.caller === "wall" && claimed === null) {
      if (!room(asks, at, mostAsksAMinute)) return reply.code(429).send(tooManyAsks);
    }
    const does = options.wall();
    if (does === undefined) return reply.code(404).send(controlsWallOff);
    if (ask.kind === "star") {
      if (options.guest()) return reply.code(409).send(controlsGuest);
      const favourites = options.favourites();
      if (!favourites.can(ask.star)) return reply.code(409).send(starNotThat);
      const done = await favourites.set(ask.star, ask.on).catch(() => "not saved");
      if (done === "full") return reply.code(409).send(starFull);
      if (done === "not saved") return reply.code(500).send(starNotSaved);
      app.log.info({ controls: { star: ask.star, on: ask.on } }, "a favourite page was picked on the wall");
      return { ok: true };
    }
    if (ask.kind === "run") {
      const move = isNever(ask.run) ? null : moveOf(ask.run);
      const gadget: Gadget = claimed === null ? phoneGadget : { ...phoneGadget, ...claimed.gadget };
      if (move === null || move.group === "tv" || move.id === "talk" || barredFor(gadget.kind, move.id) || readRef({ move: move.id, ...(ask.with === undefined ? {} : { with: ask.with }) }, "press") === null) return reply.code(400).send(notInMenu);
      const listed = quickIn(await options.allowed(), ask.run, ask.with) !== null;
      if (!listed && request.caller === "wall") return reply.code(409).send(notInMenu);
      const done = await options.runner(move.group)({ move, how: "press", gadget, button: claimed?.button ?? "menu", ...(ask.with === undefined ? {} : { with: ask.with }) });
      app.log.info({ controls: { run: move.id, ok: done.ok } }, "something in the wall's menu was picked");
      if (done.ok) return { ok: true };
      return reply.code(done.why === "locked" ? 423 : 409).send({ error: wallWords({ did: move.id, why: done.why, said: done.said }) });
    }
    const opens = (page: string) => does.open({ page, by: wallBy });
    const answer = ask.kind === "open" ? await (ask.aside === true && options.aside !== undefined ? options.aside(ask.open, () => opens(ask.open)) : opens(ask.open)) : ask.kind === "back" ? await does.back(wallBy) : await does.home(wallBy);
    return reply.code(answer.code).send(answer.code === 200 ? { ok: true, ...("open" in answer.body ? { open: answer.body.open } : {}) } : answer.body);
  });

  app.post("/press", { ...quiet, bodyLimit: 128 }, async (request, reply) => {
    if (request.caller !== "login") return reply.code(403).send(controlsPhoneOnly);
    if (options.locked()) return reply.code(423).send(controlsLocked);
    const body = typeof request.body === "object" && request.body !== null && !Array.isArray(request.body) ? (request.body as Record<string, unknown>) : {};
    const what = Object.keys(body).join(",") === "do" ? phonePresses.find((one) => one === body.do) : undefined;
    if (what === undefined) return reply.code(400).send(pressShape);
    const does = options.wall();
    if (does === undefined) return reply.code(404).send(controlsWallOff);
    if (what === "home" || what === "next" || what === "previous") {
      const answer = what === "home" ? await does.home(wallBy) : await does.move(what, wallBy);
      if (answer.code !== 200) return reply.code(answer.code).send(answer.body);
      options.moved(what === "home" ? "Home" : what === "next" ? "Next page" : "Previous page");
      return { ok: true };
    }
    const done = await options.step(what, phoneGadget, "touch");
    if (done === null) return reply.code(409).send(noScreen);
    return done.ok ? { ok: true } : reply.code(409).send({ error: done.said });
  });

  app.get("/order", quiet, async (request, reply) => {
    if (request.caller !== "login") return reply.code(403).send(controlsPhoneOnly);
    if (options.locked()) return reply.code(423).send(controlsLocked);
    return reply.header("cache-control", "no-store").send({ ...options.order.now(), sections: sectionIds.map((id) => ({ id, title: sectionTitles[id] })), usual: usualOrder, ...(options.order.readable() ? {} : { damaged: true }) });
  });

  app.put("/order", { bodyLimit: 1024 }, async (request, reply) => {
    if (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(controlsPhoneOnly);
    if (options.locked()) return reply.code(423).send(controlsLocked);
    if (options.guest()) return reply.code(409).send(controlsGuest);
    const next = readOrder(request.body);
    if (next === null) return reply.code(400).send(orderShape);
    if ((await options.order.set(next)) === "not saved") return reply.code(500).send(orderNotSaved);
    return options.order.now();
  });

  app.post("/missed", { ...quiet, bodyLimit: 128 }, async (request, reply) => {
    if (request.caller !== "wall" && request.caller !== "login") return reply.code(403).send(controlsCallers);
    if (options.locked()) return reply.code(423).send(controlsLocked);
    const body = typeof request.body === "object" && request.body !== null && !Array.isArray(request.body) ? (request.body as Record<string, unknown>) : {};
    const { page, why } = body;
    if (Object.keys(body).sort().join(",") !== "page,why" || typeof page !== "string" || !options.pageThere(page) || !isMissedWhy(why)) return reply.code(400).send(missedShape);
    if (room(misses, options.now(), mostMissedAMinute)) options.missed.add(page, why, new Date(options.now()));
    return reply.code(204).send();
  });

  app.get("/missed", quiet, async (request, reply) => {
    if (request.caller !== "login" && request.caller !== "hub") return reply.code(403).send(controlsPhoneOnly);
    if (options.locked()) return reply.code(423).send(controlsLocked);
    return reply.header("cache-control", "no-store").send(options.missed.view(new Date(options.now())));
  });
};
