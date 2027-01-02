import type { FastifyPluginAsync } from "fastify";
import { fromJarvis } from "../../caller.js";
import { saveIdOf, saveKeyBad } from "../../sent-again.js";
import { tidyText } from "../network/network.js";
import { faultCaps, faultFroms, faultIdPattern, faultsKeptDays, faultsMost, faultWordsMost, isObject, readPageErrors, readPhonePage, readTurn, type FaultAsk, type Faults, type FaultScene } from "./faults.js";

export const faultsOff = { error: "Fault reports are switched off" };
export const faultsReaders = { error: "Fault reports are read and deleted on the phone, with its login only" };
export const faultsScript = { error: "Only the server's own script reads whole fault reports, for Claude's page" };
export const faultsSenders = { error: "A fault report is saved from the phone or by Jarvis" };
export const turnSenders = { error: "Only Jarvis says what was just said" };
export const faultsGuest = { error: "The hub's in guest mode, so no fault report is saved or changed until it's off" };
export const faultsLocked = { error: "The hub is locked down, so fault reports are shut until that's undone" };
export const faultsNotSaved = { error: "The fault report couldn't be saved" };
export const faultGone = { error: "That fault report isn't there any more" };
export const faultShape = { error: `Send { words, from, page, errors }: words up to ${faultWordsMost} characters, and page and errors only from the phone` };
export const turnShape = { error: "Send { where, asked, said, missing }, with said null when missing is set" };

export type FaultsRoutes = { faults: Faults | undefined; scene: (at: Date) => Promise<FaultScene>; isPage: (id: string) => boolean; guest: () => boolean; locked: () => boolean; now?: () => Date };

export function readFaultAsk(body: unknown, login: boolean, isPage: (id: string) => boolean, now: number): FaultAsk | null {
  if (!isObject(body) || Object.keys(body).some((key) => !["words", "from", "page", "errors"].includes(key)) || typeof body.words !== "string" || body.words.length > faultWordsMost * 8) return null;
  const from = faultFroms.find((one) => one === body.from);
  if (from === undefined || (from === "button") !== login || (!login && (body.page !== undefined || body.errors !== undefined))) return null;
  const phone = readPhonePage(body.page, isPage);
  const pageErrors = readPageErrors(body.errors ?? [], now);
  return phone === undefined || pageErrors === null ? null : { from, words: tidyText(body.words, faultWordsMost), phone, pageErrors };
}

export const faultsRoutes: FastifyPluginAsync<FaultsRoutes> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  const { faults } = options;

  app.addHook("onRequest", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    if (faults === undefined) return reply.code(404).send(faultsOff);
  });
  if (faults === undefined) {
    for (const url of ["/", "/turn", "/claude", "/:id", "/:id/picture"]) app.all(url, async (_request, reply) => reply.code(404).send(faultsOff));
    return;
  }

  app.get("/", async (request, reply) => {
    if (request.caller !== "login") return reply.code(403).send(faultsReaders);
    if (options.locked()) return reply.code(423).send(faultsLocked);
    const about = { keptDays: faultsKeptDays, most: faultsMost };
    if (options.guest()) return { ...about, faults: [], guest: true };
    return { ...about, faults: (await faults.list(now())).map(({ id, at, from, words, phone, wall, turns, picture }) => ({ id, at, from, words, phone, wall, turns: turns.length, picture: picture === "yes" })) };
  });

  app.get("/claude", async (request, reply) => {
    if (request.caller !== "hub") return reply.code(403).send(faultsScript);
    if (options.locked()) return reply.code(423).send(faultsLocked);
    return options.guest() ? { guest: true, faults: [] } : { faults: await faults.list(now()) };
  });

  app.get<{ Params: { id: string } }>("/:id/picture", async (request, reply) => {
    if (request.caller !== "hub") return reply.code(403).send(faultsScript);
    if (options.locked()) return reply.code(423).send(faultsLocked);
    const jpeg = options.guest() || !faultIdPattern.test(request.params.id) ? null : await faults.picture(request.params.id, now());
    return jpeg === null ? reply.code(404).send(faultGone) : reply.type("image/jpeg").send(jpeg);
  });

  app.post("/turn", { bodyLimit: 16 * 1024, logLevel: "warn" }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(turnSenders);
    if (options.locked()) return reply.code(423).send(faultsLocked);
    if (options.guest()) return reply.code(403).send(faultsGuest);
    const turn = readTurn(request.body);
    if (turn === null) return reply.code(400).send(turnShape);
    faults.turn(turn, now());
    return reply.code(204).send();
  });

  app.post("/", { bodyLimit: 32 * 1024 }, async (request, reply) => {
    const login = request.caller === "login";
    if (!login && !fromJarvis(request.caller)) return reply.code(403).send(faultsSenders);
    if (options.locked()) return reply.code(423).send(faultsLocked);
    if (options.guest()) return reply.code(403).send(faultsGuest);
    const key = saveIdOf(request, 8);
    if (key === null) return reply.code(400).send(saveKeyBad);
    const at = now();
    const ask = readFaultAsk(request.body, login, options.isPage, at.getTime());
    if (ask === null) return reply.code(400).send(faultShape);
    try {
      const scene = await options.scene(at);
      if (options.locked()) return reply.code(423).send(faultsLocked);
      if (options.guest()) return reply.code(403).send(faultsGuest);
      const { fault, again } = await faults.save(ask, scene, at, key);
      return reply.code(again ? 200 : 201).send({ id: fault.id, at: fault.at });
    } catch {
      app.log.warn({ faults: { event: "not saved" } }, "a fault report couldn't be saved");
      return reply.code(500).send(faultsNotSaved);
    }
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (request.caller !== "login") return reply.code(403).send(faultsReaders);
    if (options.locked()) return reply.code(423).send(faultsLocked);
    if (options.guest()) return reply.code(403).send(faultsGuest);
    try {
      return (await faults.remove(request.params.id, now())) ? { deleted: request.params.id } : reply.code(404).send(faultGone);
    } catch {
      return reply.code(500).send(faultsNotSaved);
    }
  });
};
