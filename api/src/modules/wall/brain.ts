export const brainKeptMs = 30 * 60_000;
export const brainBodyLimit = 512 * 1024;
export const mostBrainNotes = 1000;
export const mostBrainInbox = 50;
export const mostBrainLinks = 50;
export const mostBrainTitle = 80;
export const mostBrainAbout = 160;
export const brainFolderOrder = ["me", "projects", "knowledge", "ideas", "work"];
export const mostFoldersShown = 8;
export const latestNotesShown = 6;
export const inboxShown = 3;
export const recentDays = 7;

export type BrainNote = { path: string; title: string; about: string | null; reviewed: string | null; changedAt: string };
export type BrainLink = { from: string; to: string; count: number };
export type BrainInboxNote = { title: string; day: string };
export type BrainMostLinked = { title: string; count: number };
export type BrainMap = { builtAt: string; notes: BrainNote[]; links: BrainLink[]; inbox: BrainInboxNote[]; skipped: number; mostLinked?: BrainMostLinked | null };
export type BrainView = { map: BrainMap; ageMs: number };
export type BrainMaps = {
  tell(body: unknown, at: number): { notes: number; inbox: number; changed: boolean } | { refused: string };
  view(at: number): BrainView | null;
};
export type BrainFolder = { name: string; count: number; recent: number; newest: { title: string; changedAt: string } | null };
export type BrainPage = {
  kind: "brain";
  told: boolean;
  ageMs: number | null;
  builtAt: string | null;
  notes: number;
  lastChange: string | null;
  folders: BrainFolder[];
  more: number;
  links: { a: string; b: string; count: number }[];
  latest: { title: string; about: string | null; folder: string; changedAt: string }[];
  inbox: { count: number; notes: BrainInboxNote[] };
  mostLinked?: BrainMostLinked;
};

export const brainShape = `Send {"brain": {"builtAt", "notes", "links", "inbox", "skipped"}}: at most ${mostBrainNotes} notes, each a path in a folder, a title of up to ${mostBrainTitle} characters, a line of up to ${mostBrainAbout} or null, a review day or null and when it changed; at most ${mostBrainLinks} links between folders and ${mostBrainInbox} inbox notes, and if you like "mostLinked", a title and how many notes link to it, with no control or direction characters`;

const odd = /[\u0000-\u001f\u007f-\u009f\u061c\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/;
const segment = /^[A-Za-z0-9][A-Za-z0-9._-]{0,60}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnly(value: Record<string, unknown>, keys: string[], maybe: string[] = []): boolean {
  return Object.keys(value).every((key) => keys.includes(key) || maybe.includes(key)) && keys.every((key) => key in value);
}

function isText(value: unknown, most: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= most && value.trim() === value && !odd.test(value);
}

function isDay(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
}

function isTime(value: unknown): value is string {
  return typeof value === "string" && value.length <= 40 && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
}

export function isBrainPath(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 120 || !value.endsWith(".md")) return false;
  const parts = value.split("/");
  return parts.length >= 2 && parts.length <= 4 && parts.every((part) => segment.test(part));
}

function isNote(value: unknown): value is BrainNote {
  return isRecord(value) && hasOnly(value, ["path", "title", "about", "reviewed", "changedAt"]) && isBrainPath(value.path) && isText(value.title, mostBrainTitle) && (value.about === null || isText(value.about, mostBrainAbout)) && (value.reviewed === null || isDay(value.reviewed)) && isTime(value.changedAt);
}

function isLink(value: unknown): value is BrainLink {
  return isRecord(value) && hasOnly(value, ["from", "to", "count"]) && typeof value.from === "string" && segment.test(value.from) && typeof value.to === "string" && segment.test(value.to) && value.from !== value.to && typeof value.count === "number" && Number.isInteger(value.count) && value.count > 0 && value.count < 1_000_000;
}

function isInboxNote(value: unknown): value is BrainInboxNote {
  return isRecord(value) && hasOnly(value, ["title", "day"]) && isText(value.title, mostBrainTitle) && isDay(value.day);
}

function isMostLinked(value: unknown): value is BrainMostLinked | null | undefined {
  return value === undefined || value === null || (isRecord(value) && hasOnly(value, ["title", "count"]) && isText(value.title, mostBrainTitle) && typeof value.count === "number" && Number.isInteger(value.count) && value.count > 0 && value.count <= mostBrainNotes);
}

