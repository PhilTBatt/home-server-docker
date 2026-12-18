import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { saveAtomically } from "../auth/sessions.js";
import { fromJarvis } from "../../caller.js";
import { cleanText } from "../deals/source.js";
import { changedSkips, dueNow, missedToday, readKeptStart, readSkipAsk, readStartAsk, readTurnAsk, skipsFrom, stampOf, turnsOf, type KeptStart, type OfficeOn, type SkipAsk, type Start, type StartAsk, type Turn, type TurnAsk } from "./starts.js";

export type Routine = { id: string; name: string; steps: string[]; createdAt: string };
export type RoutineKept = Routine & { start?: KeptStart };
export type RoutineView = Routine & { start?: Start; next?: Turn | null; skipped?: Turn[]; missed?: string };
export type RoutineNext = Turn & { id: string; name: string };
export type RoutinesView = { most: number; mostSteps: number; offices: boolean; next: RoutineNext | null; routines: RoutineView[] };
export type RoutineAsk = { name: string; steps: string[] };
export type RoutineSaved = { saved: "new" | "replaced"; routine: RoutineView; startOff?: string } | { refused: string };
export type RoutineStarted = { routine: RoutineView } | { refused: string } | null;
export type RoutineDue = { id: string; name: string; day: string; at: string; held: string | null };
export type RoutineNote = (facts: Record<string, string | number>, line: string) => void;
export type Routines = {
  view(now?: Date): Promise<RoutinesView>;
  save(asked: RoutineAsk, at: Date, startStays?: boolean): Promise<RoutineSaved>;
  remove(id: string): Promise<Routine | null>;
  start(id: string, asked: StartAsk, now: Date): Promise<RoutineStarted>;
  skip(id: string, asked: SkipAsk, now: Date): Promise<RoutineStarted>;
  due(now: Date): Promise<RoutineDue | null>;
  began(id: string, turn: TurnAsk, now: Date): Promise<{ routine: Routine } | { refused: string } | null>;
};

export const routinesFile = "/data/routines.json";
export const mostRoutines = 20;
export const mostSteps = 5;
export const nameLeast = 2;
export const nameMost = 40;
export const stepLeast = 2;
export const stepMost = 100;
export const routineFileMostBytes = 64 * 1024;
export const idPattern = /^[0-9a-f]{8}$/;

export const routinesOff = { error: "Routines are switched off: set ROUTINES to on in api/.env" };
export const routinesGuest = { error: "Routines can't be seen or changed in guest mode" };
export const routineShape = { error: `Send { name, steps }: name ${nameLeast} to ${nameMost} characters, and 1 to ${mostSteps} steps of ${stepLeast} to ${stepMost} characters, each a short thing you'd say to Jarvis` };
export const routineNotSaved = { error: "The routines couldn't be saved" };
export const routineFileBad = { error: "The routines' file can't be read, so nothing is saved or removed until /data/routines.json is fixed or removed" };
export const routineBadId = { error: "id must be a routine's id from GET /routines" };
export const routineMissing = { error: "No routine with that id" };
export const startShape = { error: "Send { days, at }: days is daily, weekdays or office, and at a time like 08:20. Or send { days: \"never\" }" };
export const startYours = { error: "Only Phil sets when a routine starts itself, on the phone" };
export const startNotJarvis = { error: "Only Jarvis starts a routine that's due" };
export const skipShape = { error: "Send { day, skip }: day is a date like 2026-12-18, and skip is true or false" };
export const turnShape = { error: "Send { day, at }, as GET /routines/due gave them" };
export const noOffices = "Office days aren't set, so set OFFICE_DAYS in api/.env first, like tue,thu";
export const notATurn = "It isn't due to start then, or that time has gone";
export const tooManySkips = "That's as many as can be skipped at once: set it to never instead";
export const notDueNow = "It isn't due now: it was skipped, changed, started already, or its ten minutes are up";
export const startOffWords = "It doesn't start itself any more, since its steps changed: Phil sets that again on the phone's Routines card";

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

export function readRoutineFile(text: string): RoutineKept[] | null {
  if (Buffer.byteLength(text, "utf8") > routineFileMostBytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(parsed) || !Array.isArray(parsed.routines) || parsed.routines.length > mostRoutines) return null;
  const routines: RoutineKept[] = [];
  for (const item of parsed.routines) {
    if (!isObject(item) || typeof item.id !== "string" || !idPattern.test(item.id) || typeof item.createdAt !== "string" || !atPattern.test(item.createdAt)) return null;
    const asked = readRoutineAsk({ name: item.name, steps: item.steps });
    const start = item.start === undefined ? undefined : readKeptStart(item.start);
    if (asked === null || start === null) return null;
    routines.push({ id: item.id, name: asked.name, steps: asked.steps, createdAt: item.createdAt, ...(start === undefined ? {} : { start }) });
  }
  return routines;
}

