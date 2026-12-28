import type { FastifyPluginAsync } from "fastify";
import { tokenFromHeader } from "../../token.js";
import { fromOwnPage, hubOrigin } from "../settings/flip.js";
import { boardIdPattern, boardRoles, isBoardRole, mostBoards, mostNameChars, tidyName, type Boards } from "./boards.js";
import { mostPostBytes, readPost } from "./reader.js";
import { mostMinutes, readMinutes } from "./recent.js";
import { quietAfterMs, type Sensors } from "./sensors.js";
import { readTestBoard, type TestBoardRead } from "./test-board.js";
import { automationsView, type SensorRuleSettings } from "./settings.js";

export const sensorsOff = { error: "The sensor boards are switched off: set SENSORS to on in api/.env" };
export const boardRefused = { error: "Unauthorized" };
export const boardShape = { error: "Send exactly { v: 1, board, uptime, readings } with only the readings that board has: temp, humidity, light and pressure as numbers in range, motion and open as true or false" };
export const boardFast = { error: "That board posted again too soon, so this one was dropped" };
export const sensorsCallers = { error: "The sensors are read from the phone, with the hub's token or with Jarvis's, never by the wall, a board or any other token" };
export const sensorsLocked = { error: "The hub is locked down, so the sensors aren't shown and no board is added or removed until that's undone on the phone" };
export const sensorsGuest = { error: "The hub's in guest mode, so no board is added or removed until that's off" };
export const boardsFromPhone = { error: "A board is added, given a new token or removed only from the phone's own page, logged in, never with a token" };
export const boardAsk = { error: `Send exactly { id, name, role }: id 1 to 24 of a to z, 0 to 9 and -, the same as in the board's program; name 1 to ${mostNameChars} characters; role one of ${boardRoles.join(", ")}` };
export const boardTaken = { error: "There's already a board with that id" };
export const boardsFull = { error: `The hub keeps up to ${mostBoards} boards: remove one first` };
export const boardUnknown = { error: "There's no board with that id" };
export const minutesShape = { error: `minutes is a whole number from 1 to ${mostMinutes}: how far back to look for each board's lowest, highest and whether it's changing` };
export const boardNotSaved = { error: "The hub couldn't save that, so nothing was changed" };

export type SensorsOptions = { parts?: { boards: Boards; sensors: Sensors }; testBoard?: TestBoardRead; rules?: SensorRuleSettings; origins: readonly string[]; guest?: () => boolean; locked?: () => boolean; now?: () => Date };

export const sensorsRoutes: FastifyPluginAsync<SensorsOptions> = async (app, options) => {
  const parts = options.parts;
  const address = options.origins.find((origin) => origin !== hubOrigin) ?? null;
  const now = options.now ?? (() => new Date());
  const guest = () => options.guest?.() === true;
  const locked = () => options.locked?.() === true;
  const reads = (caller: string) => caller === "login" || caller === "hub" || caller === "jarvis";

  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  app.post("/readings", { bodyLimit: mostPostBytes, logLevel: "warn" }, async (request, reply) => {
    if (parts === undefined) return reply.code(404).send(sensorsOff);
    const board = request.caller === "board" ? parts.boards.whose(tokenFromHeader(request.headers.authorization) ?? "") : null;
    if (board === null) return reply.code(401).send(boardRefused);
    const post = readPost(request.body);
    if (post === null) return reply.code(400).send(boardShape);
    if (post.board !== board) return reply.code(401).send(boardRefused);
    const taken = parts.sensors.take(post, now());
    if (taken === "unknown") return reply.code(401).send(boardRefused);
    if (taken === "fast") return reply.code(429).send(boardFast);
    return reply.code(204).send();
  });

  app.get<{ Querystring: { minutes?: unknown } }>("/", async (request, reply) => {
    if (parts === undefined && (options.testBoard === undefined || request.query.minutes === undefined)) return reply.code(404).send(sensorsOff);
    if (!reads(request.caller)) return reply.code(403).send(sensorsCallers);
    if (locked()) return reply.code(423).send(sensorsLocked);
    const minutes = request.query.minutes === undefined ? undefined : readMinutes(request.query.minutes);
    if (minutes === null) return reply.code(400).send(minutesShape);
    const about = { roles: boardRoles, most: mostBoards, quietAfterMinutes: quietAfterMs / 60_000 };
    if (guest()) return { boards: [], ...about, automations: [], guest: true };
    const at = now();
    const boards = parts?.sensors.view(at) ?? [];
    const automations = automationsView(options.rules);
    if (minutes === undefined) return { boards, ...about, automations, ...(parts?.boards.readable?.() === false ? { damaged: true } : {}) };
    const testBoard = options.testBoard === undefined ? null : readTestBoard(options.testBoard(minutes));
    return { boards: boards.map((board) => ({ ...board, recent: parts?.sensors.recent(board.id, at, minutes) ?? null })), ...about, automations, ...(parts === undefined ? { boardsOff: true } : {}), ...(testBoard === null ? {} : { testBoard }) };
  });

  const refusedChange = (caller: string, headers: Readonly<Record<string, string | string[] | undefined>>) => {
    if (caller !== "login" || !fromOwnPage(headers, options.origins, true)) return { code: 403, body: boardsFromPhone };
    if (locked()) return { code: 423, body: sensorsLocked };
    if (guest()) return { code: 409, body: sensorsGuest };
    return null;
  };

  app.post("/boards", { bodyLimit: 1024 }, async (request, reply) => {
    if (parts === undefined) return reply.code(404).send(sensorsOff);
    const refused = refusedChange(request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    const body = request.body;
    if (typeof body !== "object" || body === null || Array.isArray(body)) return reply.code(400).send(boardAsk);
    const ask = body as Record<string, unknown>;
    const name = tidyName(ask.name);
    if (Object.keys(ask).sort().join(",") !== "id,name,role" || typeof ask.id !== "string" || !boardIdPattern.test(ask.id) || name === null || !isBoardRole(ask.role)) return reply.code(400).send(boardAsk);
    const added = await parts.boards.add({ id: ask.id, name, role: ask.role }, now());
    if (added === "taken") return reply.code(409).send(boardTaken);
    if (added === "full") return reply.code(409).send(boardsFull);
    if (added === "not saved") return reply.code(500).send(boardNotSaved);
    return reply.code(201).send({ ...added, address });
  });

  app.post<{ Params: { id: string } }>("/boards/:id/token", { bodyLimit: 64 }, async (request, reply) => {
    if (parts === undefined) return reply.code(404).send(sensorsOff);
    const refused = refusedChange(request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    if (!boardIdPattern.test(request.params.id)) return reply.code(404).send(boardUnknown);
    const token = await parts.boards.reissue(request.params.id, now());
    if (token === "unknown") return reply.code(404).send(boardUnknown);
    if (token === "not saved") return reply.code(500).send(boardNotSaved);
    return { board: parts.boards.find(request.params.id), token, address };
  });

  app.delete<{ Params: { id: string } }>("/boards/:id", async (request, reply) => {
    if (parts === undefined) return reply.code(404).send(sensorsOff);
    const refused = refusedChange(request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    if (!boardIdPattern.test(request.params.id)) return reply.code(404).send(boardUnknown);
    const removed = await parts.boards.remove(request.params.id);
    if (removed === "unknown") return reply.code(404).send(boardUnknown);
    if (removed === "not saved") return reply.code(500).send(boardNotSaved);
    return { removed: request.params.id };
  });
};
