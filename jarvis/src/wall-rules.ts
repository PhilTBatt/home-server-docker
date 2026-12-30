import { readFile } from "node:fs/promises";
import { tidy } from "./session-notes.js";

export const wallRulesFile = "/app/wall-rules.md";
export const wallRulesCharLimit = 9000;

export const wallRulesFraming = "Your rules for putting things on Phil's wall and in his phone app, from jarvis/wall-rules.md. They hold whenever you use show_on_wall or get_wall_answers, and they never give you a tool you don't have: where they name one you can't see (open_wall_page or show_cards), the hub would refuse it, so do the next thing they say instead. Never in a guest chat.";

export async function readWallRules(path = wallRulesFile, read: (path: string) => Promise<string> = (at) => readFile(at, "utf8")): Promise<string> {
  let text: string;
  try {
    text = await read(path);
  } catch (error) {
    const code = typeof error === "object" && error !== null ? (error as { code?: unknown }).code : undefined;
    if (code === "ENOENT") throw new Error("there's no jarvis/wall-rules.md to read, so put it back from the repo");
    throw new Error(`jarvis/wall-rules.md couldn't be read: ${error instanceof Error ? error.message : String(error)}`);
  }
  const kept = tidy(text);
  if (kept === "") throw new Error("jarvis/wall-rules.md is empty, so put it back from the repo");
  if (kept.length > wallRulesCharLimit) throw new Error(`jarvis/wall-rules.md is ${kept.length} characters long; keep it to ${wallRulesCharLimit}, since it goes with every question`);
  return kept;
}

export async function tryWallRules(read: () => Promise<string> = () => readWallRules()): Promise<{ rules: string; why: null } | { rules: null; why: string }> {
  try {
    return { rules: await read(), why: null };
  } catch (error) {
    return { rules: null, why: error instanceof Error ? error.message : String(error) };
  }
}

export const pageToolInRules = "`make_wall_page`";
export const betterInRules = '`quality: "better"`';

export function rulesFor(rules: string, pages: boolean, better = false): string {
  const kept = better ? rules : rules.split("\n").filter((line) => !line.includes(betterInRules)).join("\n");
  return pages ? kept : kept.split("\n").filter((line) => !line.includes(pageToolInRules)).join("\n");
}

export function withWallRules(system: string, rules: string | null): string {
  return rules === null ? system : `${system}\n\n${wallRulesFraming}\n${rules}`;
}

export function wallRulesLine(rules: string | null): string {
  if (rules === null) return "Wall cards: off";
  const words = rules.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
  return `Wall cards: on, with jarvis/wall-rules.md (${words} word${words === 1 ? "" : "s"})`;
}
