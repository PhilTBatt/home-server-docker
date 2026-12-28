import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { withAside } from "../../aside.js";
import { pageLongestSeconds, wallPages } from "../wall/pages.js";
import { isReviewPile, isReviewable, neverBinned, reviewableNow, reviewAskedMost, reviewCounts, reviewNoteMost, reviewPages, reviewPiles, reviewTodo, reviewablePages, type PageReview, type ReviewPiles } from "./review.js";

export const reviewSteps = ["next", "back", "next unsorted"] as const;
export type ReviewStep = (typeof reviewSteps)[number];
export const reviewShownSeconds = pageLongestSeconds;

export const pageReviewOff = { error: "Page review is switched off: it needs WALL_TOKEN in api/.env" };
export const reviewReaders = { error: "The page review is read from the phone or with the hub's token, never Jarvis's or the wall's" };
export const reviewFromPhone = { error: "Pages are shown and sorted in the page review from the phone's own login, or by Jarvis's own code words with his own token (JARVIS_API_TOKEN in api/.env), never with the hub's token: Claude Code only reads it" };
export const reviewGuest = { error: "The hub's in guest mode, so the page review waits until that's off" };
export const reviewLocked = { error: "The hub is locked down, so no page goes up on the wall until that's undone. You can still sort them" };
export const reviewShowShape = { error: `Send exactly { page } with one of the wall's pages by its short name, or { step } with ${reviewSteps.join(", ")}` };
export const reviewPileShape = { error: `Send { pile, note, page }: pile is ${reviewPiles.join(", ")}; note, only with needs work, is up to ${reviewNoteMost} characters or null; page is one of the wall's pages by its short name, or left out for the page the review last showed` };
export const reviewNoPage = { error: "The review hasn't shown a page yet: show one first, or say which page", why: "no page" };
export const reviewCantSort = { error: "The page that's up is one of Claude's cards, which page review doesn't sort", why: "can't sort" };
export const reviewNotBinned = { error: "No binned page is up: say which page, or bring it back from the phone's page review", why: "not binned" };
export const reviewJarvisOnly = { error: "With Jarvis's token the page review takes only { step: \"next unsorted\" } to show, { pile } to sort the page that's up, and an empty un-bin: notes, named pages and clearing are the phone's" };
export const reviewUnbinShape = { error: "Send {} for the binned page that's up, or exactly { page } with one of the wall's pages by its short name" };
export const reviewNoSuch = { error: "That page isn't sorted, or isn't one of the wall's pages" };
export const reviewPageOff = { error: "That page is switched off, so it can be sorted but not shown" };
export const reviewNeverBinned = { error: "Settings can't be binned: the list of every page and its folders are on it", why: "never binned" };
export const reviewLast = { error: "That was the last page. Next unsorted goes round to any you skipped" };
export const reviewFirst = { error: "That's the first page" };
export const reviewNoneUnsorted = { error: "No other page that can be shown is waiting to be sorted", why: "none unsorted" };
export const reviewNotSaved = { error: "The page review couldn't be saved" };
export const reviewNotRead = { error: "The page review couldn't be read just now, so nothing was changed" };

export type PageReviewOptions = { review?: PageReview; guest: () => boolean; locked?: () => boolean; off?: (id: string) => boolean; open?: (id: string, at: number, ms: number) => void; openNow?: (at: number) => string | null; now?: () => Date };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readShowAsk(body: unknown): { page: string } | { step: ReviewStep } | null {
  if (!isObject(body) || Object.keys(body).length !== 1) return null;
  const page = reviewableNow(body.page);
  if (page !== null) return { page };
  const step = reviewSteps.find((one) => one === body.step);
  return step === undefined ? null : { step };
}

export function readPileAsk(body: unknown): { pile: string; note: string | null | undefined; page: string | undefined } | null {
  if (!isObject(body) || Object.keys(body).some((key) => key !== "pile" && key !== "note" && key !== "page")) return null;
  if (typeof body.pile !== "string") return null;
  if (body.note !== undefined && body.note !== null && (typeof body.note !== "string" || body.note.length > reviewAskedMost)) return null;
  if (typeof body.note === "string" && body.pile !== "needs work") return null;
  const page = body.page === undefined ? undefined : reviewableNow(body.page);
  if (page === null) return null;
  return { pile: body.pile, note: body.note as string | null | undefined, page };
}

