import type { FastifyError, FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import type { Gadgets } from "../gadgets/gadgets.js";
import { gadgetOf } from "../gadgets/routes.js";
import { fromOwnPage } from "../settings/flip.js";
import { readPut, type Choice, type ExtraDo } from "../nunchuk/sets.js";
import type { Hand } from "../nunchuk/hand.js";
import type { Himself } from "./himself.js";
import { himselfGuestsRefused, himselfRoutes } from "./himself-routes.js";
import { bootPattern, eyeIdPattern, forHandheld, isJpeg, mostName, readAfter, readFilm, readHand, readMenu, readRace, readReady, readReport, readSeen, readSetup, readStart, readSticks, readView, readWiring } from "./messages.js";
import type { FilmStore } from "./film.js";
import type { LogStore } from "./log-store.js";
import type { Race, RaceNo } from "./race.js";
import type { OffWhy, Session } from "./session.js";
import { limits, steady, times, type Look, type Order, type Setup, type SticksKind } from "./shared.js";
import type { Waits } from "./waits.js";
import type { Wander } from "./wander.js";
import { wanderGuestsRefused, wanderRoutes } from "./wander-routes.js";
import { askerOf, mayUse, notYourKey, type Asker, type DriveRoute } from "./who.js";

export const smallBody = 4 * 1024;
export const mostRates = 64;

export const notHubPage = { error: "Driving is changed from the hub's own page only" };
export const driveModeOff = { error: "Drive mode is switched off: set DRIVE_MODE to on in api/.env" };
export const driveModeLocked = { error: "The hub's locked down, so nothing is driven until that's undone" };
export const driveModeGuest = { error: "The hub's in guest mode, so nothing is driven until that's off" };
export const wrongShape = { error: "That isn't the right shape: docs/drive.md says what each message holds" };
export const tooBig = { error: "That's too big" };
export const notJpeg = { error: "Send one JPEG, as image/jpeg" };
export const notJson = { error: "Send it as JSON, as application/json" };
export const tooOften = { error: `Sticks are taken ${limits.sticksASecond} times a second at most` };
export const nameTaken = { error: "Another camera has that name now, so this one has stopped" };
export const camerasFull = { error: "That's as many cameras as the hub keeps at once" };
export const notReady = { error: "Say the camera's ready before it sends a picture" };
export const noCamera = { error: "No camera of that name is on" };
const asPicture = (reply: FastifyReply): FastifyReply => reply.header("content-type", "image/jpeg").header("x-content-type-options", "nosniff").header("content-security-policy", "default-src 'none'; sandbox");
export const notDriving = { error: "Drive mode is off" };
export const ownCamera = { error: "A camera board may only send as itself" };
export const noLog = { error: "That drive isn't kept any more" };
export const noFilm = { error: "That drive has no video" };
export const filmFull = { error: "The server's disk is too full to record. Delete some videos on Past drives first" };
export const filmLong = { error: "This drive's video can't take any more. Leave drive mode and start again for a new one" };
export const filmHimself = { error: "Jarvis is driving, and none of the pictures he looks at are kept. Record when he's finished" };
export const logStuck = { error: "That drive couldn't be deleted, so it's still there" };
export const notKept = { error: "The set-up couldn't be saved, so it's as it was" };
export const raceNo: Readonly<Record<RaceNo, string>> = {
  "no robot": "Can't hear the robot, so there's nowhere to put a line",
  "no place": "The robot isn't saying where it is, so there's nothing to race by",
  "no lap": "Cross the start line first. The finish goes where that lap ends",
  "too short": "That's too close to the start. Drive further, then put the finish line down",
  "nothing kept": "There's no best lap yet. Put a start line down and drive one",
  "not lined up": "The robot's been restarted, so put it on the start line first",
};
export const plainNames: Readonly<Record<SticksKind, string>> = { nunchuk: "Nunchuk", pad: "Controller", touch: "Touch", keys: "Keyboard", tilt: "Tilt", controller: "My controller", handheld: "Handheld" };
export const pretendName = "Pretend robot";

export const choiceNotKept = { error: "That couldn't be saved, so the Nunchuk's as it was" };

const guestsRefused: readonly DriveRoute[] = ["POST /drive/start", "PUT /drive/hand", "PUT /drive/setup", "POST /drive/view", "POST /drive/menu", "POST /drive/wiring", "POST /drive/cameras/:id/ready", "GET /drive/cameras/:id/frame", "GET /drive/logs", "GET /drive/logs/:id", "DELETE /drive/logs/:id", "GET /drive/race", "POST /drive/race", "POST /drive/film", "GET /drive/logs/:id/film", "GET /drive/logs/:id/film/:n", "DELETE /drive/logs/:id/film", ...himselfGuestsRefused, ...wanderGuestsRefused];

const handled: readonly DriveRoute[] = ["POST /drive/view", "POST /drive/menu", "POST /drive/start", "POST /drive/wiring"];

export type DriveRouteOptions = { on: boolean; session: Session; himself?: Himself; wander: Wander; waits: Waits; logs: LogStore; films: FilmStore; race: Race; hand: Hand; choose: (next: Choice) => Promise<"saved" | "not saved">; chooseExtras: (next: readonly ExtraDo[]) => Promise<"saved" | "not saved">; filmFull: () => boolean; leaveWall: () => void; gadgets: Gadgets; origins: readonly string[]; guest: () => boolean; locked: () => boolean; save: (setup: Setup) => Promise<void>; heard?: (id: string) => void; now?: () => number };
type Named = { Params: { id: string } };
type After = { Querystring: { after?: string } };

export function notItself(asker: Asker, params: unknown): boolean {
  return asker.who === "camera" && (params as { id?: string }).id !== asker.gadget?.id;
}

export function forGuests(look: Look): Look {
  return { ...look, robot: null, driver: null, cameras: [], view: null, wheels: [], at: null, battery: null, echoes: [], live: null, wiring: false };
}

export const driveModeRoutes: FastifyPluginAsync<DriveRouteOptions> = async (app, options) => {
  const { session, waits } = options;
  const now = options.now ?? steady;
  const askers = new WeakMap<FastifyRequest, Asker>();
  const rates = new Map<string, number[]>();
  const offTold = new Map<string, number>();
  const extrasDown = new Map<string, number>();

  const mind = (): void => {
    if (!session.isOn()) return;
    const why: OffWhy | null = options.locked() ? "locked" : options.guest() ? "guests" : null;
    if (why !== null) session.stop(why);
  };
  const shut = (route: DriveRoute): { code: number; words: { error: string; why?: string } } | null => {
    mind();
    if (options.locked()) return { code: 423, words: driveModeLocked };
    return options.guest() && guestsRefused.includes(route) ? { code: 409, words: [...himselfGuestsRefused, ...wanderGuestsRefused].includes(route) ? { ...driveModeGuest, why: "guests" } : driveModeGuest } : null;
  };
  const gate = (route: DriveRoute) => ({
    logLevel: "warn" as const,
    onRequest: async (request: FastifyRequest, reply: FastifyReply) => {
      const asker = askerOf(request, gadgetOf(options.gadgets, request.caller, request.headers.authorization));
      if (asker === null || !mayUse(route, asker.who)) return reply.code(403).send(notYourKey);
      if (asker.who === "login" && !route.startsWith("GET ") && !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(notHubPage);
      if (route === "POST /drive/cameras/:id/frame" && notItself(asker, request.params)) return reply.code(403).send(ownCamera);
      if (!options.on) return reply.code(404).send(driveModeOff);
      askers.set(request, asker);
      if (asker.gadget !== null) options.heard?.(asker.gadget.id);
      if (route === "POST /drive/stop") {
        session.stop("asked");
        if (asker.gadget === null) options.leaveWall();
        return;
      }
      if (route === "POST /drive/wander/stop") options.wander.stop();
      const no = shut(route);
      if (no !== null) return reply.code(no.code).send(no.words);
      if (asker.gadget !== null && handled.includes(route)) {
        options.himself?.pressed();
        options.wander.pressed();
      }
    },
  });
  const asker = (request: FastifyRequest): Asker => askers.get(request) as Asker;
  const seen = (look: Look): Look => (options.guest() ? forGuests(look) : look);
  const sightFor = (request: FastifyRequest): number | null => {
    const mine = request.headers["x-screen"];
    const sight = session.sight(typeof mine === "string" ? mine : undefined);
    return sight === null ? null : Math.round(sight);
  };
  const often = (who: string): boolean => {
    const at = now();
    const recent = (rates.get(who) ?? []).filter((one) => at - one < 1000);
    if (recent.length >= limits.sticksASecond) return true;
    recent.push(at);
    rates.delete(who);
    rates.set(who, recent);
    for (const oldest of [...rates.keys()].slice(0, -mostRates)) rates.delete(oldest);
    return false;
  };

  const lookedThrough = (id: string | undefined): boolean => options.himself?.isOn() === true && (id !== "robot" || session.wants() !== "pretend");

  app.addHook("onSend", async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (session.filming()) reply.header("x-filming", "1");
    if (lookedThrough((request.params as Partial<Named["Params"]> | undefined)?.id)) reply.header("x-jarvis", "1");
    if (session.isOn()) reply.header("x-race", String(options.race.count()));
  });
  app.addHook("preSerialization", async (request, _reply, said) => (askers.get(request)?.who === "handheld" ? forHandheld(said) : said));
  app.addContentTypeParser("image/jpeg", { parseAs: "buffer", bodyLimit: limits.pictureBytes }, (_request, body, done) => done(null, body));
  app.setErrorHandler((error: FastifyError, request, reply) => {
    const code = error.statusCode ?? 500;
    if (code === 413) return reply.code(413).send(tooBig);
    if (code === 415) return reply.code(415).send(request.routeOptions.url?.endsWith("/frame") === true ? notJpeg : notJson);
    if (code >= 400 && code < 500) return reply.code(400).send(wrongShape);
    throw error;
  });

  const told = (request: FastifyRequest): void => {
    const said = readSeen(request.headers["x-screen"], request.headers["x-seen-ms"]);
    if (said !== null) session.watched(said.screen, said.ageMs);
  };

  app.get("/", gate("GET /drive"), async (request) => {
    told(request);
    return seen(session.look());
  });

  app.get<After>("/live", gate("GET /drive/live"), async (request, reply) => {
    const after = readAfter(request.query.after);
    if (after === null) return reply.code(400).send(wrongShape);
    await waits.until(() => session.count() !== after, times.lookWaitMs, reply);
    const no = shut("GET /drive/live");
    return no === null ? seen(session.look()) : reply.code(no.code).send(no.words);
  });

  app.get("/logs", gate("GET /drive/logs"), async (request) => {
    const logs = await options.logs.list();
    return asker(request).who === "login" ? { logs, films: Object.fromEntries(await options.films.list().catch(() => new Map())) } : { logs };
  });

  app.get<Named>("/logs/:id", gate("GET /drive/logs/:id"), async (request, reply) => {
    const { id } = request.params;
    return (await options.logs.get(id)) ?? reply.code(404).send(noLog);
  });

  app.delete<Named>("/logs/:id", gate("DELETE /drive/logs/:id"), async (request, reply) => {
    const { id } = request.params;
    try {
      await options.films.remove(id);
      if (!(await options.logs.remove(id))) return await reply.code(404).send(noLog);
    } catch {
      return reply.code(500).send(logStuck);
    }
    return { deleted: id };
  });

  app.get<Named>("/logs/:id/film", gate("GET /drive/logs/:id/film"), async (request, reply) => {
    const times = await options.films.times(request.params.id);
    return times === null ? reply.code(404).send(noFilm) : { times };
  });

  app.get<{ Params: { id: string; n: string } }>("/logs/:id/film/:n", gate("GET /drive/logs/:id/film/:n"), async (request, reply) => {
    const { id, n } = request.params;
    const bytes = /^\d{1,7}$/.test(n) ? await options.films.frame(id, Number(n)) : null;
    return bytes === null ? reply.code(404).send(noFilm) : asPicture(reply).send(bytes);
  });

  app.delete<Named>("/logs/:id/film", gate("DELETE /drive/logs/:id/film"), async (request, reply) => {
    try {
      return (await options.films.remove(request.params.id)) ? { deleted: request.params.id } : await reply.code(404).send(noFilm);
    } catch {
      return reply.code(500).send(logStuck);
    }
  });

  himselfRoutes(app, { himself: options.himself, waits, gate, guest: options.guest, asker, wandering: options.wander.isOn });
  wanderRoutes(app, { wander: options.wander, waits, gate, himselfOn: () => options.himself?.isOn() === true });

  app.get("/race", gate("GET /drive/race"), async () => options.race.seen());

  app.post("/race", { ...gate("POST /drive/race"), bodyLimit: smallBody }, async (request, reply) => {
    const what = readRace(request.body);
    if (what === null) return reply.code(400).send(wrongShape);
    if (!session.isOn()) return reply.code(409).send(notDriving);
    const no = options.race.act(what);
    return no === null ? options.race.seen() : reply.code(409).send({ error: raceNo[no] });
  });

  app.post("/film", { ...gate("POST /drive/film"), bodyLimit: smallBody }, async (request, reply) => {
    const on = readFilm(request.body);
    if (on === null) return reply.code(400).send(wrongShape);
    if (!on) return { on: session.film(false) };
    if (options.himself?.isOn() === true) return reply.code(409).send(filmHimself);
    if (!session.isOn()) return reply.code(409).send(notDriving);
    if (options.filmFull()) return reply.code(409).send(filmLong);
    const mine = session.starts();
    if (!(await options.films.room().catch(() => false))) return reply.code(409).send(filmFull);
    if (options.himself?.isOn() === true) return reply.code(409).send(filmHimself);
    const no = shut("POST /drive/film");
    if (no === null && (!session.isOn() || session.starts() !== mine)) return reply.code(409).send(notDriving);
    return no === null ? { on: session.film(true) } : reply.code(no.code).send(no.words);
  });

  app.post("/start", { ...gate("POST /drive/start"), bodyLimit: smallBody }, async (request, reply) => {
    const want = readStart(request.body);
    return want === null ? reply.code(400).send(wrongShape) : session.start(want);
  });

  app.post("/stop", { ...gate("POST /drive/stop"), bodyLimit: smallBody, errorHandler: (_error, _request, reply) => void reply.code(200).send({ on: false }) }, async () => ({ on: false }));

  app.put("/setup", { ...gate("PUT /drive/setup"), bodyLimit: smallBody }, async (request, reply) => {
    const setup = readSetup(request.body);
    if (setup === null) return reply.code(400).send(wrongShape);
    try {
      await options.save(setup);
    } catch {
      return reply.code(500).send(notKept);
    }
    return session.set(setup);
  });

  app.post("/view", { ...gate("POST /drive/view"), bodyLimit: smallBody }, async (request, reply) => {
    const to = readView(request.body);
    if (to === null) return reply.code(400).send(wrongShape);
    return session.show(to) ?? reply.code(404).send(noCamera);
  });

  app.post("/menu", { ...gate("POST /drive/menu"), bodyLimit: smallBody }, async (request, reply) => {
    const open = readMenu(request.body);
    if (open === null) return reply.code(400).send(wrongShape);
    return session.isOn() ? session.menu(open) : reply.code(409).send(notDriving);
  });

  app.post("/wiring", { ...gate("POST /drive/wiring"), bodyLimit: smallBody }, async (request, reply) => {
    const on = readWiring(request.body);
    if (on === null) return reply.code(400).send(wrongShape);
    return session.isOn() ? session.wiring(on) : reply.code(409).send(notDriving);
  });

  app.post("/sticks", { ...gate("POST /drive/sticks"), bodyLimit: smallBody }, async (request, reply) => {
    const sticks = readSticks(request.body);
    if (sticks === null) return reply.code(400).send(wrongShape);
    const { who: from, gadget } = asker(request);
    const who = gadget?.id ?? `page-${sticks.boot}`;
    if (often(who)) return reply.code(429).send(tooOften);
    const answer = session.sticks(who, gadget?.name ?? plainNames[sticks.kind], sticks);
    const sight = sightFor(request);
    if (from === "login" && sight !== null) reply.header("x-sight-ms", String(sight));
    return options.guest() ? { ...answer, view: null, near: null } : answer;
  });

  app.post("/hand", { ...gate("POST /drive/hand"), bodyLimit: smallBody }, async (request, reply) => {
    const sticks = readHand(request.body);
    if (sticks === null) return reply.code(400).send(wrongShape);
    const { who: from, gadget } = asker(request);
    const who = gadget?.id ?? `page-${sticks.boot}`;
    if (often(who)) return reply.code(429).send(tooOften);
    const extra = sticks.extra ?? 0;
    const extraPressed = (extra & ~(extrasDown.get(who) ?? 0)) !== 0;
    if (extra === 0) extrasDown.delete(who);
    else extrasDown.set(who, extra);
    for (const one of [options.himself, options.wander]) {
      one?.touched(`hand-${who}`, sticks);
      one?.touched(`stick-${who}`, { ...sticks, drive: sticks.y, slide: 0 });
      if (extraPressed) one?.pressed();
    }
    const answer = options.hand.take({ who, id: gadget?.id ?? "nunchuk", name: gadget?.name ?? plainNames.nunchuk }, from === "login" ? sticks : { ...sticks, at: undefined });
    const sight = sightFor(request);
    if (from === "login" && sight !== null) reply.header("x-sight-ms", String(sight));
    return options.guest() ? { ...answer, view: null, near: null } : answer;
  });

  app.get("/hand", gate("GET /drive/hand"), async (request) => ({ ...options.hand.view(), sightMs: options.guest() ? null : sightFor(request) }));

  app.put("/hand", { ...gate("PUT /drive/hand"), bodyLimit: smallBody }, async (request, reply) => {
    const put = readPut(request.body);
    if (put === null) return reply.code(400).send(wrongShape);
    if ((await ("choice" in put ? options.choose(put.choice) : options.chooseExtras(put.extras))) === "not saved") return reply.code(500).send(choiceNotKept);
    return { ...options.hand.view(), sightMs: sightFor(request) };
  });

  app.post("/robot", { ...gate("POST /drive/robot"), bodyLimit: smallBody }, async (request, reply) => {
    const report = readReport(request.body);
    const { who, gadget } = asker(request);
    if (report === null || (who === "login") !== report.pretend) return reply.code(400).send(wrongShape);
    const id = gadget?.id ?? who;
    let order: Order = session.robot(id, gadget?.name ?? pretendName, report);
    const mine = (): boolean => session.mine(id, report);
    const unheard = options.himself !== undefined && !order.on && !session.isOn() && order.n !== report.got && offTold.get(id) !== order.n;
    if (unheard) offTold.set(id, order.n);
    else if (!order.on) await waits.until(mine, times.robotRestMs, reply);
    else if (order.n === report.got) await waits.until(() => !mine() || session.order().n !== report.got, times.robotWaitMs, reply);
    mind();
    order = session.orderFor(id, report);
    session.robotTold(id);
    return order;
  });

  app.post<Named>("/cameras/:id/ready", { ...gate("POST /drive/cameras/:id/ready"), bodyLimit: smallBody }, async (request, reply) => {
    const { id } = request.params;
    const ready = readReady(request.body);
    if (ready === null || !eyeIdPattern.test(id)) return reply.code(400).send(wrongShape);
    if (notItself(asker(request), request.params)) return reply.code(403).send(ownCamera);
    const { gadget } = asker(request);
    const first = session.ready(id, gadget === null ? ready : { ...ready, name: gadget.name.slice(0, mostName) });
    if (first === "taken") return reply.code(410).send(nameTaken);
    if (first === "full") return reply.code(409).send(camerasFull);
    const sign = request.headers["x-sign"];
    const signed = sign === "1" || sign === "0";
    if (signed) options.himself?.signs(id, ready.boot);
    const news = (): boolean => {
      const told = session.told(id);
      return !session.owns(id, ready.boot) || told.want || told.n !== ready.after || (signed && id === "robot" && options.himself !== undefined && lookedThrough(id) !== (sign === "1"));
    };
    await waits.until(news, times.readyWaitMs, reply);
    const no = shut("POST /drive/cameras/:id/ready");
    if (no !== null) return reply.code(no.code).send(no.words);
    return session.owns(id, ready.boot) ? session.told(id) : reply.code(410).send(nameTaken);
  });

  app.post<Named & { Querystring: { boot?: string } }>("/cameras/:id/frame", { ...gate("POST /drive/cameras/:id/frame"), bodyLimit: limits.pictureBytes }, async (request, reply) => {
    const { id } = request.params;
    const { boot } = request.query;
    if (!isJpeg(request.body)) return reply.code(415).send(notJpeg);
    if (!eyeIdPattern.test(id) || typeof boot !== "string" || !bootPattern.test(boot)) return reply.code(400).send(wrongShape);
    const told = session.picture(id, boot, request.body);
    if (told === "taken") return reply.code(410).send(nameTaken);
    return told === "unknown" ? reply.code(409).send(notReady) : told;
  });

  app.get<Named & After>("/cameras/:id/frame", gate("GET /drive/cameras/:id/frame"), async (request, reply) => {
    const { id } = request.params;
    const after = readAfter(request.query.after);
    if (after === null) return reply.code(400).send(wrongShape);
    told(request);
    let found = session.see(id, after);
    if (found === "nothing new") {
      await waits.until(() => (found = session.see(id, after, false)) !== "nothing new", times.pictureWaitMs, reply);
      const no = shut("GET /drive/cameras/:id/frame");
      if (no !== null) return reply.code(no.code).send(no.words);
      found = session.see(id, after, false);
    }
    if (found === "no such camera") return reply.code(404).send(noCamera);
    if (found === "nothing new") return reply.code(204).send();
    return asPicture(reply).header("x-frame", String(found.n)).header("x-age-ms", String(Math.round(found.ageMs))).send(found.bytes);
  });
};
