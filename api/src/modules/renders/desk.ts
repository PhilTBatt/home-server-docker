import type { LibraryModel, ModelLibrary } from "../modellibrary/library.js";
import { cutWhole } from "../../unseen.js";
import { renderFrames, type Blender, type BlenderFailure, type RenderKind } from "./blender.js";
import { modelBody } from "./model-body.js";
import type { RenderRecord, RenderStore } from "./store.js";

export const settleMs = 3_000;
export const sweepMs = 2_000;
export const runningKeptMs = 15_000;
export const progressKeptMs = 1_000;
export const failureShownMs = 24 * 60 * 60_000;
export const newsKept = 5;
export const saidTitleMost = 60;
export const plainColour = "#8c97a3";

export type RenderBy = "phone" | "jarvis" | "hub";
export type Closed = "guest" | "locked";
export type RenderFailure = BlenderFailure | "not read" | "not saved" | Closed;
export type RenderJob = { id: string; model: string; title: string; kind: RenderKind; by: RenderBy; started: string; done: number; of: number };
export type RenderFailed = { model: string; title: string; kind: RenderKind; says: string; at: string };
export type RenderNews = { seq: number; ended: "made" | "failed"; says: string };
export type RendersView = { running: boolean; job: RenderJob | null; failed: RenderFailed | null; renders: RenderRecord[] };
export type Asked = { job: RenderJob } | { refused: "making" | "stopped" | "no model" | "no models" | RenderFailure; kind: RenderKind };
export type RendersNews = { seq: number; quiet: boolean; news: RenderNews[] };
export type RendersNote = (facts: Record<string, string | number>, line: string) => void;
export type RenderDesk = {
  ask(asking: { kind: RenderKind; model: string | null }, by: RenderBy): Promise<Asked>;
  stop(): boolean;
  shut(why: Closed): void;
  view(): Promise<RendersView>;
  news(after: number): RendersNews;
  gone(model: string | null): Promise<void>;
  forget(): Promise<void>;
  close(): void;
};
export type RenderDeskOptions = {
  store: RenderStore;
  blender: Blender;
  library: Pick<ModelLibrary, "get" | "list" | "mesh" | "files">;
  modelUp?: () => Promise<string | null>;
  colours?: () => Promise<ReadonlyMap<string, string>>;
  show?: (id: string) => void;
  closed?: () => Closed | null;
  quiet?: () => boolean;
  note?: RendersNote;
  now?: () => number;
  makeId: () => string;
  settleMs?: number;
  sweepMs?: number;
};

export const failedBecause: Readonly<Record<RenderFailure, string>> = {
  "not running": "the picture maker isn't running",
  busy: "the picture maker was busy with another one",
  "no room": "the server's short of memory just now",
  "too big": "the model's file is too big for the picture maker",
  "bad model": "the model's shape couldn't be read",
  "too detailed": "the model is too detailed for the picture maker",
  "too slow": "it was taking too long, so it was stopped",
  "render failed": "Blender couldn't draw it",
  "cut off": "the picture maker stopped half way",
  "not read": "the model's file couldn't be read",
  "not saved": "it was made, but the hub couldn't save it",
  guest: "guests arrived, so it was stopped",
  locked: "the hub was locked down, so it was stopped",
};

