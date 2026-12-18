import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { tidyText } from "../network/network.js";
import { noPatches, type PatchesView } from "./patches.js";

export const roadmapFile = "/brain/roadmap.md";
export const roadmapName = "roadmap.md";
export const roadmapCaps = { bytes: 32 * 1024, lines: 1000, line: 300, items: 40, title: 100, note: 80 } as const;

export const roadmapSections = [
  { id: "planned", title: "Planned" },
  { id: "progress", title: "In progress" },
  { id: "built", title: "Built" },
  { id: "applied", title: "Applied" },
] as const;

export type RoadmapSectionId = (typeof roadmapSections)[number]["id"];
export type RoadmapItem = { number: string | null; title: string; note: string | null };
export type RoadmapSection = { id: RoadmapSectionId; title: string; items: RoadmapItem[]; more: number };
export type RoadmapNext = RoadmapItem & { section: RoadmapSectionId };
export type RoadmapState = "ok" | "missing" | "failed" | "off";
export type Roadmap = { state: RoadmapState; why: string | null; file: string; changedAt: string | null; sections: RoadmapSection[]; next: RoadmapNext | null; skipped: number; cut: boolean };
export type BuildList = Roadmap & { patches: PatchesView };
export type RoadmapPage = { kind: "roadmap" } & BuildList;
export type RoadmapReader = { read(): Promise<Roadmap> };

export const roadmapWhy = {
  missing: `There's no ${roadmapName} at the top of the brain yet`,
  notFile: `${roadmapName} in the brain isn't a plain file`,
  notText: `${roadmapName} in the brain isn't text`,
  unread: `${roadmapName} in the brain couldn't be read`,
  off: "The planning chat's list in the brain isn't switched on",
} as const;

const headingLine = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
const itemLine = /^([-*+])\s+(?:\[[ xX]\]\s+)?(.*)$/;
const numberOnly = /^#?(\d{1,4}[a-z]?)$/;
const numberFirst = /^#?(\d{1,4}[a-z]?)[:.)]\s+(.+)$/;

function sectionOf(heading: string): RoadmapSectionId | null {
  const words = heading
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return roadmapSections.find((one) => one.title.toLowerCase() === words)?.id ?? null;
}

function plain(text: string): string {
  return text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|~~|`/g, "")
    .replace(/[<>]/g, "");
}

export function readItem(text: string): RoadmapItem | null {
  const parts = plain(text)
    .split(/\s*[·|]\s*/)
    .map((part) => tidyText(part, roadmapCaps.line))
    .filter((part) => part !== "");
  if (parts.length === 0) return null;
  let number: string | null = null;
  const first = parts[0];
  const alone = numberOnly.exec(first);
  if (alone !== null) {
    number = alone[1];
    parts.shift();
  } else {
    const led = numberFirst.exec(first);
    if (led !== null) {
      number = led[1];
      parts[0] = led[2];
    }
  }
  const title = tidyText(parts.shift() ?? "", roadmapCaps.title);
  if (title === "") return null;
  const note = tidyText(parts.join(" · "), roadmapCaps.note);
  return { number, title, note: note === "" ? null : note };
}

export function readRoadmapText(text: string): Pick<Roadmap, "sections" | "next" | "skipped"> {
  const sections: RoadmapSection[] = roadmapSections.map((one) => ({ id: one.id, title: one.title, items: [], more: 0 }));
  let current: RoadmapSection | null = null;
  let skipped = 0;
  for (const raw of text.split(/\r?\n/).slice(0, roadmapCaps.lines)) {
    const heading = headingLine.exec(raw);
    if (heading !== null) {
      const id = sectionOf(heading[1]);
      current = id === null ? null : (sections.find((one) => one.id === id) ?? null);
      continue;
    }
    const item = itemLine.exec(raw);
    if (item === null) continue;
    if (current === null || [...raw].length > roadmapCaps.line) {
      skipped += 1;
      continue;
    }
    const read = readItem(item[2]);
    if (read === null) {
      skipped += 1;
      continue;
    }
    if (current.items.length === roadmapCaps.items) current.more += 1;
    else current.items.push(read);
  }
  const progress = sections.find((one) => one.id === "progress")?.items[0];
  const planned = sections.find((one) => one.id === "planned")?.items[0];
  const next: RoadmapNext | null = progress !== undefined ? { ...progress, section: "progress" } : planned !== undefined ? { ...planned, section: "planned" } : null;
  return { sections, next, skipped };
}

export function emptyRoadmap(state: Exclude<RoadmapState, "ok">, why: string): Roadmap {
  return { state, why, file: roadmapName, changedAt: null, sections: roadmapSections.map((one) => ({ id: one.id, title: one.title, items: [], more: 0 })), next: null, skipped: 0, cut: false };
}

export async function readRoadmap(path: string): Promise<Roadmap> {
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === "ENOENT" ? emptyRoadmap("missing", roadmapWhy.missing) : code === "ELOOP" ? emptyRoadmap("failed", roadmapWhy.notFile) : emptyRoadmap("failed", roadmapWhy.unread);
  }
  try {
    const facts = await handle.stat();
    if (!facts.isFile()) return emptyRoadmap("failed", roadmapWhy.notFile);
    const buffer = Buffer.alloc(roadmapCaps.bytes + 1);
    const { bytesRead } = await handle.read(buffer, 0, roadmapCaps.bytes + 1, 0);
    const cut = bytesRead > roadmapCaps.bytes;
    const bytes = buffer.subarray(0, Math.min(bytesRead, roadmapCaps.bytes));
    if (bytes.includes(0)) return emptyRoadmap("failed", roadmapWhy.notText);
    let text = new TextDecoder().decode(bytes);
    if (cut) text = text.slice(0, Math.max(0, text.lastIndexOf("\n")));
    return { state: "ok", why: null, file: roadmapName, changedAt: facts.mtime.toISOString(), ...readRoadmapText(text), cut };
  } catch {
    return emptyRoadmap("failed", roadmapWhy.unread);
  } finally {
    await handle.close();
  }
}

export function createRoadmap(path: string = roadmapFile): RoadmapReader {
  return { read: () => readRoadmap(path) };
}

export const roadmapNotRead: RoadmapReader = { read: async () => emptyRoadmap("off", roadmapWhy.off) };

export function roadmapPage(roadmap: Roadmap, patches: PatchesView = noPatches): RoadmapPage {
  return { kind: "roadmap", ...roadmap, patches };
}
