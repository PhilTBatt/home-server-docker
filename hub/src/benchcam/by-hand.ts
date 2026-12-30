import type { Circuit } from "../circuits/model.js";
import { handClosedWords, handFinishedWords, unreachableWords } from "./page-words.js";
import { doneApartMs, type Plan, type Tone } from "./session.js";
import type { StepMark, StepNow } from "./types.js";
import { byTouch } from "./words.js";

export type Lit = { what: "wire" | "part"; id: string };
export type HandDrawing = { by: "circuit" | "diagram"; circuit: Circuit };
export type HandSeen = { guide: string | null; step: StepNow | null; lit: Lit | null; shows: string; closed?: boolean };
export type HandRead = ({ ok: true } & HandSeen) | { ok: false; status: number; words: string };
export type HandMoved = ({ ok: true; note: string; held: boolean } & HandSeen) | { ok: false; status: number; words: string };
export type HandPlaces = { id: string; mark: StepMark | null }[];
export type HandTo = "next" | "back" | "later";
export type HandHub = {
  walk: () => Promise<HandRead>;
  move: (to: HandTo, key: number) => Promise<HandMoved>;
  drawing: () => Promise<HandDrawing | "missed" | null>;
  places: (guide: string) => Promise<HandPlaces | "missed">;
  reopen: (guide: string) => Promise<boolean>;
  carryOn: () => Promise<{ ok: boolean; words: string }>;
  finish: () => Promise<{ ok: boolean; status: number; words: string }>;
};
export type HandDeps = { hub: HandHub; every: (work: () => void, ms: number) => () => void; hidden: () => boolean; now: () => number; awake: () => Promise<{ release: () => unknown } | null>; changed: (view: HandView) => void };
export type HandView = { guide: string | null; step: StepNow | null; lit: Lit | null; drawing: HandDrawing | null; note: { words: string; tone: Tone } | null; held: boolean; busy: boolean; over: { words: string; login: boolean } | null };

export const lookEveryMs = 2_000;
export const modelGuide = "model-";
export const canWait: readonly StepNow["kind"][] = ["part", "wire"];
export const emptyHand: HandView = { guide: null, step: null, lit: null, drawing: null, note: null, held: false, busy: false, over: null };

export function modelOf(guide: string | null): string | null {
  return guide?.startsWith(modelGuide) === true ? guide.slice(modelGuide.length) : null;
}

export function soFar(circuit: Circuit, places: HandPlaces, id: string): Circuit {
  const at = places.findIndex((one) => one.id === id);
  if (at < 0) return circuit;
  const later = places.slice(at + 1).flatMap(({ mark }) => (mark === null ? [] : [mark]));
  const before = places.slice(0, at + 1).flatMap(({ mark }) => (mark === null ? [] : [mark]));
  const joins = ({ wire }: StepMark, from: string, to: string): boolean => wire !== null && ((wire.from === from && wire.to === to) || (wire.from === to && wire.to === from));
  return {
    ...circuit,
    parts: circuit.parts.filter((part) => !later.some((mark) => mark.part === part.id) || before.some((mark) => mark.part === part.id)),
    wires: circuit.wires.filter((wire) => !later.some((mark) => joins(mark, wire.from, wire.to)) || before.some((mark) => joins(mark, wire.from, wire.to))),
  };
}

export function reachedNow(before: Plan | null, view: HandView, walking: boolean): Plan | null {
  if (walking && view.step !== null) return { title: view.step.title, step: view.step.step, of: view.step.of };
  return view.over?.login === true ? before : null;
}

