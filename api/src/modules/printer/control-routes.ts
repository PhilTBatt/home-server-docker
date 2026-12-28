import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { takesUploads, uploadRoute, uploadType } from "../workshop/upload.js";
import { light, pause, resume, speed, speedNames, stop, type Command } from "./commands.js";
import type { PrinterLink, Sent } from "./link.js";
import { filesDamaged, idPattern, mostBytes, mostFileBytes, mostFiles, type PrintFile, type PrintFiles } from "./prints.js";
import { phoneTap, printerCallers, printerFromPhone, printerGuest, printerLocked, printerOff } from "./routes.js";
import type { Starter } from "./start.js";
import { printerCard, type Facts } from "./view.js";
import type { PrintTiming } from "./print-timing.js";
import type { Quiet } from "./quiet.js";
import type { PrintState } from "./state.js";

export const controlBodyLimit = 1024;
export const lightShape = { error: "Send { on: true } or { on: false }" };
export const speedShape = { error: `Send { speed }: one of ${speedNames.join(", ")}` };
export const nothingPrinting = { error: "Nothing is printing" };
export const nothingRefused = { error: "The printer hasn't refused anything, so there's nothing to try again" };
export const notPaused = { error: "The print isn't paused" };
export const alreadyPaused = { error: "The print is already paused" };
export const noSuchFile = { error: "The hub doesn't have that file" };
export const noSuchPicture = { error: "That plate has no picture" };
export const startShape = { error: "Send { file, plate }: a file's id from GET /printer/files and one of its plates" };
export const yesShape = { error: "Send { challenge }, from POST /printer/start/ask" };
export const forPhoneOrJarvis = { error: "That's for the phone's own login from the hub's own page, the hub's token or Jarvis's" };
export const sentCodes: Record<string, number> = { off: 404, shut: 423, offline: 503, refused: 409, "may be refused": 409, failed: 409, unanswered: 504, busy: 429, "nothing to send": 409 };
export const atRest: readonly PrintState[] = ["idle", "finished", "failed"];
export const fileNameHeader = "x-file-name";
export const minutesShape = { error: "Give minutes: a whole number from 1 to 100000, the plate's time from the slicer" };
export const quietShape = { error: "Send { on: true } or { on: false }" };
export const timingUnknown = { error: "The hub can't work out when that would finish" };
export const quietNotKept = { error: "The hub couldn't keep that" };

export type PrinterControl = { link: PrinterLink | null; files: PrintFiles; starter: Starter | null; facts(): Facts; quiet?: Quiet | null; timing?(minutes: number): PrintTiming | null };
export type ControlOptions = { on: boolean; control?: PrinterControl; guest: () => boolean; locked: () => boolean; origins: readonly string[]; who: (request: FastifyRequest) => Promise<string>; now?: () => number };

type Who = "phone" | "voice" | "reader";

function fieldsOf(body: unknown, allowed: readonly string[]): Record<string, unknown> | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  return Object.keys(body).every((key) => allowed.includes(key)) ? (body as Record<string, unknown>) : null;
}

export function shownFile(file: PrintFile): Omit<PrintFile, "sendAs"> {
  return { id: file.id, title: file.title, at: file.at, bytes: file.bytes, plates: file.plates };
}

