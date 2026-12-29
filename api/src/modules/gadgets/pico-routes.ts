import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { tidyName } from "../sensors/boards.js";
import { mostPostBytes, readPost } from "../sensors/reader.js";
import { boardFast, boardRefused, boardShape, boardUnknown, sensorsOff } from "../sensors/routes.js";
import type { SensorParts } from "../sensors/setup.js";
import { gadgetIdPattern, mostGadgets, type Gadget, type GadgetAdded, type Gadgets } from "./gadgets.js";
import { deviceFiles } from "./device-files.js";
import type { Face } from "./face.js";
import type { Lamp } from "./lamp.js";
import { againAlready, againNoKind, againShape, kindFor, oldBoards, setUpTheOldWay } from "./old-boards.js";
import { createPython, isChip, PythonFailed } from "./micropython.js";
import { gadgetOptions } from "./options.js";
import { gadgetParts, hubName, isPicoKind, kindNames, kindParts, kindRoles, kindSays, manifestOf, picoKinds, pinShared, programTexts, readingParts, readParts, readRoot, type PicoKind, type SavedParts } from "./pico.js";
import { hubMs } from "./presses.js";
import { readSetupAsk, secretsText, setupName, setupText } from "./pico-setup.js";
import { followPart, type FollowOf, type ScreenOf } from "./screen.js";
import { readHeard, setupMs, tapMs, type Updates, type UpdateView } from "./update.js";
import { gadgetNotSaved, gadgetOf, gadgetOnly, gadgetsCallers, gadgetsFull, gadgetsGuest, gadgetsLocked, gadgetUnknown, refusedTap, type GadgetsOptions } from "./routes.js";

export const picoOff = { error: "Pico gadgets are switched off: set PICO_GADGETS to on in api/.env" };
export const oldPhonesOff = { error: "Old phones and tablets are switched off: set OLD_PHONES to on in api/.env" };
export const picoShape = { error: `Send exactly { kind, name, parts }: kind one of ${picoKinds.join(", ")}, name 1 to 40 characters, parts a list of what's fitted from GET /gadgets/pico; or exactly { board } to add an old sensor board again` };
export const partsShape = { error: "Send exactly { parts }: a list of what's fitted, each once, from the parts GET /gadgets/pico gives for that kind, with one that sends readings at most" };
export const notPico = { error: "That gadget isn't a Pico gadget, so it has no parts, files or set-up" };
export const joinsByCode = { error: "An old phone or tablet has no set-up file: get it a code from the Gadgets page and type that on it" };
export const setupShape = { error: "Send exactly { wifiName, wifiPassword, address }: the Wi-Fi's name (1 to 32 characters) and password (up to 63), and the server's address on the home network. For a second Wi-Fi add otherWifiName and otherWifiPassword, both together. A handheld takes { address } and nothing else" };
export const noRoot = { error: "The hub's root certificate isn't in the API's data folder yet, so a gadget couldn't check it's talking to the hub: copy it there once, as the README's gadget steps say" };
export const noSensors = { error: "That gadget has no sensors fitted: add them to its parts on the phone first" };
export const fileUnknown = { error: "That isn't one of this gadget's files" };
export const chipUnknown = { error: "MicroPython is kept for rp2040 and rp2350 only" };
export const noUpdate = { error: "There's no update waiting for that gadget: it runs this version already, or it hasn't been heard from since the hub started, so switch it on and wait a minute" };

export type PicoOptions = Pick<GadgetsOptions, "gadgets" | "origins" | "guest" | "locked"> & { on: boolean; oldPhones: boolean; saved: SavedParts; updates: Updates; code?: (gadget: Gadget, name: string) => { text: string; sha256: string } | null; server: string; sensors?: SensorParts; lights?: boolean; root?: () => Promise<string | null>; now?: () => Date; python?: ReturnType<typeof createPython> };

