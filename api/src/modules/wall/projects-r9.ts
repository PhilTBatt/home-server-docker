import { tidyText } from "../network/network.js";
import type { BrainFind } from "../projects/brain.js";
import { projectKey } from "../projects/settings.js";
import { projectsCaps, type ProjectCommit, type ProjectRead, type ProjectsPage } from "../projects/types.js";
import { dayAfter } from "../rtt/clock.js";
import type { WallPage } from "./pages.js";

export const projectSlots = 9;
export const projectPageIds = ["projecta", "projectb", "projectc", "projectd", "projecte", "projectf", "projectg", "projecth", "projecti", "projectj", "projectk", "projectl"] as const;
export const r9Caps = { recentDays: 28, commits: 10, message: 80, todos: 8, run: 60, notes: 2, note: 140, path: 80, title: 60 } as const;
export const weekMs = 7 * 86_400_000;

export type R9Project = { slot: number; week: number; weekMore: boolean; recent: (number | null)[] };
export type R9Brain = { state: "off" | "guest" | "ok" | "failed"; notes: { path: string; text: string }[] };
export type R9Open = { index: number; commits: { at: string; message: string | null }[]; todos: string[]; run: string | null; brain: R9Brain };
export type R9 = { projects: R9Project[]; open: R9Open | null };
export type ProjectsR9Page = ProjectsPage & { r9: R9 };
export type ProjectRef = { id: string } | { name: string };
export type ProjectPages = { list(): WallPage[]; open(ref: ProjectRef): boolean; shut(): void; opened(): string | null };

const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
const sayPattern = /^[a-z][a-z' ]{2,60}[a-z]$/;

export function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (const unit of text) {
    hash ^= unit.codePointAt(0) as number;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

export function slotsFor(keys: readonly string[]): number[] {
  const taken = new Set<number>();
  return keys.map((key) => {
    let slot = hashOf(key.toLowerCase()) % projectSlots;
    for (let tries = 0; taken.has(slot) && tries < projectSlots; tries++) slot = (slot + 1) % projectSlots;
    while (taken.has(slot)) slot++;
    taken.add(slot);
    return slot;
  });
}

export function spokenName(name: string): string {
  return name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();
}

export function sayFor(name: string): string[] {
  const words = spokenName(name);
  if (words === "") return [];
  return [`show me ${words}`, `show me the ${words} project`, `show me my ${words} project`, `show me project ${words}`].filter((say) => sayPattern.test(say));
}

export function projectPagesList(projects: readonly Pick<ProjectRead, "name">[], taken: readonly string[]): WallPage[] {
  const said = projects.map((project) => spokenName(project.name));
  return projects.slice(0, projectPageIds.length).map((project, i) => {
    const twin = said[i] === "" || said.some((one, j) => j !== i && one === said[i]);
    return { id: projectPageIds[i], title: tidyText(project.name, r9Caps.title) || projectPageIds[i], say: twin ? [] : sayFor(project.name).filter((say) => !taken.includes(say)) };
  });
}

export function findProject(projects: readonly Pick<ProjectRead, "owner" | "name">[], ref: ProjectRef): number {
  if ("id" in ref) {
    const index = (projectPageIds as readonly string[]).indexOf(ref.id);
    return index >= 0 && index < projects.length ? index : -1;
  }
  const asked = ref.name.trim().toLowerCase();
  if (asked === "" || asked.length > 201) return -1;
  const whole = projects.findIndex((project) => projectKey(project.owner, project.name) === asked);
  if (whole !== -1) return whole;
  const named = projects.flatMap((project, i) => (project.name.toLowerCase() === asked || spokenName(project.name) === spokenName(asked) ? [i] : []));
  return named.length === 1 ? named[0] : -1;
}

export function weekOf(commits: readonly ProjectCommit[], now: Date): { week: number; weekMore: boolean } {
  const since = now.getTime() - weekMs;
  const week = commits.filter((commit) => Date.parse(commit.at) > since).length;
  return { week, weekMore: week === commits.length && commits.length >= projectsCaps.commits };
}

export function recentDays(commits: readonly ProjectCommit[], now: Date, read: Pick<ProjectRead, "source" | "at" | "month"> | null = null): (number | null)[] {
  const today = dayKey.format(now);
  const days = Array.from({ length: r9Caps.recentDays }, (_, at) => dayAfter(today, at + 1 - r9Caps.recentDays));
  if (read !== null && read.month === null) return days.map(() => null);
  const readTo = read === null || read.source.state === "ok" || read.at === null ? today : dayKey.format(new Date(read.at));
  const counts = new Map<string, number>();
  for (const commit of commits) {
    const key = dayKey.format(new Date(commit.at));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const full = commits.length >= projectsCaps.commits;
  const oldest = commits.reduce<string | null>((low, commit) => {
    const key = dayKey.format(new Date(commit.at));
    return low === null || key < low ? key : low;
  }, null);
  return days.map((day) => (full && oldest !== null && day < oldest ? null : (counts.get(day) ?? (day > readTo ? null : 0))));
}

export function r9Brain(find: BrainFind | "off" | "guest" | "failed"): R9Brain {
  if (typeof find === "string") return { state: find, notes: [] };
  if (find.state === "failed") return { state: "failed", notes: [] };
  const notes = find.files.slice(0, r9Caps.notes).flatMap((file) => {
    const text = tidyText(file.lines[0]?.text ?? "", r9Caps.note);
    const path = tidyText(file.path, r9Caps.path);
    return text === "" || path === "" ? [] : [{ path, text }];
  });
  return { state: "ok", notes };
}

export function r9Open(project: ProjectRead, index: number, guest: boolean, brain: BrainFind | "off" | "failed"): R9Open {
  const hide = guest && project.private !== false;
  const commits = hide
    ? []
    : [...project.commits]
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
        .slice(0, r9Caps.commits)
        .map((commit) => ({ at: commit.at, message: tidyText(commit.message, r9Caps.message) || null }));
  const todos = hide || project.todos === null ? [] : project.todos.items.slice(0, r9Caps.todos).map((item) => tidyText(item.text, projectsCaps.todo)).filter((text) => text !== "");
  const run = hide || project.tests === null ? null : tidyText(project.tests.name, r9Caps.run) || null;
  return { index, commits, todos, run, brain: r9Brain(guest ? "guest" : brain) };
}

export function projectsR9(projects: readonly ProjectRead[], open: string | null, guest: boolean, brain: BrainFind | "off" | "failed", now: Date): R9 {
  const shown = projects.slice(0, projectsCaps.projects);
  const slots = slotsFor(shown.map((project) => projectKey(project.owner, project.name)));
  const index = open === null ? -1 : shown.findIndex((project) => projectKey(project.owner, project.name) === open);
  return {
    projects: shown.map((project, i) => ({ slot: slots[i], ...weekOf(project.commits, now), recent: recentDays(project.commits, now, project) })),
    open: index === -1 ? null : r9Open(shown[index], index, guest, brain),
  };
}

export function createProjectPages(read: () => readonly ProjectRead[], taken: readonly string[]): ProjectPages {
  let opened: string | null = null;
  return {
    list: () => projectPagesList(read().slice(0, projectsCaps.projects), taken),
    open(ref) {
      const projects = read().slice(0, projectsCaps.projects);
      const index = findProject(projects, ref);
      if (index === -1) return false;
      opened = projectKey(projects[index].owner, projects[index].name);
      return true;
    },
    shut() {
      opened = null;
    },
    opened: () => opened,
  };
}
