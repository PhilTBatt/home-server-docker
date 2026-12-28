import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { phoneTap } from "../printer/routes.js";
import { isKind, makingIdPattern, makingNamed, mostLinks, mostMakingName, mostMakingNotes, mostMakings, readLink, readName, readNotes, wordsOf, type LinkDraft, type Making, type MakingEdit, type MakingResult, type MakingStore, type MakingWhy } from "./making.js";
import { readNextText } from "./next.js";
import { lastWorkedOn, newestFirst, thingKinds, thingsOf, unreadKinds, workedOnKinds, type KindThing, type Thing, type ThingKind, type ThingReads } from "./things.js";
import { projectsCaps } from "./types.js";

export const makingCallers = { error: "What you're making is read from your phone, with the hub's token or with Jarvis's, never by the wall or any other token" };
export const makingFromPhone = { error: "Only the phone's own login, from the hub's own page, starts, changes or deletes a project; Jarvis and Claude Code may only add a thing to one, or start one you've named" };
export const makingLocked = { error: "The hub's locked down, so what you're making isn't read or changed until that's undone" };
export const makingGuest = { error: "The hub's in guest mode, so what you're making stays as it is until that's off" };
export const makingNoSuch = { error: "There's no project with that id" };
export const makingNoLink = { error: "That isn't in this project" };
export const makingDamaged = { error: "What you're making can't be read, so nothing is saved until api/data/projects/making.json is fixed or forgotten on the privacy page" };
export const makingNotSaved = { error: "That couldn't be saved" };
export const makingFull = { error: `There's room for ${mostMakings} projects: delete one first` };
export const makingLinksFull = { error: `A project holds up to ${mostLinks} things: take one out first` };
export const makingSameName = { error: "There's already a project with that name" };
export const makingNameShape = { error: `Give it a name of 1 to ${mostMakingName} characters` };
export const makingEditShape = { error: `Send any of name (1 to ${mostMakingName} characters), next (up to ${projectsCaps.next}, or null) and notes (up to ${mostMakingNotes})` };
export const makingLinkShape = { error: `Send { project, kind, id, name }: project is its id or its name, kind is one of ${thingKinds.join(", ")}, id is up to 80 of a to z, 0 to 9, dot, dash, underscore and slash, and name is what the thing's called` };
export const makingAddShape = { error: "Send { project, what }: project is its name, and what is the name of the thing, or null for what's on the workbench or was last worked on. With start: true a project by that name is started if there isn't one, and what may be left out" };
export const makingThingsShape = { error: `Ask for ?kind= one of ${thingKinds.join(", ")}` };
export const makingNoThing = { error: "There's nothing on the workbench or worked on lately to add" };

const listNames: Readonly<Record<ThingKind, string>> = { "design": "designs", "robot": "robots", "circuit": "circuits", "pc": "PC builds", "model": "models", "print": "past prints", "to-print": "print list", "log": "Log", "repo": "code on GitHub" };

export function makingUnread(what: string, kinds: readonly ThingKind[]): { error: string } {
  const names = kinds.map((kind) => listNames[kind]);
  return { error: `Nothing the hub can read is ${what}, but your ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]} can't be read just now` };
}

export const mostThings = 200;
export const mostNamed = 6;
const kindWords: Readonly<Record<ThingKind, readonly string[]>> = { "design": ["design"], "robot": ["robot"], "circuit": ["circuit", "board"], "pc": ["pc", "computer", "build"], "model": ["model"], "print": ["print"], "to-print": [], "log": ["log", "entry"], "repo": ["repo", "code"] };
const lookedIn: readonly ThingKind[] = ["circuit", "pc", "design", "robot", "model", "print", "log", "to-print", "repo"];

export type ShownLink = Making["links"][number] & { here: boolean | null; now?: true };
export type ShownMaking = Omit<Making, "links"> & { links: ShownLink[] };
export type MakingRouteOptions = { store: MakingStore; reads: ThingReads; onBench: () => Promise<KindLink | null>; guest: () => boolean; locked: () => boolean; origins: readonly string[]; now?: () => number; log?: (facts: Record<string, string | number>) => void };
type KindLink = LinkDraft;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function shown(projects: readonly Making[], reads: ThingReads): Promise<ShownMaking[]> {
  const kinds = [...new Set(projects.flatMap((one) => one.links.map((link) => link.kind)))];
  const now = new Map(await Promise.all(kinds.map(async (kind) => [kind, await thingsOf(reads, kind)] as const)));
  const found = (kind: ThingKind, id: string): Thing | null | undefined => {
    const things = now.get(kind);
    return things === null || things === undefined ? null : things.find((one) => one.id === id);
  };
  return projects.map((project) => ({
    ...project,
    links: project.links.map((link) => {
      const thing = found(link.kind, link.id);
      return { ...link, name: thing?.name ?? link.name, here: thing === null ? null : thing !== undefined, ...(thing?.now === true ? { now: true as const } : {}) };
    }),
  }));
}