export const printerControlRoutes: FastifyPluginAsync<ControlOptions> = async (app, options) => {
  const now = options.now ?? (() => Date.now());
  const control = options.control;

  const hiddenNow = () => options.locked() || options.guest();

  function refused(request: FastifyRequest, reply: FastifyReply, who: Who, changes = true, always = false): boolean {
    if (!options.on || control === undefined) {
      void reply.code(404).send(printerOff);
      return true;
    }
    const caller = request.caller;
    if (who === "reader" && caller !== "login" && caller !== "hub" && caller !== "jarvis") {
      void reply.code(403).send(printerCallers);
      return true;
    }
    if (who === "phone" && !phoneTap(request, options.origins)) {
      void reply.code(403).send(printerFromPhone);
      return true;
    }
    if (who === "voice" && !(phoneTap(request, options.origins) || caller === "hub" || caller === "jarvis")) {
      void reply.code(403).send(forPhoneOrJarvis);
      return true;
    }
    if (always && phoneTap(request, options.origins)) return false;
    if (options.locked()) {
      void reply.code(423).send(printerLocked);
      return true;
    }
    if (changes && options.guest()) {
      void reply.code(409).send(printerGuest);
      return true;
    }
    return false;
  }

  async function answer(reply: FastifyReply, link: PrinterLink | null, command: Command, from?: "phone") {
    if (link === null) return reply.code(503).send({ error: "The hub isn't connected to the printer" });
    const sent: Sent = await link.send(command, from);
    if (!sent.ok) return reply.code(sentCodes[sent.why] ?? 503).send({ error: sent.line, why: sent.why });
    return { sent: true, sure: sent.sure, card: control === undefined || hiddenNow() ? null : printerCard(control.facts(), now(), false) };
  }

  const stateNow = () => (control?.link?.knowsState() === true ? (control.link.view().printer?.state ?? null) : null);
  const byHand = (request: FastifyRequest) => (phoneTap(request, options.origins) ? "phone" : undefined);

  app.post("/light", { bodyLimit: controlBodyLimit }, async (request, reply) => {
    if (refused(request, reply, "voice")) return reply;
    const body = fieldsOf(request.body, ["on"]);
    if (body === null || typeof body.on !== "boolean") return reply.code(400).send(lightShape);
    return answer(reply, control?.link ?? null, light(body.on));
  });

  app.post("/again", { bodyLimit: controlBodyLimit }, async (request, reply) => {
    if (refused(request, reply, "phone") || control === undefined) return reply;
    if (control.link === null || !control.link.tryAgain()) return reply.code(409).send(nothingRefused);
    return { card: printerCard(control.facts(), now(), false) };
  });

  app.post("/pause", { bodyLimit: controlBodyLimit }, async (request, reply) => {
    if (refused(request, reply, "voice", true, true)) return reply;
    const state = stateNow();
    if (state === "paused") return reply.code(409).send(alreadyPaused);
    if (state !== null && atRest.includes(state)) return reply.code(409).send(nothingPrinting);
    return answer(reply, control?.link ?? null, pause(), byHand(request));
  });

  app.post("/stop", { bodyLimit: controlBodyLimit }, async (request, reply) => {
    if (refused(request, reply, "voice", true, true)) return reply;
    const state = stateNow();
    if (state !== null && atRest.includes(state)) return reply.code(409).send(nothingPrinting);
    return answer(reply, control?.link ?? null, stop(), byHand(request));
  });

  app.post("/resume", { bodyLimit: controlBodyLimit }, async (request, reply) => {
    if (refused(request, reply, "phone")) return reply;
    const state = stateNow();
    if (state !== null && state !== "paused") return reply.code(409).send(notPaused);
    return answer(reply, control?.link ?? null, resume());
  });

  app.post("/speed", { bodyLimit: controlBodyLimit }, async (request, reply) => {
    if (refused(request, reply, "phone")) return reply;
    const body = fieldsOf(request.body, ["speed"]);
    const built = body === null ? null : speed(body.speed);
    if (built === null || !built.ok) return reply.code(400).send(speedShape);
    const state = stateNow();
    if (state !== null && state !== "printing" && state !== "preparing" && state !== "paused") return reply.code(409).send(nothingPrinting);
    control?.quiet?.byHand();
    return answer(reply, control?.link ?? null, built.command);
  });

  app.get<{ Querystring: { minutes?: string } }>("/timing", async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (refused(request, reply, "reader") || control === undefined) return reply;
    const text = request.query.minutes ?? "";
    if (!/^[1-9]\d{0,5}$/.test(text) || Number(text) > 100_000) return reply.code(400).send(minutesShape);
    const timing = control.timing?.(Number(text)) ?? null;
    return timing === null ? reply.code(503).send(timingUnknown) : timing;
  });

  app.post("/quiet", { bodyLimit: controlBodyLimit }, async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (refused(request, reply, "phone") || control === undefined) return reply;
    const body = fieldsOf(request.body, ["on"]);
    if (body === null || typeof body.on !== "boolean") return reply.code(400).send(quietShape);
    const quiet = control.quiet ?? null;
    if (quiet === null) return reply.code(503).send({ error: "The hub isn't connected to the printer" });
    if (!(await quiet.set(body.on))) return reply.code(500).send(quietNotKept);
    return { quiet: quiet.view() };
  });

  app.get("/files", async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (refused(request, reply, "reader", false) || control === undefined) return reply;
    const most = { files: mostFiles, fileBytes: mostFileBytes, bytes: mostBytes };
    if (options.guest()) return { most, files: [], guest: true };
    const files = (await control.files.list()).map(shownFile);
    return (await control.files.damaged()) ? { most, files: [], damaged: true } : { most, files };
  });

  app.get<{ Params: { id: string; plate: string } }>("/files/:id/plates/:plate", async (request, reply) => {
    if (refused(request, reply, "reader") || control === undefined) return reply;
    const plate = /^\d{1,2}$/.test(request.params.plate) ? Number(request.params.plate) : 0;
    const picture = idPattern.test(request.params.id) ? await control.files.picture(request.params.id, plate).catch(() => null) : null;
    if (picture === null) return reply.code(404).send(noSuchPicture);
    return reply.header("content-type", "image/png").header("cache-control", "private, max-age=86400, immutable").header("x-content-type-options", "nosniff").header("content-security-policy", "default-src 'none'; sandbox").send(picture);
  });

  app.delete<{ Params: { id: string } }>("/files/:id", async (request, reply) => {
    if (refused(request, reply, "phone") || control === undefined) return reply;
    if (control.starter?.sending() === true) return reply.code(409).send({ error: "A print is being sent to the printer: wait until that's done" });
    if (await control.files.damaged()) return reply.code(409).send({ error: filesDamaged });
    return (await control.files.remove(request.params.id)) ? { removed: true } : reply.code(404).send(noSuchFile);
  });

  if (control !== undefined) {
    uploadRoute(app, {
      url: "/files",
      store: control.files.store,
      mostBytes: mostFileBytes,
      name: () => control.files.newName(),
      keep: () => control.files.keep(),
      async refused(request, reply) {
        if (refused(request, reply, "phone")) return true;
        if (!(await control.files.damaged())) return false;
        void reply.code(409).header("connection", "close").send({ error: filesDamaged });
        return true;
      },
      async done(request, reply, file) {
        const said = request.headers[fileNameHeader];
        let title: string | null = null;
        try {
          title = typeof said === "string" && said.length <= 600 ? decodeURIComponent(said) : null;
        } catch {
          title = null;
        }
        const taken = await control.files.taken(file, title, true);
        if (!taken.ok) return reply.code(422).send({ error: taken.line });
        app.log.info({ printer: { event: "file kept", bytes: taken.file.bytes, plates: taken.file.plates.length } }, "a sliced file was sent to the hub");
        return reply.code(201).send({ file: shownFile(taken.file) });
      },
    });
  } else {
    if (!app.hasContentTypeParser(uploadType)) takesUploads(app);
    app.post("/files", async (_request, reply) => reply.code(404).header("connection", "close").send(printerOff));
  }

  app.post("/start/ask", { bodyLimit: controlBodyLimit }, async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (refused(request, reply, "phone") || control === undefined) return reply;
    if (control.starter === null) return reply.code(503).send({ error: "The hub isn't connected to the printer" });
    const body = fieldsOf(request.body, ["file", "plate"]);
    if (body === null) return reply.code(400).send(startShape);
    const asked = await control.starter.ask(await options.who(request), body.file, body.plate);
    if (!asked.ok) return reply.code(asked.code).send({ error: asked.line });
    const { ok: _ok, ...rest } = asked;
    return rest;
  });

  app.post("/start", { bodyLimit: controlBodyLimit }, async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (refused(request, reply, "phone") || control === undefined) return reply;
    if (control.starter === null) return reply.code(503).send({ error: "The hub isn't connected to the printer" });
    const body = fieldsOf(request.body, ["challenge"]);
    if (body === null || typeof body.challenge !== "string") return reply.code(400).send(yesShape);
    const started = await control.starter.start(await options.who(request), body.challenge);
    if (!started.ok) return reply.code(started.code).send({ error: started.line });
    app.log.warn({ printer: { event: "print started", plate: started.plate } }, "a print was started from the phone");
    return { started: true, file: started.file, plate: started.plate };
  });
};
