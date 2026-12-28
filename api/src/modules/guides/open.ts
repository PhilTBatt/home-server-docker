import { createHash } from "node:crypto";
import type { Circuit, Kind } from "../circuits/model.js";
import { starters } from "../circuits/starters.js";
import { circuitIdPattern, type CircuitStore } from "../circuits/store.js";
import type { Build, BuildStore } from "./builds.js";
import { firstPower, guideById, guideNamed, guides, sayMost, shapeOf, type Guide, type GuideStep } from "./guides.js";
import { isLesson, lessonAsked, lessonGuide, lessonOpening, type LessonAsk } from "./lessons.js";
import { guideFrom } from "./make.js";
import { reached } from "./reach.js";
import type { By, Moved, Walk, WalkView } from "./walk.js";

export type ModelGuide = (id: string) => Promise<{ guide: Guide } | { code: number; error: string; why?: string }>;
export type OpenAsk = LessonAsk | { guide: string } | { circuit: string } | { drawn: Circuit; title: string } | { starter: string } | { model: string } | { resume: true | string };
export type OpenAnswer = { moved: Moved } | { code: number; error: string; why?: string };
export type BuildShown = { id: string; title: string; step: number; of: number; at: string };
export type GuideDesk = {
  open(ask: OpenAsk, by: By): Promise<OpenAnswer>;
  read(id: string): Guide | null;
  builds(): Promise<BuildShown[]>;
  aside?(): Promise<string | null>;
  finished(id: string): Promise<void>;
};

export const neverKept: readonly string[] = ["starter-practice"];
export const noSuchGuide = "There's no walk-through by that name";
export const noCircuitOpen = "No circuit's open in the studio. Open one on your phone, then ask me again";
export const noSuchCircuitHere = "There's no saved circuit with that id";
export const circuitsUnread = "Your saved circuits can't be read just now, because their file's damaged, so I can't open one of them";
export const nothingOnBoard = "There's nothing on that circuit's board yet. Add a part in the studio first";
export const nothingToResume = "There's no build to carry on with";
export const noModels = "Putting models together isn't on here";
export const changedSince = "The circuit's been changed in the studio since, so I'm keeping to how it was when you started.";
export const checkAgainFirst = "You'd got as far as the power, so we go over the meter check again first.";
export const removedSince = "That circuit's gone from the studio since, so I'm keeping to how it was when you started.";

const played: readonly Kind[] = ["sht", "bme", "joystick", "sonar"];

export function wiringOf(circuit: Circuit): string {
  const parts = circuit.parts.map((part) => ({ id: part.id, kind: part.kind, at: part.at, value: played.includes(part.kind) ? null : (part.value ?? null), colour: part.colour ?? null, count: part.kind === "strip" ? (part.count ?? null) : null }));
  const wires = circuit.wires.map((wire) => ({ id: wire.id, from: wire.from, to: wire.to, colour: wire.colour }));
  const byId = (a: { id: string }, b: { id: string }): number => a.id.localeCompare(b.id);
  return JSON.stringify([circuit.board, parts.sort(byId), wires.sort(byId)]);
}

export function drawnId(circuit: Circuit): string {
  return `drawn-${createHash("sha256").update(wiringOf(circuit)).digest("hex").slice(0, 8)}`;
}

function plain(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/^(?:the|my|a|an) /, "");
}

export function starterGuide(id: string): Guide | null {
  const starter = starters.find((one) => one.id === id);
  if (starter === undefined) return null;
  return guides.find((guide) => guide.starter === id) ?? guideFrom(starter.circuit, { id: `starter-${id}`, title: starter.name });
}

export function inOrder(guide: Guide, order: readonly string[] | null): Guide {
  if (order === null || order.length !== guide.steps.length) return guide;
  const steps = order.map((id) => guide.steps.find((step) => step.id === id));
  return steps.some((step) => step === undefined) || new Set(order).size !== order.length ? guide : { ...guide, steps: steps as GuideStep[] };
}

export function checkedFirst(guide: Guide, index: number): { guide: Guide; index: number } {
  const [power, check] = [firstPower(guide), guide.steps.findIndex((step) => shapeOf(guide, step).kind === "check")];
  const step = guide.steps[index] as GuideStep;
  const powering = guide.circuit !== undefined ? index > guide.steps.findIndex((one) => shapeOf(guide, one).kind === "look") : shapeOf(guide, step).kind === "power";
  if (power < 0 || check < 0 || check >= index || !powering) return { guide, index };
  const steps = guide.steps.map((one, at) => {
    const say = one.say.replace(/^Before any power, /, "If the power's in, take it out first. Then ");
    return at === check && say.length <= sayMost ? { ...one, say } : one;
  });
  return { guide: { ...guide, steps }, index: check };
}

