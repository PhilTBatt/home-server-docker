import type { FastifyPluginAsync } from "fastify";
import type { JarvisDesk } from "../wall/jarvis.js";
import { shownMsOf, usualShownMs } from "../wall/pages.js";
import { nameOf, nameThere, nothingLeft, pageOf, placeHidden, titleOfPlace } from "../wall/places.js";
import { pageBinned, privateInGuest, readPageDetails, wallLocked, type WallDoes } from "../wall/routes.js";
import { createWand, nextPage, notSwiped, pageOfPointing, readGesture, readMove, readPointing, screenPattern, titleOf, type Pointing, type Wand } from "./wand.js";

export const wandOff = { error: "The wand is switched off" };
export const tooManyMoves = { error: "Too many moves: at most 60 a second" };
export const tooManyGestures = { error: "Too many gestures: at most 10 a second" };
export const afterWrong = { error: "after must be -1 or a whole number, the seq of the last answer" };
export const screenWrong = { error: "screen must be 1 to 16 lower-case letters and digits" };
export const nothingToTake = { error: "Nothing is pointed at or open on the wall to take" };
export const noPageToSwipe = { error: "There's no page the wall can show just now" };
export const wandLocked = wallLocked;
export { notSwiped };
export const nextWaitMs = 20_000;
export const tallyMs = 60_000;
export const moveBodyLimit = 256;
export const gestureBodyLimit = 512;
export const mostWaiting = 8;

const quiet = { logLevel: "warn" as const };

export type WandOptions = { on: boolean; touch?: boolean; hands?: boolean; desk: JarvisDesk; privatePages: readonly string[]; mode?: () => string | null; locked?: () => boolean; pageDetails?: Partial<Record<string, () => Promise<unknown>>>; wand?: Wand; now?: () => number; waitMs?: number; tallyMs?: number; binned?: (id: string) => boolean; wall?: () => WallDoes | undefined; menu?: boolean };

