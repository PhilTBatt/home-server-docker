import { merges, redone, remembered, undone, undoWords, you, type Said } from "../studio/history.js";
import { applyOps, emptyDesign, limits, readDesign, readName as readModelName, type Design, type Op } from "./model.js";
import { againWords, binnedWords, readTrying, trying, wasSent, type Trying } from "../studio/autosave.js";

export { retryDelay } from "../studio/autosave.js";

export type Tool = { kind: "cut" | "join"; id: string } | { kind: "hole"; id: string; r: number; name: string } | { kind: "panel"; panel: string; id: string; hint: string; data: string };
export type Step = Said & { design: Design };
export type Doc = { id: string | null; name: string; rev: number } & Trying;
export type StudioState = { design: Design; past: Step[]; future: Step[]; selected: string | null; tool: Tool | null; say: string | null; edits: number; savedEdits: number; doc: Doc; merge: string | null; opened: number };
export type HubCopy = { id?: string; rev: number; name: string; design: Design; by: string };
export type Kept = { v: 1; doc: Doc; design: Design; dirty: boolean };

export function initialState(design: Design = emptyDesign(), doc: Doc = { id: null, name: "Design 1", rev: 0 }): StudioState {
  return { design, past: [], future: [], selected: null, tool: null, say: null, edits: 0, savedEdits: 0, doc, merge: null, opened: 0 };
}

export const isDirty = (state: StudioState): boolean => state.edits !== state.savedEdits;
export const canUndo = (state: StudioState): boolean => state.past.length > 0;
export const canRedo = (state: StudioState): boolean => state.future.length > 0;

function stillThere(design: Design, selected: string | null): string | null {
  return selected !== null && design.parts.some((part) => part.id === selected) ? selected : null;
}

export function refuse(state: StudioState, words: string): StudioState {
  return { ...state, say: words, merge: null };
}

export function applied(state: StudioState, ops: readonly Op[], more: { selected?: string | null; merge?: string | null; label?: string; say?: string | null } = {}): StudioState {
  if (ops.length === 0) return state;
  const done = applyOps(state.design, ops);
  if ("problem" in done) return refuse(state, done.problem);
  const merge = more.merge ?? null;
  const label = more.label ?? done.words[done.words.length - 1] ?? "a change";
  const past = merges(state.merge, merge, state.past) ? state.past : remembered(state.past, { design: state.design, by: you, label });
  return { ...state, design: done.design, past, future: [], selected: stillThere(done.design, more.selected === undefined ? state.selected : more.selected), tool: null, say: more.say === undefined ? null : more.say, edits: state.edits + 1, merge };
}

export function select(state: StudioState, selected: string | null): StudioState {
  return { ...state, selected: stillThere(state.design, selected), say: null, merge: null };
}

export function pickTool(state: StudioState, tool: Tool | null): StudioState {
  return { ...state, tool, say: null, merge: null };
}

export function tapPart(state: StudioState, id: string): StudioState {
  if (state.tool === null) return select(state, state.selected === id ? state.selected : id);
  if (state.tool.kind === "hole") return state.tool.id === id ? state : { ...state, say: "Tap the part the hole goes in, or tap empty space to stop." };
  if (state.tool.kind === "panel") return state;
  if (state.tool.id === id) return { ...state, tool: null, say: "Tap a different part, or tap empty space to stop." };
  return applied(state, [{ op: "merge", id: state.tool.id, other: id, how: state.tool.kind }], { selected: state.tool.id });
}

export function cancel(state: StudioState): StudioState {
  if (state.tool !== null) return { ...state, tool: null, say: null };
  if (state.say !== null) return { ...state, say: null };
  return state.selected === null ? state : { ...state, selected: null };
}

export function quiet(state: StudioState): StudioState {
  return state.say === null ? state : { ...state, say: null };
}

export function hintOf(state: StudioState): string | null {
  if (state.tool === null) return null;
  const name = state.design.parts.find((part) => part.id === state.tool?.id)?.name ?? "it";
  if (state.tool.kind === "panel") return state.tool.hint;
  if (state.tool.kind === "hole") return `Tap the face of ${name} where the ${state.tool.name} hole goes in`;
  return state.tool.kind === "cut" ? `Tap the part to cut out of ${name}` : `Tap the part to join to ${name}`;
}

function carried(step: Step, design: Design): Step {
  return { ...step, design };
}

export function undo(state: StudioState): StudioState {
  const moved = undone(state, (step) => carried(step, state.design));
  if (moved === null) return state;
  return { ...state, design: moved.step.design, past: moved.past, future: moved.future, selected: stillThere(moved.step.design, state.selected), tool: null, edits: state.edits + 1, say: undoWords(moved.step), merge: null };
}

