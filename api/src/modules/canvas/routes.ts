import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import type { Caller } from "../../caller.js";
import type { JarvisDesk } from "../wall/jarvis.js";
import { posterSecurity } from "../mediapage/routes.js";
import { readPageDetails } from "../wall/routes.js";
import { envelopeProblems, type Envelope } from "./checks.js";
import { answerSchema, envelopeSchemaFor, limits, partTypes, senders, type PartType, type Sender } from "./format.js";
import { cleanPictures, pictureNumbers, versionPattern, type Cleaned } from "./pictures.js";
import { answerProblem, mostPerMinute, type Answer, type Canvas, type Card } from "./store.js";
import { errorLines, type FormatError } from "./words.js";
import { answerPage, pageBodyBytes, takePage, type PagesWiring } from "./page-routes.js";
import { reportBodyBytes, reportPostSchema, reportsFromSenders, reportsOff, takeReport } from "./report.js";

export const canvasOff = { error: "Cards on the wall are switched off: set CANVAS to on in api/.env" };
export const sendersOnly = { error: "Cards come from Claude Code with the hub's token, or from Jarvis with his own; a login or the wall can't send one" };
export const jarvisNeedsToken = { error: "Jarvis needs his own token, JARVIS_API_TOKEN, to put things on the wall" };
export const jarvisReadsOwn = { error: "Jarvis needs his own token, JARVIS_API_TOKEN, to read his answers: with the hub's token he'd be reading Claude Code's" };
export const jarvisIsJarvis = { error: "That's Jarvis's token, so from must be jarvis" };
export const pagesOff = { error: "Pages aren't switched on on this hub: send kind card, a card built from parts" };
export const picturesOff = { error: "Pictures aren't switched on on this hub: leave out image parts and a step's image" };
export const privateInGuest = { error: "That card is private, so it isn't shown while the hub is in guest mode" };
export const tooMany = { error: `At most ${mostPerMinute} cards a minute from each sender: wait a minute and send it again` };
export const canvasPrivate = { error: "The card page is private (WALL_PRIVATE_PAGES), so nothing goes on the wall while the hub is in guest mode: send it to the phone only" };
export const phoneOnly = { error: "The cards on the phone are for the phone app; Jarvis reads his answers with GET /canvas/answers" };
export const answersFromScreens = { error: "Answers come from a tap on the wall or the phone, never from a token Claude holds" };
export const answerReaders = { error: "Answers are read by the card's sender, with the hub's token for Claude Code or Jarvis's own token" };
export const noSuchCard = { error: "That card isn't on the phone any more, or never was" };
export const notOnWall = { error: "That card isn't showing on the wall just now" };
export const afterWrong = { error: "after must be 0 or a whole number, the seq of the last answer read" };
export const wallCardsOff = { error: "Cards on the wall need WALL=on and WALL_PREACT=on in api/.env, as well as CANVAS" };
export const canvasWallReads: ReadonlySet<string> = new Set(["GET /wall/canvas", "POST /canvas/answer"]);
export const picturesSwitchedOff = { error: "Pictures on cards are switched off: set CANVAS_PICTURES to on in api/.env" };
export const jarvisNoPictures = { error: "Jarvis doesn't send pictures: leave out image parts and a step's image" };
export const noSuchPicture = { error: "That picture isn't on a card that's showing just now" };
export const canvasPictureRead = "GET /wall/canvas/picture/:card/:n";
export const pictureHeaders = { ...posterSecurity, "cache-control": "no-store" };

export const cardParts: readonly PartType[] = partTypes.filter((type) => type !== "image");
export const cardSchema = envelopeSchemaFor({ kinds: ["card"], parts: cardParts });
export const pictureCardSchema = envelopeSchemaFor({ kinds: ["card"], parts: partTypes });
export const cardOrPageSchema = envelopeSchemaFor({ kinds: ["card", "page"], parts: cardParts });
export const pictureOrPageSchema = envelopeSchemaFor({ kinds: ["card", "page"], parts: partTypes });
export const pageOnlySchema = envelopeSchemaFor({ kinds: ["page"] });
export const answerBodySchema = { ...answerSchema, required: ["from", ...(answerSchema.required as string[])], properties: { from: { enum: [...senders] }, ...(answerSchema.properties as Record<string, unknown>) } };

const cardBodyLimit = 256 * 1024;
const answerBodyLimit = 2 * 1024;
const quiet = { logLevel: "warn" as const };

