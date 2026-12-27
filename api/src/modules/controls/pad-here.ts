import type { FastifyPluginAsync } from "fastify";
import type { ButtonSet } from "../gadgets/defaults.js";
import type { Gadget } from "../gadgets/gadgets.js";
import { barredFor, isNever, moveOf, neverSaid, readRef, type RunAsk, type RunDone, type Runner } from "../gadgets/moves.js";
import { cleanFrom, mostAgoMs } from "../gadgets/presses.js";
import { wallWords } from "../gadgets/refused-words.js";
import { byOf } from "./steps.js";

export const twiceMs = 700;
export const mostPadAMinute = 240;
export const padHereLimit = 256;
export const padShape = { error: "Send exactly { ago } with one of run, a move's name and with if it takes something, answer, a question's id and yes, or talk: true" };
export const padNotThat = { error: "A controller can't do that from here" };
export const padLate = { error: "That press got here too late, so nothing was done" };
export const padFast = { error: "That's a lot of presses in a minute: wait a moment" };
export const noQuestion = { error: "Jarvis isn't asking that any more" };

export type HeardBy = "service" | "phone";
export type Twice = { already(by: HeardBy, move: string): boolean };

export function createTwice(now: () => number): Twice {
  const waiting: Record<HeardBy, { move: string; at: number }[]> = { service: [], phone: [] };
  return {
    already(by, move) {
      const at = now();
      for (const side of ["service", "phone"] as const) waiting[side] = waiting[side].filter((one) => at - one.at <= twiceMs);
      const other = waiting[by === "phone" ? "service" : "phone"];
      const same = other.findIndex((one) => one.move === move);
      if (same !== -1) {
        other.splice(same, 1);
        return true;
      }
      waiting[by].push({ move, at });
      return false;
    },
  };
}

export type PadHere = { ago: number } & ({ kind: "run"; run: string; with?: string | number } | { kind: "answer"; id: string; yes: boolean } | { kind: "talk" });

export function readPadHere(body: unknown): PadHere | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const one = body as Record<string, unknown>;
  const { ago } = one;
  if (!Number.isInteger(ago) || (ago as number) < 0 || (ago as number) > 60_000) return null;
  const rest = Object.keys(one).filter((key) => key !== "ago").sort().join(",");
  if (rest === "talk") return one.talk === true ? { ago: ago as number, kind: "talk" } : null;
  if (rest === "answer,yes") return typeof one.answer === "string" && /^[a-z0-9-]{1,40}$/i.test(one.answer) && typeof one.yes === "boolean" ? { ago: ago as number, kind: "answer", id: one.answer, yes: one.yes } : null;
  if (rest !== "run" && rest !== "run,with") return null;
  if (typeof one.run !== "string" || !/^[a-z-]{1,32}$/.test(one.run)) return null;
  if (one.with === undefined) return { ago: ago as number, kind: "run", run: one.run };
  return (typeof one.with === "string" && one.with.length <= 64) || Number.isSafeInteger(one.with) ? { ago: ago as number, kind: "run", run: one.run, with: one.with as string | number } : null;
}

export type PadHereParts = {
  gadget: Gadget;
  twice: Twice;
  runner: (group: RunAsk["move"]["group"]) => Runner;
  buttonsFor: (name: string | null) => Record<string, ButtonSet>;
  answer: (id: string, yes: boolean, press: { gadget: Gadget; madeAt: number }) => Promise<RunDone> | null;
  moved: (name: string, away: boolean) => void;
  on: boolean;
  locked: () => boolean;
  now: () => number;
  offWords: { error: string };
  callerWords: { error: string };
  lockedWords: { error: string };
};

export const padHereRoutes: FastifyPluginAsync<PadHereParts> = async (app, options) => {
  const presses: number[] = [];
  const quiet = { logLevel: "warn" as const };

  app.addHook("preHandler", async (request, reply) => {
    if (!options.on) return reply.code(404).send(options.offWords);
    if (request.caller !== "login") return reply.code(403).send(options.callerWords);
    if (options.locked()) return reply.code(423).send(options.lockedWords);
  });

  app.get<{ Querystring: { name?: string } }>("/pad", quiet, async (request, reply) => {
    const buttons = options.buttonsFor(cleanFrom(request.query.name));
    return reply.header("cache-control", "no-store").send({ buttons, by: byOf("pad", buttons) });
  });

  app.post("/pad", { ...quiet, bodyLimit: padHereLimit }, async (request, reply) => {
    const ask = readPadHere(request.body);
    if (ask === null) return reply.code(400).send(padShape);
    const at = options.now();
    while (presses.length > 0 && at - presses[0] >= 60_000) presses.shift();
    if (presses.length >= mostPadAMinute) return reply.code(429).send(padFast);
    presses.push(at);
    if (ask.ago > mostAgoMs) return reply.code(409).send(padLate);
    if (ask.kind === "talk") return { ok: true, twice: options.twice.already("phone", "talk") };
    if (ask.kind === "answer") {
      const told = options.answer(ask.id, ask.yes, { gadget: options.gadget, madeAt: at - ask.ago });
      if (told === null) return reply.code(409).send(noQuestion);
      const done = await told;
      return done.ok ? { ok: true, said: done.said } : reply.code(409).send({ error: done.said });
    }
    if (isNever(ask.run)) return reply.code(403).send({ error: neverSaid });
    const move = moveOf(ask.run);
    if (move === null || move.group === "tv" || move.id === "talk" || barredFor(options.gadget.kind, move.id) || readRef({ move: move.id, ...(ask.with === undefined ? {} : { with: ask.with }) }, "press") === null) return reply.code(400).send(padNotThat);
    if (options.twice.already("phone", move.id)) return { ok: true, twice: true };
    const done = await options.runner(move.group)({ move, how: "press", gadget: options.gadget, button: "pad", ...(ask.with === undefined ? {} : { with: ask.with }) });
    app.log.info({ controls: { pad: move.id, ok: done.ok } }, "a controller on the phone was pressed");
    if (!done.ok) return reply.code(done.why === "locked" ? 423 : 409).send({ error: wallWords({ did: move.id, why: done.why, said: done.said }) });
    options.moved(move.name, move.group === "wall");
    return { ok: true };
  });
};