export function createByHand(deps: HandDeps) {
  let view = emptyHand;
  let on = false;
  let run = 0;
  let sent = 0;
  let away = false;
  let missed: HandView["note"] = null;
  let drawn = "";
  let held = "";
  let steppedAt = Number.NEGATIVE_INFINITY;
  let stop = (): void => undefined;
  let lock: { release: () => unknown } | null = null;

  const show = (next: Partial<HandView>): void => {
    view = { ...view, ...next };
    deps.changed(view);
  };

  function ended(words: string, login = false): void {
    leave();
    show({ step: null, lit: null, drawing: null, note: null, held: false, busy: false, over: { words, login } });
  }

  function leave(): void {
    on = false;
    run += 1;
    stop();
    stop = () => undefined;
    void lock?.release();
    lock = null;
  }

  async function stayAwake(): Promise<void> {
    const mine = run;
    const held = await deps.awake().catch(() => null);
    if (run !== mine || deps.hidden()) return void held?.release();
    void lock?.release();
    lock = held;
  }

  async function draw(guide: string, step: StepNow, shows: string): Promise<void> {
    const wanted = `${guide} ${step.id}`;
    if (wanted === drawn || modelOf(guide) !== null) return;
    drawn = wanted;
    const mine = run;
    const [whole, places] = await Promise.all([deps.hub.drawing(), deps.hub.places(guide)]);
    if (run !== mine || drawn !== wanted) return;
    const missed = whole === "missed" || (whole?.by === "circuit" && places === "missed");
    if (missed) drawn = "";
    const drawing = missed || whole === null ? null : whole.by === "circuit" && places !== "missed" ? { ...whole, circuit: soFar(whole.circuit, places, step.id) } : whole;
    const same = held === `${guide} ${shows}`;
    if (drawing !== null) held = `${guide} ${shows}`;
    show({ drawing: drawing ?? (step.board !== null && same ? view.drawing : null) });
  }

  async function reopened(guide: string): Promise<void> {
    const mine = run;
    show({ busy: true });
    const read = (await deps.hub.reopen(guide)) && run === mine ? await deps.hub.walk() : null;
    if (run !== mine) return;
    show({ busy: false });
    if (read === null || !read.ok || read.step === null) return ended(handClosedWords);
    took(read);
  }

  function took(read: HandSeen, back = false): void {
    const had = view.step;
    if (back && read.closed !== true && read.step === null && had !== null && had.step !== had.of && view.guide !== null) return void reopened(view.guide);
    if (read.step === null || read.guide === null) return ended(had !== null && had.step === had.of ? handFinishedWords : handClosedWords);
    const moved = had === null || had.id !== read.step.id || view.guide !== read.guide;
    if (moved && had !== null) steppedAt = deps.now();
    show({ guide: read.guide, step: read.step, lit: read.lit, ...(moved && !view.busy ? { note: null, held: false } : {}) });
    void draw(read.guide, read.step, read.shows);
  }

  function refused(status: number, words: string): void {
    if (status === 401 || status === 423) return ended(words, status === 401);
    away = away || status === 0;
    show({ note: { words: status === 0 ? unreachableWords : words, tone: "plain" } });
  }

  async function look(): Promise<void> {
    if (!on || view.busy || deps.hidden()) return;
    const [mine, asked] = [run, sent];
    const read = await deps.hub.walk();
    if (run !== mine || sent !== asked) return;
    if (!read.ok) {
      refused(read.status, read.words);
      missed = view.note;
      return;
    }
    const back = away;
    if (back || (missed !== null && view.note === missed)) show({ note: null });
    away = false;
    missed = null;
    took(read, back);
  }

  async function sending(work: () => Promise<void>): Promise<void> {
    if (!on || view.busy) return;
    sent += 1;
    show({ busy: true });
    await work();
    if (on) show({ busy: false });
  }

  const tooSoon = (): boolean => deps.now() - steppedAt < doneApartMs;

  return {
    view: () => view,
    start(): void {
      if (on) return;
      leave();
      on = true;
      drawn = "";
      held = "";
      show(emptyHand);
      stop = deps.every(() => void look(), lookEveryMs);
      void look();
      void stayAwake();
    },
    leave,
    seen(): void {
      if (!on) return;
      void look();
      void stayAwake();
    },
    move: (to: HandTo): Promise<void> =>
      sending(async () => {
        const { step } = view;
        if (step === null || (to === "next" && tooSoon())) return;
        const mine = run;
        const moved = await deps.hub.move(to, step.key);
        if (run !== mine) return;
        if (!moved.ok) return moved.status === 404 ? took({ guide: null, step: null, lit: null, shows: "" }) : refused(moved.status, moved.words);
        took(moved);
        if (run !== mine) return;
        show({ note: moved.note === "" ? null : { words: byTouch(moved.note), tone: moved.held ? "wrong" : "plain" }, held: moved.held });
      }),
    carryOn: (): Promise<void> =>
      sending(async () => {
        const mine = run;
        const { ok, words } = await deps.hub.carryOn();
        if (run !== mine) return;
        show(ok ? { held: false, note: null } : { note: { words: byTouch(words), tone: "wrong" } });
      }),
    finish: (): Promise<void> =>
      sending(async () => {
        if (tooSoon()) return;
        const mine = run;
        const { ok, status, words } = await deps.hub.finish();
        if (run !== mine) return;
        if (ok || status === 404) return ended(handFinishedWords);
        refused(status, words);
      }),
  };
}

export type ByHand = ReturnType<typeof createByHand>;
