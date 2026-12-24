import type { FastifyPluginAsync } from "fastify";
import type { Gadget, Gadgets } from "./gadgets.js";
import type { SavedParts } from "./pico.js";
import { picoOff } from "./pico-routes.js";
import { gadgetOf, gadgetOnly, gadgetsGuest, gadgetsLocked, type GadgetsOptions } from "./routes.js";
import { awakeMs, batchMost, codeMost, mayPutCode, readCode, readTold, type Runs } from "./run.js";
import type { Updates } from "./update.js";

export const runPart = "run";
export const codeFromPhone = { error: "Only the phone's login, from the hub's own page, puts code on a Pico or stops it: never Jarvis, Claude Code or any token" };
export const codeReaders = { error: "What the test board printed is read from the phone's own login only" };
export const codeShape = { error: `Send exactly { code }: the program as text, 1 to ${codeMost} characters` };
export const toldShape = { error: `Send { run, state, seq, text, dropped }: the run's id or null, idle, running, ended, crashed, stopped or cut, a count that goes up, and at most ${batchMost} characters of what it printed` };
export const noTestBoard = { error: "There's no test board: add a gadget of the kind Test board on the Gadgets page, with Run from the studio fitted, and set it up" };
export const boardAway = { error: "The test board isn't answering: plug it in and wait until its light has stopped blinking" };
export const notTestBoard = { error: "Only a test board with Run from the studio fitted takes code: a finished gadget never does" };

export type RunOptions = Pick<GadgetsOptions, "gadgets" | "origins" | "guest" | "locked"> & { on: boolean; saved: SavedParts; updates: Updates; runs: Runs; now?: () => Date };

export function takesCode(gadget: Gadget, saved: SavedParts): boolean {
  return gadget.kind === "test" && saved.of(gadget).includes(runPart);
}

export function testBoard(gadgets: Gadgets, saved: SavedParts, runs: Runs, at: number): Gadget | null {
  const boards = gadgets.list().filter((gadget) => takesCode(gadget, saved));
  const awake = boards.filter((gadget) => isAwake(gadget, runs, at));
  const holder = runs.holder();
  const held = (holder?.live === true ? boards : awake).find((gadget) => gadget.id === holder?.gadget);
  return held ?? awake[0] ?? boards.sort((one, other) => (runs.heardAt(other.id) ?? 0) - (runs.heardAt(one.id) ?? 0))[0] ?? null;
}

function isAwake(gadget: Gadget, runs: Runs, at: number): boolean {
  const heard = runs.heardAt(gadget.id);
  return heard !== null && at - heard < awakeMs;
}

export const runRoutes: FastifyPluginAsync<RunOptions> = async (app, options) => {
  const { gadgets, saved, runs, updates } = options;
  const now = options.now ?? (() => new Date());

  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  app.get<{ Querystring: { after?: string } }>("/code", async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    if (request.caller !== "login") return reply.code(403).send(codeReaders);
    if (options.locked()) return reply.code(423).send(gadgetsLocked);
    if (options.guest()) return reply.code(409).send(gadgetsGuest);
    const at = now().getTime();
    const board = testBoard(gadgets, saved, runs, at);
    const after = Number(request.query.after ?? 0);
    const heard = board === null ? null : runs.heardAt(board.id);
    return { board: board === null ? null : { id: board.id, name: board.name, awake: isAwake(board, runs, at), heardAt: heard === null ? null : new Date(heard).toISOString(), says: updates.board(board.id) }, run: runs.view(Number.isSafeInteger(after) && after > 0 ? after : 0, at) };
  });

  app.post("/code", { bodyLimit: codeMost * 4 + 1024 }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    if (!mayPutCode({ caller: request.caller, headers: request.headers, origins: options.origins })) return reply.code(403).send(codeFromPhone);
    if (options.locked()) return reply.code(423).send(gadgetsLocked);
    if (options.guest()) return reply.code(409).send(gadgetsGuest);
    const code = readCode(request.body);
    if (code === null) return reply.code(400).send(codeShape);
    const at = now().getTime();
    const board = testBoard(gadgets, saved, runs, at);
    if (board === null) return reply.code(409).send(noTestBoard);
    if (!isAwake(board, runs, at)) return reply.code(409).send(boardAway);
    const run = runs.start(board.id, code, at);
    app.log.info({ gadgets: { event: "code sent", characters: code.length } }, "the phone sent a program to the test board");
    return reply.code(201).send({ run, board: board.id });
  });

  app.delete("/code", async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    if (!mayPutCode({ caller: request.caller, headers: request.headers, origins: options.origins })) return reply.code(403).send(codeFromPhone);
    return { stopped: runs.stop(now().getTime()) };
  });

  app.post("/run", { bodyLimit: batchMost * 4 + 2048, logLevel: "warn" }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    const gadget = gadgetOf(gadgets, request.caller, request.headers.authorization);
    if (gadget === null) return reply.code(403).send(gadgetOnly);
    if (!takesCode(gadget, saved)) return reply.code(403).send(notTestBoard);
    const told = readTold(request.body);
    if (told === null) return reply.code(400).send(toldShape);
    return runs.heard(gadget.id, told, now().getTime(), options.locked(), options.locked() || options.guest());
  });
};