export async function thingNamed(reads: ThingReads, said: string): Promise<KindThing | "none" | KindThing[]> {
  const asked = wordsOf(said).filter((one, index) => !(index === 0 && /^(?:the|my|our|a|an)$/.test(one)));
  if (asked.length === 0) return "none";
  const all = (await Promise.all(lookedIn.map(async (kind) => ((await thingsOf(reads, kind)) ?? []).map((one) => ({ kind, ...one }))))).flat();
  const exact = all.filter((one) => wordsOf(one.name).join(" ") === asked.join(" "));
  const some = exact.length > 0 ? exact : all.filter((one) => {
    const name = wordsOf(one.name);
    return asked.every((word) => name.includes(word) || kindWords[one.kind].includes(word));
  });
  if (some.length === 0) return "none";
  const named = new Map<string, KindThing>();
  for (const one of newestFirst(some)) {
    const key = asked.every((word) => kindWords[one.kind].includes(word)) ? one.kind : `${one.kind} ${wordsOf(one.name).join(" ")}`;
    if (!named.has(key)) named.set(key, one);
  }
  const left = [...named.values()];
  return left.length === 1 ? (left[0] as KindThing) : left;
}

export function startName(said: string): string | null {
  const name = said.trim().replace(/^(?:the|my|our|an?)\s+(?=\S)/i, "").replace(/(?<=\S)\s+project$/i, "");
  return readName(`${name.charAt(0).toUpperCase()}${name.slice(1)}`);
}

function refusal(why: MakingWhy, full: { error: string }, none: { error: string }): [number, { error: string }] {
  if (why === "none") return [404, none];
  if (why === "not kept") return [500, makingNotSaved];
  return [409, why === "damaged" ? makingDamaged : why === "full" ? full : makingSameName];
}