export type CanvasOptions = { canvas?: Canvas; pictures?: boolean; pages?: PagesWiring; wallOn: boolean; guest: () => boolean; pageHidden: () => boolean; desk: JarvisDesk; takenOver?: (at: number) => void; now?: () => number };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function senderOf(caller: Caller): Sender | null {
  return caller === "hub" ? "claude-code" : caller === "jarvis" ? "jarvis" : null;
}

function hasPicture(body: unknown): boolean {
  if (!isObject(body) || !isObject(body.body)) return false;
  const parts = [...(Array.isArray(body.body.parts) ? body.body.parts : []), ...(Array.isArray(body.body.beside) ? body.body.beside : [])];
  return parts.some((part) => isObject(part) && (part.type === "image" || (part.type === "steps" && Array.isArray(part.steps) && part.steps.some((step) => isObject(step) && "image" in step))));
}

function formatErrors(request: FastifyRequest): FormatError[] | undefined {
  const failed = request.validationError as (Error & { validation?: FormatError[] }) | undefined;
  return failed?.validation;
}

export const canvasRoutes: FastifyPluginAsync<CanvasOptions> = async (app, options) => {
  const now = options.now ?? (() => Date.now());
  const pictures = options.pictures === true;

  const pages = options.pages;
  const postSchema = pages === undefined ? (pictures ? pictureCardSchema : cardSchema) : pictures ? pictureOrPageSchema : cardOrPageSchema;
  app.post("/", { bodyLimit: pictures ? limits.bodyBytes : pages !== undefined ? pageBodyBytes : cardBodyLimit, attachValidation: true, schema: { body: postSchema } }, async (request, reply) => {
    const canvas = options.canvas;
    if (canvas === undefined) return reply.code(404).send(canvasOff);
    const sender = senderOf(request.caller);
    if (sender === null) return reply.code(403).send(sendersOnly);
    const body = request.body;
    const refuse = (code: number, error: { error: string }, why: string) => {
      app.log.info({ canvas: { refused: why, from: sender } }, "a card wasn't put up");
      return reply.code(code).send(error);
    };
    if (isObject(body) && body.from === "jarvis" && sender === "claude-code") return refuse(403, jarvisNeedsToken, "jarvis without his token");
    if (isObject(body) && body.from === "claude-code" && sender === "jarvis") return refuse(403, jarvisIsJarvis, "from isn't the caller");
    if (isObject(body) && body.kind === "page") return pages === undefined ? refuse(400, pagesOff, "page") : takePage({ request, reply, sender, log: app.log, canvas, pages, desk: options.desk, guest: options.guest, takenOver: options.takenOver, now });
    if (hasPicture(body) && !pictures) return refuse(400, picturesOff, "picture");
    if (hasPicture(body) && sender === "jarvis") return refuse(400, jarvisNoPictures, "picture from jarvis");
    if (request.validationError !== undefined) {
      app.log.info({ canvas: { refused: "format", from: sender, lines: errorLines(formatErrors(request)).length } }, "a card wasn't put up");
      return reply.code(400).send({ error: "That card doesn't fit the format", problems: errorLines(formatErrors(request)) });
    }
    const card = body as Card;
    const at = now();
    const problems = envelopeProblems(card as Envelope, at);
    if (problems.length > 0) {
      app.log.info({ canvas: { refused: "checks", from: sender, lines: problems.length } }, "a card wasn't put up");
      return reply.code(400).send({ error: "That card doesn't fit the format", problems });
    }
    const cleaned: Cleaned = pictures ? cleanPictures(card.body) : { pictures: [], problems: [], stripped: 0 };
    if (cleaned.problems.length > 0) {
      app.log.info({ canvas: { refused: "picture not clean", from: sender, lines: cleaned.problems.length } }, "a card wasn't put up");
      return reply.code(400).send({ error: "That card doesn't fit the format", problems: cleaned.problems });
    }
    if (card.private && options.guest()) return refuse(403, privateInGuest, "private in guest mode");
    const toWall = card.showOn.includes("wall");
    if (toWall && !options.wallOn) return refuse(400, wallCardsOff, "wall switched off");
    if (toWall && options.pageHidden()) return refuse(403, canvasPrivate, "card page private in guest mode");
    if (!canvas.turn(sender, at)) return refuse(429, tooMany, "too many");
    const was = canvas.showing(at);
    const put = canvas.put(card, at, cleaned.pictures);
    if (toWall) {
      canvas.show(sender, card.id, at);
      options.takenOver?.(at);
      options.desk.openPage("canvas", "jarvis", at, card.seconds * 1000);
    } else if (was !== null && was.from === sender && was.id === card.id) {
      canvas.hide();
      const open = options.desk.view(at).page;
      if (open !== null && open.id === "canvas") options.desk.closePage(at);
    }
    const types = [...card.body.parts, ...(card.body.beside ?? [])].map((part) => part.type);
    const kept = cleaned.pictures.map((one) => ({ type: one.mime === "image/png" ? "png" : "jpeg", bytes: one.bytes.length, width: one.width, height: one.height }));
    app.log.info({ canvas: { from: sender, id: card.id, parts: types, wall: toWall, phone: card.showOn.includes("phone"), replaced: put.replaced, dropped: put.dropped, ...(kept.length === 0 ? {} : { pictures: kept, stripped: cleaned.stripped }) } }, "a card was put up");
    return { shown: { wall: toWall, phone: card.showOn.includes("phone") }, id: card.id, seconds: card.seconds };
  });

  app.post("/replace", { bodyLimit: pageBodyBytes, attachValidation: true, schema: { body: pageOnlySchema } }, async (request, reply) => {
    const canvas = options.canvas;
    if (canvas === undefined) return reply.code(404).send(canvasOff);
    if (pages === undefined) return reply.code(400).send(pagesOff);
    const sender = senderOf(request.caller);
    if (sender === null) return reply.code(403).send(sendersOnly);
    return takePage({ request, reply, sender, log: app.log, canvas, pages, desk: options.desk, guest: options.guest, takenOver: options.takenOver, now, replacing: true });
  });

  const pinged = new Map<string, number>();
  app.post("/report", { bodyLimit: reportBodyBytes, attachValidation: true, schema: { body: reportPostSchema } }, async (request, reply) => {
    const canvas = options.canvas;
    if (canvas === undefined) return reply.code(404).send(canvasOff);
    if (pages === undefined) return reply.code(404).send(reportsOff);
    const sender = senderOf(request.caller);
    if (sender === null) return reply.code(403).send(reportsFromSenders);
    return takeReport({ request, reply, sender, log: app.log, canvas, wiring: { store: pages.store, pinged, ...(pages.reportsLocked === undefined ? {} : { locked: pages.reportsLocked }), ...(pages.reportPing === undefined ? {} : { ping: pages.reportPing }) }, guest: options.guest, now });
  });

  app.get("/", quiet, async (request, reply) => {
    const canvas = options.canvas;
    if (canvas === undefined) return reply.code(404).send(canvasOff);
    if (request.caller !== "hub" && request.caller !== "login") return reply.code(403).send(phoneOnly);
    return reply.header("cache-control", "no-store").send({ cards: canvas.phoneCards(now(), options.guest()) });
  });

  app.post("/answer", { ...quiet, bodyLimit: answerBodyLimit, attachValidation: true, schema: { body: answerBodySchema } }, async (request, reply) => {
    const canvas = options.canvas;
    if (canvas === undefined) return reply.code(404).send(canvasOff);
    const on = request.caller === "wall" ? "wall" : request.caller === "login" ? "phone" : null;
    if (on === null) return reply.code(403).send(answersFromScreens);
    if (request.validationError !== undefined) return reply.code(400).send({ error: "That answer doesn't fit the format", problems: errorLines(formatErrors(request)) });
    const body = request.body as { from: Sender; id: string; answer: Record<string, unknown> };
    const at = now();
    if (pages !== undefined && body.answer.type === "page") return answerPage({ reply, on, from: body.from, id: body.id, answer: body.answer, canvas, pages, desk: options.desk, guest: options.guest, at, log: app.log });
    const guest = options.guest();
    const found = canvas.find(body.from, body.id, at);
    const showing = canvas.showing(at);
    const open = options.desk.view(at).page;
    const onWallNow = found !== null && showing !== null && showing.from === body.from && showing.id === body.id && open !== null && open.id === "canvas" && canvas.wallCard(at, guest) !== null && !options.pageHidden();
    if (on === "wall" && !onWallNow) return reply.code(409).send(notOnWall);
    if (found === null || (on === "phone" && !found.card.showOn.includes("phone"))) return reply.code(404).send(noSuchCard);
    if (found.card.private && guest) return reply.code(403).send(privateInGuest);
    const checked = answerProblem(found.card, body.answer);
    if ("refused" in checked) return reply.code(400).send({ error: checked.refused });
    const kept = canvas.answer(body.from, body.id, on, checked.answer as Answer, at);
    app.log.info({ canvas: { answer: kept.answer.type, from: body.from, id: body.id, on, seq: kept.seq } }, "a card was answered");
    return { seq: kept.seq, answer: kept.answer };
  });

  app.get<{ Params: { from: string; card: string; n: string }; Querystring: { v?: unknown } }>("/picture/:from/:card/:n", quiet, async (request, reply) => {
    const canvas = options.canvas;
    if (canvas === undefined) return reply.code(404).send(canvasOff);
    if (!pictures) return reply.code(404).send(picturesSwitchedOff);
    if (request.caller !== "hub" && request.caller !== "login") return reply.code(403).send(phoneOnly);
    const { from, card, n } = request.params;
    const v = request.query.v;
    if (!(senders as readonly string[]).includes(from) || !/^[a-z0-9-]{1,40}$/.test(card) || !pictureNumbers.test(n) || typeof v !== "string" || !versionPattern.test(v)) return reply.code(404).send(noSuchPicture);
    const at = now();
    const listed = canvas.phoneCards(at, options.guest()).some((one) => one.from === from && one.id === card);
    const found = listed ? canvas.picture(from as Sender, card, Number(n), at) : null;
    if (found === null || String(found.version) !== v) return reply.code(404).send(noSuchPicture);
    return reply.headers(pictureHeaders).type(found.picture.mime).send(found.picture.bytes);
  });

  app.get<{ Querystring: { after?: string } }>("/answers", quiet, async (request, reply) => {
    const canvas = options.canvas;
    if (canvas === undefined) return reply.code(404).send(canvasOff);
    const sender = senderOf(request.caller);
    if (sender === null) return reply.code(403).send(answerReaders);
    const asked = (request.query as Record<string, unknown>).from;
    if (asked !== undefined && asked !== sender) return reply.code(403).send(asked === "jarvis" ? jarvisReadsOwn : answerReaders);
    const after = request.query.after ?? "0";
    if (typeof after !== "string" || !/^\d{1,15}$/.test(after)) return reply.code(400).send(afterWrong);
    return reply.header("cache-control", "no-store").send(canvas.answers(sender, Number(after)));
  });
};