function kindOf(id: string): "circuit" | "written" | "model" {
  return id.startsWith("circuit-") || id.startsWith("starter-") || id.startsWith("drawn-") ? "circuit" : id.startsWith("model-") ? "model" : "written";
}

export function buildFrom(guide: Guide, view: WalkView, wrong: string[], at: Date, original: readonly string[], coded: boolean): Build {
  const ids = guide.steps.map((step) => step.id);
  const title = guide.title.normalize("NFKD").replace(/[^A-Za-z0-9 .,:+&()'/_-]+/g, "").replace(/ {2,}/g, " ").replace(/^[^A-Za-z0-9]+/, "").trim().slice(0, 40).trim();
  return { id: guide.id, title: title === "" ? "A build" : title, step: view.id, index: view.step - 1, of: view.of, at: at.toISOString(), circuit: guide.circuit === undefined ? null : { ...guide.circuit, code: "" }, coded, order: ids.join(" ") === original.join(" ") ? null : ids, wrong };
}

export function isKept(id: string): boolean {
  return !neverKept.includes(id) && !isLesson(id);
}

export function createGuideDesk(deps: { walk: Walk; circuits: Pick<CircuitStore, "opened" | "get" | "list"> & Partial<Pick<CircuitStore, "damaged">>; builds: BuildStore; model?: ModelGuide; now?: () => Date; note?: (line: string) => void }): GuideDesk {
  const { walk, circuits, builds } = deps;
  const now = deps.now ?? (() => new Date());
  let original: string[] = [];
  let coded = false;
  let holding: string | null = null;
  let saving: Promise<unknown> = Promise.resolve();

  walk.onChange((view, why) => {
    if (view === null || why === "shown") return;
    const guide = walk.guide();
    if (guide === null || !isKept(guide.id)) return;
    if (why === "opened") return;
    if (holding === view.id) return;
    holding = null;
    const build = buildFrom(guide, view, walk.wrongSoFar(), now(), original, coded);
    saving = saving.then(() => builds.keep(build)).catch(() => deps.note?.("the build's progress couldn't be saved"));
  });

  async function begin(guide: Guide, by: By, from: { index?: number; wrong?: string[]; say?: string; coded?: boolean; made?: Guide } = {}): Promise<OpenAnswer> {
    await saving;
    const kept = from.made === undefined ? (await builds.list().catch(() => [])).find((one) => one.id === guide.id && one.index > 0) : undefined;
    original = (from.made ?? guide).steps.map((step) => step.id);
    coded = from.coded === true;
    const first = guide.steps[0]?.say ?? "";
    const say = from.say ?? (kept === undefined ? undefined : `${guide.title}, in ${guide.steps.length} steps. You got to step ${kept.index + 1} last time: say carry on with the build to go back there. Or from the top. Step 1. ${first}`);
    holding = null;
    const moved = walk.beginGuide(guide, { index: from.index, wrong: from.wrong, say }, by);
    if (moved === null) return { code: 409, error: "That walk-through couldn't be opened" };
    if (kept !== undefined) holding = moved.view.id;
    if (kept === undefined && isKept(guide.id)) {
      const build = buildFrom(guide, moved.view, walk.wrongSoFar(), now(), original, coded);
      saving = saving.then(() => builds.keep(build)).catch(() => deps.note?.("the build's progress couldn't be saved"));
    }
    return { moved };
  }

  function made(circuit: Circuit, id: string, title: string, by: By): Promise<OpenAnswer> | OpenAnswer {
    if (circuit.parts.length === 0 && circuit.wires.length === 0) return { code: 409, error: nothingOnBoard };
    return begin(guideFrom(circuit, { id, title }), by, { coded: circuit.code.trim() !== "" });
  }

  function fromStarter(id: string, by: By): Promise<OpenAnswer> | OpenAnswer {
    const guide = starterGuide(id);
    return guide === null ? { code: 404, error: noSuchGuide } : begin(guide, by, { coded: (starters.find((one) => one.id === id)?.circuit.code ?? "") !== "" });
  }

  const unread = async (): Promise<boolean> => (await circuits.damaged?.()) === true;

  async function named(name: string, by: By): Promise<OpenAnswer> {
    const written = guideById(name) ?? guideNamed(name);
    if (written !== null) return begin(written, by);
    const wanted = plain(name);
    if (wanted === "") return { code: 404, error: noSuchGuide };
    const [open, listed] = [await circuits.opened(), await circuits.list()];
    const saved = [...(open === null ? [] : [open]), ...[...listed.circuits].sort((a, b) => b.changed.localeCompare(a.changed))].find((one) => plain(one.name) === wanted);
    const full = saved === undefined ? null : await circuits.get(saved.id);
    if (full !== null) return made(full.circuit, `circuit-${full.id}`, full.name, by);
    const starter = starters.find((one) => plain(one.name) === wanted || one.id === name);
    if (starter !== undefined) return fromStarter(starter.id, by);
    return (await unread()) ? { code: 409, error: circuitsUnread } : { code: 404, error: noSuchGuide };
  }

  async function carryOn(id: string | true, by: By): Promise<OpenAnswer> {
    await saving;
    const open = walk.open();
    const kept = await builds.list();
    const build = id !== true ? kept.find((one) => one.id === id) : open !== null ? kept.find((one) => one.id === open.guide) : kept[0];
    if (open !== null && (build === undefined ? id === true : build.id === open.guide && build.index === open.step - 1)) {
      if (kindOf(open.guide) === "model") await deps.model?.(open.guide.slice("model-".length));
      return { moved: { view: open, say: `You're on it already. ${open.title}, step ${open.step} of ${open.of}. ${open.say}` } };
    }
    if (build === undefined) return { code: 404, error: nothingToResume };
    let guide: Guide | null = null;
    let note = "";
    const kind = kindOf(build.id);
    if (kind === "written") guide = guideById(build.id);
    else if (kind === "model") {
      const read = deps.model === undefined ? { code: 404, error: noModels } : await deps.model(build.id.slice("model-".length));
      if ("error" in read) return read;
      guide = read.guide;
    } else if (build.circuit !== null) {
      guide = guideFrom(build.circuit, { id: build.id, title: build.title, coded: build.coded });
      if (build.id.startsWith("circuit-")) {
        const saved = await circuits.get(build.id.slice("circuit-".length));
        if (saved === null) note = (await unread()) ? "" : removedSince;
        else if (wiringOf(reached(saved.circuit).circuit) !== wiringOf(build.circuit)) note = changedSince;
      }
    }
    if (guide === null) return { code: 404, error: nothingToResume };
    const ordered = inOrder(guide, build.order);
    const at = ordered.steps.findIndex((step) => step.id === build.step);
    const left = at >= 0 ? at : Math.min(build.index, ordered.steps.length - 1);
    const { guide: ready, index } = checkedFirst(ordered, left);
    const step = ready.steps[index] as GuideStep;
    const again = index === left ? "" : `${checkAgainFirst} `;
    const say = `Carrying on with ${/^(?:the|a|an|my) /i.test(guide.title) ? `${guide.title.charAt(0).toLowerCase()}${guide.title.slice(1)}` : guide.title}. ${note === "" ? "" : `${note} `}${again}Step ${index + 1} of ${ready.steps.length}. ${step.say}`;
    return begin(ready, by, { index, wrong: build.wrong, say, coded: build.coded, made: guide });
  }

  return {
    async open(ask, by) {
      if ("lesson" in ask) {
        const asked = lessonAsked(ask);
        return "error" in asked ? { code: 404, error: asked.error } : begin(asked.guide, by, { index: ask.step - 1, say: lessonOpening(asked.guide, ask.step) });
      }
      if ("guide" in ask) return named(ask.guide, by);
      if ("drawn" in ask) return made(ask.drawn, drawnId(ask.drawn), ask.title, by);
      if ("starter" in ask) return fromStarter(ask.starter, by);
      if ("resume" in ask) return carryOn(ask.resume, by);
      if ("model" in ask) {
        if (deps.model === undefined) return { code: 404, error: noModels };
        const read = await deps.model(ask.model);
        return "error" in read ? read : begin(read.guide, by);
      }
      const saved = ask.circuit === "open" ? await circuits.opened() : circuitIdPattern.test(ask.circuit) ? await circuits.get(ask.circuit) : null;
      if (saved === null && (await unread())) return { code: 409, error: circuitsUnread };
      if (saved === null) return { code: 404, error: ask.circuit === "open" ? noCircuitOpen : noSuchCircuitHere };
      return made(saved.circuit, `circuit-${saved.id}`, saved.name, by);
    },
    read(id) {
      const open = walk.guide();
      if (open !== null && open.id === id) return open;
      return guideById(id) ?? lessonGuide(id) ?? (id.startsWith("starter-") ? starterGuide(id.slice("starter-".length)) : null);
    },
    aside: async () => (await builds.aside?.()) ?? null,
    async builds() {
      await saving;
      return (await builds.list()).map((one) => ({ id: one.id, title: one.title, step: one.index + 1, of: one.of, at: one.at }));
    },
    finished(id) {
      saving = saving.then(() => builds.drop(id)).catch(() => deps.note?.("a finished build couldn't be taken off the list"));
      return saving.then(() => undefined);
    },
  };
}
