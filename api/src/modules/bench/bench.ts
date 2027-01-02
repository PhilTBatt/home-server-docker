import type { Frame } from "../circuits/live.js";
import type { Circuit } from "../circuits/model.js";
import { guideById } from "../guides/guides.js";
import { isLesson } from "../guides/lessons.js";
import type { Move, Moved, Walk } from "../guides/walk.js";
import type { LibraryModel, ModelLibrary } from "../modellibrary/library.js";
import type { ModelViews } from "../modellibrary/view.js";
import type { Build } from "../pc/model.js";
import type { PcTotal } from "../wall/pc.js";
import { caseById, caseNamed, caseSource, fromCase } from "./cases.js";
import { fromCircuit } from "./from-circuit.js";
import { fromModel, modelShape, type ModelShape } from "./from-model.js";
import { fromPc, pcSource } from "./from-pc.js";
import { fromPicture, type BenchPicture } from "./from-picture.js";
import { fromWalk, type Adapted } from "./from-walk.js";
import { counted, mostStops, type Bench, type BenchKind, type Outline } from "./types.js";

export type Kept<T> = { opened(): Promise<(T & { id: string; name: string; changed: string }) | null>; get(id: string): Promise<(T & { id: string; name: string; changed: string }) | null>; damaged?(): Promise<boolean> };
export type BenchDeps = {
  walk: Walk;
  circuits: Kept<{ circuit: Circuit }>;
  live: { get(): Frame | null; age(): number | null };
  pcs: Kept<{ build: Build }>;
  total?: (build: Build) => Promise<PcTotal | null>;
  library: Pick<ModelLibrary, "list" | "get" | "find" | "mesh" | "path">;
  views: Pick<ModelViews, "view" | "show">;
  pictures?: { get(id: string): Promise<BenchPicture | null>; newest(): Promise<BenchPicture | null> };
  colours?: () => Promise<ReadonlyMap<string, string>>;
  outline?: (model: string) => Promise<Outline | null>;
  heard?: (id: string) => string | null | undefined;
  changed?: () => void;
};
export type Shown = "shown" | "walking" | "missing" | "unread" | "locked";
export type BenchMove = { to: Move; step?: number };
export type BenchDesk = {
  view(guest: boolean): Promise<Bench>;
  showOnBench(what: BenchKind, id: string | null): Promise<Shown>;
  picked(what: "circuit" | "pc" | "model" | "picture", id: string | null): void;
  start(name: string): Promise<Moved | null>;
  move(asked: BenchMove, guest: boolean): Promise<{ say: string; stop: string } | null>;
  key(): number;
  up(): BenchKind;
  modelPlates(): Promise<number[]>;
  modelUp(): Promise<string | null>;
  forget(): void;
};

export const benchKinds: readonly BenchKind[] = ["walk", "circuit", "pc", "case", "model", "picture"];
export const nothingTitle = "The workbench";
export const heardSteps = 2;

export const oldBenchPages: Readonly<Partial<Record<BenchKind, string>>> = { walk: "circuit", circuit: "circuit", pc: "pc", model: "model" };
const boardOf: Readonly<Record<string, string>> = { room: "room", "filament-box": "filament", door: "door", window: "window" };

export function heardFrom(sources: { sensors?: (now: Date) => readonly { role: string; heardAt: string | null }[]; door?: () => string | null }): (id: string) => string | null | undefined {
  return (id) => {
    if (id === "doorway" || id === "door-opener") return sources.door?.();
    const boards = (sources.sensors?.(new Date()) ?? []).filter((board) => board.role === boardOf[id]);
    if (boards.length === 0) return undefined;
    return boards.map((board) => board.heardAt).filter((at): at is string => at !== null).sort().at(-1) ?? null;
  };
}

const shapesKept = 3;

function stopsOf(bench: Adapted): Bench["stops"] {
  if (bench.what === "walk" || bench.what === "pc" || bench.what === "case") return [];
  const parts = bench.parts.slice(0, mostStops - 2);
  if (bench.parts.length === 0) return [];
  return [{ id: "together", name: "Together" }, ...(bench.parts.length > 1 ? [{ id: "apart", name: "Apart" }, ...parts.map((part) => ({ id: part.id, name: part.name }))] : [])];
}

