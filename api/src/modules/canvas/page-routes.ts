import type { FastifyBaseLogger, FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import type { JarvisDesk } from "../wall/jarvis.js";
import type { Notification } from "../notify/notifier.js";
import { readPageDetails } from "../wall/routes.js";
import { refusals, sandboxHeaders, wrapPage } from "./box.js";
import { envelopeProblems, type Envelope } from "./checks.js";
import { pageStates, tidyEveryMs, type ClaudePages, type Page, type PageState, type Stored } from "./claude-pages.js";
import { idPattern, limits, linePattern, pageMessages, senders, type Sender } from "./format.js";
import { pageGuard } from "./guard.js";
import { mostPerMinute, type Answer, type Canvas } from "./store.js";
import { errorLines, type FormatError } from "./words.js";
import { folderIds, guessHome } from "../wall/folders.js";
import { wallFolders } from "../wall/pages.js";

export const sandboxHost = "sandbox.home";
export const sandboxOrigin = `https://${sandboxHost}`;
export const hubOrigin = "https://hub.home";
export const claudePageId = "claudepage";
export const pageServeRoute = "GET /p/:key";
export const claudePageWallReach: ReadonlySet<string> = new Set(["GET /wall/claudepage", "POST /canvas/pages/keep"]);
export const pageBodyBytes = 6 * limits.pageBytes + 65_536;

export const claudePagesOff = { error: "Pages from Claude are switched off: set CANVAS_PAGES to on in api/.env, with CANVAS on and WALL_TOKEN set" };
export const pagesFromClaudeCode = { error: "Pages are written by Claude Code with the hub's token: Jarvis asks Claude Code for one" };
export const pagePrivateInGuest = { error: "That page is private, so it isn't shown or changed while the hub is in guest mode" };
export const jarvisPageLocked = { error: "The hub is locked down, so it takes no page from Jarvis until Phil undoes it from his phone" };
export const claudePagePrivate = { error: "Pages from Claude are private (WALL_PRIVATE_PAGES), so none goes on the wall while the hub is in guest mode: send it to the phone only" };
export const pageNotSaved = { error: "The page couldn't be saved in api/data/canvas/pages: check the folder is there and the API may write to it" };
export const pagesUnreadable = { error: "The pages in api/data/canvas/pages couldn't be read, so nothing was changed: check the folder's owner and mode" };
export const noPageShowing = { error: "No page from Claude is on the wall just now, so there's nothing to keep" };
export const noSuchDraft = { error: "No draft has that from and id: it may have gone after 7 days, been replaced or been kept already" };
export const tooManyPagesKept = { error: "Thirty pages are kept already: forget one first" };
export const noSuchStoredPage = { error: "No page has that from, id and state" };
export const pagesReaders = { error: "Pages are listed, kept, forgotten and shown with the hub's token, Jarvis's or a phone login" };
export const wallKeepsShowing = { error: "The wall keeps only the page it's showing just now" };
export const pageNotOnWall = { error: "That page isn't showing on the wall just now" };
export const pageForPhoneOnly = { error: "That page was sent for the phone only, so it isn't put on the wall: open it in the app" };
export const pageNotListed = { error: "That page isn't in the drafts or kept pages, or is private while the hub is in guest mode" };
export const pageTakesNoMessage = { error: "That page doesn't send that message: it isn't in its messages" };
export const tooManyPages = { error: `At most ${mostPerMinute} cards and pages a minute from each sender: wait a minute and send it again` };
export const foldersOff = { error: "Folders are switched off: they need WALL_TOKEN in api/.env" };
export const noSuchKeptPage = { error: "No kept page has that from and id" };
export const onlyJarvisReplaces = { error: "Only Jarvis replaces a draft, with his own token, while CANVAS_JARVIS_PAGES is on: it's how page-making mode changes the page he's making" };
export const pageIdIsAReport = { error: "That id is already a research report's from the same sender, and a page never replaces a report: send it with another id" };
export const keptIsOtherKind = { error: "A kept page of the other kind has that id: a research report and a page never replace each other, so forget the kept one first" };
export const noDraftToReplace = { error: "No draft from Jarvis has that id, so nothing was replaced: a change replaces a draft he made, never makes a new page or changes a kept one" };
export const draftReadsJarvis = { error: "Only Jarvis reads a draft's page, with his own token, while CANVAS_JARVIS_PAGES is on" };
export const notServed = "Not found";
const boxSays = (words: string): string => `<!doctype html><title>Home Hub</title><p style="font:40px/1.4 sans-serif;margin:64px;max-width:24em">${words}</p>`;
export const goneFromBox = boxSays("This page can't be shown just now. It may have gone from the hub, or be hidden while guests are here or the hub's locked down.");
export const likeTakes = { error: "Like takes { like }: this, for the page from Claude on the wall now or else the newest draft, or a draft's or kept page's id or title" };
export const likeForJarvis = { error: "A page is read as the look for a new one only by Jarvis, while CANVAS_JARVIS_PAGES is on" };
export const noPageLikeThat = { error: "No draft or kept page has that id or title, and for this, no page from Claude is on the wall and there are no drafts" };

const quiet = { logLevel: "warn" as const };
const smallBody = 1024;
const pickSchema = { type: "object", additionalProperties: false, required: ["from", "id", "state"], properties: { from: { enum: [...senders] }, id: { type: "string", pattern: idPattern }, state: { enum: [...pageStates] } } };
const keepSchema = { type: "object", additionalProperties: false, properties: { from: { enum: [...senders] }, id: { type: "string", pattern: idPattern }, folder: { enum: [...folderIds] } } };
const draftQuery = { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string", pattern: idPattern } } };
const likeSchema = { type: "object", additionalProperties: false, required: ["like"], properties: { like: { type: "string", minLength: 1, maxLength: limits.titleLength, pattern: linePattern } } };
const folderSchema = { type: "object", additionalProperties: false, required: ["from", "id", "folder"], properties: { from: { enum: [...senders] }, id: { type: "string", pattern: idPattern }, folder: { enum: [...folderIds] } } };

export type PagesWiring = { store: ClaudePages; hidden: () => boolean; fromJarvis?: true; locked?: () => boolean; folders?: true; reportsLocked?: () => boolean; reportPing?: (notification: Notification) => Promise<void> };

export function guessOf(one: { page: Page }): string {
  return guessHome(one.page.title, one.page.body.summary).folder;
}

export function folderNamed(id: string): { id: string; title: string } {
  return { id, title: wallFolders.find((folder) => folder.id === id)?.title ?? id };
}
export type Liked = { which: "wall" | "draft" | "kept"; one: Stored } | { private: true } | null;

function likeWords(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

export function likedPage(pages: PagesWiring, desk: JarvisDesk, like: string, guest: boolean, at: number): Liked {
  const words = likeWords(like);
  const listed = pages.store.list(guest, at).filter((one) => one.type !== "report");
  if (words === "this") {
    const showing = pages.store.showing(at);
    const open = desk.view(at).page;
    if (showing !== null && open !== null && open.id === claudePageId && !pages.hidden()) return guest && showing.page.private ? { private: true } : { which: "wall", one: showing };
    const newest = listed.find((one) => one.state === "draft");
    const draft = newest === undefined ? null : pages.store.find("draft", newest.from, newest.id, at);
    return draft === null ? null : { which: "draft", one: draft };
  }
  const slug = words.replace(/ /g, "-");
  const matches = (one: { id: string; title: string }) => one.id === slug || likeWords(one.title) === words;
  const found = [...listed.filter((one) => one.state === "kept"), ...listed.filter((one) => one.state === "draft")].find(matches);
  if (found === undefined) return guest && pages.store.list(false, at).some((one) => one.type !== "report" && matches(one)) ? { private: true } : null;
  const one = pages.store.find(found.state, found.from, found.id, at);
  return one === null ? null : { which: one.state, one };
}

export type PageAnswer = Extract<Answer, { type: "page" }>;
type Context = { request: FastifyRequest; reply: FastifyReply; sender: Sender; log: FastifyBaseLogger; canvas: Canvas; pages: PagesWiring; desk: JarvisDesk; guest: () => boolean; takenOver?: (at: number) => void; now: () => number; replacing?: true };

export function guestPagesDesk(desk: JarvisDesk, store: ClaudePages | undefined, guest: () => boolean): JarvisDesk {
  if (store === undefined) return desk;
  return { ...desk, hides: (id, at) => desk.hides?.(id, at) === true || (id === claudePageId && guest() && store.showing(at)?.page.private === true) };
}

export function pageAddress(key: string): string {
  return `${sandboxOrigin}/p/${key}`;
}

export function fromSandbox(request: FastifyRequest): boolean {
  const raw = String(request.raw.headers.host ?? "").toLowerCase().replace(/:443$/, "");
  return request.protocol === "https" && request.hostname.toLowerCase() === sandboxHost && raw === sandboxHost;
}

function formatErrors(request: FastifyRequest): FormatError[] | undefined {
  const failed = request.validationError as (Error & { validation?: FormatError[] }) | undefined;
  return failed?.validation;
}

function shownOf(one: Stored, now: number, shownAt: number) {
  const body = one.page.body;
  return { from: one.from, id: one.id, state: one.state, title: one.page.title, type: body.type, summary: body.summary, sources: (body.sources ?? []).map((source) => ({ ...source })), steps: body.steps ?? null, messages: [...body.messages], seconds: one.page.seconds, ageMs: Math.max(0, now - shownAt), private: one.page.private, src: pageAddress(one.key) };
}

export async function takePage(context: Context) {
  const { request, reply, sender, log, canvas, pages, desk } = context;
  const refuse = (code: number, error: { error: string } & Record<string, unknown>, why: string) => {
    log.info({ canvas: { refused: why, from: sender, page: true } }, "a page wasn't put up");
    return reply.code(code).send(error);
  };
  if (context.replacing === true && (sender !== "jarvis" || pages.fromJarvis !== true)) return refuse(403, onlyJarvisReplaces, "replace not from jarvis");
  if (sender !== "claude-code" && pages.fromJarvis !== true) return refuse(403, pagesFromClaudeCode, "page from jarvis");
  if (sender === "jarvis" && pages.locked?.() === true) return refuse(423, jarvisPageLocked, "page from jarvis in lockdown");
  if (request.validationError !== undefined) return refuse(400, { error: "That page doesn't fit the format", problems: errorLines(formatErrors(request)) }, "format");
  const page = request.body as Page;
  const at = context.now();
  const problems = envelopeProblems(page as Envelope, at);
  if (problems.length > 0) return refuse(400, { error: "That page doesn't fit the format", problems }, "checks");
  const markup = refusals(page.body.html);
  if (markup.length > 0) return refuse(400, { error: "That page has markup the wall refuses: take it out and send it again", problems: markup }, "markup");
  if (page.private && context.guest()) return refuse(403, pagePrivateInGuest, "private in guest mode");
  const toWall = page.showOn.includes("wall");
  if (toWall && pages.hidden()) return refuse(403, claudePagePrivate, "page view private in guest mode");
  if (context.replacing === true && (page.from !== "jarvis" || (pages.store.find("draft", "jarvis", page.id, at)?.page.body.type ?? "report") === "report")) return refuse(404, noDraftToReplace, "no draft to replace");
  if (context.guest() && pages.store.find("draft", page.from, page.id, at)?.page.private === true) return refuse(403, pagePrivateInGuest, "private draft in guest mode");
  if (!canvas.turn(sender, at)) return refuse(429, tooManyPages, "too many");
  const was = pages.store.showing(at);
  const put = await pages.store.put(page, at, context.replacing === true ? "replace" : undefined);
  if ("refused" in put) return put.refused === "unreadable" ? refuse(503, pagesUnreadable, "unreadable") : put.refused === "nothing" ? refuse(404, noDraftToReplace, "no draft to replace") : put.refused === "other kind" ? refuse(409, pageIdIsAReport, "id is a report") : refuse(500, pageNotSaved, "not saved");
  if (toWall) {
    pages.store.show("draft", page.from, page.id, at);
    context.takenOver?.(at);
    desk.openPage(claudePageId, "jarvis", at, page.seconds * 1000);
  } else if (was !== null && was.from === page.from && was.id === page.id) {
    pages.store.hide();
    const open = desk.view(at).page;
    if (open !== null && open.id === claudePageId) desk.closePage(at);
  }
  log.info({ canvas: { from: sender, id: page.id, page: page.body.type, bytes: Buffer.byteLength(page.body.html, "utf8"), wall: toWall, phone: page.showOn.includes("phone"), replaced: put.replaced, dropped: put.dropped } }, "a page was put up");
  return { shown: { wall: toWall, phone: page.showOn.includes("phone") }, id: page.id, seconds: page.seconds, draft: { days: 7 } };
}

export function answerPage(context: { reply: FastifyReply; on: "wall" | "phone"; from: Sender; id: string; answer: Record<string, unknown>; canvas: Canvas; pages: PagesWiring; desk: JarvisDesk; guest: () => boolean; at: number; log: FastifyBaseLogger }) {
  const { reply, on, from, id, at, pages } = context;
  const guest = context.guest();
  let page: Stored | null = null;
  if (on === "wall") {
    const showing = pages.store.showing(at);
    const open = context.desk.view(at).page;
    if (showing === null || showing.from !== from || showing.id !== id || open === null || open.id !== claudePageId || pages.hidden() || (guest && showing.page.private)) return reply.code(409).send(pageNotOnWall);
    page = showing;
  } else {
    page = pages.store.list(guest, at).some((one) => one.from === from && one.id === id) ? (pages.store.find("draft", from, id, at) ?? pages.store.find("kept", from, id, at)) : null;
    if (page === null) return reply.code(404).send(pageNotListed);
  }
  const message = context.answer.message as (typeof pageMessages)[number];
  if (!page.page.body.messages.includes(message)) return reply.code(400).send(pageTakesNoMessage);
  const answer: PageAnswer = { type: "page", message, value: (context.answer.value ?? null) as PageAnswer["value"] };
  const kept = context.canvas.answer(from, id, on, answer, at);
  context.log.info({ canvas: { answer: "page", message, from, id, on, seq: kept.seq } }, "a page sent a message");
  return { seq: kept.seq, answer: kept.answer };
}

export const pageBoxRoutes: FastifyPluginAsync<{ store: ClaudePages; guest: () => boolean; locked: () => boolean; now?: () => number }> = async (app, options) => {
  const now = options.now ?? (() => Date.now());
  await options.store.tidy(now());
  const timer = setInterval(() => void options.store.tidy(now()), tidyEveryMs);
  timer.unref();
  app.addHook("onClose", async () => clearInterval(timer));

  app.get<{ Params: { key: string } }>("/p/:key", quiet, async (request, reply) => {
    reply.headers(sandboxHeaders(hubOrigin));
    if (!fromSandbox(request)) return reply.code(404).send(notServed);
    const found = options.locked() ? null : options.store.byKey(request.params.key, now());
    if (found === null || (found.page.private && options.guest())) return reply.code(404).send(goneFromBox);
    return reply.code(200).send(wrapPage(found.page.body.html, pageGuard));
  });
};

export const claudePageRoutes: FastifyPluginAsync<{ pages?: PagesWiring; desk: JarvisDesk; guest: () => boolean; takenOver?: (at: number) => void; now?: () => number }> = async (app, options) => {
  const now = options.now ?? (() => Date.now());
  const readers = new Set(["hub", "jarvis", "login"]);

  app.addHook("preHandler", async (request, reply) => {
    if (options.pages === undefined) return reply.code(404).send(claudePagesOff);
    if (!readers.has(request.caller) && !(request.caller === "wall" && request.routeOptions.url === "/canvas/pages/keep")) return reply.code(403).send(pagesReaders);
  });

  app.get("/", quiet, async (_request, reply) => {
    const pages = options.pages as PagesWiring;
    const at = now();
    const listed = pages.store.list(options.guest(), at).map(({ key, ...one }) => ({ ...one, src: pageAddress(key) }));
    if (pages.folders !== true) return reply.header("cache-control", "no-store").send({ drafts: listed.filter((one) => one.state === "draft"), kept: listed.filter((one) => one.state === "kept"), days: 7 });
    const homeOf = (one: (typeof listed)[number]) => {
      const found = pages.store.find(one.state, one.from, one.id, at);
      return found === null ? null : one.state === "kept" ? { folder: found.folder ?? guessOf(found) } : { guess: guessOf(found) };
    };
    const homed = listed.map((one) => ({ ...one, ...homeOf(one) }));
    return reply.header("cache-control", "no-store").send({ drafts: homed.filter((one) => one.state === "draft"), kept: homed.filter((one) => one.state === "kept"), days: 7, folders: wallFolders.map((folder) => ({ id: folder.id, title: folder.title })) });
  });

  app.get("/draft", { ...quiet, attachValidation: true, schema: { querystring: draftQuery } }, async (request, reply) => {
    const pages = options.pages as PagesWiring;
    if (request.caller !== "jarvis" || pages.fromJarvis !== true) return reply.code(403).send(draftReadsJarvis);
    if (request.validationError !== undefined) return reply.code(400).send({ error: "Draft takes the id of a draft Jarvis made", problems: errorLines(formatErrors(request)) });
    if (pages.locked?.() === true) return reply.code(423).send(jarvisPageLocked);
    const one = pages.store.find("draft", "jarvis", (request.query as { id: string }).id, now());
    if (one === null || one.page.body.type === "report") return reply.code(404).send(noSuchDraft);
    if (options.guest() && one.page.private) return reply.code(403).send(pagePrivateInGuest);
    return reply.header("cache-control", "no-store").send({ page: one.page });
  });

  app.post("/keep", { bodyLimit: smallBody, attachValidation: true, schema: { body: keepSchema } }, async (request, reply) => {
    const pages = options.pages as PagesWiring;
    if (request.validationError !== undefined) return reply.code(400).send({ error: "Keep takes {} for the page on the wall now, or a draft's from and id", problems: errorLines(formatErrors(request)) });
    const body = (request.body ?? {}) as { from?: Sender; id?: string; folder?: string };
    if ((body.from === undefined) !== (body.id === undefined)) return reply.code(400).send({ error: "Keep takes {} for the page on the wall now, or a draft's from and id" });
    if (body.folder !== undefined && pages.folders !== true) return reply.code(400).send(foldersOff);
    const target = body.from === undefined || body.id === undefined ? null : { from: body.from, id: body.id };
    if (request.caller === "wall" && target !== null) return reply.code(403).send(wallKeepsShowing);
    const at = now();
    const guest = options.guest();
    if (target === null) {
      const open = options.desk.view(at).page;
      const showing = pages.store.showing(at);
      if (open === null || open.id !== claudePageId || showing === null || pages.hidden()) return reply.code(409).send(noPageShowing);
      if (guest && (showing.page.private || pages.store.find("kept", showing.from, showing.id, at)?.page.private === true)) return reply.code(403).send(pagePrivateInGuest);
    } else {
      const draft = pages.store.find("draft", target.from, target.id, at);
      if (draft === null) return reply.code(404).send(noSuchDraft);
      if (guest && (draft.page.private || pages.store.find("kept", target.from, target.id, at)?.page.private === true)) return reply.code(403).send(pagePrivateInGuest);
    }
    const kept = await pages.store.keep(target, at, body.folder);
    if ("refused" in kept) {
      if (kept.refused === "full") return reply.code(409).send(tooManyPagesKept);
      if (kept.refused === "other kind") return reply.code(409).send(keptIsOtherKind);
      if (kept.refused === "not saved") return reply.code(500).send(pageNotSaved);
      if (kept.refused === "unreadable") return reply.code(503).send(pagesUnreadable);
      return reply.code(409).send(target === null ? noPageShowing : noSuchDraft);
    }
    return { kept: { from: kept.kept.from, id: kept.kept.id }, count: kept.count, replaced: kept.replaced, already: kept.already, ...(pages.folders === true ? { folder: folderNamed(kept.kept.folder ?? guessOf(kept.kept)) } : {}) };
  });

  app.post("/like", { bodyLimit: smallBody, attachValidation: true, schema: { body: likeSchema } }, async (request, reply) => {
    const pages = options.pages as PagesWiring;
    if (request.caller !== "jarvis" || pages.fromJarvis !== true) return reply.code(403).send(likeForJarvis);
    if (pages.locked?.() === true) return reply.code(423).send(jarvisPageLocked);
    if (request.validationError !== undefined) return reply.code(400).send({ ...likeTakes, problems: errorLines(formatErrors(request)) });
    const liked = likedPage(pages, options.desk, (request.body as { like: string }).like, options.guest(), now());
    if (liked === null) return reply.code(404).send(noPageLikeThat);
    if ("private" in liked) return reply.code(403).send(pagePrivateInGuest);
    const { which, one } = liked;
    app.log.info({ canvas: { like: which, from: one.from, id: one.id, bytes: Buffer.byteLength(one.page.body.html, "utf8") } }, "a page was read as the look for a new one");
    return reply.header("cache-control", "no-store").send({ which, from: one.from, id: one.id, state: one.state, html: one.page.body.html });
  });

  app.post("/folder", { bodyLimit: smallBody, attachValidation: true, schema: { body: folderSchema } }, async (request, reply) => {
    const pages = options.pages as PagesWiring;
    if (pages.folders !== true) return reply.code(404).send(foldersOff);
    if (request.validationError !== undefined) return reply.code(400).send({ error: "Folder takes a kept page's from and id, and the folder it goes in", problems: errorLines(formatErrors(request)) });
    const body = request.body as { from: Sender; id: string; folder: string };
    const one = pages.store.find("kept", body.from, body.id, now());
    if (one === null) return reply.code(404).send(noSuchKeptPage);
    if (options.guest() && one.page.private) return reply.code(403).send(pagePrivateInGuest);
    const moved = await pages.store.refile(body.from, body.id, body.folder);
    if ("refused" in moved) return moved.refused === "unknown" ? reply.code(404).send(noSuchKeptPage) : moved.refused === "unreadable" ? reply.code(503).send(pagesUnreadable) : reply.code(500).send(pageNotSaved);
    app.log.info({ canvas: { refiled: body.folder, from: body.from, ...(one.page.body.type === "report" ? { report: true } : { id: body.id }) } }, "a kept page was put in another folder");
    return { kept: { from: body.from, id: body.id }, folder: folderNamed(body.folder) };
  });

  app.post("/forget", { bodyLimit: smallBody, attachValidation: true, schema: { body: pickSchema } }, async (request, reply) => {
    const pages = options.pages as PagesWiring;
    if (request.validationError !== undefined) return reply.code(400).send({ error: "Forget takes a page's from, id and state (draft or kept)", problems: errorLines(formatErrors(request)) });
    const body = request.body as { from: Sender; id: string; state: PageState };
    const at = now();
    const one = pages.store.find(body.state, body.from, body.id, at);
    if (one === null) return reply.code(404).send(noSuchStoredPage);
    if (options.guest() && one.page.private) return reply.code(403).send(pagePrivateInGuest);
    const showing = pages.store.showing(at);
    const gone = await pages.store.forget(body.state, body.from, body.id);
    if ("refused" in gone) return gone.refused === "unknown" ? reply.code(404).send(noSuchStoredPage) : gone.refused === "unreadable" ? reply.code(503).send(pagesUnreadable) : reply.code(500).send(pageNotSaved);
    const open = options.desk.view(at).page;
    if (showing !== null && showing.key === one.key && open !== null && open.id === claudePageId) options.desk.closePage(at);
    return { forgot: { from: one.from, id: one.id, state: one.state }, count: gone.count };
  });

  app.post("/show", { bodyLimit: smallBody, attachValidation: true, schema: { body: pickSchema } }, async (request, reply) => {
    const pages = options.pages as PagesWiring;
    if (request.validationError !== undefined) return reply.code(400).send({ error: "Show takes a page's from, id and state (draft or kept)", problems: errorLines(formatErrors(request)) });
    const body = request.body as { from: Sender; id: string; state: PageState };
    const at = now();
    const one = pages.store.list(options.guest(), at).some((listed) => listed.from === body.from && listed.id === body.id && listed.state === body.state) ? pages.store.find(body.state, body.from, body.id, at) : null;
    if (one === null) return options.guest() && pages.store.find(body.state, body.from, body.id, at) !== null ? reply.code(403).send(pagePrivateInGuest) : reply.code(404).send(noSuchStoredPage);
    if (!one.page.showOn.includes("wall")) return reply.code(409).send(pageForPhoneOnly);
    if (pages.hidden()) return reply.code(403).send(claudePagePrivate);
    pages.store.show(body.state, body.from, body.id, at);
    options.takenOver?.(at);
    options.desk.openPage(claudePageId, "jarvis", at, one.page.seconds * 1000);
    app.log.info({ canvas: { shown: one.state, from: one.from, id: one.id } }, "a page was put on the wall again");
    return { open: claudePageId, seconds: one.page.seconds };
  });
};

export const claudePageWallRoutes: FastifyPluginAsync<{ pages?: PagesWiring; desk: JarvisDesk; guest: () => boolean; hidden: (id: string) => boolean; now?: () => number }> = async (app, options) => {
  const now = options.now ?? (() => Date.now());

  app.get("/", quiet, async (request, reply) => {
    const pages = options.pages;
    if (pages === undefined) return reply.code(404).send(claudePagesOff);
    const answer = await readPageDetails(claudePageId, {
      caller: request.caller,
      hidden: options.hidden,
      desk: options.desk,
      now,
      pageDetails: {
        [claudePageId]: async () => {
          const at = now();
          const showing = pages.store.showing(at);
          return showing === null || (options.guest() && showing.page.private) ? null : shownOf(showing, at, showing.shownAt);
        },
      },
      warn: (facts, line) => app.log.warn(facts, line),
    });
    if (answer.code === 200) reply.header("cache-control", "no-store");
    return reply.code(answer.code).send(answer.body);
  });
};