const words: Readonly<Record<RenderKind, string>> = { still: "picture", turn: "film" };
const plainTitle = /^[\p{L}\p{N} ,.':()&+-]+$/u;

export function saidTitle(model: Pick<LibraryModel, "title" | "origin" | "remixOf">): string {
  const own = (model.origin === "own" || model.origin === "designed") && model.remixOf === null;
  const title = model.title.replace(/[‘’]/g, "'").replace(/[\s.?!]+$/, "");
  return own && plainTitle.test(title) ? cutWhole(title, saidTitleMost).trim() : "that model";
}

export function madeSays(kind: RenderKind, title: string): string {
  return `The ${words[kind]} of ${title} is ready.`;
}

export function failedSays(kind: RenderKind, why: RenderFailure, title?: string): string {
  return title === undefined ? `The ${words[kind]} couldn't be made: ${failedBecause[why]}.` : `I couldn't make the ${words[kind]} of ${title}: ${failedBecause[why]}.`;
}

type Work = { job: RenderJob; model: LibraryModel; stopper: AbortController; began: number; asking: boolean; refused: RenderFailure | null };
type Starting = { model: string | null; off: "stopped" | "no model" | Closed | null };
type Ended = "made" | "stopped" | RenderFailure;

export function createRenderDesk(options: RenderDeskOptions): RenderDesk {
  const { store, blender, library } = options;
  const clock = options.now ?? (() => Date.now());
  const closed = () => options.closed?.() ?? null;
  let work: Work | null = null;
  let starting: Starting | null = null;
  let failed: (RenderFailed & { ms: number }) | null = null;
  let seq = Math.floor(clock() / 1000);
  let news: (RenderNews & { model: string })[] = [];
  let sweeping: NodeJS.Timeout | undefined;
  let health: { at: number; is: Promise<boolean> } | null = null;
  let progressed = Number.NEGATIVE_INFINITY;

  const isRunning = (): Promise<boolean> => {
    const at = clock();
    if (health === null || at - health.at >= runningKeptMs || at < health.at) health = { at, is: blender.running() };
    return health.is;
  };
  const end = (mine: Work, ended: Ended, record?: RenderRecord): boolean => {
    if (work !== mine) return false;
    work = null;
    clearInterval(sweeping);
    mine.stopper.abort();
    const { job, model } = mine;
    const at = clock();
    if (ended === "not running") health = { at, is: Promise.resolve(false) };
    options.note?.({ event: "ended", job: job.id, kind: job.kind, by: job.by, ended, seconds: Math.round((at - mine.began) / 1000), ...(record === undefined ? {} : { render: record.id, bytes: record.bytes }) }, "a Blender picture ended");
    if (ended === "stopped") return true;
    if (mine.asking && ended !== "made") {
      mine.refused = ended;
      return true;
    }
    failed = ended === "made" ? null : { model: model.id, title: job.title, kind: job.kind, says: failedSays(job.kind, ended), at: new Date(at).toISOString(), ms: at };
    if (job.by !== "jarvis") return true;
    seq += 1;
    const says = ended === "made" ? madeSays(job.kind, saidTitle(model)) : failedSays(job.kind, ended, saidTitle(model));
    news = [...news, { seq, ended: ended === "made" ? ("made" as const) : ("failed" as const), says, model: model.id }].slice(-newsKept);
    if (record !== undefined) options.show?.(record.id);
    return true;
  };
  const sweep = () => {
    const why = closed();
    if (work !== null && why !== null) end(work, why);
  };
  const pick = async (asked: string | null): Promise<LibraryModel | null> => {
    if (asked !== null) return library.get(asked);
    const up = (await options.modelUp?.().catch(() => null)) ?? null;
    const shown = up === null ? null : await library.get(up);
    if (shown !== null) return shown;
    return (await library.list()).sort((a, b) => b.added.localeCompare(a.added))[0] ?? null;
  };
  const troubled = (mine: Work, event: "not read" | "not saved", error: unknown) => {
    if (work !== mine) return;
    options.note?.({ event, job: mine.job.id, model: mine.model.id, code: String((error as NodeJS.ErrnoException | null)?.code ?? "none") }, event === "not read" ? "a model couldn't be read for Blender" : "a Blender picture couldn't be kept");
    end(mine, event);
  };
  const callOff = (why: NonNullable<Starting["off"]>): boolean => {
    if (starting === null || starting.off !== null) return false;
    starting.off = why;
    return true;
  };
  const read = async (mine: Work) => {
    try {
      const colours = await options.colours?.().catch(() => null);
      return { found: colours?.get(mine.model.id) ?? plainColour, body: await modelBody(library, mine.model) };
    } catch (error) {
      troubled(mine, "not read", error);
      return null;
    }
  };
  const run = async (mine: Work): Promise<void> => {
    const { job, model } = mine;
    const given = await read(mine);
    if (given === null) return;
    const { found, body } = given;
    const on = () => work === mine && closed() === null;
    try {
      if ("failed" in body) return void end(mine, body.failed);
      if (!on()) {
        if (!Buffer.isBuffer(body.data)) body.data.destroy();
        return sweep();
      }
      const made = await blender.render(job.kind, body, /^#[0-9a-f]{6}$/i.test(found) ? found : plainColour, mine.stopper.signal);
      if (work !== mine) return;
      if ("failed" in made) return void end(mine, made.failed);
      const record = await store.add({ model: model.id, title: job.title, kind: job.kind, seconds: Math.round((clock() - mine.began) / 1000) }, made.data, on);
      if (record === null) return sweep();
      if (on()) return void end(mine, "made", record);
      await store.remove(record.id);
      sweep();
    } catch (error) {
      troubled(mine, "not saved", error);
    }
  };
  const shown = (job: RenderJob): RenderJob => ({ ...job });
  const follow = async (mine: Work): Promise<void> => {
    if (clock() - progressed < progressKeptMs) return;
    progressed = clock();
    const told = await blender.progress();
    if (told !== null && told.busy && told.of === mine.job.of) mine.job.done = Math.max(mine.job.done, Math.min(told.done, told.of));
  };
  const dropFor = (model: string | null) => {
    const its = (id: string) => model === null || id === model;
    if (work !== null && its(work.model.id)) end(work, "stopped");
    if (model === null) callOff("stopped");
    else if (starting?.model === model) callOff("no model");
    if (failed !== null && its(failed.model)) failed = null;
    news = news.filter((one) => !its(one.model));
  };

  return {
    async ask({ kind, model: wanted }, by) {
      if (work !== null || starting !== null) return { refused: "making", kind };
      const begun: Starting = { model: null, off: null };
      starting = begun;
      let mine: Work;
      try {
        const model = await pick(wanted);
        if (model === null) return { refused: wanted === null ? "no models" : "no model", kind };
        begun.model = model.id;
        await store.list();
        const now = await blender.progress();
        if (begun.off !== null) return { refused: begun.off, kind };
        if (now === null) return { refused: "not running", kind };
        if (now.busy) return { refused: "busy", kind };
        const why = closed();
        if (why !== null) return { refused: why, kind };
        const began = clock();
        mine = { job: { id: options.makeId(), model: model.id, title: model.title, kind, by, started: new Date(began).toISOString(), done: 0, of: renderFrames[kind] }, model, stopper: new AbortController(), began, asking: true, refused: null };
        work = mine;
        failed = null;
        progressed = Number.NEGATIVE_INFINITY;
        sweeping = setInterval(sweep, options.sweepMs ?? sweepMs);
        sweeping.unref();
      } finally {
        starting = null;
      }
      options.note?.({ event: "asked", job: mine.job.id, model: mine.model.id, kind, by }, "a Blender picture was asked for");
      const asked = mine;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          asked.asking = false;
          resolve();
        }, options.settleMs ?? settleMs);
        void run(asked).then(() => {
          clearTimeout(timer);
          resolve();
        });
      });
      return asked.refused === null ? { job: shown(asked.job) } : { refused: asked.refused, kind };
    },
    stop: () => (work === null ? callOff("stopped") : end(work, "stopped")),
    shut(why) {
      callOff(why);
      if (work !== null) end(work, why);
    },
    async view() {
      sweep();
      const renders = await store.list();
      if (work !== null) await follow(work);
      const running = work !== null || (await isRunning());
      if (failed !== null && clock() - failed.ms >= failureShownMs) failed = null;
      const told = failed === null ? null : { model: failed.model, title: failed.title, kind: failed.kind, says: failed.says, at: failed.at };
      return { running, job: work === null ? null : shown(work.job), failed: told, renders };
    },
    news: (after) => ({ seq, quiet: options.quiet?.() === true, news: news.filter((one) => one.seq > after).map(({ seq: one, ended, says }) => ({ seq: one, ended, says })) }),
    async gone(model) {
      dropFor(model);
      await store.gone(model);
    },
    async forget() {
      dropFor(null);
      await store.forget();
    },
    close() {
      callOff("stopped");
      if (work !== null) end(work, "stopped");
    },
  };
}
