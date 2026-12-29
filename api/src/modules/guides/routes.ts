import type { FastifyPluginAsync } from "fastify";
import { withAside } from "../../aside.js";
import type { Caller } from "../../caller.js";
import { byTouch } from "../benchcam/words.js";
import { readCircuit } from "../circuits/model.js";
import { circuitBodyLimit } from "../circuits/routes.js";
import { readName } from "../parts/drawer.js";
import { mostSteps } from "./builds.js";
import { guideById, guideNamed, shapeOf } from "./guides.js";
import { isLesson, lessonGuide, readLessonAsk } from "./lessons.js";
import { circuitsUnread, isKept, noSuchGuide, type GuideDesk, type OpenAnswer, type OpenAsk } from "./open.js";
import { isColour, moves, nothingOpen, type By, type Move, type Moved, type Walk, type WalkView } from "./walk.js";

export const lockedSay = "The hub's locked down, so no walk-through is open";
export const guestSay = "Guest mode is on, so only the phone starts a walk-through";
export const guestBuildSay = "Guest mode is on, so your own builds stay hidden until it's off";
export const openShape = { error: "Send one of guide (its name), circuit (a saved one's id, or open for the one open in the studio), starter, model, lesson and step (their numbers), or resume: true" };
export const drawnFromPhone = { error: "Only the phone's login may send a circuit that isn't saved" };
export const withoutShape = { error: "Send said: what's missing, in up to 120 characters" };
const guestAnswer: OpenAnswer = { code: 404, error: noSuchGuide };
export const carryOnHint = "Say carry on with the build to pick it up again.";
export const guestTitle = "A PC build";
export { mostSteps };

export type GuideRoutes = { walk: Walk; desk: GuideDesk; without?: (said: string) => Promise<{ say: string } | null>; guest: () => boolean; locked: () => boolean; others?: (name: string) => Promise<Moved | null>; elsewhere?: (asked: { to: Move; step?: number }, caller: string) => Promise<{ say: string; stop: string } | null>; openWall?: (caller: string) => string };

export function isStepNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= mostSteps;
}

