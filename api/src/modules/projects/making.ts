import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { tidied } from "../workshoplog/log.js";
import { readNextText } from "./next.js";
import { thingIdPattern, thingKinds, thingName, type ThingKind } from "./things.js";
import type { ProjectNext } from "./types.js";

export type ProjectLink = { kind: ThingKind; id: string; name: string; at: string };
export type Making = { id: string; name: string; next: ProjectNext | null; notes: string; made: string; changed: string; links: ProjectLink[] };
export type MakingEdit = { name?: string; next?: string | null; notes?: string };
export type LinkDraft = { kind: ThingKind; id: string; name: string };
export type MakingWhy = "damaged" | "full" | "none" | "not kept" | "same name";
export type MakingResult<T> = { ok: true; value: T } | { ok: false; why: MakingWhy };
export type MakingStore = {
  load(): Promise<void>;
  damaged(): boolean;
  list(): Making[];
  add(name: string, link: LinkDraft | null, at: Date): Promise<MakingResult<Making>>;
  edit(id: string, edit: MakingEdit, at: Date): Promise<MakingResult<Making>>;
  link(id: string, link: LinkDraft, at: Date): Promise<MakingResult<{ project: Making; again: boolean }>>;
  unlink(id: string, link: Pick<LinkDraft, "kind" | "id">, at: Date): Promise<MakingResult<Making>>;
  remove(id: string): Promise<MakingResult<true>>;
  forget(): Promise<void>;
};

export const makingFile = "/data/projects/making.json";
export const mostMakings = 60;
export const mostLinks = 200;
export const mostMakingName = 60;
export const mostMakingNotes = 4000;
export const makingIdPattern = /^[0-9a-f]{8}$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTime(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

export function isKind(value: unknown): value is ThingKind {
  return typeof value === "string" && (thingKinds as readonly string[]).includes(value);
}

export function readName(value: unknown): string | null {
  if (typeof value !== "string" || [...value].length > mostMakingName) return null;
  const name = tidied(value, mostMakingName);
  return name === "" ? null : name;
}

export function readNotes(value: unknown): string | null {
  return typeof value === "string" && value.length <= mostMakingNotes ? tidied(value, mostMakingNotes, true) : null;
}

export function readLink(value: Record<string, unknown>): LinkDraft | null {
  const { kind, id, name } = value;
  if (!isKind(kind) || typeof id !== "string" || !thingIdPattern.test(id) || typeof name !== "string" || name.length > 400) return null;
  const said = thingName(tidied(name, 400) ?? "");
  return said === "" ? null : { kind, id, name: said };
}

function keptLink(value: unknown): ProjectLink | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "at,id,kind,name" || !isTime(value.at)) return null;
  const link = readLink(value);
  return link === null || link.name !== value.name ? null : { ...link, at: value.at };
}

function keptMaking(value: unknown): Making | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "changed,id,links,made,name,next,notes") return null;
  const { id, name, next, notes, made, changed, links } = value;
  if (typeof id !== "string" || !makingIdPattern.test(id) || readName(name) !== name || readNotes(notes) !== notes || !isTime(made) || !isTime(changed)) return null;
  if (!(next === null || (isObject(next) && Object.keys(next).sort().join(",") === "at,text" && isTime(next.at) && typeof next.text === "string" && next.text !== "" && readNextText(next.text) === next.text))) return null;
  if (!Array.isArray(links) || links.length > mostLinks) return null;
  const kept = links.map(keptLink);
  if (kept.some((one) => one === null) || new Set(kept.map((one) => `${one?.kind} ${one?.id}`)).size !== kept.length) return null;
  return { id, name: name as string, next: next === null ? null : { text: next.text as string, at: next.at as string }, notes: notes as string, made, changed, links: kept as ProjectLink[] };
}

export function readMakings(text: string): Making[] | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "projects,v" || value.v !== 1 || !Array.isArray(value.projects) || value.projects.length > mostMakings) return null;
  const projects = value.projects.map(keptMaking);
  return projects.some((one) => one === null) || new Set(projects.map((one) => one?.id)).size !== projects.length ? null : (projects as Making[]);
}