export const makingRoutes: FastifyPluginAsync<MakingRouteOptions> = async (app, options) => {
  const { store } = options;
  const now = options.now ?? (() => Date.now());
  const adders = new Set(["POST /projects/making/links", "POST /projects/making/add"]);

  app.addHook("preHandler", async (request, reply) => {
    const { caller } = request;
    if (caller !== "login" && caller !== "hub" && caller !== "jarvis") return reply.code(403).send(makingCallers);
    if (request.method !== "GET") {
      const adding = adders.has(`${request.method} ${request.routeOptions.url ?? ""}`) && caller !== "login";
      if (!adding && !phoneTap(request, options.origins)) return reply.code(403).send(makingFromPhone);
    }
    if (options.locked()) return reply.code(423).send(makingLocked);
    if (request.method !== "GET" && options.guest()) return reply.code(409).send(makingGuest);
    reply.header("cache-control", "no-store");
    await store.load();
  });

  const one = async (project: Making): Promise<ShownMaking> => (await shown([project], options.reads))[0] as ShownMaking;
  const answer = async <T>(reply: FastifyReply, done: MakingResult<T>, say: (value: T) => Promise<unknown>, code = 200, full = makingFull, none = makingNoSuch): Promise<unknown> => {
    if (done.ok) return reply.code(code).send(await say(done.value));
    const [status, body] = refusal(done.why, full, none);
    return reply.code(status).send(body);
  };
  const note = (event: string, facts: Record<string, string | number> = {}) => options.log?.({ event, ...facts });
  const add = async (reply: FastifyReply, project: Making, link: LinkDraft): Promise<unknown> => {
    const done = await store.link(project.id, link, new Date(now()));
    if (done.ok) note(done.value.again ? "already there" : "added", { kind: link.kind });
    return answer(reply, done, async ({ project: kept, again }) => ({ project: await one(kept), added: { kind: link.kind, id: link.id, name: link.name }, again }), done.ok && !done.value.again ? 201 : 200, makingLinksFull);
  };

  app.get("/", async () => {
    const most = { projects: mostMakings, links: mostLinks, name: mostMakingName, next: projectsCaps.next, notes: mostMakingNotes };
    if (options.guest()) return { guest: true, damaged: false, projects: [], most };
    return { guest: false, damaged: store.damaged(), projects: await shown(store.list(), options.reads), most };
  });

  app.get<{ Querystring: { kind?: string } }>("/things", async (request, reply) => {
    const { kind } = request.query;
    if (!isKind(kind)) return reply.code(400).send(makingThingsShape);
    if (options.guest()) return { guest: true, kind, things: [], more: 0, off: false };
    const things = await thingsOf(options.reads, kind);
    return { guest: false, kind, things: (things ?? []).slice(0, mostThings), more: Math.max(0, (things?.length ?? 0) - mostThings), off: things === null };
  });

  app.post("/", { bodyLimit: 4096 }, async (request, reply) => {
    const body = isObject(request.body) ? request.body : {};
    const name = readName(body.name);
    if (name === null) return reply.code(400).send(makingNameShape);
    const link = body.thing === undefined || body.thing === null ? null : isObject(body.thing) ? readLink(body.thing) : undefined;
    if (link === undefined || (link === null && body.thing !== undefined && body.thing !== null)) return reply.code(400).send(makingLinkShape);
    const done = await store.add(name, link, new Date(now()));
    if (done.ok) note("started");
    return answer(reply, done, async (project) => ({ project: await one(project) }), 201);
  });

  app.put<{ Params: { id: string } }>("/:id", { bodyLimit: 32 * 1024 }, async (request, reply) => {
    const body = isObject(request.body) ? request.body : {};
    const keys = Object.keys(body);
    const edit: MakingEdit = {};
    if (body.name !== undefined) edit.name = readName(body.name) ?? "";
    if (body.next !== undefined) edit.next = readNextText(body.next);
    if (body.notes !== undefined) edit.notes = readNotes(body.notes) ?? undefined;
    const wrong = keys.length === 0 || keys.some((key) => !["name", "next", "notes"].includes(key)) || edit.name === "" || ("next" in edit && edit.next === undefined) || ("notes" in edit && edit.notes === undefined);
    if (wrong) return reply.code(400).send(makingEditShape);
    const done = makingIdPattern.test(request.params.id) ? await store.edit(request.params.id, edit, new Date(now())) : ({ ok: false, why: "none" } as const);
    if (done.ok) note("changed");
    return answer(reply, done, async (project) => ({ project: await one(project) }));
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    const done = await store.remove(request.params.id);
    if (done.ok) note("deleted");
    return answer(reply, done, async () => ({ removed: request.params.id }));
  });

  app.post("/links", { bodyLimit: 4096 }, async (request, reply) => {
    const body = isObject(request.body) ? request.body : {};
    const link = readLink(body);
    if (link === null || typeof body.project !== "string" || body.project.length > 200) return reply.code(400).send(makingLinkShape);
    const project = makingNamed(store.list(), body.project);
    if (project === "none" || Array.isArray(project)) return missing(reply, project);
    return add(reply, project, link);
  });

  app.post("/links/remove", { bodyLimit: 4096 }, async (request: FastifyRequest, reply) => {
    const body = isObject(request.body) ? request.body : {};
    if (typeof body.project !== "string" || !makingIdPattern.test(body.project) || !isKind(body.kind) || typeof body.id !== "string") return reply.code(400).send(makingLinkShape);
    const done = await store.unlink(body.project, { kind: body.kind, id: body.id }, new Date(now()));
    if (done.ok) note("taken out", { kind: body.kind });
    return answer(reply, done, async (project) => ({ project: await one(project) }), 200, makingFull, makingNoLink);
  });

  app.post("/add", { bodyLimit: 4096 }, async (request, reply) => {
    const body = isObject(request.body) ? request.body : {};
    const { project: said, what, start } = body;
    const asked = Object.keys(body).every((key) => ["project", "what", "start"].includes(key)) && typeof said === "string" && said.trim() !== "" && said.length <= 200 && (what === undefined || what === null || (typeof what === "string" && what.trim() !== "" && what.length <= 200)) && (start === undefined || typeof start === "boolean") && !(what === undefined && start !== true);
    if (!asked) return reply.code(400).send(makingAddShape);
    const project = makingNamed(store.list(), said as string, start === true);
    let link: LinkDraft | null = null;
    if (what !== undefined) {
      if (project !== "none" && Array.isArray(project)) return missing(reply, project);
      if (project === "none" && start !== true) return missing(reply, project);
      const thing = what === null ? ((await options.onBench().catch(() => null)) ?? (await lastWorkedOn(options.reads))) : await thingNamed(options.reads, what as string);
      if (thing === null || thing === "none") {
        const unread = await unreadKinds(options.reads, thing === null ? workedOnKinds : lookedIn);
        if (unread.length > 0) return reply.code(409).send(makingUnread(thing === null ? "on the workbench or worked on lately" : "called that", unread));
        return reply.code(404).send(thing === null ? makingNoThing : { error: "Nothing you've made is called that" });
      }
      if (Array.isArray(thing)) return reply.code(409).send({ error: "More than one thing you've made fits that", things: thing.slice(0, mostNamed).map((one) => ({ kind: one.kind, name: one.name })) });
      link = readLink({ kind: thing.kind, id: thing.id, name: thing.name });
      if (link === null) return reply.code(404).send(makingNoThing);
    }
    if (project !== "none" && !Array.isArray(project)) return link === null ? { project: await one(project), added: null, again: true } : add(reply, project, link);
    if (Array.isArray(project)) return missing(reply, project);
    const name = startName(said as string);
    if (name === null) return reply.code(400).send(makingNameShape);
    const done = await store.add(name, link, new Date(now()));
    if (done.ok) note("started");
    return answer(reply, done, async (made) => ({ project: await one(made), added: link, again: false, started: true }), 201);
  });

  function missing(reply: FastifyReply, project: "none" | Making[]): unknown {
    const names = (project === "none" ? store.list() : project).slice(0, mostNamed).map((one) => one.name);
    return project === "none" ? reply.code(404).send({ error: "There's no project by that name", projects: names }) : reply.code(409).send({ error: "More than one project fits that name", projects: names });
  }
};