export function stepTarget(cursor: string | null, step: ReviewStep, canShow: (id: string) => boolean, sorted: (id: string) => boolean): string | null {
  const at = cursor === null ? -1 : reviewablePages.indexOf(cursor);
  if (step === "next") return reviewablePages.slice(at + 1).find(canShow) ?? null;
  if (step === "back") return at <= 0 ? null : (reviewablePages.slice(0, at).reverse().find(canShow) ?? null);
  const round = [...reviewablePages.slice(at + 1), ...reviewablePages.slice(0, Math.max(at, 0))];
  return round.find((id) => canShow(id) && !sorted(id)) ?? null;
}

function titleOf(id: string): string {
  return wallPages.find((one) => one.id === id)?.title ?? id;
}

export const pageReviewRoutes: FastifyPluginAsync<PageReviewOptions> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  const off = options.off ?? (() => false);
  let cursor: string | null = null;
  let shownAt: number | null = null;
  const showing = () => (cursor === null ? null : { id: cursor, position: reviewablePages.indexOf(cursor) + 1 });

  const openNow = (): string | null => options.openNow?.(now().getTime()) ?? null;
  const upNow = (): string | null => {
    const open = openNow();
    return open !== null && isReviewable(open) ? open : null;
  };
  const shownLately = (): string | null => (shownAt !== null && now().getTime() - shownAt < reviewShownSeconds * 1000 ? cursor : null);
  const exactly = (body: unknown, shape: Record<string, unknown>) => isObject(body) && JSON.stringify(body) === JSON.stringify(shape);

  const refusedChange = (request: FastifyRequest, reply: FastifyReply, jarvisToo = false): FastifyReply | null => {
    if (options.review === undefined) return reply.code(404).send(pageReviewOff);
    if (request.caller !== "login" && !(jarvisToo && request.caller === "jarvis")) return reply.code(403).send(reviewFromPhone);
    if (options.guest()) return reply.code(403).send(reviewGuest);
    return null;
  };

  app.get("/", async (request, reply) => {
    if (options.review === undefined) return reply.code(404).send(pageReviewOff);
    if (request.caller !== "hub" && request.caller !== "login") return reply.code(403).send(reviewReaders);
    reply.header("cache-control", "no-store");
    if (options.guest()) return { guest: true, pages: [], counts: null };
    try {
      const piles = await options.review.view();
      return { pages: reviewPages(piles, off), counts: reviewCounts(piles), showing: showing(), noteMost: reviewNoteMost, ...withAside(await options.review.aside?.()) };
    } catch {
      return reply.code(500).send(reviewNotRead);
    }
  });

  app.get("/todo", async (request, reply) => {
    if (options.review === undefined) return reply.code(404).send(pageReviewOff);
    if (request.caller !== "hub" && request.caller !== "login") return reply.code(403).send(reviewReaders);
    reply.header("cache-control", "no-store");
    if (options.guest()) return { guest: true, todo: [] };
    try {
      return { todo: reviewTodo(await options.review.view()) };
    } catch {
      return reply.code(500).send(reviewNotRead);
    }
  });

  app.post("/show", { bodyLimit: reviewAskedMost }, async (request, reply) => {
    const refused = refusedChange(request, reply, true);
    if (refused !== null) return refused;
    if (options.locked?.() === true) return reply.code(423).send(reviewLocked);
    if (request.caller === "jarvis" && !exactly(request.body, { step: "next unsorted" })) return reply.code(403).send(reviewJarvisOnly);
    const ask = readShowAsk(request.body);
    if (ask === null) return reply.code(400).send(reviewShowShape);
    let target: string | null;
    if ("page" in ask) {
      if (off(ask.page)) return reply.code(409).send(reviewPageOff);
      target = ask.page;
    } else {
      let piles: ReviewPiles;
      try {
        piles = await (options.review as PageReview).view();
      } catch {
        return reply.code(500).send(reviewNotRead);
      }
      target = stepTarget(cursor, ask.step, (id) => !off(id), (id) => piles[id] !== undefined);
      if (target === null) return reply.code(409).send(ask.step === "next" ? reviewLast : ask.step === "back" ? reviewFirst : reviewNoneUnsorted);
    }
    cursor = target;
    shownAt = now().getTime();
    options.open?.(target, now().getTime(), reviewShownSeconds * 1000);
    app.log.info({ pageReview: { event: "shown", id: target, step: "page" in ask ? "named" : ask.step } }, "the page review put a page on the wall");
    return { showing: showing(), title: titleOf(target), seconds: reviewShownSeconds };
  });

  app.post("/pile", { bodyLimit: reviewAskedMost }, async (request, reply) => {
    const refused = refusedChange(request, reply, true);
    if (refused !== null) return refused;
    const ask = readPileAsk(request.body);
    const byJarvis = request.caller === "jarvis";
    if (byJarvis && !(isObject(request.body) && Object.keys(request.body).join(",") === "pile")) return reply.code(403).send(reviewJarvisOnly);
    if (ask === null || !isReviewPile(ask.pile)) return reply.code(400).send(reviewPileShape);
    const open = byJarvis ? openNow() : null;
    if (open !== null && !isReviewable(open)) return reply.code(409).send(reviewCantSort);
    const id = byJarvis ? (open ?? shownLately()) : (ask.page ?? cursor);
    if (id === null) return reply.code(409).send(reviewNoPage);
    if (ask.pile === "binned" && neverBinned.includes(id)) return reply.code(409).send(reviewNeverBinned);
    try {
      const entry = await (options.review as PageReview).sort(id, ask.pile, ask.note, now());
      if (byJarvis && id !== cursor) {
        cursor = id;
        shownAt = null;
      }
      if (byJarvis) return { title: titleOf(id) };
      return { sorted: { id, ...entry }, title: titleOf(id), counts: reviewCounts(await (options.review as PageReview).view()) };
    } catch {
      app.log.warn({ pageReview: { event: "not saved" } }, "the page review couldn't be saved");
      return reply.code(500).send(reviewNotSaved);
    }
  });

  app.post("/unbin", { bodyLimit: reviewAskedMost }, async (request, reply) => {
    const refused = refusedChange(request, reply, true);
    if (refused !== null) return refused;
    const body = request.body;
    if (request.caller === "jarvis" && !exactly(body, {})) return reply.code(403).send(reviewJarvisOnly);
    const named = isObject(body) && Object.keys(body).join(",") === "page" ? reviewableNow(body.page) : null;
    if (named === null && !exactly(body, {})) return reply.code(400).send(reviewUnbinShape);
    const review = options.review as PageReview;
    const id = (named === null ? [upNow(), cursor] : [named]).find((one) => one !== null && review.binned(one)) ?? null;
    if (id === null) return reply.code(409).send(reviewNotBinned);
    try {
      await review.unsort(id);
      return { unbinned: true, id, title: titleOf(id) };
    } catch {
      return reply.code(500).send(reviewNotSaved);
    }
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    const refused = refusedChange(request, reply);
    if (refused !== null) return refused;
    const id = reviewableNow(request.params.id);
    if (id === null) return reply.code(404).send(reviewNoSuch);
    try {
      return (await (options.review as PageReview).unsort(id)) ? { unsorted: true } : reply.code(404).send(reviewNoSuch);
    } catch {
      return reply.code(500).send(reviewNotSaved);
    }
  });

  app.delete("/", async (request, reply) => {
    const refused = refusedChange(request, reply);
    if (refused !== null) return refused;
    try {
      return { cleared: await (options.review as PageReview).clear() };
    } catch {
      app.log.warn({ pageReview: { event: "not cleared" } }, "the page review couldn't be cleared");
      return reply.code(500).send(reviewNotSaved);
    }
  });
};