export function picoMine(on: boolean, saved: SavedParts, screen: () => ScreenOf | undefined = () => undefined, lamp: () => Lamp | undefined = () => undefined, face: () => Face | undefined = () => undefined, follow: () => ((gadget: Gadget) => ReturnType<FollowOf>) | undefined = () => undefined) {
  return (gadget: Gadget, query?: Readonly<Record<string, unknown>>): object | Promise<object> => {
    if (!on || !isPicoKind(gadget.kind)) return {};
    const parts = saved.of(gadget);
    const asked = typeof query?.light === "string" && parts.includes("light") ? lamp()?.asked(query.light) : undefined;
    const shown = query?.face === "1" && parts.includes("face") ? face()?.asked() : undefined;
    const mine = { parts, version: manifestOf(parts).version, ...(asked == null ? {} : { light: asked }), ...(shown === undefined ? {} : { face: shown }) };
    const followed = query?.follow === "1" && parts.includes(followPart) ? follow()?.(gadget) : undefined;
    if (followed !== undefined) return followed.then((view) => ({ ...mine, follow: view }));
    const more = query?.have === undefined || !parts.includes("screen") ? undefined : screen()?.(gadget, query.have);
    return more === undefined ? mine : more.then((found) => ({ ...mine, ...found }));
  };
}

export function picoShown(on: boolean, saved: SavedParts, updates: Updates, now: () => Date, running: (id: string) => number | null = () => null) {
  return (gadget: Gadget): { parts?: readonly string[]; version?: string; update?: UpdateView } => {
    if (!on || !isPicoKind(gadget.kind)) return {};
    const parts = saved.of(gadget);
    const version = manifestOf(parts).version;
    const update = updates.view(gadget.id, version, now().getTime());
    const ran = running(gadget.id);
    const later = update.heardAt !== null && ran !== null && ran > Date.parse(update.heardAt);
    return { parts, ...(deviceFiles[gadget.kind] === undefined && gadget.kind !== "oldphone" ? { version } : {}), update: later ? { ...update, heardAt: new Date(ran).toISOString() } : update };
  };
}