export function redo(state: StudioState): StudioState {
  const moved = redone(state, (step) => carried(step, state.design));
  if (moved === null) return state;
  return { ...state, design: moved.step.design, past: moved.past, future: moved.future, selected: stillThere(moved.step.design, state.selected), tool: null, edits: state.edits + 1, say: undoWords(moved.step, true), merge: null };
}

export function openDesign(state: StudioState, doc: Doc, design: Design, unsaved = false): StudioState {
  return { ...initialState(design, doc), edits: state.edits + 1, savedEdits: unsaved ? state.edits : state.edits + 1, opened: state.opened + 1 };
}

export function renamed(state: StudioState, name: string): StudioState {
  return { ...state, doc: { ...state.doc, name } };
}

export function savedAs(state: StudioState, id: string, rev: number, edits: number): StudioState {
  return { ...state, doc: { id, name: state.doc.name, rev }, savedEdits: Math.max(state.savedEdits, edits) };
}

export function sending(state: StudioState, newKey: () => string): StudioState {
  return { ...state, doc: trying(state.doc, state.design, newKey) };
}

export function forgotten(state: StudioState): StudioState {
  return { ...state, doc: { id: null, name: state.doc.name, rev: 0 }, savedEdits: state.edits - 1, say: againWords("design") };
}

export function binnedElsewhere(state: StudioState): StudioState {
  return { ...state, doc: { id: null, name: state.doc.name, rev: 0 }, savedEdits: state.edits, say: binnedWords("design") };
}

export function namedNew(state: StudioState, name: string): StudioState {
  return { ...renamed(state, name), edits: state.edits + 1 };
}

export function whoWords(by: string): string {
  return by === "jarvis" ? "Jarvis" : by === "claude" ? "Claude" : "Another screen";
}

export function outside(state: StudioState, hub: HubCopy): StudioState {
  const who = whoWords(hub.by);
  const doc: Doc = { id: hub.id ?? state.doc.id, name: hub.name, rev: hub.rev };
  if (JSON.stringify(state.design) === JSON.stringify(hub.design)) return { ...state, doc, savedEdits: state.edits };
  if (isDirty(state) && hub.by === "phone" && wasSent(state.doc, hub.design)) return { ...state, doc };
  if (!isDirty(state)) return { ...state, doc, design: hub.design, past: remembered(state.past, { design: state.design, by: who }), future: [], selected: stillThere(hub.design, state.selected), tool: null, edits: state.edits + 1, savedEdits: state.edits + 1, say: `${who} changed this: Undo goes back`, merge: null };
  return { ...state, doc, past: remembered(state.past, { design: hub.design, by: you }), say: `${who} changed this too: Undo shows ${who === "Jarvis" ? "his" : "that"} version`, merge: null };
}

export function readName(text: string): string | null {
  return readModelName(text, limits.name);
}

export function freeName(base: string, names: readonly string[]): string {
  if (!names.includes(base)) return base;
  for (let number = 2; number < 1000; number += 1) {
    const name = `${base.slice(0, limits.name - String(number).length - 1)} ${number}`;
    if (!names.includes(name)) return name;
  }
  return base;
}

export function newName(names: readonly string[]): string {
  for (let number = 1; number < 1000; number += 1) if (!names.includes(`Design ${number}`)) return `Design ${number}`;
  return "Design";
}

export function toKeep(state: StudioState): Kept {
  return { v: 1, doc: state.doc, design: state.design, dirty: isDirty(state) };
}

export function fromKept(value: unknown): Kept | null {
  if (typeof value !== "object" || value === null) return null;
  const kept = value as Record<string, unknown>;
  const doc = kept.doc as Record<string, unknown> | null;
  if (kept.v !== 1 || typeof kept.dirty !== "boolean" || typeof doc !== "object" || doc === null) return null;
  if (!(doc.id === null || (typeof doc.id === "string" && /^[0-9a-f]{8}$/.test(doc.id)))) return null;
  if (typeof doc.name !== "string" || readName(doc.name) !== doc.name) return null;
  if (typeof doc.rev !== "number" || !Number.isSafeInteger(doc.rev) || doc.rev < 0) return null;
  const read = readDesign(kept.design);
  if ("problem" in read) return null;
  return { v: 1, doc: { id: doc.id as string | null, name: doc.name, rev: doc.rev, ...readTrying(doc) }, design: read.design, dirty: kept.dirty };
}

export function restored(kept: Kept): StudioState {
  const state = initialState(kept.design, kept.doc);
  return kept.dirty ? { ...state, edits: 1 } : state;
}
