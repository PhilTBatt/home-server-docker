import { createHash } from "node:crypto";
import { constants, type Dirent } from "node:fs";
import { lstat, open, readdir, stat } from "node:fs/promises";
import { posix } from "node:path";
import { hubApiUrl } from "./hub-tools.js";
import { wallOffWhy } from "./wall.js";

export const brainFirstMs = 15_000;
export const brainEveryMs = 60_000;
export const brainResendMs = 2 * 60_000;
export const brainSendTimeoutMs = 10_000;
export const mostNotes = 1000;
export const mostInbox = 50;
export const mostLinks = 50;
export const mostTitle = 80;
export const mostAbout = 160;
export const mostPath = 120;
export const mostFileBytes = 64 * 1024;
export const mostIndexBytes = 256 * 1024;
export const mostLooked = 3000;
export const mostSummaryBytes = 480 * 1024;
export const leftOut = new Set(["inbox", "templates", "hooks", "host", "node_modules"]);

export type BrainNote = { path: string; title: string; about: string | null; reviewed: string | null; changedAt: string };
export type BrainLink = { from: string; to: string; count: number };
export type BrainInboxNote = { title: string; day: string };
export type BrainMostLinked = { title: string; count: number };
export type BrainMap = { builtAt: string; notes: BrainNote[]; links: BrainLink[]; inbox: BrainInboxNote[]; skipped: number; mostLinked?: BrainMostLinked };
export type BrainSend = (map: BrainMap, signal: AbortSignal) => Promise<void>;
export type BrainTeller = { close(): void };
type Found = { path: string; full: string };

const segment = /^[A-Za-z0-9][A-Za-z0-9._-]{0,60}$/;
const londonDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });

export function isBrainPath(path: string): boolean {
  const parts = path.split("/");
  return path.length <= mostPath && path.endsWith(".md") && parts.length >= 2 && parts.length <= 4 && parts.every((part) => segment.test(part));
}