export const picoRoutes: FastifyPluginAsync<PicoOptions> = async (app, options) => {
  const { gadgets, saved, updates } = options;
  const now = options.now ?? (() => new Date());
  const root = options.root ?? (() => readRoot());
  const python = options.python ?? createPython();
  const pico = (id: string) => {
    const gadget = gadgetIdPattern.test(id) ? gadgets.find(id) : null;
    return gadget === null ? null : gadget;
  };
  const own = (caller: Parameters<typeof gadgetOf>[1], authorization: string | undefined) => {
    const gadget = gadgetOf(gadgets, caller, authorization);
    return gadget !== null && isPicoKind(gadget.kind) ? gadget : null;
  };

  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  app.get("/pico", async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    if (request.caller !== "login" && request.caller !== "hub" && request.caller !== "jarvis") return reply.code(403).send(gadgetsCallers);
    if (options.locked()) return reply.code(423).send(gadgetsLocked);
    const buttons = (id: PicoKind) => gadgetParts.some((part) => part.presses === true && part.kinds.includes(id));
    return { kinds: picoKinds.map((id) => ({ id, name: kindNames[id], says: kindSays[id], parts: kindParts[id], buttons: buttons(id) })), parts: gadgetParts.map((part) => ({ id: part.id, name: part.name, kinds: part.kinds, reads: part.reads === true })), options: gadgetOptions, rootThere: (await root()) !== null, sensors: options.sensors !== undefined, lights: options.lights === true, boards: options.guest() ? [] : oldBoards(options.sensors, gadgets) };
  });

  app.get<{ Params: { chip: string } }>("/pico/python/:chip", async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    if (request.caller !== "login") return reply.code(403).send(gadgetsCallers);
    if (options.locked()) return reply.code(423).send(gadgetsLocked);
    if (options.guest()) return reply.code(409).send(gadgetsGuest);
    if (!isChip(request.params.chip)) return reply.code(404).send(chipUnknown);
    try {
      const file = await python.file(request.params.chip);
      return reply.type("application/octet-stream").send(file);
    } catch (error) {
      if (!(error instanceof PythonFailed)) throw error;
      return reply.code(502).send({ error: error.message });
    }
  });

  const joined = async (added: GadgetAdded, parts: readonly string[], line: string, reply: FastifyReply) => {
    if (added === "full") return reply.code(409).send(gadgetsFull);
    if (added === "not saved") return reply.code(500).send(gadgetNotSaved);
    if (!(await saved.set(added.gadget.id, parts))) {
      await gadgets.remove(added.gadget.id);
      return reply.code(500).send(gadgetNotSaved);
    }
    app.log.info({ gadgets: { event: "pico added", kind: added.gadget.kind } }, line);
    return reply.code(201).send({ gadget: { ...added.gadget, parts, version: manifestOf(parts).version }, most: mostGadgets });
  };

  const again = async (ask: Record<string, unknown>, reply: FastifyReply) => {
    if (Object.keys(ask).join(",") !== "board" || typeof ask.board !== "string" || !gadgetIdPattern.test(ask.board)) return reply.code(400).send(againShape);
    if (options.sensors === undefined) return reply.code(404).send(sensorsOff);
    const board = options.sensors.boards.find(ask.board);
    if (board === null) return reply.code(404).send(boardUnknown);
    const kind = kindFor(board.role);
    if (kind === null) return reply.code(409).send(againNoKind);
    const added = await gadgets.addAs(board.id, { name: board.name, kind }, now());
    if (added === "taken") return reply.code(409).send(againAlready);
    return joined(added, kindParts[kind], "a sensor board set up the old way was added again as a gadget from the phone, and waits to be set up", reply);
  };

  app.post("/pico", { bodyLimit: 1024 }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    const refused = refusedTap(options, request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    const body = request.body;
    if (typeof body !== "object" || body === null || Array.isArray(body)) return reply.code(400).send(picoShape);
    const ask = body as Record<string, unknown>;
    if ("board" in ask) return again(ask, reply);
    const name = tidyName(ask.name);
    const parts = isPicoKind(ask.kind) ? readParts(ask.parts, ask.kind) : null;
    if (Object.keys(ask).sort().join(",") !== "kind,name,parts" || !isPicoKind(ask.kind) || name === null || parts === null) return reply.code(400).send(pinShared(ask.parts) ?? picoShape);
    if (ask.kind === "oldphone" && !options.oldPhones) return reply.code(404).send(oldPhonesOff);
    const added = await gadgets.add({ name, kind: ask.kind }, now(), (id) => options.sensors?.boards.find(id) != null);
    return joined(added, parts, "a Pico gadget was added from the phone, and waits to be set up", reply);
  });

  app.put<{ Params: { id: string } }>("/:id/parts", { bodyLimit: 1024 }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    const refused = refusedTap(options, request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    const gadget = pico(request.params.id);
    if (gadget === null) return reply.code(404).send(gadgetUnknown);
    if (!isPicoKind(gadget.kind)) return reply.code(409).send(notPico);
    const body = request.body as Record<string, unknown> | null;
    const parts = typeof body === "object" && body !== null && !Array.isArray(body) && Object.keys(body).join(",") === "parts" ? readParts(body.parts, gadget.kind) : null;
    if (parts === null) return reply.code(400).send(pinShared(body?.parts) ?? partsShape);
    if (!(await saved.set(gadget.id, parts))) return reply.code(500).send(gadgetNotSaved);
    const board = options.sensors?.boards.find(gadget.id) ?? null;
    if (board !== null && readingParts(parts).length === 0 && !setUpTheOldWay(board, gadget)) await options.sensors?.boards.remove(gadget.id);
    return { id: gadget.id, parts, version: manifestOf(parts).version };
  });

  app.get<{ Params: { id: string } }>("/:id/files", async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    if (request.caller !== "login") return reply.code(403).send(gadgetsCallers);
    if (options.locked()) return reply.code(423).send(gadgetsLocked);
    if (options.guest()) return reply.code(409).send(gadgetsGuest);
    const gadget = pico(request.params.id);
    if (gadget === null) return reply.code(404).send(gadgetUnknown);
    if (!isPicoKind(gadget.kind)) return reply.code(409).send(notPico);
    return manifestOf(saved.of(gadget));
  });

  app.post<{ Params: { id: string } }>("/:id/setup", { bodyLimit: 1024, logLevel: "warn" }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    const refused = refusedTap(options, request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    const gadget = pico(request.params.id);
    if (gadget === null) return reply.code(404).send(gadgetUnknown);
    if (!isPicoKind(gadget.kind)) return reply.code(409).send(notPico);
    if (gadget.kind === "oldphone") return reply.code(409).send(joinsByCode);
    const own = deviceFiles[gadget.kind];
    const ask = readSetupAsk(request.body, own?.onlyAddress);
    if (ask === null) return reply.code(400).send(setupShape);
    const pinned = await root();
    if (pinned === null) return reply.code(409).send(noRoot);
    const at = now();
    const token = await gadgets.reissue(gadget.id, at);
    if (token === "unknown") return reply.code(404).send(gadgetUnknown);
    if (token === "not saved") return reply.code(500).send(gadgetNotSaved);
    const parts = saved.of(gadget);
    const manifest = manifestOf(parts);
    updates.forget(gadget.id);
    updates.allow(gadget.id, at.getTime(), setupMs);
    if (own !== undefined) return { id: gadget.id, name: own.name, text: own.text(ask, { id: gadget.id, hub: hubName, server: options.server, token, root: pinned }), version: manifest.version };
    const secrets = secretsText(ask, { server: options.server, token, root: pinned, since: Math.floor(at.getTime() / 1000) });
    return { id: gadget.id, name: setupName, text: setupText(secrets, manifest, programTexts, { id: gadget.id, name: gadget.name, kind: gadget.kind, parts }), version: manifest.version };
  });

  app.post("/readings", { bodyLimit: mostPostBytes, logLevel: "warn" }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    const gadget = own(request.caller, request.headers.authorization);
    if (gadget === null) return reply.code(403).send(gadgetOnly);
    const sensors = options.sensors;
    if (sensors === undefined) return reply.code(404).send(sensorsOff);
    if (readingParts(saved.of(gadget)).length === 0) return reply.code(403).send(noSensors);
    const post = readPost(request.body);
    if (post === null) return reply.code(400).send(boardShape);
    if (post.board !== gadget.id) return reply.code(401).send(boardRefused);
    const board = sensors.boards.find(gadget.id);
    if (board === null) {
      const added = await sensors.boards.add({ id: gadget.id, name: gadget.name, role: isPicoKind(gadget.kind) ? kindRoles[gadget.kind] : "other" }, now());
      if (added === "full" || added === "not saved") return reply.code(409).send(gadgetNotSaved);
    }
    const taken = sensors.sensors.take(post, now());
    if (taken === "unknown") return reply.code(401).send(boardRefused);
    if (taken === "fast") return reply.code(429).send(boardFast);
    if (board !== null && setUpTheOldWay(board, gadget)) await sensors.boards.reissue(board.id, now());
    return reply.code(204).send();
  });

  app.get("/update", { logLevel: "warn" }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    const gadget = own(request.caller, request.headers.authorization);
    if (gadget === null) return reply.code(403).send(gadgetOnly);
    const manifest = manifestOf(saved.of(gadget));
    const told = readHeard(request.query);
    const go = told !== null && updates.heard(gadget.id, told, manifest.version, now().getTime()) && !options.locked();
    reply.header("hub-ms", hubMs());
    return { ...manifest, go };
  });

  app.post<{ Params: { id: string } }>("/:id/update", { bodyLimit: 64 }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    const refused = refusedTap(options, request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    const gadget = pico(request.params.id);
    if (gadget === null) return reply.code(404).send(gadgetUnknown);
    if (!isPicoKind(gadget.kind)) return reply.code(409).send(notPico);
    const version = manifestOf(saved.of(gadget)).version;
    if (!updates.ready(gadget.id, version)) return reply.code(409).send(noUpdate);
    updates.allow(gadget.id, now().getTime(), tapMs);
    app.log.info({ gadgets: { event: "update allowed", kind: gadget.kind } }, "the phone's tap let a gadget fetch its new program");
    return { id: gadget.id, version, allowed: tapMs / 1000 };
  });

  app.get<{ Params: { file: string } }>("/update/:file", { logLevel: "warn" }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    const gadget = own(request.caller, request.headers.authorization);
    if (gadget === null) return reply.code(403).send(gadgetOnly);
    const code = options.code?.(gadget, request.params.file);
    if (code != null) return reply.header("x-sha256", code.sha256).type("text/plain; charset=utf-8").send(code.text);
    const file = manifestOf(saved.of(gadget)).files.find((one) => one.name === request.params.file);
    const text = file === undefined ? undefined : programTexts[file.name];
    if (file === undefined || text === undefined) return reply.code(404).send(fileUnknown);
    return reply.header("x-sha256", file.sha256).type("text/plain; charset=utf-8").send(text);
  });
};
