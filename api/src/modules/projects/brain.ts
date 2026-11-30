import { constants } from "node:fs";
import { open, readdir, realpath, stat } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { tidyText } from "../network/network.js";

export const brainRoot = "/brain";
export const brainCaps = { files: 2000, fileBytes: 50 * 1024, shownFiles: 8, linesPerFile: 3, line: 200, path: 200, words: 3 } as const;
export const brainKeptMs = 60_000;

export type BrainLine = { line: number; text: string };
export type BrainFile = { path: string; lines: BrainLine[]; more: boolean };
export type BrainFind = { state: "ok" | "failed"; words: string[]; files: BrainFile[]; more: boolean; stopped: boolean };
export type BrainSearch = { find(name: string): Promise<BrainFind> };

export const brainShort = 3;

export function brainWords(name: string): string[] {
  const words = [name, name.replace(/[-_.]+/g, " "), name.replace(/[-_.]+/g, "")].map((one) => one.trim().toLowerCase()).filter((one, i) => one !== "" && (i === 0 || [...one].length >= brainShort));
  return [...new Set(words)].slice(0, brainCaps.words);
}

function names(text: string, word: string): boolean {
  if ([...word].length >= brainShort) return text.includes(word);
  let from = text.indexOf(word);
  while (from !== -1) {
    const before = text.slice(0, from);
    const after = text.slice(from + word.length);
    if (!/[\p{L}\p{N}]$/u.test(before) && !/^[\p{L}\p{N}]/u.test(after)) return true;
    from = text.indexOf(word, from + 1);
  }
  return false;
}

async function filesUnder(top: string): Promise<{ files: string[]; stopped: boolean }> {
  const files: string[] = [];
  const waiting = [top];
  while (waiting.length > 0) {
    const folder = waiting.shift() as string;
    const entries = await readdir(folder, { withFileTypes: true }).catch(() => null);
    if (entries === null) continue;
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (entry.name === ".git") continue;
      if (entry.isDirectory()) waiting.push(join(folder, entry.name));
      else if (entry.isFile()) {
        if (files.length === brainCaps.files) return { files, stopped: true };
        files.push(join(folder, entry.name));
      }
    }
  }
  return { files, stopped: false };
}

async function textStart(path: string): Promise<string | null> {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(() => null);
  if (handle === null) return null;
  try {
    if (!(await handle.stat()).isFile()) return null;
    const buffer = Buffer.alloc(brainCaps.fileBytes);
    const { bytesRead } = await handle.read(buffer, 0, brainCaps.fileBytes, 0);
    const bytes = buffer.subarray(0, bytesRead);
    return bytes.includes(0) ? null : new TextDecoder().decode(bytes, { stream: true });
  } catch {
    return null;
  } finally {
    await handle.close();
  }
}

export async function searchBrain(root: string, words: readonly string[]): Promise<BrainFind> {
  const failed: BrainFind = { state: "failed", words: [...words], files: [], more: false, stopped: false };
  let top: string;
  try {
    top = await realpath(root);
    if (!(await stat(top)).isDirectory()) return failed;
  } catch {
    return failed;
  }
  if (words.length === 0) return { ...failed, state: "ok" };
  const walked = await filesUnder(top);
  const files: BrainFile[] = [];
  let more = false;
  for (const file of walked.files) {
    const path = relative(top, file);
    if (path.startsWith("..") || path.split(sep).includes(".git")) continue;
    const content = await textStart(file);
    if (content === null) continue;
    const lines: BrainLine[] = [];
    let fileMore = false;
    const inPath = words.some((word) => names(path.toLowerCase(), word));
    content.split(/\r?\n/).forEach((text, index) => {
      const lower = text.toLowerCase();
      if (!words.some((word) => names(lower, word))) return;
      const tidy = tidyText(text, brainCaps.line);
      if (tidy === "") return;
      if (lines.length === brainCaps.linesPerFile) fileMore = true;
      else lines.push({ line: index + 1, text: tidy });
    });
    if (lines.length === 0 && !inPath) continue;
    if (files.length === brainCaps.shownFiles) {
      more = true;
      break;
    }
    files.push({ path: tidyText(path.split(sep).join("/"), brainCaps.path), lines, more: fileMore });
  }
  return { state: "ok", words: [...words], files, more, stopped: walked.stopped };
}

export function createBrainSearch(options: { root?: string; now?: () => number; search?: typeof searchBrain } = {}): BrainSearch {
  const root = options.root ?? brainRoot;
  const now = options.now ?? (() => Date.now());
  const search = options.search ?? searchBrain;
  const kept = new Map<string, { at: number; find: Promise<BrainFind> }>();
  return {
    find: (name) => {
      const key = name.toLowerCase();
      const one = kept.get(key);
      if (one !== undefined && now() - one.at < brainKeptMs) return one.find;
      const find = search(root, brainWords(name));
      kept.set(key, { at: now(), find });
      find.then((found) => {
        if (found.state === "failed") kept.delete(key);
      }, () => kept.delete(key));
      return find;
    },
  };
}