export function cleanText(text: string, most: number): string {
  const flat = text
    .replace(/[\u0000-\u001f\u007f-\u009f\u061c\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, " ")
    .replace(/[`*_]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > most ? `${flat.slice(0, most - 1).trimEnd()}…` : flat;
}

export function readIndex(text: string): Map<string, { about: string | null; reviewed: string | null }> {
  const found = new Map<string, { about: string | null; reviewed: string | null }>();
  for (const line of text.split("\n")) {
    const entry = /^- `([^`]+)`\s*(?:[—–-]\s*)?(.*)$/.exec(line.trimEnd());
    if (entry === null || found.has(entry[1])) continue;
    let rest = entry[2];
    const when = /(?:^|\s[—–-]\s*)reviewed (\d{4}-\d{2}-\d{2})\s*$/.exec(rest);
    if (when !== null) rest = rest.slice(0, when.index);
    const about = cleanText(rest.replace(/\s*[—–-]\s*$/, ""), mostAbout);
    found.set(entry[1], { about: about === "" ? null : about, reviewed: when?.[1] ?? null });
  }
  return found;
}

export function isRealDay(day: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(`${day}T12:00:00Z`)) && new Date(`${day}T12:00:00Z`).toISOString().slice(0, 10) === day;
}

export function headerOf(text: string): { heading: string | null; covers: string | null } {
  const lines = text.replace(/^\uFEFF/, "").split("\n").map((line) => line.replace(/\r$/, ""));
  let at = 0;
  if (lines[0]?.trim() === "---") {
    const end = lines.findIndex((line, index) => index > 0 && line.trim() === "---");
    at = end === -1 ? lines.length : end + 1;
  }
  while (at < lines.length && lines[at].trim() === "") at += 1;
  const heading = /^#\s+(.+)$/.exec(lines[at] ?? "");
  if (heading === null) return { heading: null, covers: null };
  for (let index = at + 1; index < Math.min(lines.length, at + 20); index += 1) {
    if (lines[index].startsWith("#")) break;
    const covers = /^- Covers:\s*(.+)$/.exec(lines[index]);
    if (covers !== null) return { heading: heading[1], covers: covers[1] };
  }
  return { heading: heading[1], covers: null };
}

export function nameOf(path: string): string {
  const name = posix.basename(path, ".md").replace(/^\d{4}-\d{2}-\d{2}-?/, "").replace(/[-_]+/g, " ");
  return cleanText(name, mostTitle) || "Untitled";
}

export function titleOf(text: string, path: string): string {
  const heading = headerOf(text).heading;
  const title = heading === null ? "" : cleanText(heading, mostTitle);
  return title !== "" ? title : nameOf(path);
}

export function refsOf(text: string, from: string): string[] {
  const refs: string[] = [];
  for (const match of text.matchAll(/\]\(([^)\s]+?\.md)(?:#[^)]*)?\)/g)) refs.push(match[1]);
  for (const match of text.matchAll(/`([A-Za-z0-9._/-]+\.md)`/g)) refs.push(match[1]);
  const here = posix.dirname(from);
  return refs.flatMap((ref) => {
    if (/^[a-z]+:/i.test(ref) || ref.startsWith("/")) return [];
    const joined = ref.startsWith("./") || ref.startsWith("../") || !ref.includes("/") ? posix.join(here, ref) : posix.normalize(ref);
    return joined.startsWith("..") ? [] : [joined];
  });
}

export function linksOf(found: { path: string; refs: string[] }[]): BrainLink[] {
  const folders = new Set(found.map((note) => note.path.split("/")[0]));
  const counts = new Map<string, number>();
  for (const note of found) {
    const from = note.path.split("/")[0];
    for (const ref of note.refs) {
      const to = ref.split("/")[0];
      if (to === from || !folders.has(to)) continue;
      const [a, b] = [from, to].sort();
      counts.set(`${a}/${b}`, (counts.get(`${a}/${b}`) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([key, count]) => {
      const [from, to] = key.split("/");
      return { from, to, count };
    })
    .sort((x, y) => y.count - x.count || x.from.localeCompare(y.from) || x.to.localeCompare(y.to))
    .slice(0, mostLinks);
}

export function mostLinkedOf(found: { path: string; title: string; refs: string[] }[]): BrainMostLinked | null {
  const titles = new Map(found.map((note) => [note.path, note.title]));
  const counts = new Map<string, number>();
  for (const note of found) for (const ref of new Set(note.refs)) if (ref !== note.path && titles.has(ref)) counts.set(ref, (counts.get(ref) ?? 0) + 1);
  const [top] = [...counts].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
  return top === undefined ? null : { title: titles.get(top[0]) as string, count: top[1] };
}

async function entries(dir: string): Promise<Dirent[]> {
  return readdir(dir, { withFileTypes: true }).catch(() => [] as Dirent[]);
}

export async function findNotes(dir: string): Promise<{ notes: Found[]; inbox: Found[] }> {
  const notes: Found[] = [];
  const inbox: Found[] = [];
  let looked = 0;
  const walk = async (rel: string, depth: number): Promise<void> => {
    for (const entry of (await entries(rel === "" ? dir : posix.join(dir, rel))).sort((a, b) => a.name.localeCompare(b.name))) {
      if (looked >= mostLooked) return;
      looked += 1;
      if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
      const path = rel === "" ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        if (depth === 0 && leftOut.has(entry.name)) continue;
        if (depth < 3) await walk(path, depth + 1);
        continue;
      }
      if (!entry.isFile() || depth === 0 || !entry.name.endsWith(".md")) continue;
      if (depth === 1 && entry.name === "README.md") continue;
      notes.push({ path, full: posix.join(dir, path) });
    }
  };
  await walk("", 0);
  const inboxInfo = await lstat(posix.join(dir, "inbox")).catch(() => null);
  const inboxEntries = inboxInfo !== null && inboxInfo.isDirectory() ? await entries(posix.join(dir, "inbox")) : [];
  for (const entry of inboxEntries.sort((a, b) => b.name.localeCompare(a.name))) {
    if (!entry.isFile() || entry.isSymbolicLink() || !entry.name.endsWith(".md") || entry.name === "README.md") continue;
    inbox.push({ path: `inbox/${entry.name}`, full: posix.join(dir, "inbox", entry.name) });
  }
  return { notes, inbox };
}

export async function head(full: string, most: number): Promise<string> {
  const handle = await open(full, constants.O_RDONLY | constants.O_NOFOLLOW).catch(() => null);
  if (handle === null) return "";
  try {
    const buffer = Buffer.alloc(most);
    const { bytesRead } = await handle.read(buffer, 0, most, 0);
    return buffer.subarray(0, bytesRead).toString("utf8");
  } catch {
    return "";
  } finally {
    await handle.close().catch(() => {});
  }
}

export async function brainFingerprint(dir: string): Promise<string> {
  const { notes, inbox } = await findNotes(dir);
  const hash = createHash("sha256");
  for (const one of [{ path: "index.md", full: posix.join(dir, "index.md") }, ...notes, ...inbox]) {
    const info = await stat(one.full).catch(() => null);
    hash.update(`${one.path}\u0000${info?.size ?? -1}\u0000${info?.mtimeMs ?? -1}\n`);
  }
  return hash.digest("hex");
}

export async function buildBrainMap(dir: string, now: Date): Promise<BrainMap> {
  const { notes: found, inbox: waiting } = await findNotes(dir);
  const index = readIndex(await head(posix.join(dir, "index.md"), mostIndexBytes));
  const notes: BrainNote[] = [];
  const read: { path: string; title: string; refs: string[] }[] = [];
  let skipped = 0;
  for (const one of found) {
    if (notes.length >= mostNotes || !isBrainPath(one.path)) {
      skipped += 1;
      continue;
    }
    const info = await stat(one.full).catch(() => null);
    if (info === null) {
      skipped += 1;
      continue;
    }
    const text = await head(one.full, mostFileBytes);
    const listed = index.get(one.path);
    const covers = headerOf(text).covers;
    const about = listed?.about ?? (covers === null ? null : cleanText(covers, mostAbout) || null);
    const reviewed = listed?.reviewed ?? null;
    const title = titleOf(text, one.path);
    notes.push({ path: one.path, title, about, reviewed: reviewed !== null && isRealDay(reviewed) ? reviewed : null, changedAt: new Date(info.mtimeMs).toISOString() });
    read.push({ path: one.path, title, refs: refsOf(text, one.path) });
  }
  const inbox: BrainInboxNote[] = [];
  for (const one of waiting.slice(0, mostInbox)) {
    const info = await stat(one.full).catch(() => null);
    const name = posix.basename(one.path);
    const named = /^(\d{4}-\d{2}-\d{2})-/.exec(name)?.[1] ?? null;
    const day = named !== null && isRealDay(named) ? named : info === null ? null : londonDay.format(new Date(info.mtimeMs));
    if (day === null) continue;
    inbox.push({ title: nameOf(one.path), day });
  }
  const mostLinked = mostLinkedOf(read);
  return fitted({ builtAt: now.toISOString(), notes, links: linksOf(read), inbox, skipped, ...(mostLinked === null ? {} : { mostLinked }) });
}

export function fitted(map: BrainMap): BrainMap {
  let notes = map.notes;
  let skipped = map.skipped;
  const size = (list: BrainNote[]) => Buffer.byteLength(JSON.stringify({ brain: { ...map, notes: list, skipped } }));
  while (notes.length > 0 && size(notes) > mostSummaryBytes) {
    const drop = Math.max(1, Math.ceil(notes.length / 20));
    const cut = new Set([...notes].sort((a, b) => a.changedAt.localeCompare(b.changedAt) || a.path.localeCompare(b.path)).slice(0, drop).map((note) => note.path));
    notes = notes.filter((note) => !cut.has(note.path));
    skipped += cut.size;
  }
  return { ...map, notes, skipped };
}

export function brainToHub(token: string, url = hubApiUrl): BrainSend {
  const post = async (map: BrainMap, signal: AbortSignal) => {
    const response = await fetch(`${url}/wall/jarvis/brain`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ brain: map }), redirect: "error", signal });
    await response.body?.cancel().catch(() => {});
    return response;
  };
  return async (map, signal) => {
    let response = await post(map, signal);
    if (response.status === 400 && map.mostLinked !== undefined) {
      const { mostLinked: _newer, ...known } = map;
      response = await post(known, signal);
    }
    if (response.status === 404) throw new Error(wallOffWhy);
    if (response.status === 401) throw new Error("the hub refused his token");
    if (response.status === 413) throw new Error("the summary was too big for the hub");
    if (response.status === 400) throw new Error("the hub refused something in the summary, or the API is older than Jarvis");
    if (response.status !== 200) throw new Error(`the hub answered ${response.status}`);
  };
}

export function tellBrain(options: {
  dir: string;
  send: BrainSend;
  quiet: () => boolean;
  note: (line: string) => void;
  now?: () => Date;
  firstMs?: number;
  everyMs?: number;
  resendMs?: number;
  timeoutMs?: number;
  fingerprint?: (dir: string) => Promise<string>;
  build?: (dir: string, now: Date) => Promise<BrainMap>;
}): BrainTeller {
  const now = options.now ?? (() => new Date());
  const every = options.everyMs ?? brainEveryMs;
  const resend = options.resendMs ?? brainResendMs;
  const fingerprint = options.fingerprint ?? brainFingerprint;
  const build = options.build ?? buildBrainMap;
  const closing = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let seen: string | null = null;
  let map: BrainMap | null = null;
  let sentAt = -Infinity;
  let dirty = false;
  let failing: string | null = null;
  const fail = (why: string) => {
    const minutes = Math.max(1, Math.round(every / 60_000));
    if (why !== failing && why !== wallOffWhy) options.note(`couldn't give the hub the brain's summary for the wall: ${why}; trying again every ${minutes === 1 ? "minute" : `${minutes} minutes`}`);
    failing = why;
  };
  const once = async () => {
    try {
      if (!options.quiet()) return;
      const print = await fingerprint(options.dir);
      if (closing.signal.aborted) return;
      if (print !== seen || map === null) {
        if (!options.quiet()) return;
        map = await build(options.dir, now());
        seen = print;
        dirty = true;
      }
      if (!dirty && now().getTime() - sentAt < resend) return;
      if (!options.quiet() || closing.signal.aborted) return;
      await options.send(map, AbortSignal.any([closing.signal, AbortSignal.timeout(options.timeoutMs ?? brainSendTimeoutMs)]));
      sentAt = now().getTime();
      dirty = false;
      if (failing !== null && failing !== wallOffWhy) options.note("gave the hub the brain's summary again, for the brain page");
      failing = null;
    } catch (error) {
      if (closing.signal.aborted) return;
      fail(error instanceof Error && error.name !== "TimeoutError" ? error.message : "the hub didn't answer in time");
    } finally {
      if (!closing.signal.aborted) timer = setTimeout(() => void once(), every);
    }
  };
  timer = setTimeout(() => void once(), options.firstMs ?? brainFirstMs);
  return {
    close() {
      closing.abort();
      if (timer !== undefined) clearTimeout(timer);
    },
  };
}