export const canvasWallRoutes: FastifyPluginAsync<CanvasOptions & { hidden: (id: string) => boolean }> = async (app, options) => {
  const now = options.now ?? (() => Date.now());

  app.get("/", quiet, async (request, reply) => {
    const canvas = options.canvas;
    if (canvas === undefined) return reply.code(404).send(canvasOff);
    if (!options.wallOn) return reply.code(404).send(wallCardsOff);
    const answer = await readPageDetails("canvas", { caller: request.caller, hidden: options.hidden, desk: options.desk, now, pageDetails: { canvas: async () => canvas.wallCard(now(), options.guest()) }, warn: (facts, line) => app.log.warn(facts, line) });
    if (answer.code === 200) reply.header("cache-control", "no-store");
    return reply.code(answer.code).send(answer.body);
  });

  app.get<{ Params: { card: string; n: string }; Querystring: { v?: unknown } }>("/picture/:card/:n", quiet, async (request, reply) => {
    const canvas = options.canvas;
    if (canvas === undefined) return reply.code(404).send(canvasOff);
    if (options.pictures !== true) return reply.code(404).send(picturesSwitchedOff);
    if (!options.wallOn) return reply.code(404).send(wallCardsOff);
    const { card, n } = request.params;
    const v = request.query.v;
    if (!/^[a-z0-9-]{1,40}$/.test(card) || !pictureNumbers.test(n) || typeof v !== "string" || !versionPattern.test(v)) return reply.code(404).send(noSuchPicture);
    const at = now();
    const showing = canvas.showing(at);
    const open = options.desk.view(at).page;
    const shown = canvas.wallCard(at, options.guest());
    if (showing === null || shown === null || open === null || open.id !== "canvas" || shown.from !== showing.from || shown.id !== card || options.hidden("canvas")) return reply.code(404).send(noSuchPicture);
    const found = canvas.picture(shown.from, card, Number(n), at);
    if (found === null || String(found.version) !== v) return reply.code(404).send(noSuchPicture);
    return reply.headers(pictureHeaders).type(found.picture.mime).send(found.picture.bytes);
  });
};