export function readBrainMap(body: unknown): BrainMap | null {
  if (!isRecord(body) || !hasOnly(body, ["brain"]) || !isRecord(body.brain)) return null;
  const brain = body.brain;
  if (!hasOnly(brain, ["builtAt", "notes", "links", "inbox", "skipped"], ["mostLinked"]) || !isTime(brain.builtAt) || !isMostLinked(brain.mostLinked)) return null;
  if (!Array.isArray(brain.notes) || brain.notes.length > mostBrainNotes || !brain.notes.every(isNote)) return null;
  if (new Set(brain.notes.map((note) => note.path)).size !== brain.notes.length) return null;
  if (!Array.isArray(brain.links) || brain.links.length > mostBrainLinks || !brain.links.every(isLink)) return null;
  if (!Array.isArray(brain.inbox) || brain.inbox.length > mostBrainInbox || !brain.inbox.every(isInboxNote)) return null;
  if (typeof brain.skipped !== "number" || !Number.isInteger(brain.skipped) || brain.skipped < 0 || brain.skipped > 1_000_000) return null;
  return { builtAt: brain.builtAt, notes: brain.notes, links: brain.links, inbox: brain.inbox, skipped: brain.skipped, ...(brain.mostLinked === undefined || brain.mostLinked === null ? {} : { mostLinked: brain.mostLinked }) };
}

export function createBrainMaps(keptMs = brainKeptMs): BrainMaps {
  let kept: { map: BrainMap; at: number; key: string } | null = null;
  return {
    tell(body, at) {
      const map = readBrainMap(body);
      if (map === null) return { refused: brainShape };
      const key = JSON.stringify({ ...map, builtAt: "" });
      const changed = kept === null || kept.key !== key;
      kept = { map, at, key };
      return { notes: map.notes.length, inbox: map.inbox.length, changed };
    },
    view(at) {
      if (kept === null || at - kept.at > keptMs) return null;
      return { map: kept.map, ageMs: Math.max(0, at - kept.at) };
    },
  };
}

function folderOf(path: string): string {
  return path.split("/")[0];
}

export function brainPage(view: BrainView | null, now: Date): BrainPage {
  if (view === null) return { kind: "brain", told: false, ageMs: null, builtAt: null, notes: 0, lastChange: null, folders: [], more: 0, links: [], latest: [], inbox: { count: 0, notes: [] } };
  const { map } = view;
  const recentFrom = now.getTime() - recentDays * 24 * 60 * 60 * 1000;
  const groups = new Map<string, BrainNote[]>();
  for (const note of map.notes) groups.set(folderOf(note.path), [...(groups.get(folderOf(note.path)) ?? []), note]);
  const rank = (name: string) => {
    const known = brainFolderOrder.indexOf(name);
    return known === -1 ? brainFolderOrder.length : known;
  };
  const names = [...groups.keys()].sort((a, b) => rank(a) - rank(b) || (groups.get(b)?.length ?? 0) - (groups.get(a)?.length ?? 0) || a.localeCompare(b));
  const shown = names.slice(0, mostFoldersShown);
  const newestFirst = (a: BrainNote, b: BrainNote) => Date.parse(b.changedAt) - Date.parse(a.changedAt) || a.path.localeCompare(b.path);
  const folders: BrainFolder[] = shown.map((name) => {
    const notes = [...(groups.get(name) ?? [])].sort(newestFirst);
    return { name, count: notes.length, recent: notes.filter((note) => Date.parse(note.changedAt) >= recentFrom).length, newest: notes[0] === undefined ? null : { title: notes[0].title, changedAt: notes[0].changedAt } };
  });
  const latest = [...map.notes].sort(newestFirst).slice(0, latestNotesShown).map((note) => ({ title: note.title, about: note.about, folder: folderOf(note.path), changedAt: note.changedAt }));
  const links = map.links.filter((link) => shown.includes(link.from) && shown.includes(link.to)).map((link) => ({ a: link.from, b: link.to, count: link.count }));
  const lastChange = latest[0]?.changedAt ?? null;
  return { kind: "brain", told: true, ageMs: view.ageMs, builtAt: map.builtAt, notes: map.notes.length, lastChange, folders, more: names.length - shown.length, links, latest, inbox: { count: map.inbox.length, notes: map.inbox.slice(0, inboxShown) }, ...(map.mostLinked === undefined || map.mostLinked === null ? {} : { mostLinked: map.mostLinked }) };
}