export function wordsOf(text: string): string[] {
  return text.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[’']/g, "").split(/[^\p{L}\p{N}]+/u).filter((one) => one !== "");
}

export function makingNamed(projects: readonly Making[], said: string, exactly = false): Making | "none" | Making[] {
  const byId = projects.find((one) => one.id === said);
  if (byId !== undefined) return byId;
  const plain = (text: string) => wordsOf(text).filter((one, index) => !(index === 0 && /^(?:the|my|our|an?)$/.test(one)));
  const asked = plain(said);
  const trimmed = asked.at(-1) === "project" && asked.length > 1 ? asked.slice(0, -1) : asked;
  if (trimmed.length === 0) return "none";
  for (const wanted of [asked, trimmed]) {
    const exact = projects.filter((one) => plain(one.name).join(" ") === wanted.join(" "));
    if (exact.length === 1) return exact[0] as Making;
  }
  if (exactly) return "none";
  const some = projects.filter((one) => {
    const name = plain(one.name);
    return trimmed.every((word) => name.includes(word));
  });
  return some.length === 0 ? "none" : some.length === 1 ? (some[0] as Making) : some;
}

export function createMakingStore(options: { file?: string; save?: (file: string, text: string) => Promise<void>; newId?: () => string; note?: (event: string) => void } = {}): MakingStore {
  const file = options.file ?? makingFile;
  const save = options.save ?? saveAtomically;
  let held: Making[] = [];
  let loaded = false;
  let bad = false;
  let turn: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  };

  async function persist<T>(next: Making[], value: T): Promise<MakingResult<T>> {
    try {
      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      await save(file, `${JSON.stringify({ v: 1, projects: next })}\n`);
    } catch {
      options.note?.("not kept");
      return { ok: false, why: "not kept" };
    }
    held = next;
    return { ok: true, value };
  }

  const load = async (): Promise<void> => {
    if (loaded && !bad) return;
    let text: string | null = null;
    let wrong = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      wrong = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = text === null ? null : readMakings(text);
    wrong ||= text !== null && read === null;
    if (wrong && !bad) options.note?.("unreadable");
    bad = wrong;
    if (read !== null) held = read;
    loaded = true;
  };

  function change<T>(work: (projects: Making[]) => { next: Making[]; value: T } | MakingWhy | { ok: T }): Promise<MakingResult<T>> {
    return inTurn(async () => {
      await load();
      if (bad) return { ok: false, why: "damaged" };
      const done = work(held);
      if (typeof done === "string") return { ok: false, why: done };
      return "ok" in done ? { ok: true, value: done.ok } : persist(done.next, done.value);
    });
  }

  const swap = (projects: readonly Making[], project: Making) => ({ next: projects.map((one) => (one.id === project.id ? project : one)), value: project });
  const called = (projects: readonly Making[], name: string, but: string | null) => projects.some((one) => one.id !== but && one.name.toLowerCase() === name.toLowerCase());

  return {
    load: () => inTurn(load),
    damaged: () => bad,
    list: () => structuredClone(held).sort((a, b) => Date.parse(b.changed) - Date.parse(a.changed)),
    add: (name, link, at) =>
      change((projects) => {
        if (called(projects, name, null)) return "same name";
        if (projects.length >= mostMakings) return "full";
        let id = options.newId?.() ?? randomBytes(4).toString("hex");
        while (projects.some((one) => one.id === id)) id = randomBytes(4).toString("hex");
        const now = at.toISOString();
        const project: Making = { id, name, next: null, notes: "", made: now, changed: now, links: link === null ? [] : [{ ...link, at: now }] };
        return { next: [...projects, project], value: project };
      }),
    edit: (id, edit, at) =>
      change<Making>((projects) => {
        const was = projects.find((one) => one.id === id);
        if (was === undefined) return "none";
        if (edit.name !== undefined && called(projects, edit.name, id)) return "same name";
        const now = at.toISOString();
        const next = edit.next === undefined || edit.next === (was.next?.text ?? null) ? was.next : edit.next === null ? null : { text: edit.next, at: now };
        return swap(projects, { ...was, name: edit.name ?? was.name, next, notes: edit.notes ?? was.notes, changed: now });
      }),
    link: (id, link, at) =>
      change<{ project: Making; again: boolean }>((projects) => {
        const was = projects.find((one) => one.id === id);
        if (was === undefined) return "none";
        if (was.links.some((one) => one.kind === link.kind && one.id === link.id)) return { ok: { project: was, again: true } };
        if (was.links.length >= mostLinks) return "full";
        const now = at.toISOString();
        const { next, value } = swap(projects, { ...was, changed: now, links: [...was.links, { ...link, at: now }] });
        return { next, value: { project: value, again: false } };
      }),
    unlink: (id, link, at) =>
      change<Making>((projects) => {
        const was = projects.find((one) => one.id === id);
        if (was === undefined || !was.links.some((one) => one.kind === link.kind && one.id === link.id)) return "none";
        return swap(projects, { ...was, changed: at.toISOString(), links: was.links.filter((one) => one.kind !== link.kind || one.id !== link.id) });
      }),
    remove: (id) => change<true>((projects) => (projects.some((one) => one.id === id) ? { next: projects.filter((one) => one.id !== id), value: true } : "none")),
    forget: () =>
      inTurn(async () => {
        const done = await persist([], true);
        if (!done.ok) throw new Error("what you're making couldn't be forgotten");
        bad = false;
        loaded = true;
      }),
  };
}

export function makingPersonalStore(store: MakingStore, file = makingFile): PersonalStore {
  return {
    id: "making",
    title: "What you're making",
    holds: "Each project in the Workshop: its name, the next step and the notes you typed, and which designs, circuits, PC builds, robots, models, prints, log entries and repos belong to it, by id and name",
    kept: `Until you forget it or delete a project, at most ${mostMakings} projects with up to ${mostLinks} things each`,
    place: "disk",
    async count() {
      await store.load();
      const held = store.list();
      return { items: store.damaged() ? null : held.length, unit: "projects", bytes: await bytesOn([file]), oldest: held.map((one) => one.made).sort()[0] ?? null };
    },
    async forget() {
      await store.forget();
      return "forgot";
    },
  };
}