export class RoutineFileBad extends Error {
  constructor() {
    super("the routines' file is bad");
  }
}

function plainly({ id, name, steps, createdAt }: RoutineKept): Routine {
  return { id, name, steps, createdAt };
}

export function createRoutines(options: { file?: string; note?: RoutineNote; save?: (file: string, text: string) => Promise<void>; makeId?: () => string; office?: (now: Date) => OfficeOn; held?: (now: Date) => string | null } = {}): Routines {
  const file = options.file ?? routinesFile;
  const makeId = options.makeId ?? (() => randomBytes(4).toString("hex"));
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let list: RoutineKept[] | null = null;
  const noted = new Set<string>();
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const write = (next: RoutineKept[]) => save(file, `${JSON.stringify({ routines: next })}\n`);
  const loaded = async (): Promise<RoutineKept[]> => {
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
  const officeOn = (now: Date): OfficeOn | null => options.office?.(now) ?? null;
  const shown = (one: RoutineKept, now: Date): RoutineView => {
    if (one.start === undefined) return plainly(one);
    const missed = missedToday(one.start, now, officeOn(now));
    return { ...plainly(one), start: { days: one.start.days, at: one.start.at }, ...turnsOf(one.start, now, officeOn(now)), ...(missed === null ? {} : { missed }) };
  };
  const keep = async (before: RoutineKept[], id: string, start: KeptStart | undefined): Promise<RoutineKept> => {
    const after = before.map((one) => (one.id === id ? { ...plainly(one), ...(start === undefined ? {} : { start }) } : one));
    await write(after);
    list = after;
    return after.find((one) => one.id === id) as RoutineKept;
  };
  const found = async (id: string): Promise<{ before: RoutineKept[]; one: RoutineKept | undefined }> => {
    const before = await loaded();
    if (bad) throw new RoutineFileBad();
    return { before, one: before.find((each) => each.id === id) };
  };
  return {
    view(now = new Date()) {
      return inTurn(async () => {
        const routines = (await loaded()).map((one) => shown(one, now));
        const next = routines.flatMap((one) => (one.next ? [{ id: one.id, name: one.name, ...one.next }] : [])).sort((one, other) => `${one.day} ${one.at}`.localeCompare(`${other.day} ${other.at}`))[0] ?? null;
        return { most: mostRoutines, mostSteps, offices: options.office !== undefined, next, routines };
      });
    },
    start(id, asked, now) {
      return inTurn(async () => {
        const { before, one } = await found(id);
        if (one === undefined) return null;
        if (asked.days === "office" && options.office === undefined) return { refused: noOffices };
        if (asked.days === "never" ? one.start === undefined : one.start?.days === asked.days && one.start.at === asked.at) return { routine: shown(one, now) };
        const kept = await keep(before, id, asked.days === "never" ? undefined : { days: asked.days, at: asked.at, done: stampOf(now), skip: [] });
        options.note?.({ event: "start set", id, days: asked.days }, asked.days === "never" ? "a routine doesn't start itself any more" : "a routine starts itself now");
        return { routine: shown(kept, now) };
      });
    },
    skip(id, asked, now) {
      return inTurn(async () => {
        const { before, one } = await found(id);
        if (one === undefined) return null;
        if (one.start === undefined) return { refused: notATurn };
        const skip = changedSkips(one.start, asked, now, officeOn(now));
        if (typeof skip === "string") return { refused: skip === "too many" ? tooManySkips : notATurn };
        const kept = await keep(before, id, { ...one.start, skip });
        options.note?.({ event: asked.skip ? "start skipped" : "start put back", id, day: asked.day }, asked.skip ? "a routine's start was skipped" : "a routine's skipped start was put back");
        return { routine: shown(kept, now) };
      });
    },
    due(now) {
      return inTurn(async () => {
        const started = (await loaded()).filter((one): one is RoutineKept & { start: KeptStart } => one.start !== undefined);
        for (const one of started) {
          const missed = missedToday(one.start, now, officeOn(now));
          const key = `${one.id} ${stampOf(now).slice(0, 10)} ${missed}`;
          if (missed === null || noted.has(key)) continue;
          noted.add(key);
          options.note?.({ event: "start missed", id: one.id, at: missed }, "a routine that was due didn't start, and its time is up");
        }
        const due = started.flatMap((one) => {
          const turn = dueNow(one.start, now, officeOn(now));
          return turn === null ? [] : [{ id: one.id, name: one.name, ...turn }];
        });
        const first = due.sort((one, other) => one.at.localeCompare(other.at))[0];
        return first === undefined ? null : { ...first, held: options.held?.(now) ?? null };
      });
    },
    began(id, turn, now) {
      return inTurn(async () => {
        const { before, one } = await found(id);
        if (one === undefined) return null;
        const due = one.start === undefined ? null : dueNow(one.start, now, officeOn(now));
        if (one.start === undefined || due === null || due.day !== turn.day || due.at !== turn.at) return { refused: notDueNow };
        const held = options.held?.(now) ?? null;
        if (held !== null) return { refused: `It's held: ${held}` };
        await keep(before, id, { ...one.start, done: `${due.day} ${due.at}`, skip: skipsFrom(one.start, now) });
        options.note?.({ event: "started itself", id, at: due.at, steps: one.steps.length }, "a routine started itself");
        return { routine: plainly(one) };
      });
    },
    save(asked, at, startStays = true) {
      return inTurn(async () => {
        const before = await loaded();
        if (bad) throw new RoutineFileBad();
        const same = before.find((one) => sameName(one.name, asked.name));
        if (same === undefined && before.length >= mostRoutines) return { refused: `${mostRoutines} routines are already saved, the most at once: remove one first` };
        let id = same?.id ?? makeId();
        while (!idPattern.test(id) || (same === undefined && before.some((one) => one.id === id))) id = randomBytes(4).toString("hex");
        const sameSteps = same?.steps.length === asked.steps.length && same.steps.every((step, index) => step === asked.steps[index]);
        const start = startStays || sameSteps ? same?.start : undefined;
        const routine: RoutineKept = { id, name: asked.name, steps: asked.steps, createdAt: at.toISOString(), ...(start === undefined ? {} : { start }) };
        const after = same === undefined ? [...before, routine] : before.map((one) => (one.id === same.id ? routine : one));
        await write(after);
        list = after;
        options.note?.({ event: same === undefined ? "saved" : "replaced", id, steps: routine.steps.length, routines: after.length }, same === undefined ? "a routine was saved" : "a routine was replaced");
        return { saved: same === undefined ? "new" : "replaced", routine: shown(routine, at), ...(same?.start !== undefined && start === undefined ? { startOff: startOffWords } : {}) };
      });
    },
    remove(id) {
      return inTurn(async () => {
        const before = await loaded();
        if (bad) throw new RoutineFileBad();
        const gone = before.find((one) => one.id === id);
        if (gone === undefined) return null;
        const after = before.filter((one) => one.id !== id);
        await write(after);
        list = after;
        options.note?.({ event: "removed", id, routines: after.length }, "a routine was removed");
        return plainly(gone);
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

  app.get("/", { logLevel: "warn" }, async (_request, reply) => reply.header("cache-control", "no-store").send(await (options.routines as Routines).view(now())));

  app.get("/due", { logLevel: "warn" }, async (_request, reply) => reply.header("cache-control", "no-store").send({ due: await (options.routines as Routines).due(now()) }));

  const changed = async (reply: FastifyReply, work: () => Promise<{ routine: RoutineView } | { refused: string } | null>) => {
    let done;
    try {
      done = await work();
    } catch (error) {
      if (error instanceof RoutineFileBad) return reply.code(409).send(routineFileBad);
      app.log.warn({ routines: { event: "not saved" } }, "a routine's start couldn't be saved");
      return reply.code(500).send(routineNotSaved);
    }
    if (done === null) return reply.code(404).send(routineMissing);
    return "refused" in done ? reply.code(409).send({ error: done.refused }) : done;
  };

  app.put<{ Params: { id: string } }>("/:id/start", { bodyLimit: 1024 }, async (request, reply) => {
    if (request.caller !== "login" && request.caller !== "hub") return reply.code(403).send(startYours);
    const asked = readStartAsk(request.body);
    if (!idPattern.test(request.params.id) || asked === null) return reply.code(400).send(asked === null ? startShape : routineBadId);
    return changed(reply, () => (options.routines as Routines).start(request.params.id, asked, now()));
  });

  app.post<{ Params: { id: string } }>("/:id/skip", { bodyLimit: 1024 }, async (request, reply) => {
    const asked = readSkipAsk(request.body);
    if (!idPattern.test(request.params.id) || asked === null) return reply.code(400).send(asked === null ? skipShape : routineBadId);
    return changed(reply, () => (options.routines as Routines).skip(request.params.id, asked, now()));
  });

  app.post<{ Params: { id: string } }>("/:id/started", { bodyLimit: 1024 }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(startNotJarvis);
    const turn = readTurnAsk(request.body);
    if (!idPattern.test(request.params.id) || turn === null) return reply.code(400).send(turn === null ? turnShape : routineBadId);
    return changed(reply, () => (options.routines as Routines).began(request.params.id, turn, now()));
  });

  app.post("/", { bodyLimit: 2048 }, async (request, reply) => {
    const asked = readRoutineAsk(request.body);
    if (asked === null) return reply.code(400).send(routineShape);
    let done;
    try {
      done = await (options.routines as Routines).save(asked, now(), request.caller === "login");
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