export function createBench(deps: BenchDeps): BenchDesk {
  const { walk } = deps;
  let asked: { what: "circuit" | "pc" | "model" | "picture"; id: string | null } | null = null;
  let stop = 0;
  let stopFor = "";
  let moves = 0;
  let shown: { key: string; stops: Bench["stops"] } = { key: "", stops: [] };
  const shapes = new Map<string, Promise<ModelShape>>();

  const pick = async <T>(from: Kept<T>, id: string | null) => (id === null ? from.opened() : from.get(id)).catch(() => null);

  const notThere = async (from: Kept<unknown>): Promise<Shown> => ((await from.damaged?.().catch(() => true)) === true ? "unread" : "missing");

  async function modelOf(id: string | null): Promise<LibraryModel | null> {
    const wanted = id ?? deps.views.view().id;
    const found = wanted === null ? null : ((await deps.library.get(wanted).catch(() => null)) ?? (await deps.library.find(wanted).catch(() => null)));
    if (found !== null || wanted !== null) return found;
    const all = await deps.library.list().catch(() => []);
    return [...all].sort((a, b) => b.added.localeCompare(a.added))[0] ?? null;
  }

  const pictureOf = async (id: string | null): Promise<BenchPicture | null> => (id === null ? deps.pictures?.newest() : deps.pictures?.get(id))?.catch(() => null) ?? null;

  function shapeOf(model: LibraryModel, plate: number | null): Promise<ModelShape> {
    const key = `${model.id} ${plate ?? "first"} ${model.files[0].sha256}`;
    const kept = shapes.get(key);
    if (kept !== undefined) return kept;
    const made = modelShape(deps.library, model, plate);
    shapes.set(key, made);
    while (shapes.size > shapesKept) shapes.delete(shapes.keys().next().value as string);
    return made;
  }

  async function walking(guest: boolean): Promise<{ made: Adapted; moved: number } | null> {
    const place = walk.place();
    if (place === null || (guest && place.guide !== null && guideById(place.guide.id) === null && !isLesson(place.guide.id))) return null;
    const { source } = place;
    if (source.what === "walk") {
      const made = fromWalk(place);
      if (made === null) return null;
      const model = place.guide?.model === undefined ? null : place.guide.id.slice("model-".length);
      const outline = model === null ? null : ((await deps.outline?.(model).catch(() => null)) ?? null);
      if (model === null || outline === null) return { made, moved: place.key };
      const colour = (await deps.colours?.().catch(() => null))?.get(model);
      return { made: { ...made, draw: { by: "outline", outline: colour === undefined ? outline : { ...outline, pieces: outline.pieces.map((piece) => ({ ...piece, colour })) } } }, moved: place.key };
    }
    if (source.what === "case") {
      const found = caseById(source.id);
      return found === null ? null : { made: fromCase(found, place.index + 1), moved: place.key };
    }
    const saved = await deps.pcs.get(source.id).catch(() => null);
    if (saved === null) {
      walk.close();
      return null;
    }
    walk.refresh(pcSource(saved));
    const at = walk.place();
    return at === null ? null : { made: fromPc(saved, at.index + 1, guest, guest ? null : ((await deps.total?.(saved.build).catch(() => null)) ?? null)), moved: at.key };
  }

  async function resting(guest: boolean): Promise<{ made: Adapted & { problem?: string | null }; heard: number | null } | null> {
    if (guest) {
      const build = asked === null || asked.what === "pc" ? await pick(deps.pcs, asked?.id ?? null) : null;
      const circuit = asked === null ? await pick(deps.circuits, null) : null;
      return build === null || (circuit !== null && circuit.changed > build.changed) ? null : { made: fromPc(build, 0, true), heard: null };
    }
    if (asked?.what === "model") {
      const model = await modelOf(asked.id);
      if (model !== null) {
        const view = deps.views.view();
        return { made: fromModel(model, await shapeOf(model, view.id === model.id ? view.plate : null), (await deps.colours?.().catch(() => null))?.get(model.id) ?? null), heard: null };
      }
    }
    if (asked?.what === "picture") {
      const picture = await pictureOf(asked.id);
      return picture === null ? null : { made: fromPicture(picture), heard: null };
    }
    const circuit = asked === null || asked.what === "circuit" ? await pick(deps.circuits, asked?.id ?? null) : null;
    const build = asked === null || asked.what === "pc" ? await pick(deps.pcs, asked?.id ?? null) : null;
    if (circuit !== null && (build === null || circuit.changed >= build.changed)) {
      const frame = deps.live.get();
      const live = frame !== null && frame.id === circuit.id;
      return { made: fromCircuit(circuit, live ? frame : null), heard: live ? deps.live.age() : null };
    }
    return build === null ? null : { made: fromPc(build, 0, false, (await deps.total?.(build.build).catch(() => null)) ?? null), heard: null };
  }

  const key = () => walk.keys() + moves;

  async function whatsUp(guest: boolean): Promise<Bench> {
    const open = await walking(guest);
    let rest = open === null ? await resting(guest) : null;
    if (open === null && rest === null && !guest && asked !== null) {
      asked = null;
      rest = await resting(guest);
    }
    const made: (Adapted & { problem?: string | null }) | null = open?.made ?? rest?.made ?? null;
    if (made === null) return { kind: "bench", guest, what: "none", id: null, title: nothingTitle, rev: `none ${key()}`, draw: { by: "words" }, parts: [], joins: [], steps: [], stops: [], at: 0, flash: null, key: key(), can: { move: false, listening: false, heardAt: null }, notes: [], heard: null };
    const name = `${made.what} ${made.id}`;
    if (name !== stopFor) {
      stopFor = name;
      stop = 0;
    }
    const stops = stopsOf(made);
    shown = { key: name, stops };
    const at = stops.length > 0 ? Math.min(stop, stops.length - 1) : made.at;
    const listening = open !== null && walk.place() !== null && made.at > made.steps.length - heardSteps;
    const said = listening && made.what !== "pc" && made.id !== null ? deps.heard?.(made.id) : undefined;
    const since = walk.place()?.since ?? Infinity;
    const heardAt = typeof said === "string" && Date.parse(said) >= since ? said : null;
    const { problem, ...plain } = made;
    return {
      kind: "bench",
      guest,
      ...plain,
      rev: `${name} ${key()}`,
      stops,
      at,
      key: key(),
      can: { move: open !== null || stops.length > 1 || made.what === "pc", listening: said !== undefined, heardAt },
      heard: rest?.heard ?? null,
      ...(problem === undefined || problem === null ? {} : { problem }),
    };
  }

  const bench: BenchDesk = {
    view: whatsUp,
    async showOnBench(what, id) {
      if (what === "walk" || what === "case") {
        const place = walk.place();
        if (id === null) return place !== null && (place.source.what === "walk" || place.source.what === "case") ? "shown" : "missing";
        if (place?.source.what === what && place.source.id === id) return "shown";
        const found = what === "case" ? caseById(id) : null;
        const begun = what === "case" ? (found === null ? null : walk.begin(caseSource(found), 0)) : walk.start(id);
        return begun === null ? "missing" : "shown";
      }
      if (walk.place()?.source.what === "walk") return "walking";
      if (what === "pc") {
        const saved = await pick(deps.pcs, id);
        if (saved === null) return notThere(deps.pcs);
        asked = { what, id };
        const place = walk.place();
        if (place?.source.what === "pc" && place.source.id === saved.id) return "shown";
        return walk.begin(pcSource(saved), -1) === null ? "locked" : "shown";
      }
      if (what === "circuit" && (await pick(deps.circuits, id)) === null) return notThere(deps.circuits);
      if (what === "model" && (await modelOf(id)) === null) return "missing";
      if (what === "picture") {
        const picture = await pictureOf(id);
        if (picture === null) return "missing";
        bench.picked(what, picture.id);
        return "shown";
      }
      if (what === "model" && id !== null) {
        const model = await modelOf(id);
        if (model !== null && deps.views.view().id !== model.id) deps.views.show(model.id);
      }
      bench.picked(what, id);
      return "shown";
    },
    picked(what, id) {
      if (what !== "pc" && walk.place()?.source.what !== "walk") walk.close();
      asked = { what, id };
      moves += 1;
      deps.changed?.();
    },
    async start(name) {
      const found = caseNamed(name);
      if (found !== null) return walk.begin(caseSource(found), 0);
      if (!/^(?:the |my |a )?(?:pc|computer)(?: build)?$/.test(name.trim().toLowerCase())) return null;
      const saved = await pick(deps.pcs, asked?.what === "pc" ? asked.id : null);
      return saved === null ? null : walk.begin(pcSource(saved), 0);
    },
    async move({ to, step }, guest) {
      if (walk.place() !== null) return null;
      const up = await whatsUp(guest);
      if (up.what === "pc" && up.id !== null) {
        const saved = await deps.pcs.get(up.id).catch(() => null);
        if (saved === null || (to !== "next" && to !== "step" && to !== "apart")) return null;
        const begun = walk.begin(pcSource(saved), -1);
        const gone = begun === null ? null : walk.move(to, step);
        return gone === null ? null : { say: gone.say, stop: gone.view.short };
      }
      if (shown.stops.length < 2 || shown.key !== `${up.what} ${up.id}`) return null;
      const last = shown.stops.length - 1;
      const now = Math.min(stop, last);
      const next = to === "next" ? Math.min(last, now + 1) : to === "back" ? Math.max(0, now - 1) : to === "apart" ? 1 : to === "together" ? 0 : to === "step" && step !== undefined && step >= 0 && step <= last ? step : now;
      if (next !== now) {
        stop = next;
        moves += 1;
        deps.changed?.();
      }
      const name = shown.stops[next]?.name ?? "";
      return { say: `${name}.`, stop: name };
    },
    key,
    up: () => walk.place()?.source.what ?? asked?.what ?? "circuit",
    async modelPlates() {
      if (asked?.what !== "model" || walk.place() !== null) return [];
      return (await modelOf(asked.id))?.files[0].plates ?? [];
    },
    async modelUp() {
      const walked = walk.place()?.guide ?? null;
      if (walked?.model !== undefined) return walked.id.slice("model-".length);
      if (asked?.what === "picture") return (await pictureOf(asked.id))?.model ?? null;
      return asked?.what === "model" ? ((await modelOf(asked.id))?.id ?? null) : deps.views.view().id;
    },
    forget() {
      asked = null;
      stop = 0;
      stopFor = "";
      shapes.clear();
      moves += 1;
    },
  };
  return bench;
}

export function partsLine(bench: Pick<Bench, "parts">): string {
  return counted(bench.parts.length, "part");
}
