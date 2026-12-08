import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { FastifyPluginAsync } from "fastify";
import { saveAtomically } from "../auth/sessions.js";
import { cleanText } from "../deals/source.js";

export type Routine = { id: string; name: string; steps: string[]; createdAt: string };
export type RoutinesView = { most: number; mostSteps: number; routines: Routine[] };
export type RoutineAsk = { name: string; steps: string[] };
export type RoutineSaved = { saved: "new" | "replaced"; routine: Routine } | { refused: string };
export type RoutineNote = (facts: Record<string, string | number>, line: string) => void;
export type Routines = { view(): Promise<RoutinesView>; save(asked: RoutineAsk, at: Date): Promise<RoutineSaved>; remove(id: string): Promise<Routine | null> };

export const routinesFile = "/data/routines.json";
export const mostRoutines = 20;
export const mostSteps = 5;
export const nameLeast = 2;
export const nameMost = 40;
export const stepLeast = 2;
export const stepMost = 100;
export const routineFileMostBytes = 32 * 1024;
export const idPattern = /^[0-9a-f]{8}$/;

export const routinesOff = { error: "Routines are switched off: set ROUTINES to on in api/.env" };
export const routinesGuest = { error: "Routines can't be seen or changed in guest mode" };
export const routineShape = { error: `Send { name, steps }: name ${nameLeast} to ${nameMost} characters, and 1 to ${mostSteps} steps of ${stepLeast} to ${stepMost} characters, each a short thing you'd say to Jarvis` };
export const routineNotSaved = { error: "The routines couldn't be saved" };
export const routineFileBad = { error: "The routines' file can't be read, so nothing is saved or removed until /data/routines.json is fixed or removed" };
export const routineBadId = { error: "id must be a routine's id from GET /routines" };
export const routineMissing = { error: "No routine with that id" };

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function plainOf(value: unknown, least: number, most: number): string | null {
  if (typeof value !== "string") return null;
  const text = cleanText(value, most + 1).replace(/\s+/g, " ").trim();
  const length = [...text].length;
  return length < least || length > most ? null : text;
}

export function sameName(one: string, other: string): boolean {
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, "").replace(/\s+/g, " ").trim();
  return plain(one) === plain(other);
}

export function readRoutineAsk(body: unknown): RoutineAsk | null {
  if (!isObject(body) || Object.keys(body).sort().join(",") !== "name,steps" || !Array.isArray(body.steps)) return null;
  const name = plainOf(body.name, nameLeast, nameMost);
  if (name === null || body.steps.length < 1 || body.steps.length > mostSteps) return null;
  const steps = body.steps.map((step) => plainOf(step, stepLeast, stepMost));
  return steps.every((step): step is string => step !== null) ? { name, steps } : null;
}

export function readRoutineFile(text: string): Routine[] | null {
  if (Buffer.byteLength(text, "utf8") > routineFileMostBytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(parsed) || !Array.isArray(parsed.routines) || parsed.routines.length > mostRoutines) return null;
  const routines: Routine[] = [];
  for (const item of parsed.routines) {
    if (!isObject(item) || typeof item.id !== "string" || !idPattern.test(item.id) || typeof item.createdAt !== "string" || !atPattern.test(item.createdAt)) return null;
    const asked = readRoutineAsk({ name: item.name, steps: item.steps });
    if (asked === null) return null;
    routines.push({ id: item.id, name: asked.name, steps: asked.steps, createdAt: item.createdAt });
  }
  return routines;
}

export class RoutineFileBad extends Error {
  constructor() {
    super("the routines' file is bad");
  }
}

export function createRoutines(options: { file?: string; note?: RoutineNote; save?: (file: string, text: string) => Promise<void>; makeId?: () => string } = {}): Routines {
  const file = options.file ?? routinesFile;
  const makeId = options.makeId ?? (() => randomBytes(4).toString("hex"));
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let list: Routine[] | null = null;
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const write = (next: Routine[]) => save(file, `${JSON.stringify({ routines: next })}\n`);
  const loaded = async (): Promise<Routine[]> => {
    if (list !== null) return list;
    let text: string | null = null;
    let unreadable = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = text === null ? [] : readRoutineFile(text);
    if (unreadable || read === null) {
      if (!bad) options.note?.({ event: unreadable ? "unreadable" : "bad file" }, "the routines couldn't be read, so none run and none can be saved until the file is fixed");
      bad = true;
      return [];
    }
    bad = false;
    list = read;
    options.note?.({ event: "loaded", routines: read.length }, "the routines were read");
    return list;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  return {
    view() {
      return inTurn(async () => ({ most: mostRoutines, mostSteps, routines: await loaded() }));
    },
    save(asked, at) {
      return inTurn(async () => {
        const before = await loaded();
        if (bad) throw new RoutineFileBad();
        const same = before.find((one) => sameName(one.name, asked.name));
        if (same === undefined && before.length >= mostRoutines) return { refused: `${mostRoutines} routines are already saved, the most at once: remove one first` };
        let id = same?.id ?? makeId();
        while (!idPattern.test(id) || (same === undefined && before.some((one) => one.id === id))) id = randomBytes(4).toString("hex");
        const routine: Routine = { id, name: asked.name, steps: asked.steps, createdAt: at.toISOString() };
        const after = same === undefined ? [...before, routine] : before.map((one) => (one.id === same.id ? routine : one));
        await write(after);
        list = after;
        options.note?.({ event: same === undefined ? "saved" : "replaced", id, steps: routine.steps.length, routines: after.length }, same === undefined ? "a routine was saved" : "a routine was replaced");
        return { saved: same === undefined ? "new" : "replaced", routine };
      });
    },
    remove(id) {
      return inTurn(async () => {
        const before = await loaded();
        if (bad) throw new RoutineFileBad();
        const found = before.find((one) => one.id === id);
        if (found === undefined) return null;
        const after = before.filter((one) => one.id !== id);
        await write(after);
        list = after;
        options.note?.({ event: "removed", id, routines: after.length }, "a routine was removed");
        return found;
      });
    },
  };
}

export const routineRoutes: FastifyPluginAsync<{ routines?: Routines; guest: () => boolean; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());

  app.addHook("preHandler", async (_request, reply) => {
    if (options.routines === undefined) return reply.code(404).send(routinesOff);
    if (options.guest()) return reply.code(403).send(routinesGuest);
  });

  app.get("/", async (_request, reply) => reply.header("cache-control", "no-store").send(await (options.routines as Routines).view()));

  app.post("/", { bodyLimit: 2048 }, async (request, reply) => {
    const asked = readRoutineAsk(request.body);
    if (asked === null) return reply.code(400).send(routineShape);
    let done;
    try {
      done = await (options.routines as Routines).save(asked, now());
    } catch (error) {
      if (error instanceof RoutineFileBad) return reply.code(409).send(routineFileBad);
      app.log.warn({ routines: { event: "not saved" } }, "a routine couldn't be saved");
      return reply.code(500).send(routineNotSaved);
    }
    if ("refused" in done) return reply.code(409).send({ error: done.refused });
    return reply.code(done.saved === "new" ? 201 : 200).send(done);
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (!idPattern.test(request.params.id)) return reply.code(400).send(routineBadId);
    let gone;
    try {
      gone = await (options.routines as Routines).remove(request.params.id);
    } catch (error) {
      if (error instanceof RoutineFileBad) return reply.code(409).send(routineFileBad);
      app.log.warn({ routines: { event: "not saved" } }, "a routine couldn't be removed");
      return reply.code(500).send(routineNotSaved);
    }
    if (gone === null) return reply.code(404).send(routineMissing);
    return { removed: gone };
  });
};