export function hiddenFromGuests(open: { guide: string; what: "walk" | "pc" | "case" }): boolean {
  return open.what === "walk" && guideById(open.guide) === null && !isLesson(open.guide);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function byOf(caller: Caller): By {
  return caller === "jarvis" ? "voice" : caller === "login" ? "phone" : "other";
}

export function readOpen(body: unknown): OpenAsk | { problem: string } {
  if (!isObject(body)) return { problem: openShape.error };
  const keys = Object.keys(body).sort().join(",");
  const short = (value: unknown): value is string => typeof value === "string" && value.length >= 1 && value.length <= 60;
  if (keys === "guide" && short(body.guide)) return { guide: body.guide };
  if (keys === "starter" && short(body.starter)) return { starter: body.starter };
  if (keys === "model" && short(body.model)) return { model: body.model };
  if (keys === "circuit" && short(body.circuit)) return { circuit: body.circuit };
  if (keys === "resume" && (body.resume === true || short(body.resume))) return { resume: body.resume };
  if (keys === "lesson,step") return readLessonAsk(body) ?? { problem: openShape.error };
  if (keys === "circuit,title" && isObject(body.circuit)) {
    const title = readName(body.title);
    const read = readCircuit(body.circuit);
    if (title === null) return { problem: "Send title: the circuit's name, 1 to 40 plain characters" };
    return "problem" in read ? { problem: read.problem } : { drawn: read.circuit, title };
  }
  return { problem: openShape.error };
}

export const guideRoutes: FastifyPluginAsync<GuideRoutes> = async (app, options) => {
  const { walk, desk } = options;
  const shut = (): boolean => options.locked();
  const refusedToGuests = (caller: Caller): boolean => options.guest() && caller !== "login";
  const hidden = (): boolean => {
    const place = options.guest() ? walk.place() : null;
    return place !== null && hiddenFromGuests({ guide: place.source.id, what: place.source.what });
  };
  const nameless = (open: WalkView): boolean => options.guest() && open.guide.startsWith("pc-");
  const shown = (open: WalkView): WalkView => (nameless(open) ? { ...open, title: guestTitle, show: { ...open.show, name: guestTitle } } : open);
  const spoken = ({ view, say }: Moved): string => (nameless(view) && say.startsWith(view.title) ? `${guestTitle}${say.slice(view.title.length)}` : say);
  const openNow = (): WalkView | null => {
    const open = walk.open();
    return open === null || hidden() ? null : shown(open);
  };
  const opened = (moved: Moved, caller: Caller): { open: WalkView; say: string } => {
    options.openWall?.(caller);
    return { open: shown(moved.view), say: spoken(moved) };
  };

  app.get("/", async (request, reply) => {
    if (shut()) return reply.code(423).send({ error: lockedSay });
    const open = openNow();
    const his = request.caller === "login" && !options.guest();
    return { open, next: open === null ? null : walk.next(), guides: walk.list(), builds: !his ? [] : (await desk.builds()).filter((one) => one.id !== open?.guide || one.step > open.step), ...(his ? withAside(await desk.aside?.()) : {}) };
  });

  app.get<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (shut()) return reply.code(423).send({ error: lockedSay });
    if (request.params.id === "open") return { open: openNow(), ...(walk.closed() ? { closed: true } : {}) };
    const guide = options.guest() ? (guideById(request.params.id) ?? lessonGuide(request.params.id)) : desk.read(request.params.id);
    if (guide === null) return reply.code(404).send({ error: "There's no walk-through by that name" });
    const open = openNow();
    return {
      id: guide.id,
      title: guide.title,
      steps: guide.steps.map((step, index) => {
        const { kind, mark } = shapeOf(guide, step);
        return { step: index + 1, id: step.id, short: step.short, say: step.say, done: step.done, kind, mark };
      }),
      at: open !== null && open.guide === guide.id ? open.step : null,
    };
  });

  app.post<{ Body: unknown }>("/open", { bodyLimit: circuitBodyLimit }, async (request, reply) => {
    if (shut()) return reply.code(423).send({ error: lockedSay });
    if (refusedToGuests(request.caller)) return reply.code(409).send({ error: guestSay });
    const ask = readOpen(request.body);
    if ("problem" in ask) return reply.code(400).send({ error: ask.problem });
    if ("drawn" in ask && request.caller !== "login") return reply.code(403).send(drawnFromPhone);
    if (options.guest() && !("guide" in ask || "lesson" in ask)) return reply.code(409).send({ error: guestBuildSay });
    const answer = options.guest() && "guide" in ask && guideById(ask.guide) === null && guideNamed(ask.guide) === null ? guestAnswer : await desk.open(ask, byOf(request.caller));
    if ("moved" in answer) return reply.code(201).send(opened(answer.moved, request.caller));
    const other = (answer.code === 404 || answer.error === circuitsUnread) && "guide" in ask ? ((await options.others?.(ask.guide)) ?? null) : null;
    if (other !== null) return reply.code(201).send(opened(other, request.caller));
    return reply.code(answer.code).send({ error: answer.error, ...(answer.why === undefined ? {} : { why: answer.why }), ...("guide" in ask ? { guides: walk.list() } : {}) });
  });

  app.post<{ Body: unknown }>("/open/move", async (request, reply) => {
    if (shut()) return reply.code(423).send({ error: lockedSay });
    const body = isObject(request.body) ? request.body : {};
    if (typeof body.to !== "string" || !(moves as readonly string[]).includes(body.to)) return reply.code(400).send({ error: "Send to: next, back, again, where, step, apart, together or later" });
    if (body.to === "step" ? !isStepNumber(body.step) : body.step !== undefined) return reply.code(400).send({ error: `step is a whole number from 0 (the parts) to ${mostSteps}, sent only with to: step` });
    const { key } = body;
    if (key !== undefined && (typeof key !== "number" || !Number.isSafeInteger(key) || key < 0)) return reply.code(400).send({ error: "key is the step's own number, as it was last given" });
    const step = body.step as number | undefined;
    if (hidden()) return reply.code(404).send({ error: nothingOpen });
    const moved = walk.move(body.to as Move, step, key, byOf(request.caller));
    if (moved !== null) return { open: shown(moved.view), say: moved.held === true && request.caller === "login" ? byTouch(spoken(moved)) : spoken(moved), ...(moved.held === true ? { held: true } : {}), ...(moved.late === true ? { late: true } : {}) };
    const other = (await options.elsewhere?.({ to: body.to as Move, ...(step === undefined ? {} : { step }) }, request.caller)) ?? null;
    return other === null ? reply.code(404).send({ error: nothingOpen }) : { open: openNow(), say: other.say, stop: other.stop };
  });

  app.post<{ Body: unknown }>("/open/show", async (request, reply) => {
    if (shut()) return reply.code(423).send({ error: lockedSay });
    const body = isObject(request.body) ? request.body : {};
    if (!isColour(body.colour)) return reply.code(400).send({ error: "Send colour: a wire colour" });
    if (body.pick !== undefined && (typeof body.pick !== "string" || body.pick.length > 80)) return reply.code(400).send({ error: "pick is a few words saying which wire" });
    const answer = openNow() === null ? null : walk.show(body.colour, body.pick as string | undefined, byOf(request.caller));
    if (answer === null) return reply.code(404).send({ error: nothingOpen });
    if (answer.kind === "shown") return { shown: true, open: shown(answer.view), say: answer.say };
    if (answer.kind === "ask") return { shown: false, ask: { colour: answer.colour, options: answer.options }, say: answer.say };
    return { shown: false, say: answer.say };
  });

  app.post<{ Body: unknown }>("/open/without", async (request, reply) => {
    if (shut()) return reply.code(423).send({ error: lockedSay });
    if (refusedToGuests(request.caller)) return reply.code(409).send({ error: guestSay });
    const body = isObject(request.body) ? request.body : {};
    if (typeof body.said !== "string" || body.said.trim() === "" || body.said.length > 120) return reply.code(400).send(withoutShape);
    const answer = openNow() === null ? null : await options.without?.(body.said);
    return answer === null || answer === undefined ? reply.code(404).send({ error: nothingOpen }) : answer;
  });

  app.delete("/open", async (request, reply) => {
    const open = openNow();
    const kept = open !== null && walk.place()?.source.what === "walk" && isKept(open.guide);
    const closed = open === null ? null : walk.close(byOf(request.caller));
    if (open === null || closed === null) return reply.code(404).send({ error: nothingOpen });
    return { open: null, say: !kept || open.step === open.of ? closed.say : `${closed.say} ${carryOnHint}` };
  });
};