export const wand: FastifyPluginAsync<WandOptions> = async (app, options) => {
  const kept = options.wand ?? createWand();
  const now = options.now ?? (() => Date.now());
  const waitMs = options.waitMs ?? nextWaitMs;
  const shut = () => placeHidden(options.privatePages, options.mode?.() ?? null);
  const hidden = (id: string) => shut().name(id);
  const binned = (id: string) => options.binned?.(pageOf(id)) === true;
  const closing = new AbortController();
  let wrongPointings = 0;
  let opened = 0;
  let took = 0;
  let privateShut = 0;
  let waiting = 0;

  const tell = () => {
    const counted = kept.tally();
    const gestures = Object.values(counted.gestures).reduce((sum, one) => sum + one, 0);
    if (counted.moves + counted.stale + counted.refused + gestures + wrongPointings + opened + took + privateShut === 0) return;
    app.log.info({ wand: { moves: counted.moves, stale: counted.stale, refused: counted.refused, gestures: counted.gestures, wrongPointings, opened, took, privateShut } }, "the wand in the last minute");
    wrongPointings = 0;
    opened = 0;
    took = 0;
    privateShut = 0;
  };
  const timer = options.on ? setInterval(tell, options.tallyMs ?? tallyMs) : null;
  timer?.unref?.();
  app.addHook("onClose", async () => {
    if (timer !== null) clearInterval(timer);
    if (options.on) tell();
    closing.abort();
    kept.close();
  });

  app.addHook("onRequest", async (_request, reply) => {
    if (!options.on) return reply.code(404).send(wandOff);
  });

  const shownPointing = (at: number): Pointing => {
    const pointing = kept.pointed(at);
    const page = pageOfPointing(pointing);
    return page !== null && hidden(page) ? null : pointing;
  };
  const notForGuests = (id: string) => hidden(id) || nothingLeft(pageOf(id), options.pageDetails, shut());
  const swipeable = (id: string) => !notSwiped.includes(id) && !notForGuests(id) && !binned(id) && nameThere(id, options.pageDetails);
  const pageNow = (at: number) => {
    const page = options.desk.view(at).page;
    return page === null || page.ageMs >= shownMsOf(page) || shut().open(page) ? null : page;
  };
  const openNow = (at: number): string | null => pageNow(at)?.id ?? null;

  app.post("/wand/move", { ...quiet, bodyLimit: moveBodyLimit }, async (request, reply) => {
    const move = readMove(request.body);
    if ("refused" in move) return reply.code(400).send({ error: move.refused });
    const taken = kept.move(move, now());
    if (taken === "busy") return reply.code(429).send(tooManyMoves);
    return taken;
  });

  app.post("/wand/gesture", { ...quiet, bodyLimit: gestureBodyLimit }, async (request, reply) => {
    const gesture = readGesture(request.body, options.touch === true, options.hands === true);
    if ("refused" in gesture) return reply.code(400).send({ error: gesture.refused });
    if ((gesture.kind === "flick-up" || gesture.kind === "swipe") && options.locked?.() === true) return reply.code(423).send(wandLocked);
    const at = now();
    const does = options.wall?.();
    const walked = gesture.kind === "swipe" && options.menu === true ? does : undefined;
    const swiped = walked === undefined && gesture.kind === "swipe" && gesture.way !== undefined ? nextPage(openNow(at), gesture.way, swipeable) : undefined;
    if (swiped === null) return reply.code(409).send(noPageToSwipe);
    if (gesture.kind === "flick-up" && gesture.page !== undefined && binned(gesture.page)) return reply.code(409).send(pageBinned);
    const taken = kept.gesture(swiped === undefined ? gesture : { ...gesture, page: swiped }, at, (given) => given.page !== undefined && notForGuests(given.page));
    if (taken === "busy") return reply.code(429).send(tooManyGestures);
    if (taken === "shut") {
      privateShut++;
      return reply.code(403).send(privateInGuest);
    }
    const opening = !taken.kept ? undefined : walked !== undefined ? walked.move(gesture.way === "back" ? "previous" : "next", "wand") : gesture.kind === "flick-up" ? does?.open({ page: gesture.page, by: "wand" }) : undefined;
    if (opening !== undefined) {
      const answer = await opening;
      if (answer.code !== 200) return reply.code(answer.code).send(answer.body);
      opened++;
      const { open, seconds } = answer.body as { open?: string; seconds?: number };
      return { ...taken, ...(open === undefined ? {} : { open, seconds }) };
    }
    if (taken.kept && gesture.kind === "flick-up" && gesture.page !== undefined) {
      options.desk.openPage(gesture.page, "wand", at);
      opened++;
      return { ...taken, open: gesture.page, seconds: usualShownMs(gesture.page) / 1000 };
    }
    if (taken.kept && swiped !== undefined) {
      options.desk.openPage(swiped, "wand", at);
      opened++;
      return { ...taken, open: swiped, seconds: usualShownMs(swiped) / 1000 };
    }
    return taken;
  });

  app.get<{ Querystring: { after?: string; pointing?: string; screen?: string } }>("/wall/wand", quiet, async (request, reply) => {
    const after = request.query.after ?? "-1";
    if (typeof after !== "string" || !/^(-1|\d{1,15})$/.test(after)) return reply.code(400).send(afterWrong);
    const screen = request.query.screen ?? "wall";
    if (typeof screen !== "string" || !screenPattern.test(screen)) return reply.code(400).send(screenWrong);
    const told = request.query.pointing;
    if (told !== undefined) {
      const pointing = typeof told === "string" ? readPointing(told) : "wrong";
      if (pointing === "wrong") wrongPointings++;
      else kept.point(screen, pointing, now());
    }
    const seen = Number(after);
    if (waiting < mostWaiting) {
      waiting++;
      try {
        const gone = new AbortController();
        reply.raw.once("close", () => gone.abort());
        const signal = AbortSignal.any([gone.signal, closing.signal]);
        const started = Date.now();
        while (!signal.aborted && kept.seq() === seen && Date.now() - started < waitMs) {
          await kept.waitForChange(seen, waitMs - (Date.now() - started), signal);
        }
      } finally {
        waiting--;
      }
    }
    return reply.header("cache-control", "no-store").send(kept.view(seen, now()));
  });

  app.get("/wand/state", quiet, async (_request, reply) => {
    const at = now();
    const pointing = shownPointing(at);
    return reply.header("cache-control", "no-store").send({ pointing: pointing === null ? null : { ...pointing, title: titleOf(pointing, openNow(at) === null) }, open: openNow(at) });
  });

  app.get("/wand/take", quiet, async (request, reply) => {
    const at = now();
    const open = pageNow(at);
    const id = pageOfPointing(shownPointing(at)) ?? (open === null ? null : nameOf(open));
    if (id === null) return reply.code(404).send(nothingToTake);
    const answer = await readPageDetails(id, { caller: request.caller, hidden, desk: options.desk, now, pageDetails: options.pageDetails, warn: (facts, line) => app.log.warn(facts, line) });
    if (answer.code !== 200) return reply.code(answer.code).send(answer.body);
    took++;
    return reply.header("cache-control", "no-store").send({ ...(answer.body as object), title: titleOfPlace(id) });
  });
};
